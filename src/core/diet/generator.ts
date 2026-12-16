import type { FitGainDB } from "../db";
import type { Food, InventoryItem, MealSlot, MealTemplate, Nutrients, PlanItem, PriceEntry, Recipe, Targets, Unit } from "../types";
import { nutrientsFor, gramsFor, sum, ZERO } from "../nutrition";
import { addDays, weekday as weekdayOf } from "../time";
import { SLOT_EXTRAS, SLOT_INFO } from "../seed/mealPlan";
import { allergensOf, allowedAt, allowedOnDay, dietClassOf, ingredientsOf, judge, loadDietContext, type DietContext, type Verdict } from "./engine";
import type { Allergen, DietClass } from "./types";
import { categoryDef } from "./categories";

/**
 * Meal generator.
 *
 * Builds whole meals for each meal time from (a) the meals already in your
 * plan, (b) built-in alternatives and (c) combinations of a base (rice,
 * idli, chapati …), a main dish and a vegetable side. Every food in a meal is
 * checked with the diet engine; an optional item (curd, ghee, chutney) is
 * dropped when it isn't allowed, a required one removes the whole meal.
 *
 * Meals are then picked day by day, scoring how close each meal is to that
 * meal time's share of your calorie and protein targets, your preferred
 * foods, frequency settings (e.g. fish on Tuesday and Saturday, at most N
 * times a week), variety, kitchen stock, budget and cooking time.
 *
 * The result is a DRAFT. Nothing changes until the person approves it.
 * Frequency settings are treated as limits and gentle nudges, not as
 * foods you must eat.
 */

export type GenMode = "meal" | "day" | "days";

export interface GenRequest {
  start: string;
  days: number;
  /** generate only these meal times (default: every meal time in the plan) */
  slots?: MealSlot[];
  /** different seed → different (still valid) plan */
  seed?: number;
}

interface Cand { item: PlanItem; optional?: boolean }
export interface GenOption { key: string; slot: MealSlot; source: "plan" | "extra" | "combo"; items: Cand[] }

export interface DraftMeal {
  slot: MealSlot;
  time: string;
  title: string;
  items: PlanItem[];
  nutrients: Nutrients;
  cost: number | null;
  why: string[];
  /** categories counted for frequency limits */
  categories: string[];
}
export interface DraftDay { date: string; weekday: number; meals: DraftMeal[]; totals: Nutrients; cost: number | null }
export interface GenDraft {
  request: GenRequest;
  days: DraftDay[];
  warnings: string[];
  target: { kcal: number; protein: number };
  excludedCount: number;
}

const SHARE: Record<MealSlot, number> = { morning: 0.08, breakfast: 0.2, midmorning: 0.07, lunch: 0.25, evening: 0.1, dinner: 0.22, bedtime: 0.08, extra: 0.05 };
const SLOT_ORDER: MealSlot[] = ["morning", "breakfast", "midmorning", "lunch", "evening", "dinner", "bedtime"];

const I = (foodId: string, qty: number, unit: Unit): PlanItem => ({ foodId, qty, unit });
const req = (foodId: string, qty: number, unit: Unit): Cand => ({ item: I(foodId, qty, unit) });
const opt = (foodId: string, qty: number, unit: Unit): Cand => ({ item: I(foodId, qty, unit), optional: true });

