import { z } from "zod";
import { Allergen, Micros } from "./diet/types";

/* ------------------------------------------------------------------ */
/* Shared                                                              */
/* ------------------------------------------------------------------ */
export const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const TimeHM = z.string().regex(/^\d{1,2}:\d{2}$/, "Use HH:MM");

export const Nutrients = z.object({
  kcal: z.number().min(0),
  protein: z.number().min(0),
  carbs: z.number().min(0),
  fat: z.number().min(0),
  fibre: z.number().min(0),
});
export type Nutrients = z.infer<typeof Nutrients>;

export const UNITS = ["g", "ml", "cup", "piece", "tsp", "tbsp", "serving"] as const;
export const Unit = z.enum(UNITS);
export type Unit = z.infer<typeof Unit>;

export const GROCERY_CATEGORIES = [
  "Vegetables",
  "Fruits",
  "Eggs",
  "Dairy",
  "Pulses",
  "Rice and grains",
  "Cooking essentials",
  "Poultry",
  "Meat",
  "Fish and seafood",
  "Nuts and seeds",
  "Dried fruits",
  "Oils and fats",
] as const;
export const GroceryCategory = z.enum(GROCERY_CATEGORIES);
export type GroceryCategory = z.infer<typeof GroceryCategory>;

/* ------------------------------------------------------------------ */
/* Profile, targets, preferences                                      */
/* ------------------------------------------------------------------ */
export const ActivityLevel = z.enum(["sedentary", "light", "moderate", "active", "very_active"]);
export type ActivityLevel = z.infer<typeof ActivityLevel>;

export const Profile = z.object({
  id: z.literal("me"),
  name: z.string().max(60).default(""),
  gender: z.enum(["male", "female", "other"]),
  age: z.number().int().min(13).max(100).nullable(),
  activityLevel: ActivityLevel.nullable(),
  heightCm: z.number().min(100).max(250),
  startWeightKg: z.number().min(25).max(250),
  startDate: DateKey,
  bodyType: z.string(),
  primaryGoal: z.string(),
  secondaryGoal: z.string(),
  targetWeights: z.object({
    initial: z.number().min(25).max(250),
    intermediate: z.number().min(25).max(250),
    longTerm: z.number().min(25).max(250),
  }),
  workoutLocation: z.string(),
  equipment: z.string(),
  dumbbellKg: z.number().min(0).max(100),
  dietPreference: z.string(),
  dietRules: z.array(z.string()),
  currency: z.string().default("INR"),
  timezone: z.string().default("Asia/Kolkata"),
  onboarded: z.boolean().default(false),
});
export type Profile = z.infer<typeof Profile>;

export const Targets = z.object({
  id: z.string(),
  /** Targets apply from this date onwards, so past scores keep the targets that applied then. */
  effectiveFrom: DateKey,
  kcal: z.number().min(800).max(6000),
  protein: z.number().min(20).max(400),
  carbs: z.number().min(0).max(1000),
  fat: z.number().min(0).max(300),
  fibreMin: z.number().min(0).max(100),
  fibreMax: z.number().min(0).max(120),
  waterMl: z.number().min(500).max(8000),
  sleepHours: z.number().min(4).max(12),
  weeklyGainMinG: z.number().min(0).max(2000),
  weeklyGainMaxG: z.number().min(0).max(2000),
  strengthDaysPerWeek: z.number().int().min(0).max(7),
});
export type Targets = z.infer<typeof Targets>;

export const Preferences = z.object({
  id: z.literal("prefs"),
  theme: z.enum(["system", "light", "dark"]),
  language: z.enum(["en", "ta"]),
  beginnerMode: z.boolean(),
  restSeconds: z.number().int().min(15).max(600),
  remindersEnabled: z.boolean(),
  backupReminderDays: z.number().int().min(0).max(90),
  lastBackupAt: z.string().nullable(),
  /** Require Face ID / Touch ID / fingerprint / device passcode to open the app */
  appLock: z.boolean().default(false),
  /** Optional Apple Health / Health Connect sync. Off until the user turns it on and grants permission. */
  healthSync: z.boolean().default(false),
});
export type Preferences = z.infer<typeof Preferences>;

