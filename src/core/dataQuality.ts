import type { FitGainDB, TableName } from "./db";
import type { BodyMeasurement, MealLog, SetLog, WeightRecord, WorkoutSession } from "./types";
import { MEASUREMENT_FIELDS } from "./types";
import type { CorrectionKind, CorrectionRecord } from "./types3";
import { CorrectionRecord as CorrectionSchema } from "./types3";
import { logItemNutrients } from "./nutrition";
import { addDays, uid } from "./time";

/**
 * Finds likely data problems. It never changes anything by itself:
 * each issue offers fixes you must confirm, and every confirmed fix is written
 * to the correction history with the original record, so it can be undone.
 */

export type Op = { type: "delete"; table: TableName; id: string } | { type: "put"; table: TableName; record: { [k: string]: unknown } };
export interface Fix { key: string; label: string; destructive: boolean; ops: Op[] }
export interface Issue {
  id: string;
  kind: CorrectionKind;
  table: TableName;
  recordId: string;
  title: string;
  detail: string;
  /** what the affected record looks like now */
  record: string;
  suggestion: string;
  fixes: Fix[];
}

export const KIND_LABEL: Record<CorrectionKind, string> = {
  duplicate_meal: "Duplicate meal", duplicate_workout: "Duplicate workout", missing_quantity: "Missing food quantity", invalid_serving: "Unusual serving size",
  missing_sets: "Missing exercise sets", unusual_value: "Unusual value", inconsistent_units: "Possible unit mix-up", incomplete_day: "Incomplete day",
};

const mealSig = (m: MealLog) => `${m.date}|${m.slot}|${m.time}|${m.items.map((i) => `${i.foodId}:${i.actualQty}:${i.status}`).sort().join(",")}`;
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
const mealText = (m: MealLog) => `${m.date} ${m.time} ${m.title} (${m.items.length} item${m.items.length === 1 ? "" : "s"})`;

export interface ScanOptions { today: string; days?: number }

