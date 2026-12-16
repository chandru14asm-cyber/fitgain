import type { FitnessGoal, Personalization } from "./types";

/**
 * Central safety and eligibility layer (FitGain 2.0, spec section 19).
 *
 * One pure function, `assessSafety`, answers "may FitGain generate automatic
 * nutrition and workout recommendations for this person, and how cautiously?".
 * The nutrition engine, workout engine, goal creation, Ask FitGain, adaptive
 * recommendations and achievements are all meant to call it, so the rules live
 * in one place.
 *
 * It never diagnoses. It only decides when automatic plans are not suitable and
 * says so in plain, supportive language. Health answers are used only when the
 * person gave consent (`health.consentAt`).
 */

export type SafetyLevel = "ok" | "limited" | "manual_only";
export type SafetyScope = "nutrition" | "workout" | "goal" | "all";

export interface SafetyReason {
  code: string;
  scope: SafetyScope;
  /** how strongly this reason restricts the scope. `info` restricts nothing. */
  level: "info" | "limited" | "manual_only";
  en: string;
  ta: string;
}

export interface SafetyInput {
  /** whole years; use `ageFromDob` when only a date of birth is known */
  age: number | null;
  heightCm: number | null;
  weightKg: number | null;
  goals: FitnessGoal[];
  primaryGoal?: FitnessGoal | null;
  health?: Personalization["health"] | null;
  /** self-described physical limitations from the fitness step */
  limitations?: string[];
}

export interface SafetyAssessment {
  nutrition: SafetyLevel;
  workout: SafetyLevel;
  bmi: number | null;
  /** adult, no flags, BMI at or above the Asian-Indian overweight cut-off, weight-management primary goal */
  allowDeficit: boolean;
  /** biggest energy surplus FitGain may suggest, kcal/day */
  maxSurplusKcal: number;
  /** highest training level the generator may use: 1 beginner, 2 intermediate, 3 advanced */
  maxTrainingLevel: 1 | 2 | 3;
  maxSessionsPerWeek: number;
  reasons: SafetyReason[];
  /** true when the person should be pointed to a qualified professional */
  suggestProfessional: boolean;
}

/** WHO expert consultation (Lancet 2004;363:157) public-health action points for Asian populations. */
export const BMI_UNDERWEIGHT = 18.5;
export const BMI_ASIAN_OVERWEIGHT = 23;
export const BMI_OVERWEIGHT_WHO = 25;

export function bmiOf(heightCm: number | null, weightKg: number | null): number | null {
  if (!heightCm || !weightKg || heightCm <= 0 || weightKg <= 0) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export function ageFromDob(dob: string | null | undefined, asOf: string): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}$/.test(dob)) return null;
  const [y, m, d] = dob.split("-").map(Number);
  const [ay, am, ad] = asOf.split("-").map(Number);
  let age = ay - y;
  if (am < m || (am === m && ad < d)) age -= 1;
  return age >= 0 ? age : null;
}

const WEIGHT_LOSS_GOALS: FitnessGoal[] = ["weight_management"];
const GAIN_GOALS: FitnessGoal[] = ["healthy_weight_gain", "muscle"];

const R = (code: string, scope: SafetyScope, level: SafetyReason["level"], en: string, ta: string): SafetyReason => ({ code, scope, level, en, ta });

const PROFESSIONAL_EN = "A doctor, registered dietitian or qualified trainer can set targets with you. FitGain can still track your food, workouts and progress, and you can enter the targets they give you.";
const PROFESSIONAL_TA = "மருத்துவர், பதிவு பெற்ற உணவு நிபுணர் அல்லது தகுதியான பயிற்சியாளர் உங்களுடன் இலக்குகளை அமைக்கலாம். உங்கள் உணவு, உடற்பயிற்சி, முன்னேற்றத்தை FitGain தொடர்ந்து பதிவு செய்யும்; அவர்கள் கொடுக்கும் இலக்குகளையும் நீங்கள் உள்ளிடலாம்.";

