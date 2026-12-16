import type { Food, Nutrients, PriceEntry, InventoryItem, Unit } from "./types";
import { availableUnits, gramsPerUnit, nutrientsFor, round } from "./nutrition";

/**
 * Food replacement engine.
 * Scores candidate foods by how closely an *adjusted quantity* matches the
 * original item's calories and protein, then by cost, availability (kitchen
 * inventory) and diet rules. It only suggests; nothing is replaced until the
 * user confirms.
 */
export interface Suggestion {
  food: Food;
  qty: number;
  unit: Unit;
  nutrients: Nutrients;
  diff: Nutrients;
  costInr: number | null;
  /** cost of the suggestion minus cost of the original (null when a price is missing) */
  costDiff: number | null;
  inKitchen: boolean;
  score: number;
  reasons: string[];
}

export interface Ctx {
  prices: Map<string, PriceEntry>;
  inventory: Map<string, InventoryItem>;
  /** foods allowed by the diet (vegetarian + eggs + dairy) */
  allowEggs: boolean;
  /** Remaining nutrients for the day (optional) – used to prefer protein when short. */
  remaining?: Nutrients;
  /** Optional cost function (handles dishes via their recipe). */
  costFn?: (food: Food, grams: number, pieces: number | null) => number | null;
  /** Optional kitchen check (handles dishes via their ingredients). */
  kitchenFn?: (food: Food) => boolean;
  /**
   * Diet preferences (food preferences screen). When given, it decides what is
   * allowed: excluded foods, allergies and the diet type are never suggested,
   * and preferred foods rank higher. Without it the original vegetarian + egg
   * rules apply.
   */
  diet?: (food: Food) => "preferred" | "allowed" | "excluded";
}

const EXCLUDE_TAGS = ["meat", "fish", "whey", "mass-gainer"];

export function costOf(food: Food, grams: number, pieces: number | null, prices: Map<string, PriceEntry>): number | null {
  const p = prices.get(food.id);
  if (!p) return null;
  if (p.per === "piece") return pieces !== null ? pieces * p.price : food.unitGrams.piece ? (grams / food.unitGrams.piece) * p.price : null;
  return (grams / 1000) * p.price;
}

export function inKitchen(food: Food, inventory: Map<string, InventoryItem>) {
  const inv = inventory.get(food.id);
  return !!inv && inv.qty > 0;
}

/** Round a quantity to something you can actually serve. */
export function practicalQty(qty: number, unit: Unit): number {
  if (unit === "piece") return Math.max(0.5, Math.round(qty * 2) / 2);
  if (unit === "cup" || unit === "serving") return Math.max(0.25, Math.round(qty * 4) / 4);
  if (unit === "tsp" || unit === "tbsp") return Math.max(0.5, Math.round(qty * 2) / 2);
  if (qty >= 100) return Math.round(qty / 10) * 10;
  return Math.max(5, Math.round(qty / 5) * 5);
}

function bestUnit(food: Food): Unit {
  const units = availableUnits(food);
  if (units.includes(food.defaultUnit)) return food.defaultUnit;
  return units[0] ?? "g";
}

function allowed(food: Food, ctx: Ctx) {
  if (food.tags.some((t) => ["whey", "mass-gainer"].includes(t))) return false;
  if (ctx.diet) return ctx.diet(food) !== "excluded";
  if (food.tags.some((t) => EXCLUDE_TAGS.includes(t))) return false;
  if (!ctx.allowEggs && food.containsEgg) return false;
  if (food.costLevel >= 3 && food.tags.includes("nut")) return false; // avoid expensive nuts
  return true;
}

/**
 * Suggest replacements for `target` (qty in unit).
 * Matching on energy and protein; weights shift towards protein when the day is short on protein.
 */
