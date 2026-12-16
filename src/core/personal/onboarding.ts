import { z } from "zod";
import type { FitGainDB } from "../db";
import { bmi, estimateMaintenance, starterTargets } from "../analytics";
import { applyPreset, saveDietSettings } from "../diet/engine";
import { Allergen, DietPreset, Restriction } from "../diet/types";
import { saveEquipment } from "../equipment";
import { setTimeZone, todayKey, uid, hhmmNow } from "../time";
import { ActivityLevel, type EquipmentType } from "../types";
import { applyGoalSelection, detectConflicts, goalName, validateChoices, type GoalChoice } from "./goals";
import { computeNutrition } from "./nutritionEngine";
import { assessSafety, checkGoals, type SafetyInput } from "./safety";
import { savePersonalization } from "./store";
import { EXPERIENCE, FITNESS_GOALS, LOCATIONS, TRAINING_STYLES } from "./types";

/**
 * New-person onboarding (spec section 3). The wizard keeps its answers in a
 * draft saved in the profile's own database after every step, so a person can
 * go back, edit, close the app and resume. Nothing is written to the real
 * records until the last step is approved, and nothing is invented: no weight,
 * workout or meal history is created.
 */

export const STEP_COUNT = 10;
export const DRAFT_KEY = "onboardingDraft";

const HM = z.string().regex(/^\d{2}:\d{2}$/);
const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const EQUIPMENT_CHOICES = ["none", "dumbbell", "adjustable_dumbbell", "barbell", "band", "kettlebell", "machines", "pullup_bar", "bench", "mat", "custom"] as const;
export type EquipmentChoice = (typeof EQUIPMENT_CHOICES)[number];
export const EQUIPMENT_CHOICE_INFO: Record<EquipmentChoice, { en: string; ta: string; type: EquipmentType | null; hasWeight: boolean }> = {
  none: { en: "No equipment", ta: "உபகரணம் இல்லை", type: null, hasWeight: false },
  dumbbell: { en: "Dumbbells", ta: "டம்பெல்ஸ்", type: "dumbbell", hasWeight: true },
  adjustable_dumbbell: { en: "Adjustable dumbbells", ta: "மாற்றக்கூடிய டம்பெல்ஸ்", type: "dumbbell", hasWeight: true },
  barbell: { en: "Barbell", ta: "பார்பெல்", type: "barbell", hasWeight: true },
  band: { en: "Resistance bands", ta: "ரெசிஸ்டன்ஸ் பேண்ட்", type: "band", hasWeight: false },
  kettlebell: { en: "Kettlebell", ta: "கெட்டில்பெல்", type: "kettlebell", hasWeight: true },
  machines: { en: "Exercise machines", ta: "உடற்பயிற்சி இயந்திரங்கள்", type: "other", hasWeight: false },
  pullup_bar: { en: "Pull-up bar", ta: "புல்-அப் பார்", type: "pullup_bar", hasWeight: false },
  bench: { en: "Workout bench", ta: "பெஞ்ச்", type: "bench", hasWeight: false },
  mat: { en: "Exercise mat", ta: "உடற்பயிற்சி மேட்", type: "mat", hasWeight: false },
  custom: { en: "Other equipment", ta: "மற்ற உபகரணம்", type: "other", hasWeight: false },
};

export const EquipmentPick = z.object({
  choice: z.enum(EQUIPMENT_CHOICES),
  /** kg per piece (heaviest for adjustable) */
  weightKg: z.number().min(0).max(200).nullable().default(null),
  quantity: z.number().int().min(1).max(50).default(1),
  /** name for "other equipment" */
  label: z.string().max(60).default(""),
});
export type EquipmentPick = z.infer<typeof EquipmentPick>;