/* ------------------------------------------------------------------ */
/* Foods & recipes                                                    */
/* ------------------------------------------------------------------ */
export const SourceType = z.enum(["reference", "label", "recipe-estimate", "user"]);
export const FoodState = z.enum(["raw", "cooked", "prepared", "ready"]);

export const Food = z.object({
  id: z.string(),
  name: z.string().min(1),
  nameTa: z.string().default(""),
  aliases: z.array(z.string()).default([]),
  kind: z.enum(["ingredient", "dish"]),
  state: FoodState,
  /** Nutrients per 100 g (or per 100 ml when baseUnit = ml). */
  per100: Nutrients,
  baseUnit: z.enum(["g", "ml"]),
  /** grams (or ml) for one of each unit. */
  unitGrams: z.object({
    cup: z.number().positive().optional(),
    piece: z.number().positive().optional(),
    tsp: z.number().positive().optional(),
    tbsp: z.number().positive().optional(),
    serving: z.number().positive().optional(),
    ml: z.number().positive().optional(),
  }),
  defaultUnit: Unit,
  defaultQty: z.number().positive(),
  /** cooked weight ÷ raw weight, for raw ingredients that are usually cooked. */
  cookedYield: z.number().positive().optional(),
  recipeId: z.string().optional(),
  groceryCategory: GroceryCategory.optional(),
  tags: z.array(z.string()).default([]),
  /** 1 = cheap, 2 = moderate, 3 = expensive */
  costLevel: z.number().int().min(1).max(3).default(1),
  containsEgg: z.boolean().default(false),
  source: z.string(),
  sourceType: SourceType,
  custom: z.boolean().default(false),
  notes: z.string().default(""),
  /* ---- Food preferences upgrade (all optional so older rows stay valid) ---- */
  /** food category id (see core/diet/categories); derived for older foods */
  category: z.string().optional(),
  subcategory: z.string().max(40).optional(),
  allergens: z.array(Allergen).optional(),
  /** per 100 g/ml; a missing key means "not known", never zero */
  micros: Micros.optional(),
  /** share of the bought weight you can eat (bones, shell, skin); undefined = all of it */
  edibleFraction: z.number().min(0.1).max(1).optional(),
  /** IFCT code or other reference id the nutrition came from */
  sourceCode: z.string().optional(),
  /** user photo for custom foods */
  imageUri: z.string().optional(),
});
export type Food = z.infer<typeof Food>;

export const RecipeIngredient = z.object({
  foodId: z.string(),
  qty: z.number().min(0),
  unit: Unit,
  /** If the ingredient is counted cooked but bought raw, the app uses the food's cookedYield. */
  note: z.string().optional(),
});
export type RecipeIngredient = z.infer<typeof RecipeIngredient>;

export const Recipe = z.object({
  id: z.string(),
  name: z.string().min(1),
  nameTa: z.string().default(""),
  ingredients: z.array(RecipeIngredient).min(1),
  /** Total cooked weight in grams. Null = sum of ingredient weights. */
  cookedYieldG: z.number().positive().nullable(),
  servings: z.number().positive(),
  servingLabel: z.string(),
  prepMinutes: z.number().min(0),
  cookMinutes: z.number().min(0),
  steps: z.array(z.string()),
  /** Shown in the recipe collection (weight gain recipes) vs base dish recipes. */
  inCollection: z.boolean(),
  /** The food entry generated from this recipe. */
  foodId: z.string().optional(),
  custom: z.boolean().default(false),
  tags: z.array(z.string()).default([]),
});
export type Recipe = z.infer<typeof Recipe>;

/* ------------------------------------------------------------------ */
/* Meal plan template & daily logs                                    */
/* ------------------------------------------------------------------ */
export const PlanItem = z.object({
  foodId: z.string(),
  qty: z.number().min(0),
  unit: Unit,
});
export type PlanItem = z.infer<typeof PlanItem>;

export const MEAL_SLOTS = ["morning", "breakfast", "midmorning", "lunch", "evening", "dinner", "bedtime", "extra"] as const;
export const MealSlot = z.enum(MEAL_SLOTS);
export type MealSlot = z.infer<typeof MealSlot>;

