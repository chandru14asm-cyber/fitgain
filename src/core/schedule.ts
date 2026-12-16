import type { FitGainDB } from "./db";
import type { WorkoutDayType, WorkoutPlanDay, WorkoutSession } from "./types";
import { addDays, weekday } from "./time";
import { restDay, runDay } from "./seed/workouts";
import { activeModeOn, modeDayType, modesBetween } from "./modes";

/**
 * Day-by-day workout schedule.
 * The weekly plan says what each weekday normally is (Mon strength, Tue walk…).
 * You can change any single date to something else (e.g. you skipped Monday,
 * so do strength on Tuesday). Changes are stored per date and never edit the
 * weekly plan.
 */
export const DAY_CHOICES: { type: WorkoutDayType; label: string; icon: string; hint: string }[] = [
  { type: "strength", label: "Strength workout", icon: "barbell-outline", hint: "Full-body dumbbell workout, about 40 min" },
  { type: "walk_mobility", label: "Walk & mobility", icon: "walk-outline", hint: "Light walk 20–30 min + stretching" },
  { type: "run", label: "Easy run", icon: "speedometer-outline", hint: "Easy jog 15–20 min. Eat a little extra that day" },
  { type: "active_recovery", label: "Active recovery", icon: "leaf-outline", hint: "Easy walk + mobility, 25–35 min" },
  { type: "rest", label: "Rest", icon: "moon-outline", hint: "No training. Eat and sleep well" },
];

export const choiceLabel = (t: WorkoutDayType) => DAY_CHOICES.find((c) => c.type === t)?.label ?? t;

const key = (date: string) => `wday:${date}`;

/** Plan for a type of day, using your own (edited) weekly plan where it has that type. */
export function planOfType(type: WorkoutDayType, weekPlans: WorkoutPlanDay[], wd: number): WorkoutPlanDay {
  const own = weekPlans.find((p) => p.weekday === wd && p.type === type) ?? weekPlans.find((p) => p.type === type);
  if (own) return { ...own, weekday: wd };
  return type === "run" ? runDay(wd) : restDay(wd);
}

/** What a date should be: your change for that date if any, else the weekly plan. */
export function resolvePlan(date: string, weekPlans: WorkoutPlanDay[], override?: WorkoutDayType | null): WorkoutPlanDay | undefined {
  const wd = weekday(date);
  if (override) return planOfType(override, weekPlans, wd);
  return weekPlans.find((p) => p.weekday === wd);
}

async function explicitBetween(db: FitGainDB, from: string, to: string): Promise<Map<string, WorkoutDayType>> {
  const rows = await db.meta.where("key").between(key(from), `${key(to)}\uffff`, true, true).toArray();
  return new Map(rows.map((r) => [r.key.slice(5), (r.value as { type: WorkoutDayType }).type]));
}

/**
 * Per-date day types: your own change for a date wins; otherwise an active
 * Travel/Recovery mode may change the weekly plan's type for that date.
 */
export async function overridesBetween(db: FitGainDB, from: string, to: string): Promise<Map<string, WorkoutDayType>> {
  const out = await explicitBetween(db, from, to);
  const modes = await modesBetween(db, from, to);
  if (modes.length) {
    const plans = await db.workoutPlan.toArray();
    for (let d = from; d <= to; d = addDays(d, 1)) {
      if (out.has(d)) continue;
      const m = activeModeOn(modes, d);
      const planned = plans.find((p) => p.weekday === weekday(d))?.type;
      const t = m && planned ? modeDayType(m.kind, planned) : null;
      if (t) out.set(d, t);
    }
  }
  return out;
}

export async function getDayOverride(db: FitGainDB, date: string): Promise<WorkoutDayType | null> {
  return (await overridesBetween(db, date, date)).get(date) ?? null;
}

export async function effectivePlan(db: FitGainDB, date: string): Promise<WorkoutPlanDay | undefined> {
  return resolvePlan(date, await db.workoutPlan.toArray(), await getDayOverride(db, date));
}

/**
 * Change what you do on one date. Pass null to go back to the weekly plan.
 * Refused if that date already has a workout in progress or done, so logged history never changes meaning.
 */
export async function setDayPlan(db: FitGainDB, date: string, type: WorkoutDayType | null) {
  const s = await db.workoutSessions.where("date").equals(date).filter((x) => x.status !== "abandoned").first();
  if (s) throw new Error(s.status === "completed" ? "This day is already logged as done." : "Finish or cancel the workout in progress first.");
  await db.transaction(async () => {
    // compare with the day type without your own change (weekly plan, adjusted by an active mode)
    await db.meta.delete(key(date));
    const base = (await effectivePlan(db, date))?.type;
    if (type !== null && base !== type) await db.meta.put({ key: key(date), value: { type, at: Date.now() } });
  });
}

export interface ScheduleDay {
  date: string;
  plan: WorkoutPlanDay | undefined;
  changed: boolean;
  session: WorkoutSession | undefined;
}

export async function scheduleRange(db: FitGainDB, from: string, days: number): Promise<ScheduleDay[]> {
  const to = addDays(from, days - 1);
  const [plans, ov, sessions] = await Promise.all([
    db.workoutPlan.toArray(), overridesBetween(db, from, to),
    db.workoutSessions.where("date").between(from, to, true, true).filter((s) => s.status !== "abandoned").toArray(),
  ]);
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(from, i);
    return { date, plan: resolvePlan(date, plans, ov.get(date)), changed: ov.has(date), session: sessions.find((s) => s.date === date) };
  });
}

/**
 * If a strength day in the last 2 days was missed, and today isn't already a
 * strength day, suggest doing it today. Returns the missed date or null.
 */
export function missedStrength(days: ScheduleDay[], today: string): string | null {
  const t = days.find((d) => d.date === today);
  if (!t || t.plan?.type === "strength" || t.session) return null;
  for (const back of [1, 2]) {
    const d = days.find((x) => x.date === addDays(today, -back));
    if (d?.plan?.type === "strength" && d.session?.status !== "completed") {
      // Already caught up on a later day? Then nothing is missing.
      const caughtUp = days.some((x) => x.date > d.date && x.date < today && x.session?.type === "strength" && x.session.status === "completed");
      return caughtUp ? null : d.date;
    }
  }
  return null;
}
