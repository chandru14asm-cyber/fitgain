import type { FitGainDB } from "./db";
import type { Exercise, Food, MealTemplate, PlanVersion as PV, PriceEntry, Recipe, WorkoutPlanDay } from "./types";
import { PlanVersion } from "./types";
import { nutrientsFor } from "./nutrition";
import { weeklyPlanCost } from "./planCost";
import { uid, WEEKDAYS_SHORT } from "./time";

/**
 * Plan version history. Versions are only ever ADDED. Restoring a version first
 * saves what you have now, then swaps the plan tables. Your meal logs, workout
 * sessions and sets are never touched, so history stays exactly as it was.
 */

export interface PlanSnapshot { mealTemplates: MealTemplate[] | null; workoutPlan: WorkoutPlanDay[] | null }

export async function currentSnapshot(db: FitGainDB): Promise<{ mealTemplates: MealTemplate[]; workoutPlan: WorkoutPlanDay[] }> {
  const [t, w] = await Promise.all([db.mealTemplates.toArray(), db.workoutPlan.toArray()]);
  return {
    mealTemplates: t.sort((a, b) => a.weekday - b.weekday || a.order - b.order),
    workoutPlan: w.sort((a, b) => a.weekday - b.weekday),
  };
}

/** JSON with sorted keys, so the same plan always compares equal whatever order the keys were saved in. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

const norm = (s: PlanSnapshot) => stable([
  (s.mealTemplates ?? []).slice().sort((a, b) => a.id.localeCompare(b.id)),
  (s.workoutPlan ?? []).slice().sort((a, b) => a.weekday - b.weekday),
]);

export const sameSnapshot = (a: PlanSnapshot, b: PlanSnapshot) => norm(a) === norm(b);

export async function listVersions(db: FitGainDB): Promise<PV[]> {
  return (await db.planVersions.toArray()).sort((a, b) => b.createdAt - a.createdAt);
}

const foodName = (foods: Map<string, Food>, id: string) => foods.get(id)?.name ?? id;

/** Short human-readable list of what differs between two plans (used when saving a version). */
export function describeChanges(from: PlanSnapshot, to: PlanSnapshot, foods: Map<string, Food>, exercises: Map<string, Exercise>): string[] {
  const out: string[] = [];
  const md = diffMeals(from.mealTemplates ?? [], to.mealTemplates ?? [], foods);
  for (const m of md) out.push(`${WEEKDAYS_SHORT[m.weekday]} ${m.title}: ${m.summary}`);
  const wd = diffWorkouts(from.workoutPlan ?? [], to.workoutPlan ?? [], exercises);
  for (const w of wd) out.push(`${WEEKDAYS_SHORT[w.weekday]} workout: ${w.summary}`);
  return out.slice(0, 60);
}

export interface SaveVersionInput {
  name?: string;
  reason?: string;
  source?: PV["source"];
  /** compare against this to fill `changes`; defaults to the newest saved version */
  against?: PlanSnapshot | null;
}

export async function saveVersion(db: FitGainDB, input: SaveVersionInput = {}): Promise<PV> {
  const snap = await currentSnapshot(db);
  const versions = await listVersions(db);
  const prev = input.against === undefined ? versions[0] ?? null : input.against;
  const [foods, exercises] = await Promise.all([db.foods.toArray(), db.exercises.toArray()]);
  const changes = prev ? describeChanges(prev, snap, new Map(foods.map((f) => [f.id, f])), new Map(exercises.map((e) => [e.id, e]))) : ["First saved copy"];
  const now = Date.now();
  const rec = PlanVersion.parse({
    id: uid("pv"), createdAt: now,
    name: (input.name?.trim() || `Plan ${new Date(now).toISOString().slice(0, 10)}`).slice(0, 80),
    reason: (input.reason ?? "").slice(0, 300),
    source: input.source ?? "manual",
    mealTemplates: snap.mealTemplates, workoutPlan: snap.workoutPlan,
    changes, archived: false,
  });
  await db.planVersions.put(rec);
  return rec;
}

/** Saves the starting plan once, so there is always something to go back to. */
export async function ensureBaselineVersion(db: FitGainDB): Promise<PV | null> {
  if ((await db.planVersions.count()) > 0) return null;
  return saveVersion(db, { name: "Original plan", reason: "Saved automatically before any change", source: "before_change", against: null });
}

/** True when the plan in use differs from the newest saved version. */
export async function hasUnsavedChanges(db: FitGainDB): Promise<boolean> {
  const latest = (await listVersions(db))[0];
  if (!latest) return false;
  return !sameSnapshot(latest, await currentSnapshot(db));
}

