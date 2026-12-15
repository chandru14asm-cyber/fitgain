import type { FitGainDB } from "./db";
import type { Food, Recipe } from "./types";
import { recipeNutrition, round } from "./nutrition";
import { uid } from "./time";

/** Save a recipe and (re)generate its dish food entry. Logged meals keep their snapshots. */
export async function saveRecipe(db: FitGainDB, r: Recipe): Promise<Food> {
  const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
  const n = recipeNutrition(r, foods);
  if (n.missing.length) throw new Error(`Unknown ingredient(s): ${n.missing.join(", ")}`);
  const foodId = r.foodId ?? uid("dish");
  const prev = foods.get(foodId);
  const ingFoods = r.ingredients.map((i) => foods.get(i.foodId)!);
  const food: Food = {
    id: foodId,
    name: r.name,
    nameTa: r.nameTa,
    aliases: prev?.aliases ?? [],
    kind: "dish",
    state: "prepared",
    per100: { kcal: Math.round(n.per100.kcal), protein: round(n.per100.protein, 2), carbs: round(n.per100.carbs, 2), fat: round(n.per100.fat, 2), fibre: round(n.per100.fibre, 2) },
    baseUnit: "g",
    unitGrams: { ...(prev?.unitGrams ?? {}), serving: round(n.servingGrams, 1) },
    defaultUnit: prev?.defaultUnit ?? "serving",
    defaultQty: prev?.defaultQty ?? 1,
    recipeId: r.id,
    tags: prev?.tags ?? r.tags,
    costLevel: Math.max(...ingFoods.map((f) => f.costLevel)),
    containsEgg: ingFoods.some((f) => f.containsEgg),
    source: r.custom ? "Calculated by the FitGain recipe builder from your ingredients and cooked yield (estimate)." : prev?.source ?? "Recipe estimate",
    sourceType: "recipe-estimate",
    custom: r.custom,
    notes: prev?.notes ?? "",
  };
  await db.transaction("rw", db.recipes, db.foods, async () => {
    await db.recipes.put({ ...r, foodId });
    await db.foods.put(food);
  });
  return food;
}