/** Bases, mains and sides for combination meals. Ids that don't exist are skipped. */
const LUNCH_BASES: Cand[][] = [[req("rice_cooked", 2, "cup")], [req("chapati", 3, "piece")]];
const DINNER_BASES: Cand[][] = [[req("chapati", 3, "piece")], [req("idli", 4, "piece")], [req("dosa", 3, "piece")], [req("rice_cooked", 1.5, "cup")]];
const BREAKFAST_BASES: Cand[][] = [
  [req("idli", 4, "piece"), opt("sambar", 1, "cup"), opt("coconut_chutney", 1, "serving")],
  [req("dosa", 3, "piece"), opt("sambar", 1, "cup")],
  [req("ven_pongal", 1.5, "cup"), opt("sambar", 1, "cup")],
  [req("upma", 1.5, "cup")],
  [req("chapati", 3, "piece")],
  [req("millet_veg_pongal", 1, "serving")],
  [req("adai", 3, "piece"), opt("coconut_chutney", 1, "serving")],
];
const BREAKFAST_PROTEIN: Cand[][] = [
  [req("egg", 2, "piece")], [req("omelette", 1, "serving")], [req("egg_bhurji", 1, "serving")], [req("paneer_bhurji", 1, "serving")],
  [req("egg_dosa", 1, "piece")], [opt("flaxseed_podi", 1, "tbsp")], [opt("sesame_chutney", 1, "serving")], [],
];
const SIDES = ["beetroot_poriyal", "carrot_poriyal", "beans_poriyal", "cabbage_poriyal", "keerai_poriyal", "keerai_kootu", "avial", "potato_roast", "mixed_veg_curry", "veg_kurma"];
const NOT_MAIN_TAGS = ["snack", "drink", "side", "topping"];
const SNACKS: Record<MealSlot, Cand[][]> = {
  morning: [[req("banana", 1, "piece"), opt("milk_toned", 250, "ml")], [req("banana_peanut_smoothie", 1, "serving")], [req("dates_milkshake", 1, "serving")], [req("banana", 1, "piece"), opt("almonds", 10, "g")]],
  midmorning: [[req("mixed_nuts", 1, "serving")], [req("apple", 1, "piece")], [req("guava", 1, "piece")], [req("buttermilk", 1, "serving")], [req("pomegranate", 100, "g")]],
  evening: [[req("peanut_sundal", 1, "cup")], [req("horse_gram_sundal", 1, "cup")], [req("chickpea_sundal", 1, "cup")], [req("green_gram_sundal", 1, "cup")], [req("mixed_nuts", 1, "serving"), req("banana", 1, "piece")]],
  bedtime: [[req("milk_toned", 250, "ml")], [req("dates_milkshake", 1, "serving")], [req("banana", 1, "piece")]],
  breakfast: [], lunch: [], dinner: [], extra: [],
};

function itemFood(c: Cand, ctx: DietContext) { return ctx.foods.get(c.item.foodId); }

/** All option shapes for a slot (before diet filtering). */
export function optionPool(slot: MealSlot, templates: MealTemplate[], ctx: DietContext): GenOption[] {
  const out: GenOption[] = [];
  const add = (source: GenOption["source"], items: Cand[]) => {
    if (!items.length || items.some((c) => !c.optional && !ctx.foods.has(c.item.foodId))) return;
    const clean = items.filter((c) => ctx.foods.has(c.item.foodId));
    const key = slot + ":" + clean.map((c) => `${c.item.foodId}:${c.item.qty}:${c.item.unit}`).join("|");
    if (!out.some((o) => o.key === key)) out.push({ key, slot, source, items: clean });
  };
  for (const t of templates.filter((x) => x.slot === slot)) add("plan", t.items.map((i) => ({ item: i, optional: ["ghee", "curd"].includes(i.foodId) })));
  for (const items of SLOT_EXTRAS[slot] ?? []) add("extra", items.map(([foodId, qty, unit]) => ({ item: I(foodId, qty, unit) })));
  for (const items of SNACKS[slot] ?? []) add("combo", items);
  if (slot === "breakfast") for (const b of BREAKFAST_BASES) for (const p of BREAKFAST_PROTEIN) add("combo", [...b, ...p]);
  if (slot === "lunch" || slot === "dinner") {
    const mains = [...ctx.foods.values()].filter((f) => f.kind === "dish" && f.tags.includes("protein") && !f.tags.some((t) => NOT_MAIN_TAGS.includes(t)) && !["egg_dosa", "fried_egg", "adai", "idli", "dosa", "ven_pongal", "upma", "millet_veg_pongal"].includes(f.id));
    const bases = slot === "lunch" ? LUNCH_BASES : DINNER_BASES;
    for (const m of mains) {
      const complete = m.tags.includes("carb"); // biryani, pongal: the main is also the base
      const mainItem = req(m.id, m.defaultUnit === "cup" ? 1 : 1, m.defaultUnit === "cup" ? "cup" : m.defaultUnit === "piece" ? "piece" : "serving");
      if (complete) { add("combo", [mainItem, opt("curd", 150, "g")]); continue; }
      bases.forEach((b, bi) => {
        const side = SIDES[(m.id.length + bi) % SIDES.length];
        add("combo", [...b, mainItem, opt(side, 1, "cup"), ...(slot === "lunch" ? [opt("curd", 150, "g")] : [])]);
      });
    }
  }
  return out;
}