export async function scan(db: FitGainDB, opts: ScanOptions): Promise<Issue[]> {
  const { today } = opts;
  const from = addDays(today, -(opts.days ?? 90));
  const [meals, sessions, sets, weights, measurements, sleep, corrections] = await Promise.all([
    db.mealLogs.where("date").between(from, today, true, true).toArray(),
    db.workoutSessions.where("date").between(from, today, true, true).toArray(),
    db.setLogs.where("date").between(from, today, true, true).toArray(),
    db.weights.toArray(), db.measurements.toArray(), db.sleep.toArray(), db.corrections.toArray(),
  ]);
  const dismissed = new Set(corrections.filter((c) => c.action === "dismissed" && !c.undone).map((c) => `${c.kind}:${c.table}:${c.recordId}`));
  const issues: Issue[] = [];
  const add = (i: Omit<Issue, "id">) => { const id = `${i.kind}:${i.table}:${i.recordId}`; if (!dismissed.has(id)) issues.push({ ...i, id }); };

  // Duplicate meals: same day, slot, time and the same foods
  const seen = new Map<string, MealLog>();
  for (const m of [...meals].sort((a, b) => a.updatedAt - b.updatedAt)) {
    if (m.items.length === 0) continue;
    const sig = mealSig(m);
    const first = seen.get(sig);
    if (!first) { seen.set(sig, m); continue; }
    add({
      kind: "duplicate_meal", table: "mealLogs", recordId: m.id, title: "Same meal logged twice",
      detail: `"${m.title}" at ${m.time} on ${m.date} has the same foods and amounts as another entry, so its calories count twice.`,
      record: mealText(m), suggestion: "Remove the newer copy.",
      fixes: [{ key: "delete", label: "Remove the duplicate", destructive: true, ops: [{ type: "delete", table: "mealLogs", id: m.id }] }],
    });
  }

  // Duplicate workouts: same day, same plan title, started within 15 minutes or same exercises
  const sess = sessions.filter((s) => s.status === "completed").sort((a, b) => a.startedAt - b.startedAt);
  const keptS: WorkoutSession[] = [];
  for (const s of sess) {
    const twin = keptS.find((k) => k.date === s.date && k.title === s.title && (Math.abs(k.startedAt - s.startedAt) < 15 * 60_000 || JSON.stringify(k.exercises.map((e) => e.exerciseId)) === JSON.stringify(s.exercises.map((e) => e.exerciseId)) && k.exercises.every((e) => e.status === "pending") && s.exercises.every((e) => e.status === "pending")));
    if (!twin) { keptS.push(s); continue; }
    const own = sets.filter((x) => x.sessionId === s.id);
    add({
      kind: "duplicate_workout", table: "workoutSessions", recordId: s.id, title: "Workout recorded twice",
      detail: `Two completed "${s.title}" sessions on ${s.date} started within minutes of each other.`,
      record: `${s.date} ${s.title}, ${own.length} set${own.length === 1 ? "" : "s"} logged`, suggestion: own.length ? "Remove the later one together with its sets." : "Remove the later one.",
      fixes: [{ key: "delete", label: own.length ? `Remove it and ${own.length} set${own.length === 1 ? "" : "s"}` : "Remove the duplicate", destructive: true,
        ops: [...own.map((x) => ({ type: "delete", table: "setLogs", id: x.id }) as Op), { type: "delete", table: "workoutSessions", id: s.id }] }],
    });
  }

  // Same weigh-in imported twice (e.g. phone and Health sync)
  const wSeen = new Map<string, WeightRecord>();
  for (const w of weights) {
    const k = `${w.date}|${w.time}|${w.kg}`;
    if (wSeen.has(k)) add({
      kind: "duplicate_workout", table: "weights", recordId: w.id, title: "Same weight entered twice",
      detail: `${w.kg} kg at ${w.time} on ${w.date} appears more than once, often after a health sync.`,
      record: `${w.date} ${w.time} ${w.kg} kg`, suggestion: "Remove one copy.",
      fixes: [{ key: "delete", label: "Remove the extra copy", destructive: true, ops: [{ type: "delete", table: "weights", id: w.id }] }],
    });
    else wSeen.set(k, w);
  }

  // Foods eaten but with no amount
  for (const m of meals) for (const it of m.items) {
    if ((it.status === "eaten" || it.status === "partial") && it.actualQty === 0) {
      add({
        kind: "missing_quantity", table: "mealLogs", recordId: `${m.id}#${it.id}`, title: "Eaten food with no amount",
        detail: `${it.name} is marked eaten in "${m.title}" on ${m.date}, but its amount is 0, so it adds no nutrition.`,
        record: `${mealText(m)}: ${it.name} 0 ${it.unit}`,
        suggestion: it.plannedQty > 0 ? `Use the planned amount (${it.plannedQty} ${it.unit}).` : "Mark it as skipped.",
        fixes: [
          ...(it.plannedQty > 0 ? [{ key: "planned", label: `Set to ${it.plannedQty} ${it.unit}`, destructive: false, ops: [{ type: "put", table: "mealLogs", record: { ...m, items: m.items.map((x) => (x.id === it.id ? { ...x, actualQty: x.plannedQty } : x)), updatedAt: Date.now() } } as Op] }] : []),
          { key: "skip", label: "Mark as skipped", destructive: false, ops: [{ type: "put", table: "mealLogs", record: { ...m, items: m.items.map((x) => (x.id === it.id ? { ...x, status: "skipped" } : x)), updatedAt: Date.now() } }] },
        ],
      });
    }
    // very large servings
    const grams = it.actualQty * it.gramsPerUnit;
    if (grams > 1500 || logItemNutrients(it).kcal > 2500) {
      add({
        kind: "invalid_serving", table: "mealLogs", recordId: `${m.id}#${it.id}`, title: "Very large serving",
        detail: `${it.name}: ${it.actualQty} ${it.unit} (about ${Math.round(grams)} g) on ${m.date}. Check the amount or unit.`,
        record: `${mealText(m)}: ${it.name} ${it.actualQty} ${it.unit}`, suggestion: it.plannedQty > 0 && it.plannedQty !== it.actualQty ? `Planned amount was ${it.plannedQty} ${it.unit}.` : "Review it manually and edit the meal if it is wrong.",
        fixes: it.plannedQty > 0 && it.plannedQty < it.actualQty ? [{ key: "planned", label: `Set to ${it.plannedQty} ${it.unit}`, destructive: false, ops: [{ type: "put", table: "mealLogs", record: { ...m, items: m.items.map((x) => (x.id === it.id ? { ...x, actualQty: x.plannedQty } : x)), updatedAt: Date.now() } }] }] : [],
      });
    }
  }

  // Finished strength exercise with no sets
  const setsBySession = new Map<string, SetLog[]>();
  for (const s of sets) setsBySession.set(s.sessionId, [...(setsBySession.get(s.sessionId) ?? []), s]);
  for (const s of sessions) {
    if (s.status !== "completed" || s.type !== "strength") continue;
    for (const [i, e] of s.exercises.entries()) {
      if (e.block !== "main" || e.status !== "done") continue;
      if (!(setsBySession.get(s.id) ?? []).some((x) => x.exerciseId === e.exerciseId)) {
        add({
          kind: "missing_sets", table: "workoutSessions", recordId: `${s.id}#${i}`, title: "Exercise marked done without sets",
          detail: `${e.name} was marked done in "${s.title}" on ${s.date} but no sets were logged, so it adds nothing to volume or strength charts.`,
          record: `${s.date} ${s.title}: ${e.name}`, suggestion: "Add the sets from the workout screen if you remember them, or mark it skipped.",
          fixes: [{ key: "skip", label: "Mark as skipped", destructive: false, ops: [{ type: "put", table: "workoutSessions", record: { ...s, exercises: s.exercises.map((x, j) => (j === i ? { ...x, status: "skipped" } : x)) } }] }],
        });
      }
    }
  }

  // Weights that are clearly out of line or in pounds
  const wsorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  if (wsorted.length >= 4) {
    for (const w of wsorted) {
      const others = wsorted.filter((x) => x.id !== w.id).map((x) => x.kg);
      const med = median(others);
      const lbs = w.kg / 2.20462;
      if (w.kg > med * 1.6 && Math.abs(lbs - med) / med < 0.2) {
        add({
          kind: "inconsistent_units", table: "weights", recordId: w.id, title: "Weight looks like pounds",
          detail: `${w.kg} kg on ${w.date} is far above your usual ${med.toFixed(1)} kg. In pounds that would be ${lbs.toFixed(1)} kg.`,
          record: `${w.date} ${w.kg} kg`, suggestion: `Convert to ${lbs.toFixed(1)} kg.`,
          fixes: [{ key: "lbs", label: `Change to ${lbs.toFixed(1)} kg`, destructive: false, ops: [{ type: "put", table: "weights", record: { ...w, kg: Math.round(lbs * 10) / 10, note: `${w.note} (was ${w.kg}, converted from lb)`.trim() } }] },
            { key: "delete", label: "Remove this weigh-in", destructive: true, ops: [{ type: "delete", table: "weights", id: w.id }] }],
        });
      } else if (Math.abs(w.kg - med) > Math.max(8, med * 0.15)) {
        add({
          kind: "unusual_value", table: "weights", recordId: w.id, title: "Unusual weight",
          detail: `${w.kg} kg on ${w.date} is far from your usual ${med.toFixed(1)} kg. It could be correct, but it is worth a look.`,
          record: `${w.date} ${w.time} ${w.kg} kg`, suggestion: "Edit it under Progress if it was a typo, or keep it.",
          fixes: [{ key: "delete", label: "Remove this weigh-in", destructive: true, ops: [{ type: "delete", table: "weights", id: w.id }] }],
        });
      }
    }
  }

  // Body measurements in inches
  for (const [field, label] of MEASUREMENT_FIELDS) {
    const rows = measurements.filter((m) => m[field] !== null) as (BodyMeasurement & Record<typeof field, number>)[];
    if (rows.length < 3) continue;
    for (const m of rows) {
      const med = median(rows.filter((x) => x.id !== m.id).map((x) => x[field]));
      if (m[field] < med * 0.6 && Math.abs(m[field] * 2.54 - med) / med < 0.2) {
        const cm = Math.round(m[field] * 2.54 * 10) / 10;
        add({
          kind: "inconsistent_units", table: "measurements", recordId: `${m.id}#${field}`, title: `${label} looks like inches`,
          detail: `${label} ${m[field]} on ${m.date} is far below your usual ${med.toFixed(1)} cm. In inches that would be ${cm} cm.`,
          record: `${m.date} ${label} ${m[field]} cm`, suggestion: `Convert to ${cm} cm.`,
          fixes: [{ key: "inch", label: `Change to ${cm} cm`, destructive: false, ops: [{ type: "put", table: "measurements", record: { ...m, [field]: cm } }] }],
        });
      }
    }
  }

  // Sleep that cannot be right
  for (const s of sleep) {
    if (s.date >= from && (s.minutes < 120 || s.minutes > 840)) {
      add({
        kind: "unusual_value", table: "sleep", recordId: s.id, title: "Unusual sleep length",
        detail: `${(s.minutes / 60).toFixed(1)} hours of sleep on ${s.date} (${s.bedtime} to ${s.wake}). Check the times.`,
        record: `${s.date} ${s.bedtime} to ${s.wake}`, suggestion: "Edit the bedtime or wake time on the Sleep screen, or keep it.",
        fixes: [],
      });
    }
  }

  // Past days where nothing was ever marked
  const byDay = new Map<string, MealLog[]>();
  for (const m of meals) if (m.date < today) byDay.set(m.date, [...(byDay.get(m.date) ?? []), m]);
  for (const [date, ms] of byDay) {
    if (ms.length >= 3 && ms.every((m) => m.status === "upcoming")) {
      add({
        kind: "incomplete_day", table: "mealLogs", recordId: date, title: "Day with nothing logged",
        detail: `${date}: ${ms.length} planned meals were never marked as eaten or skipped.`,
        record: `${date}, ${ms.length} meals still "upcoming"`, suggestion: "If you didn't track that day, mark it skipped so charts don't treat it as unknown. If you ate, open the day and log it.",
        fixes: [{ key: "skip", label: "Mark all as skipped", destructive: false, ops: ms.map((m) => ({ type: "put", table: "mealLogs", record: { ...m, status: "skipped", items: m.items.map((x) => ({ ...x, status: "skipped" })), updatedAt: Date.now() } }) as Op) }],
      });
    }
  }
  return issues.sort((a, b) => a.kind.localeCompare(b.kind) || a.record.localeCompare(b.record));
}

