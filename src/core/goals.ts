import type { FitGainDB } from "./db";
import { Goal, type GoalCategory, type GoalMetric, type GoalMilestone } from "./types3";
import { dailyWeights, latestWeight, mean } from "./analytics";
import { loadRange } from "./dayData";
import { dayNutrients } from "./mealLog";
import { addDays, diffDays, uid } from "./time";

export const CATEGORY_LABEL: Record<GoalCategory, string> = {
  weight_gain: "Healthy weight gain", strength: "Strength", consistency: "Exercise consistency", mobility: "Mobility",
  sleep: "Sleep", nutrition: "Balanced nutrition", hydration: "Hydration", budget: "Grocery budget", meal_prep: "Meal preparation",
};

export const METRIC_INFO: Record<GoalMetric, { label: string; unit: string; auto: boolean; hint: string }> = {
  weight_kg: { label: "Body weight", unit: "kg", auto: true, hint: "Latest weight you logged" },
  workouts_per_week: { label: "Workouts per week", unit: "/week", auto: true, hint: "Completed sessions, last 4 weeks" },
  sleep_hours_avg: { label: "Average sleep", unit: "h", auto: true, hint: "Logged nights, last 14 days" },
  water_ml_avg: { label: "Average water", unit: "ml", auto: true, hint: "Days with water logged, last 14 days" },
  protein_g_avg: { label: "Average protein", unit: "g", auto: true, hint: "Eaten protein on logged days, last 14 days" },
  meals_logged_pct: { label: "Meals completed", unit: "%", auto: true, hint: "Planned meals completed, last 14 days" },
  manual: { label: "I'll update it myself", unit: "", auto: false, hint: "You enter the value at each review" },
};

/** Suggested metric per category, so a new goal needs fewer taps. */
export const DEFAULT_METRIC: Record<GoalCategory, GoalMetric> = {
  weight_gain: "weight_kg", strength: "manual", consistency: "workouts_per_week", mobility: "manual", sleep: "sleep_hours_avg",
  nutrition: "protein_g_avg", hydration: "water_ml_avg", budget: "manual", meal_prep: "meals_logged_pct",
};

/** Current value of an automatic metric from your own records, or null when there is not enough data. */
export async function currentValue(db: FitGainDB, goal: Pick<Goal, "metric" | "history" | "startValue">, today: string): Promise<number | null> {
  switch (goal.metric) {
    case "manual": return goal.history.length ? goal.history[goal.history.length - 1].value : goal.startValue;
    case "weight_kg": return latestWeight(await db.weights.toArray())?.kg ?? null;
    case "workouts_per_week": {
      const from = addDays(today, -27);
      const s = (await db.workoutSessions.where("date").between(from, today, true, true).toArray()).filter((x) => x.status === "completed" && x.type === "strength");
      return s.length === 0 ? null : Math.round((s.length / 4) * 10) / 10;
    }
    case "sleep_hours_avg": {
      const rows = await db.sleep.where("date").between(addDays(today, -13), today, true, true).toArray();
      const m = mean(rows.map((r) => r.minutes / 60));
      return m === null ? null : Math.round(m * 10) / 10;
    }
    case "water_ml_avg": {
      const rows = await db.water.where("date").between(addDays(today, -13), today, true, true).toArray();
      if (!rows.length) return null;
      const byDay = new Map<string, number>();
      for (const r of rows) byDay.set(r.date, (byDay.get(r.date) ?? 0) + r.ml);
      return Math.round(mean([...byDay.values()]) ?? 0);
    }
    case "protein_g_avg":
    case "meals_logged_pct": {
      const d = await loadRange(db, addDays(today, -13), today);
      const days = [...d.meals.entries()].filter(([k]) => k <= today && d.materialized.has(k));
      if (!days.length) return null;
      if (goal.metric === "protein_g_avg") {
        const vals = days.map(([, m]) => dayNutrients(m).protein).filter((v) => v > 0);
        const m = mean(vals);
        return m === null ? null : Math.round(m);
      }
      let planned = 0, done = 0;
      for (const [, m] of days) for (const x of m) { planned++; if (x.status === "completed" || x.status === "replaced") done++; }
      return planned ? Math.round((done / planned) * 100) : null;
    }
  }
}

/** 0 to 1. Works for goals that go up or down. */
export function progressFraction(start: number, target: number, current: number | null): number {
  if (current === null) return 0;
  if (target === start) return current >= target ? 1 : 0;
  return Math.max(0, Math.min(1, (current - start) / (target - start)));
}

export interface GoalStatus {
  goal: Goal;
  current: number | null;
  fraction: number;
  reviewDue: boolean;
  nextMilestone: GoalMilestone | null;
  /** gentle note when the pace is faster than is sensible */
  pacing: string | null;
}

