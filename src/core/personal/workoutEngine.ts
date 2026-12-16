import { exerciseNeeds, missingFor, describeGear } from "../equipment";
import type { Equipment, Exercise, PlannedExercise, WorkoutPlanDay } from "../types";
import {
  COOLDOWN_IDS, EXERCISE_META, LIMITATION_KEYS, SESSION_SLOTS, SUPPORT_STRESS, WARMUP_IDS, sessionRotation,
  type ExerciseMeta, type GearTag, type Pattern, type SessionKind, type Stress,
} from "../seed/workoutTemplates";
import type { GoalRef } from "./nutritionEngine";
import { SOURCES, type Source } from "./nutritionEngine";
import { assessSafety, decideProgression, type ProgressionDecision, type ProgressionSignals, type SafetyAssessment } from "./safety";
import { WorkoutPlanVersion, type FitnessGoal, type Personalization, type TRAINING_STYLES } from "./types";

/**
 * Workout personalization engine (FitGain 2.0, spec section 10).
 *
 * Pure function. Builds a weekly plan from the person's goals, experience,
 * equipment, location, available days and minutes, preferences and limitations.
 * Output is a `WorkoutPlanVersion` the UI can show and, after the person
 * approves, store. Nothing is saved here. Workouts are general fitness
 * guidance, not rehabilitation or medical treatment.
 */

type Style = (typeof TRAINING_STYLES)[number];
type Level = 1 | 2 | 3;
export type Experience = NonNullable<Personalization["fitness"]["experience"]>;

export interface WorkoutInput {
  asOf: string;
  now?: number;
  age: number | null;
  heightCm?: number | null;
  weightKg?: number | null;
  experience: Experience | null;
  goals: GoalRef[];
  location: Personalization["workout"]["location"];
  /** weekdays the person can train, 0 = Sunday */
  days: number[];
  /** weekdays the person wants to keep free; these always win over `days` */
  restDays?: number[];
  maxMinutes: number | null;
  styles?: Style[];
  enjoys?: string[];
  avoids?: string[];
  limitations?: string[];
  health?: Personalization["health"] | null;
  equipment: Equipment[];
  exercises: Exercise[];
  signals?: ProgressionSignals;
  /** the plan being replaced, if any, so the new version can say what changed */
  previous?: WorkoutPlanVersion | null;
}

export interface DayDetail {
  weekday: number;
  type: WorkoutPlanDay["type"];
  title: string;
  focus: string;
  estimatedMinutes: number;
  items: { exerciseId: string; role: "warmup" | "main" | "cooldown"; gear: string }[];
}

export interface WorkoutResult {
  status: "generated" | "manual_only";
  safety: SafetyAssessment;
  plan: WorkoutPlanVersion | null;
  days: DayDetail[];
  summary: { strengthDays: number; cardioDays: number; mobilityDays: number; restDays: number; weeklyMinutes: number; split: string };
  progression: { strategy: string; rules: string[]; blockedWhen: string[]; now: ProgressionDecision };
  recovery: string[];
  explanations: string[];
  assumptions: string[];
  warnings: string[];
  sources: Source[];
}

const STRENGTH_GOALS: FitnessGoal[] = ["healthy_weight_gain", "muscle", "strength", "recomposition"];
const ENDURANCE_GOALS: FitnessGoal[] = ["endurance", "cardio", "sport"];
const MOBILITY_GOALS: FitnessGoal[] = ["mobility", "flexibility"];
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const p = (exerciseId: string, sets: number, min: number, max: number, restSec: number, beginnerSets = Math.max(1, sets - 1)): PlannedExercise =>
  ({ exerciseId, sets, beginnerSets, min, max, restSec });

const levelOf = (e: Experience | null): Level => (e === "advanced" ? 3 : e === "intermediate" ? 2 : 1);
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/* ---------------- equipment ---------------- */
function activeGear(equipment: Equipment[]) { return equipment.filter((g) => g.active); }