export const MealTemplate = z.object({
  id: z.string(), // e.g. "1-breakfast"
  weekday: z.number().int().min(0).max(6),
  slot: MealSlot,
  time: TimeHM,
  title: z.string(),
  items: z.array(PlanItem),
  order: z.number(),
});
export type MealTemplate = z.infer<typeof MealTemplate>;

export const ITEM_STATUSES = ["planned", "eaten", "partial", "skipped", "replaced"] as const;
export const MEAL_STATUSES = ["upcoming", "completed", "partial", "skipped", "replaced"] as const;
export type MealStatus = (typeof MEAL_STATUSES)[number];

/** A snapshot of one food on one day. Nutrients are copied so later DB edits never rewrite history. */
export const LogItem = z.object({
  id: z.string(),
  foodId: z.string(),
  name: z.string(),
  nameTa: z.string().default(""),
  unit: Unit,
  plannedQty: z.number().min(0),
  actualQty: z.number().min(0),
  gramsPerUnit: z.number().positive(),
  per100: Nutrients,
  status: z.enum(ITEM_STATUSES),
  replacedFrom: z.string().optional(),
  note: z.string().default(""),
});
export type LogItem = z.infer<typeof LogItem>;

export const MealLog = z.object({
  id: z.string(),
  date: DateKey,
  /** template id or "extra_<uuid>" – unique per day, prevents duplicate meals */
  key: z.string(),
  slot: MealSlot,
  time: TimeHM,
  title: z.string(),
  items: z.array(LogItem),
  status: z.enum(MEAL_STATUSES),
  notes: z.string().default(""),
  source: z.enum(["plan", "extra"]),
  updatedAt: z.number(),
});
export type MealLog = z.infer<typeof MealLog>;

export const Substitution = z.object({
  id: z.string(),
  date: DateKey,
  mealLogId: z.string(),
  fromFoodId: z.string(),
  toFoodId: z.string(),
  fromQty: z.number(),
  toQty: z.number(),
  unit: Unit,
  reason: z.string().default(""),
  createdAt: z.number(),
});
export type Substitution = z.infer<typeof Substitution>;

/* ------------------------------------------------------------------ */
/* Workouts                                                            */
/* ------------------------------------------------------------------ */
export const Exercise = z.object({
  id: z.string(),
  name: z.string(),
  nameTa: z.string().default(""),
  kind: z.enum(["strength", "warmup", "cooldown", "cardio", "mobility"]),
  measure: z.enum(["reps", "seconds", "minutes"]),
  perSide: z.boolean().default(false),
  muscles: z.array(z.string()),
  equipment: z.string(),
  steps: z.array(z.string()),
  cues: z.array(z.string()).default([]),
  alternatives: z.array(z.string()).default([]),
  /** Ordered list of harder variations used by the progression engine. */
  progressions: z.array(z.string()).default([]),
  usesDumbbells: z.boolean().default(false),
  custom: z.boolean().default(false),
});
export type Exercise = z.infer<typeof Exercise>;

export const PlannedExercise = z.object({
  exerciseId: z.string(),
  sets: z.number().int().min(1).max(10),
  beginnerSets: z.number().int().min(1).max(10),
  min: z.number().min(1),
  max: z.number().min(1),
  restSec: z.number().int().min(0).max(600),
});
export type PlannedExercise = z.infer<typeof PlannedExercise>;

export const WorkoutDayType = z.enum(["strength", "walk_mobility", "run", "active_recovery", "rest"]);
export type WorkoutDayType = z.infer<typeof WorkoutDayType>;

export const WorkoutPlanDay = z.object({
  weekday: z.number().int().min(0).max(6),
  type: WorkoutDayType,
  title: z.string(),
  warmup: z.array(PlannedExercise),
  main: z.array(PlannedExercise),
  cooldown: z.array(PlannedExercise),
});
export type WorkoutPlanDay = z.infer<typeof WorkoutPlanDay>;

export const SessionExercise = PlannedExercise.extend({
  name: z.string(),
  measure: z.enum(["reps", "seconds", "minutes"]),
  perSide: z.boolean(),
  block: z.enum(["warmup", "main", "cooldown"]),
  status: z.enum(["pending", "done", "skipped", "replaced"]),
  replacedFrom: z.string().optional(),
});
export type SessionExercise = z.infer<typeof SessionExercise>;

