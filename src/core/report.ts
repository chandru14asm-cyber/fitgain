import type { Exercise } from "./types";
import type { RangeData } from "./dayData";
import { targetsFor } from "./dayData";
import { dayNutrients, mealCompletion } from "./mealLog";
import { dailyWeights, mean } from "./analytics";
import { addDays, formatDay, rangeKeys } from "./time";
import { round } from "./nutrition";
import { scoreRange, weeklyImprovementTips } from "./consistency";
import { evaluate } from "./recommendations";

export interface WeeklyReport {
  weekStart: string;
  weekEnd: string;
  startWeight: number | null;
  endWeight: number | null;
  avgWeight: number | null;
  weightChange: number | null;
  weighIns: number;
  daysFoodLogged: number;
  avgKcal: number | null;
  avgProtein: number | null;
  avgCarbs: number | null;
  avgFat: number | null;
  avgFibre: number | null;
  mealsCompleted: number;
  mealsPlanned: number;
  workoutsCompleted: number;
  workoutsPlanned: number;
  strength: { exercise: string; thisWeek: string; lastWeek: string; improved: boolean }[];
  avgWaterMl: number | null;
  avgSleepH: number | null;
  groceryExpense: number;
  avgConsistency: number | null;
  gaps: string[];
  suggestions: string[];
  daily: { date: string; kcal: number; protein: number; waterMl: number; sleepH: number | null; weight: number | null; score: number }[];
}

