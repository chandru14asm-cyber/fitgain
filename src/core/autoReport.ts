import type { FitGainDB } from "./db";
import { loadRange } from "./dayData";
import { buildWeeklyReport } from "./report";
import { addDays, todayKey, weekStart } from "./time";

/** Generate and store the report for the last completed week (once). */
export async function ensureLastWeekReport(db: FitGainDB) {
  const today = todayKey();
  const ws = addDays(weekStart(today), -7);
  if (await db.weeklyReports.get(ws)) return;
  const profile = await db.profile.get("me");
  if (!profile || profile.startDate > addDays(ws, 6)) return; // app wasn't in use that week
  const data = await loadRange(db, addDays(ws, -7), addDays(ws, 6));
  const ex = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const r = buildWeeklyReport(data, ws, ex, today);
  await db.weeklyReports.put({ id: ws, weekStart: ws, generatedAt: Date.now(), data: r as unknown as Record<string, unknown> });
}
