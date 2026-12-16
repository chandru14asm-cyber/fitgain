import type { MealSlot, NotifCategory, Reminder, WorkoutDayType } from "./types";
import { categoryActive, inQuietHours, type NotifSettings } from "./notifySettings";
import { occurrences, IOS_PENDING_LIMIT, RESERVED_SLOTS } from "./reminders";
import { minutesToTime, timeToMinutes, weekday } from "./time";

/**
 * Smart notification planner (pure, unit-tested).
 *
 * Instead of blind daily repeats, FitGain schedules one-off notifications for
 * the next few days and re-plans whenever you log something or change a
 * time. That is how it can cancel a meal reminder once the meal is logged,
 * stop water reminders once you hit your target, skip the workout reminder
 * after a workout or on a rest day, and follow changed meal times.
 *
 * Missing logs are never treated as proof that something was missed: the
 * wording asks, it doesn't accuse.
 */
export type ActionSet = "meal" | "water" | "workout" | "report" | "generic" | "wake";

export interface DayFacts {
  date: string;
  meals: { slot: MealSlot; time: string; title: string; preview: string; logged: boolean; mealId?: string }[];
  workout: { type: WorkoutDayType; title: string; done: boolean } | null;
  /** today only; null for future days */
  waterMl: number | null;
  waterTarget: number;
  weighed: boolean;
}

export interface PlannedNotif {
  id: string;
  at: number;
  date: string;
  hm: string;
  category: NotifCategory;
  title: string;
  body: string;
  url: string;
  actions: ActionSet;
}

export interface PlanInput {
  now: number;
  days: DayFacts[];
  reminders: Reminder[];
  settings: NotifSettings;
  /** local date + HH:MM → epoch ms */
  toEpoch: (date: string, hm: string) => number;
}

const SLOTS: MealSlot[] = ["morning", "breakfast", "midmorning", "lunch", "evening", "dinner", "bedtime"];
const PRIORITY: Record<NotifCategory, number> = {
  meal: 0, workout: 1, rest_timer: 1, weight: 2, sleep: 3, report: 4, water: 5, grocery: 6, summary: 7,
  milestone: 8, recommendation: 9, briefing: 9, checkin: 9, system: 9, meal_prep: 2, wake: 0,
};
export const PLAN_BUDGET = IOS_PENDING_LIMIT - RESERVED_SLOTS;

const fmtL = (ml: number) => (ml >= 1000 ? `${(ml / 1000).toFixed(1)} L` : `${Math.round(ml)} ml`);

