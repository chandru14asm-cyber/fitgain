import type { Reminder } from "./types";
import { timeToMinutes, todayKey, dateKey, minutesToTime } from "./time";

/**
 * Reminders are scheduled as real device-level local notifications
 * (expo-notifications; see src/services/notifications.ts). No server is involved.
 *
 * iOS keeps at most 64 pending local notifications per app, so reminders that
 * repeat every day use ONE daily trigger per time, and reminders on some
 * weekdays use one weekly trigger per weekday. `planSchedule` turns the
 * reminder list into that minimal set and gives each a stable identifier so
 * re-scheduling never creates duplicates.
 */
export const IOS_PENDING_LIMIT = 64;
/** Reserved for the workout rest timer and snoozes. */
export const RESERVED_SLOTS = 4;

export type ScheduleSpec =
  | { id: string; reminderId: string; kind: Reminder["kind"]; title: string; body: string; type: "daily"; hour: number; minute: number }
  | { id: string; reminderId: string; kind: Reminder["kind"]; title: string; body: string; type: "weekly"; weekday: number; hour: number; minute: number };

/** Occurrence times (HH:MM) of a reminder on a day. */
export function occurrences(r: Reminder): string[] {
  if (!r.intervalMin || !r.endTime) return [r.time];
  const out: string[] = [];
  for (let m = timeToMinutes(r.time); m <= timeToMinutes(r.endTime); m += r.intervalMin) out.push(minutesToTime(m));
  return out;
}

const BODY: Record<Reminder["kind"], string> = {
  meal: "Tap to see what's planned and log it.",
  water: "A glass of water now keeps you on track.",
  workout: "Today's workout is ready.",
  weight: "Same time, same conditions: after the toilet, before food.",
  sleep: "Screens off soon – aim for 8 hours.",
  grocery: "Your list is built from this week's meal plan.",
  review: "Look at this week's report and recommendations.",
  custom: "",
  wake: "Good morning. Have a glass of water to start the day.",
};

/** Screen a reminder opens when tapped. */
export function reminderRoute(kind: Reminder["kind"]): string {
  switch (kind) {
    case "meal": return "/nutrition";
    case "water": return "/water";
    case "workout": return "/workout";
    case "weight": return "/log-weight";
    case "sleep": return "/sleep";
    case "grocery": return "/grocery";
    case "review": return "/reports";
    default: return "/";
  }
}

export function planSchedule(list: Reminder[]): { specs: ScheduleSpec[]; dropped: number } {
  const specs: ScheduleSpec[] = [];
  const seen = new Set<string>();
  for (const r of list) {
    if (!r.enabled || r.days.length === 0) continue;
    const days = [...new Set(r.days)].sort();
    for (const t of occurrences(r)) {
      const [h, m] = t.split(":").map(Number);
      const base = { reminderId: r.id, kind: r.kind, title: r.label, body: BODY[r.kind] };
      if (days.length === 7) {
        const id = `rem:${r.id}:${t}:daily`;
        if (!seen.has(id)) { seen.add(id); specs.push({ ...base, id, type: "daily", hour: h, minute: m }); }
      } else {
        for (const d of days) {
          const id = `rem:${r.id}:${t}:wd${d}`;
          if (!seen.has(id)) { seen.add(id); specs.push({ ...base, id, type: "weekly", weekday: d, hour: h, minute: m }); }
        }
      }
    }
  }
  const max = IOS_PENDING_LIMIT - RESERVED_SLOTS;
  // keep meals first, then the rest in list order, if a user ever configures too many
  const prio = (k: Reminder["kind"]) => (k === "meal" ? 0 : k === "workout" || k === "weight" ? 1 : 2);
  const sorted = [...specs].sort((a, b) => prio(a.kind) - prio(b.kind));
  const kept = sorted.slice(0, max);
  return { specs: kept, dropped: specs.length - kept.length };
}

/** Next date/time (ms) a reminder fires, for display. */
export function nextOccurrence(r: Reminder, now = new Date()): number | null {
  if (!r.enabled || !r.days.length) return null;
  for (let add = 0; add < 8; add++) {
    const d = new Date(now.getTime() + add * 86400000);
    const key = dateKey(d);
    const wd = new Date(`${key}T12:00:00+05:30`).getUTCDay();
    if (!r.days.includes(wd)) continue;
    for (const t of occurrences(r)) {
      const at = new Date(`${key}T${t.padStart(5, "0")}:00+05:30`).getTime();
      if (at > now.getTime()) return at;
    }
  }
  return null;
}

/** Calendar (.ics) export – an extra option if you also want reminders in your calendar. */
export function remindersToIcs(list: Reminder[], tz = "Asia/Kolkata"): string {
  const BYDAY = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
  const today = todayKey().replace(/-/g, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FitGain//Reminders//EN", "CALSCALE:GREGORIAN"];
  for (const r of list.filter((x) => x.enabled)) {
    for (const t of occurrences(r)) {
      const [h, m] = t.split(":");
      lines.push(
        "BEGIN:VEVENT",
        `UID:${r.id}-${t.replace(":", "")}@fitgain.local`,
        `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
        `DTSTART;TZID=${tz}:${today}T${h.padStart(2, "0")}${m}00`,
        "DURATION:PT5M",
        `RRULE:FREQ=WEEKLY;BYDAY=${r.days.map((d) => BYDAY[d]).join(",")}`,
        `SUMMARY:FitGain: ${r.label.replace(/[,;]/g, " ")}`,
        "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${r.label.replace(/[,;]/g, " ")}`, "TRIGGER:PT0M", "END:VALARM",
        "END:VEVENT",
      );
    }
  }
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
