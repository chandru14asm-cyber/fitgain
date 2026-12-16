import type { BodyMeasurement, Recommendation, Targets } from "./types";
import type { RangeData } from "./dayData";
import { targetsFor } from "./dayData";
import { dayNutrients } from "./mealLog";
import { avg7, dailyWeights } from "./analytics";
import { addDays, rangeKeys, uid } from "./time";
import { round } from "./nutrition";
import { LEGACY_FOCUS, type GoalFocus } from "./personal/goalFocus";

/**
 * Transparent rule-based recommendations. Each one states the data behind it.
 * Nothing here changes targets or plans – the UI asks for approval first.
 * These are general fitness suggestions, not medical advice.
 */
export interface Rec extends Omit<Recommendation, "id" | "status" | "createdAt" | "date"> {
  data: Record<string, number | string | null>;
  action?: { type: "increase_kcal"; kcal: number } | { type: "review_kcal" };
}

/** Food ideas, tagged with what they contain so a suggestion never names a food the person's diet or allergies exclude. */
type Idea = { text: string; classes: ("plant" | "dairy" | "egg")[]; allergens: string[] };
const ADDITIONS: Idea[] = [
  { text: "1 banana + 150 ml milk (≈190 kcal, 6 g protein)", classes: ["plant", "dairy"], allergens: ["milk"] },
  { text: "30 g roasted peanuts (≈170 kcal, 7 g protein)", classes: ["plant"], allergens: ["peanut"] },
  { text: "1 extra chapati with 1 tsp ghee (≈165 kcal)", classes: ["plant", "dairy"], allergens: ["wheat", "milk"] },
  { text: "1 tsp ghee on rice + 1 banana (≈150 kcal)", classes: ["plant", "dairy"], allergens: ["milk"] },
  { text: "Ragi banana porridge instead of plain milk at bedtime (+≈200 kcal)", classes: ["plant", "dairy"], allergens: ["milk"] },
  { text: "1 extra chapati with 1 tsp oil (≈150 kcal)", classes: ["plant"], allergens: ["wheat"] },
  { text: "1 banana + 2 dates (≈160 kcal)", classes: ["plant"], allergens: [] },
];
const PROTEINS: Idea[] = [
  { text: "2 boiled eggs ≈ 13 g protein", classes: ["egg"], allergens: ["egg"] },
  { text: "40 g dry soya chunks (curry) ≈ 21 g protein", classes: ["plant"], allergens: ["soy"] },
  { text: "1 cup chickpea or green gram sundal ≈ 13–15 g protein", classes: ["plant"], allergens: [] },
  { text: "250 ml milk ≈ 7.5 g protein; 200 g curd ≈ 6 g", classes: ["dairy"], allergens: ["milk"] },
  { text: "100 g paneer ≈ 19 g protein (pricier)", classes: ["dairy"], allergens: ["milk"] },
  { text: "30 g peanuts ≈ 7 g protein", classes: ["plant"], allergens: ["peanut"] },
  { text: "1 cup cooked dal ≈ 9 g protein", classes: ["plant"], allergens: [] },
];
const fits = (f: GoalFocus) => (i: Idea) => (!f.dietClasses || i.classes.every((c) => f.dietClasses!.includes(c))) && !i.allergens.some((a) => f.allergens.includes(a));
export const ideasFor = (f: GoalFocus) => ({ additions: ADDITIONS.filter(fits(f)).map((i) => i.text), protein: PROTEINS.filter(fits(f)).map((i) => i.text) });
/** Ideas for the original profile (kept for existing screens). */
export const ADDITION_IDEAS_150_250 = ADDITIONS.slice(0, 5).map((i) => i.text);
export const PROTEIN_IDEAS = PROTEINS.slice(0, 6).map((i) => i.text);

/**
 * Rules follow the active profile's goals (`data.focus`): weight-gain advice is
 * only given when weight gain is a goal, and so on. Missing logs are never read
 * as "not done": a rule either asks for more logging or says nothing.
 */
