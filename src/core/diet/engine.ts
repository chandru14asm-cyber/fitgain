import type { FitGainDB } from "../db";
import type { Food, MealSlot, Recipe } from "../types";
import { CATEGORIES, categoryDef, categoryOf, legacyAllergens, ONION_GARLIC_IDS, type CategoryDef } from "./categories";
import {
  DIET_CLASSES, DietSettings, FoodRule,
  type Allergen, type CustomCategory, type DietClass, type DietPreset, type ExcludeReason, type FreqMode, type MealKind, type PrefState,
} from "./types";

/**
 * Diet preference engine.
 *
 * One question, asked everywhere food is suggested (meal generator, swaps,
 * replacements, "what should I eat", Ask FitGain): may this food be suggested,
 * and how keen is the person on it?
 *
 * Order of rules (first match wins):
 *  1. Allergies and intolerances           → excluded, mandatory
 *  2. Religious / cultural restrictions    → excluded, mandatory
 *  3. Diet type (vegan, vegetarian, …)     → excluded, mandatory
 *  4. The food's own setting
 *  5. Its category's setting
 *  6. Default: allowed, except categories added in the upgrade (meat, fish,
 *     seafood, new nuts, seeds, dried fruits), which stay off until enabled.
 *
 * A dish is judged by every ingredient: one excluded ingredient excludes it.
 */

export const PRESET_CLASSES: Record<DietPreset, DietClass[]> = {
  vegan: ["plant"],
  vegetarian: ["plant", "dairy"],
  eggetarian: ["plant", "dairy", "egg"],
  pescatarian: ["plant", "dairy", "egg", "fish", "seafood"],
  non_vegetarian: [...DIET_CLASSES],
  mixed: [...DIET_CLASSES],
  custom: [...DIET_CLASSES],
};

export const PRESET_INFO: Record<DietPreset, { name: string; nameTa: string; detail: string; detailTa: string }> = {
  vegetarian: { name: "Vegetarian", nameTa: "சைவம்", detail: "Plant foods and dairy. No egg, meat or fish.", detailTa: "தாவர உணவுகளும் பால் பொருட்களும். முட்டை, இறைச்சி, மீன் இல்லை." },
  vegan: { name: "Vegan", nameTa: "வீகன்", detail: "Plant foods only. No dairy, egg, meat, fish or honey.", detailTa: "தாவர உணவுகள் மட்டும். பால், முட்டை, இறைச்சி, மீன், தேன் இல்லை." },
  eggetarian: { name: "Eggetarian", nameTa: "முட்டை சைவம்", detail: "Vegetarian plus eggs. No meat or fish.", detailTa: "சைவத்துடன் முட்டை. இறைச்சி, மீன் இல்லை." },
  non_vegetarian: { name: "Non-vegetarian", nameTa: "அசைவம்", detail: "Eggs, chicken, fish and seafood switched on. Each red meat stays off until you turn it on.", detailTa: "முட்டை, கோழி, மீன், கடல் உணவு இயக்கத்தில். ஒவ்வொரு சிவப்பு இறைச்சியும் நீங்கள் இயக்கும் வரை அணைந்திருக்கும்." },
  pescatarian: { name: "Pescatarian", nameTa: "மீன் உண்ணும் சைவம்", detail: "Vegetarian plus eggs, fish and seafood. No meat.", detailTa: "சைவத்துடன் முட்டை, மீன், கடல் உணவு. இறைச்சி இல்லை." },
  mixed: { name: "Mixed diet", nameTa: "கலப்பு உணவு", detail: "Mostly vegetarian, with chicken, fish and seafood now and then. Red meats stay off until you turn them on.", detailTa: "பெரும்பாலும் சைவம்; அவ்வப்போது கோழி, மீன், கடல் உணவு. சிவப்பு இறைச்சிகள் நீங்கள் இயக்கும் வரை அணைந்திருக்கும்." },
  custom: { name: "Custom", nameTa: "தனிப்பயன்", detail: "Keep your own choices for every category.", detailTa: "ஒவ்வொரு வகைக்கும் உங்கள் சொந்த தேர்வுகள்." },
};

/** Legacy foods in categories that are opt-in for new foods (peanuts, coconut) stay allowed. */
const LEGACY_ALLOWED = new Set(["peanuts", "coconut"]);

