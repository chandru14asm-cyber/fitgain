import { describe, expect, it } from "vitest";
import { weeklyPlanCost } from "@/core/planCost";
import { freshDB } from "./helpers";

async function load() {
  const db = await freshDB();
  const [t, f, r, p, i] = await Promise.all([db.mealTemplates.toArray(), db.foods.toArray(), db.recipes.toArray(), db.prices.toArray(), db.inventory.toArray()]);
  return { db, templates: t, foods: new Map(f.map((x) => [x.id, x])), recipes: new Map(r.map((x) => [x.id, x])), prices: new Map(p.map((x) => [x.foodId, x])), inv: new Map(i.map((x) => [x.foodId, x])) };
}

describe("weekly plan grocery expense", () => {
  it("adds up per-day costs, rounds shopping up, and flags seeded estimates", async () => {
    const d = await load();
    const c = weeklyPlanCost(d.templates, d.foods, d.recipes, d.prices, d.inv);
    expect(c.days).toHaveLength(7);
    expect(c.eatCost).toBeGreaterThan(0);
    expect(Math.abs(c.days.reduce((a, x) => a + x.cost, 0) - c.eatCost)).toBeLessThan(1e-6);
    expect(c.shopCost).toBeGreaterThanOrEqual(c.eatCost - 1);
    expect(c.toBuyCost).toBeLessThanOrEqual(c.shopCost);
    expect(c.usesEstimates).toBe(true);
    expect(c.byCategory.reduce((a, b) => a + b.cost, 0)).toBeCloseTo(c.shopCost, 6);
  });

  it("never invents a price: removing one lists the food as unpriced and lowers the total", async () => {
    const d = await load();
    const base = weeklyPlanCost(d.templates, d.foods, d.recipes, d.prices);
    const used = base.byCategory.length && [...d.prices.keys()].find((id) => d.templates.some((t) => t.items.some((it) => it.foodId === id)));
    expect(used).toBeTruthy();
    const prices = new Map(d.prices);
    prices.delete(used as string);
    const c = weeklyPlanCost(d.templates, d.foods, d.recipes, prices);
    expect(c.unpriced.map((u) => u.foodId)).toContain(used);
    expect(c.shopCost).toBeLessThan(base.shopCost);
  });

  it("uses the user's own price once entered and subtracts kitchen stock", async () => {
    const d = await load();
    const row = weeklyPlanCost(d.templates, d.foods, d.recipes, d.prices);
    const own = new Map([...d.prices].map(([k, v]) => [k, { ...v, estimated: false }]));
    expect(weeklyPlanCost(d.templates, d.foods, d.recipes, own).usesEstimates).toBe(false);
    const stocked = new Map([...d.prices.keys()].map((id) => [id, { foodId: id, qty: 100000, unit: d.prices.get(id)!.per === "piece" ? ("piece" as const) : d.foods.get(id)?.baseUnit === "ml" ? ("ml" as const) : ("g" as const), updatedAt: 0 }]));
    const c = weeklyPlanCost(d.templates, d.foods, d.recipes, d.prices, stocked as never);
    expect(c.toBuyCost).toBeLessThan(row.shopCost);
    expect(c.shopCost).toBeCloseTo(row.shopCost, 6);
  });
});
