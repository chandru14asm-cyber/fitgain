import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { migrate, MIGRATIONS } from "@/core/db";
import { exportBackup, importBackup } from "@/core/backup";
import { allTags, dayLinks, exportJournalText, saveJournalEntry, searchJournal, weeklySummary, deleteJournalEntry, restoreJournalEntry } from "@/core/journal";
import { addMilestone, currentValue, paceNote, progressFraction, reviewGoal, saveGoal, setGoalStatus, toggleMilestone, goalStatus } from "@/core/goals";
import { REGIONS, regionChange, regionSeries, periodRange, relatedExercises } from "@/core/bodyMap";
import { archiveVersion, comparePlans, currentSnapshot, duplicateVersion, ensureBaselineVersion, hasUnsavedChanges, listVersions, renameVersion, restoreVersion, saveVersion } from "@/core/planHistory";
import { applyFix, dismissIssue, scan, undoCorrection } from "@/core/dataQuality";
import { completeMeal, getDayMeals, materializeDay } from "@/core/mealLog";
import type { BodyMeasurement } from "@/core/types";
import { freshDB } from "./helpers";
import { nodeDriver } from "../nodeDriver";

const TODAY = "2026-12-16";
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-16T09:00:00+05:30")); });
afterAll(() => { vi.useRealTimers(); });

describe("migration v5", () => {
  it("adds journal, goals and corrections to a v4 database without touching data", async () => {
    const d = nodeDriver();
    for (const m of MIGRATIONS.filter((x) => x.version <= 4)) await m.up(d);
    await d.exec("PRAGMA user_version = 4");
    await d.run(`INSERT INTO "weights" ("pk", data) VALUES ('w1', '{"id":"w1","date":"2026-12-01","time":"07:00","kg":60,"note":""}')`);
    expect(await migrate(d)).toBe(MIGRATIONS[MIGRATIONS.length - 1].version);
    expect((await d.all<{ n: number }>(`SELECT COUNT(*) AS n FROM "weights"`))[0].n).toBe(1);
    for (const t of ["journal", "goals", "corrections"]) expect(await d.all(`SELECT COUNT(*) AS n FROM "${t}"`)).toHaveLength(1);
    expect(await migrate(d)).toBe(MIGRATIONS[MIGRATIONS.length - 1].version);
  });
});

describe("journal", () => {
  it("saves, searches by text and tag, summarises a week, exports, and survives backup", async () => {
    const db = await freshDB();
    await expect(saveJournalEntry(db, { date: TODAY })).rejects.toThrow();
    const a = await saveJournalEntry(db, { date: "2026-12-14", text: "Felt hungry after dinner", appetite: 4, energy: 3, tags: ["#Hunger", "dinner", "hunger"], achievements: "Finished all meals" });
    await saveJournalEntry(db, { date: "2026-12-15", text: "Sore legs", soreness: 5, energy: 5, private: true, tags: "legs, sore" });
    expect(a.tags).toEqual(["hunger", "dinner"]);
    const all = await db.journal.toArray();
    expect(searchJournal(all, "hungry").map((e) => e.date)).toEqual(["2026-12-14"]);
    expect(searchJournal(all, "", "legs")).toHaveLength(1);
    expect(allTags(all).map((t) => t.tag)).toContain("hunger");
    const w = weeklySummary(all, "2026-12-14");
    expect(w.entries).toBe(2);
    expect(w.averages.energy).toBe(4);
    expect(w.averages.appetite).toBe(4);
    expect(w.averages.mood).toBeUndefined();
    expect(exportJournalText([all.find((e) => e.private)!])).toContain("Sore legs");
    await materializeDay(db, "2026-12-14");
    const meals = await getDayMeals(db, "2026-12-14");
    await completeMeal(db, meals[0].id);
    const links = await dayLinks(db, "2026-12-14");
    expect(links.mealsDone).toBe(1);
    await deleteJournalEntry(db, a.id);
    await restoreJournalEntry(db, a);
    const json = await exportBackup(db, { includePhotos: false });
    const db2 = await freshDB();
    await importBackup(db2, json);
    expect(await db2.journal.count()).toBe(2);
  });
});