export async function renameVersion(db: FitGainDB, id: string, name: string, reason?: string) {
  const v = await db.planVersions.get(id);
  if (!v) throw new Error("Version not found");
  if (!name.trim()) throw new Error("Give the version a name");
  await db.planVersions.put({ ...v, name: name.trim().slice(0, 80), reason: reason !== undefined ? reason.slice(0, 300) : v.reason });
}

export async function archiveVersion(db: FitGainDB, id: string, archived: boolean) {
  const v = await db.planVersions.get(id);
  if (!v) throw new Error("Version not found");
  await db.planVersions.put({ ...v, archived });
}

export async function duplicateVersion(db: FitGainDB, id: string): Promise<PV> {
  const v = await db.planVersions.get(id);
  if (!v) throw new Error("Version not found");
  const copy = PlanVersion.parse({ ...v, id: uid("pv"), createdAt: Date.now(), name: `${v.name} (copy)`.slice(0, 80), source: "manual", changes: [`Copy of "${v.name}"`], archived: false });
  await db.planVersions.put(copy);
  return copy;
}

export interface RestoreResult { savedBefore: PV; restored: PV }

/** Safe restore: saves the current plan first (so nothing is lost), then applies the chosen version. */
export async function restoreVersion(db: FitGainDB, id: string, reason = ""): Promise<RestoreResult> {
  const v = await db.planVersions.get(id);
  if (!v) throw new Error("Version not found");
  const cur = await currentSnapshot(db);
  let savedBefore: PV | null = null;
  const latest = (await listVersions(db))[0];
  await db.transaction(async () => {
    if (!latest || !sameSnapshot(latest, cur)) {
      savedBefore = await saveVersion(db, { name: `Before restoring "${v.name}"`.slice(0, 80), reason: reason || "Saved automatically before restoring an older version", source: "before_change" });
    }
    if (v.mealTemplates) {
      await db.mealTemplates.clear();
      await db.mealTemplates.bulkPut(v.mealTemplates);
    }
    if (v.workoutPlan) {
      await db.workoutPlan.clear();
      await db.workoutPlan.bulkPut(v.workoutPlan);
    }
  });
  return { savedBefore: savedBefore ?? (latest as PV), restored: v };
}

/* ---------------- Comparison ---------------- */

export interface MealDiff { weekday: number; title: string; kind: "added" | "removed" | "changed"; summary: string }

const itemKey = (i: { foodId: string }) => i.foodId;

export function diffMeals(a: MealTemplate[], b: MealTemplate[], foods: Map<string, Food>): MealDiff[] {
  const out: MealDiff[] = [];
  const am = new Map(a.map((t) => [t.id, t])), bm = new Map(b.map((t) => [t.id, t]));
  for (const [id, t] of bm) {
    const o = am.get(id);
    if (!o) { out.push({ weekday: t.weekday, title: t.title, kind: "added", summary: "meal added" }); continue; }
    const bits: string[] = [];
    if (o.time !== t.time) bits.push(`time ${o.time} to ${t.time}`);
    const oi = new Map(o.items.map((i) => [itemKey(i), i])), ni = new Map(t.items.map((i) => [itemKey(i), i]));
    for (const [k, i] of ni) {
      const p = oi.get(k);
      if (!p) bits.push(`+ ${foodName(foods, k)}`);
      else if (p.qty !== i.qty || p.unit !== i.unit) bits.push(`${foodName(foods, k)} ${p.qty} to ${i.qty} ${i.unit}`);
    }
    for (const k of oi.keys()) if (!ni.has(k)) bits.push(`- ${foodName(foods, k)}`);
    if (bits.length) out.push({ weekday: t.weekday, title: t.title, kind: "changed", summary: bits.join(", ") });
  }
  for (const [id, t] of am) if (!bm.has(id)) out.push({ weekday: t.weekday, title: t.title, kind: "removed", summary: "meal removed" });
  return out.sort((x, y) => x.weekday - y.weekday);
}

export interface WorkoutDiff { weekday: number; kind: "added" | "removed" | "changed"; summary: string }

const allEx = (d: WorkoutPlanDay) => [...d.warmup, ...d.main, ...d.cooldown];

