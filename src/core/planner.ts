/**
 * Automatic weekly planning engine.
 *
 * Builds a *draft* for next week from your current plan and data: meals,
 * workouts (with any active mode), prep calendar, grocery list and estimated
 * expense, reminder times and objectives. It only ever suggests small
 * additions for days that fall short of protein/calories; it never removes or
 * reduces food. Nothing changes until you approve, and approving saves the old
 * and new plan to version history first.
 */
import { loadGoalFocus } from "./personal/goalFocus";
import { dietAllow, loadDietContext } from "./diet/engine";
import type { FitGainDB } from "./db";
import type { Food, MealTemplate, PlanVersion, WorkoutPlanDay } from "./types";
import { analysePlanDay } from "./planAnalysis";
import { targetsFor, loadRange } from "./dayData";
import { scheduleRange, choiceLabel } from "./schedule";
import { weeklyPlanCost, inr } from "./planCost";
import { buildPrepTasks, type PrepTask } from "./prep";
import { buildGroceryList, foodCost } from "./grocery";
import { templateNeeds } from "./planCost";
import { scoreRange, weeklyImprovementTips } from "./consistency";
import { modesBetween, MODE_INFO } from "./modes";
import { addDays, formatTime12, timeToMinutes, todayKey, uid, weekday, weekStart, WEEKDAYS } from "./time";
import { formatQty, gramsPerUnit } from "./nutrition";

export interface Suggestion {
  id: string;
  weekday: number;
  templateId: string;
  mealTitle: string;
  foodId: string;
  qty: number;
  unit: MealTemplate["items"][number]["unit"];
  label: string;
  kcal: number;
  protein: number;
  reason: string;
  /** approx cost from stored prices, null if unpriced */
  cost: number | null;
}

export interface WeekDraft {
  weekStart: string;
  days: { date: string; weekday: number; kcal: number; protein: number; workout: string; changedByMode: boolean; meals: { title: string; time: string }[] }[];
  suggestions: Suggestion[];
  costNow: number;
  costWithAll: number;
  usesEstimates: boolean;
  grocery: { name: string; qty: string }[];
  prep: PrepTask[];
  reminders: string[];
  objectives: string[];
  notes: string[];
}

function targetTemplate(templates: MealTemplate[], wd: number): MealTemplate | undefined {
  const day = templates.filter((t) => t.weekday === wd).sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
  return day.find((t) => t.slot === "evening") ?? day.find((t) => t.slot === "midmorning") ?? day[day.length - 1];
}

