import { describe, expect, it } from "vitest";
import { checkKey, deductEaten, loadGrocery, setActualPaid, togglePurchased } from "@/core/groceryActions";
import { completeMeal, getDayMeals, materializeDay } from "@/core/mealLog";
import { freshDB } from "./helpers";

const TODAY = "2026-12-14";

describe("grocery actions on SQLite", () => {
  it("builds a weekly list with prices and toggles purchases into inventory atomically", async () => {
    const db = await freshDB();
    const g = await loadGrocery(db, "week", TODAY, true);
    expect(g.rows.length).toBeGreaterThan(10);
    const row = g.rows.find((r) => r.toBuy > 0)!;
    const id = checkKey("week", g.start, row.foodId);

    await togglePurchased(db, row, id, TODAY, null);
    expect((await db.groceryChecks.get(id))?.purchased).toBe(true);
    const p = await db.purchases.get(`pc_${id}`);
    expect(p?.qty).toBe(row.toBuy);
    expect((await db.inventory.get(row.foodId))?.qty).toBeGreaterThanOrEqual(row.toBuy);

    await setActualPaid(db, id, 123);
    expect((await db.purchases.get(`pc_${id}`))?.amount).toBe(123);
    const after = await loadGrocery(db, "week", TODAY, true);
    expect(after.spentToday).toBe(123);
    expect(after.rows.find((r) => r.foodId === row.foodId)?.toBuy ?? 0).toBeLessThan(row.toBuy);

    const invBefore = (await db.inventory.get(row.foodId))!.qty;
    await togglePurchased(db, row, id, TODAY, 123);
    expect((await db.groceryChecks.get(id))?.purchased).toBe(false);
    expect(await db.purchases.get(`pc_${id}`)).toBeUndefined();
    expect((await db.inventory.get(row.foodId))!.qty).toBe(Math.max(0, invBefore - row.toBuy));
    await expect(setActualPaid(db, id, -1)).rejects.toThrow();
  });

  it("deducts eaten food from inventory once per day", async () => {
    const db = await freshDB();
    await materializeDay(db, TODAY);
    const meals = await getDayMeals(db, TODAY);
    await completeMeal(db, meals[0].id);
    for (const f of await db.foods.toArray()) if (f.groceryCategory) await db.inventory.put({ foodId: f.id, qty: 5000, unit: "g", updatedAt: 0 });
    const n = await deductEaten(db, TODAY);
    expect(n).toBeGreaterThan(0);
    const changed = (await db.inventory.toArray()).filter((i) => i.unit === "g" && i.qty < 5000);
    expect(changed.length).toBeGreaterThan(0);
    await expect(deductEaten(db, TODAY)).rejects.toThrow(/already/);
  });
});
