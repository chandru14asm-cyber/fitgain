import type { FitGainDB } from "./db";
import type { Exercise, PlannedExercise, SessionExercise, SetLog, WorkoutPlanDay, WorkoutSession } from "./types";
import { addDays, uid } from "./time";
import { effectivePlan } from "./schedule";

/** The plan for a date, including any change you made for that date. */
export async function planForDate(db: FitGainDB, date: string): Promise<WorkoutPlanDay | undefined> {
  return effectivePlan(db, date);
}

export function snapshotExercises(plan: WorkoutPlanDay, exercises: Map<string, Exercise>, beginner: boolean): SessionExercise[] {
  const mk = (block: SessionExercise["block"]) => (p: PlannedExercise): SessionExercise | null => {
    const e = exercises.get(p.exerciseId);
    if (!e) return null;
    return { ...p, sets: beginner ? p.beginnerSets : p.sets, name: e.name, measure: e.measure, perSide: e.perSide, block, status: "pending" };
  };
  return [
    ...plan.warmup.map(mk("warmup")),
    ...plan.main.map(mk("main")),
    ...plan.cooldown.map(mk("cooldown")),
  ].filter((x): x is SessionExercise => x !== null);
}

/** Start (or resume) the session for a date. Only one session per date is kept active. */
export async function startSession(db: FitGainDB, date: string, beginner: boolean): Promise<WorkoutSession> {
  const existing = await db.workoutSessions.where("date").equals(date).filter((s) => s.status !== "abandoned").first();
  if (existing) return existing;
  const plan = await planForDate(db, date);
  if (!plan) throw new Error("No workout plan for this day");
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const s: WorkoutSession = {
    id: uid("ws"),
    date,
    type: plan.type,
    title: plan.title,
    beginner,
    status: "in_progress",
    startedAt: Date.now(),
    endedAt: null,
    exercises: snapshotExercises(plan, exercises, beginner),
    activityMinutes: 0,
    notes: "",
  };
  await db.workoutSessions.add(s);
  return s;
}

export async function logSet(db: FitGainDB, set: Omit<SetLog, "id" | "createdAt">): Promise<SetLog> {
  if (set.reps !== null && (set.reps < 0 || !Number.isFinite(set.reps))) throw new Error("Reps must be zero or more");
  if (set.seconds !== null && (set.seconds < 0 || !Number.isFinite(set.seconds))) throw new Error("Seconds must be zero or more");
  // Duplicate prevention: one log per session/exercise/set index – update instead of adding.
  const dup = await db.setLogs.where("sessionId").equals(set.sessionId)
    .filter((s) => s.exerciseId === set.exerciseId && s.setIndex === set.setIndex).first();
  const rec: SetLog = { ...set, id: dup?.id ?? uid("set"), createdAt: dup?.createdAt ?? Date.now() };
  await db.setLogs.put(rec);
  return rec;
}

export async function deleteSet(db: FitGainDB, id: string) {
  await db.setLogs.delete(id);
}

export async function updateSessionExercise(db: FitGainDB, sessionId: string, idx: number, patch: Partial<SessionExercise>) {
  await db.transaction("rw", db.workoutSessions, async () => {
    const s = await db.workoutSessions.get(sessionId);
    if (!s) throw new Error("Session not found");
    s.exercises[idx] = { ...s.exercises[idx], ...patch };
    await db.workoutSessions.put(s);
  });
}

export async function replaceSessionExercise(db: FitGainDB, sessionId: string, idx: number, alt: Exercise) {
  await db.transaction("rw", db.workoutSessions, async () => {
    const s = await db.workoutSessions.get(sessionId);
    if (!s) throw new Error("Session not found");
    const old = s.exercises[idx];
    s.exercises[idx] = { ...old, exerciseId: alt.id, name: alt.name, measure: alt.measure, perSide: alt.perSide, status: "pending", replacedFrom: old.name };
    await db.workoutSessions.put(s);
  });
}

export async function finishSession(db: FitGainDB, sessionId: string, patch: Partial<WorkoutSession> = {}) {
  const s = await db.workoutSessions.get(sessionId);
  if (!s) throw new Error("Session not found");
  await db.workoutSessions.put({ ...s, ...patch, status: "completed", endedAt: Date.now() });
}

export async function abandonSession(db: FitGainDB, sessionId: string) {
  await db.workoutSessions.update(sessionId, { status: "abandoned", endedAt: Date.now() });
}

/** Log a walk / mobility / recovery day in one tap. */
export async function logActivityDay(db: FitGainDB, date: string, minutes: number, notes = "") {
  if (minutes < 0) throw new Error("Minutes must be zero or more");
  const s = await startSession(db, date, false);
  for (let i = 0; i < s.exercises.length; i++) s.exercises[i].status = "done";
  await db.workoutSessions.put({ ...s, activityMinutes: minutes, notes, status: "completed", endedAt: Date.now() });
}

/* ------------------------------------------------------------------ */
/* Personal records                                                   */
/* ------------------------------------------------------------------ */
export interface PR {
  exerciseId: string;
  bestReps: number | null;
  bestSeconds: number | null;
  bestVolume: number | null; // reps × kg (per dumbbell) in one set
  date: string | null;
}