export function diffWorkouts(a: WorkoutPlanDay[], b: WorkoutPlanDay[], exercises: Map<string, Exercise>): WorkoutDiff[] {
  const out: WorkoutDiff[] = [];
  const nm = (id: string) => exercises.get(id)?.name ?? id;
  const am = new Map(a.map((d) => [d.weekday, d])), bm = new Map(b.map((d) => [d.weekday, d]));
  for (let wd = 0; wd < 7; wd++) {
    const o = am.get(wd), n = bm.get(wd);
    if (!o && !n) continue;
    if (!o) { out.push({ weekday: wd, kind: "added", summary: `${n!.title} added` }); continue; }
    if (!n) { out.push({ weekday: wd, kind: "removed", summary: `${o.title} removed` }); continue; }
    const bits: string[] = [];
    if (o.type !== n.type) bits.push(`${o.type.replace("_", " ")} to ${n.type.replace("_", " ")}`);
    const oe = new Map(allEx(o).map((e) => [e.exerciseId, e])), ne = new Map(allEx(n).map((e) => [e.exerciseId, e]));
    for (const [id, e] of ne) {
      const p = oe.get(id);
      if (!p) bits.push(`+ ${nm(id)}`);
      else if (p.sets !== e.sets || p.min !== e.min || p.max !== e.max) bits.push(`${nm(id)} ${p.sets}x${p.min}-${p.max} to ${e.sets}x${e.min}-${e.max}`);
    }
    for (const id of oe.keys()) if (!ne.has(id)) bits.push(`- ${nm(id)}`);
    if (bits.length) out.push({ weekday: wd, kind: "changed", summary: bits.join(", ") });
  }
  return out;
}

/** Planned working sets per week, main block only. A number from the plan, not a measure of effort. */
export function plannedWeeklySets(plan: WorkoutPlanDay[]): number {
  return plan.reduce((a, d) => a + d.main.reduce((s, e) => s + e.sets, 0), 0);
}

export function plannedNutritionPerDay(templates: MealTemplate[], foods: Map<string, Food>) {
  const tot = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };
  for (const t of templates) for (const it of t.items) {
    const f = foods.get(it.foodId);
    if (!f) continue;
    const n = nutrientsFor(f, it.qty, it.unit);
    tot.kcal += n.kcal; tot.protein += n.protein; tot.carbs += n.carbs; tot.fat += n.fat; tot.fibre += n.fibre;
  }
  return { kcal: Math.round(tot.kcal / 7), protein: Math.round(tot.protein / 7), carbs: Math.round(tot.carbs / 7), fat: Math.round(tot.fat / 7), fibre: Math.round(tot.fibre / 7) };
}

export interface Comparison {
  meals: MealDiff[];
  workouts: WorkoutDiff[];
  nutrition: { a: ReturnType<typeof plannedNutritionPerDay>; b: ReturnType<typeof plannedNutritionPerDay> } | null;
  sets: { a: number; b: number } | null;
  cost: { a: number; b: number; unpricedA: number; unpricedB: number } | null;
}

export interface CompareCtx { foods: Food[]; recipes: Recipe[]; prices: PriceEntry[]; exercises: Exercise[] }

export function comparePlans(a: PlanSnapshot, b: PlanSnapshot, ctx: CompareCtx): Comparison {
  const foods = new Map(ctx.foods.map((f) => [f.id, f]));
  const recipes = new Map(ctx.recipes.map((r) => [r.id, r]));
  const prices = new Map(ctx.prices.map((p) => [p.foodId, p]));
  const ex = new Map(ctx.exercises.map((e) => [e.id, e]));
  const haveMeals = a.mealTemplates && b.mealTemplates;
  const haveWork = a.workoutPlan && b.workoutPlan;
  const ca = haveMeals ? weeklyPlanCost(a.mealTemplates!, foods, recipes, prices) : null;
  const cb = haveMeals ? weeklyPlanCost(b.mealTemplates!, foods, recipes, prices) : null;
  return {
    meals: haveMeals ? diffMeals(a.mealTemplates!, b.mealTemplates!, foods) : [],
    workouts: haveWork ? diffWorkouts(a.workoutPlan!, b.workoutPlan!, ex) : [],
    nutrition: haveMeals ? { a: plannedNutritionPerDay(a.mealTemplates!, foods), b: plannedNutritionPerDay(b.mealTemplates!, foods) } : null,
    sets: haveWork ? { a: plannedWeeklySets(a.workoutPlan!), b: plannedWeeklySets(b.workoutPlan!) } : null,
    cost: ca && cb ? { a: ca.shopCost, b: cb.shopCost, unpricedA: ca.unpriced.length, unpricedB: cb.unpriced.length } : null,
  };
}

/** Compare how you actually did (weight, adherence) across two plan periods. */
export async function periodStats(db: FitGainDB, from: string, to: string) {
  const [weights, meals, sessions] = await Promise.all([
    db.weights.where("date").between(from, to, true, true).sortBy("date"),
    db.mealLogs.where("date").between(from, to, true, true).toArray(),
    db.workoutSessions.where("date").between(from, to, true, true).toArray(),
  ]);
  const done = meals.filter((m) => m.status === "completed" || m.status === "replaced").length;
  return {
    weightStart: weights[0]?.kg ?? null, weightEnd: weights.length ? weights[weights.length - 1].kg : null,
    mealsPlanned: meals.length, mealsDone: done,
    workoutsDone: sessions.filter((s) => s.status === "completed").length,
  };
}
