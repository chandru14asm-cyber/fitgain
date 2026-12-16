/// <reference types="node" />
import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openFitGainDB } from "@/core/db";
import { ensureSeeded } from "@/core/seed";
import { completeMeal, getDayMeals, materializeDay, updateMealMeta } from "@/core/mealLog";
import { planNotifications, PLAN_BUDGET, type DayFacts } from "@/core/notifyPlan";
import { DEFAULT_NOTIF_SETTINGS, inQuietHours, mergeSettings, saveNotifSettings, getNotifSettings, type NotifSettings } from "@/core/notifySettings";
import { addNotification, buildDayFacts, clearNotifications, listNotifications, markAllRead, reconcileLedger, unreadCount, upcoming } from "@/core/notifyHistory";
import { choosePopup, EMPTY_POPUP_STATE, markPopupShown, popupFacts, saveCheckIn, snoozePopup, type PopupFacts } from "@/core/popups";
import { checkAchievements } from "@/core/achievements";
import { defaultReminders } from "@/core/seed";
import { setDayPlan } from "@/core/schedule";
import { addWater } from "@/core/quick";
import { zonedEpoch } from "@/core/time";
import { nodeDriver } from "../nodeDriver";
import { freshDB } from "./helpers";

const TODAY = "2026-12-16"; // Wednesday
const IST = (d: string, hm: string) => zonedEpoch(d, hm, "Asia/Kolkata");
const settings = (p: Partial<NotifSettings> = {}) => mergeSettings({ ...DEFAULT_NOTIF_SETTINGS, ...p });

function facts(over: Partial<DayFacts> = {}): DayFacts {
  return {
    date: TODAY,
    meals: [
      { slot: "breakfast", time: "08:30", title: "Breakfast", preview: "Idli, Sambar · 480 kcal", logged: false, mealId: "m1" },
      { slot: "lunch", time: "13:30", title: "Lunch", preview: "Rice, Dal · 650 kcal", logged: false, mealId: "m2" },
    ],
    workout: { type: "strength", title: "Full-body strength", done: false },
    waterMl: 500, waterTarget: 3000, weighed: false, ...over,
  };
}
const plan = (f: DayFacts[], s = settings(), now = IST(TODAY, "06:00")) =>
  planNotifications({ now, days: f, reminders: defaultReminders(), settings: s, toEpoch: (d, hm) => IST(d, hm) });

describe("time zone handling", () => {
  it("converts local times to the right instant", () => {
    expect(new Date(zonedEpoch("2026-12-16", "07:00", "Asia/Kolkata")).toISOString()).toBe("2026-12-16T01:30:00.000Z");
    // New York in summer (EDT, UTC-4) and winter (EST, UTC-5)
    expect(new Date(zonedEpoch("2026-07-01", "09:00", "America/New_York")).toISOString()).toBe("2026-07-01T13:00:00.000Z");
    expect(new Date(zonedEpoch("2026-12-01", "09:00", "America/New_York")).toISOString()).toBe("2026-12-01T14:00:00.000Z");
  });
  it("handles quiet hours across midnight", () => {
    const s = settings();
    expect(inQuietHours(s, "23:30")).toBe(true);
    expect(inQuietHours(s, "05:00")).toBe(true);
    expect(inQuietHours(s, "07:00")).toBe(false);
    expect(inQuietHours(settings({ quietHours: { enabled: false, start: "22:45", end: "06:30" } }), "23:30")).toBe(false);
  });
});

