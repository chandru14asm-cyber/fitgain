import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { applyPresetToMeal, duplicatePreset, foodUsage, logPreset, presetFromMeal, presetNutrients, savePreset, setPresetFlags, sortPresets, toggleFavouriteFood, favouriteFoods } from "@/core/presets";
import { eligibility, exerciseNeeds, missingFor, planGaps, saveEquipment } from "@/core/equipment";
import { ask, confirmEntry, declineEntry, parseCommand, parseDate, undoEntry } from "@/core/ask";
import { completeMeal, getDayMeals, materializeDay } from "@/core/mealLog";
import { effectivePlan } from "@/core/schedule";
import { migrate, MIGRATIONS } from "@/core/db";
import { exportBackup, importBackup } from "@/core/backup";
import { freshDB } from "./helpers";
import { nodeDriver } from "../nodeDriver";

const TODAY = "2026-12-16"; // Wednesday

beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-16T09:00:00+05:30")); });
afterAll(() => { vi.useRealTimers(); });

describe("migration v3", () => {
  it("adds the new tables on an existing v2 database without touching data", async () => {
    const d = nodeDriver();
    for (const m of MIGRATIONS.filter((x) => x.version <= 2)) await m.up(d);
    await d.exec("PRAGMA user_version = 2");
    await d.run(`INSERT INTO "weights" ("pk", data) VALUES ('w1', '{"id":"w1","date":"2026-12-01","time":"07:00","kg":60,"note":""}')`);
    expect(await migrate(d)).toBe(MIGRATIONS[MIGRATIONS.length - 1].version);
    const rows = await d.all<{ n: number }>(`SELECT COUNT(*) AS n FROM "weights"`);
    expect(rows[0].n).toBe(1);
    for (const t of ["mealPresets", "equipment", "assistantLog"]) expect((await d.all(`SELECT COUNT(*) AS n FROM "${t}"`)).length).toBe(1);
    expect(await migrate(d)).toBe(MIGRATIONS[MIGRATIONS.length - 1].version); // idempotent
  });

  it("seeds the default equipment once and keeps it through backup/restore", async () => {
    const db = await freshDB();
    const gear = await db.equipment.toArray();
    expect(gear.map((g) => g.id).sort()).toEqual(["eq_bodyweight", "eq_db5"]);
    expect(gear.find((g) => g.id === "eq_db5")).toMatchObject({ weightKg: 5, quantity: 2 });
    await savePreset(db, { name: "Oats shake", slot: "breakfast", items: [{ foodId: "oats", qty: 50, unit: "g" }] });
    const json = await exportBackup(db, { includePhotos: false });
    const db2 = await freshDB();
    await importBackup(db2, json);
    expect((await db2.mealPresets.toArray()).map((p) => p.name)).toEqual(["Oats shake"]);
    expect(await db2.equipment.count()).toBe(2);
  });
});

describe("meal presets and favourites", () => {
  it("validates, prevents duplicate names, and logs a snapshot that later edits don't change", async () => {
    const db = await freshDB();
    await expect(savePreset(db, { name: " ", slot: "breakfast", items: [{ foodId: "oats", qty: 50, unit: "g" }] })).rejects.toThrow(/name/);
    await expect(savePreset(db, { name: "X", slot: "breakfast", items: [{ foodId: "oats", qty: 0, unit: "g" }] })).rejects.toThrow(/above zero/);
    const p = await savePreset(db, { name: "Peanut milk", slot: "evening", items: [{ foodId: "milk_toned", qty: 250, unit: "ml" }, { foodId: "peanuts", qty: 30, unit: "g" }] });
    await expect(savePreset(db, { name: "peanut  MILK", slot: "evening", items: p.items })).rejects.toThrow(/already have/);
    const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
    expect(presetNutrients(p, foods).protein).toBeGreaterThan(10);

    const log = await logPreset(db, p.id, TODAY, "17:00");
    await expect(logPreset(db, p.id, TODAY, "17:00")).rejects.toThrow(/moment ago/);
    expect(log.items.every((i) => i.status === "eaten")).toBe(true);
    await savePreset(db, { id: p.id, name: "Peanut milk", slot: "evening", items: [{ foodId: "milk_toned", qty: 500, unit: "ml" }] });
    const stored = await db.mealLogs.get(log.id);
    expect(stored?.items.map((i) => [i.foodId, i.plannedQty])).toEqual([["milk_toned", 250], ["peanuts", 30]]);
    expect((await db.mealPresets.get(p.id))?.useCount).toBe(1);
  });

  it("creates from a logged meal, duplicates, favourites, sorts, and applies to a planned meal", async () => {
    const db = await freshDB();
    await materializeDay(db, TODAY);
    const meals = await getDayMeals(db, TODAY);
    const bf = meals.find((m) => m.slot === "breakfast")!;
    await completeMeal(db, bf.id);
    const p = await presetFromMeal(db, bf.id, "My breakfast");
    expect(p.items.length).toBe(bf.items.length);
    const copy = await duplicatePreset(db, p.id);
    expect(copy.name).toBe("My breakfast (copy)");
    await setPresetFlags(db, copy.id, { favourite: true });
    const all = await db.mealPresets.toArray();
    expect(sortPresets(all, "favourites").map((x) => x.id)).toEqual([copy.id]);
    await setPresetFlags(db, p.id, { archived: true });
    expect(sortPresets(await db.mealPresets.toArray(), "name").map((x) => x.id)).toEqual([copy.id]);

    const dinner = meals.find((m) => m.slot === "dinner")!;
    await applyPresetToMeal(db, copy.id, dinner.id);
    const d2 = await db.mealLogs.get(dinner.id);
    expect(d2?.status).toBe("completed");
    expect(d2?.notes).toMatch(/From preset/);
    expect((await foodUsage(db, 30, TODAY)).frequent.length).toBeGreaterThan(0);

    expect(await toggleFavouriteFood(db, "egg")).toBe(true);
    expect(await favouriteFoods(db)).toEqual(["egg"]);
    expect(await toggleFavouriteFood(db, "egg")).toBe(false);
  });
});

