import { describe, expect, it } from "vitest";
import { buildGroceryList, foodCost, packetSizeOf, purchaseGrams } from "@/core/grocery";
import { foodEconomics, pricePerKg, summariseCost } from "@/core/costMetrics";
import { loadStockedAt } from "@/core/groceryActions";
import { togglePurchased } from "@/core/groceryActions";
import { contribution, isTopping, toppingUnits } from "@/core/nutsSeeds";
import { gramsPerUnit } from "@/core/nutrition";
import { weeklyPlanCost } from "@/core/planCost";
import { buyFreshAdvice, perishableAlerts, storageFor } from "@/core/storage";
import type { Food, InventoryItem, PriceEntry } from "@/core/types";
import { freshDB } from "./helpers";

async function load() {
  const db = await freshDB();
  const [f, r, p, t, i] = await Promise.all([db.foods.toArray(), db.recipes.toArray(), db.prices.toArray(), db.mealTemplates.toArray(), db.inventory.toArray()]);
  return { db, foodsA: f, foods: new Map(f.map((x) => [x.id, x])), recipes: new Map(r.map((x) => [x.id, x])), prices: new Map(p.map((x) => [x.foodId, x])), templates: t, inv: new Map(i.map((x) => [x.foodId, x])) };
}
const price = (foodId: string, p: number, per: PriceEntry["per"], packetSize?: number): PriceEntry => ({ foodId, price: p, per, packetSize, estimated: false, updatedAt: 0 });
const first = (foods: Food[], cat: string) => foods.find((f) => f.category === cat) as Food;

describe("grocery categories and units", () => {
  it("groups new foods in their own grocery categories", async () => {
    const d = await load();
    const cats = new Set(d.foodsA.map((f) => f.groceryCategory));
    for (const c of ["Poultry", "Meat", "Fish and seafood", "Nuts and seeds", "Dried fruits", "Dairy", "Eggs", "Vegetables", "Fruits"]) expect(cats.has(c as never)).toBe(true);
  });

  it("buys whole packets and prices them by packet", async () => {
    const d = await load();
    const almonds = d.foods.get("almonds") as Food;
    const prices = new Map([["almonds", price("almonds", 180, "packet", 200)]]);
    expect(packetSizeOf(prices.get("almonds"))).toBe(200);
    const rows = buildGroceryList([{ foodId: "almonds", grams: 250 }], d.foods, prices, new Map());
    expect(rows[0].unit).toBe("g");
    expect(rows[0].packets).toBe(2);
    expect(rows[0].toBuy).toBe(400);
    expect(rows[0].estPrice).toBe(360);
    expect(pricePerKg(almonds, prices.get("almonds"))).toBe(900);
  });

  it("converts per-piece prices to per kg only when the piece weight is known", async () => {
    const d = await load();
    expect(pricePerKg(d.foods.get("almonds") as Food, price("almonds", 1, "piece"))).toBeCloseTo((1 / 1.2) * 1000, 6);
    expect(pricePerKg({ unitGrams: {}, baseUnit: "g" }, price("x", 1, "piece"))).toBeNull();
    expect(pricePerKg({ unitGrams: {}, baseUnit: "g" }, price("x", 10, "packet"))).toBeNull(); // no packet size
  });

  it("prices in litres for liquids", async () => {
    const d = await load();
    const milk = d.foods.get("milk_toned") as Food;
    const rows = buildGroceryList([{ foodId: "milk_toned", grams: 1500 }], d.foods, new Map([["milk_toned", price("milk_toned", 56, "litre")]]), new Map());
    expect(rows[0].unit).toBe("ml");
    expect(rows[0].estPrice).toBeCloseTo(1.5 * 56, 6);
    expect(milk.baseUnit).toBe("ml");
  });
});

describe("edible portion", () => {
  const bonein = (d: Awaited<ReturnType<typeof load>>) => ({ ...(d.foods.get("egg") as Food), id: "chk_bone", edibleFraction: 0.5, unitGrams: {} } as Food);
  it("buys more weight than you eat", async () => {
    const d = await load();
    const f = bonein(d);
    expect(purchaseGrams(f, 300)).toBe(600);
    const foods = new Map(d.foods).set(f.id, f);
    const prices = new Map([[f.id, price(f.id, 200, "kg")]]);
    const row = buildGroceryList([{ foodId: f.id, grams: 300 }], foods, prices, new Map())[0];
    expect(row.required).toBe(600);
    expect(row.edibleFraction).toBe(0.5);
    expect(row.estPrice).toBeCloseTo(120, 6);
    expect(foodCost(f, 300, foods, d.recipes, prices)).toBeCloseTo(120, 6);
  });
  it("leaves foods without an edible fraction unchanged", async () => {
    const d = await load();
    expect(purchaseGrams(d.foods.get("rice_raw") as Food, 100)).toBe(100);
  });
});

