import type { Profile, Targets, WeightRecord } from "./types";
import { addDays, diffDays, rangeKeys } from "./time";
import { round } from "./nutrition";

/* ------------------------------------------------------------------ */
/* BMI                                                                */
/* ------------------------------------------------------------------ */
export function bmi(kg: number, heightCm: number): number {
  if (kg <= 0 || heightCm <= 0) throw new Error("Weight and height must be positive");
  const m = heightCm / 100;
  return kg / (m * m);
}

/** WHO adult BMI classification. Classification only – not a diagnosis. */
export function bmiCategory(v: number): { label: string; tone: "low" | "ok" | "high" } {
  if (v < 16) return { label: "Underweight (thinness, severe)", tone: "low" };
  if (v < 17) return { label: "Underweight (thinness, moderate)", tone: "low" };
  if (v < 18.5) return { label: "Underweight (thinness, mild)", tone: "low" };
  if (v < 25) return { label: "Normal range", tone: "ok" };
  if (v < 30) return { label: "Overweight (pre-obese)", tone: "high" };
  return { label: "Obese", tone: "high" };
}

export function weightForBmi(targetBmi: number, heightCm: number) {
  const m = heightCm / 100;
  return targetBmi * m * m;
}

/* ------------------------------------------------------------------ */
/* Energy estimate (reference only, never auto-applied)               */
/* ------------------------------------------------------------------ */
export const ACTIVITY_FACTORS = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 } as const;

/** Mifflin–St Jeor resting energy estimate × activity factor. */
export function estimateMaintenance(p: Pick<Profile, "gender" | "age" | "activityLevel" | "heightCm">, kg: number): { bmr: number; tdee: number } | null {
  if (!p.age || !p.activityLevel) return null;
  const s = p.gender === "male" ? 5 : p.gender === "female" ? -161 : -78;
  const bmr = 10 * kg + 6.25 * p.heightCm - 5 * p.age + s;
  return { bmr: Math.round(bmr), tdee: Math.round(bmr * ACTIVITY_FACTORS[p.activityLevel]) };
}

/* ------------------------------------------------------------------ */
/* Weight series                                                      */
/* ------------------------------------------------------------------ */
/** One value per day (mean of that day's weigh-ins). */
export function dailyWeights(records: Pick<WeightRecord, "date" | "kg">[]): Map<string, number> {
  const acc = new Map<string, { s: number; n: number }>();
  for (const r of records) {
    const a = acc.get(r.date) ?? { s: 0, n: 0 };
    a.s += r.kg;
    a.n += 1;
    acc.set(r.date, a);
  }
  const out = new Map<string, number>();
  for (const [d, a] of [...acc].sort(([x], [y]) => x.localeCompare(y))) out.set(d, a.s / a.n);
  return out;
}

/**
 * Trailing 7-day average ending on `date`. Needs at least `minPoints`
 * weigh-ins in the window, otherwise null (insufficient data).
 */
export function avg7(daily: Map<string, number>, date: string, minPoints = 3): number | null {
  let s = 0;
  let n = 0;
  for (let i = 0; i < 7; i++) {
    const v = daily.get(addDays(date, -i));
    if (v !== undefined) {
      s += v;
      n++;
    }
  }
  return n >= minPoints ? s / n : null;
}

export function avgSeries(daily: Map<string, number>, from: string, to: string, minPoints = 3) {
  return rangeKeys(from, to).map((d) => ({ date: d, weight: daily.get(d) ?? null, avg7: avg7(daily, d, minPoints) }));
}

/** Change of the 7-day average over the 7 days ending `date` (kg). */
export function weeklyChange(daily: Map<string, number>, date: string): number | null {
  const a = avg7(daily, date);
  const b = avg7(daily, addDays(date, -7));
  if (a === null || b === null) return null;
  return a - b;
}

