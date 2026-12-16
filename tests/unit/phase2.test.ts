import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildPrepTasks, loadPrep, prepNotifications, setPrepState } from "@/core/prep";
import { endMode, modeDayType, startMode } from "@/core/modes";
import { effectivePlan, scheduleRange, setDayPlan } from "@/core/schedule";
import { approveWeek, draftNextWeek } from "@/core/planner";
import { stepMinutes, scaledIngredients, logCooked, saveLeftovers } from "@/core/cooking";
import { ask, confirmEntry, parseCommand, undoEntry } from "@/core/ask";
import { DEFAULT_NOTIF_SETTINGS } from "@/core/notifySettings";
import { addDays } from "@/core/time";
import { freshDB } from "./helpers";

const TODAY = "2026-12-16"; // Wednesday
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-16T09:00:00+05:30")); });
afterAll(() => { vi.useRealTimers(); });

async function maps() {
  const db = await freshDB();
  const [t, f, r] = await Promise.all([db.mealTemplates.toArray(), db.foods.toArray(), db.recipes.toArray()]);
  return { db, templates: t, foods: new Map(f.map((x) => [x.id, x])), recipes: new Map(r.map((x) => [x.id, x])) };
}

describe("meal prep calendar", () => {
  it("derives soaking, batter, curd, eggs, pulses and vegetables from the plan, deduplicated", async () => {
    const m = await maps();
    const tasks = buildPrepTasks("2026-12-21", 7, m.templates, m.foods, m.recipes); // Mon..Sun
    const rules = new Set(tasks.map((t) => t.rule));
    for (const r of ["soak", "batter", "curd", "eggs", "pulses", "vegetables"]) expect(rules).toContain(r);
    expect(new Set(tasks.map((t) => t.id)).size).toBe(tasks.length); // no duplicate tasks
    // soaking happens the evening before the meal
    const soak = tasks.find((t) => t.rule === "soak")!;
    expect(soak.date).toBe(addDays(soak.meals[0].date, -1));
    expect(soak.start).toBe("21:00");
    // one batter batch covers several days: fewer batter tasks than idli/dosa days
    const batterDays = new Set(m.templates.filter((t) => t.items.some((i) => i.foodId === "idli" || i.foodId === "dosa")).map((t) => t.weekday));
    const batter = tasks.filter((t) => t.rule === "batter");
    expect(batter.length).toBeGreaterThan(0);
    expect(batter.length).toBeLessThanOrEqual(batterDays.size);
    expect(batter.every((b) => b.ingredients.every((i) => i.grams > 0))).toBe(true);
    // every task links meals and has a checklist
    expect(tasks.every((t) => t.meals.length > 0 && t.steps.length > 0)).toBe(true);
  });

  it("stores checklist progress and only reminds about unfinished tasks inside quiet-hour rules", async () => {
    const m = await maps();
    const { tasks, states } = await loadPrep(m.db, TODAY, 3);
    const now = Date.parse("2026-12-16T09:00:00+05:30");
    const toEpoch = (d: string, hm: string) => Date.parse(`${d}T${hm}:00+05:30`);
    const before = prepNotifications(tasks, states, DEFAULT_NOTIF_SETTINGS, now, toEpoch);
    expect(before.length).toBeGreaterThan(0);
    expect(before.every((n) => n.id.startsWith("n:") && n.category === "meal_prep" && n.at > now)).toBe(true);
    const first = tasks.find((t) => before.some((n) => n.id.endsWith(t.id)))!;
    await setPrepState(m.db, first.id, { checked: first.steps.map((_, i) => i), done: true });
    const after = await loadPrep(m.db, TODAY, 3);
    expect(prepNotifications(after.tasks, after.states, DEFAULT_NOTIF_SETTINGS, now, toEpoch).some((n) => n.id.endsWith(first.id))).toBe(false);
    const off = { ...DEFAULT_NOTIF_SETTINGS, categories: { ...DEFAULT_NOTIF_SETTINGS.categories, meal_prep: false } };
    expect(prepNotifications(tasks, states, off, now, toEpoch)).toEqual([]);
  });
});

