import type { FitGainDB } from "../db";
import type { Food, MealSlot, PlanItem } from "../types";
import { addDays, formatDay, todayKey, weekday, WEEKDAYS } from "../time";
import { gramsFor, nutrientsFor } from "../nutrition";
import { deriveMealStatus, getDayMeals, makeLogItem, materializeDay } from "../mealLog";
import { SLOT_INFO } from "../seed/mealPlan";
import { CATEGORIES, categoryDef, categoryOf } from "./categories";
import { allowedAt, judge, loadDietContext, PRESET_INFO, type DietContext } from "./engine";
import { generate, loadGenInputs, pickMeals, type GenDraft } from "./generator";
import { applyDraftToDates } from "./applyDraft";
import type { Allergen, DietClass, FoodRule } from "./types";

/**
 * Ask FitGain commands about food choices. Every answer respects the person's
 * food settings (diet type, exclusions, allergies, restrictions); a request can
 * narrow those settings for one answer ("without dairy", "vegetarian") but can
 * never widen them. Changes are proposals that need confirmation and can be undone.
 */

export type FoodIntent = "food_suggest" | "food_compare" | "food_budget" | "food_add" | "food_replace" | "food_plan";
export interface FoodParsed { intent: FoodIntent; args: Record<string, unknown> }
export interface FoodReply { answer: string; reasoning: string[]; proposal: { summary: string; action: string; args: Record<string, unknown> } | null }

export const FOOD_EXAMPLES = [
  "Suggest a chicken-based dinner", "Create a vegetarian meal for tomorrow", "Which fish are within my budget?",
  "Add almonds and flax seeds to my breakfast", "Replace today's chicken meal with an egg-based meal",
  "Prepare a weekly plan with fish twice a week", "High-protein lunch without dairy", "Compare chicken, eggs and soya chunks",
];

/** words → category ids */
const CAT_WORDS: [RegExp, string[]][] = [
  [/\bchicken|kozhi\b/, ["chicken"]], [/\bmutton|goat|aattu/, ["goat"]], [/\blamb|sheep\b/, ["lamb"]], [/\bbeef\b/, ["beef"]],
  [/\bbuffalo\b/, ["buffalo"]], [/\bpork\b/, ["pork"]], [/\bturkey\b/, ["turkey"]], [/\bduck\b(?! egg)/, ["duck"]],
  [/\bfish|meen\b/, ["fish"]], [/\bprawns?|shrimps?|eral\b/, ["prawns"]], [/\bcrabs?|nandu\b/, ["crab"]], [/\bsquid|kanava/, ["squid"]],
  [/\bseafood\b/, ["prawns", "crab", "squid", "shellfish"]], [/\begg|muttai/, ["eggs"]], [/\bpaneer\b/, ["paneer_cheese"]],
  [/\bsoya|tofu\b/, ["soya"]], [/\bnuts?\b/, ["nuts"]], [/\bseeds?\b/, ["seeds"]], [/\bmillets?\b/, ["millets"]],
];
const CLASS_WORDS: [RegExp, DietClass[]][] = [
  [/\bvegan\b/, ["plant"]], [/\bvegetarian\b|\bveg\b(?!etable)|\bsaivam/, ["plant", "dairy"]],
  [/\beggetarian\b/, ["plant", "dairy", "egg"]], [/\bpescatarian\b/, ["plant", "dairy", "egg", "fish", "seafood"]],
];
const WITHOUT: [RegExp, Allergen[]][] = [
  [/without (any )?(dairy|milk)|dairy[- ]free|no dairy|no milk/, ["milk"]], [/without eggs?|egg[- ]free|no eggs?/, ["egg"]],
  [/without nuts|nut[- ]free|no nuts/, ["peanut", "tree_nut"]], [/without (wheat|gluten)|gluten[- ]free/, ["wheat"]],
];
const SLOTS: [RegExp, MealSlot][] = [[/breakfast|tiffin/, "breakfast"], [/lunch/, "lunch"], [/dinner|supper/, "dinner"], [/snack|evening/, "evening"]];
const TIMES: [RegExp, number][] = [[/once a week|one time a week|1 time a week|1x/, 1], [/twice a week|two times a week|2 times a week|2x/, 2], [/three times a week|thrice|3 times a week|3x/, 3], [/four times a week|4 times a week|4x/, 4]];

