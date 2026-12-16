import type { ActivityLevel, Targets } from "../types";
import { assessSafety, bmiOf, checkGoals, maxWeeklyChangeKg, reviewManualEnergy, type GoalIssue, type SafetyAssessment } from "./safety";
import type { FitnessGoal, Personalization } from "./types";

/**
 * Nutrition personalization engine (FitGain 2.0, spec sections 7 and 8).
 *
 * Pure function. Takes the active person's data and returns estimated targets
 * with the working shown. Nothing is saved or activated here: the caller must
 * ask the person to approve the result before writing it to `targets`.
 *
 * Formulas, assumptions and sources are documented in
 * docs/personalization-methods.md. Results are estimates, not prescriptions.
 */

export type Sex = "male" | "female" | "other";
export type DietClassLabel = "vegan" | "vegetarian" | "eggetarian" | "pescatarian" | "non_vegetarian" | "mixed" | "custom";

export interface GoalRef { kind: FitnessGoal; role: "primary" | "secondary" }

export interface NutritionInput {
  sex: Sex;
  /** whole years */
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  activityLevel: ActivityLevel | null;
  /** training sessions per week the person actually does or plans */
  workoutsPerWeek?: number | null;
  /** days per week available for training, used to cap strength days */
  availableDays?: number | null;
  experience?: Personalization["fitness"]["experience"];
  goals: GoalRef[];
  health?: Personalization["health"] | null;
  limitations?: string[];
  dietPreset?: DietClassLabel | null;
  mealsPerDay?: number | null;
  /** targets the person or their professional entered. Used as-is when `manualTargets` is on. */
  manualTargets?: boolean;
  existingManual?: Targets | null;
  asOf: string;
  /** recent real records, when there are any. Used only for suggestions that need approval. */
  recent?: { weeklyChangeKg: number | null; weighInDays: number; loggedFoodDays: number; avgLoggedKcal: number | null } | null;
}

export interface Source { id: string; cite: string }
export const SOURCES: Record<string, Source> = {
  mifflin: { id: "mifflin", cite: "Mifflin MD, St Jeor ST, et al. A new predictive equation for resting energy expenditure in healthy individuals. Am J Clin Nutr 1990;51:241-247." },
  factors: { id: "factors", cite: "Activity multipliers (1.2 to 1.9) as widely used with resting energy estimates; FAO/WHO/UNU Human energy requirements, 2001, for physical activity level ranges." },
  morton: { id: "morton", cite: "Morton RW, et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. Br J Sports Med 2018;52:376-384 (about 1.6 g/kg/day)." },
  issn: { id: "issn", cite: "Jager R, et al. International Society of Sports Nutrition position stand: protein and exercise. J Int Soc Sports Nutr 2017;14:20 (1.4 to 2.0 g/kg/day)." },
  acsm: { id: "acsm", cite: "Thomas DT, Erdman KA, Burke LM. Position of the Academy of Nutrition and Dietetics, Dietitians of Canada and the ACSM: Nutrition and athletic performance. J Acad Nutr Diet 2016;116:501-528 (protein 1.2 to 2.0 g/kg/day; carbohydrate and hydration guidance)." },
  icmr: { id: "icmr", cite: "ICMR-NIN. Nutrient Requirements for Indians: Recommended Dietary Allowances (RDA) and Estimated Average Requirements (EAR), 2020. National Institute of Nutrition, Hyderabad." },
  who_bmi: { id: "who_bmi", cite: "WHO Expert Consultation. Appropriate body-mass index for Asian populations and its implications for policy and intervention strategies. Lancet 2004;363:157-163 (BMI 23 as overweight action point)." },
  iom_fibre: { id: "iom_fibre", cite: "Institute of Medicine. Dietary Reference Intakes for Energy, Carbohydrate, Fiber, Fat, Fatty Acids, Cholesterol, Protein, and Amino Acids. National Academies Press, 2005 (14 g fibre per 1000 kcal)." },
  who_fat: { id: "who_fat", cite: "WHO/FAO. Diet, nutrition and the prevention of chronic diseases. WHO Technical Report Series 916, 2003 (total fat 15 to 30% of energy)." },
  who_na_k: { id: "who_na_k", cite: "WHO guidelines: Sodium intake for adults and children (2012), under 2 g/day; Potassium intake for adults and children (2012), at least 3.51 g/day." },
  who_pa: { id: "who_pa", cite: "WHO guidelines on physical activity and sedentary behaviour, 2020 (muscle-strengthening on 2 or more days a week)." },
  aasm: { id: "aasm", cite: "Watson NF, et al. Recommended amount of sleep for a healthy adult (AASM and SRS consensus). Sleep 2015;38:843-844 (7 or more hours)." },
};

