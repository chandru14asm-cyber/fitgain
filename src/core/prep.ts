/**
 * Meal-prep calendar, derived from the weekly meal plan.
 *
 * For each upcoming day it works out what has to happen earlier (soaking,
 * batter, setting curd, boiling eggs, cooking pulses, chopping vegetables,
 * milk) and when. Tasks for the same thing on the same day are merged, and a
 * batter batch covers the next 3 days so it isn't made twice.
 */
import type { FitGainDB } from "./db";
import type { Food, MealTemplate, Recipe } from "./types";
import { expandToRaw } from "./grocery";
import type { PlannedNotif } from "./notifyPlan";
import { categoryActive, inQuietHours, type NotifSettings } from "./notifySettings";
import { gramsPerUnit } from "./nutrition";
import { addDays, formatDay, minutesToTime, timeToMinutes, weekday, WEEKDAYS } from "./time";

export type PrepRule = "soak" | "batter" | "curd" | "eggs" | "pulses" | "vegetables" | "milk";

export interface PrepIngredient { foodId: string; name: string; grams: number; pieces?: number }
export interface LinkedMeal { date: string; title: string; time: string }
export interface PrepTask {
  id: string;
  rule: PrepRule;
  title: string;
  /** the date and time to start */
  date: string;
  start: string;
  /** hands-on + waiting time, minutes */
  durationMin: number;
  /** when it's ready, for display */
  readyBy: string;
  ingredients: PrepIngredient[];
  steps: string[];
  meals: LinkedMeal[];
}

const SOAK = new Set(["rajma", "chickpea", "black_chana", "green_gram"]);
const PULSES = new Set(["toor_dal", "moong_dal", "chana_dal", "soya_chunks"]);
const MILK = new Set(["milk_toned", "milk_cow", "milk_buffalo"]);
const BATTER_DISHES = new Set(["idli", "dosa"]);
const EGG_IDS = new Set(["egg", "egg_raw"]);

const RULE_ORDER: PrepRule[] = ["soak", "batter", "curd", "milk", "eggs", "pulses", "vegetables"];

export const RULE_LABEL: Record<PrepRule, string> = {
  soak: "Soak legumes", batter: "Idli/dosa batter", curd: "Set curd", eggs: "Boil eggs", pulses: "Cook dal / pulses", vegetables: "Wash and chop vegetables", milk: "Boil milk",
};

interface DayNeed { date: string; raw: Map<string, number>; dishes: Map<string, number>; meals: Map<string, LinkedMeal[]> }

function needsForDay(date: string, templates: MealTemplate[], foods: Map<string, Food>, recipes: Map<string, Recipe>): DayNeed {
  const raw = new Map<string, number>(), dishes = new Map<string, number>(), meals = new Map<string, LinkedMeal[]>();
  const link = (id: string, m: LinkedMeal) => { const l = meals.get(id) ?? []; if (!l.some((x) => x.title === m.title && x.time === m.time)) l.push(m); meals.set(id, l); };
  for (const t of templates.filter((x) => x.weekday === weekday(date))) {
    const lm = { date, title: t.title, time: t.time };
    for (const it of t.items) {
      const f = foods.get(it.foodId);
      if (!f) continue;
      const g = it.qty * (gramsPerUnit(f, it.unit) ?? 0);
      if (g <= 0) continue;
      if (BATTER_DISHES.has(f.id)) { dishes.set(f.id, (dishes.get(f.id) ?? 0) + g); link(f.id, lm); }
      for (const n of expandToRaw(f.id, g, foods, recipes)) {
        raw.set(n.foodId, (raw.get(n.foodId) ?? 0) + n.grams);
        link(n.foodId, lm);
      }
    }
  }
  return { date, raw, dishes, meals };
}

const at = (date: string, hm: string) => `${date} ${hm}`;
const plus = (date: string, hm: string, min: number) => {
  const total = timeToMinutes(hm) + min;
  const d = addDays(date, Math.floor(total / 1440));
  return `${d} ${minutesToTime(((total % 1440) + 1440) % 1440)}`;
};

