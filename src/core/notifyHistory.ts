import type { FitGainDB } from "./db";
import type { NotifCategory, NotificationEntry } from "./types";
import type { PlannedNotif } from "./notifyPlan";
import { addDays, uid } from "./time";
import { getDayMeals, isMaterialized, previewDay } from "./mealLog";
import { scheduleRange } from "./schedule";
import { targetsFor } from "./dayData";
import { mealPlannedNutrients } from "./mealLog";
import type { DayFacts } from "./notifyPlan";

/* ------------------------------------------------------------------ */
/* Notification centre history (SQLite, on the phone only)            */
/* ------------------------------------------------------------------ */
export async function addNotification(db: FitGainDB, e: Omit<NotificationEntry, "id" | "createdAt" | "read" | "body" | "url"> & Partial<Pick<NotificationEntry, "id" | "createdAt" | "read" | "body" | "url">>): Promise<NotificationEntry> {
  const entry: NotificationEntry = { id: e.id ?? uid("nt"), createdAt: e.createdAt ?? Date.now(), read: e.read ?? false, body: e.body ?? "", url: e.url ?? null, category: e.category, kind: e.kind, title: e.title };
  if (await db.notifications.get(entry.id)) return entry; // never duplicate
  await db.notifications.put(entry);
  return entry;
}

export async function listNotifications(db: FitGainDB): Promise<NotificationEntry[]> {
  return (await db.notifications.toArray()).sort((a, b) => b.createdAt - a.createdAt);
}
export async function unreadCount(db: FitGainDB) {
  return (await db.notifications.toArray()).filter((n) => !n.read).length;
}
export async function markRead(db: FitGainDB, id: string) {
  const n = await db.notifications.get(id);
  if (n && !n.read) await db.notifications.put({ ...n, read: true });
}
export async function markAllRead(db: FitGainDB) {
  await db.transaction("rw", db.notifications, async () => {
    for (const n of await db.notifications.toArray()) if (!n.read) await db.notifications.put({ ...n, read: true });
  });
}
export async function clearNotifications(db: FitGainDB, onlyRead = false) {
  await db.transaction("rw", db.notifications, async () => {
    for (const n of await db.notifications.toArray()) if (!onlyRead || n.read) await db.notifications.delete(n.id);
  });
}

/* ------------------------------------------------------------------ */
/* Ledger: what FitGain asked the phone to show, and when             */
/* ------------------------------------------------------------------ */
export type LedgerEntry = Pick<PlannedNotif, "at" | "title" | "body" | "category" | "url">;
export const LEDGER = "notifLedger";

export async function getLedger(db: FitGainDB): Promise<Record<string, LedgerEntry>> {
  return ((await db.meta.get(LEDGER))?.value as Record<string, LedgerEntry> | undefined) ?? {};
}

const same = (a: LedgerEntry, b: LedgerEntry) => a.at === b.at && a.title === b.title && a.body === b.body && a.url === b.url;

/**
 * Compare the new plan with what is scheduled on the phone.
 * - Entries whose time has passed were shown by the OS → copied into the history.
 * - Future entries no longer planned (e.g. meal logged) → cancel.
 * - New or changed entries → schedule.
 */
export async function reconcileLedger(db: FitGainDB, planned: PlannedNotif[], now = Date.now()) {
  const old = await getLedger(db);
  const delivered: string[] = [];
  for (const [id, e] of Object.entries(old)) {
    if (e.at <= now) {
      await addNotification(db, { id: `h:${id}`, createdAt: e.at, category: e.category as NotifCategory, kind: "reminder", title: e.title, body: e.body, url: e.url });
      delivered.push(id);
    }
  }
  const next: Record<string, LedgerEntry> = {};
  for (const p of planned) next[p.id] = { at: p.at, title: p.title, body: p.body, category: p.category, url: p.url };
  const toCancel = Object.keys(old).filter((id) => old[id].at > now && (!next[id] || !same(old[id], next[id])));
  const toSchedule = planned.filter((p) => !old[p.id] || old[p.id].at <= now || !same(old[p.id], next[p.id]));
  // only write when something changed, so re-syncing never loops
  if (JSON.stringify(old) !== JSON.stringify(next)) await db.meta.put({ key: LEDGER, value: next });
  return { toCancel, toSchedule, delivered };
}

/** Upcoming reminders for the notification centre. */
export async function upcoming(db: FitGainDB, now = Date.now()) {
  return Object.entries(await getLedger(db)).filter(([, e]) => e.at > now).map(([id, e]) => ({ id, ...e })).sort((a, b) => a.at - b.at);
}

/* ------------------------------------------------------------------ */
/* Facts the planner needs, read from the database                    */
/* ------------------------------------------------------------------ */
export async function buildDayFacts(db: FitGainDB, today: string, days: number): Promise<DayFacts[]> {
  const [sched, targets, water, weights] = await Promise.all([
    scheduleRange(db, today, days),
    db.targets.toArray(),
    db.water.where("date").equals(today).toArray(),
    db.weights.where("date").equals(today).toArray(),
  ]);
  const out: DayFacts[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const real = i === 0 || (await isMaterialized(db, date));
    const meals = real ? await getDayMeals(db, date) : await previewDay(db, date);
    const t = targets.length ? targetsFor(targets, date) : null;
    const w = sched[i];
    out.push({
      date,
      meals: meals.filter((m) => m.source === "plan").map((m) => {
        const names = m.items.filter((x) => x.plannedQty > 0).map((x) => x.name);
        const kcal = Math.round(mealPlannedNutrients(m).kcal);
        return {
          slot: m.slot, time: m.time, title: m.title, mealId: real ? m.id : undefined,
          logged: m.status !== "upcoming",
          preview: names.length ? `${names.slice(0, 3).join(", ")}${names.length > 3 ? "…" : ""} · ${kcal} kcal` : "",
        };
      }),
      workout: w?.plan ? { type: w.plan.type, title: w.plan.title, done: w.session?.status === "completed" } : null,
      waterMl: i === 0 ? water.reduce((a, x) => a + x.ml, 0) : null,
      waterTarget: t?.waterMl ?? 3000,
      weighed: i === 0 ? weights.length > 0 : false,
    });
  }
  return out;
}
