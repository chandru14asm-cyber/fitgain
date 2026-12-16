import type { FitGainDB } from "./db";
import type { MealLog, WorkoutDayType } from "./types";
import { categoryActive, type NotifSettings, type PopupKind } from "./notifySettings";
import { getDayMeals } from "./mealLog";
import { effectivePlan } from "./schedule";
import { addDays, timeToMinutes, weekStart, weekday } from "./time";
import { loadGrocery } from "./groceryActions";

/**
 * App-opening pop-ups: at most ONE card at a time, the most relevant for
 * the moment, never a chain of modals. Each kind has its own "once per day /
 * per week / per meal" rule, can be snoozed, and nonessential kinds can be
 * switched off.
 */
export interface PopupFacts {
  today: string;
  minutes: number;
  now: number;
  meals: Pick<MealLog, "id" | "title" | "time" | "status" | "slot">[];
  workout: { type: WorkoutDayType; title: string; done: boolean } | null;
  workoutTime: string;
  checkedIn: boolean;
  lastWeekReviewed: boolean;
  newRecs: { id: string; title: string; severity: string }[];
  groceryNeeds: number;
  inventoryUsed: boolean;
  state: PopupState;
}

export interface PopupState {
  /** kind → key of the period it was last shown in (date, week or meal id) */
  shown: Partial<Record<PopupKind, string>>;
  snoozed: Partial<Record<PopupKind, number>>;
  lastAt: number;
}
export const EMPTY_POPUP_STATE: PopupState = { shown: {}, snoozed: {}, lastAt: 0 };

export interface PopupChoice { kind: PopupKind; key: string; mealId?: string; recId?: string }

/** Pop-ups that matter for your plan; others are "nonessential" and can be switched off. */
export const ESSENTIAL_POPUPS: PopupKind[] = ["pendingMeal", "pendingWorkout"];
export const POPUP_LABEL: Record<PopupKind, string> = {
  briefing: "Morning briefing", checkin: "Daily health check-in", pendingMeal: "Meal not logged yet", pendingWorkout: "Workout still open",
  weekly: "Weekly progress summary", evening: "Evening daily review", recommendation: "Nutrition recommendations", grocery: "Grocery and kitchen alerts",
};
const COOLDOWN_MS = 20 * 60 * 1000;

export function choosePopup(f: PopupFacts, s: NotifSettings, force = false): PopupChoice | null {
  if (!s.openPopups && !force) return null;
  if (!force && f.now - f.state.lastAt < COOLDOWN_MS) return null; // don't nag on every app switch
  const ok = (k: PopupKind, key: string) =>
    !s.popupOff.includes(k) && (f.state.snoozed[k] ?? 0) <= f.now && f.state.shown[k] !== key;
  const wk = weekStart(f.today);

  // 1. A meal whose time passed a while ago and isn't logged yet (asks, doesn't assume you skipped it)
  if (categoryActive(s, "meal")) {
    const late = f.meals.filter((m) => m.status === "upcoming" && f.minutes - timeToMinutes(m.time) >= 30 && f.minutes - timeToMinutes(m.time) <= 240)
      .sort((a, b) => timeToMinutes(b.time) - timeToMinutes(a.time))[0];
    if (late && ok("pendingMeal", late.id)) return { kind: "pendingMeal", key: late.id, mealId: late.id };
  }
  // 2. Morning briefing, once per day
  if (s.dailyBriefing && categoryActive(s, "briefing") && f.minutes >= 4 * 60 && f.minutes < 12 * 60 && ok("briefing", f.today)) return { kind: "briefing", key: f.today };
  // 3. Workout planned and not done, after its reminder time
  if (categoryActive(s, "workout") && f.workout && f.workout.type !== "rest" && !f.workout.done &&
    f.minutes >= timeToMinutes(f.workoutTime) && f.minutes < 22 * 60 && ok("pendingWorkout", f.today)) return { kind: "pendingWorkout", key: f.today };
  // 4. Daily health check-in (energy, appetite, sleep, soreness)
  if (categoryActive(s, "checkin") && !f.checkedIn && f.minutes >= 9 * 60 && f.minutes < 21 * 60 && ok("checkin", f.today)) return { kind: "checkin", key: f.today };
  // 5. Evening review
  if (s.eveningSummary && categoryActive(s, "summary") && f.minutes >= timeToMinutes(s.eveningTime) && ok("evening", f.today)) return { kind: "evening", key: f.today };
  // 6. Weekly summary (Mon–Wed, until you've looked at last week)
  if (s.weeklyReview && categoryActive(s, "report") && [1, 2, 3].includes(weekday(f.today)) && !f.lastWeekReviewed && ok("weekly", wk)) return { kind: "weekly", key: wk };
  // 7. Important recommendation (health ones in Balanced, all in Detailed)
  const rec = f.newRecs.find((r) => r.severity === "health" || categoryActive(s, "recommendation"));
  if (rec && ok("recommendation", rec.id)) return { kind: "recommendation", key: rec.id, recId: rec.id };
  // 8. Grocery: tomorrow's plan needs things your kitchen doesn't have (only if you track inventory)
  if (categoryActive(s, "grocery") && f.inventoryUsed && f.groceryNeeds > 0 && f.minutes >= 16 * 60 && ok("grocery", f.today)) return { kind: "grocery", key: f.today };
  return null;
}