describe("travel / busy / recovery modes", () => {
  it("changes workout days only inside the dates, keeps own changes, restores automatically", async () => {
    const db = (await maps()).db;
    const days = await scheduleRange(db, TODAY, 14);
    const strength = days.filter((d) => d.plan?.type === "strength").map((d) => d.date);
    expect(strength.length).toBeGreaterThan(1);
    const targets = await db.targets.toArray();
    const mode = await startMode(db, { kind: "travel", start: strength[0], end: strength[0] });
    expect((await effectivePlan(db, strength[0]))?.type).toBe("walk_mobility");
    expect((await effectivePlan(db, strength[1]))?.type).toBe("strength"); // after the end date: normal plan
    await setDayPlan(db, strength[0], "strength"); // your own change wins over the mode
    expect((await effectivePlan(db, strength[0]))?.type).toBe("strength");
    await setDayPlan(db, strength[0], null);
    expect((await effectivePlan(db, strength[0]))?.type).toBe("walk_mobility");
    await expect(startMode(db, { kind: "busy", start: strength[0], end: strength[0] })).rejects.toThrow(/already covers/);
    await endMode(db, mode.id, TODAY);
    expect(await db.targets.toArray()).toEqual(targets); // food targets untouched
    expect(modeDayType("recovery", "strength")).toBe("active_recovery");
    expect(modeDayType("busy", "strength")).toBeNull();
    await expect(startMode(db, { kind: "travel", start: TODAY, end: "2026-12-01" })).rejects.toThrow(/End date/);
  });

  it("Ask FitGain can propose a mode and undo it", async () => {
    expect(parseCommand("I'm travelling until Sunday", TODAY)).toMatchObject({ intent: "start_mode", args: { kind: "travel", end: "2026-12-20" } });
    const db = (await maps()).db;
    const e = await ask(db, "busy days until friday");
    expect(e.status).toBe("proposed");
    await confirmEntry(db, e.id);
    expect(await db.modes.count()).toBe(1);
    await undoEntry(db, e.id);
    expect(await db.modes.count()).toBe(0);
  });
});

describe("weekly planning engine", () => {
  it("drafts next week without changing anything, then approves with versions saved", async () => {
    const db = (await maps()).db;
    const before = await db.mealTemplates.toArray();
    const d = await draftNextWeek(db, TODAY);
    expect(d.weekStart).toBe("2026-12-21");
    expect(d.days).toHaveLength(7);
    expect(d.costNow).toBeGreaterThan(0);
    expect(d.prep.length).toBeGreaterThan(0);
    expect(d.objectives.length).toBeGreaterThan(3);
    expect(await db.mealTemplates.toArray()).toEqual(before); // draft writes nothing
    expect(await db.planVersions.count()).toBe(0);
    expect(d.suggestions.every((s) => s.kcal >= 0 && s.protein >= 0)).toBe(true); // only additions

    const pick = d.suggestions.slice(0, 1);
    await approveWeek(db, d, pick.map((s) => s.id));
    if (pick.length) {
      const versions = await db.planVersions.orderBy("createdAt").toArray();
      expect(versions.map((v) => v.source)).toEqual(["before_change", "weekly_planner"]);
      expect(versions[0].mealTemplates).toEqual(before);
      const t = await db.mealTemplates.get(pick[0].templateId);
      expect(t?.items.some((i) => i.foodId === pick[0].foodId)).toBe(true);
    }
    expect((await db.meta.get("weekApproved:2026-12-21"))?.value).toBeTruthy();
  });
});

describe("cooking mode", () => {
  it("reads step times, scales ingredients, logs a serving and stores leftovers", async () => {
    expect(stepMinutes("Steam in greased idli plates for 10–12 minutes.")).toBe(12);
    expect(stepMinutes("Soak separately for 5 hours.")).toBe(300);
    expect(stepMinutes("Pressure-cook 3 whistles")).toBeNull();
    const m = await maps();
    const r = [...m.recipes.values()].find((x) => x.foodId && x.steps.length)!;
    const double = scaledIngredients(r, r.servings * 2, m.foods);
    expect(double[0].qty).toBeCloseTo(Math.round(r.ingredients[0].qty * 2 * 10) / 10, 5);
    const log = await logCooked(m.db, r, 1);
    expect(log.items[0].status).toBe("eaten");
    const g = await saveLeftovers(m.db, r, 2);
    expect((await m.db.inventory.get(r.foodId!))?.qty).toBe(g);
    await expect(saveLeftovers(m.db, r, 0)).rejects.toThrow();
  });
});
