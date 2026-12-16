import { describe, expect, it } from "vitest";
import { getDayMeals, materializeDay, setItemStatus } from "@/core/mealLog";
import { slotFoodIds, slotOptions, swapMeal, swapOptionsFor, SWAP_SLOTS } from "@/core/mealSwaps";
import { effectivePlan, missedStrength, scheduleRange, setDayPlan } from "@/core/schedule";
import { logActivityDay, startSession } from "@/core/workout";
import { loadRange, planDayFor } from "@/core/dayData";
import { EXERCISES } from "@/core/seed/workouts";
import { freshDB } from "./helpers";

const MON = "2026-12-14"; // Monday: strength in the default plan
const TUE = "2026-12-15"; // Tuesday: walk & mobility

describe("meal swaps by meal time", () => {
  it("offers whole-meal options for every meal time, only from that meal time", async () => {
    const db = await freshDB();
    const templates = await db.mealTemplates.toArray();
    const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
    for (const slot of SWAP_SLOTS) {
      const opts = slotOptions(slot, templates, foods);
      expect(opts.length, slot).toBeGreaterThanOrEqual(3);
      expect(opts.every((o) => o.slot === slot)).toBe(true);
      expect(opts.every((o) => o.nutrients.kcal > 0 && o.items.length > 0)).toBe(true);
      expect(new Set(opts.map((o) => o.id)).size).toBe(opts.length);
    }
    // breakfast foods never leak into bedtime suggestions
    expect(slotFoodIds("bedtime", templates, foods).has("idli")).toBe(false);
    expect(slotFoodIds("breakfast", templates, foods).has("idli")).toBe(true);
  });

  it("swaps a whole meal for another of the same meal time, as planned food", async () => {
    const db = await freshDB();
    await materializeDay(db, MON);
    const meals = await getDayMeals(db, MON);
    const breakfast = meals.find((m) => m.slot === "breakfast")!;
    await setItemStatus(db, breakfast.id, breakfast.items[0].id, "eaten");
    const templates = await db.mealTemplates.toArray();
    const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
    const opts = swapOptionsFor(breakfast, templates, foods);
    expect(opts.length).toBeGreaterThan(0);
    const before = new Set(breakfast.items.map((i) => i.foodId).sort().join());
    expect(opts.some((o) => o.items.map((i) => i.foodId).sort().join() === [...before][0])).toBe(false);

    await swapMeal(db, breakfast.id, opts[0]);
    const after = (await db.mealLogs.get(breakfast.id))!;
    expect(after.items.map((i) => i.foodId)).toEqual(opts[0].items.map((i) => i.foodId));
    expect(after.items.every((i) => i.status === "planned")).toBe(true);
    expect(after.status).toBe("upcoming");
    expect(after.notes).toMatch(/Swapped from/);
    // other meals untouched, and the weekly template is unchanged
    expect((await getDayMeals(db, MON)).length).toBe(meals.length);
    expect((await db.mealTemplates.get("1-breakfast"))!.items.map((i) => i.foodId)).toEqual(breakfast.items.map((i) => i.foodId));

    const lunchOpt = slotOptions("lunch", templates, foods)[0];
    await expect(swapMeal(db, breakfast.id, lunchOpt)).rejects.toThrow(/Lunch/);
  });
});

describe("day-by-day workout schedule", () => {
  it("follows the weekly plan and lets one date be changed and reset", async () => {
    const db = await freshDB();
    expect((await effectivePlan(db, MON))?.type).toBe("strength");
    expect((await effectivePlan(db, TUE))?.type).toBe("walk_mobility");

    await setDayPlan(db, TUE, "run");
    const run = await effectivePlan(db, TUE);
    expect(run?.type).toBe("run");
    expect(run?.main[0].exerciseId).toBe("easy_run");
    // next Tuesday is still the weekly plan
    expect((await effectivePlan(db, "2026-12-22"))?.type).toBe("walk_mobility");

    await setDayPlan(db, TUE, "strength");
    expect((await effectivePlan(db, TUE))?.title).toBe("Full-body strength");
    // reports and consistency see the change
    const data = await loadRange(db, MON, TUE);
    expect(planDayFor(data, TUE)?.type).toBe("strength");

    await setDayPlan(db, TUE, null);
    expect((await effectivePlan(db, TUE))?.type).toBe("walk_mobility");
  });

  it("starts the changed plan and locks the day once logged", async () => {
    const db = await freshDB();
    await setDayPlan(db, TUE, "run");
    await logActivityDay(db, TUE, 20);
    const s = await db.workoutSessions.where("date").equals(TUE).first();
    expect(s?.type).toBe("run");
    expect(s?.exercises.some((e) => e.exerciseId === "easy_run")).toBe(true);
    await expect(setDayPlan(db, TUE, "rest")).rejects.toThrow(/already logged/);

    await startSession(db, MON, true);
    await expect(setDayPlan(db, MON, "rest")).rejects.toThrow(/in progress/);
  });

  it("suggests catching up a missed strength day, and stops once done", async () => {
    const db = await freshDB();
    let days = await scheduleRange(db, MON, 2);
    expect(missedStrength(days, TUE)).toBe(MON);
    await setDayPlan(db, TUE, "strength");
    days = await scheduleRange(db, MON, 2);
    expect(missedStrength(days, TUE)).toBeNull();
  });

  it("includes the easy run exercise in the built-in library", () => {
    expect(EXERCISES.find((e) => e.id === "easy_run")?.kind).toBe("cardio");
  });
});