export const OnboardingDraft = z.object({
  version: z.literal(1).default(1),
  /* step 2 */
  name: z.string().max(60).default(""),
  dob: DateKey.nullable().default(null),
  ageYears: z.number().int().min(0).max(120).nullable().default(null),
  sex: z.enum(["male", "female", "other"]).nullable().default(null),
  heightCm: z.number().nullable().default(null),
  weightKg: z.number().nullable().default(null),
  units: z.object({ weight: z.enum(["kg", "lb"]), height: z.enum(["cm", "ft_in"]) }).default({ weight: "kg", height: "cm" }),
  country: z.string().max(60).default(""),
  language: z.enum(["en", "ta"]).default("en"),
  timezone: z.string().default("Asia/Kolkata"),
  avatarUri: z.string().nullable().default(null),
  /* step 3 */
  activity: ActivityLevel.nullable().default(null),
  experience: z.enum(EXPERIENCE).nullable().default(null),
  workoutsPerWeekNow: z.number().int().min(0).max(14).nullable().default(null),
  selfRating: z.number().int().min(1).max(5).nullable().default(null),
  lifestyleText: z.string().max(200).default(""),
  limitations: z.array(z.string().max(120)).default([]),
  waistCm: z.number().nullable().default(null),
  chestCm: z.number().nullable().default(null),
  /* step 4 */
  goals: z.array(z.object({
    kind: z.enum(FITNESS_GOALS), role: z.enum(["primary", "secondary"]), priority: z.number().optional(),
    customName: z.string().max(80).optional(), desiredOutcome: z.string().max(300).optional(),
  })).default([]),
  /* step 5 */
  preset: DietPreset.default("vegetarian"),
  allergies: z.array(Allergen).default([]),
  intolerances: z.array(Allergen).default([]),
  restrictions: z.array(Restriction).default([]),
  dislikedText: z.string().max(300).default(""),
  likedText: z.string().max(300).default(""),
  cuisine: z.enum(["south_indian", "north_indian", "any_indian"]).default("south_indian"),
  weeklyBudget: z.number().min(0).max(1000000).default(0),
  mealsPerDay: z.number().int().min(1).max(8).nullable().default(null),
  cookingSkill: z.enum(["none", "basic", "comfortable", "experienced"]).nullable().default(null),
  cookMinutes: z.number().int().min(0).max(300).nullable().default(null),
  servings: z.number().int().min(1).max(12).default(1),
  /* step 6 */
  location: z.enum(LOCATIONS).nullable().default(null),
  workoutDays: z.array(z.number().int().min(0).max(6)).default([]),
  workoutTime: HM.nullable().default(null),
  maxMinutes: z.number().int().min(5).max(240).nullable().default(null),
  styles: z.array(z.enum(TRAINING_STYLES)).default([]),
  enjoys: z.string().max(300).default(""),
  avoids: z.string().max(300).default(""),
  equipment: z.array(EquipmentPick).default([]),
  /* step 7 */
  occupation: z.string().max(80).default(""),
  shift: z.enum(["day", "night", "rotating", "none"]).nullable().default(null),
  workStart: HM.nullable().default(null),
  workEnd: HM.nullable().default(null),
  wake: HM.nullable().default(null),
  bed: HM.nullable().default(null),
  commuteMinutes: z.number().int().min(0).max(600).nullable().default(null),
  restDays: z.array(z.number().int().min(0).max(6)).default([]),
  weekend: z.string().max(200).default(""),
  /* step 8 (optional, with consent) */
  healthConsent: z.boolean().default(false),
  conditions: z.string().max(300).default(""),
  injuries: z.string().max(300).default(""),
  takesMedication: z.boolean().nullable().default(null),
  pregnancy: z.enum(["no", "pregnant", "postpartum", "prefer_not"]).nullable().default(null),
  underProfessionalCare: z.boolean().default(false),
  eatingDisorderHistory: z.boolean().nullable().default(null),
  exerciseRestrictions: z.string().max(300).default(""),
  /* step 9 */
  planApproved: z.boolean().default(false),
});
export type OnboardingDraft = z.infer<typeof OnboardingDraft>;

export function newDraft(over: Partial<OnboardingDraft> = {}): OnboardingDraft {
  return OnboardingDraft.parse({ ...over });
}

export async function loadDraft(db: FitGainDB, fallback: Partial<OnboardingDraft> = {}): Promise<OnboardingDraft> {
  const row = await db.meta.get(DRAFT_KEY);
  const parsed = OnboardingDraft.safeParse(row?.value);
  return parsed.success ? parsed.data : newDraft(fallback);
}
export async function saveDraft(db: FitGainDB, d: OnboardingDraft) {
  await db.meta.put({ key: DRAFT_KEY, value: d });
}