export interface MicroRef { nutrient: string; amount: number; unit: string; basis: "RDA" | "upper_limit" | "adequate_intake"; source: "icmr" | "who_na_k"; note?: string }

/** ICMR-NIN 2020 RDA for adults, verified against the NIN 2020 summary table (reference man 65 kg, woman 55 kg). */
const ICMR_RDA = {
  male: { calcium: 1000, iron: 19, zinc: 17, magnesium: 440, vitaminA: 1000, vitaminC: 80, vitaminDIU: 600, folate: 300, b12: 2.2 },
  female: { calcium: 1000, iron: 29, zinc: 13.0, magnesium: 370, vitaminA: 840, vitaminC: 65, vitaminDIU: 600, folate: 220, b12: 2.2 },
};

export function microReferenceValues(sex: Sex, diet?: DietClassLabel | null): MicroRef[] {
  // For "other" the higher of the two published values is used, so nothing is under-stated.
  const m = ICMR_RDA.male, f = ICMR_RDA.female;
  const v = (k: keyof typeof m) => (sex === "male" ? m[k] : sex === "female" ? f[k] : Math.max(m[k], f[k]));
  const out: MicroRef[] = [
    { nutrient: "Calcium", amount: v("calcium"), unit: "mg", basis: "RDA", source: "icmr" },
    { nutrient: "Iron", amount: v("iron"), unit: "mg", basis: "RDA", source: "icmr", note: "Plant iron is absorbed less well; pairing with vitamin C foods helps." },
    { nutrient: "Zinc", amount: v("zinc"), unit: "mg", basis: "RDA", source: "icmr" },
    { nutrient: "Magnesium", amount: v("magnesium"), unit: "mg", basis: "RDA", source: "icmr" },
    { nutrient: "Vitamin A", amount: v("vitaminA"), unit: "µg", basis: "RDA", source: "icmr" },
    { nutrient: "Vitamin C", amount: v("vitaminC"), unit: "mg", basis: "RDA", source: "icmr" },
    { nutrient: "Vitamin D", amount: v("vitaminDIU"), unit: "IU", basis: "RDA", source: "icmr" },
    { nutrient: "Folate", amount: v("folate"), unit: "µg DFE", basis: "RDA", source: "icmr" },
    { nutrient: "Vitamin B12", amount: v("b12"), unit: "µg", basis: "RDA", source: "icmr",
      note: diet === "vegan" ? "Plant foods do not reliably provide B12. Fortified foods or a supplement, discussed with a doctor or dietitian, are usually needed." : diet === "vegetarian" || diet === "eggetarian" ? "Dairy and eggs help; check you meet this regularly." : undefined },
    { nutrient: "Potassium", amount: 3510, unit: "mg", basis: "adequate_intake", source: "who_na_k", note: "WHO: at least 3.51 g a day from food." },
    { nutrient: "Sodium", amount: 2000, unit: "mg", basis: "upper_limit", source: "who_na_k", note: "WHO: under 2 g sodium (about 5 g salt) a day." },
  ];
  return out;
}

