import type { FitGainDB } from "./db";
import type { Food, LogItem, MealLog, MealStatus, MealTemplate, Nutrients, Unit } from "./types";
import { gramsPerUnit, logItemNutrients, logItemPlanned, sum, ZERO } from "./nutrition";
import { timeToMinutes, todayKey, uid, weekday } from "./time";
import { SLOT_INFO } from "./seed/mealPlan";

/** Snapshot of a food at the moment it is logged – later food edits never rewrite history. */
export function makeLogItem(food: Food, qty: number, unit: Unit, status: LogItem["status"] = "planned", actualQty?: number): LogItem {
  const gpu = gramsPerUnit(food, unit);
  if (gpu === null) throw new Error(`${food.name} cannot be measured in ${unit}`);
  if (!Number.isFinite(qty) || qty < 0) throw new Error("Quantity must be zero or more");
  return {
    id: uid("li"),
    foodId: food.id,
    name: food.name,
    nameTa: food.nameTa,
    unit,
    plannedQty: qty,
    actualQty: actualQty ?? qty,
    gramsPerUnit: gpu,
    per100: { ...food.per100 },
    status,
    note: "",
  };
}

const CONSUMED = new Set<LogItem["status"]>(["eaten", "partial", "replaced"]);

export function deriveMealStatus(items: LogItem[]): MealStatus {
  if (items.length === 0) return "upcoming";
  const consumed = items.filter((i) => CONSUMED.has(i.status));
  if (items.every((i) => i.status === "skipped")) return "skipped";
  if (consumed.length === 0) return "upcoming";
  const incomplete = items.some((i) => i.status === "planned" || i.status === "partial" || i.status === "skipped");
  if (incomplete) return "partial";
  if (items.some((i) => i.status === "replaced")) return "replaced";
  return "completed";
}

export function mealNutrients(meal: Pick<MealLog, "items">): Nutrients {
  return sum(meal.items.map(logItemNutrients));
}
export function mealPlannedNutrients(meal: Pick<MealLog, "items">): Nutrients {
  return sum(meal.items.map(logItemPlanned));
}

export function dayNutrients(meals: MealLog[]): Nutrients {
  return meals.reduce((acc, m) => {
    const n = mealNutrients(m);
    return { kcal: acc.kcal + n.kcal, protein: acc.protein + n.protein, carbs: acc.carbs + n.carbs, fat: acc.fat + n.fat, fibre: acc.fibre + n.fibre };
  }, { ...ZERO });
}

function templateToLog(t: MealTemplate, date: string, foods: Map<string, Food>): MealLog {
  const items: LogItem[] = [];
  for (const it of t.items) {
    const f = foods.get(it.foodId);
    if (!f) continue; // deleted food: skip rather than crash
    items.push(makeLogItem(f, it.qty, it.unit));
  }
  return {
    id: uid("meal"),
    date,
    key: t.id,
    slot: t.slot,
    time: t.time,
    title: t.title,
    items,
    status: "upcoming",
    notes: "",
    source: "plan",
    updatedAt: Date.now(),
  };
}

/** Plan preview for any date from the *current* template (not stored). */
export async function previewDay(db: FitGainDB, date: string): Promise<MealLog[]> {
  const templates = await db.mealTemplates.where("weekday").equals(weekday(date)).sortBy("order");
  const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
  return templates.map((t) => templateToLog(t, date, foods));
}

export async function isMaterialized(db: FitGainDB, date: string) {
  return !!(await db.meta.get(`day:${date}`));
}

/**
 * Copy the weekly template into a day's log (once). Uses a unique [date+key]
 * index so double taps or two tabs can never create duplicate meals.
 */
export async function materializeDay(db: FitGainDB, date: string): Promise<void> {
  if (await isMaterialized(db, date)) return;
  const templates = await db.mealTemplates.where("weekday").equals(weekday(date)).sortBy("order");
  const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
  await db.transaction("rw", db.mealLogs, db.meta, async () => {
    if (await db.meta.get(`day:${date}`)) return;
    const existing = new Set((await db.mealLogs.where("date").equals(date).toArray()).map((m) => m.key));
    const logs = templates.filter((t) => !existing.has(t.id)).map((t) => templateToLog(t, date, foods));
    if (logs.length) await db.mealLogs.bulkAdd(logs);
    await db.meta.put({ key: `day:${date}`, value: Date.now() });
  });
}

/** Auto-materialise today only. Past days are back-filled on request; future days are previews. */
export async function ensureToday(db: FitGainDB) {
  await materializeDay(db, todayKey());
}

export async function getDayMeals(db: FitGainDB, date: string): Promise<MealLog[]> {
  const meals = await db.mealLogs.where("date").equals(date).toArray();
  return meals.sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
}

async function updateMeal(db: FitGainDB, mealId: string, fn: (m: MealLog) => MealLog | void) {
  await db.transaction("rw", db.mealLogs, async () => {
    const m = await db.mealLogs.get(mealId);
    if (!m) throw new Error("Meal not found");
    const next = fn(m) ?? m;
    next.status = deriveMealStatus(next.items);
    next.updatedAt = Date.now();
    await db.mealLogs.put(next);
  });
}

/** Mark the meal eaten as planned. Items you already edited (partial / replaced / skipped) keep your values. */
export async function completeMeal(db: FitGainDB, mealId: string) {
  await updateMeal(db, mealId, (m) => {
    for (const i of m.items) {
      if (i.status === "planned") {
        i.status = "eaten";
        i.actualQty = i.plannedQty;
      }
    }
  });
}

export async function skipMeal(db: FitGainDB, mealId: string) {
  await updateMeal(db, mealId, (m) => {
    for (const i of m.items) {
      i.status = "skipped";
      i.actualQty = 0;
    }
  });
}

