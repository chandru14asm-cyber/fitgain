import type { FitGainDB } from "../db";
import type { MealTemplate, WorkoutPlanDay } from "../types";
import { deriveMealStatus, makeLogItem, materializeDay } from "../mealLog";
import { saveVersion } from "../planner";
import { SLOT_INFO } from "../seed/mealPlan";
import { todayKey, WEEKDAYS } from "../time";
import type { GenDraft } from "./generator";

const ORDER = ["morning", "breakfast", "midmorning", "lunch", "evening", "dinner", "bedtime", "extra"];

/** Turn the first 7 days of a draft into weekly templates (the draft must cover 7 days). */
export function draftToTemplates(draft: GenDraft, current: MealTemplate[]): MealTemplate[] {
  if (draft.days.length < 7) throw new Error("A weekly plan needs 7 days");
  const out: MealTemplate[] = [];
  for (const d of draft.days.slice(0, 7)) {
    for (const m of d.meals) {
      const prev = current.find((t) => t.weekday === d.weekday && t.slot === m.slot);
      out.push({ id: prev?.id ?? `${d.weekday}-${m.slot}`, weekday: d.weekday, slot: m.slot, time: prev?.time ?? m.time, title: prev?.title ?? SLOT_INFO[m.slot].title, items: m.items.map((i) => ({ ...i })), order: ORDER.indexOf(m.slot) });
    }
    // meal times the draft didn't generate keep the current plan
    for (const t of current.filter((x) => x.weekday === d.weekday && !d.meals.some((m) => m.slot === x.slot))) out.push(t);
  }
  return out;
}

/**
 * Replace the weekly plan with an approved 7-day draft. The old plan is saved
 * in plan history first. Meals already logged (history) are not changed.
 */
export async function applyDraftAsWeeklyPlan(db: FitGainDB, draft: GenDraft, reason = "Generated from food preferences") {
  const at = Date.now();
  let changes: string[] = [];
  await db.transaction(async () => {
    const current = await db.mealTemplates.toArray();
    const workout: WorkoutPlanDay[] = await db.workoutPlan.toArray();
    const next = draftToTemplates(draft, current);
    changes = draft.days.slice(0, 7).map((d) => `${WEEKDAYS[d.weekday]}: ${d.meals.map((m) => m.title).join("; ")}`);
    await saveVersion(db, { name: `Before generated plan (${draft.request.start})`, reason: "Saved automatically before applying a generated plan", source: "before_change", mealTemplates: current, workoutPlan: workout, changes: [], at });
    await db.mealTemplates.clear();
    await db.mealTemplates.bulkPut(next);
    await saveVersion(db, { name: `Generated plan from ${draft.request.start}`, reason, source: "recommended", mealTemplates: next, workoutPlan: workout, changes, at: at + 1 });
  });
  return { changes };
}

export interface ApplyDatesResult { replaced: number; added: number; skipped: string[] }

/**
 * Put a draft onto specific dates (one meal, one day, a few days) without
 * changing the weekly plan. Past dates and meals that already have something
 * eaten are left alone.
 */
export async function applyDraftToDates(db: FitGainDB, draft: GenDraft, today = todayKey()): Promise<ApplyDatesResult> {
  const res: ApplyDatesResult = { replaced: 0, added: 0, skipped: [] };
  for (const d of draft.days) {
    if (d.date < today) { res.skipped.push(`${d.date}: past date`); continue; }
    await materializeDay(db, d.date);
    await db.transaction("rw", db.mealLogs, db.foods, async () => {
      const logs = await db.mealLogs.where("date").equals(d.date).toArray();
      for (const m of d.meals) {
        const log = logs.find((l) => l.slot === m.slot);
        const items = [];
        for (const i of m.items) {
          const f = await db.foods.get(i.foodId);
          if (!f) throw new Error(`Food ${i.foodId} no longer exists`);
          items.push(makeLogItem(f, i.qty, i.unit));
        }
        if (log) {
          if (log.items.some((x) => x.status !== "planned")) { res.skipped.push(`${d.date} ${SLOT_INFO[m.slot].title}: already logged`); continue; }
          const before = log.items.map((x) => x.name).join(", ");
          await db.mealLogs.put({ ...log, items, status: deriveMealStatus(items), notes: before ? `Generated; was: ${before}` : log.notes, updatedAt: Date.now() });
          res.replaced++;
        } else {
          await db.mealLogs.add({ id: `meal_gen_${d.date}_${m.slot}_${Date.now().toString(36)}`, date: d.date, key: `gen_${m.slot}`, slot: m.slot, time: m.time, title: SLOT_INFO[m.slot].title, items, status: deriveMealStatus(items), notes: "Generated", source: "extra", updatedAt: Date.now() });
          res.added++;
        }
      }
    });
  }
  return res;
}
