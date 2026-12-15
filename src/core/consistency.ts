import type { MealLog, SleepLog, Targets, WaterLog, WorkoutPlanDay, WorkoutSession, SetLog } from "./types";
import { dayNutrients, mealCompletion } from "./mealLog";
import type { RangeData } from "./dayData";
import { planDayFor, targetsFor } from "./dayData";
import { addDays, rangeKeys } from "./time";

/**
 * Daily consistency score (0–100). Transparent weights:
 *   Calories 25 · Protein 20 · Meals 20 · Workout/recovery 15 · Water 10 · Sleep 10
 * - Calories: full marks at 95–110 % of target. Above 110 % the score goes
 *   DOWN (to 50 % of the component at 135 %) – overeating is not rewarded.
 * - Protein, water: capped at 100 % – more is not extra credit.
 * - Sleep: full marks within target −1 h … target +1.5 h.
 * - Workout: strength days = share of planned main sets logged (capped,
 *   extra sets give nothing). Walk/recovery days = done or not. REST days are
 *   excluded and the remaining weights are rescaled, so rest never lowers the score.
 */
export const WEIGHTS = { calories: 25, protein: 20, meals: 20, workout: 15, water: 10, sleep: 10 } as const;
export type Component = keyof typeof WEIGHTS;

export const COMPONENT_LABEL: Record<Component, string> = {
  calories: "Calories", protein: "Protein", meals: "Meals", workout: "Workout / recovery", water: "Water", sleep: "Sleep",
};

export function calorieScore(kcal: number, target: number) {
  if (target <= 0) return 0;
  const r = kcal / target;
  if (r <= 0) return 0;
  if (r < 0.95) return r / 0.95;
  if (r <= 1.1) return 1;
  return Math.max(0.5, 1 - ((r - 1.1) / 0.25) * 0.5);
}
export const cappedRatio = (v: number, t: number) => (t > 0 ? Math.max(0, Math.min(v / t, 1)) : 0);
export function sleepScore(hours: number | null, target: number) {
  if (hours === null) return 0;
  if (hours >= target - 1 && hours <= target + 1.5) return 1;
  if (hours < target - 1) return Math.max(0, hours / (target - 1));
  return Math.max(0.6, 1 - (hours - target - 1.5) * 0.2);
}

export function workoutScore(plan: WorkoutPlanDay | undefined, sessions: WorkoutSession[], sets: SetLog[]): number | null {
  if (!plan || plan.type === "rest") return null; // excluded
  const s = sessions.find((x) => x.status === "completed") ?? sessions[0];
  if (!s) return 0;
  if (plan.type !== "strength") return s.status === "completed" ? 1 : 0.5;
  const main = s.exercises.filter((e) => e.block === "main" && e.status !== "skipped");
  const plannedSets = main.reduce((a, e) => a + e.sets, 0);
  if (plannedSets === 0) return s.status === "completed" ? 1 : 0;
  const mainIds = new Set(main.map((e) => e.exerciseId));
  const logged = sets.filter((x) => x.sessionId === s.id && mainIds.has(x.exerciseId)).length;
  const skippedForPain = s.exercises.filter((e) => e.block === "main" && e.status === "skipped").length;
  // Skipping an exercise because of pain is the right call – don't punish it.
  const ratio = Math.min(logged / plannedSets, 1);
  return skippedForPain && s.status === "completed" ? Math.max(ratio, 0.8) : ratio;
}

export interface DayScore {
  date: string;
  score: number;
  logged: boolean;
  parts: Partial<Record<Component, number>>;
  missed: Component[];
  restDay: boolean;
}

