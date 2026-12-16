import type { FitGainDB } from "../db";
import type { Food } from "../types";
import { CATEGORIES, CATEGORY_GROUPS, GROUP_INFO, categoryDef, categoryOf, type CategoryDef, type CategoryGroup } from "./categories";
import { judge, presetCategoryStates, type DietContext, type Verdict } from "./engine";
import { DietSettings, FoodRule, type DietPreset, type FreqMode, type MealKind, type PrefState } from "./types";

/**
 * Helpers for the Food Preferences screens. Pure logic (no React) so it can be tested.
 *
 * The screen edits a *draft* (settings + rules). Nothing is written until Save,
 * so Cancel leaves everything as it was. The diet engine (engine.ts) is only read.
 */

export type Lang = "en" | "ta";
export const tr = (lang: Lang, en: string, ta: string) => (lang === "ta" ? ta : en);
export const foodName = (f: Pick<Food, "name" | "nameTa">, lang: Lang) => (lang === "ta" && f.nameTa ? f.nameTa : f.name);
export const catName = (c: Pick<CategoryDef, "name" | "nameTa">, lang: Lang) => (lang === "ta" && c.nameTa ? c.nameTa : c.name);

export const WEEKDAYS = [
  ["Sun", "ஞா"], ["Mon", "தி"], ["Tue", "செ"], ["Wed", "பு"], ["Thu", "வி"], ["Fri", "வெ"], ["Sat", "ச"],
] as const;
export const MEAL_LABEL: Record<MealKind, [string, string]> = {
  breakfast: ["Breakfast", "காலை உணவு"], lunch: ["Lunch", "மதிய உணவு"], dinner: ["Dinner", "இரவு உணவு"], snack: ["Snacks", "சிற்றுண்டி"],
};
export const FREQ_LABEL: Record<FreqMode, [string, string]> = {
  any: ["Any", "எப்போதும்"], daily: ["Daily", "தினமும்"], days: ["Chosen days", "தேர்ந்த நாட்கள்"], times: ["Times a week", "வாரத்தில் முறை"], occasionally: ["Occasionally", "எப்போதாவது"], never: ["Never", "ஒருபோதும் இல்லை"],
};
export const STATE_LABEL: Record<PrefState, [string, string]> = {
  preferred: ["Preferred", "விருப்பம்"], allowed: ["Allowed", "அனுமதி"], excluded: ["Excluded", "விலக்கு"],
};

/* ---------------- Draft ---------------- */
export interface Draft {
  settings: DietSettings;
  rules: Map<string, FoodRule>;
}

export function newDraft(ctx: DietContext): Draft {
  return { settings: { ...ctx.settings }, rules: new Map(ctx.rules) };
}
export function draftCtx(base: DietContext, d: Draft): DietContext {
  return { ...base, settings: d.settings, rules: d.rules };
}

function blank(key: string): FoodRule {
  return FoodRule.parse({ key, state: "allowed", favourite: false, freq: "any", days: [], meals: [], note: "", updatedAt: Date.now() });
}

/** Set fields on a rule (creating it if needed). Returns a new rules map. */
export function withRule(rules: Map<string, FoodRule>, key: string, patch: Partial<Omit<FoodRule, "key" | "updatedAt">>): Map<string, FoodRule> {
  const next = new Map(rules);
  next.set(key, FoodRule.parse({ ...(rules.get(key) ?? blank(key)), ...patch, key, updatedAt: Date.now() }));
  return next;
}
export function withoutRule(rules: Map<string, FoodRule>, key: string): Map<string, FoodRule> {
  const next = new Map(rules);
  next.delete(key);
  return next;
}

