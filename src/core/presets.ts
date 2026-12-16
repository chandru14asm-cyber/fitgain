import type { FitGainDB } from "./db";
import type { Food, MealLog, MealPreset, MealSlot, Nutrients, PlanItem, PriceEntry, Recipe } from "./types";
import { MealPreset as MealPresetSchema } from "./types";
import { deriveMealStatus, makeLogItem } from "./mealLog";
import { gramsPerUnit, nutrientsFor, sum, ZERO } from "./nutrition";
import { foodCost } from "./grocery";
import { addDays, hhmmNow, todayKey, uid } from "./time";
import { SLOT_INFO } from "./seed/mealPlan";

/* ---------------- Meal presets ---------------- */

export function presetNutrients(p: Pick<MealPreset, "items">, foods: Map<string, Food>): Nutrients {
  return sum(p.items.map((i) => {
    const f = foods.get(i.foodId);
    if (!f) return ZERO;
    try { return nutrientsFor(f, i.qty, i.unit); } catch { return ZERO; }
  }));
}

/** Approximate cost from stored prices; null when no item has a price (never guessed). */
export function presetCost(p: Pick<MealPreset, "items">, foods: Map<string, Food>, recipes: Map<string, Recipe>, prices: Map<string, PriceEntry>): number | null {
  let total = 0, any = false;
  for (const i of p.items) {
    const f = foods.get(i.foodId);
    if (!f) continue;
    const c = foodCost(f, i.qty * (gramsPerUnit(f, i.unit) ?? 0), foods, recipes, prices);
    if (c !== null) { total += c; any = true; }
  }
  return any ? total : null;
}

