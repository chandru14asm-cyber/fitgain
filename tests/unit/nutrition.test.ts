import { describe, expect, test } from "vitest";
import { buildFoodDatabase } from "@/core/seed";
import { availableUnits, cookedToRaw, gramsPerUnit, nutrientsFor, rawToCooked, recipeNutrition, sum, logItemNutrients } from "@/core/nutrition";
import { buildMealTemplates } from "@/core/seed/mealPlan";
import { makeLogItem } from "@/core/mealLog";

const { foods, recipes } = buildFoodDatabase();
const F = new Map(foods.map((f) => [f.id, f]));
const get = (id: string) => F.get(id)!;

describe("food database", () => {
  test("covers every food the brief requires", () => {
    const required = ["rice_raw", "idli", "dosa", "adai", "chapati", "ven_pongal", "upma", "sambar", "rasam", "dal", "keerai_kootu", "veg_poriyal",
      "egg", "milk_toned", "curd", "paneer", "soya_chunks", "green_gram", "chickpea", "black_chana", "rajma", "potato", "sweet_potato", "carrot",
      "beetroot", "beans", "cabbage", "drumstick_leaves", "spinach", "green_peas", "banana", "papaya", "guava", "orange", "coconut", "oats", "ghee", "oil"];
    for (const id of required) expect(F.has(id), id).toBe(true);
  });
  test("every food has a source and non-negative nutrients", () => {
    for (const f of foods) {
      expect(f.source.length, f.id).toBeGreaterThan(10);
      for (const v of Object.values(f.per100)) expect(v).toBeGreaterThanOrEqual(0);
    }
  });
  test("IFCT values are used for raw rice (A015: 1491 kJ)", () => {
    expect(get("rice_raw").per100.kcal).toBe(356);
    expect(get("rice_raw").per100.protein).toBeCloseTo(7.9, 1);
    expect(get("rice_raw").source).toContain("A015");
  });
  test("energy is consistent with macros (Atwater check within 15 %)", () => {
    for (const f of foods.filter((x) => x.per100.kcal > 100)) {
      const est = f.per100.protein * 4 + f.per100.carbs * 4 + f.per100.fat * 9 + f.per100.fibre * 2;
      expect(Math.abs(est - f.per100.kcal) / f.per100.kcal, f.id).toBeLessThan(0.15);
    }
  });
  test("dish values are labelled as recipe estimates", () => {
    expect(get("idli").sourceType).toBe("recipe-estimate");
    expect(get("idli").recipeId).toBe("r_idli");
  });
});

describe("portion calculations", () => {
  test("grams, ml, cups, pieces, tsp, tbsp", () => {
    expect(nutrientsFor(get("rice_raw"), 100, "g").kcal).toBeCloseTo(356, 0);
    expect(nutrientsFor(get("milk_toned"), 250, "ml").kcal).toBeCloseTo(145, 0);
    expect(nutrientsFor(get("milk_toned"), 1, "cup").kcal).toBeCloseTo(139.2, 1);
    expect(nutrientsFor(get("egg"), 2, "piece").protein).toBeCloseTo(13.4, 1);
    expect(nutrientsFor(get("ghee"), 1, "tsp").kcal).toBeCloseTo(45, 0);
    expect(nutrientsFor(get("ghee"), 1, "tbsp").fat).toBeCloseTo(14, 1);
  });
  test("zero quantity gives zero, negative throws, impossible unit throws", () => {
    expect(nutrientsFor(get("banana"), 0, "piece").kcal).toBe(0);
    expect(() => nutrientsFor(get("banana"), -1, "piece")).toThrow();
    expect(() => nutrientsFor(get("rice_raw"), 1, "piece")).toThrow(/cannot be measured/);
    expect(gramsPerUnit(get("rice_raw"), "piece")).toBeNull();
    expect(availableUnits(get("rice_raw"))).not.toContain("piece");
  });
  test("raw ↔ cooked conversion", () => {
    expect(rawToCooked(get("rice_raw"), 100)).toBe(280);
    expect(cookedToRaw(get("rice_raw"), 320)).toBeCloseTo(114.3, 1);
    expect(() => rawToCooked(get("banana"), 100)).toThrow();
  });
  test("2 cups cooked rice equals the raw rice it was cooked from", () => {
    const cooked = nutrientsFor(get("rice_cooked"), 2, "cup");
    const raw = nutrientsFor(get("rice_raw"), 320 / 2.8, "g");
    expect(cooked.kcal).toBeCloseTo(raw.kcal, 0);
  });
});

