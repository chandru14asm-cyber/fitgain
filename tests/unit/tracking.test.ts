import { describe, expect, test } from "vitest";
import { freshDB } from "./helpers";
import {
  addExtraMeal, addItemToMeal, completeMeal, dayNutrients, getDayMeals, materializeDay, mealCompletion, nextMeal,
  replaceItem, resetMeal, setItemActual, skipMeal, deriveMealStatus, makeLogItem, previewDay,
} from "@/core/mealLog";
import { suggestReplacements, whatToEatNow } from "@/core/replacement";
import { buildGroceryList, expandToRaw, needsForMeals, recipeCostPerServing, foodCost } from "@/core/grocery";
import { addDays, dateKey, minutesNow, sleepMinutes, weekStart, weekday } from "@/core/time";

const MON = "2026-12-14"; // a Monday
const TUE = "2026-12-15";

describe("time zone handling (Asia/Kolkata)", () => {
  test("date key uses IST, not UTC", () => {
    // 2026-12-14 20:00 UTC = 2026-12-15 01:30 IST
    expect(dateKey(new Date("2026-12-14T20:00:00Z"))).toBe("2026-12-15");
    expect(dateKey(new Date("2026-12-14T18:29:00Z"))).toBe("2026-12-14");
    expect(minutesNow(new Date("2026-12-14T20:00:00Z"))).toBe(90);
  });
  test("weekday/week start/day arithmetic", () => {
    expect(weekday(MON)).toBe(1);
    expect(weekStart("2026-12-20")).toBe(MON); // Sunday belongs to the week starting Monday
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
  });
  test("sleep across midnight", () => {
    expect(sleepMinutes("23:00", "07:00")).toBe(480);
    expect(sleepMinutes("01:30", "08:00")).toBe(390);
  });
});