export interface DietContext {
  settings: DietSettings;
  rules: Map<string, FoodRule>;
  custom: CustomCategory[];
  foods: Map<string, Food>;
  recipes: Map<string, Recipe>;
  /** one-off narrowing for a single request ("vegetarian", "without dairy"); never widens */
  narrow?: { classes?: DietClass[]; allergens?: Allergen[] };
}

export interface Verdict {
  state: PrefState;
  /** true when the exclusion comes from an allergy, intolerance, restriction or diet type */
  mandatory: boolean;
  reason?: ExcludeReason | "diet";
  why: string;
  favourite: boolean;
  freq: FreqMode;
  days: number[];
  timesPerWeek?: number;
  meals: MealKind[];
  /** categories this food (or dish) counts towards, for frequency limits */
  categories: string[];
}

export function defaultDietSettings(legacy: boolean): DietSettings {
  return DietSettings.parse({ id: "diet", preset: "eggetarian", legacyDefaults: legacy, updatedAt: Date.now() });
}

export async function loadDietContext(db: FitGainDB): Promise<DietContext> {
  const [settingsRow, rules, custom, foods, recipes] = await Promise.all([
    db.dietSettings.get("diet"), db.foodRules.toArray(), db.foodCategories.toArray(), db.foods.toArray(), db.recipes.toArray(),
  ]);
  return {
    settings: settingsRow ?? defaultDietSettings(true),
    rules: new Map(rules.map((r) => [r.key, r])),
    custom,
    foods: new Map(foods.map((f) => [f.id, f])),
    recipes: new Map(recipes.map((r) => [r.id, r])),
  };
}

/* ------------------------------------------------------------------ */
/* What a food is                                                      */
/* ------------------------------------------------------------------ */
export function dietClassOf(food: Food, custom: CustomCategory[] = []): DietClass {
  const def = categoryDef(categoryOf(food), custom);
  if (def && def.id !== "mixed_dishes") return def.dietClass;
  if (food.containsEgg) return "egg";
  return "plant";
}

export function allergensOf(food: Food): Allergen[] {
  const set = new Set<Allergen>([...(food.allergens ?? []), ...legacyAllergens(food.id)]);
  if (food.containsEgg) set.add("egg");
  return [...set];
}

/** Ingredient foods of a dish (one level deep is enough for built-in dishes; nested dishes are followed). */
export function ingredientsOf(food: Food, ctx: Pick<DietContext, "foods" | "recipes">, seen = new Set<string>()): Food[] {
  if (food.kind !== "dish" || !food.recipeId || seen.has(food.id)) return [food];
  seen.add(food.id);
  const r = ctx.recipes.get(food.recipeId);
  if (!r) return [food];
  const out: Food[] = [];
  for (const i of r.ingredients) {
    const f = ctx.foods.get(i.foodId);
    if (!f) continue;
    out.push(...ingredientsOf(f, ctx, seen));
  }
  return out.length ? out : [food];
}

/* ------------------------------------------------------------------ */
/* Verdicts                                                            */
/* ------------------------------------------------------------------ */
function restrictionHit(food: Food, cat: string, cls: DietClass, s: DietSettings): string | null {
  const r = new Set(s.restrictions);
  if ((r.has("no_beef") && cat === "beef") || (r.has("no_buffalo") && cat === "buffalo") || (r.has("no_pork") && cat === "pork")) return "your no-" + cat + " rule";
  if (r.has("no_red_meat") && cls === "red_meat") return "your no red meat rule";
  if (r.has("no_seafood") && cls === "seafood") return "your no seafood rule";
  if (r.has("no_egg") && cls === "egg") return "your no egg rule";
  if ((r.has("no_onion_garlic") || r.has("jain")) && ONION_GARLIC_IDS.has(food.id)) return r.has("jain") ? "the Jain rule" : "your no onion/garlic rule";
  if (r.has("jain") && (cls !== "plant" && cls !== "dairy")) return "the Jain rule";
  if (r.has("jain") && cat === "roots") return "the Jain rule (no root vegetables)";
  return null;
}