/** `data` must cover weekStart-7 … weekStart+6 (previous week used for comparisons). */
export function buildWeeklyReport(data: RangeData, weekStart: string, exercises: Map<string, Exercise>, today: string): WeeklyReport {
  const weekEnd = addDays(weekStart, 6);
  const days = rangeKeys(weekStart, weekEnd).filter((d) => d <= today);
  const daily = dailyWeights(data.weights);
  const wIn = days.filter((d) => daily.has(d));
  const ws = wIn.map((d) => daily.get(d)!);
  const logged = days.filter((d) => dayNutrients(data.meals.get(d) ?? []).kcal > 0);
  const nut = logged.map((d) => dayNutrients(data.meals.get(d) ?? []));
  const avgK = (k: "kcal" | "protein" | "carbs" | "fat" | "fibre") => (nut.length ? nut.reduce((s, n) => s + n[k], 0) / nut.length : null);

  let mealsDone = 0;
  let mealsPlanned = 0;
  for (const d of days) {
    const c = mealCompletion(data.meals.get(d) ?? []);
    mealsDone += c.done;
    mealsPlanned += c.planned;
  }
  const workoutsPlanned = days.filter((d) => data.plan.get(new Date(`${d}T00:00:00Z`).getUTCDay())?.type === "strength").length;
  const workoutsCompleted = days.filter((d) => (data.sessions.get(d) ?? []).some((s) => s.type === "strength" && s.status === "completed")).length;

  // strength: best set per exercise this week vs previous week
  const best = (from: string, to: string) => {
    const m = new Map<string, { reps: number; secs: number; kg: number }>();
    for (const s of data.sets) {
      if (s.date < from || s.date > to || s.pain >= 4) continue;
      const b = m.get(s.exerciseId) ?? { reps: 0, secs: 0, kg: 0 };
      b.reps = Math.max(b.reps, s.reps ?? 0);
      b.secs = Math.max(b.secs, s.seconds ?? 0);
      b.kg = Math.max(b.kg, s.weightKg);
      m.set(s.exerciseId, b);
    }
    return m;
  };
  const tw = best(weekStart, weekEnd);
  const lw = best(addDays(weekStart, -7), addDays(weekStart, -1));
  const strength = [...tw.entries()].map(([id, b]) => {
    const prev = lw.get(id);
    const e = exercises.get(id);
    const fmt = (x?: { reps: number; secs: number; kg: number }) => (!x ? "–" : e?.measure === "seconds" ? `${x.secs} s` : `${x.reps} reps${x.kg ? ` @ ${x.kg} kg` : ""}`);
    const improved = !!prev && (b.reps > prev.reps || b.secs > prev.secs || b.kg > prev.kg);
    return { exercise: e?.name ?? id, thisWeek: fmt(b), lastWeek: fmt(prev), improved };
  });

  const waterDays = days.map((d) => (data.water.get(d) ?? []).reduce((a, w) => a + w.ml, 0)).filter((x) => x > 0);
  const sleepDays = days.map((d) => data.sleep.get(d)).filter(Boolean).map((s) => s!.minutes / 60);
  const expense = data.purchases.filter((p) => p.date >= weekStart && p.date <= weekEnd).reduce((a, p) => a + p.amount, 0);
  const scores = scoreRange({ ...data, from: weekStart, to: weekEnd }, today);
  const t = targetsFor(data.targets, weekEnd);

  const gaps: string[] = [];
  const ak = avgK("kcal");
  const ap = avgK("protein");
  const af = avgK("fibre");
  if (logged.length === 0) gaps.push("No food was logged this week, so nutrition gaps can't be assessed.");
  else {
    if (ak !== null && ak < t.kcal * 0.9) gaps.push(`Calories averaged ${Math.round(ak)} kcal – ${Math.round(t.kcal - ak)} kcal below target.`);
    if (ap !== null && ap < t.protein * 0.9) gaps.push(`Protein averaged ${Math.round(ap)} g – ${Math.round(t.protein - ap)} g below target.`);
    if (af !== null && af < t.fibreMin) gaps.push(`Fibre averaged ${Math.round(af)} g (target ${t.fibreMin}–${t.fibreMax} g).`);
    if (logged.length < days.length) gaps.push(`Food logged on ${logged.length} of ${days.length} days – averages cover logged days only.`);
  }
  const wa = mean(waterDays);
  if (wa !== null && wa < t.waterMl * 0.8) gaps.push(`Water averaged ${Math.round(wa)} ml (target ${t.waterMl} ml).`);

  const recDays = Math.max(0, Math.min(days.length, 7));
  const recs = recDays ? evaluate(data, addDays(weekEnd, 1) <= today ? addDays(weekEnd, 1) : today) : [];
  const suggestions = [...weeklyImprovementTips(scores), ...recs.map((r) => `${r.title}: ${r.suggestion}`)].slice(0, 6);

  return {
    weekStart, weekEnd,
    startWeight: ws.length ? ws[0] : null,
    endWeight: ws.length ? ws[ws.length - 1] : null,
    avgWeight: mean(ws),
    weightChange: ws.length >= 2 ? ws[ws.length - 1] - ws[0] : null,
    weighIns: wIn.length,
    daysFoodLogged: logged.length,
    avgKcal: ak, avgProtein: ap, avgCarbs: avgK("carbs"), avgFat: avgK("fat"), avgFibre: af,
    mealsCompleted: mealsDone, mealsPlanned,
    workoutsCompleted, workoutsPlanned,
    strength,
    avgWaterMl: wa,
    avgSleepH: mean(sleepDays),
    groceryExpense: expense,
    avgConsistency: mean(scores.map((s) => s.score)),
    gaps,
    suggestions: suggestions.length ? suggestions : ["Keep going – no specific issues detected this week."],
    daily: rangeKeys(weekStart, weekEnd).map((d) => {
      const n = dayNutrients(data.meals.get(d) ?? []);
      const s = data.sleep.get(d);
      return {
        date: d, kcal: Math.round(n.kcal), protein: round(n.protein), waterMl: (data.water.get(d) ?? []).reduce((a, w) => a + w.ml, 0),
        sleepH: s ? round(s.minutes / 60) : null, weight: daily.get(d) ?? null, score: scores.find((x) => x.date === d)?.score ?? 0,
      };
    }),
  };
}

const f1 = (n: number | null, dp = 1, suffix = "") => (n === null ? "–" : `${round(n, dp)}${suffix}`);