describe("goals", () => {
  it("computes progress from your records, never invents data", async () => {
    const db = await freshDB();
    expect(progressFraction(50, 60, 55)).toBe(0.5);
    expect(progressFraction(8, 7, 7.5)).toBe(0.5);
    expect(progressFraction(50, 60, null)).toBe(0);
    await db.weights.clear();
    const g = await saveGoal(db, { name: "Reach 60 kg", category: "weight_gain", targetValue: 60, startValue: 50 }, TODAY);
    expect(g.metric).toBe("weight_kg");
    expect(await currentValue(db, g, TODAY)).toBeNull();
    await expect(reviewGoal(db, g.id, TODAY)).rejects.toThrow(/Not enough records/);
    await db.weights.put({ id: "a", date: "2026-12-10", time: "07:00", kg: 52, note: "" });
    await db.weights.put({ id: "b", date: "2026-12-15", time: "07:00", kg: 55, note: "" });
    await addMilestone(db, g.id, "Halfway", 55);
    await addMilestone(db, g.id, "Buy new clothes", null);
    const r = await reviewGoal(db, g.id, TODAY);
    expect(r.history).toEqual([{ date: TODAY, value: 55, note: "" }]);
    expect(r.milestones[0].reachedOn).toBe(TODAY);
    expect(r.milestones[1].reachedOn).toBeNull();
    await toggleMilestone(db, g.id, r.milestones[1].id, TODAY);
    expect((await db.goals.get(g.id))!.milestones[1].reachedOn).toBe(TODAY);
    const st = await goalStatus(db, r, TODAY);
    expect(st.fraction).toBe(0.5);
    expect(st.reviewDue).toBe(false);
    await setGoalStatus(db, g.id, "paused");
    expect((await db.goals.get(g.id))!.status).toBe("paused");
  });
  it("manual goals use the values you enter, and fast gain gets a gentle note", async () => {
    const db = await freshDB();
    const g = await saveGoal(db, { name: "Monthly food budget", category: "budget", targetValue: 4000, startValue: 5000, metric: "manual", unit: "₹" }, TODAY);
    const r = await reviewGoal(db, g.id, TODAY, 4500, "good week");
    expect(r.history[0].value).toBe(4500);
    expect(progressFraction(5000, 4000, 4500)).toBe(0.5);
    const ws = [{ date: "2026-11-20", kg: 50 }, { date: "2026-12-15", kg: 56 }];
    expect(paceNote({ metric: "weight_kg" }, ws, TODAY)).toMatch(/steady pace/);
    expect(paceNote({ metric: "weight_kg" }, [{ date: "2026-11-20", kg: 50 }, { date: "2026-12-15", kg: 51 }], TODAY)).toBeNull();
  });
  it("measures sleep from logged nights", async () => {
    const db = await freshDB();
    await db.sleep.put({ id: "s1", date: "2026-12-15", bedtime: "23:00", wake: "07:00", minutes: 480, quality: 4, note: "" });
    await db.sleep.put({ id: "s2", date: "2026-12-14", bedtime: "23:00", wake: "06:00", minutes: 420, quality: 3, note: "" });
    expect(await currentValue(db, { metric: "sleep_hours_avg", history: [], startValue: 0 }, TODAY)).toBe(7.5);
  });
});

const m = (id: string, date: string, over: Partial<BodyMeasurement>): BodyMeasurement => ({
  id, date, chest: null, waist: null, shoulders: null, bicepsL: null, bicepsR: null, forearm: null, thigh: null, calf: null,
  appetite: null, energy: null, digestion: null, sleepQuality: null, ...over,
} as BodyMeasurement);

