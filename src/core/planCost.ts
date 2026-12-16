import type { Food, GroceryCategory, InventoryItem, MealTemplate, PriceEntry, Recipe } from "./types";
import { buildGroceryList, expandToRaw, type RawNeed, foodCost } from "./grocery";
import { gramsPerUnit, nutrientsFor } from "./nutrition";
import { WEEKS_PER_MONTH } from "./costMetrics";

/**
 * Approximate grocery expense of the repeating weekly meal plan.
 *
 * Uses only the prices stored in the app (seeded estimates or the user's own).
 * Items without a price are NOT guessed: they are listed in `unpriced` and
 * excluded from the totals, so the figure is a lower bound when that list is
 * non-empty.
 */
export interface MealCost { templateId: string; title: string; cost: number | null }
export interface DayCost { weekday: number; cost: number; meals: MealCost[] }
export interface PlanCost {
  /** Sum of what the planned portions cost to eat (per-day breakdown adds up to this). */
  eatCost: number;
  /** Shopping cost for one week: quantities rounded up to buyable amounts, no kitchen stock subtracted. */
  shopCost: number;
  /** Shopping cost after subtracting what the inventory says is already in the kitchen. */
  toBuyCost: number;
  days: DayCost[];
  byCategory: { category: GroceryCategory; cost: number }[];
  /** Foods used by the plan that have no price; excluded from totals. */
  unpriced: { foodId: string; name: string }[];
  /** True when any price used is a seeded estimate, not the user's own. */
  usesEstimates: boolean;
  estimatedCount: number;
  pricedCount: number;
  /** Rolled-up cost of eating the plan (priced foods only). */
  eatPerDay: number;
  eatPerMonth: number;
  shopPerMonth: number;
  /** average cost of one planned meal (priced meals only) */
  perMeal: number | null;
  /** INR per 100 kcal and per 10 g protein, over the priced foods only; null when nothing is priced */
  per100kcal: number | null;
  per10gProtein: number | null;
  /** share (0–1) of the plan's calories that have a price; below 1 the two ratios are partial */
  priceCoverage: number;
}

export function templateNeeds(t: MealTemplate, foods: Map<string, Food>, recipes: Map<string, Recipe>): RawNeed[] {
  const out: RawNeed[] = [];
  for (const it of t.items) {
    const f = foods.get(it.foodId);
    if (!f) continue;
    const g = it.qty * (gramsPerUnit(f, it.unit) ?? 0);
    if (g > 0) out.push(...expandToRaw(f.id, g, foods, recipes));
  }
  return out;
}

function templateCost(t: MealTemplate, foods: Map<string, Food>, recipes: Map<string, Recipe>, prices: Map<string, PriceEntry>): number | null {
  let total = 0;
  let any = false;
  for (const it of t.items) {
    const f = foods.get(it.foodId);
    if (!f) continue;
    const g = it.qty * (gramsPerUnit(f, it.unit) ?? 0);
    const c = g > 0 ? foodCost(f, g, foods, recipes, prices) : null;
    if (c !== null) { total += c; any = true; }
  }
  return any ? total : null;
}

export function weeklyPlanCost(
  templates: MealTemplate[],
  foods: Map<string, Food>,
  recipes: Map<string, Recipe>,
  prices: Map<string, PriceEntry>,
  inventory: Map<string, InventoryItem> = new Map(),
): PlanCost {
  const days: DayCost[] = [];
  const allNeeds: RawNeed[] = [];
  let pricedKcal = 0, totalKcal = 0, pricedProtein = 0, pricedCostSum = 0, pricedMeals = 0, mealCostSum = 0;
  for (let wd = 0; wd < 7; wd++) {
    const ts = templates.filter((t) => t.weekday === wd).sort((a, b) => a.order - b.order);
    const meals = ts.map((t) => ({ templateId: t.id, title: t.title, cost: templateCost(t, foods, recipes, prices) }));
    days.push({ weekday: wd, cost: meals.reduce((a, m) => a + (m.cost ?? 0), 0), meals });
    for (const t of ts) allNeeds.push(...templateNeeds(t, foods, recipes));
    for (const t of ts) {
      let mealPriced = false;
      for (const it of t.items) {
        const f = foods.get(it.foodId);
        if (!f) continue;
        const g = it.qty * (gramsPerUnit(f, it.unit) ?? 0);
        if (g <= 0) continue;
        const n = nutrientsFor(f, it.qty, it.unit);
        totalKcal += n.kcal;
        const c = foodCost(f, g, foods, recipes, prices);
        if (c !== null) { pricedKcal += n.kcal; pricedProtein += n.protein; pricedCostSum += c; mealPriced = true; }
      }
      if (mealPriced) { pricedMeals++; mealCostSum += meals.find((m) => m.templateId === t.id)?.cost ?? 0; }
    }
  }
  const full = buildGroceryList(allNeeds, foods, prices, inventory, { useInventory: false });
  const after = buildGroceryList(allNeeds, foods, prices, inventory, { useInventory: true });
  const cat = new Map<GroceryCategory, number>();
  const unpriced: PlanCost["unpriced"] = [];
  let estimatedCount = 0, pricedCount = 0;
  for (const r of full) {
    if (r.estPrice === null) { unpriced.push({ foodId: r.foodId, name: r.name }); continue; }
    pricedCount++;
    if (prices.get(r.foodId)?.estimated) estimatedCount++;
    cat.set(r.category, (cat.get(r.category) ?? 0) + r.estPrice);
  }
  const sum = (rows: typeof full) => rows.reduce((a, r) => a + (r.estPrice ?? 0), 0);
  const eatCost = days.reduce((a, d) => a + d.cost, 0);
  return {
    eatPerDay: eatCost / 7,
    eatPerMonth: eatCost * WEEKS_PER_MONTH,
    shopPerMonth: sum(full) * WEEKS_PER_MONTH,
    perMeal: pricedMeals ? mealCostSum / pricedMeals : null,
    per100kcal: pricedKcal > 0 ? (pricedCostSum / pricedKcal) * 100 : null,
    per10gProtein: pricedProtein > 0 ? (pricedCostSum / pricedProtein) * 10 : null,
    priceCoverage: totalKcal > 0 ? pricedKcal / totalKcal : 1,
    eatCost,
    shopCost: sum(full),
    toBuyCost: sum(after),
    days,
    byCategory: [...cat].map(([category, cost]) => ({ category, cost })).sort((a, b) => b.cost - a.cost),
    unpriced,
    usesEstimates: estimatedCount > 0,
    estimatedCount,
    pricedCount,
  };
}


export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
