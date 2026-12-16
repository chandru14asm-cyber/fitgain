import type { Food, GroceryCategory, InventoryItem, MealLog, PriceEntry, Recipe } from "./types";
import { gramsPerUnit } from "./nutrition";

export interface RawNeed { foodId: string; grams: number }

/**
 * Break any food into the raw ingredients you buy, scaled by quantity.
 * Dishes are expanded through their recipe (recursively) using the recipe's
 * cooked yield, so "2 cups cooked rice" becomes ≈114 g raw rice.
 */
export function expandToRaw(foodId: string, grams: number, foods: Map<string, Food>, recipes: Map<string, Recipe>, depth = 0): RawNeed[] {
  const f = foods.get(foodId);
  if (!f || grams <= 0) return [];
  if (!f.recipeId || depth > 4) return [{ foodId, grams }];
  const r = recipes.get(f.recipeId);
  if (!r) return [{ foodId, grams }];
  let rawTotal = 0;
  const parts: { id: string; g: number }[] = [];
  for (const ing of r.ingredients) {
    const inf = foods.get(ing.foodId);
    if (!inf) continue;
    const gpu = gramsPerUnit(inf, ing.unit) ?? 0;
    parts.push({ id: ing.foodId, g: ing.qty * gpu });
    rawTotal += ing.qty * gpu;
  }
  const yieldG = r.cookedYieldG ?? rawTotal;
  if (yieldG <= 0) return [];
  const factor = grams / yieldG;
  return parts.flatMap((p) => expandToRaw(p.id, p.g * factor, foods, recipes, depth + 1));
}

export function mergeNeeds(needs: RawNeed[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const n of needs) m.set(n.foodId, (m.get(n.foodId) ?? 0) + n.grams);
  return m;
}

/** What a set of meals requires (planned quantities; skipped items excluded). */
export function needsForMeals(meals: MealLog[], foods: Map<string, Food>, recipes: Map<string, Recipe>): RawNeed[] {
  const out: RawNeed[] = [];
  for (const m of meals) {
    for (const i of m.items) {
      if (i.status === "skipped") continue;
      const qty = i.status === "planned" ? i.plannedQty : Math.max(i.plannedQty, i.actualQty);
      out.push(...expandToRaw(i.foodId, qty * i.gramsPerUnit, foods, recipes));
    }
  }
  return out;
}

export type BuyUnit = "g" | "ml" | "piece";

/** Weight to buy for `grams` of edible food: bones, shell and skin are bought but not eaten. */
export function purchaseGrams(food: Pick<Food, "edibleFraction">, grams: number): number {
  return grams / (food.edibleFraction ?? 1);
}

/** Grams (or ml) in one packet, when the price is per packet. */
export function packetSizeOf(price?: PriceEntry): number | null {
  return price?.per === "packet" && price.packetSize && price.packetSize > 0 ? price.packetSize : null;
}

export function buyUnitFor(food: Food, price?: PriceEntry): BuyUnit {
  if (price?.per === "piece" && food.unitGrams.piece) return "piece";
  return food.baseUnit === "ml" ? "ml" : "g";
}

export function toBuyUnits(food: Food, grams: number, unit: BuyUnit): number {
  if (unit === "piece") return grams / (food.unitGrams.piece ?? 1);
  return grams;
}

export function priceFor(food: Food, qtyInBuyUnit: number, unit: BuyUnit, price?: PriceEntry): number | null {
  if (!price) return null;
  if (unit === "piece") return price.per === "piece" ? qtyInBuyUnit * price.price : null;
  if (price.per === "packet") {
    const size = packetSizeOf(price);
    return size ? (qtyInBuyUnit / size) * price.price : null;
  }
  // g or ml -> per kg / per litre
  return (qtyInBuyUnit / 1000) * price.price;
}

export interface GroceryRow {
  foodId: string;
  name: string;
  nameTa: string;
  category: GroceryCategory;
  unit: BuyUnit;
  required: number;
  available: number;
  toBuy: number;
  /** Whole packets to buy, when the price is per packet (toBuy is then packets × packet size). */
  packets?: number;
  packetSize?: number;
  /** share of the bought weight that is edible (<1 for bone-in meat, whole fish, shell eggs) */
  edibleFraction?: number;
  estPrice: number | null;
  priceEstimated: boolean;
}

export function roundBuy(q: number, unit: BuyUnit) {
  if (unit === "piece") return Math.ceil(q - 1e-9);
  if (q <= 0) return 0;
  if (q < 50) return Math.ceil(q / 5) * 5;
  return Math.ceil(q / 10) * 10;
}