export interface NutritionPlan {
  /**
   * calculated: estimate ready for approval.
   * manual: the person's own targets are used.
   * professional: automatic targets are not suitable; ask for professionally set targets.
   * unavailable: inputs missing.
   */
  status: "calculated" | "manual" | "professional" | "unavailable";
  safety: SafetyAssessment;
  goalIssues: GoalIssue[];
  /** ready to store in `targets` after the person approves. Null when status is professional or unavailable. */
  targets: Targets | null;
  energy: {
    bmr: number; activityFactor: number; tdee: number;
    /** kcal/day added (+) or removed (-) from maintenance */
    adjustment: number;
    /** expected change, kg/week. An estimate from 7700 kcal per kg, not a promise. */
    expectedWeeklyChangeKg: number;
  } | null;
  macros: { proteinPerKg: number; proteinG: number; fatPct: number; carbPct: number; proteinPct: number } | null;
  meals: { perDay: number; split: { slot: string; pct: number }[]; proteinPerMealG: number } | null;
  hydrationMl: number | null;
  micronutrients: MicroRef[];
  /** what the numbers mean, in plain words */
  explanations: string[];
  assumptions: string[];
  warnings: string[];
  sources: Source[];
  /** a change the person could approve, based on real records. Never applied automatically. */
  suggestion: { kcalChange: number; reason: string } | null;
}

const ACTIVITY_FACTORS: Record<ActivityLevel, number> = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };

/** Per-goal energy rule: fraction of maintenance, with kcal bounds. Positive = surplus. */
const GOAL_ENERGY: Partial<Record<FitnessGoal, { frac: number; min: number; max: number }>> = {
  healthy_weight_gain: { frac: 0.15, min: 250, max: 500 },
  muscle: { frac: 0.07, min: 100, max: 300 },
  strength: { frac: 0.05, min: 100, max: 250 },
  weight_management: { frac: -0.1, min: -300, max: -500 },
};

const round = (n: number, step = 1) => Math.round(n / step) * step;
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function deriveActivity(workoutsPerWeek: number | null | undefined): ActivityLevel {
  const w = workoutsPerWeek ?? 0;
  return w <= 1 ? "sedentary" : w <= 3 ? "light" : w <= 5 ? "moderate" : "active";
}

export function restingEnergy(sex: Sex, age: number, heightCm: number, weightKg: number): number {
  const s = sex === "male" ? 5 : sex === "female" ? -161 : -78;
  return 10 * weightKg + 6.25 * heightCm - 5 * age + s;
}

const MEAL_SPLITS: Record<number, { slot: string; pct: number }[]> = {
  2: [{ slot: "Meal 1", pct: 45 }, { slot: "Meal 2", pct: 55 }],
  3: [{ slot: "Breakfast", pct: 30 }, { slot: "Lunch", pct: 40 }, { slot: "Dinner", pct: 30 }],
  4: [{ slot: "Breakfast", pct: 25 }, { slot: "Lunch", pct: 35 }, { slot: "Snack", pct: 10 }, { slot: "Dinner", pct: 30 }],
  5: [{ slot: "Breakfast", pct: 25 }, { slot: "Mid-morning", pct: 10 }, { slot: "Lunch", pct: 30 }, { slot: "Evening snack", pct: 10 }, { slot: "Dinner", pct: 25 }],
  6: [{ slot: "Breakfast", pct: 20 }, { slot: "Mid-morning", pct: 10 }, { slot: "Lunch", pct: 25 }, { slot: "Evening snack", pct: 10 }, { slot: "Dinner", pct: 25 }, { slot: "Bedtime", pct: 10 }],
};

function mealSplit(n: number) {
  const k = clamp(Math.round(n), 2, 6);
  return MEAL_SPLITS[k];
}

export function defaultMealsPerDay(primary: FitnessGoal | undefined): number {
  return primary === "healthy_weight_gain" ? 5 : primary === "muscle" || primary === "strength" ? 4 : 3;
}

const none = (safety: SafetyAssessment, goalIssues: GoalIssue[], status: NutritionPlan["status"], explanations: string[], extra: Partial<NutritionPlan> = {}): NutritionPlan => ({
  status, safety, goalIssues, targets: null, energy: null, macros: null, meals: null, hydrationMl: null,
  micronutrients: [], explanations, assumptions: [], warnings: [], sources: [], suggestion: null, ...extra,
});

