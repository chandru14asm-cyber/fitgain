import { z } from "zod";
import { DateKey } from "./types";

/* Phase 3 records: journal, goals, correction history. */

export const JOURNAL_SCALES = ["appetite", "energy", "mood", "sleepQuality", "workoutDifficulty", "soreness", "digestion"] as const;
export type JournalScale = (typeof JOURNAL_SCALES)[number];
const scale = z.number().int().min(1).max(5).nullable().default(null);

export const JournalEntry = z.object({
  id: z.string(),
  date: DateKey,
  /** Free text. Everything here is private to the phone. */
  text: z.string().max(5000).default(""),
  appetite: scale,
  energy: scale,
  mood: scale,
  sleepQuality: scale,
  workoutDifficulty: scale,
  soreness: scale,
  digestion: scale,
  mealExperience: z.string().max(1000).default(""),
  challenges: z.string().max(1000).default(""),
  achievements: z.string().max(1000).default(""),
  tags: z.array(z.string().max(30)).max(20).default([]),
  /** Private entries are left out of exports unless chosen one by one. */
  private: z.boolean().default(false),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type JournalEntry = z.infer<typeof JournalEntry>;

export const GOAL_CATEGORIES = ["weight_gain", "strength", "consistency", "mobility", "sleep", "nutrition", "hydration", "budget", "meal_prep"] as const;
export type GoalCategory = (typeof GOAL_CATEGORIES)[number];

/** What is measured. "auto" metrics are computed from your own records; "manual" ones you update yourself. */
export const GOAL_METRICS = ["weight_kg", "workouts_per_week", "sleep_hours_avg", "water_ml_avg", "protein_g_avg", "meals_logged_pct", "manual"] as const;
export type GoalMetric = (typeof GOAL_METRICS)[number];

export const GoalMilestone = z.object({
  id: z.string(),
  title: z.string().max(80),
  /** value on the goal's metric that counts as reached; null means tick it manually */
  value: z.number().nullable(),
  reachedOn: DateKey.nullable().default(null),
});
export type GoalMilestone = z.infer<typeof GoalMilestone>;

export const GoalProgressPoint = z.object({ date: DateKey, value: z.number(), note: z.string().max(200).default("") });
export type GoalProgressPoint = z.infer<typeof GoalProgressPoint>;

export const Goal = z.object({
  id: z.string(),
  name: z.string().min(1).max(80),
  category: z.enum(GOAL_CATEGORIES),
  metric: z.enum(GOAL_METRICS),
  unit: z.string().max(20).default(""),
  startValue: z.number(),
  startDate: DateKey,
  targetValue: z.number(),
  reviewEveryDays: z.number().int().min(1).max(90).default(7),
  lastReviewed: DateKey.nullable().default(null),
  status: z.enum(["active", "paused", "completed"]),
  notes: z.string().max(1000).default(""),
  milestones: z.array(GoalMilestone).default([]),
  history: z.array(GoalProgressPoint).default([]),
  createdAt: z.number(),
});
export type Goal = z.infer<typeof Goal>;

export const CORRECTION_KINDS = [
  "duplicate_meal", "duplicate_workout", "missing_quantity", "invalid_serving", "missing_sets",
  "unusual_value", "inconsistent_units", "incomplete_day",
] as const;
export type CorrectionKind = (typeof CORRECTION_KINDS)[number];

/** What was done about a data problem, with the original record kept so it can be restored. */
export const CorrectionRecord = z.object({
  id: z.string(),
  createdAt: z.number(),
  kind: z.enum(CORRECTION_KINDS),
  action: z.enum(["deleted", "edited", "dismissed"]),
  table: z.string(),
  recordId: z.string(),
  description: z.string(),
  before: z.unknown().nullable().default(null),
  after: z.unknown().nullable().default(null),
  undone: z.boolean().default(false),
});
export type CorrectionRecord = z.infer<typeof CorrectionRecord>;
