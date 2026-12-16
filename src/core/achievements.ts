import type { FitGainDB } from "./db";
import type { AchievementRecord } from "./types";
import { loadRange } from "./dayData";
import { scoreRange, streaks, STREAK_THRESHOLD } from "./consistency";
import { addDays, rangeKeys, weekday } from "./time";
import { dayNutrients } from "./mealLog";
import { targetsFor } from "./dayData";
import { activeGoals } from "./personal/store";

/**
 * Achievements reward steady, healthy habits: logging, training and
 * consistency. Nothing rewards eating more than planned, gaining fast or
 * training more than the plan.
 */
export interface AchievementDef { id: string; title: string; body: string; icon: string }

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first_meal", title: "First meal logged", body: "Every logged meal makes your numbers more accurate.", icon: "restaurant" },
  { id: "first_workout", title: "First workout done", body: "The first session is the hardest. Well done.", icon: "barbell" },
  { id: "first_review", title: "First weekly review", body: "Looking back each week is how you keep improving.", icon: "document-text" },
  { id: "streak_7", title: "7-day tracking streak", body: "A full week of steady tracking.", icon: "flame" },
  { id: "month_consistent", title: "Consistent month", body: "At least 24 good days in the last 30. That's real consistency.", icon: "calendar" },
  { id: "first_pr", title: "Personal record", body: "You beat your own best on an exercise, with good form and no pain.", icon: "trophy" },
  { id: "logging_14", title: "Two weeks of food logging", body: "Meals logged on 14 of the last 30 days. Logging gives you honest numbers.", icon: "create" },
  { id: "hydration_week", title: "Hydration habit", body: "Reached most of your water target on 5 of the last 7 days.", icon: "water" },
  { id: "sleep_week", title: "Rested week", body: "Slept near your target on 5 of the last 7 nights.", icon: "moon" },
  { id: "balanced_week", title: "Well-fuelled week", body: "Ate close to your calorie and protein targets on 5 of the last 7 days.", icon: "nutrition" },
  { id: "steady_movement", title: "Steady movement", body: "Moved on at least 2 days in each of the last 4 weeks. More isn't needed.", icon: "walk" },
  { id: "rest_respected", title: "Rest and recover", body: "Took your rest days and still stayed consistent this week.", icon: "bed" },
  { id: "weight_milestone_1", title: "First weight milestone", body: "Your 7-day average reached your first target weight, at a steady pace.", icon: "ribbon" },
  { id: "weight_milestone_2", title: "Second weight milestone", body: "Your 7-day average reached your intermediate target.", icon: "ribbon" },
  { id: "weight_milestone_3", title: "Long-term weight goal", body: "Your 7-day average reached your long-term target.", icon: "medal" },
];
export const achievementDef = (id: string) => ACHIEVEMENTS.find((a) => a.id === id);

export async function markWeekReviewed(db: FitGainDB, weekStart: string) {
  if (!(await db.meta.get(`weekReviewed:${weekStart}`))) await db.meta.put({ key: `weekReviewed:${weekStart}`, value: Date.now() });
}

