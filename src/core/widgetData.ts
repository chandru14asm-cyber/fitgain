import type { FitGainDB } from "./db";
import { dayNutrients, getDayMeals, nextMeal } from "./mealLog";
import { targetsFor } from "./dayData";
import { effectivePlan } from "./schedule";
import { latestWeight } from "./analytics";
import { formatTime12, minutesNow, todayKey } from "./time";
import { scoreDay } from "./consistency";

/** Props for the home/lock screen widgets, computed from today's real logs. */
export async function widgetSnapshot(db: FitGainDB) {
  const today = todayKey();
  const [meals, targetsAll, water, weights, profile] = await Promise.all([
    getDayMeals(db, today), db.targets.toArray(), db.water.where("date").equals(today).toArray(), db.weights.toArray(), db.profile.get("me"),
  ]);
  const t = targetsFor(targetsAll, today);
  const n = dayNutrients(meals);
  const nm = nextMeal(meals, minutesNow());
  const lw = latestWeight(weights);
  const hasStored = (await db.fitGoals.count()) > 0;
  const weightGoal = !hasStored || (await db.fitGoals.where("status").equals("active").toArray()).some((g) => g.kind === "healthy_weight_gain");
  const tw = weightGoal ? profile?.targetWeights : undefined;
  const goal = tw ? [tw.initial, tw.intermediate, tw.longTerm].find((g) => !lw || g > lw.kg) ?? tw.longTerm : null;
  const waterMl = water.reduce((a, w) => a + w.ml, 0);
  const [sleep, sessions, sets, plan] = await Promise.all([
    db.sleep.where("date").equals(today).first(), db.workoutSessions.where("date").equals(today).toArray(),
    db.setLogs.where("date").equals(today).toArray(), effectivePlan(db, today),
  ]);
  const completion = scoreDay(today, { meals, water, sleep, sessions, sets, plan, targets: t }).score;
  return {
    kcal: n.kcal, kcalTarget: t.kcal, protein: n.protein, proteinTarget: t.protein, waterMl, waterTarget: t.waterMl,
    nextMeal: nm ? nm.title : "All meals done", nextMealTime: nm ? formatTime12(nm.time) : "",
    weight: lw ? `${lw.kg.toFixed(1)} kg` : "–", milestone: goal && lw ? `${(goal - lw.kg).toFixed(1)} kg to ${goal} kg` : "",
    completion,
  };
}
