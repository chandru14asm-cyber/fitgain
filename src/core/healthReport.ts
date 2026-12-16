import type { FitGainDB } from "./db";
import type { Exercise, Profile } from "./types";
import { loadRange, targetsFor, type RangeData } from "./dayData";
import { dailyWeights, bmi, mean } from "./analytics";
import { dayNutrients } from "./mealLog";
import { addDays, diffDays, formatDay, rangeKeys, weekStart } from "./time";
import { round } from "./nutrition";

/**
 * Healthcare professional report. Everything in it comes from records on this phone.
 * Each section says what kind of data it is, so a doctor or dietitian can tell the
 * difference between a measurement, an estimate and something the user reported.
 * It never diagnoses, scores risk or predicts anything.
 */
export type DataKind = "measured" | "estimated" | "reported" | "calculated" | "missing";
export const KIND_LABEL: Record<DataKind, string> = {
  measured: "Measured", estimated: "Estimated", reported: "User-reported", calculated: "Calculated", missing: "Missing records",
};

export type Block =
  | { type: "kv"; rows: [string, string][] }
  | { type: "table"; head: string[]; rows: string[][] }
  | { type: "list"; items: string[] }
  | { type: "text"; text: string };

export const SECTION_IDS = ["weight", "nutrition", "diet", "exercise", "wellbeing", "sleep"] as const;
export type SectionId = (typeof SECTION_IDS)[number];
export const SECTION_LABEL: Record<SectionId, string> = {
  weight: "Weight and BMI", nutrition: "Nutrition intake", diet: "Dietary preferences", exercise: "Exercise history",
  wellbeing: "Appetite, energy and digestion", sleep: "Sleep",
};

export interface ReportSection { id: string; title: string; kinds: DataKind[]; blocks: Block[]; empty?: string }
export interface ReportOptions {
  from: string;
  to: string;
  sections: Record<SectionId, boolean>;
  /** private choices, all off unless the user turns them on */
  includeName: boolean;
  includeAgeSex: boolean;
  includeNotes: boolean;
}
export const defaultOptions = (from: string, to: string): ReportOptions => ({
  from, to, sections: { weight: true, nutrition: true, diet: true, exercise: true, wellbeing: true, sleep: true },
  includeName: false, includeAgeSex: false, includeNotes: false,
});

/** Extra sections (e.g. journal entries the user picked) can be passed in by other features. */
export interface ExtraSection extends ReportSection { }

export interface HealthReport {
  title: string;
  generatedOn: string;
  from: string;
  to: string;
  days: number;
  patient: [string, string][];
  sections: ReportSection[];
  missing: string[];
}

const f1 = (n: number | null, dp = 1) => (n === null ? "–" : String(round(n, dp)));

export function reportRange(preset: "30d" | "90d" | "6m" | "1y", today: string): { from: string; to: string } {
  const n = { "30d": 29, "90d": 89, "6m": 181, "1y": 364 }[preset];
  return { from: addDays(today, -n), to: today };
}

export async function loadReportData(db: FitGainDB, from: string, to: string) {
  const data = await loadRange(db, from, to);
  const profile = await db.profile.get("me");
  const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
  const prefs = await db.preferences.get("prefs");
  return { data, profile: profile ?? null, exercises, language: prefs?.language ?? "en" };
}

