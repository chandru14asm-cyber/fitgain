import { ensureFoodCatalog } from "./catalogV7";
import { ensureEquipment } from "../equipment";
import type { FitGainDB } from "../db";
import type { Food, Preferences, PriceEntry, Profile, Reminder, Targets } from "../types";
import { BASE_FOODS } from "./foods";
import { buildRecipesAndDishes } from "./recipes";
import { buildMealTemplates, SLOT_INFO } from "./mealPlan";
import { EXERCISES, buildWorkoutPlan } from "./workouts";
import { todayKey } from "../time";

export const SEED_VERSION = 1;

export function defaultProfile(start = todayKey()): Profile {
  return {
    id: "me",
    name: "",
    gender: "male",
    age: null, // asked during onboarding
    activityLevel: null, // asked during onboarding
    heightCm: 185,
    startWeightKg: 59.5,
    startDate: start,
    bodyType: "Lean",
    primaryGoal: "Healthy weight gain",
    secondaryGoal: "Muscle development and healthy body fat gain",
    targetWeights: { initial: 65, intermediate: 70, longTerm: 75 },
    workoutLocation: "Home",
    equipment: "Two 5 kg dumbbells",
    dumbbellKg: 5,
    dietPreference: "Indian, mainly South Indian vegetarian with eggs and dairy",
    dietRules: ["No meat or fish", "No whey protein or commercial mass gainers", "Avoid expensive nuts"],
    currency: "INR",
    timezone: "Asia/Kolkata",
    onboarded: false,
  };
}

/**
 * Profile for a brand-new user. The numbers are only there to satisfy the
 * record's format: they are never shown, because onboarding asks for every one
 * of them before the app opens (onboarded = false).
 */
export function neutralProfile(start = todayKey(), timezone = "Asia/Kolkata"): Profile {
  return {
    id: "me", name: "", gender: "other", age: null, activityLevel: null,
    heightCm: 170, startWeightKg: 70, startDate: start, bodyType: "",
    primaryGoal: "", secondaryGoal: "", targetWeights: { initial: 70, intermediate: 70, longTerm: 70 },
    workoutLocation: "", equipment: "", dumbbellKg: 0, dietPreference: "", dietRules: [],
    currency: "INR", timezone, onboarded: false,
  };
}

/** Starter for the original user only (the person FitGain was first built for). */
export function defaultTargets(from = "2000-01-01"): Targets {
  return {
    id: `t_${from}`,
    effectiveFrom: from,
    kcal: 2600,
    protein: 105,
    carbs: 365,
    fat: 80,
    fibreMin: 25,
    fibreMax: 35,
    waterMl: 2500,
    sleepHours: 8,
    weeklyGainMinG: 250,
    weeklyGainMaxG: 500,
    strengthDaysPerWeek: 3,
  };
}

export function defaultPreferences(): Preferences {
  return {
    id: "prefs",
    theme: "system",
    language: "en",
    beginnerMode: false,
    restSeconds: 90,
    remindersEnabled: false,
    backupReminderDays: 7,
    lastBackupAt: null,
    appLock: false,
    healthSync: false,
  };
}

/**
 * Starting price ESTIMATES in INR (Tamil Nadu retail, late 2026). They are
 * marked `estimated: true` and shown as such until you enter your own.
 */
const PRICE_SEED: [string, number, PriceEntry["per"]][] = [
  ["rice_raw", 60, "kg"], ["rice_parboiled", 50, "kg"], ["atta", 50, "kg"], ["rava", 55, "kg"], ["ragi", 70, "kg"], ["oats", 200, "kg"],
  ["toor_dal", 160, "kg"], ["urad_dal", 140, "kg"], ["moong_dal", 130, "kg"], ["green_gram", 120, "kg"], ["chana_dal", 100, "kg"],
  ["chickpea", 110, "kg"], ["black_chana", 95, "kg"], ["rajma", 150, "kg"], ["soya_chunks", 180, "kg"], ["peanuts", 140, "kg"],
  ["milk_toned", 56, "litre"], ["milk_cow", 60, "litre"], ["milk_buffalo", 70, "litre"], ["curd", 80, "kg"], ["paneer", 420, "kg"],
  ["egg", 7, "piece"], ["egg_raw", 7, "piece"], ["ghee", 650, "kg"], ["oil", 170, "litre"], ["coconut_oil", 300, "litre"],
  ["coconut", 40, "piece"], ["jaggery", 80, "kg"], ["sugar", 45, "kg"], ["tamarind", 180, "kg"],
  ["potato", 35, "kg"], ["sweet_potato", 50, "kg"], ["carrot", 60, "kg"], ["beetroot", 45, "kg"], ["beans", 70, "kg"],
  ["cabbage", 30, "kg"], ["drumstick_leaves", 80, "kg"], ["spinach", 60, "kg"], ["amaranth", 60, "kg"], ["green_peas", 100, "kg"],
  ["onion", 40, "kg"], ["tomato", 35, "kg"], ["drumstick", 80, "kg"], ["brinjal", 50, "kg"], ["ash_gourd", 30, "kg"], ["curry_leaves", 100, "kg"],
  ["banana", 7, "piece"], ["guava", 80, "kg"], ["papaya", 40, "kg"], ["orange", 90, "kg"],
];

/**
 * Starting reminders. The first user's keep their original names; a new
 * profile gets plain meal-time names and no weigh-in reminder (weighing is
 * optional and is switched on only if they choose to track weight).
 */