export async function draftNextWeek(db: FitGainDB, today = todayKey()): Promise<WeekDraft> {
  const ws = addDays(weekStart(today), 7);
  const [templates, foodsA, recipesA, pricesA, inventoryA, allTargets] = await Promise.all([
    db.mealTemplates.toArray(), db.foods.toArray(), db.recipes.toArray(), db.prices.toArray(), db.inventory.toArray(), db.targets.toArray(),
  ]);
  const foods = new Map(foodsA.map((f) => [f.id, f]));
  const recipes = new Map(recipesA.map((r) => [r.id, r]));
  const prices = new Map(pricesA.map((p) => [p.foodId, p]));
  const allow = dietAllow(await loadDietContext(db));
  const t = targetsFor(allTargets, ws);
  const schedule = await scheduleRange(db, ws, 7);
  const explicit = new Set((await db.meta.where("key").between(`wday:${ws}`, `wday:${addDays(ws, 6)}￿`, true, true).toArray()).map((m) => m.key.slice(5)));

  const suggestions: Suggestion[] = [];
  const days: WeekDraft["days"] = [];
  for (const s of schedule) {
    const wd = weekday(s.date);
    const a = analysePlanDay(wd, templates, foods, t, allow);
    const tt = targetTemplate(templates, wd);
    if (tt) for (const add of a.additions) {
      suggestions.push({
        id: `${wd}:${add.foodId}`, weekday: wd, templateId: tt.id, mealTitle: tt.title, foodId: add.foodId, qty: add.qty, unit: add.unit, label: add.label,
        kcal: Math.round(add.n.kcal), protein: Math.round(add.n.protein * 10) / 10,
        cost: (() => { const f = foods.get(add.foodId); return f ? foodCost(f, add.qty * (gramsPerUnit(f, add.unit) ?? 0), foods, recipes, prices) : null; })(),
        reason: a.proteinStatus === "below" ? `${WEEKDAYS[wd]} is ${Math.round(t.protein - a.totals.protein)} g short of ${t.protein} g protein` : `${WEEKDAYS[wd]} is ${Math.round(t.kcal - a.totals.kcal)} kcal under ${t.kcal}`,
      });
    }
    days.push({
      date: s.date, weekday: wd, kcal: Math.round(a.totals.kcal), protein: Math.round(a.totals.protein), workout: s.plan ? choiceLabel(s.plan.type) : "—",
      changedByMode: s.changed && !explicit.has(s.date),
      meals: templates.filter((x) => x.weekday === wd).sort((x, y) => timeToMinutes(x.time) - timeToMinutes(y.time)).map((x) => ({ title: x.title, time: x.time })),
    });
  }

  const inventory = new Map(inventoryA.map((i) => [i.foodId, i]));
  const now = weeklyPlanCost(templates, foods, recipes, prices, inventory);
  const withAll = weeklyPlanCost(applySuggestions(templates, suggestions), foods, recipes, prices, inventory);
  const needs = templates.flatMap((x) => templateNeeds(x, foods, recipes));
  const grocery = buildGroceryList(needs, foods, prices, inventory, { useInventory: true }).filter((r) => r.toBuy > 0)
    .map((r) => ({ name: r.name, qty: `${r.toBuy} ${r.unit === "piece" ? "pcs" : r.unit}` }));

  const reminders = await db.reminders.toArray();
  const strengthDays = schedule.filter((s) => s.plan?.type === "strength").length;
  const workoutRem = reminders.find((r) => r.kind === "workout" && r.enabled);
  const reminderLines = [
    `Meal reminders follow your meal times (${[...new Set(templates.map((x) => x.time))].sort().slice(0, 4).map(formatTime12).join(", ")}…) and stop once a meal is logged.`,
    workoutRem ? `Workout reminder at ${formatTime12(workoutRem.time)} on ${strengthDays} strength day${strengthDays === 1 ? "" : "s"}; none on rest or recovery days.` : "Workout reminders are off.",
  ];

  // objectives from targets + last week's weak spots
  const last = await loadRange(db, addDays(ws, -7), addDays(ws, -1));
  const tips = weeklyImprovementTips(scoreRange(last, addDays(ws, -1)).filter((x) => x.logged));
  const objectives = [
    `Eat about ${t.kcal} kcal and ${t.protein} g protein a day`,
    `Drink ${(t.waterMl / 1000).toFixed(1)} L water a day`,
    `${strengthDays} strength workout${strengthDays === 1 ? "" : "s"} (target ${t.strengthDaysPerWeek})`,
    ...(t.weeklyGainMaxG > 0 ? [`Weigh in at least 3 mornings; aim for +${t.weeklyGainMinG}–${t.weeklyGainMaxG} g on the 7-day average`] : (await loadGoalFocus(db)).weight ? ["Weigh in a few mornings to follow the trend"] : []),
    `Sleep about ${t.sleepHours} hours`,
    ...tips.slice(0, 2),
  ];

  const notes: string[] = [];
  const modes = await modesBetween(db, ws, addDays(ws, 6));
  for (const m of modes) notes.push(`${MODE_INFO[m.kind].label} mode covers ${m.start} to ${m.end}. Workouts on those days are adjusted; meals are not reduced.`);
  if (strengthDays < t.strengthDaysPerWeek) notes.push(`Only ${strengthDays} strength day${strengthDays === 1 ? "" : "s"} are scheduled, below your target of ${t.strengthDaysPerWeek}. Change a day on the Workout tab if you want another.`);
  if (now.usesEstimates) notes.push("Grocery cost uses starting price estimates until you enter your own prices.");

  return {
    weekStart: ws, days, suggestions, costNow: now.shopCost, costWithAll: withAll.shopCost, usesEstimates: now.usesEstimates,
    grocery, prep: buildPrepTasks(ws, 7, templates, foods, recipes), reminders: reminderLines, objectives, notes,
  };
}

