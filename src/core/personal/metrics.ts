import type { FitGainDB } from "../db";
import type { FitGoal, FitnessGoal } from "./types";
import { loadGoalFocus, type GoalFocus } from "./goalFocus";
import { avg7, dailyWeights, latestWeight, mean } from "../analytics";
import { loadRange } from "../dayData";
import { dayNutrients } from "../mealLog";
import { scoreRange } from "../consistency";
import { addDays, rangeKeys } from "../time";

/**
 * Goal-specific progress metrics (section 12). Each metric is computed only
 * from records the person actually logged, and is labelled "measured" (from a
 * logged value) or "estimated" (derived or forecast). Missing records give
 * "no data yet", never a zero or a judgement.
 */

export type MetricKey = "weight" | "strength" | "consistency" | "endurance" | "mobility" | "sleep" | "nutrition" | "hydration" | "habits" | "spending" | "measurements";
export interface Metric {
  key: MetricKey;
  label: string;
  value: string;
  sub: string;
  kind: "measured" | "estimated";
  /** the person can switch this metric off in Progress */
  sensitive: boolean;
  /** screen to open for detail */
  href?: string;
}

const active = (goals: Pick<FitGoal, "kind" | "status">[]) => goals.filter((g) => g.status === "active").map((g) => g.kind);
const has = (goals: Pick<FitGoal, "kind" | "status">[], ...kinds: FitnessGoal[]) => active(goals).some((k) => kinds.includes(k));

/** Which metrics matter for the active goals, in priority order. Weight is never the only one. */
export function metricKeysFor(goals: Pick<FitGoal, "kind" | "status">[], hasStoredGoals: boolean): MetricKey[] {
  if (!hasStoredGoals) return ["weight", "strength", "consistency", "nutrition", "sleep", "hydration"];
  const out: MetricKey[] = [];
  const add = (...k: MetricKey[]) => k.forEach((x) => !out.includes(x) && out.push(x));
  for (const kind of active(goals)) {
    if (kind === "healthy_weight_gain") add("weight", "nutrition", "strength");
    else if (kind === "muscle" || kind === "strength" || kind === "recomposition") add("strength", "nutrition", "consistency");
    else if (kind === "maintenance" || kind === "weight_management") add("habits", "weight", "nutrition");
    else if (kind === "endurance" || kind === "cardio" || kind === "sport") add("endurance", "consistency", "hydration");
    else if (kind === "flexibility" || kind === "mobility") add("mobility", "consistency");
    else if (kind === "sleep") add("sleep", "habits");
    else add("habits", "nutrition", "sleep", "hydration");
  }
  add("consistency", "habits");
  return out.slice(0, 6);
}

const none = (key: MetricKey, label: string, sub = "Log it to see this"): Metric => ({ key, label, value: "no data yet", sub, kind: "measured", sensitive: key === "weight" || key === "measurements" });

