import { packetSizeOf, purchaseGrams } from "./grocery";
import { gramsPerUnit } from "./nutrition";
import type { Food, PriceEntry } from "./types";

export const WEEKS_PER_MONTH = 365 / 12 / 7;
export const DAYS_PER_MONTH = 365 / 12;

/**
 * What a food costs in comparable terms. Everything is computed from the price
 * the user (or the starting estimate) holds; a food without a price returns null
 * and the UI shows "add price" instead of a number.
 */
export interface FoodEconomics {
  /** INR per kg (per litre for liquids) of what you buy, including bone/shell */
  perKg: number;
  /** INR per kg (per litre) of the part you eat */
  perKgEdible: number;
  per100kcal: number | null;
  per10gProtein: number | null;
}

/** INR per kg or litre as bought, whichever way the price was entered. */
export function pricePerKg(food: Pick<Food, "unitGrams" | "baseUnit">, price?: PriceEntry): number | null {
  if (!price) return null;
  if (price.per === "piece") {
    const g = food.unitGrams.piece;
    return g ? (price.price / g) * 1000 : null;
  }
  if (price.per === "packet") {
    const size = packetSizeOf(price);
    return size ? (price.price / size) * 1000 : null;
  }
  return price.price;
}

export function foodEconomics(food: Food, price?: PriceEntry): FoodEconomics | null {
  const perKg = pricePerKg(food, price);
  if (perKg === null) return null;
  const perKgEdible = purchaseGrams(food, 1) * perKg;
  // per100 is per 100 g (or ml) of the edible food
  const per100g = perKgEdible / 10;
  const { kcal, protein } = food.per100;
  return {
    perKg,
    perKgEdible,
    per100kcal: kcal > 0 ? (per100g / kcal) * 100 : null,
    per10gProtein: protein > 0 ? (per100g / protein) * 10 : null,
  };
}

export interface CostSummary {
  daily: number;
  weekly: number;
  monthly: number;
}

/** Turn a cost for `days` days into per-day, per-week and per-month figures. */
export function summariseCost(total: number, days: number): CostSummary {
  const d = days > 0 ? total / days : 0;
  return { daily: d, weekly: d * 7, monthly: d * DAYS_PER_MONTH };
}

export function unitGramsLabel(food: Food, unit: "tsp" | "tbsp" | "piece"): string | null {
  const g = gramsPerUnit(food, unit);
  return g ? `${Math.round(g * 10) / 10} ${food.baseUnit}` : null;
}