const STATE_KEY = "popupState";
export async function getPopupState(db: FitGainDB): Promise<PopupState> {
  const v = (await db.meta.get(STATE_KEY))?.value as Partial<PopupState> | undefined;
  return { ...EMPTY_POPUP_STATE, ...v, shown: { ...(v?.shown ?? {}) }, snoozed: { ...(v?.snoozed ?? {}) } };
}
export async function markPopupShown(db: FitGainDB, c: PopupChoice, now = Date.now()) {
  const s = await getPopupState(db);
  s.shown[c.kind] = c.key;
  s.lastAt = now;
  await db.meta.put({ key: STATE_KEY, value: s });
}
export async function snoozePopup(db: FitGainDB, c: PopupChoice, minutes: number, now = Date.now()) {
  const s = await getPopupState(db);
  s.snoozed[c.kind] = now + minutes * 60000;
  if (s.shown[c.kind] === c.key) delete s.shown[c.kind]; // let it come back after the snooze
  s.lastAt = now;
  await db.meta.put({ key: STATE_KEY, value: s });
}

export async function popupFacts(db: FitGainDB, today: string, minutes: number, now = Date.now()): Promise<PopupFacts> {
  const [meals, plan, session, checkin, reviewed, recs, inv, rem, state] = await Promise.all([
    getDayMeals(db, today),
    effectivePlan(db, today),
    db.workoutSessions.where("date").equals(today).filter((s) => s.status === "completed").first(),
    db.meta.get(`checkin:${today}`),
    db.meta.get(`weekReviewed:${addDays(weekStart(today), -7)}`),
    db.recommendations.where("date").equals(today).filter((r) => r.status === "new").toArray(),
    db.inventory.toArray(),
    db.reminders.get("rem_workout"),
    getPopupState(db),
  ]);
  const inventoryUsed = inv.some((i) => i.qty > 0);
  const groceryNeeds = inventoryUsed && minutes >= 16 * 60 ? (await loadGrocery(db, "tomorrow", today, true)).rows.filter((r) => r.toBuy > 0).length : 0;
  return {
    today, minutes, now,
    meals: meals.filter((m) => m.source === "plan"),
    workout: plan ? { type: plan.type, title: plan.title, done: !!session } : null,
    workoutTime: rem?.enabled ? rem.time : "18:00",
    checkedIn: !!checkin,
    lastWeekReviewed: !!reviewed,
    newRecs: recs.map((r) => ({ id: r.id, title: r.title, severity: r.severity })),
    groceryNeeds, inventoryUsed, state,
  };
}

/* Daily health check-in */
export interface CheckIn { energy: number; appetite: number; sleepQuality: number; soreness: number; at: number }
export async function saveCheckIn(db: FitGainDB, date: string, c: Omit<CheckIn, "at">) {
  for (const [k, v] of Object.entries(c)) if (!(Number.isInteger(v) && v >= 1 && v <= 5)) throw new Error(`Choose a value for ${k}`);
  await db.meta.put({ key: `checkin:${date}`, value: { ...c, at: Date.now() } });
}
export async function getCheckIn(db: FitGainDB, date: string): Promise<CheckIn | null> {
  return ((await db.meta.get(`checkin:${date}`))?.value as CheckIn | undefined) ?? null;
}