export function personalRecords(sets: SetLog[]): Map<string, PR> {
  const m = new Map<string, PR>();
  for (const s of sets) {
    if (s.pain >= 4) continue; // painful sets are not records
    const pr = m.get(s.exerciseId) ?? { exerciseId: s.exerciseId, bestReps: null, bestSeconds: null, bestVolume: null, date: null };
    if (s.reps !== null && (pr.bestReps === null || s.reps > pr.bestReps)) {
      pr.bestReps = s.reps;
      pr.date = s.date;
    }
    if (s.seconds !== null && (pr.bestSeconds === null || s.seconds > pr.bestSeconds)) {
      pr.bestSeconds = s.seconds;
      pr.date = s.date;
    }
    const vol = (s.reps ?? 0) * s.weightKg;
    if (vol > 0 && (pr.bestVolume === null || vol > pr.bestVolume)) pr.bestVolume = vol;
    m.set(s.exerciseId, pr);
  }
  return m;
}

/** Total reps × kg for a session's main lifts (strength trend). */
export function sessionVolume(sets: SetLog[]) {
  return sets.reduce((s, x) => s + (x.reps ?? 0) * Math.max(x.weightKg, 1), 0);
}

/* ------------------------------------------------------------------ */
/* Progressive overload (rule based, suggestions only)                */
/* ------------------------------------------------------------------ */
export type ProgressionAction =
  | "hold" | "add_reps" | "slow_eccentric" | "paused_reps" | "add_set" | "harder_variation" | "heavier_dumbbells"
  | "reduce" | "stop_pain" | "build_consistency" | "recover";

export interface ProgressionAdvice {
  exerciseId: string;
  action: ProgressionAction;
  title: string;
  reason: string;
  /** Proposed plan change the user can accept. */
  proposal?: Partial<PlannedExercise> & { note?: string };
}

const REP_CAP = 20; // above this, switch to harder techniques rather than more reps
const SECONDS_CAP = 60;
const MAX_SETS = 4;

export interface ProgressionInput {
  exercise: Exercise;
  planned: PlannedExercise;
  /** Completed sessions containing this exercise, newest first, each with its sets. */
  history: { date: string; sets: SetLog[]; plannedSets: number; min: number; max: number }[];
  /** Completed strength sessions in the last 14 days. */
  recentStrengthSessions: number;
  /** Average sleep hours over the last 3 nights (null if not logged). */
  recentSleepHours: number | null;
  /** Tempo already being used */
  currentTempo?: SetLog["tempo"];
  dumbbellKg: number;
}

/**
 * Decides the next step using performance, effort (RIR/difficulty), pain,
 * consistency and recovery. It never looks at the calendar alone and never
 * changes the plan by itself – it returns a proposal for the user to accept.
 */