describe("smart notification rules", () => {
  it("schedules meal reminders and cancels the one already logged", () => {
    const before = plan([facts()]);
    expect(before.some((n) => n.id === `n:${TODAY}:rem_lunch`)).toBe(true);
    const after = plan([facts({ meals: facts().meals.map((m) => (m.slot === "lunch" ? { ...m, logged: true } : m)) })]);
    expect(after.some((n) => n.id === `n:${TODAY}:rem_lunch`)).toBe(false);
    expect(after.some((n) => n.id === `n:${TODAY}:rem_breakfast`)).toBe(true);
    const lunch = before.find((n) => n.id === `n:${TODAY}:rem_lunch`)!;
    expect(lunch.url).toBe("/meal/m2");
    expect(lunch.actions).toBe("meal");
    expect(lunch.body).toContain("Rice, Dal");
  });

  it("follows a changed meal time", () => {
    const moved = plan([facts({ meals: facts().meals.map((m) => (m.slot === "lunch" ? { ...m, time: "14:15" } : m)) })]);
    expect(moved.find((n) => n.id === `n:${TODAY}:rem_lunch`)!.at).toBe(IST(TODAY, "14:15"));
  });

  it("stops water reminders once the daily target is reached", () => {
    expect(plan([facts()]).filter((n) => n.category === "water").length).toBeGreaterThan(3);
    expect(plan([facts({ waterMl: 3000 })]).filter((n) => n.category === "water")).toHaveLength(0);
  });

  it("skips the workout reminder once done, on rest days, and on walk days unless Detailed", () => {
    const has = (f: DayFacts, s?: NotifSettings) => plan([f], s).some((n) => n.category === "workout");
    expect(has(facts())).toBe(true);
    expect(has(facts({ workout: { type: "strength", title: "x", done: true } }))).toBe(false);
    expect(has(facts({ workout: { type: "rest", title: "Rest", done: false } }))).toBe(false);
    expect(has(facts({ workout: { type: "walk_mobility", title: "Walk", done: false } }))).toBe(false);
    expect(has(facts({ workout: { type: "walk_mobility", title: "Walk", done: false } }), settings({ mode: "detailed" }))).toBe(true);
    expect(has(facts({ workout: { type: "run", title: "Easy run", done: false } }))).toBe(true);
  });

  it("skips the weigh-in reminder after weighing", () => {
    expect(plan([facts()]).some((n) => n.category === "weight")).toBe(true);
    expect(plan([facts({ weighed: true })]).some((n) => n.category === "weight")).toBe(false);
  });

  it("respects modes, categories, quiet hours and past times", () => {
    const minimal = plan([facts()], settings({ mode: "minimal" }));
    expect(new Set(minimal.map((n) => n.category))).toEqual(new Set(["meal", "workout"]));
    const noMeals = plan([facts()], settings({ categories: { ...DEFAULT_NOTIF_SETTINGS.categories, meal: false } }));
    expect(noMeals.some((n) => n.category === "meal")).toBe(false);
    const quiet = plan([facts()], settings({ quietHours: { enabled: true, start: "08:00", end: "09:00" } }));
    expect(quiet.some((n) => n.id === `n:${TODAY}:rem_breakfast`)).toBe(false);
    const late = plan([facts()], settings(), IST(TODAY, "12:00"));
    expect(late.every((n) => n.at > IST(TODAY, "12:00"))).toBe(true);
  });

  it("never sends two notifications in the same minute and stays inside the iPhone limit", () => {
    const days = Array.from({ length: 7 }, (_, i) => facts({ date: `2026-12-${16 + i}`, waterMl: i === 0 ? 0 : null }));
    const p = plan(days, settings({ mode: "detailed", followUps: true }));
    const minutes = p.map((n) => Math.floor(n.at / 60000));
    expect(new Set(minutes).size).toBe(minutes.length);
    expect(new Set(p.map((n) => n.id)).size).toBe(p.length);
    expect(p.length).toBeLessThanOrEqual(PLAN_BUDGET);
    // same input → same ids (re-sync never duplicates)
    expect(plan(days, settings({ mode: "detailed", followUps: true })).map((n) => n.id)).toEqual(p.map((n) => n.id));
  });

  it("only sends meal follow-ups when you turned them on, and words them as a question", () => {
    expect(plan([facts()]).some((n) => n.id.endsWith(":f"))).toBe(false);
    const f = plan([facts()], settings({ followUps: true })).find((n) => n.id === `n:${TODAY}:rem_lunch:f`)!;
    expect(f.at).toBe(IST(TODAY, "14:15"));
    expect(f.title).toMatch(/\?$/);
    expect(f.body).toMatch(/If not, no problem/);
  });
});