/** Same result as engine.applyPreset, but on the draft (nothing is written). */
export function draftApplyPreset(base: DietContext, d: Draft, preset: DietPreset): Draft {
  const settings = { ...d.settings, preset, legacyDefaults: false };
  if (preset === "custom") return { settings, rules: d.rules };
  let rules = d.rules;
  for (const [cat, state] of Object.entries(presetCategoryStates(preset, base.custom))) {
    const key = `cat:${cat}`;
    const prev = rules.get(key);
    const group = categoryDef(cat, base.custom)?.group ?? "";
    const freq: FreqMode = preset === "mixed" && state === "allowed" && ["poultry", "fish", "seafood"].includes(group) ? "occasionally" : prev?.freq ?? "any";
    rules = withRule(rules, key, { state, reason: state === "excluded" ? "not_enabled" : undefined, freq: state === "excluded" ? "any" : freq });
  }
  return { settings, rules };
}

/* ---------------- Foods and categories ---------------- */
export function ingredientFoods(ctx: DietContext): Food[] {
  return [...ctx.foods.values()].filter((f) => f.kind === "ingredient").sort((a, b) => a.name.localeCompare(b.name));
}

export interface CategoryBlock { def: CategoryDef; foods: Food[] }
export interface GroupBlock { group: CategoryGroup; name: string; nameTa: string; icon: string; categories: CategoryBlock[] }

export function groupedCategories(ctx: DietContext): GroupBlock[] {
  const byCat = new Map<string, Food[]>();
  for (const f of ingredientFoods(ctx)) {
    const c = categoryOf(f);
    byCat.set(c, [...(byCat.get(c) ?? []), f]);
  }
  const defs = [...CATEGORIES, ...ctx.custom.map((x) => categoryDef(x.id, ctx.custom)!)];
  return CATEGORY_GROUPS.map((g) => ({
    group: g, ...GROUP_INFO[g],
    categories: defs.filter((d) => d.group === g && d.id !== "mixed_dishes").map((def) => ({ def, foods: byCat.get(def.id) ?? [] })).filter((b) => b.foods.length > 0),
  })).filter((g) => g.categories.length > 0);
}

export function matchesQuery(f: Food, q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s) return true;
  return [f.name, f.nameTa, ...(f.aliases ?? []), f.subcategory ?? ""].some((x) => x && x.toLowerCase().includes(s));
}

export type FoodFilter = "all" | "favourites" | "preferred" | "disliked" | "excluded";
export function matchesFilter(v: Verdict, filter: FoodFilter, rule?: FoodRule): boolean {
  switch (filter) {
    case "all": return true;
    case "favourites": return !!rule?.favourite;
    case "preferred": return v.state === "preferred";
    case "disliked": return v.state === "excluded" && !v.mandatory && v.reason === "dislike";
    case "excluded": return v.state === "excluded" && v.reason !== "not_enabled" && v.reason !== "diet";
  }
}

/** Next state when a chip is tapped. Locked (mandatory) foods return null. */
export function nextState(v: Verdict): PrefState | null {
  if (v.mandatory) return null;
  return v.state === "excluded" ? "allowed" : v.state === "allowed" ? "preferred" : "excluded";
}

export function setFoodState(rules: Map<string, FoodRule>, foodId: string, state: PrefState): Map<string, FoodRule> {
  return withRule(rules, `food:${foodId}`, { state, reason: state === "excluded" ? rules.get(`food:${foodId}`)?.reason ?? "dislike" : undefined });
}

/** Select all (state "allowed") or deselect all ("excluded") in a category. Locked foods are left alone. */
export function setCategoryAll(base: DietContext, d: Draft, catId: string, foods: Food[], state: "allowed" | "excluded"): Draft {
  const ctx = draftCtx(base, d);
  let rules = d.rules;
  for (const f of foods) {
    if (judge(f, ctx).mandatory) continue;
    rules = withRule(rules, `food:${f.id}`, { state, reason: state === "excluded" ? "not_enabled" : undefined });
  }
  rules = withRule(rules, `cat:${catId}`, { state, reason: state === "excluded" ? "not_enabled" : undefined });
  return { settings: d.settings, rules };
}