interface Scored { o: GenOption; items: PlanItem[]; verdicts: Verdict[]; n: Nutrients; cost: number | null; cats: string[]; preferred: number; favourite: number; inKitchen: number; cookMin: number }

function costOf(items: PlanItem[], ctx: DietContext, prices: Map<string, PriceEntry>): number | null {
  let total = 0;
  for (const i of items) {
    const f = ctx.foods.get(i.foodId)!;
    const leaves = f.kind === "dish" && f.recipeId ? ctx.recipes.get(f.recipeId) : undefined;
    if (leaves) {
      const g = gramsFor(f, i.qty, i.unit);
      const yieldG = leaves.cookedYieldG ?? leaves.ingredients.reduce((s, x) => s + gramsFor(ctx.foods.get(x.foodId) ?? f, x.qty, x.unit), 0);
      for (const x of leaves.ingredients) {
        const lf = ctx.foods.get(x.foodId);
        const p = prices.get(x.foodId);
        if (!lf || !p) return null;
        const lg = gramsFor(lf, x.qty, x.unit) * (g / Math.max(1, yieldG));
        total += p.per === "piece" ? (lf.unitGrams.piece ? (lg / lf.unitGrams.piece) * p.price : 0) : (lg / 1000) * p.price;
      }
    } else {
      const p = prices.get(i.foodId);
      if (!p) return null;
      const g = gramsFor(f, i.qty, i.unit);
      total += p.per === "piece" ? (i.unit === "piece" ? i.qty * p.price : f.unitGrams.piece ? (g / f.unitGrams.piece) * p.price : 0) : (g / 1000) * p.price;
    }
  }
  return Math.round(total);
}

function evaluate(o: GenOption, ctx: DietContext, prices: Map<string, PriceEntry>, inventory: Map<string, InventoryItem>): Scored | null {
  const items: PlanItem[] = [];
  const verdicts: Verdict[] = [];
  for (const c of o.items) {
    const f = itemFood(c, ctx)!;
    const v = judge(f, ctx);
    if (!allowedAt(v, o.slot)) {
      if (c.optional) continue;
      return null;
    }
    items.push(c.item);
    verdicts.push(v);
  }
  if (!items.length) return null;
  const n = sum(items.map((i) => nutrientsFor(ctx.foods.get(i.foodId)!, i.qty, i.unit)));
  const cats = [...new Set(verdicts.flatMap((v) => v.categories).filter((c) => { const g = categoryDef(c, ctx.custom)?.group; return g && g !== "plant" && g !== "oils" && g !== "other"; }))];
  const cookMin = Math.max(0, ...items.map((i) => { const f = ctx.foods.get(i.foodId)!; const r: Recipe | undefined = f.recipeId ? ctx.recipes.get(f.recipeId) : undefined; return r?.cookMinutes ?? 0; }));
  return {
    o, items, verdicts, n, cost: costOf(items, ctx, prices), cats,
    preferred: verdicts.filter((v) => v.state === "preferred").length,
    favourite: verdicts.filter((v) => v.favourite).length,
    inKitchen: items.filter((i) => (inventory.get(i.foodId)?.qty ?? 0) > 0).length,
    cookMin,
  };
}

/** Small deterministic PRNG so the same request gives the same draft. */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

