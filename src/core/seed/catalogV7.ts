import type { FitGainDB } from "../db";
import type { Food, GroceryCategory, Unit } from "../types";
import { allergensOf } from "../diet/engine";
import { recipeMicros } from "../diet/micros";
import { defaultDietSettings } from "../diet/engine";
import { buildFoodDatabase } from "./index";
import { buildRecipesAndDishes } from "./recipes";
import { V7_DISHES } from "./recipesV7";
import { IFCT_FOODS, IFCT_MICROS_EXISTING } from "./foodsV7";
import { USDA_FOODS } from "./foodsUsda";

/** 7: IFCT foods and dishes. 8: foods IFCT does not have, from USDA FoodData Central. Insert-only either way. */
export const CATALOG_VERSION = 8;

const ifctSrc = (code: string, name: string) => `ICMR-NIN IFCT 2017, ${code} "${name}" (per 100 g edible portion)`;

/** Foods added in the food preferences upgrade, as Food rows. */
export function v7BaseFoods(): Food[] {
  return IFCT_FOODS.map((r) => {
    const unitGrams = { ...r.unitGrams } as Food["unitGrams"];
    return {
      id: r.id, name: r.name, nameTa: r.nameTa, aliases: r.aliases, kind: "ingredient", state: r.state,
      per100: r.per100, baseUnit: "g", unitGrams, defaultUnit: r.defaultUnit as Unit, defaultQty: r.defaultQty,
      cookedYield: r.cookedYield, groceryCategory: r.grocery as GroceryCategory,
      tags: r.category === "eggs" || ["poultry", "red_meat", "fish", "seafood"].includes(r.category) ? ["protein"] : [],
      costLevel: 1, containsEgg: r.category === "eggs", custom: false,
      notes: [r.note, r.cookedYield ? `Cooked weight ≈ ${r.cookedYield}× raw weight (an estimate, not a verified factor).` : ""].filter(Boolean).join(" "),
      source: ifctSrc(r.code, r.ifctName) + ". Vitamin B12 is not in IFCT 2017, so it is shown as not known.",
      sourceType: "reference", category: r.category, subcategory: r.subcategory, allergens: r.allergens as Food["allergens"],
      micros: r.micros, sourceCode: r.code,
    } satisfies Food;
  });
}

/** Foods that IFCT 2017 does not list, from USDA FoodData Central (SR Legacy). */
export function usdaBaseFoods(): Food[] {
  return USDA_FOODS.map((r) => ({
    id: r.id, name: r.name, nameTa: r.nameTa, aliases: r.aliases, kind: "ingredient", state: r.state,
    per100: r.per100, baseUnit: "g", unitGrams: { ...r.unitGrams } as Food["unitGrams"], defaultUnit: r.defaultUnit as Unit, defaultQty: r.defaultQty,
    cookedYield: r.cookedYield, groceryCategory: r.grocery as GroceryCategory,
    tags: r.category === "buffalo" || r.id === "tofu_firm" || r.id === "greek_yogurt" ? ["protein"] : [],
    costLevel: 1, containsEgg: false, custom: false,
    notes: [r.note, r.cookedYield ? `Cooked weight ≈ ${r.cookedYield}× raw weight (an estimate, not a verified factor).` : "", "Carbohydrate shown is available carbohydrate (total minus fibre)."].filter(Boolean).join(" "),
    source: `USDA FoodData Central, SR Legacy, FDC ${r.fdcId} "${r.usdaName}" (per 100 g). Values USDA does not list are shown as not known.`,
    sourceType: "reference", category: r.category, subcategory: r.subcategory, allergens: r.allergens as Food["allergens"],
    micros: r.micros, sourceCode: `FDC ${r.fdcId}`,
  }) satisfies Food);
}

/** Everything the upgrade adds: base foods, plus dishes and recipes built from them. */
export function v7Catalog() {
  const { foods: shipped } = buildFoodDatabase();
  const base = [...v7BaseFoods(), ...usdaBaseFoods()];
  const all = [...shipped, ...base];
  const { recipes, dishes } = buildRecipesAndDishes(all, V7_DISHES);
  const byId = new Map(all.map((f) => [f.id, f]));
  const withMeta = dishes.map((d) => {
    const r = recipes.find((x) => x.foodId === d.id)!;
    const allergens = [...new Set(r.ingredients.flatMap((i) => allergensOf(byId.get(i.foodId)!)))];
    return { ...d, category: "mixed_dishes", allergens, micros: recipeMicros(r, byId) };
  });
  return { foods: [...base, ...withMeta], recipes };
}

/**
 * Adds the upgrade's foods and recipes to a database. Insert-only: an id that
 * already exists is never overwritten (so a person's own edits survive).
 * Built-in foods that shipped earlier get micronutrients added once, without
 * touching their calories or macros. Runs once per catalog version.
 */
export async function ensureFoodCatalog(db: FitGainDB, opts: { legacyInstall: boolean }) {
  const done = await db.meta.get("catalogVersion");
  if (typeof done?.value === "number" && done.value >= CATALOG_VERSION) return false;
  const { foods, recipes } = v7Catalog();
  await db.transaction("rw", [db.foods, db.recipes, db.meta, db.dietSettings], async () => {
    for (const f of foods) if (!(await db.foods.get(f.id))) await db.foods.put(f);
    for (const r of recipes) if (!(await db.recipes.get(r.id))) await db.recipes.put(r);
    for (const [id, x] of Object.entries(IFCT_MICROS_EXISTING)) {
      const f = await db.foods.get(id);
      if (f && !f.custom && !f.micros) await db.foods.put({ ...f, micros: x.micros, sourceCode: f.sourceCode ?? x.code });
    }
    // dishes that shipped earlier: micronutrients from their (now enriched) ingredients
    const allFoods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
    for (const r of await db.recipes.toArray()) {
      const dish = r.foodId ? allFoods.get(r.foodId) : undefined;
      if (dish && !dish.custom) {
        const m = recipeMicros(r, allFoods);
        if (Object.keys(m).length) await db.foods.put({ ...dish, micros: m });
      }
    }
    if (!(await db.dietSettings.get("diet"))) await db.dietSettings.put(defaultDietSettings(opts.legacyInstall));
    await db.meta.put({ key: "catalogVersion", value: CATALOG_VERSION });
  });
  return true;
}