/* ------------------------------ units ------------------------------ */
export const LB_PER_KG = 2.2046226218;
export const kgToLb = (kg: number) => kg * LB_PER_KG;
export const lbToKg = (lb: number) => lb / LB_PER_KG;
export const ftInToCm = (ft: number, inch: number) => (ft * 12 + inch) * 2.54;
export function cmToFtIn(cm: number): { ft: number; inch: number } {
  const total = Math.round(cm / 2.54);
  return { ft: Math.floor(total / 12), inch: total % 12 };
}
const round1 = (n: number) => Math.round(n * 10) / 10;
export const showWeight = (kg: number, u: "kg" | "lb") => (u === "kg" ? `${round1(kg)} kg` : `${round1(kgToLb(kg))} lb`);

export function ageFromDob(dob: string, today = todayKey()): number {
  const [y, m, d] = dob.split("-").map(Number);
  const [ty, tm, td] = today.split("-").map(Number);
  let a = ty - y;
  if (tm < m || (tm === m && td < d)) a--;
  return a;
}
export function draftAge(d: OnboardingDraft, today = todayKey()): number | null {
  return d.dob ? ageFromDob(d.dob, today) : d.ageYears;
}

/* ------------------------------ step checks ------------------------------ */
/** Returns a message when the step can't be left yet, otherwise null. Steps 3, 7 and 8 are optional. */
export function stepError(d: OnboardingDraft, step: number, today = todayKey()): string | null {
  switch (step) {
    case 2: {
      const age = draftAge(d, today);
      if (age === null) return "Enter your date of birth or your age.";
      if (age < 13) return "FitGain is for people aged 13 and over.";
      if (age > 100) return "Check your age.";
      if (!d.sex) return "Choose an option for the energy estimate. 'Prefer not to say' is fine.";
      if (!d.heightCm || d.heightCm < 100 || d.heightCm > 250) return "Height must be between 100 and 250 cm.";
      if (!d.weightKg || d.weightKg < 25 || d.weightKg > 250) return "Weight must be between 25 and 250 kg.";
      try { new Intl.DateTimeFormat("en", { timeZone: d.timezone }); } catch { return "Time zone not recognised (example: Asia/Kolkata)."; }
      return null;
    }
    case 3:
      if (!d.activity) return "Choose your usual activity level. It sets the reference energy estimate.";
      if (d.waistCm !== null && (d.waistCm < 30 || d.waistCm > 250)) return "Waist must be between 30 and 250 cm.";
      if (d.chestCm !== null && (d.chestCm < 30 || d.chestCm > 250)) return "Chest must be between 30 and 250 cm.";
      return null;
    case 4:
      return validateChoices(d.goals as GoalChoice[]);
    case 5:
      return null;
    case 6: {
      if (!d.location) return "Choose where you usually work out.";
      if (d.equipment.some((e) => e.choice === "custom" && !e.label.trim())) return "Name your other equipment, or remove it.";
      if (d.equipment.some((e) => EQUIPMENT_CHOICE_INFO[e.choice].hasWeight && (e.weightKg === null || e.weightKg <= 0))) return "Enter the weight of your dumbbells, barbell or kettlebell.";
      return null;
    }
    case 8:
      return null;
    default:
      return null;
  }
}

/* ------------------------------ safety cautions ------------------------------ */
export type Caution = { level: "ok" | "limited" | "manual"; reasons: string[]; reasonsTa: string[] };

/** The draft's answers as the safety layer's input (health answers only with consent). */
export function draftSafetyInput(d: OnboardingDraft, today = todayKey()): SafetyInput {
  const goals = d.goals.map((g) => g.kind);
  return {
    age: draftAge(d, today), heightCm: d.heightCm, weightKg: d.weightKg, goals,
    primaryGoal: d.goals.find((g) => g.role === "primary")?.kind ?? null,
    health: d.healthConsent
      ? { consentAt: 1, conditions: splitList(d.conditions), injuries: splitList(d.injuries), takesMedication: d.takesMedication, pregnancy: d.pregnancy, underProfessionalCare: d.underProfessionalCare, exerciseRestrictions: d.exerciseRestrictions.trim(), eatingDisorderHistory: d.eatingDisorderHistory }
      : null,
    limitations: [...d.limitations, ...(d.healthConsent && d.exerciseRestrictions.trim() ? [d.exerciseRestrictions.trim()] : [])],
  };
}