export function linearRegression(points: { x: number; y: number }[]) {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) ** 2;
  }
  if (den === 0) return null;
  const slope = num / den;
  return { slope, intercept: my - slope * mx };
}

export interface Forecast {
  status: "ok" | "insufficient" | "not_gaining" | "reached";
  message: string;
  slopeKgPerWeek?: number;
  etaDate?: string;
  points?: { date: string; forecast: number }[];
}

/**
 * Forecast a target date from the trend of the last 28 days.
 * Requires ≥10 weigh-ins spanning ≥14 days; otherwise says so instead of guessing.
 */
export function forecastTarget(daily: Map<string, number>, today: string, targetKg: number): Forecast {
  const from = addDays(today, -27);
  const pts = [...daily].filter(([d]) => d >= from && d <= today).map(([d, kg]) => ({ x: diffDays(d, from), y: kg, d }));
  if (pts.length < 10 || diffDays(pts[pts.length - 1].d, pts[0].d) < 14) {
    return { status: "insufficient", message: `Need at least 10 weigh-ins over 14+ days in the last 4 weeks (have ${pts.length}).` };
  }
  const reg = linearRegression(pts)!;
  const current = reg.intercept + reg.slope * diffDays(today, from);
  const perWeek = reg.slope * 7;
  if (current >= targetKg) return { status: "reached", message: "Trend is at or above this target.", slopeKgPerWeek: perWeek };
  if (reg.slope <= 0.005) {
    return { status: "not_gaining", message: `Trend is ${round(perWeek * 1000, 0)} g/week – no forecast until weight is trending up.`, slopeKgPerWeek: perWeek };
  }
  const days = Math.ceil((targetKg - current) / reg.slope);
  if (days > 3 * 365) return { status: "not_gaining", message: "At the current trend this target is more than 3 years away.", slopeKgPerWeek: perWeek };
  const etaDate = addDays(today, days);
  const points: { date: string; forecast: number }[] = [];
  for (let i = 0; i <= days; i += Math.max(1, Math.floor(days / 30))) points.push({ date: addDays(today, i), forecast: round(current + reg.slope * i, 2) });
  points.push({ date: etaDate, forecast: targetKg });
  return { status: "ok", message: `About ${round(perWeek * 1000, 0)} g/week. Estimate only – real progress is not linear.`, slopeKgPerWeek: perWeek, etaDate, points };
}

export function latestWeight(records: Pick<WeightRecord, "date" | "time" | "kg">[]): { kg: number; date: string } | null {
  if (!records.length) return null;
  const r = [...records].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).at(-1)!;
  return { kg: r.kg, date: r.date };
}

export function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

/**
 * Starting targets for a NEW profile, until the goal-based nutrition engine
 * sets them. Maintenance energy (Mifflin–St Jeor × activity), protein 1.0 g/kg,
 * fat 30% of energy, carbohydrate the rest, fibre 25–35 g, water ≈ 35 ml/kg,
 * 2 strength days (adult activity guidelines). Estimates, editable; no surplus
 * or deficit is assumed because no goal has been chosen yet.
 */
export function starterTargets(p: Pick<Profile, "gender" | "age" | "activityLevel" | "heightCm">, kg: number, from = "2000-01-01"): Targets | null {
  const e = estimateMaintenance(p, kg);
  if (!e) return null;
  const kcal = Math.min(6000, Math.max(1200, Math.round(e.tdee / 50) * 50));
  const protein = Math.min(400, Math.max(20, Math.round(kg)));
  const fat = Math.round((kcal * 0.3) / 9);
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const waterMl = Math.min(4000, Math.max(1500, Math.round((kg * 35) / 100) * 100));
  return { id: `t_${from}`, effectiveFrom: from, kcal, protein, carbs, fat, fibreMin: 25, fibreMax: 35, waterMl, sleepHours: 8, weeklyGainMinG: 0, weeklyGainMaxG: 0, strengthDaysPerWeek: 2 };
}