function catsIn(t: string) { return [...new Set(CAT_WORDS.flatMap(([re, c]) => (re.test(t) ? c : [])))]; }
function slotIn(t: string): MealSlot | null { for (const [re, s] of SLOTS) if (re.test(t)) return s; return null; }

export function parseFoodCommand(t: string, today: string, date: string | null): FoodParsed | null {
  const has = (re: RegExp) => re.test(t);
  if (has(/\bcompare\b/) && (has(/,| and | vs | versus /))) {
    const terms = t.replace(/.*compare( the)?( nutrition(al)?( values?)? of)?/, "").split(/,| and | vs | versus /).map((x) => x.replace(/[?.!]/g, "").trim()).filter(Boolean);
    if (terms.length >= 2) return { intent: "food_compare", args: { terms } };
  }
  if (has(/(week|weekly|7[- ]day) (meal )?plan|plan (for )?(the |next )?week/) && TIMES.some(([re]) => re.test(t)) && catsIn(t).length) {
    const times = TIMES.find(([re]) => re.test(t))![1];
    return { intent: "food_plan", args: { cats: catsIn(t), times, start: date ?? addDays(today, 1) } };
  }
  if (has(/\b(which|what)\b/) && has(/budget|cheap|afford|cost|price/) && catsIn(t).length) return { intent: "food_budget", args: { cats: catsIn(t) } };
  if (has(/\breplace\b|\bswap\b/) && has(/meal|lunch|dinner|breakfast/) && has(/ with /)) {
    const [from, to] = t.split(/ with /);
    const fromCats = catsIn(from), toCats = catsIn(to);
    if (toCats.length) return { intent: "food_replace", args: { fromCats, toCats, slot: slotIn(from), date: date ?? today } };
  }
  if (has(/^ ?add\b|\badd\b.* to (my )?(breakfast|lunch|dinner|snack|evening|curd|porridge|smoothie)/) && slotIn(t)) {
    const what = t.replace(/^ ?add /, "").split(/ to (my )?/)[0];
    const terms = what.split(/,| and /).map((x) => x.replace(/^(some|a|an|the)\s+/, "").trim()).filter(Boolean);
    if (terms.length) return { intent: "food_add", args: { terms, slot: slotIn(t), date: date ?? today } };
  }
  if (has(/\b(suggest|create|make|give|generate|plan|recommend|need|want)\b/) && has(/\bmeal|breakfast|lunch|dinner|snack|food|dish\b/) && !has(/what should i eat|eat now|next meal/)) {
    const onlyClasses = CLASS_WORDS.find(([re]) => re.test(t))?.[1];
    const without = [...new Set(WITHOUT.flatMap(([re, a]) => (re.test(t) ? a : [])))];
    return { intent: "food_suggest", args: { cats: catsIn(t), slot: slotIn(t) ?? "lunch", date: date ?? today, onlyClasses: onlyClasses ?? null, without, highProtein: has(/high[- ]protein|more protein|protein[- ]rich/), budget: has(/affordable|cheap|budget/) } };
  }
  return null;
}