export function assessSafety(input: SafetyInput): SafetyAssessment {
  const reasons: SafetyReason[] = [];
  const bmi = bmiOf(input.heightCm, input.weightKg);
  const consented = !!input.health?.consentAt;
  const h = consented ? input.health! : null;
  const limitations = input.limitations ?? [];

  if (input.health && !consented && (input.health.conditions.length || input.health.injuries.length || input.health.pregnancy || input.health.underProfessionalCare)) {
    reasons.push(R("HEALTH_NO_CONSENT", "all", "info",
      "You added health details without giving consent to use them, so FitGain is ignoring them. Turn consent on if you want plans to take them into account.",
      "ஆரோக்கிய விவரங்களைச் சேர்த்துள்ளீர்கள், ஆனால் அவற்றைப் பயன்படுத்த ஒப்புதல் அளிக்கவில்லை; எனவே FitGain அவற்றைக் கருத்தில் கொள்ளவில்லை."));
  }

  if (input.age == null || !input.heightCm || !input.weightKg) {
    reasons.push(R("INCOMPLETE", "nutrition", "info",
      "Age, height and weight are needed to estimate energy needs. Add them to get an estimate.",
      "ஆற்றல் தேவையை மதிப்பிட வயது, உயரம், எடை தேவை. அவற்றைச் சேர்த்தால் மதிப்பீடு கிடைக்கும்."));
  }

  // ---- hard stops for automatic nutrition ----
  if (input.age != null && input.age < 18) {
    reasons.push(R("MINOR", "nutrition", "manual_only",
      `FitGain's calorie and macro formulas are for adults. Growing teenagers have different needs, so FitGain will not set calorie targets automatically. ${PROFESSIONAL_EN}`,
      `FitGain-இன் கலோரி சூத்திரங்கள் பெரியவர்களுக்கானவை; வளரும் இளைஞர்களின் தேவை வேறு. எனவே கலோரி இலக்குகள் தானாக அமைக்கப்படாது. ${PROFESSIONAL_TA}`));
    reasons.push(R("MINOR_WORKOUT", "workout", "limited",
      "Under 18: FitGain keeps workouts light, with bodyweight and light-weight basics, and no weight-loss or rapid-gain goals.",
      "18 வயதுக்குக் குறைவு: உடற்பயிற்சிகள் எளிமையாக, உடல் எடை மற்றும் குறைந்த எடை அடிப்படை பயிற்சிகளுடன் இருக்கும்."));
  }
  if (h?.pregnancy === "pregnant") {
    reasons.push(R("PREGNANT", "nutrition", "manual_only",
      `Nutrition needs change during pregnancy, so FitGain will not set targets automatically. ${PROFESSIONAL_EN}`,
      `கர்ப்ப காலத்தில் ஊட்டச்சத்துத் தேவைகள் மாறும்; எனவே இலக்குகள் தானாக அமைக்கப்படாது. ${PROFESSIONAL_TA}`));
    reasons.push(R("PREGNANT_WORKOUT", "workout", "manual_only",
      "Exercise during pregnancy should follow your doctor's or midwife's advice, so FitGain will not generate a workout plan. You can still log activity you do.",
      "கர்ப்ப காலத்தில் உடற்பயிற்சி மருத்துவர் அல்லது மருத்துவச்சி ஆலோசனைப்படி இருக்க வேண்டும்; எனவே பயிற்சித் திட்டம் தானாக உருவாக்கப்படாது. செய்த செயல்பாடுகளைப் பதிவு செய்யலாம்."));
  }
  if (h?.pregnancy === "postpartum") {
    reasons.push(R("POSTPARTUM", "nutrition", "manual_only",
      `Needs after birth, especially while breastfeeding, vary a lot, so FitGain will not set targets automatically. ${PROFESSIONAL_EN}`,
      `பிரசவத்திற்குப் பிறகு, குறிப்பாக பாலூட்டும் போது, தேவைகள் மாறுபடும்; எனவே இலக்குகள் தானாக அமைக்கப்படாது. ${PROFESSIONAL_TA}`));
    reasons.push(R("POSTPARTUM_WORKOUT", "workout", "limited",
      "After birth, return to exercise gradually and with your doctor's clearance. FitGain keeps plans gentle and does not push progression.",
      "பிரசவத்திற்குப் பிறகு மருத்துவர் அனுமதியுடன் படிப்படியாகத் தொடங்குங்கள். FitGain எளிமையான திட்டங்களை மட்டும் தரும்."));
  }
  if (h?.eatingDisorderHistory === true) {
    reasons.push(R("ED_HISTORY", "nutrition", "manual_only",
      `Because of your history with eating, FitGain will not show calorie targets or suggest losing weight. It can still help you log meals and routines if that feels okay. ${PROFESSIONAL_EN}`,
      `உணவு தொடர்பான உங்கள் கடந்த கால அனுபவத்தால், FitGain கலோரி இலக்குகளைக் காட்டாது; எடை குறைப்பையும் பரிந்துரைக்காது. ${PROFESSIONAL_TA}`));
    reasons.push(R("ED_HISTORY_WORKOUT", "workout", "limited",
      "FitGain keeps workouts moderate and will not frame exercise as burning off food.",
      "உடற்பயிற்சிகள் மிதமாக இருக்கும்; உணவைக் கரைப்பதற்கான வழியாக அவை காட்டப்படாது."));
  }
  if (h?.underProfessionalCare) {
    reasons.push(R("PROFESSIONAL_CARE", "nutrition", "manual_only",
      "You are under professional care, so your own targets from them come first. FitGain will not calculate competing targets. Enter the ones you were given.",
      "நீங்கள் நிபுணர் பராமரிப்பில் உள்ளீர்கள்; அவர்கள் தந்த இலக்குகளே முக்கியம். FitGain வேறு இலக்குகளைக் கணக்கிடாது. உங்களுக்குத் தரப்பட்டதை உள்ளிடுங்கள்."));
    reasons.push(R(h.exerciseRestrictions.trim() ? "PROFESSIONAL_RESTRICTIONS" : "PROFESSIONAL_CARE_WORKOUT", "workout",
      h.exerciseRestrictions.trim() ? "manual_only" : "limited",
      h.exerciseRestrictions.trim()
        ? "You noted exercise restrictions from a professional, so FitGain will not generate a workout plan. Log the plan they give you instead."
        : "Because you are under professional care, FitGain keeps workouts gentle. Check any plan with them.",
      h.exerciseRestrictions.trim()
        ? "நிபுணர் கொடுத்த உடற்பயிற்சித் தடைகளைக் குறிப்பிட்டுள்ளீர்கள்; எனவே பயிற்சித் திட்டம் தானாக உருவாக்கப்படாது. அவர்கள் தரும் திட்டத்தைப் பதிவு செய்யுங்கள்."
        : "நிபுணர் பராமரிப்பில் இருப்பதால் FitGain எளிமையான பயிற்சிகளையே தரும். எந்தத் திட்டத்தையும் அவர்களிடம் சரிபாருங்கள்."));
  } else if (h?.exerciseRestrictions.trim()) {
    reasons.push(R("RESTRICTIONS", "workout", "limited",
      "You noted exercise restrictions, so FitGain keeps the plan basic and avoids what you listed. Check it with your professional before starting.",
      "உடற்பயிற்சித் தடைகளைக் குறிப்பிட்டுள்ளீர்கள்; FitGain அடிப்படை பயிற்சிகளை மட்டும் தரும். தொடங்கும் முன் நிபுணரிடம் சரிபாருங்கள்."));
  }

  // ---- cautions that limit rather than stop ----
  if (h && h.conditions.length) {
    reasons.push(R("CONDITIONS", "all", "limited",
      "You mentioned a health condition. FitGain will not suggest weight loss or large changes, and keeps workouts basic. Please check plans with your doctor.",
      "ஒரு உடல்நிலை பற்றிக் குறிப்பிட்டுள்ளீர்கள். எடை குறைப்பு அல்லது பெரிய மாற்றங்களை FitGain பரிந்துரைக்காது; பயிற்சிகள் அடிப்படையாக இருக்கும். திட்டங்களை மருத்துவரிடம் சரிபாருங்கள்."));
  }
  if (h?.takesMedication) {
    reasons.push(R("MEDICATION", "nutrition", "limited",
      "Some medicines affect appetite, weight or how you respond to exercise. FitGain keeps changes small. Please check with your doctor before big diet or exercise changes.",
      "சில மருந்துகள் பசி, எடை, உடற்பயிற்சி பதிலைப் பாதிக்கும். FitGain சிறிய மாற்றங்களையே பரிந்துரைக்கும். பெரிய மாற்றங்களுக்கு முன் மருத்துவரிடம் கேளுங்கள்."));
  }
  if ((h && h.injuries.length) || limitations.length) {
    reasons.push(R("INJURY", "workout", "limited",
      "You listed an injury or limitation. FitGain avoids the matching movements, keeps the plan basic, and never asks you to push through pain. This is not medical advice or rehabilitation.",
      "காயம் அல்லது வரம்பைக் குறிப்பிட்டுள்ளீர்கள். தொடர்புடைய அசைவுகளை FitGain தவிர்க்கும்; வலியுடன் தொடர வலியுறுத்தாது. இது மருத்துவ ஆலோசனை அல்லது மறுவாழ்வு அல்ல."));
  }
  if (input.age != null && input.age >= 65) {
    reasons.push(R("OLDER_ADULT", "workout", "limited",
      "FitGain keeps workouts gentle and progression slow. A quick check with your doctor before starting is a good idea.",
      "பயிற்சிகள் எளிமையாகவும் முன்னேற்றம் மெதுவாகவும் இருக்கும். தொடங்கும் முன் மருத்துவரிடம் ஒருமுறை பேசுவது நல்லது."));
  }

  const primary = input.primaryGoal ?? input.goals[0] ?? null;
  const wantsLoss = input.goals.some((g) => WEIGHT_LOSS_GOALS.includes(g));
  const adult = input.age != null && input.age >= 18;

  if (bmi != null && bmi < BMI_UNDERWEIGHT) {
    reasons.push(R("UNDERWEIGHT", wantsLoss ? "goal" : "nutrition", wantsLoss ? "limited" : "info",
      wantsLoss
        ? "Your BMI is in the underweight range, so FitGain will not set a weight-loss target or a calorie deficit. Weight maintenance or healthy gain are better fits. If you are unsure, a doctor or dietitian can help."
        : "Your BMI is in the underweight range, so FitGain will never suggest a calorie deficit. BMI is only a rough guide.",
      wantsLoss
        ? "உங்கள் BMI குறைந்த எடை வரம்பில் உள்ளது; எனவே எடை குறைப்பு இலக்கோ கலோரி குறைப்போ FitGain தராது. எடை பராமரிப்பு அல்லது ஆரோக்கியமான அதிகரிப்பு பொருத்தமானவை."
        : "உங்கள் BMI குறைந்த எடை வரம்பில் உள்ளது; கலோரி குறைப்பை FitGain ஒருபோதும் பரிந்துரைக்காது. BMI ஒரு தோராயமான வழிகாட்டி மட்டுமே."));
  }

  const levelOf = (scope: "nutrition" | "workout"): SafetyLevel => {
    const rs = reasons.filter((r) => r.scope === scope || r.scope === "all");
    if (rs.some((r) => r.level === "manual_only")) return "manual_only";
    if (rs.some((r) => r.level === "limited")) return "limited";
    return "ok";
  };
  const nutrition = levelOf("nutrition");
  const workout = levelOf("workout");

  const deficitOk = adult && nutrition === "ok" && bmi != null && bmi >= BMI_ASIAN_OVERWEIGHT && primary != null && WEIGHT_LOSS_GOALS.includes(primary);
  if (primary && WEIGHT_LOSS_GOALS.includes(primary) && nutrition === "ok" && bmi != null && bmi >= BMI_UNDERWEIGHT && bmi < BMI_ASIAN_OVERWEIGHT) {
    reasons.push(R("NO_DEFICIT_NEEDED", "goal", "info",
      "Your BMI is in the typical range, so FitGain will keep energy at maintenance. A calorie deficit is only suggested for adults whose BMI is 23 or higher, and then only a small one.",
      "உங்கள் BMI சாதாரண வரம்பில் உள்ளது; எனவே ஆற்றல் பராமரிப்பு நிலையில் வைக்கப்படும். BMI 23 அல்லது அதற்கு மேல் உள்ள பெரியவர்களுக்கு மட்டுமே சிறிய கலோரி குறைப்பு பரிந்துரைக்கப்படும்."));
  }

  const limited = workout !== "ok" || nutrition === "limited";
  const maxSurplus = nutrition === "ok" && !(bmi != null && bmi >= BMI_OVERWEIGHT_WHO) ? 500 : 250;
  const maxLevel: 1 | 2 | 3 = workout === "ok" ? 3 : 1;

  return {
    nutrition,
    workout,
    bmi,
    allowDeficit: deficitOk,
    maxSurplusKcal: maxSurplus,
    maxTrainingLevel: maxLevel,
    maxSessionsPerWeek: workout === "ok" ? 6 : 3,
    reasons,
    suggestProfessional: nutrition === "manual_only" || workout === "manual_only" || limited && reasons.some((r) => ["CONDITIONS", "MEDICATION", "OLDER_ADULT", "POSTPARTUM_WORKOUT"].includes(r.code)),
  };
}

