import { z } from "zod";
import { WorkoutPlanDay } from "../types";

/**
 * FitGain 2.0 personalization data model. Every record here lives in the
 * active user's own database file (one file per profile), so it is private to
 * that profile by construction. Shared reference data (foods, recipes,
 * exercises) is not here.
 *
 * Shared contract for the parallel work on phases 3-7: add fields only as
 * optional, never rename or remove one.
 */

const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const HM = z.string().regex(/^\d{2}:\d{2}$/);

/* ---------------- Fitness goals (section 4 and 6) ---------------- */
export const FITNESS_GOALS = [
  "healthy_weight_gain", "muscle", "strength", "maintenance", "weight_management", "recomposition",
  "endurance", "cardio", "flexibility", "mobility", "sleep", "wellness", "activity", "sport", "custom",
] as const;
export type FitnessGoal = (typeof FITNESS_GOALS)[number];
export const FITNESS_GOAL_INFO: Record<FitnessGoal, { name: string; nameTa: string; icon: string }> = {
  healthy_weight_gain: { name: "Healthy weight gain", nameTa: "ஆரோக்கியமான எடை அதிகரிப்பு", icon: "trending-up-outline" },
  muscle: { name: "Muscle development", nameTa: "தசை வளர்ச்சி", icon: "barbell-outline" },
  strength: { name: "Strength", nameTa: "வலிமை", icon: "fitness-outline" },
  maintenance: { name: "Weight maintenance", nameTa: "எடை பராமரிப்பு", icon: "remove-outline" },
  weight_management: { name: "Healthy weight management", nameTa: "ஆரோக்கியமான எடை மேலாண்மை", icon: "scale-outline" },
  recomposition: { name: "Body recomposition", nameTa: "உடல் மறுசீரமைப்பு", icon: "swap-vertical-outline" },
  endurance: { name: "Endurance", nameTa: "சகிப்புத்தன்மை", icon: "walk-outline" },
  cardio: { name: "Cardiovascular fitness", nameTa: "இதய நலம்", icon: "heart-outline" },
  flexibility: { name: "Flexibility", nameTa: "நெகிழ்வுத்தன்மை", icon: "body-outline" },
  mobility: { name: "Mobility", nameTa: "இயக்கத்திறன்", icon: "accessibility-outline" },
  sleep: { name: "Better sleep", nameTa: "நல்ல தூக்கம்", icon: "moon-outline" },
  wellness: { name: "General wellness", nameTa: "பொது நலம்", icon: "leaf-outline" },
  activity: { name: "More daily activity", nameTa: "அதிக தினசரி செயல்பாடு", icon: "footsteps-outline" },
  sport: { name: "Sport conditioning", nameTa: "விளையாட்டு பயிற்சி", icon: "football-outline" },
  custom: { name: "Custom goal", nameTa: "தனிப்பயன் இலக்கு", icon: "create-outline" },
};

/** A selected fitness goal (table `fitGoals`). Measurable targets stay in the existing `goals` table and can be linked. */
export const FitGoal = z.object({
  id: z.string(),
  kind: z.enum(FITNESS_GOALS),
  role: z.enum(["primary", "secondary"]),
  /** 1 = highest */
  priority: z.number().int().min(1).max(15),
  customName: z.string().max(80).default(""),
  startingCondition: z.string().max(300).default(""),
  desiredOutcome: z.string().max(300).default(""),
  /** optional measurable target; links to a tracking goal in `goals` when set */
  trackingGoalId: z.string().nullable().default(null),
  startDate: DateKey,
  reviewDate: DateKey.nullable().default(null),
  status: z.enum(["active", "paused", "completed", "archived", "replaced"]),
  replacedBy: z.string().nullable().default(null),
  phaseId: z.string().nullable().default(null),
  history: z.array(z.object({ at: z.number(), status: z.string(), note: z.string().max(200).default("") })).default([]),
  createdAt: z.number(),
});
export type FitGoal = z.infer<typeof FitGoal>;

/* ---------------- Fitness journey phases (section 13) ---------------- */
export const PHASE_KINDS = ["foundation", "weight_gain", "muscle", "strength", "endurance", "maintenance", "recovery", "wellness", "custom"] as const;
export type PhaseKind = (typeof PHASE_KINDS)[number];
export const FitPhase = z.object({
  id: z.string(),
  kind: z.enum(PHASE_KINDS),
  name: z.string().max(80),
  primaryGoalId: z.string().nullable(),
  secondaryGoalIds: z.array(z.string()).default([]),
  startDate: DateKey,
  reviewDate: DateKey.nullable().default(null),
  endDate: DateKey.nullable().default(null),
  status: z.enum(["planned", "active", "ended"]),
  /** planVersions id of the meal plan and workoutPlanVersions id active in this phase */
  mealPlanVersionId: z.string().nullable().default(null),
  workoutPlanVersionId: z.string().nullable().default(null),
  /** targets row id (targets are versioned by effectiveFrom) */
  targetsId: z.string().nullable().default(null),
  measures: z.array(z.string()).default([]),
  milestones: z.array(z.object({ label: z.string().max(80), date: DateKey.nullable(), done: z.boolean().default(false) })).default([]),
  createdAt: z.number(),
});
export type FitPhase = z.infer<typeof FitPhase>;

/* ---------------- Workout plan versions (section 10, 13) ---------------- */
export const WorkoutPlanVersion = z.object({
  id: z.string(),
  createdAt: z.number(),
  label: z.string().max(80),
  reason: z.string().max(300).default(""),
  source: z.enum(["original", "generated", "manual", "professional", "before_change"]),
  days: z.array(WorkoutPlanDay),
  /** generator inputs, so a plan can be explained later */
  basis: z.record(z.string(), z.unknown()).default({}),
  archived: z.boolean().default(false),
});
export type WorkoutPlanVersion = z.infer<typeof WorkoutPlanVersion>;