describe("meal tracking", () => {
  test("weekly plan repeats: same weekday → same meals", async () => {
    const db = await freshDB();
    const a = await previewDay(db, MON);
    const b = await previewDay(db, addDays(MON, 7));
    const c = await previewDay(db, addDays(MON, 28));
    expect(a.map((m) => m.items.map((i) => i.foodId).join())).toEqual(b.map((m) => m.items.map((i) => i.foodId).join()));
    expect(a.map((m) => m.title)).toEqual(c.map((m) => m.title));
    expect((await previewDay(db, TUE))[1].items[0].foodId).toBe("dosa");
  });

  test("planned meals are not counted until eaten", async () => {
    const db = await freshDB();
    await materializeDay(db, MON);
    const meals = await getDayMeals(db, MON);
    expect(meals.length).toBe(7);
    expect(dayNutrients(meals).kcal).toBe(0);
    expect(meals.every((m) => m.status === "upcoming")).toBe(true);
  });

  test("duplicate prevention: materialising twice (or concurrently) gives 7 meals", async () => {
    const db = await freshDB();
    await Promise.all([materializeDay(db, MON), materializeDay(db, MON), materializeDay(db, MON)]);
    await materializeDay(db, MON);
    expect((await getDayMeals(db, MON)).length).toBe(7);
    // unique index rejects a duplicate plan meal
    const m = (await getDayMeals(db, MON))[0];
    await expect(db.mealLogs.add({ ...m, id: "dup" })).rejects.toThrow();
  });

  test("complete → planned portions logged; partial; skip; replace; reset", async () => {
    const db = await freshDB();
    await materializeDay(db, MON);
    let meals = await getDayMeals(db, MON);
    const bf = meals.find((m) => m.slot === "breakfast")!;
    const planned = bf.items.reduce((s, i) => s + i.plannedQty * i.gramsPerUnit * i.per100.kcal / 100, 0);
    await completeMeal(db, bf.id);
    meals = await getDayMeals(db, MON);
    expect(meals.find((m) => m.id === bf.id)!.status).toBe("completed");
    expect(dayNutrients(meals).kcal).toBeCloseTo(planned, 5);

    // partial: ate 2 of 4 idlis
    const idli = bf.items.find((i) => i.foodId === "idli")!;
    await setItemActual(db, bf.id, idli.id, 2);
    meals = await getDayMeals(db, MON);
    const bf2 = meals.find((m) => m.id === bf.id)!;
    expect(bf2.status).toBe("partial");
    expect(dayNutrients(meals).kcal).toBeCloseTo(planned - 2 * 45 * idli.per100.kcal / 100, 5);

    // complete again keeps user-entered partial value
    await completeMeal(db, bf.id);
    expect((await db.mealLogs.get(bf.id))!.items.find((i) => i.id === idli.id)!.actualQty).toBe(2);

    // zero quantity = skipped item
    await setItemActual(db, bf.id, idli.id, 0);
    expect((await db.mealLogs.get(bf.id))!.items.find((i) => i.id === idli.id)!.status).toBe("skipped");
    await expect(setItemActual(db, bf.id, idli.id, -1)).rejects.toThrow();

    // skip whole meal
    const mid = meals.find((m) => m.slot === "midmorning")!;
    await skipMeal(db, mid.id);
    expect((await db.mealLogs.get(mid.id))!.status).toBe("skipped");

    // replace guava with orange after confirmation
    const guava = mid.items[0];
    const orange = (await db.foods.get("orange"))!;
    await resetMeal(db, mid.id);
    await replaceItem(db, mid.id, guava.id, orange, 1, "piece", "guava unavailable");
    const midAfter = (await db.mealLogs.get(mid.id))!;
    expect(midAfter.status).toBe("replaced");
    expect(midAfter.items[0]).toMatchObject({ foodId: "orange", replacedFrom: guava.name, status: "replaced" });
    expect(await db.substitutions.count()).toBe(1);
  });

  test("meal status derivation", () => {
    const f = { id: "x", name: "X", nameTa: "", per100: { kcal: 100, protein: 1, carbs: 1, fat: 1, fibre: 1 }, baseUnit: "g", unitGrams: {}, defaultUnit: "g", defaultQty: 1 } as never;
    const a = makeLogItem(f, 100, "g");
    expect(deriveMealStatus([])).toBe("upcoming");
    expect(deriveMealStatus([a])).toBe("upcoming");
    expect(deriveMealStatus([{ ...a, status: "eaten" }])).toBe("completed");
    expect(deriveMealStatus([{ ...a, status: "eaten" }, { ...a, status: "skipped" }])).toBe("partial");
    expect(deriveMealStatus([{ ...a, status: "skipped" }, { ...a, status: "skipped" }])).toBe("skipped");
    expect(deriveMealStatus([{ ...a, status: "eaten" }, { ...a, status: "replaced" }])).toBe("replaced");
  });

  test("history is preserved when the template or a food is edited", async () => {
    const db = await freshDB();
    await materializeDay(db, MON);
    const bf = (await getDayMeals(db, MON)).find((m) => m.slot === "breakfast")!;
    await completeMeal(db, bf.id);
    const before = dayNutrients(await getDayMeals(db, MON)).kcal;
    // edit template: Monday breakfast becomes 6 idlis; and change idli nutrition
    const t = (await db.mealTemplates.get("1-breakfast"))!;
    t.items[0].qty = 6;
    await db.mealTemplates.put(t);
    await db.foods.update("idli", { per100: { kcal: 999, protein: 1, carbs: 1, fat: 1, fibre: 1 } });
    expect(dayNutrients(await getDayMeals(db, MON)).kcal).toBeCloseTo(before, 6);
    // next Monday picks up the new template
    const next = addDays(MON, 7);
    await materializeDay(db, next);
    const nb = (await getDayMeals(db, next)).find((m) => m.slot === "breakfast")!;
    expect(nb.items[0].plannedQty).toBe(6);
  });

  test("extra meals, added items and next meal", async () => {
    const db = await freshDB();
    await materializeDay(db, MON);
    const banana = (await db.foods.get("banana"))!;
    await addExtraMeal(db, MON, "15:30", "Snack", [{ food: banana, qty: 2, unit: "piece" }]);
    let meals = await getDayMeals(db, MON);
    expect(meals.length).toBe(8);
    expect(dayNutrients(meals).kcal).toBeCloseTo(2 * 105.2, 0);
    expect(mealCompletion(meals).planned).toBe(7); // extras don't change plan completion
    const lunch = meals.find((m) => m.slot === "lunch")!;
    await addItemToMeal(db, lunch.id, (await db.foods.get("peanuts"))!, 30, "g");
    meals = await getDayMeals(db, MON);
    expect(meals.find((m) => m.id === lunch.id)!.status).toBe("partial"); // something eaten, rest still planned
    expect(nextMeal(meals, 13 * 60)?.slot).toBe("evening"); // lunch already started -> next upcoming
  });
});