export async function computeMetrics(db: FitGainDB, goals: FitGoal[], hasStoredGoals: boolean, today: string): Promise<Metric[]> {
  const keys = metricKeysFor(goals, hasStoredGoals);
  const from = addDays(today, -27);
  const data = await loadRange(db, addDays(today, -59), today);
  const targets = data.targets;
  const t = targets.length ? [...targets].sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom)).filter((x) => x.effectiveFrom <= today).at(-1) ?? targets[0] : undefined;
  const sessions = rangeKeys(from, today).flatMap((d) => data.sessions.get(d) ?? []).filter((s) => s.status === "completed");
  const out: Metric[] = [];
  for (const key of keys) {
    switch (key) {
      case "weight": {
        const daily = dailyWeights(data.weights);
        const lw = latestWeight(data.weights);
        const a = avg7(daily, today), b = avg7(daily, addDays(today, -14));
        if (!lw) { out.push(none(key, "Weight")); break; }
        out.push({ key, label: "Weight (7-day average)", value: a !== null ? `${a.toFixed(1)} kg` : `${lw.kg.toFixed(1)} kg`,
          sub: a !== null && b !== null ? `${a - b >= 0 ? "+" : ""}${(a - b).toFixed(1)} kg over 2 weeks` : "Needs 3+ weigh-ins a week for a trend",
          kind: "measured", sensitive: true, href: "/log-weight" });
        break;
      }
      case "strength": {
        const sets = data.sets.filter((s) => s.pain < 4 && s.weightKg > 0 && s.reps);
        const by = new Map<string, number[]>();
        for (const s of sets.sort((x, y) => x.createdAt - y.createdAt)) by.set(s.exerciseId, [...(by.get(s.exerciseId) ?? []), s.weightKg * (s.reps ?? 0)]);
        let improved = 0, tracked = 0;
        for (const v of by.values()) if (v.length >= 2) { tracked++; if (Math.max(...v.slice(Math.ceil(v.length / 2))) > Math.max(...v.slice(0, Math.ceil(v.length / 2)))) improved++; }
        const n = sessions.filter((s) => s.type === "strength").length;
        out.push(tracked === 0 && n === 0 ? none(key, "Strength", "Complete a strength session to start")
          : { key, label: "Strength", value: tracked ? `${improved} of ${tracked} lifts improved` : `${n} sessions`, sub: `${n} strength sessions in 4 weeks. Compares load × reps, first half vs second half of your logs.`, kind: "measured", sensitive: false, href: "/workout" });
        break;
      }
      case "consistency": {
        const per = sessions.length / 4;
        out.push(sessions.length ? { key, label: "Workout consistency", value: `${per.toFixed(1)} / week`, sub: `${sessions.length} completed sessions in 4 weeks`, kind: "measured", sensitive: false, href: "/workout" } : none(key, "Workout consistency", "No completed sessions yet"));
        break;
      }
      case "endurance": {
        const act = sessions.filter((s) => s.type === "run" || s.type === "walk_mobility" || s.type === "active_recovery");
        const min = act.reduce((a, s) => a + (s.activityMinutes || 0), 0);
        out.push(act.length ? { key, label: "Cardio and walking", value: `${Math.round(min / 4)} min / week`, sub: `${act.length} sessions in 4 weeks (minutes you entered)`, kind: "measured", sensitive: false, href: "/workout" } : none(key, "Cardio and walking", "Log a walk or run session"));
        break;
      }
      case "mobility": {
        const m = sessions.filter((s) => s.type === "walk_mobility" || s.type === "active_recovery");
        out.push(m.length ? { key, label: "Mobility sessions", value: `${(m.length / 4).toFixed(1)} / week`, sub: `${m.length} in 4 weeks`, kind: "measured", sensitive: false } : none(key, "Mobility sessions"));
        break;
      }
      case "sleep": {
        const rows = rangeKeys(addDays(today, -13), today).map((d) => data.sleep.get(d)).filter((x): x is NonNullable<typeof x> => !!x);
        const m = mean(rows.map((r) => r.minutes / 60));
        out.push(m === null ? none(key, "Sleep") : { key, label: "Average sleep", value: `${m.toFixed(1)} h`, sub: `${rows.length} nights logged in 14 days${t ? `, target ${t.sleepHours} h` : ""}`, kind: "measured", sensitive: false, href: "/sleep" });
        break;
      }
      case "nutrition": {
        const days = rangeKeys(addDays(today, -13), today).map((d) => ({ d, n: dayNutrients(data.meals.get(d) ?? []) })).filter((x) => x.n.kcal > 0);
        out.push(!days.length || !t ? none(key, "Nutrition", "Mark meals as eaten to see this")
          : { key, label: "Nutrition consistency", value: `${days.length} of 14 days logged`, sub: `Average ${Math.round(mean(days.map((x) => x.n.kcal))!)} kcal and ${Math.round(mean(days.map((x) => x.n.protein))!)} g protein on logged days. Unlogged days are not counted as missed.`, kind: "measured", sensitive: false, href: "/nutrition" });
        break;
      }
      case "hydration": {
        const days = rangeKeys(addDays(today, -13), today).map((d) => (data.water.get(d) ?? []).reduce((a, w) => a + w.ml, 0)).filter((x) => x > 0);
        out.push(days.length ? { key, label: "Average water", value: `${(mean(days)! / 1000).toFixed(1)} L`, sub: `${days.length} days logged${t ? `, target ${(t.waterMl / 1000).toFixed(1)} L` : ""}`, kind: "measured", sensitive: false, href: "/water" } : none(key, "Water"));
        break;
      }
      case "habits": {
        const sc = scoreRange(data, today).filter((s) => s.logged).slice(-14);
        out.push(sc.length ? { key, label: "Daily completion", value: `${Math.round(mean(sc.map((s) => s.score))!)} / 100`, sub: `Average of ${sc.length} logged days`, kind: "estimated", sensitive: false, href: "/progress" } : none(key, "Daily completion"));
        break;
      }
      case "spending": {
        const sum = data.purchases.filter((p) => p.date >= addDays(today, -29)).reduce((a, p) => a + p.amount, 0);
        out.push(sum > 0 ? { key, label: "Grocery spending", value: `${Math.round(sum)}`, sub: "last 30 days, from purchases you logged", kind: "measured", sensitive: false, href: "/grocery" } : none(key, "Grocery spending"));
        break;
      }
      case "measurements": break;
    }
  }
  return out;
}

/** Goal kind that drives layouts: only real fitness goals (the legacy first-user text keeps today's layout until goals exist). */
export const layoutKind = (f: GoalFocus): FitnessGoal | null => (f.source === "goals" ? f.primary : null);
/** Weight targets and weekly-gain bars only for someone whose goal is to gain weight (including the original first user). */
export const weightGainFocus = (f: GoalFocus) => f.weight === "gain";
const asGoals = (f: GoalFocus) => f.kinds.map((kind) => ({ kind, status: "active" as const }));

/** Metrics for the profile's current goal focus. */
export async function focusMetrics(db: FitGainDB, today: string) {
  const f = await loadGoalFocus(db);
  const goals = (await db.fitGoals.toArray()) as FitGoal[];
  return computeMetrics(db, f.source === "goals" ? goals.filter((g) => g.status === "active") : (asGoals(f) as unknown as FitGoal[]), f.source !== "none", today);
}