describe("recipe builder", () => {
  test("nutrition from ingredients, oil, yield and servings", () => {
    const r = { ingredients: [{ foodId: "rice_raw", qty: 100, unit: "g" as const }, { foodId: "oil", qty: 10, unit: "g" as const }], cookedYieldG: 300, servings: 2 };
    const n = recipeNutrition(r, F);
    expect(n.total.kcal).toBeCloseTo(356 + 90, 0);
    expect(n.perServing.kcal).toBeCloseTo(223, 0);
    expect(n.servingGrams).toBe(150);
    expect(n.per100.kcal).toBeCloseTo(446 / 3, 0);
  });
  test("yield defaults to ingredient weight; zero servings rejected", () => {
    const r = { ingredients: [{ foodId: "banana", qty: 1, unit: "piece" as const }], cookedYieldG: null, servings: 1 };
    expect(recipeNutrition(r, F).totalGrams).toBe(100);
    expect(() => recipeNutrition({ ...r, servings: 0 }, F)).toThrow();
  });
  test("12 weight-gain recipes are in the collection", () => {
    const names = recipes.filter((r) => r.inCollection).map((r) => r.foodId);
    for (const id of ["banana_oats_shake", "ragi_porridge", "egg_chapati_roll", "soya_curry", "green_gram_sundal", "chickpea_sundal", "sweet_potato_chaat", "veg_khichdi", "adai", "coconut_veg_rice", "paneer_bhurji", "egg_bhurji"]) expect(names).toContain(id);
  });
});

describe("weekly plan", () => {
  const t = buildMealTemplates();
  test("7 days × 7 meals", () => {
    expect(t.length).toBe(49);
    for (let d = 0; d < 7; d++) expect(t.filter((x) => x.weekday === d).length).toBe(7);
  });
  test("default serving sizes", () => {
    const mon = t.filter((x) => x.weekday === 1);
    const lunch = mon.find((x) => x.slot === "lunch")!;
    expect(lunch.items.find((i) => i.foodId === "rice_cooked")).toMatchObject({ qty: 2, unit: "cup" });
    expect(lunch.items.find((i) => i.foodId === "curd")).toMatchObject({ qty: 200, unit: "g" });
    expect(mon.find((x) => x.slot === "bedtime")!.items[0]).toMatchObject({ foodId: "milk_toned", qty: 250, unit: "ml" });
    // soya: 1 serving = 40 g dry soya
    const soya = recipes.find((r) => r.id === "r_soya_curry")!;
    expect(soya.ingredients.find((i) => i.foodId === "soya_chunks")!.qty / soya.servings).toBe(40);
  });
  test("every planned food exists and has a valid unit", () => {
    for (const m of t) for (const i of m.items) expect(() => nutrientsFor(get(i.foodId), i.qty, i.unit)).not.toThrow();
  });
  test("daily totals are within a plausible range", () => {
    for (let d = 0; d < 7; d++) {
      const items = t.filter((x) => x.weekday === d).flatMap((x) => x.items);
      const n = sum(items.map((i) => nutrientsFor(get(i.foodId), i.qty, i.unit)));
      expect(n.kcal).toBeGreaterThan(2200);
      expect(n.kcal).toBeLessThan(3400);
      expect(n.protein).toBeGreaterThan(85);
    }
  });
});

describe("log items", () => {
  test("planned/skipped items count as zero intake", () => {
    const it = makeLogItem(get("banana"), 1, "piece");
    expect(logItemNutrients(it).kcal).toBe(0);
    expect(logItemNutrients({ ...it, status: "eaten" }).kcal).toBeCloseTo(105, 0);
    expect(logItemNutrients({ ...it, status: "partial", actualQty: 0.5 }).kcal).toBeCloseTo(52.6, 0);
    expect(logItemNutrients({ ...it, status: "skipped", actualQty: 1 }).kcal).toBe(0);
  });
});