/** Which achievement ids are earned, from the data on the phone. */
export async function earnedIds(db: FitGainDB, today: string): Promise<Set<string>> {
  const out = new Set<string>();
  const meals = await db.mealLogs.toArray();
  if (meals.some((m) => m.items.some((i) => i.status === "eaten" || i.status === "partial" || i.status === "replaced"))) out.add("first_meal");
  const sessions = await db.workoutSessions.where("status").equals("completed").toArray();
  if (sessions.some((s) => s.type === "strength")) out.add("first_workout");
  if ((await db.meta.where("key").startsWith("weekReviewed:").count()) > 0) out.add("first_review");

  const data = await loadRange(db, addDays(today, -59), today);
  const scores = scoreRange(data, today);
  if (streaks(scores, today).best >= 7) out.add("streak_7");
  const last30 = scores.filter((s) => s.date > addDays(today, -30));
  if (last30.filter((s) => s.score >= STREAK_THRESHOLD).length >= 24) out.add("month_consistent");

  // a PR = a later pain-free set beat an earlier best for the same exercise
  const sets = (await db.setLogs.toArray()).filter((s) => s.pain < 4).sort((a, b) => a.createdAt - b.createdAt);
  const best = new Map<string, number>();
  for (const s of sets) {
    const v = s.reps ?? s.seconds ?? 0;
    const b = best.get(s.exerciseId);
    if (b !== undefined && v > b && sessions.some((x) => x.id === s.sessionId)) out.add("first_pr");
    best.set(s.exerciseId, Math.max(b ?? 0, v));
  }

  // sustainable habits (rewards steady logging, rest and enough food, never speed, extra volume or restriction)
  const w7 = rangeKeys(addDays(today, -6), today);
  const targets = data.targets.length ? targetsFor(data.targets, today) : null;
  const mealDays30 = rangeKeys(addDays(today, -29), today).filter((d) => dayNutrients(data.meals.get(d) ?? []).kcal > 0).length;
  if (mealDays30 >= 14) out.add("logging_14");
  if (targets) {
    const wat = w7.filter((d) => (data.water.get(d) ?? []).reduce((a, x) => a + x.ml, 0) >= targets.waterMl * 0.8).length;
    if (wat >= 5) out.add("hydration_week");
    const slp = w7.filter((d) => { const sl = data.sleep.get(d); return !!sl && sl.minutes >= targets.sleepHours * 60 * 0.9; }).length;
    if (slp >= 5) out.add("sleep_week");
    const fuel = w7.filter((d) => { const n = dayNutrients(data.meals.get(d) ?? []); return n.kcal >= targets.kcal * 0.9 && n.kcal <= targets.kcal * 1.15 && n.protein >= targets.protein * 0.85; }).length;
    if (fuel >= 5) out.add("balanced_week");
  }
  const activeDays = (from: string, to: string) => new Set(rangeKeys(from, to).filter((d) => (data.sessions.get(d) ?? []).some((x) => x.status === "completed")).map((d) => d)).size;
  if ([0, 1, 2, 3].every((i) => activeDays(addDays(today, -6 - i * 7), addDays(today, -i * 7)) >= 2)) out.add("steady_movement");
  const restDays = w7.filter((d) => { const wd = data.dayOverrides.get(d) ?? data.plan.get(weekday(d))?.type; return wd === "rest"; });
  if (restDays.length > 0 && restDays.every((d) => !(data.sessions.get(d) ?? []).some((x) => x.type === "strength" && x.status === "completed")) && activeDays(addDays(today, -6), today) >= 2) out.add("rest_respected");

  // weight milestones: only for someone with a weight-gain goal (or no goals stored yet),
  // from the 7-day average, and never when the pace since the start was faster than 0.5 kg a week
  const goals = await activeGoals(db);
  const hasStored = (await db.fitGoals.count()) > 0;
  const weightGoal = !hasStored || goals.some((g) => g.kind === "healthy_weight_gain");
  const profile = await db.profile.get("me");
  const allW = await db.weights.toArray();
  const recent = allW.filter((w) => w.date > addDays(today, -7));
  if (weightGoal && profile && recent.length >= 3) {
    const avg = recent.reduce((a, w) => a + w.kg, 0) / recent.length;
    const weeks = Math.max(1, (Date.parse(today) - Date.parse(profile.startDate)) / (7 * 86400000));
    const gentle = (avg - profile.startWeightKg) / weeks <= 0.5;
    const tw = profile.targetWeights;
    if (gentle) {
      if (avg >= tw.initial) out.add("weight_milestone_1");
      if (avg >= tw.intermediate) out.add("weight_milestone_2");
      if (avg >= tw.longTerm) out.add("weight_milestone_3");
    }
  }
  return out;
}

/** Store newly earned achievements once; returns only the new ones. */
export async function checkAchievements(db: FitGainDB, today: string): Promise<AchievementRecord[]> {
  const earned = await earnedIds(db, today);
  const fresh: AchievementRecord[] = [];
  for (const id of earned) {
    if (await db.achievements.get(id)) continue;
    const def = achievementDef(id)!;
    const rec: AchievementRecord = { id, title: def.title, body: def.body, unlockedAt: Date.now(), seen: false };
    await db.achievements.put(rec);
    await db.notifications.put({ id: `ach:${id}`, createdAt: rec.unlockedAt, category: "milestone", kind: "achievement", title: def.title, body: def.body, url: "/notifications?tab=achievements", read: false });
    fresh.push(rec);
  }
  return fresh;
}

export async function markAchievementSeen(db: FitGainDB, id: string) {
  const a = await db.achievements.get(id);
  if (a && !a.seen) await db.achievements.put({ ...a, seen: true });
}