/** For weight goals: more than ~0.5 kg per week over 4 weeks is faster than a steady pace. */
export function paceNote(goal: Pick<Goal, "metric">, weights: { date: string; kg: number }[], today: string): string | null {
  if (goal.metric !== "weight_kg") return null;
  const daily = dailyWeights(weights);
  const keys = [...daily.keys()].filter((k) => k <= today && diffDays(today, k) <= 28).sort();
  if (keys.length < 2) return null;
  const first = keys[0], last = keys[keys.length - 1];
  const days = diffDays(last, first);
  if (days < 14) return null;
  const perWeek = ((daily.get(last)! - daily.get(first)!) / days) * 7;
  if (perWeek > 0.5) return `You're gaining about ${perWeek.toFixed(2)} kg a week. A steady pace is kinder to your body, so there's no need to rush.`;
  return null;
}

export async function goalStatus(db: FitGainDB, goal: Goal, today: string): Promise<GoalStatus> {
  const current = await currentValue(db, goal, today);
  const weights = goal.metric === "weight_kg" ? await db.weights.toArray() : [];
  const base = goal.lastReviewed ?? goal.startDate;
  return {
    goal, current,
    fraction: progressFraction(goal.startValue, goal.targetValue, current),
    reviewDue: goal.status === "active" && diffDays(today, base) >= goal.reviewEveryDays,
    nextMilestone: goal.milestones.find((m) => !m.reachedOn) ?? null,
    pacing: paceNote(goal, weights, today),
  };
}

export type GoalInput = Partial<Omit<Goal, "id" | "createdAt" | "milestones" | "history">> & { id?: string; name: string; category: GoalCategory; targetValue: number };

export async function saveGoal(db: FitGainDB, input: GoalInput, today: string): Promise<Goal> {
  const prev = input.id ? await db.goals.get(input.id) : undefined;
  const metric = input.metric ?? prev?.metric ?? DEFAULT_METRIC[input.category];
  let start = input.startValue ?? prev?.startValue;
  if (start === undefined) start = (await currentValue(db, { metric, history: [], startValue: 0 }, today)) ?? 0;
  const rec = Goal.parse({
    unit: METRIC_INFO[metric].unit,
    ...prev, ...input, metric, startValue: start,
    startDate: input.startDate ?? prev?.startDate ?? today,
    status: input.status ?? prev?.status ?? "active",
    id: input.id ?? uid("goal"),
    milestones: prev?.milestones ?? [], history: prev?.history ?? [],
    createdAt: prev?.createdAt ?? Date.now(),
  });
  await db.goals.put(rec);
  return rec;
}

export async function setGoalStatus(db: FitGainDB, id: string, status: Goal["status"]) {
  const g = await db.goals.get(id);
  if (!g) throw new Error("Goal not found");
  await db.goals.put({ ...g, status });
}

export async function deleteGoal(db: FitGainDB, id: string) { await db.goals.delete(id); }
export async function restoreGoal(db: FitGainDB, g: Goal) { await db.goals.put(g); }

export async function addMilestone(db: FitGainDB, goalId: string, title: string, value: number | null) {
  const g = await db.goals.get(goalId);
  if (!g) throw new Error("Goal not found");
  if (!title.trim()) throw new Error("Give the milestone a name");
  await db.goals.put({ ...g, milestones: [...g.milestones, { id: uid("ms"), title: title.trim().slice(0, 80), value, reachedOn: null }] });
}

export async function toggleMilestone(db: FitGainDB, goalId: string, msId: string, today: string) {
  const g = await db.goals.get(goalId);
  if (!g) throw new Error("Goal not found");
  await db.goals.put({ ...g, milestones: g.milestones.map((m) => (m.id === msId ? { ...m, reachedOn: m.reachedOn ? null : today } : m)) });
}

export async function removeMilestone(db: FitGainDB, goalId: string, msId: string) {
  const g = await db.goals.get(goalId);
  if (!g) throw new Error("Goal not found");
  await db.goals.put({ ...g, milestones: g.milestones.filter((m) => m.id !== msId) });
}

/** A milestone with a value counts as reached once the metric passes it (in the goal's direction). */
export function milestoneReached(goal: Pick<Goal, "startValue" | "targetValue">, ms: GoalMilestone, current: number | null): boolean {
  if (ms.value === null || current === null) return false;
  return goal.targetValue >= goal.startValue ? current >= ms.value : current <= ms.value;
}

/** Records a progress point (history is only ever added to) and stamps newly reached milestones. */
export async function reviewGoal(db: FitGainDB, goalId: string, today: string, manualValue?: number, note = ""): Promise<Goal> {
  const g = await db.goals.get(goalId);
  if (!g) throw new Error("Goal not found");
  let value: number | null;
  if (manualValue !== undefined) {
    if (!Number.isFinite(manualValue)) throw new Error("Enter a number");
    value = manualValue;
  } else value = await currentValue(db, g, today);
  if (value === null) throw new Error("Not enough records yet to measure this goal. Log some data first, or enter a value.");
  const history = [...g.history.filter((h) => h.date !== today), { date: today, value, note: note.slice(0, 200) }];
  const milestones = g.milestones.map((m) => (!m.reachedOn && milestoneReached(g, m, value) ? { ...m, reachedOn: today } : m));
  const next = Goal.parse({ ...g, history, milestones, lastReviewed: today });
  await db.goals.put(next);
  return next;
}