/* ---------------- Personalization (sections 3, 18) ---------------- */
export const EXPERIENCE = ["none", "beginner", "intermediate", "advanced"] as const;
export const LOCATIONS = ["home", "gym", "outdoors", "mixed"] as const;
export const TRAINING_STYLES = ["full_body", "upper_lower", "ppl", "bodyweight", "dumbbell", "gym", "bands", "mobility", "flexibility", "walking", "running", "cardio", "active_recovery"] as const;

export const Personalization = z.object({
  id: z.literal("me"),
  units: z.object({ weight: z.enum(["kg", "lb"]).default("kg"), height: z.enum(["cm", "ft_in"]).default("cm") }).default({ weight: "kg", height: "cm" }),
  country: z.string().max(60).default(""),
  dateOfBirth: DateKey.nullable().default(null),
  avatarUri: z.string().nullable().default(null),
  fitness: z.object({
    experience: z.enum(EXPERIENCE).nullable().default(null),
    workoutsPerWeekNow: z.number().int().min(0).max(14).nullable().default(null),
    selfRating: z.number().int().min(1).max(5).nullable().default(null),
    lifestyle: z.string().max(200).default(""),
    limitations: z.array(z.string().max(120)).default([]),
  }).default({ experience: null, workoutsPerWeekNow: null, selfRating: null, lifestyle: "", limitations: [] }),
  food: z.object({
    mealsPerDay: z.number().int().min(1).max(8).nullable().default(null),
    cookingSkill: z.enum(["none", "basic", "comfortable", "experienced"]).nullable().default(null),
    cookMinutesPerDay: z.number().int().min(0).max(300).nullable().default(null),
    householdServings: z.number().int().min(1).max(12).default(1),
    disliked: z.array(z.string()).default([]),
  }).default({ mealsPerDay: null, cookingSkill: null, cookMinutesPerDay: null, householdServings: 1, disliked: [] }),
  workout: z.object({
    location: z.enum(LOCATIONS).nullable().default(null),
    days: z.array(z.number().int().min(0).max(6)).default([]),
    preferredTime: HM.nullable().default(null),
    maxMinutes: z.number().int().min(5).max(240).nullable().default(null),
    styles: z.array(z.enum(TRAINING_STYLES)).default([]),
    enjoys: z.array(z.string()).default([]),
    avoids: z.array(z.string()).default([]),
  }).default({ location: null, days: [], preferredTime: null, maxMinutes: null, styles: [], enjoys: [], avoids: [] }),
  lifestyle: z.object({
    occupation: z.string().max(80).default(""),
    workStart: HM.nullable().default(null),
    workEnd: HM.nullable().default(null),
    shift: z.enum(["day", "night", "rotating", "none"]).nullable().default(null),
    wake: HM.nullable().default(null),
    bed: HM.nullable().default(null),
    commuteMinutes: z.number().int().min(0).max(600).nullable().default(null),
    restDays: z.array(z.number().int().min(0).max(6)).default([]),
    weekend: z.string().max(200).default(""),
  }).default({ occupation: "", workStart: null, workEnd: null, shift: null, wake: null, bed: null, commuteMinutes: null, restDays: [], weekend: "" }),
  /** Optional and only with consent. Used only to decide when automatic plans are not appropriate. */
  health: z.object({
    consentAt: z.number().nullable().default(null),
    conditions: z.array(z.string().max(120)).default([]),
    injuries: z.array(z.string().max(120)).default([]),
    takesMedication: z.boolean().nullable().default(null),
    pregnancy: z.enum(["no", "pregnant", "postpartum", "prefer_not"]).nullable().default(null),
    underProfessionalCare: z.boolean().default(false),
    exerciseRestrictions: z.string().max(300).default(""),
    eatingDisorderHistory: z.boolean().nullable().default(null),
  }).default({ consentAt: null, conditions: [], injuries: [], takesMedication: null, pregnancy: null, underProfessionalCare: false, exerciseRestrictions: "", eatingDisorderHistory: null }),
  /** manual targets set with a professional: when true, nothing recalculates targets automatically */
  manualTargets: z.boolean().default(false),
  updatedAt: z.number(),
});
export type Personalization = z.infer<typeof Personalization>;

export function defaultPersonalization(now = Date.now()): Personalization {
  return Personalization.parse({ id: "me", updatedAt: now });
}

/* ---------------- Dashboard (section 11) ---------------- */
export const WIDGET_KEYS = [
  "weight_trend", "nutrition_today", "protein", "meal_adherence", "strength", "recovery", "workout_volume", "exercise_history",
  "muscle_groups", "habits", "activity", "workout_consistency", "sleep", "training_time", "distance", "cardio_sessions",
  "hydration", "mobility", "next_meal", "next_workout", "grocery", "journey",
] as const;
export type WidgetKey = (typeof WIDGET_KEYS)[number];
export const DashboardPrefs = z.object({
  id: z.literal("dashboard"),
  widgets: z.array(z.object({ key: z.enum(WIDGET_KEYS), visible: z.boolean() })),
  hideSensitive: z.boolean().default(false),
  /** goal the current layout was made for; null = customised by the person */
  defaultsFor: z.enum(FITNESS_GOALS).nullable().default(null),
  updatedAt: z.number(),
});
export type DashboardPrefs = z.infer<typeof DashboardPrefs>;