describe("cost metrics", () => {
  it("computes per kg, per 100 kcal and per 10 g protein from the price", async () => {
    const d = await load();
    const f = { ...(d.foods.get("almonds") as Food), per100: { kcal: 600, protein: 20, carbs: 5, fat: 50, fibre: 10 } } as Food;
    const e = foodEconomics(f, price(f.id, 800, "kg")) as NonNullable<ReturnType<typeof foodEconomics>>;
    expect(e.perKg).toBe(800);
    expect(e.per100kcal).toBeCloseTo((80 / 600) * 100, 6); // ₹80 per 100 g → ₹13.33 per 100 kcal
    expect(e.per10gProtein).toBeCloseTo((80 / 20) * 10, 6); // ₹40 per 10 g protein
  });
  it("counts the edible part only", async () => {
    const d = await load();
    const f = { ...(d.foods.get("egg") as Food), edibleFraction: 0.5, per100: { kcal: 100, protein: 10, carbs: 0, fat: 5, fibre: 0 } } as Food;
    const e = foodEconomics(f, price(f.id, 100, "kg")) as NonNullable<ReturnType<typeof foodEconomics>>;
    expect(e.perKgEdible).toBe(200);
    expect(e.per10gProtein).toBeCloseTo(20 / 10 * 10 / 10 * 10, 6);
  });
  it("returns null, not zero, without a price", async () => {
    const d = await load();
    expect(foodEconomics(d.foods.get("almonds") as Food, undefined)).toBeNull();
  });
  it("rolls a cost up to day, week and month", () => {
    const s = summariseCost(700, 7);
    expect(s.daily).toBe(100);
    expect(s.weekly).toBe(700);
    expect(s.monthly).toBeCloseTo(100 * (365 / 12), 6);
    expect(summariseCost(50, 0).daily).toBe(0);
  });
  it("adds rolled-up metrics to the weekly plan cost and never invents prices", async () => {
    const d = await load();
    const c = weeklyPlanCost(d.templates, d.foods, d.recipes, d.prices, d.inv);
    expect(c.eatPerDay).toBeCloseTo(c.eatCost / 7, 6);
    expect(c.eatPerMonth).toBeGreaterThan(c.eatCost * 4);
    expect(c.per100kcal).toBeGreaterThan(0);
    expect(c.per10gProtein).toBeGreaterThan(0);
    expect(c.priceCoverage).toBeGreaterThan(0);
    expect(c.priceCoverage).toBeLessThanOrEqual(1);
    const none = weeklyPlanCost(d.templates, d.foods, d.recipes, new Map());
    expect(none.per100kcal).toBeNull();
    expect(none.perMeal).toBeNull();
    expect(none.eatCost).toBe(0);
  });
  it("seeded new foods have no price until the user enters one", async () => {
    const d = await load();
    for (const id of ["almonds", "dates", "flax_seeds"]) expect(d.prices.has(id)).toBe(false);
    const row = buildGroceryList([{ foodId: "almonds", grams: 50 }], d.foods, d.prices, new Map())[0];
    expect(row.estPrice).toBeNull();
  });
});