function single(food: Food, ctx: DietContext): Verdict {
  const s = ctx.settings;
  const cat = categoryOf(food);
  const def: CategoryDef | undefined = categoryDef(cat, ctx.custom);
  const cls = dietClassOf(food, ctx.custom);
  const base = { favourite: false, freq: "any" as FreqMode, days: [] as number[], meals: [] as MealKind[], categories: [cat] };
  const allergens = allergensOf(food);
  const allergy = allergens.find((a) => s.allergies.includes(a));
  if (allergy) return { ...base, state: "excluded", mandatory: true, reason: "allergy", why: `Allergy: ${allergy.replace("_", " ")}` };
  const intol = allergens.find((a) => s.intolerances.includes(a));
  if (intol) return { ...base, state: "excluded", mandatory: true, reason: "intolerance", why: `Intolerance: ${intol.replace("_", " ")}` };
  const restr = restrictionHit(food, cat, cls, s);
  if (restr) return { ...base, state: "excluded", mandatory: true, reason: "religious", why: `Excluded by ${restr}` };
  if (ctx.narrow?.allergens?.some((a) => allergens.includes(a))) return { ...base, state: "excluded", mandatory: true, reason: "other", why: "Left out for this request" };
  if (ctx.narrow?.classes && !ctx.narrow.classes.includes(cls)) return { ...base, state: "excluded", mandatory: true, reason: "diet", why: "Left out for this request" };
  if (!PRESET_CLASSES[s.preset].includes(cls)) return { ...base, state: "excluded", mandatory: true, reason: "diet", why: `Not part of a ${PRESET_INFO[s.preset].name.toLowerCase()} diet` };

  const fr = ctx.rules.get(`food:${food.id}`);
  const cr = ctx.rules.get(`cat:${cat}`);
  const freqRule = fr && fr.freq !== "any" ? fr : cr;
  const extra = {
    favourite: !!fr?.favourite,
    freq: freqRule?.freq ?? "any",
    days: freqRule?.days ?? [],
    timesPerWeek: freqRule?.timesPerWeek,
    meals: (fr?.meals.length ? fr.meals : cr?.meals) ?? [],
    categories: [cat],
  };
  const rule = fr ?? cr;
  if (rule) {
    const mandatory = rule.state === "excluded" && (rule.reason === "allergy" || rule.reason === "religious" || rule.reason === "intolerance");
    if (extra.freq === "never") return { ...extra, state: "excluded", mandatory, reason: rule.reason ?? "other", why: "Set to never" };
    const scope = fr ? "your setting for this food" : `your ${def?.name ?? cat} setting`;
    return { ...extra, state: rule.state, mandatory, reason: rule.state === "excluded" ? rule.reason ?? "dislike" : undefined, why: rule.state === "excluded" ? `Excluded by ${scope}` : rule.state === "preferred" ? "Preferred" : "Allowed" };
  }
  if (def?.optIn && !LEGACY_ALLOWED.has(food.id) && !food.custom) {
    return { ...extra, state: "excluded", mandatory: false, reason: "not_enabled", why: `${def.name} not switched on yet` };
  }
  return { ...extra, state: "allowed", mandatory: false, why: "Allowed" };
}

const RANK: Record<PrefState, number> = { excluded: 0, allowed: 1, preferred: 2 };

/** Judge a food or a dish. Dishes are judged by every ingredient. */
export function judge(food: Food, ctx: DietContext): Verdict {
  if (food.kind !== "dish") return single(food, ctx);
  const parts = ingredientsOf(food, ctx).map((f) => ({ f, v: single(f, ctx) }));
  const own = ctx.rules.get(`food:${food.id}`);
  const blocked = parts.find((p) => p.v.state === "excluded" && p.v.mandatory) ?? parts.find((p) => p.v.state === "excluded");
  const cats = [...new Set(parts.filter((p) => categoryDef(p.v.categories[0], ctx.custom)?.group !== "plant" || p.v.categories[0] === "soya").map((p) => p.v.categories[0]))];
  const tracked = parts.filter((p) => p.v.freq !== "any");
  const freqFrom = tracked[0]?.v;
  const meals = own?.meals.length ? own.meals : parts.find((p) => p.v.meals.length)?.v.meals ?? [];
  const base = {
    favourite: !!own?.favourite,
    freq: own && own.freq !== "any" ? own.freq : freqFrom?.freq ?? "any",
    days: own && own.freq !== "any" ? own.days : freqFrom?.days ?? [],
    timesPerWeek: own && own.freq !== "any" ? own.timesPerWeek : freqFrom?.timesPerWeek,
    meals,
    categories: cats,
  };
  if (blocked) return { ...base, state: "excluded", mandatory: blocked.v.mandatory, reason: blocked.v.reason, why: `${blocked.f.name}: ${blocked.v.why}` };
  if (own) {
    if (own.freq === "never") return { ...base, state: "excluded", mandatory: false, reason: own.reason ?? "other", why: "Set to never" };
    return { ...base, state: own.state, mandatory: own.state === "excluded" && (own.reason === "allergy" || own.reason === "religious"), reason: own.state === "excluded" ? own.reason ?? "dislike" : undefined, why: own.state === "excluded" ? "Excluded by your setting for this dish" : own.state === "preferred" ? "Preferred" : "Allowed" };
  }
  const best = parts.reduce((m, p) => Math.max(m, RANK[p.v.state]), 1);
  return { ...base, state: best === 2 ? "preferred" : "allowed", mandatory: false, why: best === 2 ? "Uses a food you prefer" : "Allowed" };
}