describe("body map", () => {
  const ms = [m("1", "2026-09-01", { waist: 70, bicepsL: 28, bicepsR: 29 }), m("2", "2026-11-20", { waist: 72, bicepsL: 29, bicepsR: 29 }), m("3", "2026-12-14", { waist: 72.2, bicepsL: 30, bicepsR: 30 })];
  it("averages arms, labels direction without judging it, and says when data is thin", () => {
    expect(regionSeries("upperArm", ms).map((p) => p.value)).toEqual([28.5, 29, 30]);
    const arm = regionChange("upperArm", ms, "2026-11-16", "2026-12-16");
    expect(arm).toMatchObject({ change: "up", deltaCm: 1.5 });
    expect(regionChange("waist", ms, "2026-11-25", "2026-12-16").change).toBe("steady");
    expect(regionChange("back", ms, "2026-11-16", "2026-12-16").change).toBe("none");
    expect(regionChange("chest", ms, "2026-11-16", "2026-12-16").latest).toBeNull();
    const short = regionChange("waist", ms, "2026-12-09", "2026-12-16");
    expect(short.baseline?.date).toBe("2026-11-20");
    const inside = regionChange("waist", ms, "2026-08-01", "2026-12-16");
    expect(inside.deltaCm).toBe(2.2);
    expect(periodRange(TODAY, "7")).toEqual({ from: "2026-12-09", to: TODAY });
    expect(REGIONS).toHaveLength(8);
  });
  it("lists related exercises from the exercise library", async () => {
    const db = await freshDB();
    const ex = await db.exercises.toArray();
    expect(relatedExercises("upperArm", ex).length).toBeGreaterThan(0);
    expect(relatedExercises("shoulders", ex).every((e) => e.kind === "strength")).toBe(true);
  });
});

describe("plan history", () => {
  it("saves versions, compares, restores safely and never touches logs", async () => {
    const db = await freshDB();
    expect(await ensureBaselineVersion(db)).not.toBeNull();
    expect(await ensureBaselineVersion(db)).toBeNull();
    expect(await hasUnsavedChanges(db)).toBe(false);
    await materializeDay(db, TODAY);
    const logsBefore = JSON.stringify(await db.mealLogs.toArray());
    const tpls = await db.mealTemplates.toArray();
    const t = tpls.find((x) => x.items.length > 0)!;
    await db.mealTemplates.put({ ...t, items: t.items.map((i, k) => (k === 0 ? { ...i, qty: i.qty + 20 } : i)) });
    const plan = (await db.workoutPlan.toArray()).find((p) => p.main.length)!;
    await db.workoutPlan.put({ ...plan, main: plan.main.map((e, k) => (k === 0 ? { ...e, sets: Math.min(10, e.sets + 1) } : e)) });
    expect(await hasUnsavedChanges(db)).toBe(true);
    const v2 = await saveVersion(db, { name: "More food", reason: "gaining slowly", source: "manual" });
    expect(v2.changes.length).toBe(2);
    expect(v2.source).toBe("manual");
    const versions = await listVersions(db);
    expect(versions).toHaveLength(2);
    const base = versions.find((v) => v.name === "Original plan")!;
    const ctx = { foods: await db.foods.toArray(), recipes: await db.recipes.toArray(), prices: await db.prices.toArray(), exercises: await db.exercises.toArray() };
    const cmp = comparePlans(base, v2, ctx);
    expect(cmp.meals).toHaveLength(1);
    expect(cmp.workouts).toHaveLength(1);
    expect(cmp.sets!.b - cmp.sets!.a).toBe(1);
    expect(cmp.nutrition!.b.kcal).toBeGreaterThanOrEqual(cmp.nutrition!.a.kcal);
    expect(cmp.cost!.a).toBeGreaterThan(0);
    // restore the original
    await db.mealTemplates.put({ ...t, title: "Edited again" });
    const res = await restoreVersion(db, base.id, "going back");
    expect(res.savedBefore.source).toBe("before_change");
    const cur = await currentSnapshot(db);
    expect(JSON.stringify(cur.mealTemplates.find((x) => x.id === t.id))).toBe(JSON.stringify(base.mealTemplates!.find((x) => x.id === t.id)));
    expect(JSON.stringify(await db.mealLogs.toArray())).toBe(logsBefore);
    expect((await listVersions(db)).length).toBe(3);
    // duplicate / rename / archive
    const dup = await duplicateVersion(db, v2.id);
    expect(dup.name).toBe("More food (copy)");
    await renameVersion(db, dup.id, "Gain plan B");
    await archiveVersion(db, dup.id, true);
    expect((await db.planVersions.get(dup.id))!).toMatchObject({ name: "Gain plan B", archived: true });
    await expect(restoreVersion(db, "nope")).rejects.toThrow();
  });
});