function gearOk(ex: Exercise, gear: Equipment[], location: WorkoutInput["location"]): boolean {
  const g = activeGear(gear);
  if (missingFor(ex, g, { gymAccess: location === "gym" }).length) return false;
  const t = ex.equipment.toLowerCase();
  const other = g.filter((x) => x.type === "other").map((x) => x.name.toLowerCase());
  if (/^gym /.test(t)) return other.some((n) => /machine|cable|gym|treadmill|bike/.test(n)) || location === "gym";
  if (/rack/.test(t)) return other.some((n) => /rack|gym|cage|power/.test(n)) || location === "gym";
  return true;
}

function gearLabel(ex: Exercise, gear: Equipment[]): string {
  const g = activeGear(gear);
  const needs = exerciseNeeds(ex);
  if (!needs.length) return /^gym /i.test(ex.equipment) ? ex.equipment.replace(/^gym /i, "Gym ") : "Bodyweight";
  const parts = needs.map((n) => {
    if (n.match) return ex.equipment.replace(/^gym /i, "Gym ");
    const own = g.filter((x) => x.type === n.type).sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0));
    if (!own.length) return n.label;
    const top = own[0];
    return n.type === "dumbbell" || n.type === "kettlebell" ? describeGear({ ...top, quantity: Math.min(top.quantity, n.count) }) : describeGear(top);
  });
  return parts.join(" + ");
}

/* ---------------- limitations ---------------- */
function stressFrom(texts: string[]): { stresses: Set<Stress>; unmatched: string[] } {
  const stresses = new Set<Stress>();
  const unmatched: string[] = [];
  for (const raw of texts) {
    const t = raw.trim();
    if (!t) continue;
    let hit = false;
    for (const k of LIMITATION_KEYS) if (k.re.test(t)) { stresses.add(k.stress); hit = true; }
    if (!hit) unmatched.push(t);
  }
  return { stresses, unmatched };
}

/* ---------------- time estimate ---------------- */
export function estimateMinutes(items: PlannedExercise[], byId: Map<string, Exercise>, beginner = false): number {
  let s = 0;
  for (const pe of items) {
    const ex = byId.get(pe.exerciseId);
    if (!ex) continue;
    const sets = beginner ? pe.beginnerSets : pe.sets;
    const mid = (pe.min + pe.max) / 2;
    const side = ex.perSide ? 2 : 1;
    if (ex.measure === "minutes") s += mid * 60 * sets;
    else {
      const perSet = (ex.measure === "seconds" ? mid : mid * 3) * side;
      s += sets * perSet + Math.max(0, sets - 1) * pe.restSec + 20;
    }
  }
  return Math.ceil(s / 60);
}

/* ---------------- the generator ---------------- */
interface Ctx {
  lvl: Level;
  byId: Map<string, Exercise>;
  input: WorkoutInput;
  blockedStress: Set<Stress>;
  avoidTexts: string[];
  enjoys: string[];
  styles: Style[];
  warnings: string[];
}

function usable(ctx: Ctx, ex: Exercise, meta: ExerciseMeta): boolean {
  if (meta.level > ctx.lvl) return false;
  if (!gearOk(ex, ctx.input.equipment, ctx.input.location)) return false;
  if (meta.stress.some((s) => ctx.blockedStress.has(s))) return false;
  const hay = `${ex.id.replace(/_/g, " ")} ${ex.name} ${ex.muscles.join(" ")}`.toLowerCase();
  if (ctx.avoidTexts.some((a) => a.length >= 3 && hay.includes(a))) return false;
  return true;
}

const GEAR_BY_STYLE: Partial<Record<Style, GearTag[]>> = {
  bodyweight: ["bw", "pullup"], dumbbell: ["db"], gym: ["bar", "machine", "db"], bands: ["band"],
};