export async function resetMeal(db: FitGainDB, mealId: string) {
  await updateMeal(db, mealId, (m) => {
    m.items = m.items.filter((i) => i.plannedQty > 0 || i.status === "planned");
    for (const i of m.items) {
      i.status = "planned";
      i.actualQty = i.plannedQty;
    }
  });
}

/** Partial consumption: record the amount actually eaten. 0 = skipped. */
export async function setItemActual(db: FitGainDB, mealId: string, itemId: string, qty: number) {
  if (!Number.isFinite(qty) || qty < 0) throw new Error("Enter a quantity of zero or more");
  await updateMeal(db, mealId, (m) => {
    const i = m.items.find((x) => x.id === itemId);
    if (!i) throw new Error("Item not found");
    i.actualQty = qty;
    if (i.status === "replaced") return;
    if (qty === 0) i.status = "skipped";
    else if (i.plannedQty === 0 || qty >= i.plannedQty) i.status = "eaten";
    else i.status = "partial";
  });
}

export async function setItemStatus(db: FitGainDB, mealId: string, itemId: string, status: "eaten" | "skipped" | "planned") {
  await updateMeal(db, mealId, (m) => {
    const i = m.items.find((x) => x.id === itemId);
    if (!i) throw new Error("Item not found");
    i.status = status;
    i.actualQty = status === "skipped" ? 0 : i.plannedQty || i.actualQty;
  });
}

export async function setItemNote(db: FitGainDB, mealId: string, itemId: string, note: string) {
  await updateMeal(db, mealId, (m) => {
    const i = m.items.find((x) => x.id === itemId);
    if (i) i.note = note;
  });
}

/** Replace one item with another food, after the user confirmed it. Records the substitution. */
export async function replaceItem(db: FitGainDB, mealId: string, itemId: string, food: Food, qty: number, unit: Unit, reason = "") {
  await db.transaction("rw", db.mealLogs, db.substitutions, async () => {
    const m = await db.mealLogs.get(mealId);
    if (!m) throw new Error("Meal not found");
    const idx = m.items.findIndex((x) => x.id === itemId);
    if (idx < 0) throw new Error("Item not found");
    const old = m.items[idx];
    const next = makeLogItem(food, qty, unit, "replaced", qty);
    next.replacedFrom = old.name;
    next.plannedQty = qty;
    m.items[idx] = next;
    m.status = deriveMealStatus(m.items);
    m.updatedAt = Date.now();
    await db.mealLogs.put(m);
    await db.substitutions.add({
      id: uid("sub"), date: m.date, mealLogId: m.id, fromFoodId: old.foodId, toFoodId: food.id,
      fromQty: old.plannedQty, toQty: qty, unit, reason, createdAt: Date.now(),
    });
  });
}

export async function addItemToMeal(db: FitGainDB, mealId: string, food: Food, qty: number, unit: Unit, eaten = true) {
  await updateMeal(db, mealId, (m) => {
    const item = makeLogItem(food, qty, unit, eaten ? "eaten" : "planned");
    if (eaten) item.plannedQty = 0; // not part of the plan
    m.items.push(item);
  });
}

export async function removeItem(db: FitGainDB, mealId: string, itemId: string) {
  await updateMeal(db, mealId, (m) => {
    m.items = m.items.filter((i) => i.id !== itemId);
  });
}

export async function updateMealMeta(db: FitGainDB, mealId: string, patch: Partial<Pick<MealLog, "time" | "title" | "notes">>) {
  await updateMeal(db, mealId, (m) => {
    Object.assign(m, patch);
  });
}

export async function addExtraMeal(db: FitGainDB, date: string, time: string, title: string, items: { food: Food; qty: number; unit: Unit }[]) {
  const log: MealLog = {
    id: uid("meal"),
    date,
    key: `extra_${uid()}`,
    slot: "extra",
    time,
    title: title || SLOT_INFO.extra.title,
    items: items.map(({ food, qty, unit }) => {
      const it = makeLogItem(food, qty, unit, "eaten");
      return it;
    }),
    status: "upcoming",
    notes: "",
    source: "extra",
    updatedAt: Date.now(),
  };
  log.status = deriveMealStatus(log.items);
  await db.mealLogs.add(log);
  return log;
}

export async function deleteMeal(db: FitGainDB, mealId: string) {
  await db.mealLogs.delete(mealId);
}

/** First meal later today that is still upcoming. */
export function nextMeal(meals: MealLog[], nowMinutes: number): MealLog | null {
  const upcoming = meals
    .filter((m) => m.status === "upcoming")
    .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
  return upcoming.find((m) => timeToMinutes(m.time) >= nowMinutes - 30) ?? null;
}

export function mealCompletion(meals: MealLog[]) {
  const planned = meals.filter((m) => m.source === "plan");
  const done = planned.filter((m) => m.status === "completed" || m.status === "replaced").length;
  const partial = planned.filter((m) => m.status === "partial").length;
  return { planned: planned.length, done, partial, fraction: planned.length ? (done + partial * 0.5) / planned.length : 0 };
}

/* ---------------- Template editing (never touches logs) ---------------- */
export async function saveTemplate(db: FitGainDB, t: MealTemplate) {
  await db.mealTemplates.put(t);
}
export async function deleteTemplate(db: FitGainDB, id: string) {
  await db.mealTemplates.delete(id);
}

/** Undo support: put a meal back exactly as it was before an action. */
export async function restoreMeal(db: FitGainDB, snapshot: MealLog) {
  await db.mealLogs.put({ ...snapshot, updatedAt: Date.now() });
}