export function isAllowed(food: Food, ctx: DietContext): boolean {
  return judge(food, ctx).state !== "excluded";
}

export const SLOT_KIND: Record<MealSlot, MealKind> = {
  morning: "snack", breakfast: "breakfast", midmorning: "snack", lunch: "lunch", evening: "snack", dinner: "dinner", bedtime: "snack", extra: "snack",
};

/** Allowed at this meal time (meal-specific rules such as "fish at lunch only"). */
export function allowedAt(v: Verdict, slot: MealSlot): boolean {
  return v.state !== "excluded" && (v.meals.length === 0 || v.meals.includes(SLOT_KIND[slot]));
}

/** Allowed on this weekday by a "selected days" rule (0 = Sunday). */
export function allowedOnDay(v: Verdict, weekday: number): boolean {
  return v.freq !== "days" || v.days.length === 0 || v.days.includes(weekday);
}

/* ------------------------------------------------------------------ */
/* Writing settings                                                    */
/* ------------------------------------------------------------------ */
/** Categories a preset switches on (red meats stay off: each must be turned on by itself). */
export function presetCategoryStates(preset: DietPreset, custom: CustomCategory[] = []): Record<string, PrefState> {
  const out: Record<string, PrefState> = {};
  if (preset === "custom") return out;
  const classes = PRESET_CLASSES[preset];
  for (const c of [...CATEGORIES, ...custom.map((x) => categoryDef(x.id, custom)!)]) {
    if (c.id === "mixed_dishes") continue;
    if (!classes.includes(c.dietClass)) out[c.id] = "excluded";
    else if (c.dietClass === "red_meat") out[c.id] = "excluded";
    else out[c.id] = "allowed";
  }
  return out;
}

/**
 * Change the diet type. Category settings are rewritten to match the preset,
 * but the person's own per-food choices (favourites, dislikes, allergies) are kept.
 */
export async function applyPreset(db: FitGainDB, preset: DietPreset) {
  const now = Date.now();
  await db.transaction("rw", [db.dietSettings, db.foodRules, db.foodCategories], async () => {
    const cur = (await db.dietSettings.get("diet")) ?? defaultDietSettings(false);
    await db.dietSettings.put(DietSettings.parse({ ...cur, preset, legacyDefaults: false, updatedAt: now }));
    if (preset === "custom") return;
    const custom = await db.foodCategories.toArray();
    const states = presetCategoryStates(preset, custom);
    for (const [cat, state] of Object.entries(states)) {
      const key = `cat:${cat}`;
      const prev = await db.foodRules.get(key);
      const freq = preset === "mixed" && state === "allowed" && ["poultry", "fish", "seafood"].includes(categoryDef(cat, custom)?.group ?? "") ? "occasionally" : prev?.freq ?? "any";
      await db.foodRules.put(FoodRule.parse({
        ...(prev ?? { key, favourite: false, days: [], meals: [], note: "" }),
        key, state, reason: state === "excluded" ? "not_enabled" : undefined, freq: state === "excluded" ? "any" : freq, updatedAt: now,
      }));
    }
  });
}

export async function saveDietSettings(db: FitGainDB, patch: Partial<Omit<DietSettings, "id" | "updatedAt">>) {
  const cur = (await db.dietSettings.get("diet")) ?? defaultDietSettings(false);
  const next = DietSettings.parse({ ...cur, ...patch, id: "diet", updatedAt: Date.now() });
  await db.dietSettings.put(next);
  return next;
}