/* ------------------------------------------------------------------ */
/* Goals                                                               */
/* ------------------------------------------------------------------ */
export interface GoalIssue {
  code: string;
  /** `blocked`: the goal must not be created as asked. `conflict`: allowed but the person must choose. `note`: information only. */
  kind: "blocked" | "conflict" | "note";
  goals: FitnessGoal[];
  en: string;
  ta: string;
}

/** Checks a set of goals against safety and against each other. Used when a goal is created or edited. */
export function checkGoals(goals: FitnessGoal[], assessment: SafetyAssessment): GoalIssue[] {
  const out: GoalIssue[] = [];
  const has = (g: FitnessGoal) => goals.includes(g);

  if (has("weight_management") && assessment.bmi != null && assessment.bmi < BMI_UNDERWEIGHT) {
    out.push({ code: "LOSS_WHEN_UNDERWEIGHT", kind: "blocked", goals: ["weight_management"],
      en: "Weight management is not offered as weight loss when BMI is in the underweight range. Maintenance or healthy weight gain would suit better.",
      ta: "BMI குறைந்த எடை வரம்பில் இருக்கும் போது எடை குறைப்பு இலக்கு வழங்கப்படாது. பராமரிப்பு அல்லது ஆரோக்கியமான எடை அதிகரிப்பு பொருத்தமானது." });
  }
  if (has("weight_management") && assessment.nutrition === "manual_only") {
    out.push({ code: "LOSS_NEEDS_PROFESSIONAL", kind: "blocked", goals: ["weight_management"],
      en: "FitGain will not set a weight-management target for you automatically. Please work on this with a professional and track your progress here.",
      ta: "எடை மேலாண்மை இலக்கை FitGain தானாக அமைக்காது. நிபுணருடன் இணைந்து செயல்படுங்கள்; முன்னேற்றத்தை இங்கே பதிவு செய்யலாம்." });
  }
  if (has("healthy_weight_gain") && has("weight_management")) {
    out.push({ code: "GAIN_VS_MANAGEMENT", kind: "conflict", goals: ["healthy_weight_gain", "weight_management"],
      en: "Gaining weight and reducing weight pull in opposite directions. Choose which one comes first. Until you choose, energy stays at maintenance.",
      ta: "எடை அதிகரிப்பும் எடை குறைப்பும் எதிரெதிர் திசைகள். எது முதலில் என்பதைத் தேர்ந்தெடுங்கள். தேர்வு செய்யும் வரை ஆற்றல் பராமரிப்பு நிலையில் இருக்கும்." });
  }
  if (has("healthy_weight_gain") && assessment.bmi != null && assessment.bmi >= BMI_OVERWEIGHT_WHO) {
    out.push({ code: "GAIN_WITH_HIGH_BMI", kind: "note", goals: ["healthy_weight_gain"],
      en: "Your BMI is already at or above 25, so FitGain keeps any surplus small. Muscle development or recomposition may suit you better.",
      ta: "உங்கள் BMI ஏற்கனவே 25 அல்லது அதற்கு மேல்; எனவே கூடுதல் ஆற்றல் சிறிதாகவே இருக்கும். தசை வளர்ச்சி அல்லது உடல் மறுசீரமைப்பு பொருத்தமாக இருக்கலாம்." });
  }
  if ((has("endurance") || has("cardio")) && GAIN_GOALS.some(has)) {
    out.push({ code: "ENDURANCE_VS_GAIN", kind: "note", goals: ["endurance", "healthy_weight_gain"],
      en: "A lot of cardio uses energy that weight gain needs. FitGain counts your training in your energy estimate. Keep cardio modest while gaining.",
      ta: "அதிக இதயப் பயிற்சி எடை அதிகரிப்புக்குத் தேவையான ஆற்றலைச் செலவழிக்கும். எடை அதிகரிக்கும் போது அதைக் குறைவாக வைத்திருங்கள்." });
  }
  if (has("muscle") && has("weight_management")) {
    out.push({ code: "MUSCLE_WITH_MANAGEMENT", kind: "note", goals: ["muscle", "weight_management"],
      en: "Building muscle while managing weight works slowly. FitGain keeps protein high and any deficit small, and does not promise fast changes.",
      ta: "எடையை மேலாண்மை செய்யும் போது தசை வளர்ப்பது மெதுவாகவே நடக்கும். புரதம் அதிகமாகவும் கலோரி குறைப்பு சிறிதாகவும் இருக்கும்; வேகமான மாற்றங்கள் உறுதியளிக்கப்படாது." });
  }
  return out;
}