function score(ctx: Ctx, ex: Exercise, meta: ExerciseMeta): number {
  let s = 0;
  const name = ex.name.toLowerCase();
  if (ctx.enjoys.some((e) => e.length >= 3 && name.includes(e))) s += 4;
  for (const st of ctx.styles) if (GEAR_BY_STYLE[st]?.includes(meta.gear)) s += 2;
  const loc = ctx.input.location;
  if (loc === "gym") s += meta.gear === "machine" || meta.gear === "bar" ? 1.5 : meta.gear === "db" ? 1 : 0;
  else if (loc === "home") s += meta.gear === "db" || meta.gear === "kb" || meta.gear === "band" ? 1 : meta.gear === "bw" ? 0.5 : 0;
  else if (loc === "outdoors") s += meta.gear === "bw" || meta.gear === "pullup" ? 1.5 : meta.gear === "band" ? 1 : 0;
  // machines and barbells are less beginner-friendly to learn without help; prefer simpler options for beginners
  if (ctx.lvl === 1 && meta.gear === "bar") s -= 2;
  // easier variations first for beginners
  if (ctx.lvl === 1 && /knee_pushup|incline/.test(ex.id)) s -= 0.5;
  if (ctx.lvl >= 2 && ex.id === "pushup") s += 0.5;
  return s;
}

function pickFor(ctx: Ctx, patterns: Pattern[], used: Set<string>, rotate: number): Exercise | null {
  for (const pat of patterns) {
    const cands = [...ctx.byId.values()]
      .map((ex) => ({ ex, meta: EXERCISE_META[ex.id] }))
      .filter((c): c is { ex: Exercise; meta: ExerciseMeta } => !!c.meta && c.meta.pattern === pat && !used.has(c.ex.id) && usable(ctx, c.ex, c.meta))
      .map((c) => ({ ...c, s: score(ctx, c.ex, c.meta) }))
      .sort((a, b) => b.s - a.s || a.ex.id.localeCompare(b.ex.id));
    if (!cands.length) continue;
    // rotate only among options that score about the same, so sessions vary without picking a worse fit
    const top = cands.filter((c) => c.s >= cands[0].s - 0.5);
    return top[rotate % top.length].ex;
  }
  return null;
}

type GoalClass = "strength" | "gain" | "general";
function dose(ctx: Ctx, ex: Exercise, meta: ExerciseMeta, gc: GoalClass, limited: boolean): PlannedExercise {
  if (meta.seconds) {
    const [a, b] = ctx.lvl === 1 || limited ? meta.seconds : [meta.seconds[0] + 5, meta.seconds[1] + 15];
    return p(ex.id, ctx.lvl === 1 || limited ? 2 : 3, a, b, 45, 1);
  }
  if (ctx.lvl === 1 || limited) return p(ex.id, 2, 10, 15, meta.compound ? 90 : 60, 1);
  if (gc === "strength" && meta.compound) return p(ex.id, ctx.lvl === 3 ? 4 : 3, ctx.lvl === 3 ? 4 : 5, ctx.lvl === 3 ? 6 : 8, ctx.lvl === 3 ? 150 : 120);
  if (gc === "general") return p(ex.id, 2, 12, 15, 60);
  if (ctx.lvl === 3) return p(ex.id, meta.compound ? 4 : 3, meta.compound ? 6 : 10, 12, meta.compound ? 90 : 60);
  return p(ex.id, 3, 8, 12, meta.compound ? 90 : 60);
}

function support(ctx: Ctx, ids: string[]): PlannedExercise[] {
  return ids
    .filter((id) => ctx.byId.has(id) && !(SUPPORT_STRESS[id] ?? []).some((s) => ctx.blockedStress.has(s)))
    .filter((id) => {
      const e = ctx.byId.get(id)!;
      const hay = `${id.replace(/_/g, " ")} ${e.name}`.toLowerCase();
      return !ctx.avoidTexts.some((a) => a.length >= 3 && hay.includes(a));
    })
    .filter((id) => gearOk(ctx.byId.get(id)!, ctx.input.equipment, ctx.input.location))
    .map((id) => {
      const e = ctx.byId.get(id)!;
      return e.measure === "minutes" ? p(id, 1, 2, 2, 0, 1) : e.measure === "seconds" ? p(id, 1, 30, 30, 0, 1) : p(id, 1, 8, 10, 0, 1);
    });
}