export interface GenInputs {
  ctx: DietContext;
  templates: MealTemplate[];
  targets: Pick<Targets, "kcal" | "protein">;
  prices: Map<string, PriceEntry>;
  inventory: Map<string, InventoryItem>;
}

export function generate(req: GenRequest, inp: GenInputs): GenDraft {
  const { ctx, templates } = inp;
  const planSlots = SLOT_ORDER.filter((s) => templates.some((t) => t.slot === s));
  const slots = (req.slots?.length ? req.slots : planSlots.length ? planSlots : SLOT_ORDER).filter((s) => s !== "extra");
  const rand = rng((req.seed ?? 1) * 7919 + req.start.split("-").reduce((a, b) => a + Number(b), 0));
  const s = ctx.settings;
  const warnings: string[] = [];
  const pools = new Map<MealSlot, Scored[]>();
  let excludedCount = 0;
  for (const slot of slots) {
    const all = optionPool(slot, templates, ctx);
    const ok: Scored[] = [];
    for (const o of all) {
      const sc = evaluate(o, ctx, inp.prices, inp.inventory);
      if (!sc) { excludedCount++; continue; }
      if (s.maxCookMinutes > 0 && sc.cookMin > s.maxCookMinutes) continue;
      ok.push(sc);
    }
    pools.set(slot, ok);
    if (!ok.length) warnings.push(`No ${SLOT_INFO[slot].title.toLowerCase()} fits your food settings, so it is left out. Allow more foods or add a meal preset.`);
  }

  // frequency bookkeeping per ISO-ish week window (rolling over the draft)
  const weekCount = new Map<string, number>();
  const used: { date: string; key: string; mains: string[] }[] = [];
  const days: DraftDay[] = [];
  const freqOf = (cat: string) => {
    const r = ctx.rules.get(`cat:${cat}`);
    return r;
  };
  for (let d = 0; d < req.days; d++) {
    const date = addDays(req.start, d);
    const wd = weekdayOf(date);
    if (d % 7 === 0) weekCount.clear();
    const meals: DraftMeal[] = [];
    const dayCats = new Set<string>();
    for (const slot of slots) {
      const pool = (pools.get(slot) ?? []).filter((x) => x.verdicts.every((v) => allowedOnDay(v, wd)));
      if (!pool.length) continue;
      const goalK = inp.targets.kcal * SHARE[slot];
      const goalP = inp.targets.protein * SHARE[slot];
      let best: Scored | null = null;
      let bestScore = -Infinity;
      for (const x of pool) {
        // hard caps: times per week / occasionally
        let capped = false;
        let bonus = 0;
        const why: string[] = [];
        for (const c of x.cats) {
          const r = freqOf(c);
          const n = weekCount.get(c) ?? 0;
          if (r?.freq === "times" && r.timesPerWeek && n >= r.timesPerWeek) capped = true;
          if (r?.freq === "occasionally" && n >= 2) capped = true;
          if (r?.freq === "daily" && !dayCats.has(c)) bonus += 6;
          if (r?.freq === "days" && r.days.includes(wd) && !dayCats.has(c)) bonus += 6;
          if (r?.freq === "times" && r.timesPerWeek && n < r.timesPerWeek && !dayCats.has(c)) bonus += 3;
          if (dayCats.has(c)) bonus -= 2; // spread the same protein across the week
          void why;
        }
        if (capped) continue;
        const kErr = Math.abs(x.n.kcal - goalK) / Math.max(goalK, 1);
        const pErr = Math.max(0, goalP - x.n.protein) / Math.max(goalP, 1);
        let score = 10 - kErr * 8 - pErr * 6 + bonus + x.preferred * 3 + x.favourite * 2 + x.inKitchen * 0.5;
        const recent = used.filter((u) => u.key === x.o.key);
        if (recent.some((u) => u.date >= addDays(date, -2))) score -= 6;
        if (recent.length) score -= 1.5 * Math.min(recent.length, 3);
        if (s.weeklyBudget > 0 || s.budgetMode) score -= x.cost === null ? 0 : (x.cost / 40) * (s.budgetMode ? 2 : 1);
        if (s.cuisine === "south_indian" && x.items.some((i) => ["idli", "dosa", "rice_cooked", "ven_pongal", "adai"].includes(i.foodId))) score += 0.5;
        if (s.cuisine === "north_indian" && x.items.some((i) => i.foodId === "chapati")) score += 0.5;
        score += rand() * 1.5;
        if (score > bestScore) { bestScore = score; best = x; }
      }
      if (!best) continue;
      for (const c of best.cats) { weekCount.set(c, (weekCount.get(c) ?? 0) + 1); dayCats.add(c); }
      used.push({ date, key: best.o.key, mains: best.cats });
      const why: string[] = [];
      if (best.preferred) why.push("Uses foods you prefer");
      if (best.inKitchen) why.push("Uses food you already have");
      for (const c of best.cats) {
        const r = freqOf(c);
        if (r?.freq === "days" && r.days.includes(wd)) why.push(`${categoryDef(c, ctx.custom)?.name ?? c} is set for this day`);
        if (r?.freq === "daily") why.push(`${categoryDef(c, ctx.custom)?.name ?? c} is set for every day`);
      }
      const names: string[] = [];
      for (const i of best.items) { const nm = ctx.foods.get(i.foodId)!.name; if (!names.includes(nm)) names.push(nm); }
      meals.push({ slot, time: templates.find((t) => t.slot === slot && t.weekday === wd)?.time ?? SLOT_INFO[slot].time, title: names.join(" + "), items: best.items.map((i) => ({ ...i })), nutrients: { ...best.n }, cost: best.cost, why, categories: best.cats });
    }
    // gently fit the day to the calorie target by adjusting the carb base (±25% at most)
    fitDay(meals, inp.targets.kcal, ctx);
    const totals = sum(meals.map((m) => m.nutrients));
    const cost = meals.some((m) => m.cost === null) ? null : meals.reduce((a, m) => a + (m.cost ?? 0), 0);
    days.push({ date, weekday: wd, meals, totals, cost });
  }
  // frequency rules that could not be met
  for (const r of ctx.rules.values()) {
    if (!r.key.startsWith("cat:") || r.state === "excluded") continue;
    const cat = r.key.slice(4);
    const name = categoryDef(cat, ctx.custom)?.name ?? cat;
    const count = days.reduce((a, d) => a + (d.meals.some((m) => m.categories.includes(cat)) ? 1 : 0), 0);
    if (r.freq === "daily" && slots.length >= 3 && count < req.days) warnings.push(`${name} is set for every day but fits only ${count} of ${req.days} days with your other settings.`);
    if (r.freq === "days" && slots.length >= 3) {
      const wanted = days.filter((d) => r.days.includes(d.weekday)).length;
      const got = days.filter((d) => r.days.includes(d.weekday) && d.meals.some((m) => m.categories.includes(cat))).length;
      if (got < wanted) warnings.push(`${name} is set for ${wanted} day(s) in this period; the plan includes it on ${got}.`);
    }
  }
  if (slots.length >= 4) {
    const low = days.filter((d) => d.totals.protein < inp.targets.protein * 0.85).length;
    if (low) warnings.push(`Protein is below 85% of your target on ${low} day(s) with the foods you allowed. Allowing more protein foods (eggs, dals, soya, paneer, fish, chicken) would help.`);
  }
  return { request: req, days, warnings, target: { kcal: inp.targets.kcal, protein: inp.targets.protein }, excludedCount };
}