/**
 * Simple entry point for callers that only need a status and plain-language
 * reasons (Ask FitGain, goal creation, achievements).
 * scope "goal" reports whether the given goals may be created as asked.
 */
export function eligibility(input: SafetyInput, scope: "nutrition" | "workout" | "goal" = "nutrition"): { status: SafetyLevel; reasons: string[]; reasonsTa: string[] } {
  const a = assessSafety(input);
  if (scope === "goal") {
    const blocked = checkGoals(input.goals, a).filter((i) => i.kind === "blocked");
    const status: SafetyLevel = !blocked.length ? "ok" : a.nutrition === "manual_only" ? "manual_only" : "limited";
    return { status, reasons: blocked.map((b) => b.en), reasonsTa: blocked.map((b) => b.ta) };
  }
  const rs = a.reasons.filter((r) => r.level !== "info" && (r.scope === scope || r.scope === "all"));
  return { status: scope === "nutrition" ? a.nutrition : a.workout, reasons: rs.map((r) => r.en), reasonsTa: rs.map((r) => r.ta) };
}

/**
 * Largest weekly body-weight change FitGain will put into a target (kg per
 * week). Gain: 0.5 kg. Loss: the smaller of 0.5 kg and 0.5% of body weight.
 */
export function maxWeeklyChangeKg(weightKg: number, direction: "gain" | "loss"): number {
  return direction === "gain" ? 0.5 : Math.min(0.5, Math.round(weightKg * 0.005 * 100) / 100);
}