export function applySuggestions(templates: MealTemplate[], picked: Suggestion[]): MealTemplate[] {
  const out = templates.map((t) => ({ ...t, items: [...t.items] }));
  for (const s of picked) {
    const t = out.find((x) => x.id === s.templateId);
    if (!t) continue;
    const same = t.items.find((i) => i.foodId === s.foodId && i.unit === s.unit);
    if (same) same.qty += s.qty;
    else t.items.push({ foodId: s.foodId, qty: s.qty, unit: s.unit });
  }
  return out;
}

export function describeSuggestion(s: Suggestion, foods: Map<string, Food>) {
  return `${WEEKDAYS[s.weekday]}, ${s.mealTitle}: add ${foods.get(s.foodId)?.name ?? s.label} ${formatQty(s.qty, s.unit)} (+${s.kcal} kcal, +${s.protein} g protein)`;
}

/** Saves a version of the current plan. Versions are only ever added. */
export async function saveVersion(db: FitGainDB, v: Omit<PlanVersion, "id" | "createdAt" | "archived"> & { at?: number }): Promise<PlanVersion> {
  const rec: PlanVersion = { id: uid("pv"), createdAt: v.at ?? Date.now(), name: v.name, reason: v.reason, source: v.source, mealTemplates: v.mealTemplates, workoutPlan: v.workoutPlan, changes: v.changes, archived: false };
  await db.planVersions.add(rec);
  return rec;
}

/**
 * Approve a draft with the suggestions you picked. Saves "before" and "after"
 * versions, then updates the weekly meal templates in one transaction. Past
 * meal logs are never touched (they keep their own copies).
 */
export async function approveWeek(db: FitGainDB, draft: WeekDraft, pickedIds: string[]): Promise<{ changes: string[] }> {
  const foods = new Map((await db.foods.toArray()).map((f) => [f.id, f]));
  const picked = draft.suggestions.filter((s) => pickedIds.includes(s.id));
  const changes = picked.map((s) => describeSuggestion(s, foods));
  await db.transaction(async () => {
    const templates = await db.mealTemplates.toArray();
    const workout: WorkoutPlanDay[] = await db.workoutPlan.toArray();
    const at = Date.now();
    if (picked.length) {
      await saveVersion(db, { name: `Before week of ${draft.weekStart}`, reason: "Saved automatically before approving the weekly plan", source: "before_change", mealTemplates: templates, workoutPlan: workout, changes: [], at });
      const next = applySuggestions(templates, picked);
      for (const t of next) {
        const prev = templates.find((x) => x.id === t.id)!;
        if (JSON.stringify(prev.items) !== JSON.stringify(t.items)) await db.mealTemplates.put(t);
      }
      await saveVersion(db, { name: `Week of ${draft.weekStart}`, reason: "Approved from the weekly planner", source: "weekly_planner", mealTemplates: next, workoutPlan: workout, changes, at: at + 1 });
    }
    const [recipes, prices, inventory] = await Promise.all([db.recipes.toArray(), db.prices.toArray(), db.inventory.toArray()]);
    const cost = weeklyPlanCost(applySuggestions(templates, picked), foods, new Map(recipes.map((r) => [r.id, r])), new Map(prices.map((p) => [p.foodId, p])), new Map(inventory.map((i) => [i.foodId, i])));
    await db.meta.put({ key: `weekApproved:${draft.weekStart}`, value: { at, changes, costEstimate: Math.round(cost.shopCost) } });
  });
  return { changes };
}

export async function weekApproval(db: FitGainDB, ws: string) {
  return (await db.meta.get(`weekApproved:${ws}`))?.value as { at: number; changes: string[]; costEstimate: number } | undefined;
}

export { inr };