function strengthDay(ctx: Ctx, weekday: number, kind: SessionKind, index: number, gc: GoalClass, limited: boolean): { day: WorkoutPlanDay; skipped: Pattern[][] } {
  const used = new Set<string>();
  const main: PlannedExercise[] = [];
  const skipped: Pattern[][] = [];
  const maxMain = ctx.lvl === 1 || limited ? 5 : ctx.lvl === 2 ? 6 : 7;
  for (const slot of SESSION_SLOTS[kind].slots) {
    if (main.length >= maxMain) break;
    const ex = pickFor(ctx, slot, used, index);
    if (!ex) { skipped.push(slot); continue; }
    used.add(ex.id);
    main.push(dose(ctx, ex, EXERCISE_META[ex.id], gc, limited));
  }
  // an exercise the person said they enjoy is added when the session has room, even if its pattern has no slot
  if (ctx.enjoys.length && main.length < maxMain + 1) {
    const extra = [...ctx.byId.values()]
      .filter((e) => EXERCISE_META[e.id] && !used.has(e.id) && usable(ctx, e, EXERCISE_META[e.id]) && ctx.enjoys.some((j) => j.length >= 3 && e.name.toLowerCase().includes(j)))
      .sort((a, b) => a.id.localeCompare(b.id))[index % 1];
    if (extra) { used.add(extra.id); main.splice(Math.max(0, main.length - 1), 0, dose(ctx, extra, EXERCISE_META[extra.id], gc, limited)); }
  }
  return {
    day: { weekday, type: "strength", title: SESSION_SLOTS[kind].title + (kind === "full_body" ? ` ${"ABC"[index % 3]}` : ""), warmup: support(ctx, WARMUP_IDS), main, cooldown: support(ctx, COOLDOWN_IDS) },
    skipped,
  };
}

function trimToMinutes(day: WorkoutPlanDay, cap: number, byId: Map<string, Exercise>, beginner: boolean): boolean {
  const total = () => estimateMinutes([...day.warmup, ...day.main, ...day.cooldown], byId, beginner);
  if (total() <= cap) return true;
  if (day.type === "strength") {
    while (total() > cap && day.main.length > 3) day.main.pop();
    if (total() > cap) for (const pe of day.main) { pe.sets = Math.max(1, pe.sets - 1); pe.beginnerSets = Math.min(pe.beginnerSets, pe.sets); }
    if (total() > cap) { day.warmup = day.warmup.slice(0, 2); day.cooldown = day.cooldown.slice(0, 2); }
    if (total() > cap) while (total() > cap && day.main.length > 2) day.main.pop();
  } else {
    // shorten timed cardio and mobility items proportionally, never below 10 minutes of cardio
    const factor = Math.max(0.4, cap / Math.max(1, total()));
    for (const pe of day.main) { pe.min = Math.max(5, Math.floor(pe.min * factor)); pe.max = Math.max(pe.min, Math.floor(pe.max * factor)); }
  }
  return total() <= cap;
}

/** Picks `k` weekdays out of `avail` that are as far apart as possible around the week. */
export function spreadDays(avail: number[], k: number): number[] {
  const a = [...new Set(avail)].sort((x, y) => x - y);
  if (k >= a.length) return a;
  let best: number[] = [];
  let bestScore = -1;
  const combos = (start: number, left: number, acc: number[]) => {
    if (left === 0) {
      let minGap = 7;
      for (let i = 0; i < acc.length; i++) {
        const gap = ((acc[(i + 1) % acc.length] - acc[i]) + 7) % 7 || 7;
        minGap = Math.min(minGap, gap);
      }
      if (minGap > bestScore) { bestScore = minGap; best = [...acc]; }
      return;
    }
    for (let i = start; i <= a.length - left; i++) combos(i + 1, left - 1, [...acc, a[i]]);
  };
  combos(0, k, []);
  return best;
}