describe("storage classes and perishable reminders", () => {
  it("classifies fish, meat, eggs, dals and nuts", async () => {
    const d = await load();
    const fish = first(d.foodsA, "fish");
    expect(storageFor(fish)).toMatchObject({ place: "fridge", perishable: true });
    expect(buyFreshAdvice(fish)).toBe(true);
    expect(storageFor(first(d.foodsA, "chicken")).days).toBeLessThanOrEqual(2);
    expect(storageFor(d.foods.get("egg") as Food).perishable).toBe(false);
    expect(storageFor(d.foods.get("almonds") as Food).place).toBe("pantry");
    expect(storageFor(d.foods.get("toor_dal") as Food).place).toBe("pantry");
    expect(storageFor(d.foods.get("almonds") as Food).perishable).toBe(false);
  });
  it("warns about stock that is old, using the stocking date when known", async () => {
    const d = await load();
    const fish = first(d.foodsA, "fish");
    const now = Date.UTC(2026, 11, 16);
    const inv = new Map<string, InventoryItem>([
      [fish.id, { foodId: fish.id, qty: 500, unit: "g", updatedAt: now }], // just edited, but stocked 3 days ago
      ["almonds", { foodId: "almonds", qty: 100, unit: "g", updatedAt: now - 200 * 86400000 }],
    ]);
    const alerts = perishableAlerts(d.foods.set(fish.id, fish), inv, { [fish.id]: now - 3 * 86400000 }, now);
    expect(alerts.map((a) => a.foodId)).toEqual([fish.id]);
    expect(alerts[0].level).toBe("past");
    // fish bought today keeps ~1 day: "use by tomorrow", never "past"
    expect(perishableAlerts(d.foods, inv, { [fish.id]: now }, now).map((a) => a.level)).toEqual(["use-soon"]);
    expect(perishableAlerts(d.foods, new Map([["almonds", inv.get("almonds") as InventoryItem]]), {}, now)).toHaveLength(0);
  });
  it("records when a purchase is ticked", async () => {
    const d = await load();
    const rows = buildGroceryList([{ foodId: "almonds", grams: 100 }], d.foods, new Map([["almonds", price("almonds", 900, "kg")]]), new Map());
    await togglePurchased(d.db, rows[0], "week:2026-12-16:almonds", "2026-12-16", null);
    const st = await loadStockedAt(d.db);
    expect(st.almonds).toBeGreaterThan(0);
    expect((await d.db.inventory.get("almonds"))?.qty).toBe(rows[0].toBuy);
  });
});

describe("nuts and seeds quantity controls", () => {
  it("offers g, tsp and tbsp, deriving the missing spoon (1 tbsp = 3 tsp)", async () => {
    const d = await load();
    const almonds = d.foods.get("almonds") as Food; // only piece and tbsp in the data
    expect(isTopping(almonds)).toBe(true);
    expect(toppingUnits(almonds)).toEqual(["g", "piece", "tsp", "tbsp"]);
    expect(gramsPerUnit(almonds, "tsp")).toBeCloseTo(3, 6);
    const flax = d.foods.get("flax_seeds") as Food;
    expect(toppingUnits(flax)).toEqual(["g", "tsp", "tbsp"]); // no piece weight is invented
    expect(gramsPerUnit(flax, "piece")).toBeNull();
  });
  it("calculates the real nutrition of the quantity chosen", async () => {
    const d = await load();
    const almonds = d.foods.get("almonds") as Food;
    const c = contribution(almonds, 10, "piece", d.foods, d.recipes, d.prices);
    expect(c.grams).toBeCloseTo(12, 6);
    expect(c.n.kcal).toBeCloseTo(609 * 0.12, 4);
    expect(c.n.protein).toBeCloseTo(18.4 * 0.12, 4);
    const tbsp = contribution(almonds, 1, "tbsp", d.foods, d.recipes, d.prices);
    expect(tbsp.n.kcal).toBeCloseTo(609 * 0.09, 4);
    expect(c.cost).toBeNull(); // no price entered
    const priced = contribution(almonds, 10, "piece", d.foods, d.recipes, new Map([["almonds", price("almonds", 1000, "kg")]]));
    expect(priced.cost).toBeCloseTo(12, 6);
  });
  it("shows omega-3 only when known", async () => {
    const d = await load();
    const flax = d.foods.get("flax_seeds") as Food;
    expect(contribution(flax, 10, "g", d.foods, d.recipes, d.prices).omega3).toBeCloseTo(1.2956, 4);
    const noMicro = { ...flax, micros: { ...flax.micros, omega3: undefined } } as Food;
    expect(contribution(noMicro, 10, "g", d.foods, d.recipes, d.prices).omega3).toBeNull();
  });
  it("adds a topping to a meal and the grocery list follows", async () => {
    const d = await load();
    const { addItemToMeal, getDayMeals, materializeDay } = await import("@/core/mealLog");
    const { loadGrocery } = await import("@/core/groceryActions");
    const today = "2026-12-16";
    await materializeDay(d.db, today);
    const meals = await getDayMeals(d.db, today);
    const almonds = d.foods.get("almonds") as Food;
    await addItemToMeal(d.db, meals[0].id, almonds, 2, "tbsp", false);
    const day = await getDayMeals(d.db, today);
    const item = day[0].items.find((i) => i.foodId === "almonds");
    expect(item?.status).toBe("planned");
    const g = await loadGrocery(d.db, "today", today, false);
    const row = g.rows.find((r) => r.foodId === "almonds");
    expect(row?.required).toBeGreaterThanOrEqual(18);
  });
});