describe("data correction", () => {
  it("finds problems, changes nothing until confirmed, and can undo", async () => {
    const db = await freshDB();
    await db.weights.clear();
    for (const [i, kg] of [55, 55.5, 56, 56.2].entries()) await db.weights.put({ id: `w${i}`, date: `2026-12-0${i + 1}`, time: "07:00", kg, note: "" });
    await db.weights.put({ id: "lb", date: "2026-12-10", time: "07:00", kg: 124, note: "" });
    await db.weights.put({ id: "dup", date: "2026-12-01", time: "07:00", kg: 55, note: "" });
    await db.weights.put({ id: "dup2", date: "2026-12-01", time: "07:00", kg: 55, note: "" });
    await materializeDay(db, "2026-12-12");
    const meals = await getDayMeals(db, "2026-12-12");
    const copy = { ...meals[0], id: "copy", key: "extra_copy", source: "extra" as const, updatedAt: meals[0].updatedAt + 5 };
    await db.mealLogs.put(copy);
    const before = JSON.stringify([await db.weights.toArray(), await db.mealLogs.toArray()]);
    const issues = await scan(db, { today: TODAY });
    expect(JSON.stringify([await db.weights.toArray(), await db.mealLogs.toArray()])).toBe(before);
    const kinds = issues.map((i) => i.kind);
    expect(kinds).toContain("inconsistent_units");
    expect(kinds).toContain("duplicate_meal");
    expect(kinds).toContain("incomplete_day");
    const lb = issues.find((i) => i.recordId === "lb")!;
    expect(lb.suggestion).toContain("56.2");
    const c = await applyFix(db, lb, "lbs");
    expect((await db.weights.get("lb"))!.kg).toBe(56.2);
    expect(c.action).toBe("edited");
    await undoCorrection(db, c.id);
    expect((await db.weights.get("lb"))!.kg).toBe(124);
    await expect(undoCorrection(db, c.id)).rejects.toThrow(/Already/);
    const dupMeal = issues.find((i) => i.kind === "duplicate_meal")!;
    const c2 = await applyFix(db, dupMeal, "delete");
    expect(c2.action).toBe("deleted");
    expect(await db.mealLogs.get(dupMeal.recordId)).toBeUndefined();
    await undoCorrection(db, c2.id);
    expect(await db.mealLogs.get(dupMeal.recordId)).toBeDefined();
    await dismissIssue(db, lb);
    expect((await scan(db, { today: TODAY })).some((i) => i.id === lb.id)).toBe(false);
    expect((await db.corrections.toArray()).map((x) => x.action).sort()).toEqual(["deleted", "dismissed", "edited"]);
  });
  it("flags eaten food with no amount and offers the planned amount", async () => {
    const db = await freshDB();
    await materializeDay(db, "2026-12-15");
    const [meal] = await getDayMeals(db, "2026-12-15");
    await db.mealLogs.put({ ...meal, items: meal.items.map((i, k) => (k === 0 ? { ...i, status: "eaten" as const, actualQty: 0 } : i)) });
    const issue = (await scan(db, { today: TODAY })).find((i) => i.kind === "missing_quantity")!;
    expect(issue.fixes.map((f) => f.key)).toContain("planned");
    await applyFix(db, issue, "planned");
    const after = await db.mealLogs.get(meal.id);
    expect(after!.items[0].actualQty).toBe(after!.items[0].plannedQty);
  });
});