export function planNotifications(inp: PlanInput): PlannedNotif[] {
  const { settings: s, now } = inp;
  const out: PlannedNotif[] = [];
  const push = (n: Omit<PlannedNotif, "at">) => {
    if (!categoryActive(s, n.category)) return;
    if (n.category !== "wake" && inQuietHours(s, n.hm)) return; // an alarm you set is never silenced by quiet hours
    const at = inp.toEpoch(n.date, n.hm);
    if (at <= now + 30_000) return;
    out.push({ ...n, at });
  };

  for (const day of inp.days) {
    const wd = weekday(day.date);
    for (const r of inp.reminders) {
      if (!r.enabled) continue;
      const onDay = r.days.includes(wd);
      switch (r.kind) {
        case "meal": {
          if (!onDay) break;
          const slot = r.id.startsWith("rem_") ? (r.id.slice(4) as MealSlot) : null;
          const meal = slot && SLOTS.includes(slot) ? day.meals.find((m) => m.slot === slot) : undefined;
          if (slot && SLOTS.includes(slot) && !meal) break; // no such meal that day
          if (meal?.logged) break; // already logged → no reminder
          const hm = meal?.time ?? r.time; // follows changed meal times
          const url = meal?.mealId ? `/meal/${meal.mealId}` : "/nutrition";
          push({ id: `n:${day.date}:${r.id}`, date: day.date, hm, category: "meal", actions: "meal", url,
            title: meal ? `${meal.title} time` : r.label,
            body: meal?.preview ? `Planned: ${meal.preview}. Tap "Log meal" when you've eaten.` : "Tap to see what's planned and log it." });
          if (s.followUps && meal) {
            const f = minutesToTime(Math.min(timeToMinutes(hm) + 45, 23 * 60 + 59));
            push({ id: `n:${day.date}:${r.id}:f`, date: day.date, hm: f, category: "meal", actions: "meal", url,
              title: `Had your ${meal.title.toLowerCase()}?`, body: "If you've eaten, log it so your totals stay right. If not, no problem." });
          }
          break;
        }
        case "water": {
          if (!onDay) break;
          if (day.waterMl !== null && day.waterMl >= day.waterTarget) break; // target reached → stop routine reminders
          const left = day.waterMl !== null ? Math.max(day.waterTarget - day.waterMl, 0) : null;
          for (const t of occurrences(r)) {
            push({ id: `n:${day.date}:${r.id}:${t}`, date: day.date, hm: t, category: "water", actions: "water", url: "/water",
              title: "Water break", body: left !== null ? `${fmtL(day.waterMl ?? 0)} so far today, ${fmtL(left)} to go.` : "A glass of water now keeps you on track." });
          }
          break;
        }
        case "workout": {
          // The calendar decides, not the reminder's weekdays: no reminder on rest days or once it's done.
          const w = day.workout;
          if (!w || w.type === "rest" || w.done) break;
          if ((w.type === "walk_mobility" || w.type === "active_recovery") && s.mode !== "detailed") break;
          const what = w.type === "strength" ? "Today's strength workout is ready" : w.type === "run" ? "Easy run today" : `${w.title} today`;
          push({ id: `n:${day.date}:${r.id}`, date: day.date, hm: r.time, category: "workout", actions: "workout",
            url: w.type === "strength" ? "/workout-session" : "/workout", title: what,
            body: w.type === "strength" ? "Warm up first. Today's exercises and weights are in the Workout tab." : w.type === "run" ? "Keep it easy. You should be able to talk." : "Open FitGain for today's session." });
          break;
        }
        case "wake": {
          if (!onDay) break;
          const first = [...day.meals].sort((a, b) => a.time.localeCompare(b.time))[0];
          const parts = [first ? `${first.title} at ${first.time}` : "", day.workout && day.workout.type !== "rest" ? `Today: ${day.workout.title}` : ""].filter(Boolean);
          push({ id: `n:${day.date}:${r.id}`, date: day.date, hm: r.time, category: "wake", actions: "wake", url: "/",
            title: r.label || "Good morning, time to wake up", body: parts.length ? `${parts.join(". ")}.` : "Have a glass of water to start the day." });
          break;
        }
        case "weight": {
          if (!onDay || day.weighed) break;
          push({ id: `n:${day.date}:${r.id}`, date: day.date, hm: r.time, category: "weight", actions: "generic", url: "/log-weight",
            title: "Weigh-in", body: "Same time, same conditions: after the toilet, before food." });
          break;
        }
        case "sleep":
          if (onDay) push({ id: `n:${day.date}:${r.id}`, date: day.date, hm: r.time, category: "sleep", actions: "generic", url: "/sleep", title: r.label, body: "Screens off soon. Aim for 7–9 hours." });
          break;
        case "grocery":
          if (onDay) push({ id: `n:${day.date}:${r.id}`, date: day.date, hm: r.time, category: "grocery", actions: "generic", url: "/grocery", title: r.label, body: "Your list is built from this week's meal plan." });
          break;
        case "review":
          if (onDay && s.weeklyReview) push({ id: `n:${day.date}:${r.id}`, date: day.date, hm: r.time, category: "report", actions: "report", url: "/reports", title: "Your weekly report is ready", body: "See how the week went and what to adjust." });
          break;
        default:
          if (onDay) for (const t of occurrences(r)) push({ id: `n:${day.date}:${r.id}:${t}`, date: day.date, hm: t, category: "system", actions: "generic", url: "/", title: r.label, body: "" });
      }
    }
    if (s.eveningSummary) {
      push({ id: `n:${day.date}:evening`, date: day.date, hm: s.eveningTime, category: "summary", actions: "generic", url: "/?popup=evening",
        title: "How did today go?", body: "Your daily review: meals, water and workout in one place." });
    }
  }

  // One notification per minute: if two land together, keep the more important one.
  const byMinute = new Map<number, PlannedNotif>();
  for (const n of out.sort((a, b) => a.at - b.at || PRIORITY[a.category] - PRIORITY[b.category])) {
    const k = Math.floor(n.at / 60000);
    if (!byMinute.has(k)) byMinute.set(k, n);
  }
  const unique = [...new Map([...byMinute.values()].map((n) => [n.id, n])).values()];
  return unique.sort((a, b) => a.at - b.at).slice(0, PLAN_BUDGET);
}