export function defaultReminders(starter: Starter = "original"): Reminder[] {
  const daily = [0, 1, 2, 3, 4, 5, 6];
  if (starter === "neutral") {
    const names: Record<string, string> = { morning: "Early morning", breakfast: "Breakfast", midmorning: "Mid-morning snack", lunch: "Lunch", evening: "Evening snack", dinner: "Dinner", bedtime: "Bedtime" };
    return defaultReminders("original").map((r) =>
      r.kind === "meal" ? { ...r, label: names[r.id.replace("rem_", "")] ?? r.label }
        : r.kind === "weight" ? { ...r, label: "Weigh-in", enabled: false }
          : r);
  }
  const meal = (slot: keyof typeof SLOT_INFO, label: string): Reminder => ({
    id: `rem_${slot}`, label, kind: "meal", time: SLOT_INFO[slot].time, intervalMin: 0, days: daily,
    enabled: true, snoozedUntil: null, lastFiredKey: null,
  });
  return [
    meal("morning", "Morning banana & milk"),
    meal("breakfast", "Breakfast"),
    meal("midmorning", "Mid-morning fruit"),
    meal("lunch", "Lunch"),
    meal("evening", "Evening snack"),
    meal("dinner", "Dinner"),
    meal("bedtime", "Bedtime milk"),
    { id: "rem_water", label: "Drink water", kind: "water", time: "08:00", endTime: "21:00", intervalMin: 90, days: daily, enabled: true, snoozedUntil: null, lastFiredKey: null },
    { id: "rem_workout", label: "Workout time", kind: "workout", time: "18:00", intervalMin: 0, days: [1, 3, 5], enabled: true, snoozedUntil: null, lastFiredKey: null },
    { id: "rem_weight", label: "Weigh yourself (after toilet, before food)", kind: "weight", time: "06:45", intervalMin: 0, days: daily, enabled: true, snoozedUntil: null, lastFiredKey: null },
    { id: "rem_sleep", label: "Wind down for sleep", kind: "sleep", time: "22:30", intervalMin: 0, days: daily, enabled: true, snoozedUntil: null, lastFiredKey: null },
    { id: "rem_grocery", label: "Check grocery list", kind: "grocery", time: "10:00", intervalMin: 0, days: [0], enabled: true, snoozedUntil: null, lastFiredKey: null },
    { id: "rem_wake", label: "Good morning, time to wake up", kind: "wake", time: "06:30", intervalMin: 0, days: daily, enabled: false, snoozedUntil: null, lastFiredKey: null },
    { id: "rem_review", label: "Weekly progress review", kind: "review", time: "19:00", intervalMin: 0, days: [0], enabled: true, snoozedUntil: null, lastFiredKey: null },
  ];
}

export function buildFoodDatabase(): { foods: Food[]; recipes: ReturnType<typeof buildRecipesAndDishes>["recipes"] } {
  const { recipes, dishes } = buildRecipesAndDishes(BASE_FOODS);
  return { foods: [...BASE_FOODS, ...dishes], recipes };
}

export type Starter = "original" | "neutral";

/**
 * Seeds an empty database. Safe to call on every start; does nothing once seeded.
 * - "original": the first user's own starting values (existing installs, tests).
 * - "neutral": a new user. Shared reference data (foods, recipes, exercises) is
 *   added, but no personal values: the profile waits for onboarding, and
 *   equipment starts as bodyweight only.
 */
export async function ensureSeeded(db: FitGainDB, starter: Starter = "original"): Promise<boolean> {
  const seeded = await db.meta.get("seedVersion");
  if (seeded) {
    // Upgrades for existing installs: add built-in exercises that were added in later versions.
    const have = new Set((await db.exercises.toArray()).map((e) => e.id));
    const missing = EXERCISES.filter((e) => !have.has(e.id));
    if (missing.length) await db.exercises.bulkPut(missing);
    await ensureEquipment(db);
    // reminders added in later versions (switched off until you turn them on)
    const wake = defaultReminders().find((r) => r.id === "rem_wake")!;
    if (!(await db.reminders.get(wake.id))) await db.reminders.put(wake);
    await ensureFoodCatalog(db, { legacyInstall: true });
    return false;
  }
  const { foods, recipes } = buildFoodDatabase();
  const now = Date.now();
  await db.transaction("rw", [db.profile, db.targets, db.preferences, db.foods, db.recipes, db.mealTemplates, db.exercises, db.workoutPlan, db.prices, db.reminders, db.meta], async () => {
    if (!(await db.profile.get("me"))) await db.profile.put(starter === "original" ? defaultProfile() : neutralProfile());
    if ((await db.targets.count()) === 0) await db.targets.put(defaultTargets());
    if (!(await db.preferences.get("prefs"))) await db.preferences.put(defaultPreferences());
    await db.foods.bulkPut(foods);
    await db.recipes.bulkPut(recipes);
    await db.mealTemplates.bulkPut(buildMealTemplates());
    await db.exercises.bulkPut(EXERCISES);
    await db.workoutPlan.bulkPut(buildWorkoutPlan());
    await db.prices.bulkPut(PRICE_SEED.map(([foodId, price, per]) => ({ foodId, price, per, estimated: true, updatedAt: now })));
    await db.reminders.bulkPut(defaultReminders(starter));
    await db.meta.put({ key: "seedVersion", value: SEED_VERSION });
    await db.meta.put({ key: "starter", value: starter });
  });
  await ensureEquipment(db, starter);
  await ensureFoodCatalog(db, { legacyInstall: false });
  return true;
}
