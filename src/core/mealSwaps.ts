import type { FitGainDB } from "./db";
import type { Food, MealLog, MealSlot, MealTemplate, Nutrients, PlanItem } from "./types";
import { nutrientsFor, sum } from "./nutrition";
import { deriveMealStatus, makeLogItem } from "./mealLog";
import { SLOT_EXTRAS, SLOT_INFO } from "./seed/mealPlan";

/** A whole-meal alternative for one meal time (breakfast, lunch, …). */
export interface MealOption {
  id: string;
  slot: MealSlot;
  title: string;
  items: PlanItem[];
  nutrients: Nutrients;
  /** "plan" = a meal from your weekly plan for this time; "extra" = a built-in alternative */
  source: "plan" | "extra";
  /** Weekdays where this exact meal is planned (plan options only) */
  weekdays: number[];
}

export const SWAP_SLOTS: MealSlot[] = ["morning", "breakfast", "midmorning", "lunch", "evening", "dinner", "bedtime"];

const sig = (items: PlanItem[]) => items.map((i) => `${i.foodId}:${i.qty}:${i.unit}`).sort().join("|");

function toOption(slot: MealSlot, items: PlanItem[], foods: Map<string, Food>, source: MealOption["source"]): MealOption | null {
  const ok = items.filter((i) => foods.has(i.foodId));
  if (!ok.length || ok.length !== items.length) return null;
  const nutrients = sum(ok.map((i) => nutrientsFor(foods.get(i.foodId)!, i.qty, i.unit)));
  const names: string[] = [];
  for (const i of ok) {
    const n = foods.get(i.foodId)!.name;
    if (!names.includes(n)) names.push(n);
  }
  return { id: `${slot}:${sig(ok)}`, slot, title: names.join(" + "), items: ok, nutrients, source, weekdays: [] };
}

/**
 * All meal options for ONE meal time: every distinct meal your weekly plan has
 * for that time, plus built-in alternatives for the same time. Options for
 * other meal times are never included.
 */
export function slotOptions(slot: MealSlot, templates: MealTemplate[], foods: Map<string, Food>, allow?: (food: Food, slot: MealSlot) => boolean): MealOption[] {
  const out = new Map<string, MealOption>();
  for (const t of templates.filter((x) => x.slot === slot).sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7))) {
    const o = toOption(slot, t.items, foods, "plan");
    if (!o) continue;
    const prev = out.get(o.id);
    if (prev) prev.weekdays.push(t.weekday);
    else out.set(o.id, { ...o, weekdays: [t.weekday] });
  }
  for (const items of SLOT_EXTRAS[slot] ?? []) {
    const o = toOption(slot, items.map(([foodId, qty, unit]) => ({ foodId, qty, unit })), foods, "extra");
    if (o && !out.has(o.id)) out.set(o.id, o);
  }
  const list = [...out.values()];
  // Diet preferences: drop any meal with a food that isn't allowed (allergies, diet type, exclusions).
  return allow ? list.filter((o) => o.items.every((i) => allow(foods.get(i.foodId)!, slot))) : list;
}

/** Options for a logged meal: same meal time only, minus the meal it already is. */
export function swapOptionsFor(meal: Pick<MealLog, "slot" | "items">, templates: MealTemplate[], foods: Map<string, Food>, allow?: (food: Food, slot: MealSlot) => boolean): MealOption[] {
  const current = sig(meal.items.filter((i) => i.plannedQty > 0).map((i) => ({ foodId: i.foodId, qty: i.plannedQty, unit: i.unit })));
  return slotOptions(meal.slot, templates, foods, allow).filter((o) => sig(o.items) !== current);
}

/** Foods that belong to a meal time (used to keep single-food swaps within that meal time). */
export function slotFoodIds(slot: MealSlot, templates: MealTemplate[], foods: Map<string, Food>): Set<string> {
  return new Set(slotOptions(slot, templates, foods).flatMap((o) => o.items.map((i) => i.foodId)));
}

export function slotTitle(slot: MealSlot) {
  return SLOT_INFO[slot]?.title ?? slot;
}

/**
 * Replace a whole meal with another meal for the same time. The new foods are
 * planned (not eaten); you still tick them off when you eat them.
 */
export async function swapMeal(db: FitGainDB, mealId: string, option: MealOption) {
  const foods = new Map((await Promise.all(option.items.map((i) => db.foods.get(i.foodId)))).filter((f): f is Food => !!f).map((f) => [f.id, f]));
  await db.transaction("rw", db.mealLogs, async () => {
    const m = await db.mealLogs.get(mealId);
    if (!m) throw new Error("Meal not found");
    if (m.slot !== option.slot) throw new Error(`This option is for ${slotTitle(option.slot)}, not ${slotTitle(m.slot)}`);
    const before = m.items.filter((i) => i.plannedQty > 0).map((i) => i.name).join(", ");
    const items = option.items.map((i) => {
      const f = foods.get(i.foodId);
      if (!f) throw new Error("A food in this meal no longer exists");
      return makeLogItem(f, i.qty, i.unit);
    });
    m.items = items;
    m.status = deriveMealStatus(items);
    m.notes = before ? `Swapped from: ${before}` : m.notes;
    m.updatedAt = Date.now();
    await db.mealLogs.put(m);
  });
}