/**
 * Uses the shared safety layer (safety.ts) so setup, Ask FitGain and the plan
 * generators agree. "manual": no calculated targets (or a goal that is
 * blocked); "limited": estimates are general and workouts stay gentle.
 */
export function cautionFor(d: OnboardingDraft, today = todayKey()): Caution {
  const a = assessSafety(draftSafetyInput(d, today));
  const issues = checkGoals(d.goals.map((g) => g.kind), a).filter((i) => i.kind === "blocked");
  const rs = a.reasons.filter((r) => r.level !== "info");
  const level: Caution["level"] = a.nutrition === "manual_only" || a.workout === "manual_only" || issues.length ? "manual"
    : a.nutrition === "limited" || a.workout === "limited" ? "limited" : "ok";
  return { level, reasons: [...rs.map((r) => r.en), ...issues.map((i) => i.en)], reasonsTa: [...rs.map((r) => r.ta), ...issues.map((i) => i.ta)] };
}

/* ------------------------------ plan preview ------------------------------ */
export interface PlanPreview {
  goals: { name: string; role: "primary" | "secondary" }[];
  conflicts: ReturnType<typeof detectConflicts>;
  caution: Caution;
  /** Reference estimate of what you burn on a typical day. Not a target, and not a prescription. */
  maintenance: { bmr: number; tdee: number } | null;
  /** the goal-specific estimate offered for approval after setup (nutrition engine); null when not appropriate */
  goalPlan: { kcal: number; protein: number; weeklyChangeKg: number } | null;
  mealsPerDay: number | null;
  workoutDays: number[];
  recoveryDays: number[];
  maxMinutes: number | null;
  equipment: string[];
  diet: string;
  weeklyBudget: number;
  reminders: string[];
  metrics: string[];
  assumptions: string[];
}

export function buildPreview(d: OnboardingDraft, today = todayKey()): PlanPreview {
  const age = draftAge(d, today);
  const caution = cautionFor(d, today);
  const maintenance = age && d.activity && d.heightCm && d.weightKg
    ? estimateMaintenance({ gender: d.sex ?? "other", age, activityLevel: d.activity, heightCm: d.heightCm }, d.weightKg)
    : null;
  const goals = [...(d.goals as GoalChoice[])]
    .sort((a, b) => (a.role === b.role ? (a.priority ?? 99) - (b.priority ?? 99) : a.role === "primary" ? -1 : 1))
    .map((g) => ({ name: goalName({ kind: g.kind, customName: g.customName ?? "" }), role: g.role }));
  const kinds = new Set(d.goals.map((g) => g.kind));
  const metrics = ["Workouts completed", "Meals logged"];
  if (kinds.has("healthy_weight_gain") || kinds.has("weight_management") || kinds.has("maintenance")) metrics.unshift("Weight trend (only if you choose to log weight)");
  if (kinds.has("muscle") || kinds.has("strength")) metrics.push("Strength progress per exercise");
  if (kinds.has("endurance") || kinds.has("cardio")) metrics.push("Training time and sessions");
  if (kinds.has("sleep")) metrics.push("Sleep hours");
  if (kinds.has("flexibility") || kinds.has("mobility")) metrics.push("Mobility sessions");
  metrics.push("Water");
  const reminders: string[] = [];
  if (d.workoutDays.length) reminders.push(`Workout reminder on your ${d.workoutDays.length} training day${d.workoutDays.length > 1 ? "s" : ""}${d.workoutTime ? ` at ${d.workoutTime}` : ""}`);
  reminders.push("Meal and water reminders (you can turn each off)");
  if (d.bed) reminders.push(`Wind-down reminder before ${d.bed}`);
  if (kinds.has("healthy_weight_gain") || kinds.has("weight_management") || kinds.has("maintenance")) reminders.push("Weigh-in reminder (optional, off unless you want it)");
  const equipment = d.equipment.filter((e) => e.choice !== "none").map((e) => {
    const i = EQUIPMENT_CHOICE_INFO[e.choice];
    const nm = e.choice === "custom" ? e.label : i.en;
    return `${nm}${e.weightKg ? ` ${e.weightKg} kg` : ""}${e.quantity > 1 ? ` × ${e.quantity}` : ""}`;
  });
  const n = computeNutrition({
    sex: d.sex ?? "other", age, heightCm: d.heightCm, weightKg: d.weightKg, activityLevel: d.activity,
    workoutsPerWeek: d.workoutsPerWeekNow, availableDays: d.workoutDays.length || null, experience: d.experience,
    goals: d.goals.map((g) => ({ kind: g.kind, role: g.role })), health: draftSafetyInput(d, today).health,
    limitations: d.limitations, dietPreset: d.preset, mealsPerDay: d.mealsPerDay, asOf: today,
  });
  const goalPlan = n.status === "calculated" && n.targets && caution.level !== "manual"
    ? { kcal: n.targets.kcal, protein: n.targets.protein, weeklyChangeKg: n.energy?.expectedWeeklyChangeKg ?? 0 } : null;
  return {
    goalPlan,
    goals, conflicts: detectConflicts(d.goals as { kind: (typeof FITNESS_GOALS)[number] }[]), caution, maintenance,
    mealsPerDay: d.mealsPerDay, workoutDays: [...d.workoutDays].sort(), recoveryDays: [0, 1, 2, 3, 4, 5, 6].filter((x) => !d.workoutDays.includes(x)),
    maxMinutes: d.maxMinutes, equipment, diet: d.preset, weeklyBudget: d.weeklyBudget, reminders, metrics,
    assumptions: [
      "Energy figures use the Mifflin-St Jeor formula times an activity factor. They are population averages, and real needs differ from person to person.",
      "Starting targets keep your weight steady. They don't aim to gain or lose weight until you approve a goal-specific plan.",
      "Nothing here is medical advice, and no outcome is promised. Check changes with a professional if you have a health condition.",
      "You can change every answer later in Personalization.",
    ],
  };
}