describe("home equipment", () => {
  it("reads exercise needs and suggests alternatives without changing the plan", async () => {
    const db = await freshDB();
    expect(exerciseNeeds({ equipment: "Two 5 kg dumbbells", usesDumbbells: true })).toEqual([{ type: "dumbbell", count: 2, label: "2 dumbbells" }]);
    expect(exerciseNeeds({ equipment: "One 5 kg dumbbell + chair/bed for support", usesDumbbells: true })[0].count).toBe(1);
    expect(exerciseNeeds({ equipment: "Mat; dumbbell on hips optional", usesDumbbells: false })).toEqual([]);
    expect(exerciseNeeds({ equipment: "Chair", usesDumbbells: false })).toEqual([]);

    const ex = await db.exercises.toArray();
    const gear = await db.equipment.toArray();
    // the original library is fully doable at home; FitGain 2.0 added exercises for other gear (bands, barbell, pull-up bar...) that are rightly blocked
    expect(eligibility(ex, gear).blocked.filter((b) => b.missing.some((m) => m.type === "dumbbell" || m.type === "bodyweight"))).toEqual([]);
    const plan = await db.workoutPlan.toArray();
    const noDb = gear.map((g) => (g.type === "dumbbell" ? { ...g, active: false } : g));
    const gaps = planGaps(plan, ex, noDb);
    expect(gaps.length).toBeGreaterThan(0);
    expect(missingFor(gaps[0].exercise, noDb)[0].type).toBe("dumbbell");
    expect(gaps.every((g) => g.alternatives.every((a) => missingFor(a, noDb).length === 0))).toBe(true);
    expect(await db.workoutPlan.toArray()).toEqual(plan);

    await expect(saveEquipment(db, { name: "Bodyweight", type: "bodyweight", weightKg: null, quantity: 1, resistance: "", purchaseDate: null, costInr: null })).rejects.toThrow(/already/);
    await expect(saveEquipment(db, { name: "5s", type: "dumbbell", weightKg: 5, quantity: 2, resistance: "", purchaseDate: null, costInr: null })).rejects.toThrow(/already have/);
    const kb = await saveEquipment(db, { name: "Kettlebell", type: "kettlebell", weightKg: 8, quantity: 1, resistance: "", purchaseDate: "2026-12-10", costInr: 1200 });
    expect((await db.equipment.get(kb.id))?.costInr).toBe(1200);
  });
});