export const WorkoutSession = z.object({
  id: z.string(),
  date: DateKey,
  type: WorkoutDayType,
  title: z.string(),
  beginner: z.boolean(),
  status: z.enum(["in_progress", "completed", "abandoned"]),
  startedAt: z.number(),
  endedAt: z.number().nullable(),
  exercises: z.array(SessionExercise),
  /** For walk/mobility/recovery days */
  activityMinutes: z.number().min(0).default(0),
  notes: z.string().default(""),
});
export type WorkoutSession = z.infer<typeof WorkoutSession>;

export const SetLog = z.object({
  id: z.string(),
  sessionId: z.string(),
  date: DateKey,
  exerciseId: z.string(),
  setIndex: z.number().int().min(0),
  reps: z.number().min(0).nullable(),
  seconds: z.number().min(0).nullable(),
  weightKg: z.number().min(0),
  rir: z.number().int().min(0).max(10).nullable(),
  difficulty: z.number().int().min(1).max(10).nullable(),
  tempo: z.enum(["normal", "slow_eccentric", "paused"]).default("normal"),
  restTakenSec: z.number().min(0).nullable(),
  pain: z.number().int().min(0).max(10).default(0),
  painNote: z.string().default(""),
  createdAt: z.number(),
});
export type SetLog = z.infer<typeof SetLog>;

/* ------------------------------------------------------------------ */
/* Body                                                                */
/* ------------------------------------------------------------------ */
export const WeightRecord = z.object({
  id: z.string(),
  date: DateKey,
  time: TimeHM,
  kg: z.number().min(25).max(300),
  note: z.string().default(""),
});
export type WeightRecord = z.infer<typeof WeightRecord>;

export const MEASUREMENT_FIELDS = [
  ["chest", "Chest"],
  ["waist", "Waist"],
  ["shoulders", "Shoulders"],
  ["bicepsL", "Left biceps"],
  ["bicepsR", "Right biceps"],
  ["forearm", "Forearm"],
  ["thigh", "Thigh"],
  ["calf", "Calf"],
] as const;

const cm = z.number().min(5).max(250).nullable();
export const BodyMeasurement = z.object({
  id: z.string(),
  date: DateKey,
  chest: cm,
  waist: cm,
  shoulders: cm,
  bicepsL: cm,
  bicepsR: cm,
  forearm: cm,
  thigh: cm,
  calf: cm,
  appetite: z.number().int().min(1).max(5).nullable(),
  energy: z.number().int().min(1).max(5).nullable(),
  digestion: z.number().int().min(1).max(5).nullable(),
  sleepQuality: z.number().int().min(1).max(5).nullable(),
  symptoms: z.string().default(""),
  note: z.string().default(""),
});
export type BodyMeasurement = z.infer<typeof BodyMeasurement>;

export const ProgressPhoto = z.object({
  id: z.string(),
  date: DateKey,
  view: z.enum(["front", "side", "back"]),
  /** file:// URI inside the app's private documents directory (never uploaded) */
  uri: z.string(),
  weightKg: z.number().nullable().default(null),
  createdAt: z.number(),
});
export type ProgressPhoto = z.infer<typeof ProgressPhoto>;

export const WaterLog = z.object({
  id: z.string(),
  date: DateKey,
  time: TimeHM,
  ml: z.number().min(1).max(3000),
});
export type WaterLog = z.infer<typeof WaterLog>;

export const SleepLog = z.object({
  id: z.string(),
  /** the date you woke up */
  date: DateKey,
  bedtime: TimeHM,
  wake: TimeHM,
  minutes: z.number().min(0).max(1440),
  quality: z.number().int().min(1).max(5).nullable(),
  note: z.string().default(""),
});
export type SleepLog = z.infer<typeof SleepLog>;

/* ------------------------------------------------------------------ */
/* Grocery                                                             */
/* ------------------------------------------------------------------ */
export const InventoryItem = z.object({
  foodId: z.string(),
  qty: z.number().min(0), // g, ml or pieces (see unit)
  unit: z.enum(["g", "ml", "piece"]),
  updatedAt: z.number(),
});
export type InventoryItem = z.infer<typeof InventoryItem>;