/** Prep tasks needed for meals from `from` for `days` days. Pure: same input, same tasks. */
export function buildPrepTasks(from: string, days: number, templates: MealTemplate[], foods: Map<string, Food>, recipes: Map<string, Recipe>): PrepTask[] {
  const needs = Array.from({ length: days }, (_, i) => needsForDay(addDays(from, i), templates, foods, recipes));
  const name = (id: string) => foods.get(id)?.name ?? id;
  const tasks: PrepTask[] = [];
  const firstMealTime = (n: DayNeed, ids: string[]) => ids.flatMap((id) => n.meals.get(id) ?? []).map((m) => m.time).sort()[0] ?? "08:00";
  const linked = (ns: DayNeed[], ids: string[]) => ns.flatMap((n) => ids.flatMap((id) => n.meals.get(id) ?? [])).filter((m, i, a) => a.findIndex((x) => x.date === m.date && x.title === m.title) === i);

  // Batter: one batch covers up to 3 consecutive days.
  let batchUntil = "";
  for (const n of needs) {
    if (!n.dishes.size || n.date <= batchUntil) continue;
    const cover = needs.filter((x) => x.date >= n.date && x.date <= addDays(n.date, 2) && x.dishes.size);
    batchUntil = cover[cover.length - 1].date;
    let rice = 0, urad = 0;
    for (const x of cover) for (const [dish, g] of x.dishes) {
      const r = recipes.get(foods.get(dish)?.recipeId ?? "");
      const ex = r ? expandToRaw(dish, g, foods, recipes) : [];
      rice += ex.filter((e) => e.foodId.startsWith("rice")).reduce((s, e) => s + e.grams, 0);
      urad += ex.filter((e) => e.foodId === "urad_dal").reduce((s, e) => s + e.grams, 0);
    }
    const day = addDays(n.date, -1);
    tasks.push({
      id: `batter:${n.date}`, rule: "batter", title: `Make idli/dosa batter (for ${cover.map((c) => WEEKDAYS[weekday(c.date)].slice(0, 3)).join(", ")})`,
      date: day, start: "13:00", durationMin: 5 * 60 + 30 + 10 * 60, readyBy: at(n.date, "07:00"),
      ingredients: [{ foodId: "rice_parboiled", name: name("rice_parboiled"), grams: Math.round(rice) }, { foodId: "urad_dal", name: name("urad_dal"), grams: Math.round(urad) }],
      steps: ["Rinse rice and urad dal separately", "Soak separately for 5 hours", "Grind into a smooth batter (about 7 PM)", "Mix in salt, cover and ferment overnight", "Refrigerate after fermenting; good for 3 days"],
      meals: linked(cover, [...BATTER_DISHES]),
    });
  }

  for (const n of needs) {
    const ids = (set: Set<string>) => [...n.raw.keys()].filter((id) => set.has(id));
    // Soak legumes the night before
    const soak = ids(SOAK);
    if (soak.length) tasks.push({
      id: `soak:${n.date}`, rule: "soak", title: `Soak ${soak.map(name).join(", ")}`, date: addDays(n.date, -1), start: "21:00", durationMin: 8 * 60, readyBy: at(n.date, "06:00"),
      ingredients: soak.map((id) => ({ foodId: id, name: name(id), grams: Math.round(n.raw.get(id)!) })),
      steps: ["Rinse well", "Cover with three times as much water", "Soak overnight (8 hours or more)", "Drain and rinse before cooking"], meals: linked([n], soak),
    });
    // Curd: set the night before
    const curd = n.raw.get("curd");
    if (curd) tasks.push({
      id: `curd:${n.date}`, rule: "curd", title: "Set curd", date: addDays(n.date, -1), start: "20:30", durationMin: 8 * 60, readyBy: at(n.date, "05:00"),
      ingredients: [{ foodId: "milk_toned", name: `${name("milk_toned")} (for curd)`, grams: Math.round(curd) }],
      steps: ["Boil the milk and let it cool until lukewarm", "Stir in 1 tsp curd as starter", "Cover and leave in a warm place overnight", "Refrigerate in the morning"], meals: linked([n], ["curd"]),
    });
    // Milk: boil in the morning
    const milk = ids(MILK);
    if (milk.length) tasks.push({
      id: `milk:${n.date}`, rule: "milk", title: "Boil milk for the day", date: n.date, start: minutesToTime(Math.max(0, timeToMinutes(firstMealTime(n, milk)) - 20)), durationMin: 15,
      readyBy: at(n.date, firstMealTime(n, milk)),
      ingredients: milk.map((id) => ({ foodId: id, name: name(id), grams: Math.round(n.raw.get(id)!) })), steps: ["Boil once, cool, keep covered in the fridge"], meals: linked([n], milk),
    });
    // Eggs: boil before the first egg meal
    const eggIds = ids(EGG_IDS);
    if (eggIds.length) {
      const pieces = Math.round(eggIds.reduce((s, id) => s + (n.raw.get(id)! / (foods.get(id)?.unitGrams.piece ?? 50)), 0));
      const first = firstMealTime(n, eggIds);
      tasks.push({
        id: `eggs:${n.date}`, rule: "eggs", title: `Boil or prep ${pieces} egg${pieces === 1 ? "" : "s"}`, date: n.date, start: minutesToTime(Math.max(0, timeToMinutes(first) - 30)), durationMin: 15,
        readyBy: at(n.date, first), ingredients: [{ foodId: "egg", name: "Eggs", grams: 0, pieces }],
        steps: ["Boiled eggs: simmer 10 minutes, cool in water", "Omelette or bhurji eggs: just keep them ready"], meals: linked([n], eggIds),
      });
    }
    // Pulses: pressure-cook in the morning (soaked legumes included)
    const pulses = [...ids(PULSES), ...soak];
    if (pulses.length) {
      const first = firstMealTime(n, pulses);
      tasks.push({
        id: `pulses:${n.date}`, rule: "pulses", title: `Cook ${pulses.map(name).join(", ")}`, date: n.date, start: minutesToTime(Math.max(0, timeToMinutes(first) - 60)), durationMin: 40,
        readyBy: at(n.date, first), ingredients: pulses.map((id) => ({ foodId: id, name: name(id), grams: Math.round(n.raw.get(id)!) })),
        steps: ["Rinse (drain soaked legumes)", "Pressure-cook: dal 3 whistles, soaked legumes 5–6 whistles", "Soya chunks: boil 5 minutes and squeeze out water", "Cool and keep portions for the day"], meals: linked([n], pulses),
      });
    }
    // Vegetables: wash and chop in the morning
    const veg = [...n.raw.keys()].filter((id) => foods.get(id)?.groceryCategory === "Vegetables");
    if (veg.length) {
      const first = firstMealTime(n, veg);
      tasks.push({
        id: `vegetables:${n.date}`, rule: "vegetables", title: `Wash and chop vegetables (${veg.length})`, date: n.date, start: minutesToTime(Math.max(0, timeToMinutes(first) - 75)), durationMin: 25,
        readyBy: at(n.date, first), ingredients: veg.map((id) => ({ foodId: id, name: name(id), grams: Math.round(n.raw.get(id)!) })),
        steps: ["Wash all vegetables", "Chop for each meal and keep separately", "Refrigerate what's for dinner"], meals: linked([n], veg),
      });
    }
  }
  return tasks.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule));
}