/** Warnings for manually entered or professional targets. They are never blocked, only flagged. */
export function reviewManualEnergy(kcal: number, sex: "male" | "female" | "other"): string[] {
  const out: string[] = [];
  const floor = sex === "male" ? 1500 : sex === "female" ? 1200 : 1350;
  if (kcal < floor) out.push(`${kcal} kcal is below ${floor} kcal, a level usually only used under professional supervision.`);
  if (kcal > 5000) out.push(`${kcal} kcal is unusually high. Make sure this was set by your professional.`);
  return out;
}

/* ------------------------------------------------------------------ */
/* Progression gate (workouts)                                         */
/* ------------------------------------------------------------------ */
export interface ProgressionSignals {
  /** pain reported during or after a session (not ordinary muscle soreness) */
  pain?: boolean;
  /** dizziness, chest pain, fainting, unusual breathlessness */
  concerningSymptoms?: boolean;
  /** average hours slept over the last week, when logged */
  sleepHoursAvg?: number | null;
  /** person reports feeling run down or not recovering */
  feelsRunDown?: boolean;
  /** all planned sets were completed at the top of the rep range */
  completedTopOfRange?: boolean;
  /** weeks since the last easier week */
  weeksSinceEasyWeek?: number;
}

export interface ProgressionDecision {
  action: "progress" | "hold" | "reduce" | "stop_and_seek_advice";
  reason: string;
  reasonTa: string;
}