export const PriceEntry = z.object({
  foodId: z.string(),
  /** INR per kg, per litre, or per piece */
  price: z.number().min(0),
  per: z.enum(["kg", "litre", "piece", "packet"]),
  /** for per = "packet": grams (or ml) in one packet; required so a price can be turned into cost per kg */
  packetSize: z.number().positive().optional(),
  estimated: z.boolean(),
  updatedAt: z.number(),
});
export type PriceEntry = z.infer<typeof PriceEntry>;

export const Purchase = z.object({
  id: z.string(),
  date: DateKey,
  foodId: z.string(),
  qty: z.number().min(0),
  unit: z.enum(["g", "ml", "piece"]),
  amount: z.number().min(0), // INR actually paid
  addToInventory: z.boolean().default(true),
});
export type Purchase = z.infer<typeof Purchase>;

export const GroceryCheck = z.object({
  id: z.string(), // `${period}:${startDate}:${foodId}`
  purchased: z.boolean(),
  actualPrice: z.number().min(0).nullable(),
});
export type GroceryCheck = z.infer<typeof GroceryCheck>;

/* ------------------------------------------------------------------ */
/* Reminders, reports, recommendations                                */
/* ------------------------------------------------------------------ */
export const Reminder = z.object({
  id: z.string(),
  label: z.string(),
  kind: z.enum(["meal", "water", "workout", "weight", "sleep", "grocery", "review", "custom", "wake"]),
  time: TimeHM,
  /** For interval reminders (water): repeat every N minutes between time and endTime */
  intervalMin: z.number().int().min(0).max(600).default(0),
  endTime: TimeHM.optional(),
  days: z.array(z.number().int().min(0).max(6)),
  enabled: z.boolean(),
  snoozedUntil: z.number().nullable(),
  lastFiredKey: z.string().nullable(),
});
export type Reminder = z.infer<typeof Reminder>;

export const Recommendation = z.object({
  id: z.string(),
  date: DateKey,
  ruleId: z.string(),
  title: z.string(),
  reason: z.string(),
  suggestion: z.string(),
  severity: z.enum(["info", "action", "health"]),
  status: z.enum(["new", "accepted", "dismissed"]),
  createdAt: z.number(),
});
export type Recommendation = z.infer<typeof Recommendation>;

export const WeeklyReportRecord = z.object({
  id: z.string(), // week start key
  weekStart: DateKey,
  generatedAt: z.number(),
  data: z.record(z.string(), z.unknown()),
});
export type WeeklyReportRecord = z.infer<typeof WeeklyReportRecord>;

/* ------------------------------------------------------------------ */
/* Notifications & achievements (v2)                                  */
/* ------------------------------------------------------------------ */
export const NOTIF_CATEGORIES = ["meal", "water", "workout", "rest_timer", "sleep", "weight", "grocery", "report", "milestone", "recommendation", "briefing", "summary", "checkin", "system", "meal_prep", "wake"] as const;
export type NotifCategory = (typeof NOTIF_CATEGORIES)[number];

/** One entry in the in-app notification centre (history is kept on the phone only). */
export const NotificationEntry = z.object({
  id: z.string(),
  createdAt: z.number(),
  category: z.enum(NOTIF_CATEGORIES),
  /** reminder = device notification; achievement; recommendation; info = in-app message */
  kind: z.enum(["reminder", "achievement", "recommendation", "info"]),
  title: z.string(),
  body: z.string().default(""),
  url: z.string().nullable().default(null),
  read: z.boolean().default(false),
});
export type NotificationEntry = z.infer<typeof NotificationEntry>;

export const AchievementRecord = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  unlockedAt: z.number(),
  /** shown in a pop-up already */
  seen: z.boolean().default(false),
});
export type AchievementRecord = z.infer<typeof AchievementRecord>;

/* ---------------- v3: presets, equipment, assistant ---------------- */

