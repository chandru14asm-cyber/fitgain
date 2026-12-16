import type { FitGainDB } from "./db";
import type { NotifCategory } from "./types";

/**
 * Notification & pop-up settings (stored on the phone in the meta table).
 * Intensity modes decide which categories are active; each category can also
 * be switched off on its own.
 */
export type NotifMode = "minimal" | "balanced" | "detailed";
export type PopupKind = "briefing" | "checkin" | "pendingMeal" | "pendingWorkout" | "weekly" | "evening" | "recommendation" | "grocery";

export interface NotifSettings {
  mode: NotifMode;
  categories: Record<NotifCategory, boolean>;
  quietHours: { enabled: boolean; start: string; end: string };
  snoozeMin: number;
  sound: boolean;
  vibration: boolean;
  haptics: boolean;
  motivational: boolean;
  achievementAnimations: boolean;
  /** Smart pop-ups when you open the app */
  openPopups: boolean;
  dailyBriefing: boolean;
  eveningSummary: boolean;
  eveningTime: string;
  weeklyReview: boolean;
  /** One gentle follow-up 45 min after a meal reminder if that meal still isn't logged. Off unless you turn it on. */
  followUps: boolean;
  /** Pop-up kinds you switched off */
  popupOff: PopupKind[];
}

export const DEFAULT_NOTIF_SETTINGS: NotifSettings = {
  mode: "balanced",
  categories: {
    meal: true, water: true, workout: true, rest_timer: true, sleep: true, weight: true, grocery: true,
    report: true, milestone: true, recommendation: true, briefing: true, summary: true, checkin: true, system: true, meal_prep: true, wake: true,
  },
  quietHours: { enabled: true, start: "22:45", end: "06:30" },
  snoozeMin: 10,
  sound: true,
  vibration: true,
  haptics: true,
  motivational: true,
  achievementAnimations: true,
  openPopups: true,
  dailyBriefing: true,
  eveningSummary: true,
  eveningTime: "21:00",
  weeklyReview: true,
  followUps: false,
  popupOff: [],
};

/** Categories each mode allows (a category must also be switched on). */
export const MODE_CATEGORIES: Record<NotifMode, NotifCategory[]> = {
  // the wake-up alarm is something you set yourself, so every mode keeps it
  minimal: ["meal", "workout", "rest_timer", "system", "wake"],
  balanced: ["meal", "water", "workout", "rest_timer", "sleep", "weight", "grocery", "report", "milestone", "briefing", "summary", "checkin", "system", "meal_prep", "wake"],
  detailed: ["meal", "water", "workout", "rest_timer", "sleep", "weight", "grocery", "report", "milestone", "recommendation", "briefing", "summary", "checkin", "system", "meal_prep", "wake"],
};

export const MODE_INFO: Record<NotifMode, { label: string; hint: string }> = {
  minimal: { label: "Minimal", hint: "Essential reminders only: meals, workouts and the rest timer." },
  balanced: { label: "Balanced", hint: "Routine reminders (meals, water, workout, sleep, weigh-in, grocery) and important progress updates." },
  detailed: { label: "Detailed", hint: "Everything you've switched on, including recommendations and walk-day workout reminders." },
};

export function categoryActive(s: NotifSettings, cat: NotifCategory) {
  return s.categories[cat] !== false && MODE_CATEGORIES[s.mode].includes(cat);
}

const KEY = "notifSettings";

export function mergeSettings(v: unknown): NotifSettings {
  const x = (v && typeof v === "object" ? v : {}) as Partial<NotifSettings>;
  return {
    ...DEFAULT_NOTIF_SETTINGS, ...x,
    categories: { ...DEFAULT_NOTIF_SETTINGS.categories, ...(x.categories ?? {}) },
    quietHours: { ...DEFAULT_NOTIF_SETTINGS.quietHours, ...(x.quietHours ?? {}) },
    popupOff: Array.isArray(x.popupOff) ? x.popupOff : [],
  };
}

export async function getNotifSettings(db: FitGainDB): Promise<NotifSettings> {
  return mergeSettings((await db.meta.get(KEY))?.value);
}

export async function saveNotifSettings(db: FitGainDB, patch: Partial<NotifSettings>): Promise<NotifSettings> {
  const next = mergeSettings({ ...(await getNotifSettings(db)), ...patch });
  if (!/^\d{2}:\d{2}$/.test(next.quietHours.start) || !/^\d{2}:\d{2}$/.test(next.quietHours.end)) throw new Error("Quiet hours need a start and end time");
  if (next.snoozeMin < 5 || next.snoozeMin > 120) throw new Error("Snooze must be 5–120 minutes");
  await db.meta.put({ key: KEY, value: next });
  return next;
}

/** Is HH:MM inside quiet hours (handles windows that cross midnight)? */
export function inQuietHours(s: NotifSettings, hm: string): boolean {
  if (!s.quietHours.enabled) return false;
  const m = (t: string) => { const [h, mm] = t.split(":").map(Number); return h * 60 + mm; };
  const x = m(hm), a = m(s.quietHours.start), b = m(s.quietHours.end);
  return a <= b ? x >= a && x < b : x >= a || x < b;
}
