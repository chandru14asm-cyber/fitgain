import type { BodyMeasurement, Recommendation, Targets } from "./types";
import type { RangeData } from "./dayData";
import { targetsFor } from "./dayData";
import { dayNutrients } from "./mealLog";
import { avg7, dailyWeights } from "./analytics";
import { addDays, rangeKeys, uid } from "./time";
import { round } from "./nutrition";

/**
 * Transparent rule-based recommendations. Each one states the data behind it.
 * Nothing here changes targets or plans – the UI asks for approval first.
 * These are general fitness suggestions, not medical advice.
 */
export interface Rec extends Omit<Recommendation, "id" | "status" | "createdAt" | "date"> {
  data: Record<string, number | string | null>;
  action?: { type: "increase_kcal"; kcal: number } | { type: "review_kcal" };
}

export const ADDITION_IDEAS_150_250 = [
  "1 banana + 150 ml milk (≈190 kcal, 6 g protein)",
  "30 g roasted peanuts (≈170 kcal, 7 g protein)",
  "1 extra chapati with 1 tsp ghee (≈165 kcal)",
  "1 tsp ghee on rice + 1 banana (≈150 kcal)",
  "Ragi banana porridge instead of plain milk at bedtime (+≈200 kcal)",
];
export const PROTEIN_IDEAS = [
  "2 boiled eggs ≈ 13 g protein",
  "40 g dry soya chunks (curry) ≈ 21 g protein",
  "1 cup chickpea or green gram sundal ≈ 13–15 g protein",
  "250 ml milk ≈ 7.5 g protein; 200 g curd ≈ 6 g",
  "100 g paneer ≈ 19 g protein (pricier)",
  "30 g peanuts ≈ 7 g protein",
];

export function evaluate(data: RangeData, today: string, symptoms: BodyMeasurement[] = []): Rec[] {
  const recs: Rec[] = [];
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

  // Rule 1: plateau
  if (g1 !== null && g2 !== null && g1 <= 0.05 && g2 <= 0.05 && g1 > -0.3 && g2 > -0.3) {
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
        suggestion: `Add one of: ${ADDITION_IDEAS_150_250.slice(0, 3).join("; ")}. You can apply a +200 kcal target change below – only if you approve.`,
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
      suggestion: `Affordable options: ${PROTEIN_IDEAS.slice(0, 4).join("; ")}.`,
      data: { lowProtDays, loggedDays: lw.length, protAvg },
    });
  }

  // Rule 3: gaining faster than target
  const maxKg = tNow.weeklyGainMaxG / 1000;
  if (g1 !== null && g2 !== null && g1 > maxKg && g2 > maxKg) {
    recs.push({
      ruleId: "gain_fast", severity: "action", title: "Gaining faster than your target range",
      reason: `7-day average rose ${round(g2 * 1000, 0)} g and ${round(g1 * 1000, 0)} g in the last two weeks, above your ${tNow.weeklyGainMaxG} g/week upper limit.`,
      suggestion: "Review the trend for another week (water and salt can cause jumps). If it continues, consider reducing the calorie target by 150–250 kcal to favour lean gain.",
      data: { g1, g2 }, action: { type: "review_kcal" },
    });
  }

  // Rule 4: unintended loss
  if (g1 !== null && g1 <= -0.3 && (g2 === null || g2 <= 0)) {
    recs.push({
      ruleId: "weight_loss", severity: "health", title: "Weight is going down",
      reason: `The 7-day average fell ${round(Math.abs(g1) * 1000, 0)} g in the last week${g2 !== null ? ` after ${round(g2 * 1000, 0)} g the week before` : ""}, while your goal is to gain.`,
      suggestion: "If this is unintentional, or you also have loss of appetite, fatigue, digestive problems or illness, please consult a qualified doctor or registered dietitian.",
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
        suggestion: "Keep a fixed bedtime, avoid screens 30 minutes before bed, and keep the bedtime milk. Hold workout progression until sleep improves.",
        data: { avg },
      });
    }
  }

  // Rule 7: workouts
  const strength = lastWeek.filter((d) => (data.sessions.get(d) ?? []).some((s) => s.type === "strength" && s.status === "completed")).length;
  if (lw.length >= 3 && strength < tNow.strengthDaysPerWeek) {
    recs.push({
      ruleId: "workouts_low", severity: "info", title: "Fewer strength sessions than planned",
      reason: `${strength} of ${tNow.strengthDaysPerWeek} planned strength sessions completed in the last 7 days.`,
      suggestion: "Muscle gain needs regular training alongside food. Use beginner mode on busy days – a short session still counts.",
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
