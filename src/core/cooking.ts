import type { FitGainDB } from "./db";
import type { Food, Recipe } from "./types";
import { addExtraMeal } from "./mealLog";
import { gramsPerUnit } from "./nutrition";
import { hhmmNow, todayKey } from "./time";

/** Minutes mentioned in a step ("10–12 minutes", "5 hours", "3 whistles" is ignored). Uses the larger number of a range. */
export function stepMinutes(step: string): number | null {
  const m = step.match(/(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?\s*(minutes?|mins?|hours?|hrs?)\b/i);
  if (!m) return null;
  const n = Number(m[2] ?? m[1]);
  return /^h/i.test(m[3]) ? n * 60 : n;
}

export function scaledIngredients(r: Recipe, servings: number, foods: Map<string, Food>) {
  const f = servings / r.servings;
  return r.ingredients.map((i) => {
    const food = foods.get(i.foodId);
    const qty = Math.round(i.qty * f * 10) / 10;
    return { foodId: i.foodId, name: food?.name ?? i.foodId, qty, unit: i.unit, grams: food ? Math.round(qty * (gramsPerUnit(food, i.unit) ?? 0)) : null };
  });
}

/** Log servings of the dish you cooked as eaten now. */
export async function logCooked(db: FitGainDB, r: Recipe, servings: number) {
  if (!r.foodId) throw new Error("This recipe has no food entry to log");
  const food = await db.foods.get(r.foodId);
  if (!food) throw new Error("Dish not found in the food database");
  if (!(servings > 0)) throw new Error("Choose at least part of a serving");
  const unit = food.unitGrams.serving ? "serving" : "g";
  const qty = unit === "serving" ? servings : servings * ((r.cookedYieldG ?? 0) / r.servings);
  return addExtraMeal(db, todayKey(), hhmmNow(), r.name, [{ food, qty, unit }]);
}

/** Put leftover servings in the kitchen inventory (by cooked weight). */
export async function saveLeftovers(db: FitGainDB, r: Recipe, servings: number) {
  if (!r.foodId) throw new Error("This recipe has no food entry");
  if (!(servings > 0)) throw new Error("Choose at least part of a serving");
  const food = await db.foods.get(r.foodId);
  const perServing = food?.unitGrams.serving ?? (r.cookedYieldG ? r.cookedYieldG / r.servings : null);
  if (!perServing) throw new Error("Serving size unknown for this dish");
  const add = Math.round(servings * perServing);
  await db.transaction(async () => {
    const cur = await db.inventory.get(r.foodId!);
    const qty = (cur && cur.unit === "g" ? cur.qty : 0) + add;
    await db.inventory.put({ foodId: r.foodId!, qty, unit: "g", updatedAt: Date.now() });
    const list = ((await db.meta.get("leftovers"))?.value as { foodId: string; grams: number; date: string }[] | undefined) ?? [];
    await db.meta.put({ key: "leftovers", value: [...list.slice(-49), { foodId: r.foodId!, grams: add, date: todayKey() }] });
  });
  return add;
}