/* ------------------------------ finishing ------------------------------ */
function splitList(s: string): string[] { return splitListImpl(s); }
const splitListImpl = (s: string) => s.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).slice(0, 40);

/**
 * Step 10: writes the approved answers to the profile's real records in one
 * transaction. Creates the profile, personalization, goals, equipment, diet
 * rules, starting reference targets and the first weigh-in the person typed.
 * No activity, meal or workout history is created. Safe to call once; a second
 * call with onboarded already true is refused.
 */
export async function finishOnboarding(db: FitGainDB, d: OnboardingDraft, now = Date.now(), today = todayKey()): Promise<{ goalsCreated: number }> {
  const err = stepError(d, 2, today) ?? stepError(d, 3, today) ?? stepError(d, 4, today) ?? stepError(d, 6, today);
  if (err) throw new Error(err);
  if ((await db.profile.get("me"))?.onboarded) throw new Error("This profile is already set up.");
  const age = draftAge(d, today)!;
  const caution = cautionFor(d, today);
  const kg = d.weightKg!, cm = d.heightCm!;
  const start = starterTargets({ gender: d.sex!, age: Math.min(100, age), activityLevel: d.activity, heightCm: cm }, kg);
  if (!start) throw new Error("Couldn't estimate starting targets. Check your age and activity level.");
  let goalsCreated = 0;
  await db.transaction("rw", [db.profile, db.targets, db.preferences, db.weights, db.measurements, db.personalization, db.fitGoals, db.equipment, db.dietSettings, db.foodRules, db.foodCategories, db.reminders, db.meta], async () => {
    await db.targets.clear();
    await db.targets.put(start);
    const loc = d.location ?? "home";
    await db.profile.update("me", {
      name: d.name.trim(), gender: d.sex!, age, activityLevel: d.activity, heightCm: cm, startWeightKg: kg, startDate: today,
      targetWeights: { initial: kg, intermediate: kg, longTerm: kg }, timezone: d.timezone, workoutLocation: loc,
      dietPreference: d.preset, onboarded: true,
    });
    await db.preferences.update("prefs", { language: d.language });
    await db.weights.add({ id: uid("w"), date: today, time: hhmmNow(), kg, note: "Starting weight" });
    if (d.waistCm !== null || d.chestCm !== null) {
      await db.measurements.put({ id: uid("m"), date: today, chest: d.chestCm, waist: d.waistCm, shoulders: null, bicepsL: null, bicepsR: null, forearm: null, thigh: null, calf: null, appetite: null, energy: null, digestion: null, sleepQuality: null, symptoms: "", note: "Entered during setup" });
    }
    await savePersonalization(db, {
      units: d.units, country: d.country.trim(), dateOfBirth: d.dob, avatarUri: d.avatarUri,
      fitness: { experience: d.experience, workoutsPerWeekNow: d.workoutsPerWeekNow, selfRating: d.selfRating, lifestyle: d.lifestyleText.trim(), limitations: d.limitations },
      food: { mealsPerDay: d.mealsPerDay, cookingSkill: d.cookingSkill, cookMinutesPerDay: d.cookMinutes, householdServings: d.servings, disliked: splitList(d.dislikedText) },
      workout: { location: d.location, days: [...d.workoutDays].sort(), preferredTime: d.workoutTime, maxMinutes: d.maxMinutes, styles: d.styles, enjoys: splitList(d.enjoys), avoids: splitList(d.avoids) },
      lifestyle: { occupation: d.occupation.trim(), workStart: d.workStart, workEnd: d.workEnd, shift: d.shift, wake: d.wake, bed: d.bed, commuteMinutes: d.commuteMinutes, restDays: d.restDays, weekend: d.weekend.trim() },
      health: d.healthConsent
        ? { consentAt: now, conditions: splitList(d.conditions), injuries: splitList(d.injuries), takesMedication: d.takesMedication, pregnancy: d.pregnancy, underProfessionalCare: d.underProfessionalCare, exerciseRestrictions: d.exerciseRestrictions.trim(), eatingDisorderHistory: d.eatingDisorderHistory }
        : { consentAt: null, conditions: [], injuries: [], takesMedication: null, pregnancy: null, underProfessionalCare: false, exerciseRestrictions: "", eatingDisorderHistory: null },
      manualTargets: caution.level === "manual",
    });
    // equipment: bodyweight is always there; the rest is exactly what was entered
    for (const e of await db.equipment.toArray()) if (e.type !== "bodyweight") await db.equipment.delete(e.id);
    for (const e of d.equipment) {
      const info = EQUIPMENT_CHOICE_INFO[e.choice];
      if (!info.type) continue;
      const name = e.choice === "custom" ? e.label.trim() : e.choice === "adjustable_dumbbell" ? "Adjustable dumbbells" : e.choice === "machines" ? "Exercise machines" : info.en;
      await saveEquipment(db, { name: e.weightKg && e.choice !== "adjustable_dumbbell" ? `${e.weightKg} kg ${info.en.toLowerCase()}` : name, type: info.type, weightKg: info.hasWeight ? e.weightKg : null, quantity: e.quantity, resistance: e.choice === "adjustable_dumbbell" ? "adjustable" : e.choice === "machines" ? "machines" : "", purchaseDate: null, costInr: null });
    }
    await applyPreset(db, d.preset);
    await saveDietSettings(db, { allergies: d.allergies, intolerances: d.intolerances, restrictions: d.restrictions, weeklyBudget: d.weeklyBudget, cuisine: d.cuisine, maxCookMinutes: d.cookMinutes ?? 0, allergyWarningSeen: d.allergies.length > 0 });
    // reminders that depend on the person's own routine
    const w = await db.reminders.get("rem_workout");
    if (w) await db.reminders.put({ ...w, time: d.workoutTime ?? w.time, days: d.workoutDays.length ? [...d.workoutDays].sort() : w.days, enabled: d.workoutDays.length > 0 });
    const wt = await db.reminders.get("rem_weight");
    // weighing is optional for everyone: the reminder starts off and can be switched on in Reminder times
    if (wt) await db.reminders.put({ ...wt, enabled: false });
    const sl = await db.reminders.get("rem_sleep");
    if (sl && d.bed) await db.reminders.put({ ...sl, time: shiftHM(d.bed, -30) });
    if (d.goals.length) goalsCreated = (await applyGoalSelection(db, d.goals as GoalChoice[], now, today)).created.length;
    await db.meta.put({ key: "onboardingDone", value: now });
    await db.meta.delete(DRAFT_KEY);
  });
  setTimeZone(d.timezone);
  return { goalsCreated };
}

export function shiftHM(hm: string, deltaMin: number): string {
  const [h, m] = hm.split(":").map(Number);
  const t = (((h * 60 + m + deltaMin) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