/* ---------------- Checklist state (meta prep:<taskId>) ---------------- */

export interface PrepState { checked: number[]; done: boolean }

export async function prepStates(db: FitGainDB, tasks: PrepTask[]): Promise<Map<string, PrepState>> {
  const out = new Map<string, PrepState>();
  for (const t of tasks) {
    const m = await db.meta.get(`prep:${t.id}`);
    if (m) out.set(t.id, m.value as PrepState);
  }
  return out;
}

export async function setPrepState(db: FitGainDB, taskId: string, state: PrepState) {
  if (!state.done && state.checked.length === 0) await db.meta.delete(`prep:${taskId}`);
  else await db.meta.put({ key: `prep:${taskId}`, value: state });
}

export async function loadPrep(db: FitGainDB, from: string, days: number) {
  const [templates, foods, recipes] = await Promise.all([db.mealTemplates.toArray(), db.foods.toArray(), db.recipes.toArray()]);
  const tasks = buildPrepTasks(from, days, templates, new Map(foods.map((f) => [f.id, f])), new Map(recipes.map((r) => [r.id, r])));
  return { tasks: tasks.filter((t) => t.date >= from), states: await prepStates(db, tasks) };
}

export const formatReady = (s: string) => { const [d, hm] = s.split(" "); return `${formatDay(d, { weekday: "short", day: "numeric", month: "short" })} ${hm}`; };
export { plus as prepEnd };

/* ---------------- Notifications for prep tasks ---------------- */

export const PREP_NOTIF_MAX = 6;

/** One reminder at each task's start time, for unfinished tasks in the next 2 days. */
export function prepNotifications(tasks: PrepTask[], states: Map<string, PrepState>, settings: NotifSettings, now: number, toEpoch: (d: string, hm: string) => number): PlannedNotif[] {
  if (!categoryActive(settings, "meal_prep")) return [];
  const out: PlannedNotif[] = [];
  for (const t of tasks) {
    if (states.get(t.id)?.done) continue;
    const at = toEpoch(t.date, t.start);
    if (at <= now || at > now + 2 * 86400000 || inQuietHours(settings, t.start)) continue;
    const what = t.ingredients.map((i) => (i.pieces ? `${i.pieces} ${i.name.toLowerCase()}` : `${i.name} ${i.grams} g`)).slice(0, 3).join(", ");
    out.push({
      id: `n:${t.date}:prep:${t.id}`, at, date: t.date, hm: t.start, category: "meal_prep",
      title: t.title, body: `${what}. For ${t.meals.map((m) => m.title).filter((x, i, a) => a.indexOf(x) === i).slice(0, 2).join(", ")}.`,
      url: "/meal-prep", actions: "generic",
    });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, PREP_NOTIF_MAX);
}