describe("Ask FitGain", () => {
  it("parses dates and commands", () => {
    expect(parseDate("tomorrow", TODAY)).toBe("2026-12-17");
    expect(parseDate("on friday", TODAY)).toBe("2026-12-18");
    expect(parseDate("next wednesday", TODAY)).toBe("2026-12-23");
    expect(parseDate("நாளை", TODAY)).toBe("2026-12-17");
    const p = (s: string) => parseCommand(s, TODAY, [{ id: "mp1", name: "oats shake", archived: false }]);
    expect(p("make saturday a rest day")).toEqual({ intent: "set_day", args: { date: "2026-12-19", type: "rest" } });
    expect(p("change friday to a run").args.type).toBe("run");
    expect(p("add 2 glasses of water")).toMatchObject({ intent: "add_water", args: { ml: 500 } });
    expect(p("drank 1.5 l water")).toMatchObject({ intent: "add_water", args: { ml: 1500 } });
    expect(p("log weight 62.4 kg")).toMatchObject({ intent: "log_weight", args: { kg: 62.4 } });
    expect(p("mark breakfast eaten")).toMatchObject({ intent: "mark_meal", args: { slot: "breakfast", action: "complete" } });
    expect(p("I skipped lunch")).toMatchObject({ intent: "mark_meal", args: { slot: "lunch", action: "skip" } });
    expect(p("I missed my workout yesterday")).toMatchObject({ intent: "missed_workout", args: { date: "2026-12-15" } });
    expect(p("what is my workout tomorrow").intent).toBe("workout_day");
    expect(p("how much will groceries cost this week").intent).toBe("grocery_cost");
    expect(p("what do I need to buy").intent).toBe("grocery_list");
    expect(p("how much protein is left today").intent).toBe("today");
    expect(p("log oats shake")).toMatchObject({ intent: "log_preset", args: { presetId: "mp1" } });
    expect(p("add a 10 kg kettlebell")).toMatchObject({ intent: "add_equipment", args: { type: "kettlebell", weightKg: 10 } });
    expect(p("how is my weight trend").intent).toBe("weight_trend");
    expect(p("blah blah").intent).toBe("unknown");
  });

  it("answers from the database without changing anything", async () => {
    const db = await freshDB();
    const before = await db.meta.count();
    const e = await ask(db, "How much will groceries cost this week?");
    expect(e.status).toBe("answered");
    expect(e.answer).toMatch(/₹/);
    expect(e.reasoning.join(" ")).toMatch(/estimates/);
    const w = await ask(db, "What is my workout tomorrow?");
    expect(w.answer).toMatch(/tomorrow/);
    expect(await db.meta.count()).toBe(before);
    expect((await ask(db, "weight trend")).answer).toMatch(/No weigh-ins/);
  });

  it("proposes, applies only on confirm, and undoes exactly", async () => {
    const db = await freshDB();
    const sat = "2026-12-19";
    const orig = (await effectivePlan(db, sat))?.type;
    const e = await ask(db, "make saturday a run day");
    expect(e.status).toBe("proposed");
    expect((await effectivePlan(db, sat))?.type).toBe(orig); // nothing written yet
    const applied = await confirmEntry(db, e.id);
    expect(applied.status).toBe("applied");
    expect((await effectivePlan(db, sat))?.type).toBe("run");
    await expect(confirmEntry(db, e.id)).rejects.toThrow(/Already/);
    await undoEntry(db, e.id);
    expect((await effectivePlan(db, sat))?.type).toBe(orig);
    expect((await db.assistantLog.get(e.id))?.status).toBe("undone");

    const w = await ask(db, "add 500 ml water");
    await confirmEntry(db, w.id);
    expect((await db.water.toArray()).reduce((s, x) => s + x.ml, 0)).toBe(500);
    await undoEntry(db, w.id);
    expect(await db.water.count()).toBe(0);

    const d = await ask(db, "log weight 61.2");
    await declineEntry(db, d.id);
    await expect(confirmEntry(db, d.id)).rejects.toThrow(/closed/);
    expect(await db.weights.count()).toBe(0);
  });

  it("refuses undo when the row was edited afterwards, and never reduces food for a missed workout", async () => {
    const db = await freshDB();
    const e = await ask(db, "mark breakfast eaten");
    await confirmEntry(db, e.id);
    const m = (await getDayMeals(db, TODAY)).find((x) => x.slot === "breakfast")!;
    expect(m.status).toBe("completed");
    await db.mealLogs.put({ ...m, notes: "edited later" });
    await expect(undoEntry(db, e.id)).rejects.toThrow(/changed again/);

    const t0 = await db.targets.toArray();
    const miss = await ask(db, "I missed my workout yesterday");
    expect(miss.reasoning.join(" ")).toMatch(/food targets stay the same/);
    expect(await db.targets.toArray()).toEqual(t0);
  });

  it("won't rewrite past workout days", async () => {
    const db = await freshDB();
    const e = await ask(db, "make yesterday a rest day");
    expect(e.status).toBe("answered");
    expect(e.answer).toMatch(/past history/);
  });
});