export function categoryCounts(ctx: DietContext, foods: Food[]) {
  let on = 0, locked = 0, preferred = 0;
  for (const f of foods) {
    const v = judge(f, ctx);
    if (v.mandatory) locked++;
    else if (v.state !== "excluded") on++;
    if (v.state === "preferred") preferred++;
  }
  return { on, locked, preferred, total: foods.length };
}

/* ---------------- Saving ---------------- */
const sig = (r: FoodRule) => JSON.stringify({ ...r, updatedAt: 0 });

export interface DraftDiff { settingsChanged: boolean; upserts: FoodRule[]; deletes: string[]; count: number }
export function diffDraft(base: DietContext, d: Draft): DraftDiff {
  const upserts: FoodRule[] = [];
  const deletes: string[] = [];
  for (const [k, r] of d.rules) {
    const prev = base.rules.get(k);
    if (!prev || sig(prev) !== sig(r)) upserts.push(r);
  }
  for (const k of base.rules.keys()) if (!d.rules.has(k)) deletes.push(k);
  const { updatedAt: _a, ...s1 } = base.settings;
  const { updatedAt: _b, ...s2 } = d.settings;
  const settingsChanged = JSON.stringify(s1) !== JSON.stringify(s2);
  return { settingsChanged, upserts, deletes, count: upserts.length + deletes.length + (settingsChanged ? 1 : 0) };
}

/** Write the draft. Returns the diff that was saved (empty diff = nothing written). */
export async function saveDraft(db: FitGainDB, base: DietContext, d: Draft): Promise<DraftDiff> {
  const diff = diffDraft(base, d);
  if (diff.count === 0) return diff;
  const now = Date.now();
  await db.transaction("rw", [db.dietSettings, db.foodRules], async () => {
    if (diff.settingsChanged) {
      const hasAllergy = d.settings.allergies.length + d.settings.intolerances.length > 0;
      await db.dietSettings.put(DietSettings.parse({ ...d.settings, id: "diet", legacyDefaults: false, allergyWarningSeen: d.settings.allergyWarningSeen || hasAllergy, updatedAt: now }));
    }
    for (const r of diff.upserts) await db.foodRules.put(FoodRule.parse({ ...r, updatedAt: now }));
    for (const k of diff.deletes) await db.foodRules.delete(k);
  });
  return diff;
}

/* ---------------- Text ---------------- */
export function freqText(lang: Lang, r: { freq: FreqMode; days: number[]; timesPerWeek?: number; meals: MealKind[] }): string {
  const parts: string[] = [];
  if (r.freq === "days") parts.push(r.days.length ? r.days.map((d) => WEEKDAYS[d][lang === "ta" ? 1 : 0]).join(", ") : tr(lang, "Any day", "எந்த நாளும்"));
  else if (r.freq === "times") parts.push(`${r.timesPerWeek ?? 1}× ${tr(lang, "a week", "வாரத்தில்")}`);
  else if (r.freq !== "any") parts.push(FREQ_LABEL[r.freq][lang === "ta" ? 1 : 0]);
  if (r.meals.length) parts.push(r.meals.map((m) => MEAL_LABEL[m][lang === "ta" ? 1 : 0]).join(" + "));
  return parts.join(" · ");
}

export const CROSS_CONTAMINATION_WARNING: [string, string] = [
  "Ingredient filtering removes foods that list your allergen, but it cannot guarantee protection against cross-contamination (shared utensils, oil, packaging or factories). Always read labels and check with the cook or restaurant.",
  "உணவுப் பொருட்களை வடிகட்டுவது உங்கள் ஒவ்வாமைப் பொருளுள்ள உணவுகளை நீக்கும். ஆனால் பாத்திரம், எண்ணெய், பேக்கிங் அல்லது தொழிற்சாலையில் ஏற்படும் கலப்பிலிருந்து முழுப் பாதுகாப்பு தர முடியாது. எப்போதும் லேபிளைப் படியுங்கள்.",
];
