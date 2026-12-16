import type { Food, Nutrients, Recipe, Unit, LogItem } from "./types";

export const ZERO: Nutrients = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
export const NUTRIENT_KEYS = ["kcal", "protein", "carbs", "fat", "fibre"] as const;

/** Standard kitchen measures used when a food has no specific value. */
export const STD_ML = { cup: 240, tbsp: 15, tsp: 5 } as const;

export const UNIT_LABEL: Record<Unit, string> = {
  g: "g", ml: "ml", cup: "cup", piece: "pc", tsp: "tsp", tbsp: "tbsp", serving: "serving",
};

/**
 * Grams (or ml for liquid foods) in one `unit` of `food`.
 * Returns null when the unit does not make sense for the food.
 */
export function gramsPerUnit(food: Pick<Food, "baseUnit" | "unitGrams">, unit: Unit): number | null {
  const u = food.unitGrams;
  switch (unit) {
    case "g":
      return food.baseUnit === "g" ? 1 : u.ml ? 1 / u.ml : 1;
    case "ml":
      return food.baseUnit === "ml" ? 1 : u.ml ?? null;
    case "cup":
      return u.cup ?? (food.baseUnit === "ml" ? STD_ML.cup : null);
    // 1 tbsp = 3 tsp: fill a missing spoon from the other so nuts/seeds can be measured in either
    case "tbsp":
      return u.tbsp ?? (u.tsp ? u.tsp * 3 : food.baseUnit === "ml" ? STD_ML.tbsp : null);
    case "tsp":
      return u.tsp ?? (u.tbsp ? u.tbsp / 3 : food.baseUnit === "ml" ? STD_ML.tsp : null);
    case "piece":
      return u.piece ?? null;
    case "serving":
      return u.serving ?? null;
  }
}

export function availableUnits(food: Pick<Food, "baseUnit" | "unitGrams">): Unit[] {
  const all: Unit[] = ["serving", "piece", "cup", "g", "ml", "tbsp", "tsp"];
  return all.filter((u) => gramsPerUnit(food, u) !== null && !(u === "ml" && food.baseUnit === "g" && !food.unitGrams.ml) && !(u === "g" && food.baseUnit === "ml"));
}

export function round(n: number, dp = 1) {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

export function scale(n: Nutrients, factor: number): Nutrients {
  return {
    kcal: n.kcal * factor,
    protein: n.protein * factor,
    carbs: n.carbs * factor,
    fat: n.fat * factor,
    fibre: n.fibre * factor,
  };
}

export function add(a: Nutrients, b: Nutrients): Nutrients {
  return {
    kcal: a.kcal + b.kcal,
    protein: a.protein + b.protein,
    carbs: a.carbs + b.carbs,
    fat: a.fat + b.fat,
    fibre: a.fibre + b.fibre,
  };
}

export function sum(list: Nutrients[]): Nutrients {
  return list.reduce(add, { ...ZERO });
}

export function roundN(n: Nutrients): Nutrients {
  return {
    kcal: Math.round(n.kcal),
    protein: round(n.protein),
    carbs: round(n.carbs),
    fat: round(n.fat),
    fibre: round(n.fibre),
  };
}

/** Nutrients for `qty` `unit` of a food. Throws for impossible units so bugs surface instead of silently counting 0. */
export function nutrientsFor(food: Pick<Food, "per100" | "baseUnit" | "unitGrams" | "name">, qty: number, unit: Unit): Nutrients {
  if (!Number.isFinite(qty) || qty < 0) throw new Error(`Invalid quantity for ${food.name}: ${qty}`);
  const gpu = gramsPerUnit(food, unit);
  if (gpu === null) throw new Error(`${food.name} cannot be measured in ${unit}`);
  return scale(food.per100, (qty * gpu) / 100);
}

export function gramsFor(food: Pick<Food, "baseUnit" | "unitGrams" | "name">, qty: number, unit: Unit): number {
  const gpu = gramsPerUnit(food, unit);
  if (gpu === null) throw new Error(`${food.name} cannot be measured in ${unit}`);
  return qty * gpu;
}

/** Nutrients actually eaten for a logged item (uses its snapshot). */
export function logItemNutrients(item: Pick<LogItem, "per100" | "gramsPerUnit" | "actualQty" | "status">): Nutrients {
  if (item.status === "planned" || item.status === "skipped") return { ...ZERO };
  return scale(item.per100, (item.actualQty * item.gramsPerUnit) / 100);
}

/** Nutrients the plan intended (for previews; never counted as intake). */
export function logItemPlanned(item: Pick<LogItem, "per100" | "gramsPerUnit" | "plannedQty">): Nutrients {
  return scale(item.per100, (item.plannedQty * item.gramsPerUnit) / 100);
}

/* ------------------------------------------------------------------ */
/* Raw ↔ cooked                                                       */
/* ------------------------------------------------------------------ */
export function rawToCooked(food: Pick<Food, "cookedYield" | "name">, rawGrams: number): number {
  if (!food.cookedYield) throw new Error(`${food.name} has no cooked-yield factor`);
  return rawGrams * food.cookedYield;
}
export function cookedToRaw(food: Pick<Food, "cookedYield" | "name">, cookedGrams: number): number {
  if (!food.cookedYield) throw new Error(`${food.name} has no cooked-yield factor`);
  return cookedGrams / food.cookedYield;
}

/* ------------------------------------------------------------------ */
/* Recipes                                                            */
/* ------------------------------------------------------------------ */
export interface RecipeNutrition {
  total: Nutrients;
  totalGrams: number;
  rawGrams: number;
  cookedGrams: number;
  per100: Nutrients;
  perServing: Nutrients;
  servingGrams: number;
  missing: string[];
}

export function recipeNutrition(recipe: Pick<Recipe, "ingredients" | "cookedYieldG" | "servings">, foods: Map<string, Food> | Record<string, Food>): RecipeNutrition {
  const get = (id: string) => (foods instanceof Map ? foods.get(id) : foods[id]);
  let total = { ...ZERO };
  let rawGrams = 0;
  const missing: string[] = [];
  for (const ing of recipe.ingredients) {
    const f = get(ing.foodId);
    if (!f) {
      missing.push(ing.foodId);
      continue;
    }
    total = add(total, nutrientsFor(f, ing.qty, ing.unit));
    rawGrams += gramsFor(f, ing.qty, ing.unit);
  }
  const cookedGrams = recipe.cookedYieldG ?? rawGrams;
  if (cookedGrams <= 0) throw new Error("Recipe yield must be greater than zero");
  if (recipe.servings <= 0) throw new Error("Servings must be greater than zero");
  return {
    total,
    totalGrams: cookedGrams,
    rawGrams,
    cookedGrams,
    per100: scale(total, 100 / cookedGrams),
    perServing: scale(total, 1 / recipe.servings),
    servingGrams: cookedGrams / recipe.servings,
    missing,
  };
}

/** Percentage helpers */
export function pct(value: number, target: number) {
  if (!target) return 0;
  return Math.max(0, (value / target) * 100);
}

export function formatQty(qty: number, unit: Unit) {
  const q = Number.isInteger(qty) ? qty : round(qty, 2);
  const label = UNIT_LABEL[unit];
  if (unit === "piece") return `${q} ${q === 1 ? "pc" : "pcs"}`;
  if (unit === "cup") return `${q} ${q === 1 ? "cup" : "cups"}`;
  if (unit === "serving") return `${q} ${q === 1 ? "serving" : "servings"}`;
  return `${q} ${label}`;
}