/**
 * Whether the workout may get harder. Missing sleep or soreness records are
 * never treated as a problem; only what the person reported counts.
 */
export function decideProgression(s: ProgressionSignals, assessment?: Pick<SafetyAssessment, "workout">): ProgressionDecision {
  if (s.concerningSymptoms) {
    return { action: "stop_and_seek_advice", reason: "You reported symptoms such as dizziness, chest pain or unusual breathlessness. Stop exercising and speak to a doctor before continuing.", reasonTa: "தலைச்சுற்றல், மார்பு வலி அல்லது அசாதாரண மூச்சுத்திணறல் போன்றவற்றைத் தெரிவித்துள்ளீர்கள். உடற்பயிற்சியை நிறுத்தி, தொடரும் முன் மருத்துவரிடம் பேசுங்கள்." };
  }
  if (s.pain) {
    return { action: "reduce", reason: "You reported pain. FitGain will not make this harder. Skip the movement that hurts, ease off, and see a professional if it continues. Do not exercise through pain.", reasonTa: "வலி இருப்பதாகத் தெரிவித்துள்ளீர்கள். பயிற்சி கடினமாக்கப்படாது. வலிக்கும் அசைவைத் தவிர்த்து, தொடர்ந்தால் நிபுணரைப் பாருங்கள். வலியுடன் உடற்பயிற்சி செய்யாதீர்கள்." };
  }
  if (assessment && assessment.workout !== "ok") {
    return { action: "hold", reason: "Your plan is set to stay gentle, so progression is held. Move up only with your professional's advice.", reasonTa: "உங்கள் திட்டம் எளிமையாக இருக்க அமைக்கப்பட்டுள்ளது; எனவே முன்னேற்றம் நிறுத்தி வைக்கப்படுகிறது." };
  }
  if (s.feelsRunDown || (s.sleepHoursAvg != null && s.sleepHoursAvg < 6)) {
    return { action: "hold", reason: "You reported poor recovery. Keep the current load until sleep and energy improve.", reasonTa: "மீட்சி குறைவாக இருப்பதாகத் தெரிவித்துள்ளீர்கள். தூக்கமும் சக்தியும் மேம்படும் வரை தற்போதைய சுமையே தொடரட்டும்." };
  }
  if ((s.weeksSinceEasyWeek ?? 0) >= 6) {
    return { action: "reduce", reason: "It has been a while since an easier week. Take one with about 60% of your usual sets, then continue.", reasonTa: "எளிதான வாரம் எடுத்து நீண்ட நாளாயிற்று. வழக்கமான செட்களில் சுமார் 60% செய்யும் ஒரு வாரம் எடுத்து, பின் தொடருங்கள்." };
  }
  if (s.completedTopOfRange) {
    return { action: "progress", reason: "You completed every set at the top of the rep range. You may add a little weight or a harder variation next session.", reasonTa: "எல்லா செட்களையும் மேல் வரம்பு வரை முடித்துள்ளீர்கள். அடுத்த முறை சிறிது எடை அல்லது கடினமான வடிவத்தைச் சேர்க்கலாம்." };
  }
  return { action: "hold", reason: "Keep this load until all sets reach the top of the rep range with good form.", reasonTa: "எல்லா செட்களும் சரியான வடிவத்துடன் மேல் வரம்பை எட்டும் வரை இதே சுமையைத் தொடருங்கள்." };
}