export function buildGroceryList(
  needs: RawNeed[],
  foods: Map<string, Food>,
  prices: Map<string, PriceEntry>,
  inventory: Map<string, InventoryItem>,
  opts: { useInventory?: boolean } = {},
): GroceryRow[] {
  const merged = mergeNeeds(needs);
  const rows: GroceryRow[] = [];
  for (const [foodId, grams] of merged) {
    const f = foods.get(foodId);
    if (!f) continue;
    const price = prices.get(foodId);
    const unit = buyUnitFor(f, price);
    const required = roundBuy(toBuyUnits(f, purchaseGrams(f, grams), unit), unit);
    const inv = inventory.get(foodId);
    let available = 0;
    if (opts.useInventory !== false && inv) {
      available = inv.unit === unit ? inv.qty : inv.unit === "piece" ? inv.qty * (f.unitGrams.piece ?? 0) : unit === "piece" ? inv.qty / (f.unitGrams.piece ?? Infinity) : inv.qty;
    }
    const size = packetSizeOf(price);
    let toBuy = Math.max(0, roundBuy(required - available, unit));
    let packets: number | undefined;
    if (size && unit !== "piece") {
      packets = Math.ceil(toBuy / size - 1e-9);
      toBuy = packets * size;
    }
    rows.push({
      foodId,
      name: f.name,
      nameTa: f.nameTa,
      category: f.groceryCategory ?? "Cooking essentials",
      unit,
      required,
      available: Math.round(available * 10) / 10,
      toBuy,
      ...(packets !== undefined ? { packets, packetSize: size ?? undefined } : {}),
      ...(f.edibleFraction && f.edibleFraction < 1 ? { edibleFraction: f.edibleFraction } : {}),
      estPrice: priceFor(f, toBuy, unit, price),
      priceEstimated: price?.estimated ?? true,
    });
  }
  return rows.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

/** Cost of eating `grams` of any food, using raw ingredient prices (dishes via their recipe). */
export function foodCost(food: Food, grams: number, foods: Map<string, Food>, recipes: Map<string, Recipe>, prices: Map<string, PriceEntry>): number | null {
  const needs = expandToRaw(food.id, grams, foods, recipes);
  let total = 0;
  let any = false;
  for (const n of needs) {
    const f = foods.get(n.foodId);
    const p = prices.get(n.foodId);
    if (!f || !p) continue;
    const unit = buyUnitFor(f, p);
    const c = priceFor(f, toBuyUnits(f, purchaseGrams(f, n.grams), unit), unit, p);
    if (c !== null) {
      total += c;
      any = true;
    }
  }
  return any ? total : null;
}

export function recipeCostPerServing(r: Recipe, foods: Map<string, Food>, prices: Map<string, PriceEntry>): number | null {
  let total = 0;
  let any = false;
  for (const ing of r.ingredients) {
    const f = foods.get(ing.foodId);
    const p = prices.get(ing.foodId);
    if (!f || !p) continue;
    const g = ing.qty * (gramsPerUnit(f, ing.unit) ?? 0);
    const unit = buyUnitFor(f, p);
    const qty = ing.unit === "piece" && unit === "piece" ? ing.qty / (f.edibleFraction ?? 1) : toBuyUnits(f, purchaseGrams(f, g), unit);
    const c = priceFor(f, qty, unit, p);
    if (c !== null) {
      total += c;
      any = true;
    }
  }
  return any ? total / r.servings : null;
}

/** Ingredients of a dish are "in the kitchen" if every main (≥10 g) ingredient is stocked. */
export function dishInKitchen(food: Food, foods: Map<string, Food>, recipes: Map<string, Recipe>, inventory: Map<string, InventoryItem>): boolean {
  if (!food.recipeId) return (inventory.get(food.id)?.qty ?? 0) > 0;
  const r = recipes.get(food.recipeId);
  if (!r) return false;
  return r.ingredients.every((i) => {
    const f = foods.get(i.foodId);
    if (!f) return false;
    const g = i.qty * (gramsPerUnit(f, i.unit) ?? 0);
    if (g < 10 * (r.servings || 1) && f.groceryCategory === "Cooking essentials") return true;
    return (inventory.get(i.foodId)?.qty ?? 0) > 0;
  });
}

export const BUDGET_SWAPS: { from: string; to: string; tip: string }[] = [
  { from: "paneer", to: "soya_chunks", tip: "40 g dry soya chunks give about 21 g protein for a fraction of the cost of 100 g paneer (≈19 g protein)." },
  { from: "paneer", to: "egg", tip: "Three eggs give about 20 g protein and usually cost less than 100 g paneer." },
  { from: "oats", to: "ragi", tip: "Ragi flour is cheaper than oats and works for porridge and shakes." },
  { from: "ghee", to: "oil", tip: "Use cooking oil for tempering and keep ghee for a teaspoon on rice; same calories, lower cost." },
  { from: "milk_buffalo", to: "milk_toned", tip: "Toned milk costs less; add a banana or peanuts to recover the calories." },
  { from: "curd", to: "milk_toned", tip: "Set curd at home from toned milk instead of buying packet curd." },
  { from: "rajma", to: "black_chana", tip: "Black chana is usually cheaper than rajma with similar protein." },
  { from: "orange", to: "guava", tip: "Guava is often cheaper in season and higher in fibre and vitamin C." },
];

export const CATEGORY_TA: Record<GroceryCategory, string> = {
  Vegetables: "காய்கறிகள்",
  Fruits: "பழங்கள்",
  Eggs: "முட்டை",
  Dairy: "பால் பொருட்கள்",
  Pulses: "பருப்பு வகைகள்",
  "Rice and grains": "அரிசி & தானியங்கள்",
  "Cooking essentials": "சமையல் பொருட்கள்",
  Poultry: "கோழி இறைச்சி",
  Meat: "இறைச்சி",
  "Fish and seafood": "மீன் & கடல் உணவு",
  "Nuts and seeds": "நட்ஸ் & விதைகள்",
  "Dried fruits": "உலர் பழங்கள்",
  "Oils and fats": "எண்ணெய் & கொழுப்பு",
};