export function progressionAdvice(inp: ProgressionInput): ProgressionAdvice {
  const { exercise: e, planned: p, history } = inp;
  const base = { exerciseId: e.id };
  const last = history[0];
  if (!last || last.sets.length === 0) {
    return { ...base, action: "hold", title: "Keep the plan", reason: "No completed sets logged yet for this exercise." };
  }
  const painful = last.sets.filter((s) => s.pain >= 4);
  if (painful.length) {
    return {
      ...base, action: "stop_pain", title: "Stop this exercise and use an alternative",
      reason: `Pain ${Math.max(...painful.map((s) => s.pain))}/10 was logged last time. Do not train through pain. Try an alternative and see a qualified professional if it persists.`,
    };
  }
  if (inp.recentStrengthSessions < 2) {
    return { ...base, action: "build_consistency", title: "Build consistency first", reason: `Only ${inp.recentStrengthSessions} strength session(s) in the last 14 days. Progress once you're training regularly.` };
  }
  if (inp.recentSleepHours !== null && inp.recentSleepHours < 6) {
    return { ...base, action: "recover", title: "Hold – recovery is low", reason: `Average sleep over the last 3 nights is ${inp.recentSleepHours.toFixed(1)} h. Keep the same load until sleep improves.` };
  }
  if (history.length < 2) {
    return { ...base, action: "hold", title: "Repeat once more", reason: "Progression is considered after at least two logged sessions of this exercise." };
  }
  const val = (s: SetLog) => (e.measure === "reps" ? s.reps ?? 0 : s.seconds ?? 0);
  const setsDone = last.sets.length;
  const allAtTop = setsDone >= last.plannedSets && last.sets.every((s) => val(s) >= last.max);
  const prevAtTop = history[1].sets.length >= history[1].plannedSets && history[1].sets.every((s) => val(s) >= history[1].max);
  const rirs = last.sets.map((s) => s.rir).filter((x): x is number => x !== null);
  const diffs = last.sets.map((s) => s.difficulty).filter((x): x is number => x !== null);
  const avgRir = rirs.length ? rirs.reduce((a, b) => a + b, 0) / rirs.length : null;
  const avgDiff = diffs.length ? diffs.reduce((a, b) => a + b, 0) / diffs.length : null;
  const easy = (avgRir === null || avgRir >= 2) && (avgDiff === null || avgDiff <= 7);
  const tooHard = (avgRir !== null && avgRir < 1) || (avgDiff !== null && avgDiff >= 9.5) || last.sets.some((s) => val(s) < last.min);

  if (tooHard) {
    return { ...base, action: "reduce", title: "Hold or reduce slightly",
      reason: `Last session was very hard (${avgRir !== null ? `avg RIR ${avgRir.toFixed(1)}` : ""}${avgDiff !== null ? ` difficulty ${avgDiff.toFixed(1)}/10` : ""}${last.sets.some((s) => val(s) < last.min) ? ", some sets below the target range" : ""}). Repeat the same plan with good form before progressing.` };
  }
  if (!allAtTop || !easy) {
    return { ...base, action: "hold", title: "Keep the plan",
      reason: allAtTop ? `You hit the top of the range but effort was high${avgRir !== null ? ` (RIR ${avgRir.toFixed(1)})` : ""}. Repeat until it feels easier.` : `Aim for ${last.max}${e.measure === "seconds" ? " s" : " reps"} on all ${last.plannedSets} sets before progressing.` };
  }
  if (!prevAtTop) {
    return { ...base, action: "hold", title: "Confirm once more", reason: "Top of the range reached once. Do it again next session to confirm before progressing." };
  }
  // Ready to progress – walk the ladder for 5 kg dumbbells
  const cap = e.measure === "seconds" ? SECONDS_CAP : REP_CAP;
  if (p.max < cap) {
    const step = e.measure === "seconds" ? 10 : 2;
    return { ...base, action: "add_reps", title: `Add ${step}${e.measure === "seconds" ? " s" : " reps"} to the range`,
      reason: `All sets reached ${last.max} with reps in reserve in two sessions in a row.`,
      proposal: { min: Math.min(p.min + step, cap), max: Math.min(p.max + step, cap) } };
  }
  const tempo = inp.currentTempo ?? "normal";
  if (tempo === "normal" && e.measure === "reps") {
    return { ...base, action: "slow_eccentric", title: "Use a slow 3-second lowering phase",
      reason: `You are at ${cap} reps, the practical ceiling for more reps. Slower lowering adds time under tension without heavier weights.`,
      proposal: { min: Math.max(8, p.min - 4), max: Math.max(12, p.max - 4), note: "Tempo: 3 s down" } };
  }
  if (tempo === "slow_eccentric" && e.measure === "reps") {
    return { ...base, action: "paused_reps", title: "Add a 2-second pause",
      reason: "Slow lowering is no longer challenging. A pause at the hardest point removes momentum.",
      proposal: { note: "Tempo: 3 s down, 2 s pause" } };
  }
  if (p.sets < MAX_SETS) {
    return { ...base, action: "add_set", title: "Add one set", reason: "Reps and tempo are maxed out; an extra set adds volume.", proposal: { sets: p.sets + 1, beginnerSets: Math.min(p.beginnerSets + 1, p.sets) } };
  }
  if (e.progressions.length) {
    const next = e.progressions.find((x) => /single|one|unilateral|split|archer|decline|pike|side|elevated|1½/i.test(x)) ?? e.progressions.at(-1)!;
    return { ...base, action: "harder_variation", title: `Try: ${next}`, reason: "Sets, reps and tempo are all at their limit. A harder or single-limb variation is the next step.", proposal: { note: `Variation: ${next}` } };
  }
  if (e.usesDumbbells) {
    return { ...base, action: "heavier_dumbbells", title: "Your dumbbells are no longer enough",
      reason: `With ${inp.dumbbellKg} kg dumbbells you have used up reps, tempo, sets and harder variations. If you have heavier weights, add them in Equipment; otherwise heavier or adjustable dumbbells are the next step when you're ready.` };
  }
  return { ...base, action: "hold", title: "Maintain", reason: "No further progression rule applies." };
}

/** Gather history for one exercise from the DB. */
export async function exerciseHistory(db: FitGainDB, exerciseId: string, limit = 6) {
  const sets = await db.setLogs.where("exerciseId").equals(exerciseId).toArray();
  const sessions = new Map((await db.workoutSessions.where("status").equals("completed").toArray()).map((s) => [s.id, s]));
  const bySession = new Map<string, SetLog[]>();
  for (const s of sets) {
    if (!sessions.has(s.sessionId)) continue;
    bySession.set(s.sessionId, [...(bySession.get(s.sessionId) ?? []), s]);
  }
  return [...bySession.entries()]
    .map(([sid, ss]) => {
      const sess = sessions.get(sid)!;
      const pe = sess.exercises.find((x) => x.exerciseId === exerciseId);
      return { date: sess.date, sets: ss.sort((a, b) => a.setIndex - b.setIndex), plannedSets: pe?.sets ?? ss.length, min: pe?.min ?? 0, max: pe?.max ?? 0 };
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, limit);
}

export async function recentStrengthCount(db: FitGainDB, today: string) {
  const from = addDays(today, -13);
  return db.workoutSessions.where("date").between(from, today, true, true).filter((s) => s.type === "strength" && s.status === "completed").count();
}