export function computeNutrition(input: NutritionInput): NutritionPlan {
  const goalKinds = input.goals.map((g) => g.kind);
  const primary = input.goals.find((g) => g.role === "primary")?.kind ?? goalKinds[0];
  const safety = assessSafety({ age: input.age, heightCm: input.heightCm, weightKg: input.weightKg, goals: goalKinds, primaryGoal: primary ?? null, health: input.health, limitations: input.limitations });
  const goalIssues = checkGoals(goalKinds, safety);
  const micro = (x: Sex) => microReferenceValues(x, input.dietPreset);

  // manual / professional targets always win and are never recalculated
  if (input.manualTargets && input.existingManual) {
    const t = input.existingManual;
    const warnings = reviewManualEnergy(t.kcal, input.sex);
    return none(safety, goalIssues, "manual", ["Using the targets you or your professional entered. FitGain does not recalculate them."], {
      targets: t, warnings, micronutrients: micro(input.sex), sources: [SOURCES.icmr],
    });
  }

  if (safety.nutrition === "manual_only") {
    return none(safety, goalIssues, "professional", safety.reasons.filter((r) => r.scope === "nutrition" || r.scope === "all").filter((r) => r.level === "manual_only").map((r) => r.en), {
      micronutrients: micro(input.sex), sources: [SOURCES.icmr],
    });
  }

  if (input.age == null || !input.heightCm || !input.weightKg) {
    return none(safety, goalIssues, "unavailable", ["Add your age, height and current weight to get an estimate."]);
  }

  const kg = input.weightKg;
  const assumptions: string[] = [];
  const explanations: string[] = [];
  const warnings: string[] = [];

  const bmr = restingEnergy(input.sex, input.age, input.heightCm, kg);
  let level = input.activityLevel;
  if (!level) {
    level = deriveActivity(input.workoutsPerWeek);
    assumptions.push(`Activity level was not given, so "${level}" was assumed from ${input.workoutsPerWeek ?? 0} workouts a week.`);
  }
  const factor = ACTIVITY_FACTORS[level];
  const tdee = bmr * factor;
  explanations.push(`Resting energy about ${Math.round(bmr)} kcal (Mifflin-St Jeor). With a "${level}" lifestyle (x${factor}) you use roughly ${Math.round(tdee / 10) * 10} kcal a day. Real needs can differ by several hundred kcal.`);
  if (input.sex === "other") assumptions.push("For sex 'other' the average of the male and female constants in the equation is used.");

  // ---- energy adjustment from goals ----
  const hasGain = goalKinds.includes("healthy_weight_gain");
  const hasLoss = goalKinds.includes("weight_management");
  let adj = 0;
  const conflict = goalIssues.find((g) => g.code === "GAIN_VS_MANAGEMENT");
  if (conflict) {
    explanations.push("Your goals include both gaining and reducing weight, so energy is kept at maintenance until you choose which comes first.");
  } else {
    const rule = (k: FitnessGoal | undefined) => {
      const r = k ? GOAL_ENERGY[k] : undefined;
      if (!r) return 0;
      const raw = tdee * r.frac;
      return r.frac > 0 ? clamp(round(raw), r.min, r.max) : -clamp(round(-raw), -r.min, -r.max);
    };
    const primaryAdj = rule(primary);
    const secPositive = Math.max(0, ...input.goals.filter((g) => g.role === "secondary").map((g) => rule(g.kind)));
    if (primaryAdj >= 0) {
      adj = primaryAdj + (secPositive > primaryAdj ? Math.round((secPositive - primaryAdj) / 2) : 0);
      if (secPositive > primaryAdj && secPositive > 0) explanations.push("Your secondary goal adds a small extra surplus (half of the difference), because primary goals come first.");
    } else {
      adj = primaryAdj;
    }
    if (adj < 0) {
      if (!safety.allowDeficit) {
        adj = 0;
        explanations.push("A calorie deficit is not suggested for you, so energy stays at maintenance. See the notes below.");
      } else {
        const floor = Math.max(bmr, input.sex === "male" ? 1500 : input.sex === "female" ? 1200 : 1350);
        if (tdee + adj < floor) {
          adj = Math.min(0, Math.round(floor - tdee));
          warnings.push("The deficit was reduced so intake never falls below a safe minimum.");
        }
      }
    }
    if (adj > 0) {
      if (adj > safety.maxSurplusKcal) {
        adj = safety.maxSurplusKcal;
        warnings.push(`The surplus was capped at ${adj} kcal because of the notes about your BMI or health.`);
      }
      if (safety.bmi != null && safety.bmi >= 25 && (hasGain || primary === "muscle")) warnings.push("Your BMI is already 25 or more. Any surplus is kept small.");
    }
  }

  // weekly change estimate, bounded by the safe weekly rate
  let weekly = Math.round(((adj * 7) / 7700) * 100) / 100;
  const dir = weekly >= 0 ? "gain" : "loss";
  const cap = maxWeeklyChangeKg(kg, dir);
  if (Math.abs(weekly) > cap) {
    adj = Math.round((Math.sign(weekly) * cap * 7700) / 7 / 10) * 10;
    weekly = Math.sign(weekly) * cap;
    warnings.push("The change was capped to a gentle weekly rate.");
  }

  const kcal = clamp(round(tdee + adj, 50), 1200, 6000);
  const adjustment = Math.round(kcal - tdee);
  explanations.push(
    adjustment === 0 ? `Target about ${kcal} kcal a day, around your maintenance level.`
      : adjustment > 0 ? `Target about ${kcal} kcal a day: roughly ${adjustment} kcal above maintenance for gradual gain, expected about ${Math.abs(weekly)} kg a week if you eat it consistently. Weight varies day to day, so judge by the trend over weeks.`
        : `Target about ${kcal} kcal a day: roughly ${-adjustment} kcal below maintenance, a small and gradual change, expected about ${Math.abs(weekly)} kg a week. This is an estimate.`,
  );

  // ---- protein ----
  const hasStrengthGoal = goalKinds.some((g) => ["healthy_weight_gain", "muscle", "strength", "recomposition"].includes(g));
  const endurancePrimary = primary === "endurance" || primary === "cardio";
  let perKg = hasStrengthGoal ? 1.6 : endurancePrimary || hasLoss ? 1.2 : 1.0;
  if (input.dietPreset === "vegan") { perKg = Math.round(perKg * 1.1 * 100) / 100; assumptions.push("Protein is raised by 10% for a vegan diet to allow for lower digestibility of some plant proteins."); }
  // use an adjusted weight for people well above the usual range, so protein is not overstated
  const bmi = bmiOf(input.heightCm, kg) ?? 22;
  const refKg = bmi > 27 ? Math.round(27 * (input.heightCm / 100) ** 2 * 10) / 10 : kg;
  if (bmi > 27) assumptions.push(`Protein is based on ${refKg} kg (weight at BMI 27) rather than your full weight.`);
  const proteinG = clamp(round(refKg * perKg), 30, 300);
  explanations.push(`Protein about ${proteinG} g (${perKg} g per kg). ${hasStrengthGoal ? "Higher protein supports muscle building alongside strength training." : "A moderate amount that covers general needs."}`);

  // ---- fat and carbohydrate ----
  let fatPct = 0.25;
  let fatG = round((kcal * fatPct) / 9);
  let carbG = Math.max(0, round((kcal - proteinG * 4 - fatG * 9) / 4));
  if (carbG < 130) { // keep at least the 130 g/day carbohydrate RDA (IOM 2005) where energy allows
    fatPct = 0.2; fatG = round((kcal * fatPct) / 9);
    carbG = Math.max(0, round((kcal - proteinG * 4 - fatG * 9) / 4));
  }
  if (endurancePrimary && carbG / kg < 5) warnings.push("Endurance training usually needs about 5 g of carbohydrate per kg or more on training days. Consider eating more if you feel flat.");
  const proteinPct = Math.round(((proteinG * 4) / kcal) * 100);
  const fatActual = Math.round(((fatG * 9) / kcal) * 100);
  const carbPct = 100 - proteinPct - fatActual;
  explanations.push(`Fat about ${fatG} g (${fatActual}% of energy) and carbohydrate about ${carbG} g (${carbPct}%), the rest of your energy.`);

  const fibreMin = clamp(round((14 * kcal) / 1000), 20, 60);
  const fibreMax = Math.round(fibreMin * 1.3);
  const waterMl = clamp(round(kg * 35, 100) + (endurancePrimary || (input.workoutsPerWeek ?? 0) >= 5 ? 500 : 0), 1500, 4500);

  // ---- strength days ----
  const avail = input.availableDays ?? 7;
  let strengthDays = hasStrengthGoal ? (input.experience && input.experience !== "none" && avail >= 3 ? 3 : 2) : 2;
  if (endurancePrimary) strengthDays = 2;
  strengthDays = clamp(strengthDays, 0, avail);
  if (safety.workout === "manual_only") strengthDays = 0;

  const gainMin = adj > 0 ? Math.round(clamp(weekly * 1000 * 0.75, 0, 500) / 10) * 10 : 0;
  const gainMax = adj > 0 ? Math.round(clamp(weekly * 1000 * 1.25, 0, 500) / 10) * 10 : 0;

  const targets: Targets = {
    id: `t_${input.asOf}`,
    effectiveFrom: input.asOf,
    kcal, protein: proteinG, carbs: carbG, fat: fatG, fibreMin, fibreMax, waterMl,
    sleepHours: 8,
    weeklyGainMinG: gainMin, weeklyGainMaxG: gainMax,
    strengthDaysPerWeek: strengthDays,
  };

  const perDay = clamp(Math.round(input.mealsPerDay ?? defaultMealsPerDay(primary)), 2, 6);
  const meals = { perDay, split: mealSplit(perDay), proteinPerMealG: Math.round(proteinG / perDay) };

  // ---- suggestion from real records (needs approval) ----
  let suggestion: NutritionPlan["suggestion"] = null;
  const rec = input.recent;
  if (rec && rec.weeklyChangeKg != null && rec.weighInDays >= 10 && rec.loggedFoodDays >= 7 && adj !== 0 && !input.manualTargets) {
    if (adj > 0 && rec.weeklyChangeKg < 0.1 && safety.maxSurplusKcal >= adj + 100) {
      suggestion = { kcalChange: 150, reason: `Over ${rec.weighInDays} weigh-in days your weight changed about ${rec.weeklyChangeKg.toFixed(2)} kg a week, below the gentle gain this plan aims for. Adding about 150 kcal a day could help. This uses ${rec.loggedFoodDays} days of food records, so it is an estimate. Approve it only if it feels right.` };
    } else if (adj > 0 && rec.weeklyChangeKg > 0.6) {
      suggestion = { kcalChange: -150, reason: `Your weight changed about ${rec.weeklyChangeKg.toFixed(2)} kg a week, faster than the gradual rate this plan aims for. Reducing by about 150 kcal a day may suit you better. Approve it only if you agree.` };
    }
  }

  if (safety.nutrition === "limited") warnings.push("Some answers you gave limit automatic planning, so changes are kept small. Please check with a professional.");
  assumptions.push("Fibre follows 14 g per 1000 kcal. If you eat much less fibre now, raise it gradually over a few weeks and drink water with it.");
  assumptions.push("Estimates assume a healthy adult. They are not medical advice or a prescription.");
  assumptions.push("Energy per kg of body weight change is taken as about 7700 kcal, a rough average.");
  assumptions.push(`Water ${Math.round(waterMl)} ml is a starting estimate, about 35 ml per kg. Adjust for heat, sweat and thirst.`);

  return {
    status: "calculated", safety, goalIssues, targets,
    energy: { bmr: Math.round(bmr), activityFactor: factor, tdee: Math.round(tdee), adjustment, expectedWeeklyChangeKg: weekly },
    macros: { proteinPerKg: perKg, proteinG, fatPct: fatActual, carbPct, proteinPct },
    meals, hydrationMl: waterMl,
    micronutrients: micro(input.sex),
    explanations, assumptions, warnings,
    sources: [SOURCES.mifflin, SOURCES.factors, SOURCES.icmr, SOURCES.iom_fibre, SOURCES.who_fat, SOURCES.who_bmi, SOURCES.who_na_k, SOURCES.aasm, SOURCES.who_pa,
      ...(hasStrengthGoal ? [SOURCES.morton, SOURCES.issn] : []), ...(endurancePrimary || hasLoss ? [SOURCES.acsm] : [])],
    suggestion,
  };
}
