import type { FitGainDB } from "./db";
import { buildGroceryList, expandToRaw, needsForMeals, type GroceryRow } from "./grocery";
import { getDayMeals, isMaterialized, previewDay } from "./mealLog";
import { addDays, weekStart } from "./time";
import type { MealLog } from "./types";

export type GroceryPeriod = "today" | "tomorrow" | "week";

export function periodDates(period: GroceryPeriod, today: string) {
  return period === "today" ? [today] : period === "tomorrow" ? [addDays(today, 1)] : Array.from({ length: 7 }, (_, i) => addDays(today, i));
}
export const checkKey = (period: GroceryPeriod, start: string, foodId: string) => `${period}:${start}:${foodId}`;

/** Everything the grocery screen needs, from the planned meals that are still to be eaten. */
export async function loadGrocery(db: FitGainDB, period: GroceryPeriod, today: string, useInventory: boolean) {
  const dates = periodDates(period, today);
  const meals: MealLog[] = [];
  for (const date of dates) {
    if (date === today && (await isMaterialized(db, date))) meals.push(...(await getDayMeals(db, date)).map((m) => ({ ...m, items: m.items.filter((i) => i.status === "planned") })));
    else meals.push(...(await previewDay(db, date)));
  }
  const [foodsA, recipesA, pricesA, invA, checksA, purchases, budget, extrasM] = await Promise.all([
    db.foods.toArray(), db.recipes.toArray(), db.prices.toArray(), db.inventory.toArray(), db.groceryChecks.toArray(), db.purchases.toArray(),
    db.meta.get("monthlyBudget"), db.meta.get("groceryExtras"),
  ]);
  const foods = new Map(foodsA.map((f) => [f.id, f]));
  const recipes = new Map(recipesA.map((r) => [r.id, r]));
  const prices = new Map(pricesA.map((p) => [p.foodId, p]));
  const inventory = new Map(invA.map((i) => [i.foodId, i]));
  const extras = ((extrasM?.value as { foodId: string; servings: number; addedAt: number }[] | undefined) ?? []).filter((x) => x.addedAt > Date.now() - 7 * 86400000);
  // the plan is for one person; cooking for more people scales the shopping (Personalization → household servings)
  const servings = (await db.personalization.get("me"))?.food.householdServings ?? 1;
  const needs = needsForMeals(meals, foods, recipes).map((n) => (servings > 1 ? { ...n, grams: n.grams * servings } : n));
  if (period === "week") for (const x of extras) { const f = foods.get(x.foodId); if (f) needs.push(...expandToRaw(f.id, x.servings * (f.unitGrams.serving ?? 0), foods, recipes)); }
  const rows = buildGroceryList(needs, foods, prices, inventory, { useInventory });
  const ws = weekStart(today);
  const spent = (from: string, to: string) => purchases.filter((p) => p.date >= from && p.date <= to).reduce((a, p) => a + p.amount, 0);
  const stockedAtM = await db.meta.get("stockedAt");
  return {
    rows, prices, extras, start: dates[0], foods, inventory, servings,
    stockedAt: (stockedAtM?.value as Record<string, number> | undefined) ?? {},
    days: dates.length,
    checks: new Map(checksA.map((c) => [c.id, c])),
    budget: (budget?.value as number | null | undefined) ?? null,
    spentToday: spent(today, today),
    spentWeek: spent(ws, addDays(ws, 6)),
    spentLastWeek: spent(addDays(ws, -7), addDays(ws, -1)),
    spentMonth: spent(`${today.slice(0, 7)}-01`, today),
  };
}

/**
 * Tick / untick a grocery row. Ticking records a purchase and adds the amount to
 * inventory; unticking reverses both. All in one transaction.
 */
export async function togglePurchased(db: FitGainDB, row: GroceryRow, id: string, today: string, actualPrice: number | null) {
  await db.transaction("rw", db.groceryChecks, db.purchases, db.inventory, db.meta, async () => {
    const cur = await db.groceryChecks.get(id);
    if (cur?.purchased) {
      await db.groceryChecks.put({ ...cur, purchased: false });
      const p = await db.purchases.get(`pc_${id}`);
      if (p) {
        await db.purchases.delete(p.id);
        const inv = await db.inventory.get(row.foodId);
        if (inv && inv.unit === p.unit) await db.inventory.put({ ...inv, qty: Math.max(0, inv.qty - p.qty), updatedAt: Date.now() });
      }
    } else {
      const qty = row.toBuy || row.required;
      const amount = actualPrice ?? row.estPrice ?? 0;
      await db.groceryChecks.put({ id, purchased: true, actualPrice });
      await db.purchases.put({ id: `pc_${id}`, date: today, foodId: row.foodId, qty, unit: row.unit, amount, addToInventory: true });
      const inv = await db.inventory.get(row.foodId);
      await db.inventory.put({ foodId: row.foodId, qty: (inv && inv.unit === row.unit ? inv.qty : 0) + qty, unit: row.unit, updatedAt: Date.now() });
      await markStocked(db, row.foodId);
    }
  });
}

export async function setActualPaid(db: FitGainDB, id: string, amount: number) {
  if (!(amount >= 0)) throw new Error("Enter an amount of 0 or more");
  await db.transaction("rw", db.groceryChecks, db.purchases, async () => {
    const cur = await db.groceryChecks.get(id);
    await db.groceryChecks.put({ id, purchased: cur?.purchased ?? false, actualPrice: amount });
    if (cur?.purchased) await db.purchases.update(`pc_${id}`, { amount });
  });
}

/** Subtract today's eaten food (as raw ingredients) from inventory, once per day. */
export async function deductEaten(db: FitGainDB, today: string) {
  if (await db.meta.get(`deducted:${today}`)) throw new Error("Today's meals were already deducted");
  const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
  const recipes = new Map((await db.recipes.toArray()).map((r) => [r.id, r]));
  const meals = await getDayMeals(db, today);
  const used = new Map<string, number>();
  for (const m of meals) for (const i of m.items) {
    if (i.status === "planned" || i.status === "skipped") continue;
    for (const n of expandToRaw(i.foodId, i.actualQty * i.gramsPerUnit, foods, recipes)) used.set(n.foodId, (used.get(n.foodId) ?? 0) + n.grams);
  }
  await db.transaction("rw", db.inventory, db.meta, async () => {
    for (const [id, g] of used) {
      const inv = await db.inventory.get(id);
      const f = foods.get(id);
      if (!inv || !f) continue;
      const amt = inv.unit === "piece" ? g / (f.unitGrams.piece ?? Infinity) : g;
      await db.inventory.put({ ...inv, qty: Math.max(0, Math.round((inv.qty - amt) * 10) / 10), updatedAt: Date.now() });
    }
    await db.meta.put({ key: `deducted:${today}`, value: Date.now() });
  });
  return used.size;
}

/** Day each food was last stocked (ms), used for perishable reminders. */
export async function loadStockedAt(db: FitGainDB): Promise<Record<string, number>> {
  return ((await db.meta.get("stockedAt"))?.value as Record<string, number> | undefined) ?? {};
}

export async function markStocked(db: FitGainDB, foodId: string, at = Date.now()) {
  const cur = await loadStockedAt(db);
  await db.meta.put({ key: "stockedAt", value: { ...cur, [foodId]: at } });
}