export function evaluate(data: RangeData, today: string, symptoms: BodyMeasurement[] = []): Rec[] {
  const recs: Rec[] = [];
  const focus = data.focus ?? LEGACY_FOCUS;
  const ideas = ideasFor(focus);
  const gainGoal = focus.weight === "gain";
  const daily = dailyWeights(data.weights);
  const tNow: Targets = targetsFor(data.targets, today);

  // --- logging completeness
  const week = (end: string) => rangeKeys(addDays(end, -6), end);
  const loggedDays = (days: string[]) => days.filter((d) => dayNutrients(data.meals.get(d) ?? []).kcal > 0);
  const lastWeek = week(addDays(today, -1));
  const prevWeek = week(addDays(today, -8));
  const lw = loggedDays(lastWeek);
  const pw = loggedDays(prevWeek);
  const weighIns = (days: string[]) => days.filter((d) => daily.has(d)).length;
  const loggingComplete = lw.length >= 5 && pw.length >= 5 && weighIns(lastWeek) >= 3 && weighIns(prevWeek) >= 3;

  const avgOf = (days: string[], k: "kcal" | "protein") => {
    if (!days.length) return null;
    return days.reduce((s, d) => s + dayNutrients(data.meals.get(d) ?? [])[k], 0) / days.length;
  };
  const kcalAvg = avgOf(lw, "kcal");
  const protAvg = avgOf(lw, "protein");

  // --- weight trend (7-day averages)
  const a0 = avg7(daily, addDays(today, -1));
  const a1 = avg7(daily, addDays(today, -8));
  const a2 = avg7(daily, addDays(today, -15));
  const g1 = a0 !== null && a1 !== null ? a0 - a1 : null;
  const g2 = a1 !== null && a2 !== null ? a1 - a2 : null;

  // Rule 1: plateau (only when gaining weight is a goal)
  if (gainGoal && g1 !== null && g2 !== null && g1 <= 0.05 && g2 <= 0.05 && g1 > -0.3 && g2 > -0.3) {
    if (!loggingComplete) {
      recs.push({
        ruleId: "plateau_incomplete", severity: "info", title: "Weight is flat – log more to get advice",
        reason: `7-day average changed ${round(g2 * 1000, 0)} g then ${round(g1 * 1000, 0)} g over the last two weeks, but food or weight logging is incomplete (${lw.length}/7 and ${pw.length}/7 food days, ${weighIns(lastWeek)} and ${weighIns(prevWeek)} weigh-ins).`,
        suggestion: "Log meals at least 5 days a week and weigh in 3+ mornings a week so the advice is based on real intake.",
        data: { g1, g2, loggedLastWeek: lw.length, loggedPrevWeek: pw.length },
      });
    } else if (kcalAvg !== null && kcalAvg < tNow.kcal * 0.9) {
      recs.push({
        ruleId: "plateau_adherence", severity: "action", title: "Weight is flat – eat the full plan first",
        reason: `No gain in the 7-day average for two weeks (${round(g2 * 1000, 0)} g, ${round(g1 * 1000, 0)} g). Logged intake averaged ${Math.round(kcalAvg)} kcal, ${Math.round((kcalAvg / tNow.kcal) * 100)} % of your ${tNow.kcal} kcal target.`,
        suggestion: "Before raising the target, aim to complete all planned meals. Check which meals are most often skipped on the Progress tab.",
        data: { g1, g2, kcalAvg },
      });
    } else {
      recs.push({
        ruleId: "plateau_increase", severity: "action", title: "Consider +150–250 kcal per day",
        reason: `Two weeks without an increase in the 7-day average (${round(g2 * 1000, 0)} g, ${round(g1 * 1000, 0)} g) while eating ${kcalAvg ? Math.round(kcalAvg) : "?"} kcal/day with complete logging.`,
        suggestion: `${ideas.additions.length ? `Add one of: ${ideas.additions.slice(0, 3).join("; ")}. ` : ""}You can apply a +200 kcal target change below – only if you approve.`,
        data: { g1, g2, kcalAvg }, action: { type: "increase_kcal", kcal: 200 },
      });
    }
  }

  // Rule 2: protein consistently low
  const lowProtDays = lw.filter((d) => dayNutrients(data.meals.get(d) ?? []).protein < tNow.protein * 0.9).length;
  if (lw.length >= 4 && lowProtDays >= Math.ceil(lw.length * 0.6)) {
    recs.push({
      ruleId: "protein_low", severity: "action", title: "Protein is below target on most days",
      reason: `${lowProtDays} of ${lw.length} logged days were under 90 % of ${tNow.protein} g (average ${protAvg ? Math.round(protAvg) : "?"} g).`,
      suggestion: ideas.protein.length ? `Options that fit your food settings: ${ideas.protein.slice(0, 4).join("; ")}.` : "Look at the protein-rich foods allowed in your food settings (Food preferences).",
      data: { lowProtDays, loggedDays: lw.length, protAvg },
    });
  }

  // Rule 3: gaining faster than target (weight-gain goal with a set range)
  const maxKg = tNow.weeklyGainMaxG / 1000;
  if (gainGoal && maxKg > 0 && g1 !== null && g2 !== null && g1 > maxKg && g2 > maxKg) {
    recs.push({
      ruleId: "gain_fast", severity: "action", title: "Gaining faster than your target range",
      reason: `7-day average rose ${round(g2 * 1000, 0)} g and ${round(g1 * 1000, 0)} g in the last two weeks, above your ${tNow.weeklyGainMaxG} g/week upper limit.`,
      suggestion: "Review the trend for another week (water and salt can cause jumps). If it continues, consider reducing the calorie target by 150–250 kcal to favour lean gain.",
      data: { g1, g2 }, action: { type: "review_kcal" },
    });
  }

  // Rule 4: unintended loss (not for a weight-management goal: see rule 4b)
  if (focus.weight !== "loss" && g1 !== null && g1 <= -0.3 && (g2 === null || g2 <= 0)) {
    recs.push({
      ruleId: "weight_loss", severity: "health", title: "Weight is going down",
      reason: `The 7-day average fell ${round(Math.abs(g1) * 1000, 0)} g in the last week${g2 !== null ? ` after ${round(g2 * 1000, 0)} g the week before` : ""}${gainGoal ? ", while your goal is to gain" : focus.weight === "maintain" ? ", while your goal is to keep your weight steady" : ""}.`,
      suggestion: "If this is unintentional, or you also have loss of appetite, fatigue, digestive problems or illness, please consult a qualified doctor or registered dietitian.",
      data: { g1, g2 },
    });
  }

  // Rule 4b: weight management – losing quickly is not the aim
  if (focus.weight === "loss" && a0 !== null && g1 !== null && g2 !== null && g1 < -0.01 * a0 && g2 < -0.01 * a0) {
    recs.push({
      ruleId: "loss_fast", severity: "health", title: "Weight is dropping quickly",
      reason: `The 7-day average fell ${round(Math.abs(g2) * 1000, 0)} g and then ${round(Math.abs(g1) * 1000, 0)} g, more than 1 % of your weight each week.`,
      suggestion: "Slower change is easier to keep. Make sure you are eating enough, and talk to a doctor or registered dietitian if the loss isn't intended or you feel unwell.",
      data: { g1, g2 },
    });
  }

  // Rule 5: concerning symptoms logged
  const recent = symptoms.filter((m) => m.date >= addDays(today, -13));
  const flagged = recent.filter((m) => (m.symptoms && m.symptoms.trim().length > 0) || (m.digestion !== null && m.digestion <= 2) || (m.energy !== null && m.energy <= 1) || (m.appetite !== null && m.appetite <= 1));
  if (flagged.length >= 2 || flagged.some((m) => m.symptoms.trim().length > 0)) {
    recs.push({
      ruleId: "symptoms", severity: "health", title: "Symptoms recorded – consider professional advice",
      reason: `You logged ${flagged.length} check-in(s) in the last 2 weeks with symptoms, very low energy/appetite or poor digestion.`,
      suggestion: "FitGain cannot assess symptoms. Please speak to a qualified healthcare professional, especially if they persist or worsen.",
      data: { flagged: flagged.length },
    });
  }

  // Rule 6: sleep
  const sleeps = lastWeek.map((d) => data.sleep.get(d)).filter(Boolean).map((s) => s!.minutes / 60);
  if (sleeps.length >= 4) {
    const avg = sleeps.reduce((a, b) => a + b, 0) / sleeps.length;
    if (avg < tNow.sleepHours - 1) {
      recs.push({
        ruleId: "sleep_low", severity: "info", title: "Sleep is short for recovery",
        reason: `Average ${avg.toFixed(1)} h over ${sleeps.length} logged nights (target ${tNow.sleepHours} h).`,
        suggestion: "Keep a fixed bedtime and avoid screens 30 minutes before bed. Hold workout progression until sleep improves.",
        data: { avg },
      });
    }
  }

  // Rule 7: workouts (only where strength training is part of the goals; a missing log is not a missed session)
  const strength = lastWeek.filter((d) => (data.sessions.get(d) ?? []).some((s) => s.type === "strength" && s.status === "completed")).length;
  const anyWorkoutLogged = lastWeek.some((d) => (data.sessions.get(d) ?? []).length > 0);
  if (focus.strength && anyWorkoutLogged && strength < tNow.strengthDaysPerWeek) {
    recs.push({
      ruleId: "workouts_low", severity: "info", title: "Fewer strength sessions logged than planned",
      reason: `${strength} of ${tNow.strengthDaysPerWeek} planned strength sessions are logged as done in the last 7 days. If you trained without logging it, log it so this stays accurate.`,
      suggestion: `${focus.weight === "gain" || focus.kinds.includes("muscle") ? "Building muscle needs regular training alongside food. " : "Regular sessions keep strength improving. "}Use beginner mode on busy days – a short session still counts.`,
      data: { strength },
    });
  }

  // Rule 8: water
  const waters = lastWeek.map((d) => (data.water.get(d) ?? []).reduce((a, w) => a + w.ml, 0)).filter((x) => x > 0);
  if (waters.length >= 4) {
    const avg = waters.reduce((a, b) => a + b, 0) / waters.length;
    if (avg < tNow.waterMl * 0.7) {
      recs.push({
        ruleId: "water_low", severity: "info", title: "Water intake is low",
        reason: `Average ${Math.round(avg)} ml on ${waters.length} logged days (target ${tNow.waterMl} ml).`,
        suggestion: "Drink a glass (250 ml) with every meal and use water reminders.",
        data: { avg },
      });
    }
  }
  return recs;
}

export function toRecord(r: Rec, today: string): Recommendation {
  return { id: uid("rec"), date: today, ruleId: r.ruleId, title: r.title, reason: r.reason, suggestion: r.suggestion, severity: r.severity, status: "new", createdAt: Date.now() };
}
