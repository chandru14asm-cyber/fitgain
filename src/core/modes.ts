/**
 * Travel, Busy and Rest & recovery modes.
 *
 * A mode only changes what the workout schedule *shows* for dates inside its
 * range. Nothing is written to the weekly plan, meals or targets, so when the
 * end date passes (or you end it early) the normal plan is back by itself.
 * Food intake is never reduced by a mode.
 */
import type { FitGainDB } from "./db";
import type { LifeMode, ModeKind, WorkoutDayType } from "./types";
import { LifeMode as LifeModeSchema } from "./types";
import { addDays, diffDays, todayKey, uid } from "./time";

export const MODE_INFO: Record<ModeKind, { label: string; icon: string; hint: string; effects: string[] }> = {
  travel: {
    label: "Travel", icon: "airplane-outline", hint: "Away from home and your dumbbells",
    effects: ["Strength and run days become walk & mobility days", "Meals and targets stay the same; use presets or meal swaps for what's available", "Your weekly plan comes back after the end date"],
  },
  busy: {
    label: "Busy days", icon: "briefcase-outline", hint: "Short on time",
    effects: ["Strength days stay, as a shorter session (fewer sets)", "Prep calendar marks long tasks so you can batch them earlier", "Meals and targets stay the same"],
  },
  recovery: {
    label: "Rest & recovery", icon: "bed-outline", hint: "Unwell, sore or tired",
    effects: ["Strength and run days become active-recovery days (easy walk + mobility)", "Meals and targets stay the same, eating well helps recovery", "If you are in pain or unwell, rest and check with a doctor"],
  },
};

/** What a mode turns a planned day type into (null = unchanged). */
export function modeDayType(kind: ModeKind, planned: WorkoutDayType): WorkoutDayType | null {
  if (kind === "travel" && (planned === "strength" || planned === "run")) return "walk_mobility";
  if (kind === "recovery" && (planned === "strength" || planned === "run")) return "active_recovery";
  return null;
}

export const modeCovers = (m: LifeMode, date: string) => date >= m.start && date <= m.end;
export const activeModeOn = (modes: LifeMode[], date: string) => modes.find((m) => modeCovers(m, date)) ?? null;

export async function listModes(db: FitGainDB) {
  return (await db.modes.toArray()).sort((a, b) => b.start.localeCompare(a.start));
}

export async function modesBetween(db: FitGainDB, from: string, to: string) {
  return (await db.modes.toArray()).filter((m) => m.start <= to && m.end >= from);
}

export async function startMode(db: FitGainDB, input: { kind: ModeKind; start: string; end: string; note?: string }, today = todayKey()): Promise<LifeMode> {
  if (input.end < input.start) throw new Error("End date must be on or after the start date");
  if (input.end < today) throw new Error("This period is already over");
  if (diffDays(input.end, input.start) > 60) throw new Error("A mode can last up to 60 days");
  const clash = (await db.modes.toArray()).find((m) => m.start <= input.end && m.end >= input.start);
  if (clash) throw new Error(`${MODE_INFO[clash.kind].label} mode already covers ${clash.start} to ${clash.end}. End it or pick other dates.`);
  const rec = LifeModeSchema.parse({ id: uid("mode"), kind: input.kind, start: input.start, end: input.end, note: input.note ?? "", createdAt: Date.now(), endedAt: null });
  await db.modes.add(rec);
  return rec;
}

/** End a mode now: it stops covering tomorrow onwards (today keeps it, so a session already shown doesn't change). Future modes are removed. */
export async function endMode(db: FitGainDB, id: string, today = todayKey()) {
  const m = await db.modes.get(id);
  if (!m) throw new Error("Mode not found");
  if (m.start > today) { await db.modes.delete(id); return; }
  if (m.end <= today) return;
  await db.modes.put({ ...m, end: today, endedAt: Date.now() });
}

export async function isBusyOn(db: FitGainDB, date: string) {
  return activeModeOn(await modesBetween(db, date, date), date)?.kind === "busy";
}

export const modeDaysLeft = (m: LifeMode, today = todayKey()) => Math.max(0, diffDays(m.end, today) + 1);
export const tomorrowOf = (d: string) => addDays(d, 1);
