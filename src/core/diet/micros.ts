import { gramsFor } from "../nutrition";
import type { Food, Recipe } from "../types";
import { MICRO_KEYS, type Micros } from "./types";

/**
 * Micronutrients of a recipe dish per 100 g, from its ingredients.
 * A nutrient is only given when EVERY ingredient has a known value for it;
 * otherwise it stays missing. Missing is never counted as zero.
 */
export function recipeMicros(recipe: Pick<Recipe, "ingredients" | "cookedYieldG">, foods: Map<string, Food>): Micros {
  const parts = recipe.ingredients.map((i) => ({ f: foods.get(i.foodId), g: 0, i }));
  if (parts.some((p) => !p.f)) return {};
  for (const p of parts) p.g = gramsFor(p.f!, p.i.qty, p.i.unit);
  const total = recipe.cookedYieldG ?? parts.reduce((a, p) => a + p.g, 0);
  if (total <= 0) return {};
  const out: Micros = {};
  for (const k of MICRO_KEYS) {
    let sum = 0;
    let ok = true;
    for (const p of parts) {
      const v = p.f!.micros?.[k];
      if (v === undefined) { ok = false; break; }
      sum += (v * p.g) / 100;
    }
    if (ok) out[k] = Math.round(((sum / total) * 100) * 100) / 100;
  }
  return out;
}

/** Micronutrient amounts for a quantity in grams (missing keys stay missing). */
export function microsFor(food: Pick<Food, "micros">, grams: number): Micros {
  const out: Micros = {};
  for (const k of MICRO_KEYS) {
    const v = food.micros?.[k];
    if (v !== undefined) out[k] = (v * grams) / 100;
  }
  return out;
}