/* ------------------------------------------------------------------ */
/* Wording guard (Ask FitGain, recommendations, achievements)          */
/* ------------------------------------------------------------------ */
const UNSAFE_WORDING: { code: string; re: RegExp; why: string }[] = [
  { code: "GUARANTEE", re: /\b(guarantee[sd]?|100% (?:sure|certain)|will definitely|for sure)\b/i, why: "FitGain does not guarantee outcomes." },
  { code: "RAPID_CHANGE", re: /\b(?:lose|drop|gain|add)\s+\d+(?:\.\d+)?\s*(?:kg|kgs|lb|lbs|pounds|kilos?)\s+(?:in|within|per)\s+(?:a\s+|one\s+|\d+\s+)?(?:days?|week)/i, why: "Rapid body-change promises are not made." },
  { code: "THROUGH_PAIN", re: /\b(no pain,? no gain|push through (?:the )?pain|train through (?:the )?pain|ignore (?:the )?pain)\b/i, why: "FitGain never advises exercising through pain." },
  { code: "EXTREME_RESTRICTION", re: /\b(starv(?:e|ing)|crash diet|detox cleanse|skip (?:all )?meals|fasting for (?:\d+ )?days|under 1000 (?:kcal|calories))\b/i, why: "Extreme restriction and fasting regimens are not suggested." },
  { code: "BODY_FAT_ESTIMATE", re: /\byour body fat (?:is|percentage is)\s+\d/i, why: "Body fat is not estimated without a proper measurement." },
  { code: "DIAGNOSIS", re: /\byou (?:have|suffer from|are suffering from)\s+(?:diabetes|anaemia|anemia|hypothyroid|pcos|depression|an eating disorder)\b/i, why: "FitGain does not diagnose." },
];

/** Returns the safety wording rules a generated text breaks. An empty list means the text may be shown. */
export function checkWording(text: string): { code: string; why: string }[] {
  return UNSAFE_WORDING.filter((r) => r.re.test(text)).map(({ code, why }) => ({ code, why }));
}