/** Find foods matching free text (name, Tamil name, aliases). */
/** The usual food meant by a general word. */
const TYPICAL: Record<string, string> = {
  chicken: "chicken_breast", egg: "egg", mutton: "goat_shoulder", goat: "goat_shoulder", lamb: "lamb_shoulder", beef: "beef_round", pork: "pork_shoulder",
  fish: "seer_fish", prawn: "prawns", shrimp: "shrimp_small", crab: "crab", squid: "squid", soya: "soya_chunks", "soya chunk": "soya_chunks",
  paneer: "paneer", milk: "milk_toned", curd: "curd", peanut: "peanuts", almond: "almonds", rice: "rice_raw", oat: "oats", dal: "toor_dal",
};
export function matchFoods(term: string, ctx: DietContext): Food[] {
  const t = term.toLowerCase().trim();
  const q = t.replace(/es$|s$/, "");
  const foods = [...ctx.foods.values()];
  const typical = TYPICAL[q] ?? TYPICAL[t];
  if (typical && ctx.foods.has(typical)) return [ctx.foods.get(typical)!];
  const exact = foods.filter((f) => f.name.toLowerCase() === t || f.aliases.some((a) => a.toLowerCase() === t));
  if (exact.length) return exact;
  const words = q.split(/\s+/);
  const byName = foods.filter((f) => f.kind === "ingredient" && (words.every((w) => f.name.toLowerCase().includes(w)) || f.aliases.some((a) => a.toLowerCase().includes(q)) || (f.nameTa && f.nameTa.includes(term))));
  if (byName.length) return byName.sort((a, b) => Number(b.name.toLowerCase().startsWith(words[0])) - Number(a.name.toLowerCase().startsWith(words[0])) || a.name.length - b.name.length);
  // a bare category word ("nuts", "seeds") means any food in that category
  const cats = catsIn(` ${t} `);
  if (cats.length && words.length === 1) return foods.filter((f) => f.kind === "ingredient" && cats.includes(categoryOf(f)));
  return [];
}

const catName = (c: string, ctx: DietContext) => categoryDef(c, ctx.custom)?.name ?? c;

/** Why a whole category is unavailable, if it is. */
function blockedCats(cats: string[], ctx: DietContext): string[] {
  const out: string[] = [];
  for (const c of cats) {
    const foods = [...ctx.foods.values()].filter((f) => f.kind === "ingredient" && categoryOf(f) === c);
    if (!foods.length) continue;
    const verdicts = foods.map((f) => judge(f, ctx));
    if (verdicts.every((v) => v.state === "excluded")) out.push(`${catName(c, ctx)}: ${verdicts[0].why}`);
  }
  return out;
}

