import type { FitGainDB } from "./db";
import type { AchievementRecord } from "./types";
import { loadRange } from "./dayData";
import { scoreRange, streaks, STREAK_THRESHOLD } from "./consistency";
import { addDays } from "./time";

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
  { id: "weight_milestone_1", title: "First weight milestone", body: "Your 7-day average reached your first target weight.", icon: "ribbon" },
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

  // weight milestones use the 7-day average, never a single weigh-in
  const profile = await db.profile.get("me");
  const recent = (await db.weights.toArray()).filter((w) => w.date > addDays(today, -7));
  if (profile && recent.length >= 3) {
    const avg = recent.reduce((a, w) => a + w.kg, 0) / recent.length;
    const tw = profile.targetWeights;
    if (avg >= tw.initial) out.add("weight_milestone_1");
    if (avg >= tw.intermediate) out.add("weight_milestone_2");
    if (avg >= tw.longTerm) out.add("weight_milestone_3");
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
