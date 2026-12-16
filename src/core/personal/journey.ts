import type { FitGainDB } from "../db";
import { FitPhase, PHASE_KINDS, type FitGoal, type FitnessGoal, type PhaseKind, type WorkoutPlanVersion } from "./types";
import { currentSnapshot, saveVersion } from "../planHistory";
import { addDays, uid } from "../time";
import { dailyWeights, avg7 } from "../analytics";

/**
 * Fitness journey (section 13). A phase has an objective, a review date and
 * the plan versions that were active in it. Changing phase never edits or
 * deletes old records: the old phase is closed, its plans are kept as saved
 * versions, and a new phase starts only after the person confirms.
 * Records belong to a phase by DATE (phaseForDate), so history stays attached
 * to the phase it happened in.
 */

export const PHASE_INFO: Record<PhaseKind, { name: string; nameTa: string; blurb: string; icon: string }> = {
  foundation: { name: "Foundation", nameTa: "அடித்தளம்", blurb: "Build routines: log, train gently, settle in.", icon: "construct-outline" },
  weight_gain: { name: "Healthy weight gain", nameTa: "ஆரோக்கியமான எடை அதிகரிப்பு", blurb: "Steady, sufficient intake with strength training.", icon: "trending-up-outline" },
  muscle: { name: "Muscle development", nameTa: "தசை வளர்ச்சி", blurb: "Progressive training with enough protein and recovery.", icon: "barbell-outline" },
  strength: { name: "Strength development", nameTa: "வலிமை வளர்ச்சி", blurb: "Raise your loads gradually with good form.", icon: "fitness-outline" },
  endurance: { name: "Endurance", nameTa: "சகிப்புத்தன்மை", blurb: "Build steady cardio time with enough fuel and rest.", icon: "walk-outline" },
  maintenance: { name: "Maintenance", nameTa: "பராமரிப்பு", blurb: "Hold your routine and results steady.", icon: "remove-outline" },
  recovery: { name: "Recovery", nameTa: "மீட்பு", blurb: "Lighter load while you rest, heal or get back into routine.", icon: "bed-outline" },
  wellness: { name: "General wellness", nameTa: "பொது நலம்", blurb: "Balanced meals, regular movement, sleep and mobility.", icon: "leaf-outline" },
  custom: { name: "Custom phase", nameTa: "தனிப்பயன் நிலை", blurb: "A phase you define.", icon: "create-outline" },
};

export const PHASE_FOR_GOAL: Record<FitnessGoal, PhaseKind> = {
  healthy_weight_gain: "weight_gain", muscle: "muscle", strength: "strength", maintenance: "maintenance", weight_management: "wellness",
  recomposition: "muscle", endurance: "endurance", cardio: "endurance", flexibility: "wellness", mobility: "wellness", sleep: "wellness",
  wellness: "wellness", activity: "wellness", sport: "endurance", custom: "custom",
};

/** Measures shown for a phase (keys of progress metrics). */
export const MEASURES_FOR_PHASE: Record<PhaseKind, string[]> = {
  foundation: ["consistency", "habits"], weight_gain: ["weight", "nutrition", "strength"], muscle: ["strength", "nutrition", "consistency"],
  strength: ["strength", "consistency"], endurance: ["endurance", "consistency", "hydration"], maintenance: ["habits", "nutrition"],
  recovery: ["sleep", "habits"], wellness: ["habits", "sleep", "hydration"], custom: ["habits"],
};

export const listPhases = async (db: FitGainDB) => (await db.fitPhases.toArray()).sort((a, b) => a.startDate.localeCompare(b.startDate) || a.createdAt - b.createdAt);
export const currentPhase = async (db: FitGainDB) => (await listPhases(db)).filter((p) => p.status === "active").at(-1) ?? null;

/** Which phase a date belongs to (history stays with the phase it happened in). */
export function phaseForDate(phases: FitPhase[], date: string): FitPhase | null {
  const hit = phases.filter((p) => p.status !== "planned" && p.startDate <= date && (p.endDate === null || date <= p.endDate));
  return hit.at(-1) ?? null;
}

/** The active phase's primary goal, when it is still an active goal. The dashboard follows it. */
export async function phasePrimaryKind(db: FitGainDB): Promise<FitnessGoal | null> {
  const p = await currentPhase(db);
  if (!p?.primaryGoalId) return null;
  const g = await db.fitGoals.get(p.primaryGoalId);
  return g && g.status === "active" ? g.kind : null;
}

export interface PhaseDraft {
  kind: PhaseKind;
  name?: string;
  primaryGoalId: string | null;
  secondaryGoalIds?: string[];
  reviewDate?: string | null;
  milestones?: { label: string; date: string | null }[];
}

export interface TransitionProposal {
  from: FitPhase | null;
  draft: Required<Pick<PhaseDraft, "kind" | "name">> & PhaseDraft;
  /** what activating will do, in plain words, for the confirmation screen */
  willDo: string[];
  /** what stays exactly as it is */
  willKeep: string[];
}