/** A saved meal you can log in one tap. Logging copies a snapshot, so editing a preset never changes history. */
export const MealPreset = z.object({
  id: z.string(),
  name: z.string().min(1).max(60),
  slot: MealSlot,
  items: z.array(PlanItem).min(1),
  /** Cooking needs, e.g. "soak chana overnight", "pressure cooker". */
  prepNotes: z.string().max(300).default(""),
  favourite: z.boolean().default(false),
  archived: z.boolean().default(false),
  useCount: z.number().int().min(0).default(0),
  lastUsedAt: z.number().nullable().default(null),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type MealPreset = z.infer<typeof MealPreset>;

export const EQUIPMENT_TYPES = ["bodyweight", "dumbbell", "kettlebell", "band", "barbell", "bench", "pullup_bar", "mat", "other"] as const;
export type EquipmentType = (typeof EQUIPMENT_TYPES)[number];

export const Equipment = z.object({
  id: z.string(),
  name: z.string().min(1).max(60),
  type: z.enum(EQUIPMENT_TYPES),
  /** per piece, kg */
  weightKg: z.number().min(0).max(200).nullable().default(null),
  quantity: z.number().int().min(1).max(50).default(1),
  /** e.g. "light", "medium", "heavy" for bands */
  resistance: z.string().max(30).default(""),
  purchaseDate: DateKey.nullable().default(null),
  costInr: z.number().min(0).nullable().default(null),
  active: z.boolean().default(true),
  createdAt: z.number(),
});
export type Equipment = z.infer<typeof Equipment>;

/** One change applied by Ask FitGain: the rows as they were before, so it can be undone exactly. */
export const ChangeSnapshot = z.object({
  table: z.string(),
  key: z.union([z.string(), z.number()]),
  before: z.unknown().nullable(),
  /** the row right after the change; undo is refused if the row has changed since */
  after: z.unknown().nullable().default(null),
});
export type ChangeSnapshot = z.infer<typeof ChangeSnapshot>;

export const AssistantEntry = z.object({
  id: z.string(),
  createdAt: z.number(),
  /** what the user typed or dictated */
  input: z.string(),
  intent: z.string(),
  answer: z.string(),
  reasoning: z.array(z.string()).default([]),
  /** a proposed change, shown for confirmation before anything is written */
  proposal: z.object({ summary: z.string(), action: z.string(), args: z.record(z.string(), z.unknown()) }).nullable().default(null),
  status: z.enum(["answered", "proposed", "applied", "declined", "undone", "failed"]),
  snapshots: z.array(ChangeSnapshot).default([]),
  appliedAt: z.number().nullable().default(null),
});
export type AssistantEntry = z.infer<typeof AssistantEntry>;

/* ---------------- v4: modes, plan versions ---------------- */

export const MODE_KINDS = ["travel", "busy", "recovery"] as const;
export type ModeKind = (typeof MODE_KINDS)[number];

/** Travel / Busy / Rest & recovery period. Applies only between its dates; the normal plan comes back by itself. */
export const LifeMode = z.object({
  id: z.string(),
  kind: z.enum(MODE_KINDS),
  start: DateKey,
  end: DateKey,
  note: z.string().max(200).default(""),
  createdAt: z.number(),
  /** set when ended early */
  endedAt: z.number().nullable().default(null),
});
export type LifeMode = z.infer<typeof LifeMode>;

/** A saved copy of the diet and/or workout plan. Versions are only ever added, never overwritten. */
export const PlanVersion = z.object({
  id: z.string(),
  createdAt: z.number(),
  name: z.string().max(80),
  reason: z.string().max(300).default(""),
  source: z.enum(["manual", "recommended", "weekly_planner", "before_change"]),
  mealTemplates: z.array(MealTemplate).nullable(),
  workoutPlan: z.array(WorkoutPlanDay).nullable(),
  /** human-readable list of what changed */
  changes: z.array(z.string()).default([]),
  archived: z.boolean().default(false),
});
export type PlanVersion = z.infer<typeof PlanVersion>;

/* ------------------------------------------------------------------ */
/* Phase 4: exercise library state (favourites, offline illustration downloads) */
/* ------------------------------------------------------------------ */
export const ExerciseAsset = z.object({
  /** library exercise id (see src/core/library/catalog.ts) */
  id: z.string(),
  favourite: z.boolean().default(false),
  downloaded: z.boolean().default(false),
  downloadedAt: z.number().nullable().default(null),
  sizeBytes: z.number().min(0).default(0),
  updatedAt: z.number(),
});
export type ExerciseAsset = z.infer<typeof ExerciseAsset>;
