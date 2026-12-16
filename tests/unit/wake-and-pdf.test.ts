import { describe, expect, it } from "vitest";
import { openFitGainDB } from "@/core/db";
import { ensureSeeded, defaultReminders } from "@/core/seed";
import { planNotifications, type DayFacts } from "@/core/notifyPlan";
import { DEFAULT_NOTIF_SETTINGS, mergeSettings } from "@/core/notifySettings";
import { zonedEpoch } from "@/core/time";
import { buildPlanTable, planTableHtml } from "@/core/mealPlanPdf";
import { getDayMeals, materializeDay, skipMeal } from "@/core/mealLog";
import { nodeDriver } from "../nodeDriver";
import { freshDB } from "./helpers";

const TODAY = "2026-12-16";
const IST = (d: string, hm: string) => zonedEpoch(d, hm, "Asia/Kolkata");
const day = (date: string): DayFacts => ({
  date, meals: [{ slot: "breakfast", time: "08:30", title: "Breakfast", preview: "", logged: false }],
  workout: { type: "strength", title: "Full-body strength", done: false }, waterMl: null, waterTarget: 2500, weighed: false,
});
const wakeAt = (enabled: boolean, time = "06:00") => defaultReminders().map((r) => (r.id === "rem_wake" ? { ...r, enabled, time } : r));

describe("wake-up alarm", () => {
  it("is off until switched on", () => {
    const p = planNotifications({ now: IST(TODAY, "05:00"), days: [day(TODAY)], reminders: wakeAt(false), settings: mergeSettings(DEFAULT_NOTIF_SETTINGS), toEpoch: IST });
    expect(p.some((n) => n.category === "wake")).toBe(false);
  });
  it("rings inside quiet hours, in every mode, and mentions the day ahead", () => {
    const s = mergeSettings({ ...DEFAULT_NOTIF_SETTINGS, mode: "minimal" }); // quiet hours 22:45–06:30 by default
    const p = planNotifications({ now: IST(TODAY, "05:00"), days: [day(TODAY)], reminders: wakeAt(true, "06:00"), settings: s, toEpoch: IST });
    const w = p.find((n) => n.category === "wake")!;
    expect(w.hm).toBe("06:00");
    expect(w.body).toMatch(/Breakfast at 08:30.*Full-body strength/);
  });
  it("existing installs get the alarm switched off; new profiles too", async () => {
    const owner = await freshDB();
    expect((await owner.reminders.get("rem_wake"))?.enabled).toBe(false);
    await owner.reminders.delete("rem_wake"); // as on a phone from before this version
    await ensureSeeded(owner);
    expect((await owner.reminders.get("rem_wake"))?.enabled).toBe(false);
    const n = await openFitGainDB(nodeDriver());
    await ensureSeeded(n, "neutral");
    expect((await n.reminders.get("rem_wake"))?.enabled).toBe(false);
  });
});

describe("meal plan PDF table", () => {
  it("one row per day, one column per meal time, with amounts and totals", async () => {
    const db = await freshDB();
    const t = await buildPlanTable(db, "2026-12-21", 7);
    expect(t.rows.length).toBe(7);
    expect(t.slots[0]).toBe("morning");
    expect(t.slots).toContain("dinner");
    const mon = t.rows[0];
    expect(mon.cells.breakfast?.items.length).toBeGreaterThan(0);
    expect(mon.cells.breakfast?.items[0]).toMatch(/ – /);
    expect(mon.kcal).toBeGreaterThan(1500);
    const html = planTableHtml(t);
    expect((html.match(/<tr>/g) ?? []).length).toBe(8); // header + 7 days
    expect(html).toContain("A4 landscape");
  });
  it("uses the day's real log once started (a skipped meal is left out) and Tamil names when chosen", async () => {
    const db = await freshDB();
    const date = "2026-12-21";
    await materializeDay(db, date);
    const lunch = (await getDayMeals(db, date)).find((m) => m.slot === "lunch")!;
    await skipMeal(db, lunch.id);
    const t = await buildPlanTable(db, date, 1, "ta");
    expect(t.rows[0].cells.lunch).toBeUndefined();
    expect(planTableHtml(t)).toContain("காலை உணவு");
  });
  it("refuses silly lengths", async () => {
    await expect(buildPlanTable(await freshDB(), TODAY, 60)).rejects.toThrow();
  });
});