/** Describes a change without writing anything. The person confirms before activateTransition runs. */
export async function proposeTransition(db: FitGainDB, draft: PhaseDraft): Promise<TransitionProposal> {
  if (!PHASE_KINDS.includes(draft.kind)) throw new Error("Unknown phase kind");
  const from = await currentPhase(db);
  const name = (draft.name?.trim() || PHASE_INFO[draft.kind].name).slice(0, 80);
  const willDo = [
    from ? `End "${from.name}" today and keep it in your timeline.` : "Start your first phase today.",
    `Save your current meal and workout plans as new versions, so you can return to them.`,
    `Start "${name}" with those plans as its starting point. Meal and workout plans only change when you confirm them in Plan history or the planner.`,
    "Dashboard widgets that follow your goal switch to this phase's main goal. Layouts you edited yourself stay as they are.",
    "Reminders are re-planned from your updated plan and settings.",
  ];
  const willKeep = ["Every meal log, workout, weight, journal entry and photo, still dated and linked to the phase it happened in.", "Your previous plans, as saved versions."];
  return { from, draft: { ...draft, kind: draft.kind, name }, willDo, willKeep };
}

/**
 * Applies a confirmed transition in one transaction: saves plan versions,
 * closes the old phase, opens the new one. Nothing is deleted or rewritten
 * except the old phase's status and end date.
 */
export async function activateTransition(db: FitGainDB, p: TransitionProposal, today: string): Promise<FitPhase> {
  return db.transaction(async () => {
    const snap = await currentSnapshot(db);
    const reason = p.from ? `Moved from "${p.from.name}" to "${p.draft.name}"` : `Started "${p.draft.name}"`;
    const mealV = await saveVersion(db, { name: `Before ${p.draft.name}`.slice(0, 80), reason, source: "before_change" });
    const wv: WorkoutPlanVersion = {
      id: uid("wpv"), createdAt: Date.now(), label: `Before ${p.draft.name}`.slice(0, 80), reason: reason.slice(0, 300), source: "before_change",
      days: snap.workoutPlan, basis: { phaseFrom: p.from?.id ?? null, today }, archived: false,
    };
    await db.workoutPlanVersions.put(wv);
    if (p.from) {
      await db.fitPhases.put({ ...p.from, status: "ended", endDate: addDays(today, -1) < p.from.startDate ? p.from.startDate : addDays(today, -1) });
    }
    const phase = FitPhase.parse({
      id: uid("ph"), kind: p.draft.kind, name: p.draft.name, primaryGoalId: p.draft.primaryGoalId, secondaryGoalIds: p.draft.secondaryGoalIds ?? [],
      startDate: today, reviewDate: p.draft.reviewDate ?? addDays(today, 28), endDate: null, status: "active",
      mealPlanVersionId: mealV.id, workoutPlanVersionId: wv.id, targetsId: null,
      measures: MEASURES_FOR_PHASE[p.draft.kind],
      milestones: (p.draft.milestones ?? []).map((m) => ({ label: m.label, date: m.date, done: false })), createdAt: Date.now(),
    });
    await db.fitPhases.put(phase);
    for (const id of [phase.primaryGoalId, ...phase.secondaryGoalIds]) {
      if (!id) continue;
      const g = await db.fitGoals.get(id);
      if (g) await db.fitGoals.put({ ...g, phaseId: phase.id, history: [...g.history, { at: Date.now(), status: g.status, note: `Linked to phase "${phase.name}"` }] });
    }
    return phase;
  });
}

/** Starting a journey from the person's own active goals (never invents history). */
export function draftFromGoals(goals: FitGoal[]): PhaseDraft {
  const act = goals.filter((g) => g.status === "active").sort((a, b) => (a.role === b.role ? a.priority - b.priority : a.role === "primary" ? -1 : 1));
  const primary = act[0];
  return { kind: primary ? PHASE_FOR_GOAL[primary.kind] : "foundation", primaryGoalId: primary?.id ?? null, secondaryGoalIds: act.slice(1).map((g) => g.id) };
}

export async function toggleMilestone(db: FitGainDB, phaseId: string, index: number) {
  const p = await db.fitPhases.get(phaseId);
  if (!p || !p.milestones[index]) return;
  const milestones = p.milestones.map((m, i) => (i === index ? { ...m, done: !m.done } : m));
  await db.fitPhases.put({ ...p, milestones });
}

export async function setReviewDate(db: FitGainDB, phaseId: string, date: string | null) {
  const p = await db.fitPhases.get(phaseId);
  if (p) await db.fitPhases.put({ ...p, reviewDate: date });
}

export interface PhaseSummary {
  phase: FitPhase;
  from: string;
  to: string;
  workouts: number;
  mealDays: number;
  weightChangeKg: number | null;
  reviewDue: boolean;
}

/** Measured facts for each phase, from the records dated inside it. */
export async function timeline(db: FitGainDB, today: string): Promise<PhaseSummary[]> {
  const phases = await listPhases(db);
  const out: PhaseSummary[] = [];
  const weights = dailyWeights(await db.weights.toArray());
  for (const phase of phases) {
    const to = phase.endDate ?? today;
    const sessions = (await db.workoutSessions.where("date").between(phase.startDate, to, true, true).toArray()).filter((s) => s.status === "completed");
    const meals = await db.mealLogs.where("date").between(phase.startDate, to, true, true).toArray();
    const mealDays = new Set(meals.filter((m) => m.items.some((i) => i.status === "eaten" || i.status === "partial" || i.status === "replaced")).map((m) => m.date)).size;
    const a = avg7(weights, phase.startDate), b = avg7(weights, to);
    out.push({ phase, from: phase.startDate, to, workouts: sessions.length, mealDays, weightChangeKg: a !== null && b !== null && phase.startDate !== to ? Math.round((b - a) * 10) / 10 : null, reviewDue: phase.status === "active" && !!phase.reviewDate && phase.reviewDate <= today });
  }
  return out;
}