/** Builds the report. Pure: give it loaded data and options. */
export function buildHealthReport(
  input: { data: RangeData; profile: Profile | null; exercises: Map<string, Exercise> },
  opts: ReportOptions, today: string, extras: ExtraSection[] = [],
): HealthReport {
  const { data, profile, exercises } = input;
  const { from, to } = opts;
  if (from > to) throw new Error("The start date is after the end date.");
  const days = rangeKeys(from, to);
  const past = days.filter((d) => d <= today);
  const sections: ReportSection[] = [];
  const missing: string[] = [];

  const patient: [string, string][] = [];
  if (opts.includeName && profile?.name) patient.push(["Name", profile.name]);
  if (profile) {
    patient.push(["Height", `${f1(profile.heightCm, 0)} cm`]);
    if (opts.includeAgeSex) {
      if (profile.age) patient.push(["Age", `${profile.age}`]);
      patient.push(["Sex (as entered)", profile.gender]);
    }
  } else missing.push("No profile (height) is stored.");

  /* ---- Weight ---- */
  const wInRange = data.weights.filter((w) => w.date >= from && w.date <= to);
  const daily = dailyWeights(wInRange);
  const wDays = [...daily.keys()];
  if (opts.sections.weight) {
    if (!wDays.length) {
      sections.push({ id: "weight", title: "Weight and BMI", kinds: ["missing"], blocks: [], empty: "No weight was recorded in this period." });
    } else {
      const first = daily.get(wDays[0])!;
      const last = daily.get(wDays[wDays.length - 1])!;
      const byWeek = new Map<string, number[]>();
      for (const [d, kg] of daily) byWeek.set(weekStart(d), [...(byWeek.get(weekStart(d)) ?? []), kg]);
      const weeks = [...byWeek].sort(([a], [b]) => a.localeCompare(b));
      const h = profile?.heightCm;
      const blocks: Block[] = [
        { type: "kv", rows: [
          ["First recorded", `${f1(first)} kg (${formatDay(wDays[0], { day: "numeric", month: "short", year: "numeric" })})`],
          ["Latest recorded", `${f1(last)} kg (${formatDay(wDays[wDays.length - 1], { day: "numeric", month: "short", year: "numeric" })})`],
          ["Change over the period", `${last - first >= 0 ? "+" : ""}${f1(last - first)} kg`],
          ["Days with a weigh-in", `${wDays.length} of ${past.length}`],
          ["Lowest / highest", `${f1(Math.min(...daily.values()))} / ${f1(Math.max(...daily.values()))} kg`],
        ] },
        { type: "table", head: ["Week starting", "Weigh-ins", "Average weight (kg)", ...(h ? ["BMI (calculated)"] : [])],
          rows: weeks.map(([ws, v]) => [formatDay(ws, { day: "numeric", month: "short", year: "numeric" }), String(v.length), f1(mean(v)), ...(h ? [f1(bmi(mean(v)!, h))] : [])]) },
      ];
      if (h) blocks.push({ type: "text", text: "BMI is a simple height-to-weight screening number, calculated here from the recorded weights and height. It is not a diagnosis and does not describe body composition." });
      if (opts.includeNotes) {
        const notes = wInRange.filter((w) => w.note.trim()).map((w) => `${w.date}: ${w.note.trim()}`);
        if (notes.length) blocks.push({ type: "list", items: notes });
      }
      sections.push({ id: "weight", title: "Weight and BMI", kinds: ["measured", "calculated"], blocks });
      const gap = longestGap(wDays);
      if (gap > 14) missing.push(`No weigh-in for ${gap} days in a row.`);
    }
    if (wDays.length < Math.min(4, past.length)) missing.push(`Only ${wDays.length} weigh-in${wDays.length === 1 ? "" : "s"} in this period.`);
  }

  /* ---- Nutrition ---- */
  const logged = past.filter((d) => dayNutrients(data.meals.get(d) ?? []).kcal > 0);
  if (opts.sections.nutrition) {
    if (!logged.length) {
      sections.push({ id: "nutrition", title: "Nutrition intake", kinds: ["missing"], blocks: [], empty: "No food was logged in this period." });
      missing.push("No food logged in this period.");
    } else {
      const n = logged.map((d) => dayNutrients(data.meals.get(d) ?? []));
      const avg = (k: "kcal" | "protein" | "carbs" | "fat" | "fibre") => n.reduce((s, x) => s + x[k], 0) / n.length;
      const t = targetsFor(data.targets, to);
      sections.push({ id: "nutrition", title: "Nutrition intake", kinds: ["estimated"], blocks: [
        { type: "table", head: ["Per day, averaged over logged days", "Average", "Personal target"], rows: [
          ["Energy (kcal)", f1(avg("kcal"), 0), String(t.kcal)], ["Protein (g)", f1(avg("protein")), String(t.protein)],
          ["Carbohydrate (g)", f1(avg("carbs")), "–"], ["Fat (g)", f1(avg("fat")), "–"], ["Fibre (g)", f1(avg("fibre")), `${t.fibreMin}–${t.fibreMax}`],
        ] },
        { type: "text", text: `Food was logged on ${logged.length} of ${past.length} days. Values are estimated from a food database and the portions the user entered, so they are approximate. Days with no food logged are not counted as zero.` },
      ] });
      if (logged.length < past.length * 0.6) missing.push(`Food logged on only ${logged.length} of ${past.length} days, so averages may not represent a typical day.`);
    }
  }

  /* ---- Diet preferences ---- */
  if (opts.sections.diet && profile) {
    const rows: [string, string][] = [["Diet preference", profile.dietPreference || "–"]];
    if (profile.dietRules.length) rows.push(["Rules / restrictions entered", profile.dietRules.join("; ")]);
    if (profile.primaryGoal) rows.push(["Goal (as entered)", profile.primaryGoal]);
    sections.push({ id: "diet", title: "Dietary preferences", kinds: ["reported"], blocks: [{ type: "kv", rows }] });
  }

  /* ---- Exercise ---- */
  if (opts.sections.exercise) {
    const sessions = days.flatMap((d) => data.sessions.get(d) ?? []).filter((s) => s.status === "completed");
    const sets = data.sets.filter((s) => s.date >= from && s.date <= to);
    if (!sessions.length) {
      sections.push({ id: "exercise", title: "Exercise history", kinds: ["missing"], blocks: [], empty: "No completed workouts were recorded in this period." });
    } else {
      const weeksN = Math.max(1, diffDays(to, from) / 7);
      const byType = new Map<string, number>();
      for (const s of sessions) byType.set(s.type, (byType.get(s.type) ?? 0) + 1);
      const per = new Map<string, { sets: number; bestReps: number; bestKg: number; bestSec: number }>();
      for (const s of sets) {
        const p = per.get(s.exerciseId) ?? { sets: 0, bestReps: 0, bestKg: 0, bestSec: 0 };
        p.sets += 1; p.bestReps = Math.max(p.bestReps, s.reps ?? 0); p.bestKg = Math.max(p.bestKg, s.weightKg); p.bestSec = Math.max(p.bestSec, s.seconds ?? 0);
        per.set(s.exerciseId, p);
      }
      const blocks: Block[] = [
        { type: "kv", rows: [
          ["Completed sessions", String(sessions.length)],
          ["Average per week", f1(sessions.length / weeksN)],
          ...[...byType].map(([k, v]) => [`  ${k.replace(/_/g, " ")}`, String(v)] as [string, string]),
        ] },
      ];
      if (per.size) blocks.push({ type: "table", head: ["Exercise", "Sets logged", "Best set"], rows: [...per].sort((a, b) => b[1].sets - a[1].sets).slice(0, 15).map(([id, p]) => {
        const e = exercises.get(id);
        const best = e?.measure === "seconds" ? `${p.bestSec} s` : `${p.bestReps} reps${p.bestKg ? ` @ ${p.bestKg} kg` : ""}`;
        return [e?.name ?? id, String(p.sets), best];
      }) });
      const pain = sets.filter((s) => s.pain > 0);
      if (pain.length) {
        blocks.push({ type: "text", text: `The user marked pain or discomfort on ${pain.length} logged set${pain.length === 1 ? "" : "s"} (self-rated 1–10, highest ${Math.max(...pain.map((p) => p.pain))}).` });
        if (opts.includeNotes) {
          const notes = pain.filter((p) => p.painNote.trim()).map((p) => `${p.date} ${exercises.get(p.exerciseId)?.name ?? p.exerciseId}: ${p.painNote.trim()}`);
          if (notes.length) blocks.push({ type: "list", items: notes });
        }
      }
      sections.push({ id: "exercise", title: "Exercise history", kinds: ["reported", "measured"], blocks });
    }
  }

  /* ---- Appetite, energy, digestion (user-reported) ---- */
  if (opts.sections.wellbeing) {
    const ms = data.measurements.filter((m) => m.date >= from && m.date <= to);
    const rate = (k: "appetite" | "energy" | "digestion") => mean(ms.map((m) => m[k]).filter((x): x is number => x !== null));
    const any = ms.some((m) => m.appetite !== null || m.energy !== null || m.digestion !== null || m.symptoms.trim());
    if (!any) {
      sections.push({ id: "wellbeing", title: "Appetite, energy and digestion", kinds: ["missing"], blocks: [], empty: "The user recorded no appetite, energy or digestion ratings in this period." });
    } else {
      const blocks: Block[] = [{ type: "table", head: ["Self-rating (1 = poor, 5 = good)", "Average", "Entries"], rows: [
        ["Appetite", f1(rate("appetite")), String(ms.filter((m) => m.appetite !== null).length)],
        ["Energy", f1(rate("energy")), String(ms.filter((m) => m.energy !== null).length)],
        ["Digestive comfort", f1(rate("digestion")), String(ms.filter((m) => m.digestion !== null).length)],
      ] }];
      const sym = ms.filter((m) => m.symptoms.trim());
      if (sym.length) {
        blocks.push({ type: "text", text: `The user wrote symptom notes on ${sym.length} day${sym.length === 1 ? "" : "s"}.` });
        if (opts.includeNotes) blocks.push({ type: "list", items: sym.map((m) => `${m.date}: ${m.symptoms.trim()}`) });
      }
      sections.push({ id: "wellbeing", title: "Appetite, energy and digestion", kinds: ["reported"], blocks });
    }
  }

  /* ---- Sleep ---- */
  if (opts.sections.sleep) {
    const ss = days.map((d) => data.sleep.get(d)).filter((s): s is NonNullable<typeof s> => !!s);
    if (!ss.length) {
      sections.push({ id: "sleep", title: "Sleep", kinds: ["missing"], blocks: [], empty: "No sleep was recorded in this period." });
      missing.push("No sleep records in this period.");
    } else {
      const q = ss.map((s) => s.quality).filter((x): x is number => x !== null);
      const blocks: Block[] = [{ type: "kv", rows: [
        ["Nights recorded", `${ss.length} of ${past.length}`],
        ["Average sleep", `${f1(mean(ss.map((s) => s.minutes / 60)))} h`],
        ["Shortest / longest", `${f1(Math.min(...ss.map((s) => s.minutes / 60)))} / ${f1(Math.max(...ss.map((s) => s.minutes / 60)))} h`],
        ["Average self-rated quality (1–5)", q.length ? f1(mean(q)) : "–"],
      ] }];
      if (opts.includeNotes) {
        const notes = ss.filter((s) => s.note.trim()).map((s) => `${s.date}: ${s.note.trim()}`);
        if (notes.length) blocks.push({ type: "list", items: notes });
      }
      sections.push({ id: "sleep", title: "Sleep", kinds: ["reported"], blocks });
    }
  }

  for (const x of extras) sections.push(x);

  return { title: "FitGain health summary", generatedOn: today, from, to, days: days.length, patient, sections, missing };
}