/** Items of a logged meal as they were actually eaten (skipped items left out). */
export function itemsFromMeal(m: MealLog): PlanItem[] {
  return m.items
    .filter((i) => i.status !== "skipped" && (i.status === "planned" ? i.plannedQty : i.actualQty) > 0)
    .map((i) => ({ foodId: i.foodId, qty: i.status === "planned" ? i.plannedQty : i.actualQty, unit: i.unit }));
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export async function savePreset(db: FitGainDB, input: { id?: string; name: string; slot: MealSlot; items: PlanItem[]; prepNotes?: string; favourite?: boolean }): Promise<MealPreset> {
  const name = input.name.trim();
  if (!name) throw new Error("Give the preset a name");
  if (!input.items.length) throw new Error("Add at least one food");
  for (const it of input.items) {
    const f = await db.foods.get(it.foodId);
    if (!f) throw new Error("A food in this preset no longer exists");
    if (!(it.qty > 0)) throw new Error(`Enter a quantity above zero for ${f.name}`);
    if (gramsPerUnit(f, it.unit) === null) throw new Error(`${f.name} cannot be measured in ${it.unit}`);
  }
  const all = await db.mealPresets.toArray();
  const clash = all.find((p) => !p.archived && p.id !== input.id && norm(p.name) === norm(name));
  if (clash) throw new Error(`You already have a preset called "${clash.name}"`);
  const now = Date.now();
  const prev = input.id ? all.find((p) => p.id === input.id) : undefined;
  const rec = MealPresetSchema.parse({
    ...(prev ?? { useCount: 0, lastUsedAt: null, archived: false, createdAt: now }),
    id: input.id ?? uid("mp"),
    name,
    slot: input.slot,
    items: input.items,
    prepNotes: input.prepNotes ?? prev?.prepNotes ?? "",
    favourite: input.favourite ?? prev?.favourite ?? false,
    updatedAt: now,
  });
  await db.mealPresets.put(rec);
  return rec;
}

export async function presetFromMeal(db: FitGainDB, mealId: string, name: string): Promise<MealPreset> {
  const m = await db.mealLogs.get(mealId);
  if (!m) throw new Error("Meal not found");
  const items = itemsFromMeal(m);
  if (!items.length) throw new Error("This meal has nothing eaten or planned to save");
  return savePreset(db, { name, slot: m.slot === "extra" ? "extra" : m.slot, items });
}

export async function duplicatePreset(db: FitGainDB, id: string): Promise<MealPreset> {
  const p = await db.mealPresets.get(id);
  if (!p) throw new Error("Preset not found");
  const names = new Set((await db.mealPresets.toArray()).map((x) => norm(x.name)));
  let n = 2, name = `${p.name} (copy)`;
  while (names.has(norm(name))) name = `${p.name} (copy ${n++})`;
  return savePreset(db, { name, slot: p.slot, items: p.items, prepNotes: p.prepNotes });
}

export async function setPresetFlags(db: FitGainDB, id: string, patch: Partial<Pick<MealPreset, "favourite" | "archived">>) {
  const p = await db.mealPresets.get(id);
  if (!p) throw new Error("Preset not found");
  await db.mealPresets.put({ ...p, ...patch, updatedAt: Date.now() });
}

export async function deletePreset(db: FitGainDB, id: string) {
  await db.mealPresets.delete(id);
}

async function presetLogItems(db: FitGainDB, p: MealPreset) {
  const items = [];
  for (const it of p.items) {
    const f = await db.foods.get(it.foodId);
    if (!f) throw new Error("A food in this preset no longer exists");
    items.push(makeLogItem(f, it.qty, it.unit, "eaten"));
  }
  return items;
}

const RECENT_MS = 60_000;

/**
 * One-tap logging: adds the preset as an eaten meal. The log keeps its own
 * copy of every food and quantity, so later preset edits never change history.
 * A second tap within a minute is refused (duplicate prevention).
 */
export async function logPreset(db: FitGainDB, presetId: string, date = todayKey(), time = hhmmNow()): Promise<MealLog> {
  return db.transaction(async () => {
    const p = await db.mealPresets.get(presetId);
    if (!p) throw new Error("Preset not found");
    if (p.archived) throw new Error("This preset is archived");
    const keyPrefix = `extra_preset_${p.id}_`;
    const sameDay = await db.mealLogs.where("date").equals(date).toArray();
    if (sameDay.some((m) => m.key.startsWith(keyPrefix) && Date.now() - m.updatedAt < RECENT_MS)) throw new Error(`${p.name} was logged a moment ago`);
    const items = await presetLogItems(db, p);
    const log: MealLog = {
      id: uid("meal"), date, key: `${keyPrefix}${uid()}`, slot: "extra", time,
      title: p.name, items, status: deriveMealStatus(items), notes: `From preset: ${p.name}`, source: "extra", updatedAt: Date.now(),
    };
    await db.mealLogs.add(log);
    await db.mealPresets.put({ ...p, useCount: p.useCount + 1, lastUsedAt: Date.now() });
    return log;
  });
}

/** Use a preset for a planned meal (e.g. today's breakfast): replaces its items and marks them eaten. */
export async function applyPresetToMeal(db: FitGainDB, presetId: string, mealId: string): Promise<void> {
  await db.transaction(async () => {
    const p = await db.mealPresets.get(presetId);
    const m = await db.mealLogs.get(mealId);
    if (!p || !m) throw new Error("Preset or meal not found");
    const items = await presetLogItems(db, p);
    const before = m.items.filter((i) => i.plannedQty > 0).map((i) => i.name).join(", ");
    await db.mealLogs.put({ ...m, items, status: deriveMealStatus(items), notes: `From preset: ${p.name}${before ? ` (planned: ${before})` : ""}`, updatedAt: Date.now() });
    await db.mealPresets.put({ ...p, useCount: p.useCount + 1, lastUsedAt: Date.now() });
  });
}

export function sortPresets(list: MealPreset[], by: "favourites" | "recent" | "frequent" | "name"): MealPreset[] {
  const a = list.filter((p) => !p.archived);
  if (by === "favourites") return a.filter((p) => p.favourite).sort((x, y) => x.name.localeCompare(y.name));
  if (by === "recent") return a.filter((p) => p.lastUsedAt).sort((x, y) => (y.lastUsedAt ?? 0) - (x.lastUsedAt ?? 0));
  if (by === "frequent") return a.filter((p) => p.useCount > 0).sort((x, y) => y.useCount - x.useCount || x.name.localeCompare(y.name));
  return a.sort((x, y) => x.name.localeCompare(y.name));
}

export const slotLabel = (s: MealSlot) => SLOT_INFO[s].title;

/* ---------------- Favourite / recent / frequent foods ---------------- */

const FAV_KEY = "favFoods";

export async function favouriteFoods(db: FitGainDB): Promise<string[]> {
  return ((await db.meta.get(FAV_KEY))?.value as string[] | undefined) ?? [];
}

export async function toggleFavouriteFood(db: FitGainDB, foodId: string): Promise<boolean> {
  const cur = await favouriteFoods(db);
  const on = !cur.includes(foodId);
  await db.meta.put({ key: FAV_KEY, value: on ? [...cur, foodId] : cur.filter((x) => x !== foodId) });
  return on;
}

/** Foods you actually ate in the last `days` days: most recent first, and by how often. */
export async function foodUsage(db: FitGainDB, days = 30, today = todayKey()) {
  const logs = await db.mealLogs.where("date").between(addDays(today, -days), today, true, true).toArray();
  const last = new Map<string, string>();
  const count = new Map<string, number>();
  for (const m of logs) for (const i of m.items) {
    if (i.status === "planned" || i.status === "skipped") continue;
    count.set(i.foodId, (count.get(i.foodId) ?? 0) + 1);
    const k = `${m.date} ${m.time}`;
    if ((last.get(i.foodId) ?? "") < k) last.set(i.foodId, k);
  }
  return {
    recent: [...last].sort((a, b) => b[1].localeCompare(a[1])).map(([id]) => id),
    frequent: [...count].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ foodId: id, count: n })),
  };
}