export async function respondFood(db: FitGainDB, p: FoodParsed, today = todayKey()): Promise<FoodReply> {
  const inp = await loadGenInputs(db);
  const ctx = inp.ctx;
  const a = p.args;
  const out = (answer: string, reasoning: string[] = [], proposal: FoodReply["proposal"] = null): FoodReply => ({ answer, reasoning, proposal });
  const presetLine = `Your diet setting: ${PRESET_INFO[ctx.settings.preset].name}${ctx.settings.allergies.length ? `; allergies: ${ctx.settings.allergies.join(", ")}` : ""}.`;

  switch (p.intent) {
    case "food_suggest": {
      const cats = (a.cats as string[]) ?? [];
      const blocked = blockedCats(cats, ctx);
      if (blocked.length) return out(`I can't suggest that: ${blocked.join("; ")}. You can change this in Food preferences.`, [presetLine]);
      const slot = a.slot as MealSlot;
      const meals = pickMeals({ slot, mustCats: cats, onlyClasses: (a.onlyClasses as DietClass[] | null) ?? undefined, withoutAllergens: a.without as Allergen[], highProtein: !!a.highProtein }, inp, 3);
      if (!meals.length) return out(`I couldn't find a ${SLOT_INFO[slot].title.toLowerCase()} that fits${cats.length ? ` with ${cats.map((c) => catName(c, ctx)).join("/")}` : ""} and your food settings. Try allowing more foods, or add a recipe.`, [presetLine]);
      if (a.budget) meals.sort((x, y) => (x.cost ?? 9999) - (y.cost ?? 9999));
      const best = meals[0];
      const date = a.date as string;
      const lines = meals.map((m, i) => `${i + 1}. ${m.title}: ${Math.round(m.nutrients.kcal)} kcal, ${m.nutrients.protein.toFixed(0)} g protein${m.cost !== null ? `, ≈ ₹${m.cost}` : ""}`);
      const draft: GenDraft = { request: { start: date, days: 1, slots: [slot] }, days: [{ date, weekday: weekday(date), meals: [{ slot, time: SLOT_INFO[slot].time, title: best.title, items: best.items, nutrients: best.nutrients, cost: best.cost, why: [], categories: best.categories }], totals: best.nutrients, cost: best.cost }], warnings: [], target: inp.targets, excludedCount: 0 };
      const canApply = date >= today;
      return out(`Here are ${meals.length} ${SLOT_INFO[slot].title.toLowerCase()} option${meals.length === 1 ? "" : "s"}:\n${lines.join("\n")}`,
        [presetLine, "Only foods your settings allow are used.", "Dish nutrition is estimated from recipes.", ...(a.without && (a.without as string[]).length ? [`Left out for this answer: ${(a.without as string[]).join(", ")}.`] : [])],
        canApply ? { summary: `Put option 1 (${best.title}) on ${date === today ? "today's" : `${WEEKDAYS[weekday(date)]}'s`} ${SLOT_INFO[slot].title.toLowerCase()}`, action: "food_apply_draft", args: { draft } } : null);
    }

    case "food_compare": {
      const terms = a.terms as string[];
      const rows: string[] = [];
      const missing: string[] = [];
      for (const term of terms.slice(0, 5)) {
        const f = matchFoods(term, ctx).find((x) => x.kind === "ingredient") ?? matchFoods(term, ctx)[0];
        if (!f) { missing.push(term); continue; }
        const per = f.per100;
        const m = f.micros ?? {};
        const v = judge(f, ctx);
        const fmt = (x: number | undefined, u: string) => (x === undefined ? "not known" : `${x.toFixed(1)} ${u}`);
        rows.push(`${f.name} (per 100 g ${f.state}): ${per.kcal} kcal, ${per.protein} g protein, ${per.fat} g fat, iron ${fmt(m.iron, "mg")}, calcium ${fmt(m.calcium, "mg")}, B12 ${fmt(m.vitB12, "µg")}${v.state === "excluded" ? ` [not in your diet: ${v.why}]` : ""}`);
      }
      if (!rows.length) return out(`I couldn't find ${missing.join(", ")} in the food database.`);
      return out(rows.join("\n"), ["Values from the food database (mostly ICMR-NIN IFCT 2017). \"Not known\" means the source has no value; it is not zero.", ...(missing.length ? [`Not found: ${missing.join(", ")}`] : [])]);
    }

    case "food_budget": {
      const cats = a.cats as string[];
      const foods = [...ctx.foods.values()].filter((f) => f.kind === "ingredient" && cats.includes(categoryOf(f)) && judge(f, ctx).state !== "excluded");
      if (!foods.length) return out(`None of these are switched on in your food settings: ${cats.map((c) => catName(c, ctx)).join(", ")}.`, [presetLine]);
      const priced = foods.map((f) => ({ f, p: inp.prices.get(f.id) })).filter((x) => x.p);
      const unpriced = foods.filter((f) => !inp.prices.has(f.id));
      if (!priced.length) return out(`You allow ${foods.length} of these (${foods.slice(0, 8).map((f) => f.name.split(" (")[0]).join(", ")}${foods.length > 8 ? "…" : ""}), but none has a price yet, so I can't compare cost. Add the prices you pay in Grocery → Prices.`, ["Prices are never guessed."]);
      const per10 = priced.map(({ f, p }) => {
        const perKg = p!.per === "kg" ? p!.price : f.unitGrams.piece ? (p!.price / f.unitGrams.piece) * 1000 : null;
        return { f, perKg, per10g: perKg !== null && f.per100.protein > 0 ? (perKg / 1000) * (1000 / f.per100.protein) : null };
      }).sort((x, y) => (x.per10g ?? 1e9) - (y.per10g ?? 1e9));
      const budget = ctx.settings.weeklyBudget;
      const lines = per10.map((x) => `${x.f.name}: ${x.perKg !== null ? `₹${Math.round(x.perKg)}/kg` : "price per piece"}${x.per10g !== null ? `, ₹${x.per10g.toFixed(1)} per 10 g protein` : ""}`);
      return out(`Cheapest protein first:\n${lines.join("\n")}`, [budget ? `Your weekly food budget is ₹${budget}.` : "No weekly budget is set.", ...(unpriced.length ? [`No price yet: ${unpriced.map((f) => f.name.split(" (")[0]).join(", ")}`] : []), "Uses only prices you entered."]);
    }

    case "food_add": {
      const terms = a.terms as string[];
      const slot = a.slot as MealSlot;
      const date = a.date as string;
      const picks: PlanItem[] = [];
      const notes: string[] = [];
      for (const term of terms) {
        const f = matchFoods(term, ctx)[0];
        if (!f) { notes.push(`"${term}" isn't in the food database (you can add it as a custom food)`); continue; }
        const v = judge(f, ctx);
        if (!allowedAt(v, slot)) { notes.push(`${f.name} is not allowed: ${v.why}`); continue; }
        const unit = f.unitGrams.tbsp && ["seeds"].includes(categoryOf(f)) ? "tbsp" : f.defaultUnit;
        const qty = unit === "tbsp" ? 1 : f.defaultQty;
        picks.push({ foodId: f.id, qty, unit });
      }
      if (!picks.length) return out(notes.join(". ") + ".");
      const desc = picks.map((i) => { const f = ctx.foods.get(i.foodId)!; return `${i.qty} ${i.unit} ${f.name} (${Math.round(nutrientsFor(f, i.qty, i.unit).kcal)} kcal, ${nutrientsFor(f, i.qty, i.unit).protein.toFixed(1)} g protein)`; });
      if (date < today) return out(`That day has passed; I only add to today or later. ${notes.join(". ")}`);
      return out(`I can add ${desc.join(" and ")} to ${date === today ? "today's" : `${formatDay(date)}'s`} ${SLOT_INFO[slot].title.toLowerCase()} as planned (not eaten yet).`, notes, { summary: `Add ${picks.length} item${picks.length === 1 ? "" : "s"} to ${SLOT_INFO[slot].title.toLowerCase()}`, action: "food_add_items", args: { date, slot, items: picks } });
    }

    case "food_replace": {
      const date = a.date as string;
      const toCats = a.toCats as string[];
      const blocked = blockedCats(toCats, ctx);
      if (blocked.length) return out(`I can't: ${blocked.join("; ")}.`, [presetLine]);
      await materializeDay(db, date);
      const meals = await getDayMeals(db, date);
      const fromCats = (a.fromCats as string[]) ?? [];
      const target = meals.find((m) => (a.slot ? m.slot === a.slot : true) && (fromCats.length ? m.items.some((i) => { const f = ctx.foods.get(i.foodId); return f && fromCats.some((c) => [categoryOf(f), ...(f.recipeId ? ctx.recipes.get(f.recipeId)?.ingredients.map((x) => categoryOf(ctx.foods.get(x.foodId) ?? f)) ?? [] : [])].includes(c)); }) : true));
      if (!target) return out(`I couldn't find a ${fromCats.map((c) => catName(c, ctx)).join("/")} meal on ${date === today ? "today" : formatDay(date)}'s plan.`);
      if (target.items.some((i) => i.status !== "planned")) return out(`${target.title} already has food logged, so I won't replace it.`);
      const slot = target.slot === "extra" ? "lunch" : target.slot;
      const picks = pickMeals({ slot, mustCats: toCats }, inp, 1);
      if (!picks.length) return out(`I couldn't build a ${toCats.map((c) => catName(c, ctx)).join("/")} ${SLOT_INFO[slot].title.toLowerCase()} with your food settings.`);
      const m = picks[0];
      const draft: GenDraft = { request: { start: date, days: 1, slots: [target.slot] }, days: [{ date, weekday: weekday(date), meals: [{ slot: target.slot, time: target.time, title: m.title, items: m.items, nutrients: m.nutrients, cost: m.cost, why: [], categories: m.categories }], totals: m.nutrients, cost: m.cost }], warnings: [], target: inp.targets, excludedCount: 0 };
      return out(`Replace ${target.items.map((i) => i.name).join(", ")} with ${m.title} (${Math.round(m.nutrients.kcal)} kcal, ${m.nutrients.protein.toFixed(0)} g protein)?`, ["Same meal time; your weekly plan is not changed."], { summary: `Replace ${SLOT_INFO[target.slot].title.toLowerCase()} with ${m.title}`, action: "food_apply_draft", args: { draft } });
    }

    case "food_plan": {
      const cats = a.cats as string[];
      const blocked = blockedCats(cats, ctx);
      if (blocked.length) return out(`I can't plan that: ${blocked.join("; ")}.`, [presetLine]);
      // a temporary frequency rule for this plan only (settings are not changed)
      const rules = new Map(ctx.rules);
      for (const c of cats) {
        const prev = rules.get(`cat:${c}`);
        rules.set(`cat:${c}`, { favourite: false, days: [], meals: [], note: "", ...(prev ?? {}), key: `cat:${c}`, state: prev?.state === "excluded" ? "excluded" : prev?.state ?? "allowed", freq: "times", timesPerWeek: a.times as number, updatedAt: Date.now() } as FoodRule);
      }
      const start = a.start as string;
      const draft = generate({ start, days: 7 }, { ...inp, ctx: { ...ctx, rules } });
      const count = (c: string) => draft.days.filter((d) => d.meals.some((m) => m.categories.includes(c))).length;
      const lines = draft.days.map((d) => `${WEEKDAYS[d.weekday].slice(0, 3)}: ${d.meals.filter((m) => m.slot === "lunch" || m.slot === "dinner").map((m) => m.title).join(" / ")}`);
      return out(`Draft for ${formatDay(start)} to ${formatDay(addDays(start, 6))} (${cats.map((c) => `${catName(c, ctx)} on ${count(c)} days`).join(", ")}):\n${lines.join("\n")}`,
        [presetLine, ...draft.warnings, "Your weekly plan isn't changed; confirming puts these meals on these 7 dates only. Meals already logged are kept."],
        { summary: `Use this plan for ${formatDay(start)} – ${formatDay(addDays(start, 6))}`, action: "food_apply_draft", args: { draft } });
    }
  }
}

type Tracked = (keys: { table: string; key: string | number }[], fn: () => Promise<{ table: string; key: string | number }[] | void>) => Promise<{ table: string; key: string | number; before: unknown; after: unknown }[]>;

/** Apply a confirmed food proposal, recording every row it touches so it can be undone. */
export async function confirmFood(db: FitGainDB, action: string, args: Record<string, unknown>, tracked: Tracked) {
  if (action === "food_apply_draft") {
    const draft = args.draft as GenDraft;
    const keys: { table: string; key: string }[] = [];
    for (const d of draft.days) {
      await materializeDay(db, d.date);
      for (const m of await db.mealLogs.where("date").equals(d.date).toArray()) if (d.meals.some((x) => x.slot === m.slot)) keys.push({ table: "mealLogs", key: m.id });
    }
    return tracked(keys, async () => {
      const before = new Set((await Promise.all(draft.days.map((d) => db.mealLogs.where("date").equals(d.date).toArray()))).flat().map((m) => m.id));
      await applyDraftToDates(db, draft);
      const after = (await Promise.all(draft.days.map((d) => db.mealLogs.where("date").equals(d.date).toArray()))).flat();
      return after.filter((m) => !before.has(m.id)).map((m) => ({ table: "mealLogs", key: m.id }));
    });
  }
  if (action === "food_add_items") {
    const date = args.date as string;
    const slot = args.slot as MealSlot;
    await materializeDay(db, date);
    const meal = (await db.mealLogs.where("date").equals(date).toArray()).find((m) => m.slot === slot);
    if (!meal) throw new Error(`No ${SLOT_INFO[slot].title.toLowerCase()} on that day`);
    return tracked([{ table: "mealLogs", key: meal.id }], async () => {
      const items = [...meal.items];
      for (const i of args.items as PlanItem[]) {
        const f = await db.foods.get(i.foodId);
        if (!f) throw new Error("A food no longer exists");
        items.push(makeLogItem(f, i.qty, i.unit));
      }
      await db.mealLogs.put({ ...meal, items, status: deriveMealStatus(items), updatedAt: Date.now() });
    });
  }
  throw new Error(`Unknown action ${action}`);
}

export { gramsFor, CATEGORIES, loadDietContext };