type Entry = { table: string; id: string; record: unknown };
const pkOf = (table: TableName, rec: Record<string, unknown>) => String(rec[table === "inventory" || table === "prices" ? "foodId" : "id"]);

/** Applies a confirmed fix. The original records are saved in the correction history. */
export async function applyFix(db: FitGainDB, issue: Issue, fixKey: string): Promise<CorrectionRecord> {
  const fix = issue.fixes.find((f) => f.key === fixKey);
  if (!fix) throw new Error("That fix is no longer available");
  const before: Entry[] = [], after: Entry[] = [];
  const rec = CorrectionSchema.parse({
    id: uid("cor"), createdAt: Date.now(), kind: issue.kind, action: fix.ops.every((o) => o.type === "delete") ? "deleted" : "edited",
    table: issue.table, recordId: issue.recordId, description: `${issue.title}: ${fix.label}. ${issue.record}`, before: null, after: null, undone: false,
  });
  await db.transaction(async () => {
    for (const op of fix.ops) {
      const t = db.table(op.table);
      if (op.type === "delete") {
        const old = await t.get(op.id);
        if (old === undefined) continue; // already gone, nothing to change
        before.push({ table: op.table, id: op.id, record: old });
        await t.delete(op.id);
        after.push({ table: op.table, id: op.id, record: null });
      } else {
        const id = pkOf(op.table, op.record);
        before.push({ table: op.table, id, record: (await t.get(id)) ?? null });
        await t.put(op.record);
        after.push({ table: op.table, id, record: op.record });
      }
    }
    if (before.length === 0) throw new Error("This record has already been changed. Rescan to refresh the list.");
    await db.corrections.put({ ...rec, before, after });
  });
  return { ...rec, before, after };
}

/** "Not a problem": hides the issue from now on. Nothing in your data changes. */
export async function dismissIssue(db: FitGainDB, issue: Issue): Promise<CorrectionRecord> {
  const rec = CorrectionSchema.parse({ id: uid("cor"), createdAt: Date.now(), kind: issue.kind, action: "dismissed", table: issue.table, recordId: issue.recordId, description: `Kept as is: ${issue.title}. ${issue.record}`, before: null, after: null, undone: false });
  await db.corrections.put(rec);
  return rec;
}

export async function undoCorrection(db: FitGainDB, id: string): Promise<void> {
  const c = await db.corrections.get(id);
  if (!c) throw new Error("Correction not found");
  if (c.undone) throw new Error("Already undone");
  await db.transaction(async () => {
    for (const e of ((c.before as Entry[] | null) ?? []).slice().reverse()) {
      const t = db.table(e.table as TableName);
      if (e.record === null) await t.delete(e.id); else await t.put(e.record);
    }
    await db.corrections.put({ ...c, undone: true });
  });
}