export function suggestReplacements(target: { food: Food; qty: number; unit: Unit }, candidates: Food[], ctx: Ctx, limit = 6): Suggestion[] {
  const orig = nutrientsFor(target.food, target.qty, target.unit);
  if (orig.kcal <= 0) return [];
  const proteinShort = ctx.remaining ? ctx.remaining.protein > 15 : false;
  const wProtein = proteinShort ? 0.6 : 0.4;
  const wKcal = 1 - wProtein;
  const out: Suggestion[] = [];
  for (const f of candidates) {
    if (f.id === target.food.id || !allowed(f, ctx)) continue;
    if (f.per100.kcal <= 0) continue;
    // Pure fats / condiments are poor swaps for a meal component.
    if (f.tags.includes("fat") && !target.food.tags.includes("fat")) continue;
    const unit = bestUnit(f);
    const gpu = gramsPerUnit(f, unit);
    if (!gpu) continue;
    // quantity that matches calories
    const grams = (orig.kcal / f.per100.kcal) * 100;
    let qty = practicalQty(grams / gpu, unit);
    // keep portions realistic (no 900 g of cabbage)
    const maxGrams = Math.max(400, (target.qty * (gramsPerUnit(target.food, target.unit) ?? 100)) * 2.5);
    if (qty * gpu > maxGrams) continue;
    const n = nutrientsFor(f, qty, unit);
    const kcalErr = Math.abs(n.kcal - orig.kcal) / Math.max(orig.kcal, 1);
    const protErr = Math.abs(n.protein - orig.protein) / Math.max(orig.protein, 5);
    const cf = ctx.costFn ?? ((fd: Food, g: number, pc: number | null) => costOf(fd, g, pc, ctx.prices));
    const cost = cf(f, qty * gpu, unit === "piece" ? qty : null);
    const origCost = cf(target.food, target.qty * (gramsPerUnit(target.food, target.unit) ?? 0), target.unit === "piece" ? target.qty : null);
    const kitchen = ctx.kitchenFn ? ctx.kitchenFn(f) : inKitchen(f, ctx.inventory);
    let score = 100 - (wKcal * kcalErr + wProtein * protErr) * 100;
    if (kitchen) score += 8;
    if (ctx.diet?.(f) === "preferred") score += 6;
    score -= (f.costLevel - 1) * 6;
    if (cost !== null && origCost !== null && cost > origCost * 1.5) score -= 8;
    if (proteinShort && n.protein > orig.protein) score += 5;
    const reasons: string[] = [];
    if (kcalErr < 0.1) reasons.push("similar calories");
    if (protErr < 0.2) reasons.push("similar protein");
    else if (n.protein > orig.protein) reasons.push(`+${round(n.protein - orig.protein)} g protein`);
    if (kitchen) reasons.push("in your kitchen");
    if (f.costLevel === 1) reasons.push("budget-friendly");
    if (ctx.diet?.(f) === "preferred") reasons.push("a food you prefer");
    out.push({
      food: f, qty, unit, nutrients: n,
      diff: { kcal: n.kcal - orig.kcal, protein: n.protein - orig.protein, carbs: n.carbs - orig.carbs, fat: n.fat - orig.fat, fibre: n.fibre - orig.fibre },
      costInr: cost, costDiff: cost !== null && origCost !== null ? Math.round(cost - origCost) : null, inKitchen: kitchen, score, reasons,
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Simple, affordable add-ons used for "what should I eat now" and plan gap fillers. */
export const ADDON_IDS = [
  "banana", "milk_toned", "egg", "peanuts", "curd", "chapati", "chickpea_sundal", "green_gram_sundal",
  "banana_milkshake", "banana_oats_shake", "ragi_porridge", "egg_bhurji", "paneer_bhurji", "sweet_potato_chaat",
  "soya_curry", "ghee", "rice_cooked", "idli", "boiled_green_gram", "sweet_potato", "dal", "omelette",
  // food preferences upgrade (shown only when allowed by your food settings)
  "mixed_nuts", "peanut_sundal", "horse_gram_sundal", "banana_peanut_smoothie", "dates_milkshake", "buttermilk",
  "fried_egg", "grilled_chicken", "chicken_soup", "soya_pepper_fry", "almonds", "dates",
];

export interface EatNowOption {
  food: Food;
  qty: number;
  unit: Unit;
  nutrients: Nutrients;
  inKitchen: boolean;
  costInr: number | null;
  why: string;
  score: number;
}

/**
 * "What should I eat now?" – recommends Indian foods that fill the remaining
 * calories and protein, preferring what is already in the kitchen.
 */
export function whatToEatNow(remaining: Nutrients, foods: Food[], ctx: Ctx, opts: { minutesToNextMeal?: number | null } = {}): EatNowOption[] {
  if (remaining.kcal <= 50 && remaining.protein <= 5) return [];
  // Size the snack: don't push the whole remaining day into one sitting.
  const soon = opts.minutesToNextMeal != null && opts.minutesToNextMeal < 90;
  const kcalBudget = Math.min(Math.max(remaining.kcal, 0), soon ? 250 : 600);
  const proteinNeed = Math.max(remaining.protein, 0);
  const pool = foods.filter((f) => ADDON_IDS.includes(f.id) && allowed(f, ctx));
  const out: EatNowOption[] = [];
  for (const f of pool) {
    const unit = bestUnit(f);
    const gpu = gramsPerUnit(f, unit);
    if (!gpu) continue;
    const portion = f.defaultQty;
    let n = nutrientsFor(f, portion, unit);
    let qty = portion;
    if (n.kcal > kcalBudget * 1.15 && kcalBudget > 0) {
      qty = practicalQty((portion * kcalBudget) / n.kcal, unit);
      n = nutrientsFor(f, qty, unit);
    }
    if (n.kcal > kcalBudget * 1.25) continue;
    const kitchen = ctx.kitchenFn ? ctx.kitchenFn(f) : inKitchen(f, ctx.inventory);
    const proteinDensity = n.protein / Math.max(n.kcal, 1) * 100; // g per 100 kcal
    let score = 0;
    score += Math.min(n.kcal / Math.max(kcalBudget, 1), 1) * 40;
    score += proteinNeed > 10 ? Math.min(proteinDensity / 6, 1) * 40 : 10;
    if (kitchen) score += 15;
    score -= (f.costLevel - 1) * 8;
    const why: string[] = [];
    if (proteinNeed > 10 && proteinDensity >= 4) why.push("protein-rich");
    if (n.kcal >= 250) why.push("good calorie boost");
    if (kitchen) why.push("already in your kitchen");
    if (f.costLevel === 1) why.push("affordable");
    out.push({
      food: f, qty, unit, nutrients: n, inKitchen: kitchen,
      costInr: (ctx.costFn ?? ((fd: Food, g: number, pc: number | null) => costOf(fd, g, pc, ctx.prices)))(f, qty * gpu, unit === "piece" ? qty : null),
      why: why.join(" · ") || "fits your remaining targets", score,
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 6);
}
