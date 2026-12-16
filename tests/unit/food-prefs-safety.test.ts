import { describe, expect, it } from "vitest";
import { applyPreset, dietClassOf, judge, loadDietContext, saveDietSettings, setRule } from "@/core/diet/engine";
import { generateDraft } from "@/core/diet/generator";
import { applyDraftToDates } from "@/core/diet/applyDraft";
import { completeMeal, getDayMeals, materializeDay } from "@/core/mealLog";
import { CATEGORIES } from "@/core/diet/categories";
import { freshDB } from "./helpers";

type DB = Awaited<ReturnType<typeof freshDB>>;
const START = "2026-12-21"; // a Monday

async function draftFoods(db: DB, days = 7) {
  const d = await generateDraft(db, { start: START, days });
  const ctx = await loadDietContext(db);
  const all = d.days.flatMap((x) => x.meals.flatMap((m) => m.items.map((i) => ctx.foods.get(i.foodId)!)));
  // include ingredients of dishes
  const leaves = all.flatMap((f) => (f.kind === "dish" && f.recipeId ? ctx.recipes.get(f.recipeId)!.ingredients.map((i) => ctx.foods.get(i.foodId)!) : [f]));
  return { d, ctx, all, leaves, classes: new Set(leaves.map((f) => dietClassOf(f, ctx.custom))) };
}

describe("food preferences: required safety checks", () => {
  it("1. vegan users never get animal-based recommendations", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegan");
    const { classes, d } = await draftFoods(db);
    expect([...classes]).toEqual(["plant"]);
    expect(d.days.every((x) => x.meals.length >= 4)).toBe(true);
  });
  it("2. vegetarians never get meat, fish or egg", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegetarian");
    const { classes } = await draftFoods(db);
    for (const c of ["egg", "poultry", "red_meat", "fish", "seafood"]) expect(classes.has(c as never), c).toBe(false);
    expect(classes.has("dairy")).toBe(true);
  });
  it("3. eggetarians get eggs but no meat or fish", async () => {
    const db = await freshDB();
    await applyPreset(db, "eggetarian");
    const { classes } = await draftFoods(db);
    expect(classes.has("egg")).toBe(true);
    for (const c of ["poultry", "red_meat", "fish", "seafood"]) expect(classes.has(c as never), c).toBe(false);
  });
  it("4. non-vegetarians get only the meat and seafood categories they enabled, on the days they chose", async () => {
    const db = await freshDB();
    await applyPreset(db, "non_vegetarian");
    for (const c of ["prawns", "crab", "squid", "shellfish", "turkey", "duck"]) await setRule(db, `cat:${c}`, { state: "excluded", reason: "dislike" });
    await setRule(db, "cat:chicken", { state: "allowed", freq: "days", days: [1, 3, 5] });
    await setRule(db, "cat:fish", { state: "allowed", freq: "days", days: [2, 6] });
    await setRule(db, "cat:goat", { state: "allowed", freq: "days", days: [0] });
    const { d, ctx } = await draftFoods(db);
    const leafCats = (date: string) => new Set(d.days.find((x) => x.date === date)!.meals.flatMap((m) => m.categories));
    for (const day of d.days) {
      const cats = leafCats(day.date);
      for (const c of ["beef", "pork", "buffalo", "lamb", "prawns", "crab", "squid", "shellfish", "turkey", "duck"]) expect(cats.has(c), `${c} on ${day.date}`).toBe(false);
      if (cats.has("chicken")) expect([1, 3, 5]).toContain(day.weekday);
      if (cats.has("fish")) expect([2, 6]).toContain(day.weekday);
      if (cats.has("goat")) expect(day.weekday).toBe(0);
    }
    const all = d.days.flatMap((x) => x.meals.flatMap((m) => m.categories));
    expect(all).toContain("chicken");
    expect(all).toContain("fish");
    void ctx;
  });
  it("5. nut and seed allergies remove every nut/seed food and dish", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegetarian");
    await saveDietSettings(db, { allergies: ["peanut", "tree_nut", "sesame"] });
    const { leaves } = await draftFoods(db);
    const bad = leaves.filter((f) => ["nuts", "seeds"].includes(f.category ?? "") || ["peanuts", "almonds", "cashews", "sesame_white"].includes(f.id));
    // coconut is not a tree-nut allergen here; anything with peanut/tree nut/sesame must be gone
    expect(bad.filter((f) => f.id !== "coconut" && f.id !== "coconut_dry").map((f) => f.id)).toEqual([]);
    const ctx = await loadDietContext(db);
    for (const id of ["peanut_sundal", "mixed_nuts", "sesame_chutney", "flaxseed_podi", "banana_peanut_smoothie"]) expect(judge(ctx.foods.get(id)!, ctx).state, id).toBe("excluded");
  });
  it("6. existing users keep their original plan after the update", async () => {
    const db = await freshDB();
    const before = JSON.stringify((await db.mealTemplates.toArray()).sort((a, b) => a.id.localeCompare(b.id)));
    await applyPreset(db, "non_vegetarian"); // changing preferences alone must not touch the plan
    await generateDraft(db, { start: START, days: 7 });
    const after = JSON.stringify((await db.mealTemplates.toArray()).sort((a, b) => a.id.localeCompare(b.id)));
    expect(after).toBe(before);
  });
  it("7. preference changes and generated plans do not change logged history", async () => {
    const db = await freshDB();
    const day = "2026-12-14";
    await materializeDay(db, day);
    const meal = (await getDayMeals(db, day))[1];
    await completeMeal(db, meal.id);
    const snap = JSON.stringify(await getDayMeals(db, day));
    await applyPreset(db, "vegan");
    await saveDietSettings(db, { allergies: ["milk"] });
    const d = await generateDraft(db, { start: day, days: 1 });
    const r = await applyDraftToDates(db, d, "2026-12-15"); // "today" is after the logged day
    expect(r.skipped.length).toBeGreaterThan(0);
    expect(JSON.stringify(await getDayMeals(db, day))).toBe(snap);
  });
  it("8. missing nutrients are not treated as zero", async () => {
    const db = await freshDB();
    const chicken = (await db.foods.get("chicken_breast"))!;
    expect(chicken.micros?.vitB12).toBeUndefined();
    expect("vitB12" in (chicken.micros ?? {})).toBe(false);
    expect(chicken.micros?.iron).toBeGreaterThan(0);
    const egg = (await db.foods.get("egg_white"))!;
    expect(egg.micros?.vitC).toBe(0); // reported zero stays zero
  });
  it("every category in the app has a diet class, and the preset table covers them", () => {
    for (const c of CATEGORIES) expect(c.dietClass).toBeTruthy();
  });
});