describe("ledger, history and the database", () => {
  it("reconciles: schedules new, cancels removed, moves shown ones to history, no duplicates", async () => {
    const db = await freshDB();
    const p1 = plan([facts()]);
    const r1 = await reconcileLedger(db, p1, IST(TODAY, "06:00"));
    expect(r1.toSchedule).toHaveLength(p1.length);
    expect(r1.toCancel).toHaveLength(0);
    const r2 = await reconcileLedger(db, p1, IST(TODAY, "06:00"));
    expect(r2.toSchedule).toHaveLength(0); // nothing changed → nothing rescheduled
    // lunch logged at 12:00 → its reminder is cancelled; breakfast (08:30) has been shown
    const p2 = plan([facts({ meals: facts().meals.map((m) => (m.slot === "lunch" ? { ...m, logged: true } : m)) })], settings(), IST(TODAY, "12:00"));
    const r3 = await reconcileLedger(db, p2, IST(TODAY, "12:00"));
    expect(r3.toCancel).toContain(`n:${TODAY}:rem_lunch`);
    expect(r3.delivered).toContain(`n:${TODAY}:rem_breakfast`);
    const hist = await listNotifications(db);
    expect(hist.some((h) => h.id === `h:n:${TODAY}:rem_breakfast`)).toBe(true);
    expect(hist.some((h) => h.title.includes("Lunch"))).toBe(false);
    await reconcileLedger(db, p2, IST(TODAY, "12:00"));
    expect((await listNotifications(db)).filter((h) => h.id === `h:n:${TODAY}:rem_breakfast`)).toHaveLength(1);
    expect((await upcoming(db, IST(TODAY, "12:00"))).every((u) => u.at > IST(TODAY, "12:00"))).toBe(true);
  });

  it("builds facts from real logs: a logged meal and water drop out of the plan", async () => {
    const db = await freshDB();
    await materializeDay(db, TODAY);
    const meals = await getDayMeals(db, TODAY);
    const lunch = meals.find((m) => m.slot === "lunch")!;
    await completeMeal(db, lunch.id);
    await updateMealMeta(db, meals.find((m) => m.slot === "dinner")!.id, { time: "21:15" });
    await addWater(db, 3000, TODAY);
    await setDayPlan(db, TODAY, "rest");
    const f = await buildDayFacts(db, TODAY, 3);
    expect(f).toHaveLength(3);
    expect(f[0].meals.find((m) => m.slot === "lunch")!.logged).toBe(true);
    expect(f[1].meals.every((m) => !m.logged && !m.mealId)).toBe(true);
    const p = planNotifications({ now: IST(TODAY, "06:00"), days: f, reminders: await db.reminders.toArray(), settings: await getNotifSettings(db), toEpoch: (d, hm) => IST(d, hm) });
    const todays = p.filter((n) => n.date === TODAY);
    expect(todays.some((n) => n.id.includes("rem_lunch"))).toBe(false);
    expect(todays.find((n) => n.id.includes("rem_dinner"))!.at).toBe(IST(TODAY, "21:15"));
    expect(todays.some((n) => n.category === "water")).toBe(false);
    expect(todays.some((n) => n.category === "workout")).toBe(false);
    expect(p.some((n) => n.date !== TODAY && n.category === "water")).toBe(true);
  });

  it("stores history in SQLite: unread, mark read, clear, and survives a restart", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "fgn-")), "fitgain.db");
    const d1 = nodeDriver(file);
    const db1 = await openFitGainDB(d1);
    await ensureSeeded(db1);
    await addNotification(db1, { id: "x1", category: "meal", kind: "reminder", title: "Lunch time" });
    await addNotification(db1, { id: "x1", category: "meal", kind: "reminder", title: "Lunch time" }); // duplicate ignored
    await addNotification(db1, { id: "x2", category: "water", kind: "reminder", title: "Water break" });
    await saveNotifSettings(db1, { mode: "minimal", quietHours: { enabled: true, start: "23:00", end: "06:00" } });
    d1.raw.close();
    const db2 = await openFitGainDB(nodeDriver(file));
    expect(await unreadCount(db2)).toBe(2);
    expect((await getNotifSettings(db2)).mode).toBe("minimal");
    await markAllRead(db2);
    expect(await unreadCount(db2)).toBe(0);
    await addNotification(db2, { id: "x3", category: "report", kind: "info", title: "Report" });
    await clearNotifications(db2, true);
    expect((await listNotifications(db2)).map((n) => n.id)).toEqual(["x3"]);
    await expect(saveNotifSettings(db2, { snoozeMin: 1 })).rejects.toThrow(/Snooze/);
  });

  it("upgrades an existing v1 database without losing data", async () => {
    const d = nodeDriver();
    const db = await openFitGainDB(d);
    await ensureSeeded(db);
    await db.weights.add({ id: "keep", date: TODAY, time: "07:00", kg: 60, note: "" });
    await d.exec("DROP TABLE notifications; DROP TABLE achievements; PRAGMA user_version = 1");
    const db2 = await openFitGainDB(d);
    expect(await db2.weights.get("keep")).toBeTruthy();
    await addNotification(db2, { category: "system", kind: "info", title: "hello" });
    expect(await db2.notifications.count()).toBe(1);
  });
});