const BASE_IDS = new Set(["rice_cooked", "chapati", "idli", "dosa"]);
function fitDay(meals: DraftMeal[], target: number, ctx: DietContext) {
  const total = meals.reduce((a, m) => a + m.nutrients.kcal, 0);
  if (!total || meals.length < 4) return;
  const gap = target - total;
  if (Math.abs(gap) < target * 0.07) return;
  const bases = meals.flatMap((m) => m.items.filter((i) => BASE_IDS.has(i.foodId)).map((i) => ({ m, i })));
  const baseK = bases.reduce((a, b) => a + nutrientsFor(ctx.foods.get(b.i.foodId)!, b.i.qty, b.i.unit).kcal, 0);
  if (!baseK) return;
  const factor = Math.min(1.25, Math.max(0.75, 1 + gap / baseK));
  for (const { m, i } of bases) {
    const q = i.qty * factor;
    i.qty = i.unit === "piece" ? Math.max(1, Math.round(q)) : Math.max(0.5, Math.round(q * 4) / 4);
    m.nutrients = sum(m.items.map((x) => nutrientsFor(ctx.foods.get(x.foodId)!, x.qty, x.unit)));
  }
}

export async function loadGenInputs(db: FitGainDB): Promise<GenInputs> {
  const [ctx, templates, targets, prices, inventory] = await Promise.all([
    loadDietContext(db), db.mealTemplates.toArray(), db.targets.orderBy("effectiveFrom").toArray(), db.prices.toArray(), db.inventory.toArray(),
  ]);
  const t = targets.at(-1);
  return {
    ctx, templates, targets: { kcal: t?.kcal ?? 2600, protein: t?.protein ?? 90 },
    prices: new Map(prices.map((p) => [p.foodId, p])), inventory: new Map(inventory.map((i) => [i.foodId, i])),
  };
}

