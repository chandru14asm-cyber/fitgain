import { categoryOf } from "./diet/categories";
import { foodCost } from "./grocery";
import { gramsPerUnit, nutrientsFor } from "./nutrition";
import type { Food, Nutrients, PriceEntry, Recipe, Unit } from "./types";

/** Categories treated as "nuts and seeds" toppings (dried fruit is included: it is added the same way). */
export const TOPPING_CATEGORIES = ["nuts", "seeds", "dried_fruits"] as const;
export const TOPPING_UNITS: Unit[] = ["g", "piece", "tsp", "tbsp"];

export function isTopping(food: Food): boolean {
  return (TOPPING_CATEGORIES as readonly string[]).includes(categoryOf(food));
}

/** Units this food can be measured in (grams always; pieces/spoons only where a weight is known). */
export function toppingUnits(food: Food): Unit[] {
  return TOPPING_UNITS.filter((u) => u === "g" || gramsPerUnit(food, u) !== null);
}

export interface Contribution {
  grams: number;
  n: Nutrients;
  /** omega-3 in grams, or null when the database has no value (never shown as zero) */
  omega3: number | null;
  /** INR for this quantity, or null when the food has no price */
  cost: number | null;
}

export function contribution(food: Food, qty: number, unit: Unit, foods: Map<string, Food>, recipes: Map<string, Recipe>, prices: Map<string, PriceEntry>): Contribution {
  const grams = qty * (gramsPerUnit(food, unit) ?? 0);
  const o3 = food.micros?.omega3;
  return {
    grams,
    n: nutrientsFor(food, qty, unit),
    omega3: typeof o3 === "number" ? (o3 * grams) / 100 : null,
    cost: grams > 0 ? foodCost(food, grams, foods, recipes, prices) : null,
  };
}

/** One-tap amounts for the unit in use. */
export function quickAmounts(unit: Unit): number[] {
  return unit === "g" ? [5, 10, 15, 30] : unit === "piece" ? [1, 3, 5, 10] : unit === "tsp" ? [0.5, 1, 2] : [0.5, 1, 2];
}