export function scoreDay(date: string, input: {
  meals: MealLog[]; water: WaterLog[]; sleep?: SleepLog; sessions: WorkoutSession[]; sets: SetLog[];
  plan?: WorkoutPlanDay; targets: Targets;
}): DayScore {
  const { targets: t } = input;
  const n = dayNutrients(input.meals);
  const waterMl = input.water.reduce((a, w) => a + w.ml, 0);
  const comp = mealCompletion(input.meals);
  const parts: Partial<Record<Component, number>> = {
    calories: calorieScore(n.kcal, t.kcal),
    protein: cappedRatio(n.protein, t.protein),
    meals: comp.planned ? comp.fraction : n.kcal > 0 ? 1 : 0,
    water: cappedRatio(waterMl, t.waterMl),
    sleep: sleepScore(input.sleep ? input.sleep.minutes / 60 : null, t.sleepHours),
  };
  const w = workoutScore(input.plan, input.sessions, input.sets);
  if (w !== null) parts.workout = w;
  let total = 0;
  let weight = 0;
  for (const [k, v] of Object.entries(parts) as [Component, number][]) {
    total += v * WEIGHTS[k];
    weight += WEIGHTS[k];
  }
  const logged = n.kcal > 0 || waterMl > 0 || !!input.sleep || input.sessions.length > 0;
  const missed = (Object.entries(parts) as [Component, number][]).filter(([, v]) => v < 0.5).map(([k]) => k);
  return { date, score: weight ? Math.round((total / weight) * 100) : 0, logged, parts, missed, restDay: w === null };
}

export function scoreRange(data: RangeData, upTo: string): DayScore[] {
  return rangeKeys(data.from, data.to > upTo ? upTo : data.to).map((d) =>
    scoreDay(d, {
      meals: data.meals.get(d) ?? [],
      water: data.water.get(d) ?? [],
      sleep: data.sleep.get(d),
      sessions: data.sessions.get(d) ?? [],
      sets: data.sets.filter((s) => s.date === d),
      plan: planDayFor(data, d),
      targets: targetsFor(data.targets, d),
    }),
  );
}

export const STREAK_THRESHOLD = 60;

/** Current streak counts back from today; today only breaks it once the day is over. */
export function streaks(scores: DayScore[], today: string) {
  const byDate = new Map(scores.map((s) => [s.date, s]));
  let current = 0;
  let d = today;
  if ((byDate.get(d)?.score ?? 0) < STREAK_THRESHOLD) d = addDays(d, -1);
  while ((byDate.get(d)?.score ?? 0) >= STREAK_THRESHOLD) {
    current++;
    d = addDays(d, -1);
  }
  let best = 0;
  let run = 0;
  for (const s of [...scores].sort((a, b) => a.date.localeCompare(b.date))) {
    run = s.score >= STREAK_THRESHOLD ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current, best: Math.max(best, current) };
}

export function weeklyImprovementTips(scores: DayScore[]): string[] {
  const sums: Partial<Record<Component, { s: number; n: number }>> = {};
  for (const d of scores) {
    for (const [k, v] of Object.entries(d.parts) as [Component, number][]) {
      const a = sums[k] ?? { s: 0, n: 0 };
      a.s += v;
      a.n++;
      sums[k] = a;
    }
  }
  const avg = (Object.entries(sums) as [Component, { s: number; n: number }][]).map(([k, a]) => [k, a.s / a.n] as const).sort((a, b) => a[1] - b[1]);
  const tips: Record<Component, string> = {
    calories: "Calories were the weakest area. Finish the planned meals first; add a banana-milk or peanuts if a meal is missed.",
    protein: "Protein was low. Keep the 2 eggs at breakfast and the evening sundal; add 150 ml milk or 30 g peanuts.",
    meals: "Several planned meals were missed. Set meal reminders and keep a backup snack (banana, sundal) ready.",
    workout: "Planned workouts were missed. Schedule them at a fixed time; even the beginner version counts.",
    water: "Water intake was low. Use the 250 ml quick-add after every meal.",
    sleep: "Sleep was short. Aim for a fixed bedtime – muscle recovery and appetite depend on it.",
  };
  return avg.filter(([, v]) => v < 0.8).slice(0, 3).map(([k]) => tips[k]);
}
