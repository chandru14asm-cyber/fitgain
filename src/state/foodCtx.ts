import type { Ctx } from "@/core/replacement";
import type { Food, Nutrients } from "@/core/types";
import { dishInKitchen, foodCost } from "@/core/grocery";
import { useLive } from "./live";
import { dietState, loadDietContext } from "@/core/diet/engine";

/** Foods + prices + kitchen inventory, for the replacement and "what to eat" engines. */
export function useFoodCtx() {
  return useLive(async (db) => {
    const [foods, recipes, prices, inventory, dctx] = await Promise.all([db.foods.toArray(), db.recipes.toArray(), db.prices.toArray(), db.inventory.toArray(), loadDietContext(db)]);
    const diet = dietState(dctx);
    const fm = new Map(foods.map((f) => [f.id, f]));
    const rm = new Map(recipes.map((r) => [r.id, r]));
    const pm = new Map(prices.map((p) => [p.foodId, p]));
    const im = new Map(inventory.map((i) => [i.foodId, i]));
    const ctx = (remaining?: Nutrients): Ctx => ({
      prices: pm, inventory: im, allowEggs: true, remaining, diet,
      costFn: (f: Food, g: number) => foodCost(f, g, fm, rm, pm),
      kitchenFn: (f: Food) => dishInKitchen(f, fm, rm, im),
    });
    return { foods, fm, rm, pm, im, ctx, diet, dctx };
  }, []);
}