export async function generateDraft(db: FitGainDB, req: GenRequest): Promise<GenDraft> {
  return generate(req, await loadGenInputs(db));
}

export { ZERO };

export interface MealQuery {
  slot: MealSlot;
  /** the meal must include at least one of these categories */
  mustCats?: string[];
  /** narrow (never widen) the diet for this one request */
  onlyClasses?: DietClass[];
  /** leave out foods with these allergens for this one request */
  withoutAllergens?: Allergen[];
  highProtein?: boolean;
}

/** Best meals for one meal time under the person's settings plus a one-off request. */
export function pickMeals(q: MealQuery, inp: GenInputs, limit = 3): { items: PlanItem[]; title: string; nutrients: Nutrients; cost: number | null; categories: string[] }[] {
  const ctx: DietContext = q.onlyClasses || q.withoutAllergens?.length ? { ...inp.ctx, narrow: { classes: q.onlyClasses, allergens: q.withoutAllergens } } : inp.ctx;
  const pool = optionPool(q.slot, inp.templates, ctx).map((o) => evaluate(o, ctx, inp.prices, inp.inventory)).filter((x): x is Scored => !!x);
  const goalK = inp.targets.kcal * SHARE[q.slot];
  const ok = pool.filter((x) => {
    const foods = x.items.flatMap((i) => ingredientsOf(ctx.foods.get(i.foodId)!, ctx));
    if (q.onlyClasses && foods.some((f) => !q.onlyClasses!.includes(dietClassOf(f, ctx.custom)))) return false;
    if (q.withoutAllergens?.length && foods.some((f) => allergensOf(f).some((a) => q.withoutAllergens!.includes(a)))) return false;
    if (q.mustCats?.length && !q.mustCats.some((c) => x.cats.includes(c) || foods.some((f) => (f.category ?? "") === c))) return false;
    return true;
  });
  const scored = ok.map((x) => ({ x, s: (q.highProtein ? x.n.protein * 2 : 0) - Math.abs(x.n.kcal - goalK) / 20 + x.preferred * 3 + x.favourite * 2 }));
  scored.sort((a, b) => b.s - a.s);
  const seen = new Set<string>();
  const out = [];
  for (const { x } of scored) {
    const names: string[] = [];
    for (const i of x.items) { const nm = ctx.foods.get(i.foodId)!.name; if (!names.includes(nm)) names.push(nm); }
    const title = names.join(" + ");
    if (seen.has(title)) continue;
    seen.add(title);
    out.push({ items: x.items.map((i) => ({ ...i })), title, nutrients: x.n, cost: x.cost, categories: x.cats });
    if (out.length >= limit) break;
  }
  return out;
}