export function reportRows(r: WeeklyReport): [string, string][] {
  return [
    ["Week", `${formatDay(r.weekStart)} – ${formatDay(r.weekEnd, { day: "numeric", month: "short", year: "numeric" })}`],
    ["Starting weight", f1(r.startWeight, 1, " kg")],
    ["Ending weight", f1(r.endWeight, 1, " kg")],
    ["Average weight", f1(r.avgWeight, 2, " kg")],
    ["Weight change", r.weightChange === null ? "–" : `${r.weightChange >= 0 ? "+" : ""}${round(r.weightChange * 1000, 0)} g`],
    ["Weigh-ins", String(r.weighIns)],
    ["Days with food logged", String(r.daysFoodLogged)],
    ["Average daily calories", f1(r.avgKcal, 0, " kcal")],
    ["Average daily protein", f1(r.avgProtein, 0, " g")],
    ["Average carbs / fat / fibre", `${f1(r.avgCarbs, 0, " g")} / ${f1(r.avgFat, 0, " g")} / ${f1(r.avgFibre, 0, " g")}`],
    ["Meals completed", `${r.mealsCompleted} of ${r.mealsPlanned}`],
    ["Workouts completed", `${r.workoutsCompleted} of ${r.workoutsPlanned}`],
    ["Average water", f1(r.avgWaterMl, 0, " ml")],
    ["Average sleep", f1(r.avgSleepH, 1, " h")],
    ["Grocery expenses", `INR ${round(r.groceryExpense, 0)}`],
    ["Average consistency score", f1(r.avgConsistency, 0, " / 100")],
  ];
}

function csvCell(v: unknown) {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function reportToCsv(r: WeeklyReport): string {
  const lines: string[] = ["Metric,Value", ...reportRows(r).map(([k, v]) => `${csvCell(k)},${csvCell(v)}`), ""];
  lines.push("Date,Calories (kcal),Protein (g),Water (ml),Sleep (h),Weight (kg),Consistency");
  for (const d of r.daily) lines.push([d.date, d.kcal, d.protein, d.waterMl, d.sleepH ?? "", d.weight ?? "", d.score].map(csvCell).join(","));
  lines.push("", "Exercise,This week,Last week,Improved");
  for (const s of r.strength) lines.push([s.exercise, s.thisWeek, s.lastWeek, s.improved ? "yes" : "no"].map(csvCell).join(","));
  lines.push("", "Nutritional gaps");
  for (const g of r.gaps) lines.push(csvCell(g));
  lines.push("", "Suggestions for next week");
  for (const g of r.suggestions) lines.push(csvCell(g));
  return lines.join("\n");
}

const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Printable HTML; the app turns it into a PDF on the device with expo-print. */
export function reportToHtml(r: WeeklyReport): string {
  const rows = reportRows(r).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("");
  const list = (items: string[]) => (items.length ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "<p>–</p>");
  const strength = r.strength.map((s) => `${s.exercise}: ${s.thisWeek} (last week ${s.lastWeek})${s.improved ? " – improved" : ""}`);
  const daily = r.daily.map((d) => `<tr><td>${d.date}</td><td>${d.kcal}</td><td>${d.protein}</td><td>${d.waterMl}</td><td>${d.sleepH ?? "–"}</td><td>${d.weight ?? "–"}</td><td>${d.score}</td></tr>`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#111;margin:32px;font-size:12px}
h1{color:#047857;font-size:20px;margin:0 0 4px}h2{font-size:14px;margin:20px 0 6px;color:#065f46}
.muted{color:#666}table{border-collapse:collapse;width:100%}th,td{text-align:left;padding:5px 6px;border-bottom:1px solid #e5e7eb;vertical-align:top}
th{width:45%;font-weight:600}.daily th,.daily td{width:auto;font-size:11px}
</style></head><body>
<h1>FitGain – Weekly report</h1><p class="muted">Generated on this device. Estimates only – not medical advice.</p>
<table>${rows}</table>
<h2>Strength</h2>${list(strength)}
<h2>Areas to improve</h2>${list(r.gaps)}
<h2>Recommended adjustments for next week</h2>${list(r.suggestions)}
<h2>Daily log</h2><table class="daily"><tr><th>Date</th><th>kcal</th><th>Protein g</th><th>Water ml</th><th>Sleep h</th><th>Weight kg</th><th>Score</th></tr>${daily}</table>
</body></html>`;
}

export function reportToJson(r: WeeklyReport): string {
  return JSON.stringify({ format: "fitgain-weekly-report", version: 1, report: r }, null, 2);
}