describe("app-opening pop-ups", () => {
  const base = (over: Partial<PopupFacts> = {}): PopupFacts => ({
    today: TODAY, minutes: 8 * 60, now: IST(TODAY, "08:00"),
    meals: [{ id: "m1", title: "Breakfast", time: "08:30", status: "upcoming", slot: "breakfast" }],
    workout: { type: "strength", title: "Full-body strength", done: false }, workoutTime: "18:00",
    checkedIn: false, lastWeekReviewed: true, newRecs: [], groceryNeeds: 0, inventoryUsed: false, state: EMPTY_POPUP_STATE, ...over,
  });
  const s = settings();

  it("shows one pop-up, the most relevant", () => {
    expect(choosePopup(base(), s)?.kind).toBe("briefing");
    // a meal 45 minutes overdue beats the briefing
    expect(choosePopup(base({ minutes: 9 * 60 + 15 }), s)).toMatchObject({ kind: "pendingMeal", mealId: "m1" });
    expect(choosePopup(base({ minutes: 19 * 60, meals: [] }), s)?.kind).toBe("pendingWorkout");
    expect(choosePopup(base({ minutes: 19 * 60, meals: [], workout: { type: "strength", title: "x", done: true } }), s)?.kind).toBe("checkin");
    expect(choosePopup(base({ minutes: 21 * 60 + 30, meals: [], workout: null, checkedIn: true }), s)?.kind).toBe("evening");
  });

  it("briefing once per day, cooldown between pop-ups, snooze, and switching off", () => {
    expect(choosePopup(base({ state: { shown: { briefing: TODAY }, snoozed: {}, lastAt: 0 }, minutes: 8 * 60, meals: [] }), s)?.kind).not.toBe("briefing");
    expect(choosePopup(base({ state: { shown: {}, snoozed: {}, lastAt: IST(TODAY, "07:55") } }), s)).toBeNull();
    expect(choosePopup(base({ state: { shown: {}, snoozed: { briefing: IST(TODAY, "09:00") }, lastAt: 0 }, meals: [] }), s)?.kind).not.toBe("briefing");
    expect(choosePopup(base({ meals: [] }), settings({ popupOff: ["briefing"] }))?.kind).not.toBe("briefing");
    expect(choosePopup(base(), settings({ openPopups: false }))).toBeNull();
  });

  it("weekly summary early in the week until last week is reviewed; grocery only with inventory", () => {
    const mon = { today: "2026-12-14", minutes: 13 * 60, now: IST("2026-12-14", "13:00"), meals: [], workout: null, checkedIn: true };
    expect(choosePopup(base({ ...mon, lastWeekReviewed: false }), s)?.kind).toBe("weekly");
    expect(choosePopup(base({ ...mon }), s)).toBeNull();
    expect(choosePopup(base({ ...mon, minutes: 17 * 60, groceryNeeds: 4, inventoryUsed: true }), s)?.kind).toBe("grocery");
    expect(choosePopup(base({ ...mon, minutes: 17 * 60, groceryNeeds: 4, inventoryUsed: false }), s)).toBeNull();
  });

  it("reads real data and remembers what was shown", async () => {
    const db = await freshDB();
    await materializeDay(db, TODAY);
    let f = await popupFacts(db, TODAY, 7 * 60 + 20, IST(TODAY, "07:20"));
    const c = choosePopup(f, s)!;
    expect(c.kind).toBe("briefing");
    await markPopupShown(db, c, IST(TODAY, "07:20"));
    // at 08:00 the 07:00 meal isn't logged → that takes priority (asked, not assumed missed)
    expect(choosePopup(await popupFacts(db, TODAY, 8 * 60, IST(TODAY, "08:00")), s)?.kind).toBe("pendingMeal");
    f = await popupFacts(db, TODAY, 10 * 60, IST(TODAY, "10:00"));
    expect(choosePopup(f, s)?.kind).not.toBe("briefing");
    await saveCheckIn(db, TODAY, { energy: 4, appetite: 3, sleepQuality: 4, soreness: 2 });
    expect((await popupFacts(db, TODAY, 10 * 60)).checkedIn).toBe(true);
    await expect(saveCheckIn(db, TODAY, { energy: 9, appetite: 3, sleepQuality: 4, soreness: 2 })).rejects.toThrow();
    await snoozePopup(db, { kind: "evening", key: TODAY }, 60, IST(TODAY, "21:00"));
    f = await popupFacts(db, TODAY, 21 * 60 + 10, IST(TODAY, "21:30"));
    expect(choosePopup(f, s)?.kind).not.toBe("evening");
  });
});

