import type { FitGainDB } from "./db";
import type { BodyMeasurement, MealLog, SetLog, SleepLog, Targets, WaterLog, WeightRecord, WorkoutDayType, WorkoutPlanDay, WorkoutSession, Purchase } from "./types";
import { rangeKeys } from "./time";
import { overridesBetween, resolvePlan } from "./schedule";
import { loadGoalFocus, type GoalFocus } from "./personal/goalFocus";

export interface RangeData {
  from: string;
  to: string;
  meals: Map<string, MealLog[]>;
  water: Map<string, WaterLog[]>;
  sleep: Map<string, SleepLog>;
  sessions: Map<string, WorkoutSession[]>;
  sets: SetLog[];
  weights: WeightRecord[];
  measurements: BodyMeasurement[];
  purchases: Purchase[];
  plan: Map<number, WorkoutPlanDay>;
  /** Per-date changes to the workout schedule */
  dayOverrides: Map<string, WorkoutDayType>;
  targets: Targets[];
  materialized: Set<string>;
  /** the active profile's goals; absent = original weight-gain behaviour */
  focus?: GoalFocus;
}

const group = <T extends { date: string }>(xs: T[]) => {
  const m = new Map<string, T[]>();
  for (const x of xs) m.set(x.date, [...(m.get(x.date) ?? []), x]);
  return m;
};

export async function loadRange(db: FitGainDB, from: string, to: string): Promise<RangeData> {
  const between = <T>(t: { where: (k: string) => { between: (a: string, b: string, c: boolean, d: boolean) => { toArray: () => Promise<T[]> } } }) =>
    t.where("date").between(from, to, true, true).toArray();
  const [meals, water, sleep, sessions, sets, weights, measurements, purchases, plan, targets, metaDays, dayOverrides] = await Promise.all([
    between<MealLog>(db.mealLogs as never),
    between<WaterLog>(db.water as never),
    between<SleepLog>(db.sleep as never),
    between<WorkoutSession>(db.workoutSessions as never),
    between<SetLog>(db.setLogs as never),
    db.weights.toArray(),
    db.measurements.toArray(),
    between<Purchase>(db.purchases as never),
    db.workoutPlan.toArray(),
    db.targets.orderBy("effectiveFrom").toArray(),
    db.meta.where("key").between(`day:${from}`, `day:${to}￿`).primaryKeys(),
    overridesBetween(db, from, to),
  ]);
  const focus = await loadGoalFocus(db);
  return {
    from, to,
    meals: group(meals),
    water: group(water),
    sleep: new Map(sleep.map((s) => [s.date, s])),
    sessions: group(sessions.filter((s) => s.status !== "abandoned")),
    sets,
    weights,
    measurements,
    purchases,
    plan: new Map(plan.map((p) => [p.weekday, p])),
    dayOverrides,
    targets,
    materialized: new Set(metaDays.map((k) => String(k).slice(4))),
    focus,
  };
}

/** Targets that applied on a date (history keeps its own targets). */
export function targetsFor(all: Targets[], date: string): Targets {
  const sorted = [...all].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  let t = sorted[0];
  for (const x of sorted) if (x.effectiveFrom <= date) t = x;
  if (!t) throw new Error("No nutrition targets configured");
  return t;
}

export function planDayFor(data: RangeData, date: string) {
  return resolvePlan(date, [...data.plan.values()], data.dayOverrides.get(date));
}

export function dates(data: RangeData) {
  return rangeKeys(data.from, data.to);
}
