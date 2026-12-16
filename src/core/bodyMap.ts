import type { BodyMeasurement, Exercise, ProgressPhoto } from "./types";
import { addDays } from "./time";

export const REGIONS = ["shoulders", "chest", "upperArm", "forearm", "waist", "back", "thigh", "calf"] as const;
export type Region = (typeof REGIONS)[number];

export const REGION_LABEL: Record<Region, string> = {
  shoulders: "Shoulders", chest: "Chest", upperArm: "Upper arms", forearm: "Forearms", waist: "Waist", back: "Back", thigh: "Thighs", calf: "Calves",
};

/** Which measurement field(s) feed each region. Back has no tape measurement, so it never shows a number. */
export const REGION_FIELDS: Record<Region, (keyof BodyMeasurement)[]> = {
  shoulders: ["shoulders"], chest: ["chest"], upperArm: ["bicepsL", "bicepsR"], forearm: ["forearm"],
  waist: ["waist"], back: [], thigh: ["thigh"], calf: ["calf"],
};

/** Words in exercise muscle lists that relate to each region. */
const MUSCLE_WORDS: Record<Region, string[]> = {
  shoulders: ["shoulder", "deltoid"], chest: ["chest", "pec"], upperArm: ["bicep", "tricep", "brachialis"], forearm: ["forearm", "grip"],
  waist: ["core", "abs", "oblique"], back: ["back", "lat", "spine", "trap", "rhomboid"],
  thigh: ["quad", "hamstring", "glute", "adductor", "leg", "hip"], calf: ["calf", "calves", "leg"],
};

export const BACK_VIEW: Region[] = ["shoulders", "upperArm", "forearm", "back", "waist", "thigh", "calf"];
export const FRONT_VIEW: Region[] = ["shoulders", "chest", "upperArm", "forearm", "waist", "thigh", "calf"];

export const PERIODS = [
  { key: "7", label: "7 days", days: 7 }, { key: "30", label: "30 days", days: 30 }, { key: "90", label: "90 days", days: 90 },
  { key: "180", label: "6 months", days: 182 }, { key: "365", label: "1 year", days: 365 },
] as const;

/** Tape-measure noise is about half a centimetre, so smaller moves are shown as "steady". */
export const STEADY_BAND_CM = 0.5;

export interface RegionPoint { date: string; value: number }

/** One value per measurement date. Arms average the sides that were measured. */
export function regionSeries(region: Region, ms: BodyMeasurement[]): RegionPoint[] {
  const fields = REGION_FIELDS[region];
  const out: RegionPoint[] = [];
  for (const m of [...ms].sort((a, b) => a.date.localeCompare(b.date))) {
    const vals = fields.map((f) => m[f]).filter((v): v is number => typeof v === "number");
    if (vals.length === 0) continue;
    const v = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
    const last = out[out.length - 1];
    if (last && last.date === m.date) last.value = v; else out.push({ date: m.date, value: v });
  }
  return out;
}

export type Change = "up" | "down" | "steady" | "none";

export interface RegionChange {
  region: Region;
  latest: RegionPoint | null;
  baseline: RegionPoint | null;
  deltaCm: number | null;
  change: Change;
  /** true when the baseline is the first record inside the period rather than one from before it */
  baselineInsidePeriod: boolean;
}

export function regionChange(region: Region, ms: BodyMeasurement[], from: string, to: string): RegionChange {
  const series = regionSeries(region, ms);
  const upTo = series.filter((p) => p.date <= to);
  const latest = upTo.length ? upTo[upTo.length - 1] : null;
  const before = series.filter((p) => p.date <= from);
  let baseline: RegionPoint | null = before.length ? before[before.length - 1] : null;
  let inside = false;
  if (!baseline) {
    baseline = series.find((p) => p.date > from && p.date <= to) ?? null;
    inside = baseline !== null;
  }
  if (!latest || !baseline || latest.date === baseline.date || latest.date < from) {
    return { region, latest, baseline, deltaCm: null, change: "none", baselineInsidePeriod: inside };
  }
  const delta = Math.round((latest.value - baseline.value) * 10) / 10;
  const change: Change = Math.abs(delta) < STEADY_BAND_CM ? "steady" : delta > 0 ? "up" : "down";
  return { region, latest, baseline, deltaCm: delta, change, baselineInsidePeriod: inside };
}

export function periodRange(today: string, key: string, custom?: { from: string; to: string }): { from: string; to: string } {
  if (key === "custom" && custom) return custom;
  const p = PERIODS.find((x) => x.key === key) ?? PERIODS[1];
  return { from: addDays(today, -p.days), to: today };
}

/** Neutral colours on purpose: a bigger number could be muscle or fat, so up is never "good" or "bad". */
export const CHANGE_LABEL: Record<Change, string> = { up: "Measured larger", down: "Measured smaller", steady: "About the same", none: "Not enough measurements" };

export function relatedExercises(region: Region, exercises: Exercise[]): Exercise[] {
  const words = MUSCLE_WORDS[region];
  return exercises.filter((e) => e.kind === "strength" && e.muscles.some((m) => words.some((w) => m.toLowerCase().includes(w))));
}

export function photosNear(photos: ProgressPhoto[], from: string, to: string, region: Region): ProgressPhoto[] {
  const view = region === "back" ? "back" : null;
  return photos.filter((p) => p.date >= from && p.date <= to && (!view || p.view === view)).sort((a, b) => a.date.localeCompare(b.date));
}