function longestGap(sortedDates: string[]): number {
  let g = 0;
  for (let i = 1; i < sortedDates.length; i++) g = Math.max(g, diffDays(sortedDates[i], sortedDates[i - 1]) - 1);
  return g;
}

/* ---------------- Rendering ---------------- */
const esc = (x: string) => x.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function blockHtml(b: Block): string {
  switch (b.type) {
    case "kv": return `<table class="kv">${b.rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table>`;
    case "table": return `<table><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${b.rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>`;
    case "list": return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
    case "text": return `<p class="note">${esc(b.text)}</p>`;
  }
}

/** Printable HTML; the app turns it into a PDF on the device with expo-print. No network is used. */
export function healthReportToHtml(r: HealthReport): string {
  const range = `${formatDay(r.from, { day: "numeric", month: "short", year: "numeric" })} – ${formatDay(r.to, { day: "numeric", month: "short", year: "numeric" })}`;
  const sections = r.sections.map((s) => `<h2>${esc(s.title)} ${s.kinds.map((k) => `<span class="tag ${k}">${KIND_LABEL[k]}</span>`).join(" ")}</h2>${s.empty ? `<p class="muted">${esc(s.empty)}</p>` : ""}${s.blocks.map(blockHtml).join("")}`).join("");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#111;margin:28px;font-size:12px;line-height:1.35}
h1{color:#047857;font-size:20px;margin:0 0 2px}h2{font-size:14px;margin:18px 0 6px;color:#065f46;page-break-after:avoid}
.muted{color:#666}.note{color:#444;margin:6px 0}table{border-collapse:collapse;width:100%;margin:4px 0}
th,td{text-align:left;padding:4px 6px;border-bottom:1px solid #e5e7eb;vertical-align:top}.kv th{width:42%;font-weight:600}
.tag{font-size:9px;font-weight:600;border-radius:8px;padding:1px 6px;border:1px solid #999;color:#444;vertical-align:middle}
.tag.measured{border-color:#047857;color:#047857}.tag.estimated{border-color:#b45309;color:#b45309}.tag.reported{border-color:#1d4ed8;color:#1d4ed8}.tag.missing{border-color:#b91c1c;color:#b91c1c}
.box{border:1px solid #d1d5db;border-radius:6px;padding:8px 10px;margin:10px 0}tr{page-break-inside:avoid}
</style></head><body>
<h1>${esc(r.title)}</h1><div class="muted">Period: ${esc(range)} (${r.days} days) · Prepared on ${esc(r.generatedOn)}</div>
${r.patient.length ? `<div class="box"><table class="kv">${r.patient.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</table></div>` : ""}
<div class="box"><b>How to read this report.</b> <span class="tag measured">Measured</span> values were recorded by the user on a scale or tape.
<span class="tag estimated">Estimated</span> values come from a food database and the portions entered.
<span class="tag reported">User-reported</span> values are the user's own ratings and notes.
<span class="tag">Calculated</span> values are derived from the above. Where nothing was recorded the report says so.</div>
${sections}
<h2>Missing or limited records <span class="tag missing">${KIND_LABEL.missing}</span></h2>${r.missing.length ? `<ul>${r.missing.map((m) => `<li>${esc(m)}</li>`).join("")}</ul>` : `<p class="muted">No significant gaps were found in the sections included.</p>`}
<p class="note">This summary was generated by the user from a personal tracking app. It contains no diagnosis, interpretation or prediction, and is not a substitute for clinical measurement. Please interpret it alongside a proper clinical assessment.</p>
</body></html>`;
}