const rest = (weekday: number): WorkoutPlanDay => ({ weekday, type: "rest", title: "Rest day", warmup: [], main: [], cooldown: [] });

export function generateWorkoutPlan(input: WorkoutInput): WorkoutResult {
  const goalKinds = input.goals.map((g) => g.kind);
  const primary = input.goals.find((g) => g.role === "primary")?.kind ?? goalKinds[0] ?? "wellness";
  const safety = assessSafety({
    age: input.age, heightCm: input.heightCm ?? null, weightKg: input.weightKg ?? null, goals: goalKinds, primaryGoal: primary,
    health: input.health, limitations: input.limitations,
  });
  const assumptions: string[] = [];
  const warnings: string[] = [];
  const explanations: string[] = [];
  const empty = { strengthDays: 0, cardioDays: 0, mobilityDays: 0, restDays: 7, weeklyMinutes: 0, split: "none" };
  const gate = decideProgression(input.signals ?? {}, safety);

  if (safety.workout === "manual_only") {
    return {
      status: "manual_only", safety, plan: null, days: [], summary: empty,
      progression: { strategy: "", rules: [], blockedWhen: [], now: gate },
      recovery: [], assumptions,
      explanations: safety.reasons.filter((r) => (r.scope === "workout" || r.scope === "all") && r.level === "manual_only").map((r) => r.en),
      warnings, sources: [],
    };
  }

  const limited = safety.workout === "limited";
  let lvl = Math.min(levelOf(input.experience), safety.maxTrainingLevel) as Level;
  if (!input.experience) assumptions.push("Training experience was not given, so a beginner start is assumed.");
  else if (lvl < levelOf(input.experience)) warnings.push("Your plan is capped at a beginner level because of the notes above.");
  explanations.push(lvl === 1 ? "Starting at beginner level: fewer exercises, 2 sets, easy-to-learn movements." : lvl === 2 ? "Intermediate level: 3 sets and a wider exercise choice." : "Advanced level: more volume and exercise variety. Build up gradually in the first weeks.");

  const byId = new Map(input.exercises.map((e) => [e.id, e]));
  const { stresses, unmatched } = stressFrom([...(input.limitations ?? []), ...(input.health?.consentAt ? input.health.injuries : [])]);
  if (stresses.size) warnings.push(`Movements that load your ${[...stresses].join(", ")} were left out because you listed a limitation. This is not medical advice or rehabilitation. Check your plan with a professional, and stop and rest if anything hurts.`);
  if (unmatched.length) warnings.push(`FitGain could not match "${unmatched.join('", "')}" to specific movements, so the plan is kept basic. Check it with a professional.`);

  const avoidTexts = (input.avoids ?? []).map((a) => a.trim().toLowerCase()).filter(Boolean);
  const ctx: Ctx = { lvl, byId, input, blockedStress: stresses, avoidTexts, enjoys: (input.enjoys ?? []).map((e) => e.toLowerCase()), styles: input.styles ?? [], warnings };

  // ---- available days ----
  let avail = [...new Set(input.days)].filter((d) => d >= 0 && d <= 6 && !(input.restDays ?? []).includes(d));
  if (!avail.length) {
    avail = [1, 3, 5].filter((d) => !(input.restDays ?? []).includes(d));
    assumptions.push("No training days were chosen, so Monday, Wednesday and Friday are suggested. Change them before you start.");
  }
  const maxActive = limited || lvl === 1 ? 5 : 6;
  avail = spreadDays(avail, Math.min(avail.length, maxActive));

  // ---- how many sessions of each kind ----
  const hasStrength = goalKinds.some((g) => STRENGTH_GOALS.includes(g));
  const primaryStrength = STRENGTH_GOALS.includes(primary);
  const primaryEndurance = ENDURANCE_GOALS.includes(primary);
  let strengthN = primaryStrength ? (lvl === 1 ? 3 : 4) : hasStrength ? (lvl === 1 ? 2 : 3) : 2;
  if (primaryEndurance) strengthN = 2;
  if (lvl === 1) strengthN = Math.min(strengthN, 3);
  if (primary === "weight_management" || primary === "maintenance") strengthN = 2;
  strengthN = Math.min(strengthN, avail.length, safety.maxSessionsPerWeek);
  if (limited) strengthN = Math.min(strengthN, 2);

  let cardioN = primaryEndurance ? 3 : goalKinds.some((g) => ENDURANCE_GOALS.includes(g)) ? 1 : primary === "weight_management" || primary === "wellness" || primary === "activity" ? 2 : primaryStrength ? 1 : 1;
  const mobilityN = MOBILITY_GOALS.includes(primary) ? 3 : goalKinds.some((g) => MOBILITY_GOALS.includes(g)) ? 1 : 0;
  if (primary === "healthy_weight_gain") cardioN = Math.min(cardioN, 1);
  if (limited) cardioN = Math.min(cardioN, 2);
  const totalWanted = strengthN + cardioN + mobilityN;
  let over = totalWanted - avail.length;
  // when days are short, keep strength first, then cardio, then mobility
  let m2 = mobilityN, c2 = cardioN;
  while (over > 0 && m2 > 0) { m2--; over--; }
  while (over > 0 && c2 > 0) { c2--; over--; }
  if (over > 0) explanations.push("Your available days are fewer than ideal, so the plan covers the essentials first.");

  const strengthDays = spreadDays(avail, strengthN);
  const remaining = avail.filter((d) => !strengthDays.includes(d));
  const distFromStrength = (d: number) => Math.min(...(strengthDays.length ? strengthDays : [d + 4]).map((s) => Math.min(Math.abs(s - d), 7 - Math.abs(s - d))));
  remaining.sort((a, b) => distFromStrength(b) - distFromStrength(a) || a - b);
  const cardioDays = remaining.slice(0, c2);
  const mobilityDays = remaining.slice(c2, c2 + m2);
  // one gentle recovery day for a person who has spare available days and a strength-heavy week
  const recoveryDay = remaining.slice(c2 + m2).find(() => strengthDays.length >= 3 && lvl === 1);

  // ---- split ----
  const styles = ctx.styles;
  let split: "full_body" | "upper_lower" | "ppl" = "full_body";
  if (lvl >= 2 && !limited && !styles.includes("full_body")) {
    if (styles.includes("ppl") && strengthN >= 3) split = "ppl";
    else if (strengthN >= 5) split = "ppl";
    else if (strengthN >= 4 || (styles.includes("upper_lower") && strengthN >= 4)) split = "upper_lower";
  }
  explanations.push(
    split === "full_body" ? `Full-body sessions on ${strengthN} day${strengthN === 1 ? "" : "s"}, spaced apart so each muscle gets at least a day of recovery.`
      : split === "upper_lower" ? "Upper and lower body split: each area is trained twice a week with a day of recovery between."
        : "Push, pull and legs split, chosen because you are at intermediate level or above and have enough days.",
  );

  const gc: GoalClass = primary === "strength" ? "strength" : primaryStrength ? "gain" : "general";
  const rotation = sessionRotation(split, strengthDays.length);

  const days: WorkoutPlanDay[] = [];
  const skippedAll: Pattern[][] = [];
  strengthDays.forEach((wd, i) => {
    const { day, skipped } = strengthDay(ctx, wd, rotation[i], i, gc, limited);
    skippedAll.push(...skipped);
    days.push(day);
  });
  if (days.some((d) => d.main.length < 3)) {
    warnings.push("Your equipment and limitations leave few strength exercises available. Adding a band, dumbbells or a pull-up bar would widen the choice.");
  }
  if (days.length && days.every((d) => d.main.length < 2)) {
    warnings.push("No strength exercises fit your equipment and limitations, so the strength sessions are minimal.");
  }

  // ---- cardio, mobility, recovery days ----
  const running = !limited && !stresses.has("knee") && !stresses.has("ankle") && !stresses.has("hip") && !avoidTexts.some((a) => /run|jog/.test(a))
    && (styles.includes("running") || (primaryEndurance && input.location !== "gym"));
  const bike = byId.get("stationary_bike");
  const canBike = !!bike && gearOk(bike, input.equipment, input.location);
  const walkMain = (): PlannedExercise[] => [p("brisk_walk", 1, lvl === 1 ? 20 : 25, lvl === 1 ? 30 : 40, 0, 1)];
  const runMain = (): PlannedExercise[] => lvl === 1 ? [p("interval_walk_jog", 1, 20, 25, 0, 1)] : [p("easy_run", 1, lvl === 2 ? 20 : 30, lvl === 2 ? 30 : 40, 0, 1)];
  cardioDays.forEach((wd, i) => {
    const useRun = running && i % 2 === 0;
    const useBike = !useRun && canBike && styles.some((s) => s === "cardio" || s === "gym");
    const mainEx = useRun ? runMain() : useBike ? [p("stationary_bike", 1, 20, 30, 0, 1)] : walkMain();
    const type: WorkoutPlanDay["type"] = useRun ? "run" : "walk_mobility";
    days.push({ weekday: wd, type, title: useRun ? (lvl === 1 ? "Walk-jog intervals" : "Easy run") : useBike ? "Easy bike ride" : "Brisk walk", warmup: [], main: [...mainEx, p("mobility_flow", 1, 5, 8, 0, 1)], cooldown: [] });
  });
  mobilityDays.forEach((wd) => {
    days.push({ weekday: wd, type: "walk_mobility", title: "Mobility and stretching", warmup: [], main: [p("flex_flow", 1, 10, 15, 0, 1), p("mobility_flow", 1, 5, 10, 0, 1)], cooldown: [] });
  });
  if (recoveryDay !== undefined) {
    days.push({ weekday: recoveryDay, type: "active_recovery", title: "Active recovery", warmup: [], main: [p("brisk_walk", 1, 15, 20, 0, 1), p("mobility_flow", 1, 10, 15, 0, 1)], cooldown: [] });
  }

  // ---- fit to the person's time ----
  const cap = input.maxMinutes;
  let trimmedAny = false;
  if (cap) {
    for (const d of days) {
      if (estimateMinutes([...d.warmup, ...d.main, ...d.cooldown], byId, lvl === 1) > cap) {
        trimmedAny = true;
        if (!trimToMinutes(d, cap, byId, lvl === 1)) warnings.push(`${WEEKDAY[d.weekday]}'s session could not be shortened to ${cap} minutes without dropping the essentials. It is as short as it safely gets.`);
      }
    }
    if (trimmedAny) explanations.push(`Sessions were shortened to fit your ${cap}-minute limit.`);
  }

  // ---- all seven days, details ----
  const full: WorkoutPlanDay[] = Array.from({ length: 7 }, (_, wd) => days.find((d) => d.weekday === wd) ?? rest(wd));
  const details: DayDetail[] = full.map((d) => {
    const all = [
      ...d.warmup.map((x) => ({ ...x, role: "warmup" as const })),
      ...d.main.map((x) => ({ ...x, role: "main" as const })),
      ...d.cooldown.map((x) => ({ ...x, role: "cooldown" as const })),
    ];
    const kind = rotation[strengthDays.indexOf(d.weekday)];
    return {
      weekday: d.weekday, type: d.type, title: d.title,
      focus: d.type === "strength" && kind ? SESSION_SLOTS[kind].focus : d.type === "rest" ? "Rest and recovery" : d.type === "run" || d.type === "walk_mobility" ? "Heart, lungs and mobility" : "Gentle movement",
      estimatedMinutes: d.type === "rest" ? 0 : estimateMinutes([...d.warmup, ...d.main, ...d.cooldown], byId, lvl === 1),
      items: all.map((x) => ({ exerciseId: x.exerciseId, role: x.role, gear: byId.get(x.exerciseId) ? gearLabel(byId.get(x.exerciseId)!, input.equipment) : "" })),
    };
  });

  const weeklyMinutes = details.reduce((a, d) => a + d.estimatedMinutes, 0);
  const restCount = full.filter((d) => d.type === "rest").length;
  if (restCount < 1) warnings.push("The plan had no full rest day, so one was kept free.");

  // ---- progression and recovery text ----
  const topDb = activeGear(input.equipment).filter((g) => g.type === "dumbbell").sort((a, b) => (b.weightKg ?? 0) - (a.weightKg ?? 0))[0];
  const progression = {
    strategy: lvl === 1
      ? "Double progression, slowly. Stay with the same weight or variation until you complete every set at the top of the rep range with good form in two sessions. Then make one small change: a little more weight, slower lowering, or a harder variation. Move from 2 to 3 sets after about 4 weeks if recovery is good. Leave 2 or 3 repetitions in reserve; training to failure is not needed."
      : lvl === 2
        ? "Double progression. When all sets reach the top of the rep range with good form, add the smallest weight step or use a harder variation. Change one thing at a time and keep 1 or 2 repetitions in reserve."
        : "Progress by small, planned steps: reps first, then load, then variation. Keep 1 or 2 repetitions in reserve on most sets and plan an easier week every 4 to 6 weeks.",
    rules: [
      "Never add load in the same session you add sets.",
      "If a session felt much harder than usual, repeat the same load next time.",
      "Easy week every 4 to 6 weeks: do about 60% of your usual sets.",
      ...(topDb && (topDb.weightKg ?? 0) > 0 ? [`Your heaviest dumbbells are ${topDb.weightKg} kg. When they feel easy, use slower lowering, pauses, single-leg or one-arm variations (listed under each exercise) before moving to heavier weights.`] : []),
    ],
    blockedWhen: [
      "You report pain (not ordinary muscle soreness). Skip that movement and do not push through it.",
      "You report dizziness, chest pain, fainting or unusual breathlessness. Stop and speak to a doctor.",
      "You report poor recovery, or your logged sleep averages under 6 hours.",
      ...(limited ? ["Your plan is set to stay gentle because of your answers. Move up only on a professional's advice."] : []),
    ],
    now: gate,
  };
  const recovery = [
    `${restCount} full rest day${restCount === 1 ? "" : "s"} each week.`,
    split === "full_body" ? "At least one day between strength sessions so muscles can recover." : "Each muscle group has at least 48 hours between hard sessions.",
    "Sleep 7 hours or more most nights. Poor sleep slows recovery.",
    "Muscle soreness is normal and fades in a few days. Pain that is sharp, in a joint, or that lasts is not: rest and seek advice.",
    "Eat enough protein and energy for your goal (see your nutrition plan) and drink water through the day.",
  ];

  const plan = WorkoutPlanVersion.parse({
    id: `wpv_${input.asOf}_${strengthN}${cardioDays.length}${mobilityDays.length}_${lvl}`,
    createdAt: input.now ?? Date.parse(`${input.asOf}T00:00:00Z`),
    label: `${primary === "wellness" ? "General fitness" : primary.replace(/_/g, " ")} plan`.replace(/^./, (c) => c.toUpperCase()),
    reason: input.previous ? `Replaces "${input.previous.label}". Generated from your goals, equipment, schedule and limitations.` : "Generated from your goals, equipment, schedule and limitations.",
    source: "generated",
    days: full,
    basis: {
      experience: input.experience, level: lvl, goals: goalKinds, primary, location: input.location, availableDays: avail, maxMinutes: input.maxMinutes,
      split, strengthDays, cardioDays, mobilityDays, safetyLevel: safety.workout, limitations: [...stresses],
    },
  });

  return {
    status: "generated", safety, plan, days: details,
    summary: { strengthDays: strengthDays.length, cardioDays: cardioDays.length, mobilityDays: mobilityDays.length, restDays: restCount, weeklyMinutes, split: strengthDays.length ? split : "none" },
    progression, recovery, explanations, assumptions, warnings,
    sources: [SOURCES.who_pa, SOURCES.acsm, SOURCES.aasm],
  };
}