export async function setRule(db: FitGainDB, key: string, patch: Partial<Omit<FoodRule, "key" | "updatedAt">>) {
  const prev = await db.foodRules.get(key);
  const next = FoodRule.parse({ favourite: false, days: [], meals: [], note: "", freq: "any", state: "allowed", ...(prev ?? {}), ...patch, key, updatedAt: Date.now() });
  await db.foodRules.put(next);
  return next;
}

export async function clearRule(db: FitGainDB, key: string) {
  await db.foodRules.delete(key);
}

/** Select or deselect every food in a category (writes one rule per food). */
export async function setCategoryFoods(db: FitGainDB, categoryId: string, state: PrefState, foodIds: string[]) {
  const now = Date.now();
  await db.transaction("rw", db.foodRules, async () => {
    for (const id of foodIds) {
      const key = `food:${id}`;
      const prev = await db.foodRules.get(key);
      await db.foodRules.put(FoodRule.parse({ favourite: false, days: [], meals: [], note: "", freq: "any", ...(prev ?? {}), key, state, reason: state === "excluded" ? prev?.reason ?? "dislike" : undefined, updatedAt: now }));
    }
    const ck = `cat:${categoryId}`;
    const prevCat = await db.foodRules.get(ck);
    await db.foodRules.put(FoodRule.parse({ favourite: false, days: [], meals: [], note: "", freq: "any", ...(prevCat ?? {}), key: ck, state, reason: state === "excluded" ? "dislike" : undefined, updatedAt: now }));
  });
}

/* ------------------------------------------------------------------ */
/* Summary                                                             */
/* ------------------------------------------------------------------ */
export interface PrefSummary {
  preset: DietPreset;
  enabledCategories: CategoryDef[];
  preferred: Food[];
  excluded: { food: Food; why: string; mandatory: boolean }[];
  frequency: { label: string; freq: FreqMode; days: number[]; timesPerWeek?: number; meals: MealKind[] }[];
  allergies: Allergen[];
  intolerances: Allergen[];
  restrictions: DietSettings["restrictions"];
}

export function summarize(ctx: DietContext): PrefSummary {
  const foods = [...ctx.foods.values()].filter((f) => f.kind === "ingredient");
  const byCat = new Map<string, Food[]>();
  for (const f of foods) {
    const c = categoryOf(f);
    byCat.set(c, [...(byCat.get(c) ?? []), f]);
  }
  const enabled = [...CATEGORIES, ...ctx.custom.map((x) => categoryDef(x.id, ctx.custom)!)]
    .filter((c) => (byCat.get(c.id) ?? []).some((f) => judge(f, ctx).state !== "excluded"));
  const verdicts = foods.map((f) => ({ f, v: judge(f, ctx) }));
  const frequency: PrefSummary["frequency"] = [];
  for (const r of ctx.rules.values()) {
    if (r.freq === "any" && !r.meals.length) continue;
    const [kind, id] = r.key.split(":");
    const label = kind === "cat" ? categoryDef(id, ctx.custom)?.name ?? id : ctx.foods.get(id)?.name ?? id;
    frequency.push({ label, freq: r.freq, days: r.days, timesPerWeek: r.timesPerWeek, meals: r.meals });
  }
  return {
    preset: ctx.settings.preset,
    enabledCategories: enabled,
    preferred: verdicts.filter((x) => x.v.state === "preferred").map((x) => x.f),
    excluded: verdicts.filter((x) => x.v.state === "excluded" && x.v.reason !== "not_enabled" && x.v.reason !== "diet").map((x) => ({ food: x.f, why: x.v.why, mandatory: x.v.mandatory })),
    frequency,
    allergies: ctx.settings.allergies,
    intolerances: ctx.settings.intolerances,
    restrictions: ctx.settings.restrictions,
  };
}

/** Shortcuts for engines that take plain callbacks. */
export function dietState(ctx: DietContext) {
  const cache = new Map<string, PrefState>();
  return (food: Food): PrefState => {
    let v = cache.get(food.id);
    if (!v) { v = judge(food, ctx).state; cache.set(food.id, v); }
    return v;
  };
}
export function dietAllow(ctx: DietContext) {
  return (food: Food, slot?: MealSlot) => {
    const v = judge(food, ctx);
    return slot ? allowedAt(v, slot) : v.state !== "excluded";
  };
}