describe("achievements", () => {
  it("unlocks once for healthy habits and records it in the notification centre", async () => {
    const db = await freshDB();
    expect(await checkAchievements(db, TODAY)).toHaveLength(0);
    await materializeDay(db, TODAY);
    await completeMeal(db, (await getDayMeals(db, TODAY))[0].id);
    const first = await checkAchievements(db, TODAY);
    expect(first.map((a) => a.id)).toEqual(["first_meal"]);
    expect(await checkAchievements(db, TODAY)).toHaveLength(0); // never twice
    expect((await listNotifications(db)).some((n) => n.kind === "achievement" && n.title === "First meal logged")).toBe(true);
  });

  it("uses the 7-day average weight for milestones, not one weigh-in", async () => {
    const db = await freshDB();
    // a steady pace (well under 0.5 kg/week) since the start; fast gains are not rewarded
    await db.profile.update("me", { startDate: "2026-06-01" });
    await db.weights.add({ id: "a", date: TODAY, time: "07:00", kg: 66, note: "" });
    expect((await checkAchievements(db, TODAY)).some((a) => a.id === "weight_milestone_1")).toBe(false);
    await db.weights.add({ id: "b", date: "2026-12-15", time: "07:00", kg: 65.2, note: "" });
    await db.weights.add({ id: "c", date: "2026-12-14", time: "07:00", kg: 65.1, note: "" });
    expect((await checkAchievements(db, TODAY)).some((a) => a.id === "weight_milestone_1")).toBe(true);
  });
});