describe("replacement engine", () => {
  test("suggests similar-calorie foods, never auto-applies, respects diet", async () => {
    const db = await freshDB();
    const foods = await db.foods.toArray();
    const guava = foods.find((f) => f.id === "guava")!;
    const s = suggestReplacements({ food: guava, qty: 1, unit: "piece" }, foods, { prices: new Map(), inventory: new Map(), allowEggs: false });
    expect(s.length).toBeGreaterThan(0);
    expect(s.every((x) => !x.food.containsEgg)).toBe(true);
    expect(Math.abs(s[0].diff.kcal)).toBeLessThan(guava.per100.kcal * 1.5 * 0.5 + 30);
  });
  test("what should I eat now: empty when targets met, prefers kitchen items", async () => {
    const db = await freshDB();
    const foods = await db.foods.toArray();
    expect(whatToEatNow({ kcal: 20, protein: 2, carbs: 0, fat: 0, fibre: 0 }, foods, { prices: new Map(), inventory: new Map(), allowEggs: true })).toEqual([]);
    const inv = new Map([["peanuts", { foodId: "peanuts", qty: 500, unit: "g" as const, updatedAt: 0 }]]);
    const opts = whatToEatNow({ kcal: 800, protein: 40, carbs: 100, fat: 20, fibre: 5 }, foods, { prices: new Map(), inventory: inv, allowEggs: true });
    expect(opts.length).toBeGreaterThan(2);
    expect(opts.some((o) => o.food.id === "peanuts" && o.inKitchen)).toBe(true);
    for (const o of opts) expect(o.nutrients.kcal).toBeLessThanOrEqual(600 * 1.25);
  });
});

describe("grocery", () => {
  test("dishes expand to raw ingredients via recipe yield", async () => {
    const db = await freshDB();
    const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
    const recipes = new Map((await db.recipes.toArray()).map((r) => [r.id, r]));
    const raw = expandToRaw("rice_cooked", 320, foods, recipes);
    expect(raw).toHaveLength(1);
    expect(raw[0].foodId).toBe("rice_raw");
    expect(raw[0].grams).toBeCloseTo(114.29, 1);
    // 1 serving soya curry -> 40 g dry soya
    const soya = expandToRaw("soya_curry", 260, foods, recipes).find((x) => x.foodId === "soya_chunks")!;
    expect(soya.grams).toBeCloseTo(40, 5);
  });
  test("weekly list, inventory subtraction, prices", async () => {
    const db = await freshDB();
    const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
    const recipes = new Map((await db.recipes.toArray()).map((r) => [r.id, r]));
    const prices = new Map((await db.prices.toArray()).map((p) => [p.foodId, p]));
    const meals = (await Promise.all([0, 1, 2, 3, 4, 5, 6].map((i) => previewDay(db, addDays(MON, i))))).flat();
    const needs = needsForMeals(meals, foods, recipes);
    const inv = new Map([["egg", { foodId: "egg", qty: 4, unit: "piece" as const, updatedAt: 0 }]]);
    const rows = buildGroceryList(needs, foods, prices, inv);
    const egg = rows.find((r) => r.foodId === "egg")!;
    // boiled eggs: Mon, Wed, Thu, Fri = 8 eggs (omelette/bhurji use raw eggs separately)
    expect(egg.required).toBe(8);
    expect(egg.available).toBe(4);
    expect(egg.toBuy).toBe(4);
    expect(egg.estPrice).toBe(28);
    const milk = rows.find((r) => r.foodId === "milk_toned")!;
    expect(milk.unit).toBe("ml");
    // 5 morning + 7 bedtime glasses (12 × 250 ml) + 2 milkshakes × 250 ml = 3500 ml
    expect(milk.required).toBe(3500);
    const cats = new Set(rows.map((r) => r.category));
    for (const c of ["Vegetables", "Fruits", "Eggs", "Dairy", "Pulses", "Rice and grains", "Cooking essentials"]) expect(cats.has(c as never), c).toBe(true);
  });
  test("skipped items are not bought; recipe cost per serving", async () => {
    const db = await freshDB();
    const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
    const recipes = new Map((await db.recipes.toArray()).map((r) => [r.id, r]));
    const prices = new Map((await db.prices.toArray()).map((p) => [p.foodId, p]));
    await materializeDay(db, MON);
    const meals = await getDayMeals(db, MON);
    await skipMeal(db, meals[0].id);
    const needs = needsForMeals(await getDayMeals(db, MON), foods, recipes);
    const bananas = needs.filter((n) => n.foodId === "banana").reduce((a, n) => a + n.grams, 0);
    expect(bananas).toBe(100); // only the evening banana
    const shake = recipes.get("r_banana_milkshake")!;
    expect(recipeCostPerServing(shake, foods, prices)).toBeCloseTo(7 + 0.25 * 56, 5);
    expect(foodCost(foods.get("rice_cooked")!, 320, foods, recipes, prices)).toBeCloseTo((114.2857 / 1000) * 60, 3);
  });
});
