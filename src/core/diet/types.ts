import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Micronutrients. A key that is absent means "not known", never zero. */
/* ------------------------------------------------------------------ */
export const MICRO_KEYS = ["sugar", "satFat", "calcium", "iron", "zinc", "magnesium", "potassium", "sodium", "vitA", "vitB12", "vitC", "vitD", "omega3"] as const;
export type MicroKey = (typeof MICRO_KEYS)[number];
export const MICRO_INFO: Record<MicroKey, { label: string; labelTa: string; unit: "g" | "mg" | "µg" }> = {
  sugar: { label: "Sugar", labelTa: "சர்க்கரை", unit: "g" },
  satFat: { label: "Saturated fat", labelTa: "நிறைவுற்ற கொழுப்பு", unit: "g" },
  calcium: { label: "Calcium", labelTa: "கால்சியம்", unit: "mg" },
  iron: { label: "Iron", labelTa: "இரும்பு", unit: "mg" },
  zinc: { label: "Zinc", labelTa: "துத்தநாகம்", unit: "mg" },
  magnesium: { label: "Magnesium", labelTa: "மெக்னீசியம்", unit: "mg" },
  potassium: { label: "Potassium", labelTa: "பொட்டாசியம்", unit: "mg" },
  sodium: { label: "Sodium", labelTa: "சோடியம்", unit: "mg" },
  vitA: { label: "Vitamin A", labelTa: "வைட்டமின் A", unit: "µg" },
  vitB12: { label: "Vitamin B12", labelTa: "வைட்டமின் B12", unit: "µg" },
  vitC: { label: "Vitamin C", labelTa: "வைட்டமின் C", unit: "mg" },
  vitD: { label: "Vitamin D", labelTa: "வைட்டமின் D", unit: "µg" },
  omega3: { label: "Omega-3 fats", labelTa: "ஒமேகா-3", unit: "g" },
};
export const Micros = z.object(Object.fromEntries(MICRO_KEYS.map((k) => [k, z.number().min(0).optional()])) as Record<MicroKey, z.ZodOptional<z.ZodNumber>>);
export type Micros = Partial<Record<MicroKey, number>>;

/* ------------------------------------------------------------------ */
/* Allergens and restrictions                                          */
/* ------------------------------------------------------------------ */
export const ALLERGENS = ["milk", "egg", "peanut", "tree_nut", "sesame", "fish", "crustacean", "mollusc", "soy", "wheat", "mustard"] as const;
export type Allergen = (typeof ALLERGENS)[number];
export const ALLERGEN_INFO: Record<Allergen, { label: string; labelTa: string }> = {
  milk: { label: "Milk / dairy", labelTa: "பால் பொருட்கள்" },
  egg: { label: "Egg", labelTa: "முட்டை" },
  peanut: { label: "Peanut", labelTa: "வேர்க்கடலை" },
  tree_nut: { label: "Tree nuts", labelTa: "பருப்பு வகைகள் (நட்ஸ்)" },
  sesame: { label: "Sesame", labelTa: "எள்" },
  fish: { label: "Fish", labelTa: "மீன்" },
  crustacean: { label: "Prawns, shrimp, crab", labelTa: "இறால், நண்டு" },
  mollusc: { label: "Squid, mussels, clams, oysters", labelTa: "கணவாய், சிப்பி" },
  soy: { label: "Soy", labelTa: "சோயா" },
  wheat: { label: "Wheat / gluten", labelTa: "கோதுமை / குளூட்டன்" },
  mustard: { label: "Mustard", labelTa: "கடுகு" },
};
export const Allergen = z.enum(ALLERGENS);

export const RESTRICTIONS = ["no_beef", "no_buffalo", "no_pork", "no_red_meat", "no_seafood", "no_egg", "no_onion_garlic", "jain"] as const;
export type Restriction = (typeof RESTRICTIONS)[number];
export const RESTRICTION_INFO: Record<Restriction, { label: string; labelTa: string; detail: string }> = {
  no_beef: { label: "No beef", labelTa: "மாட்டிறைச்சி இல்லை", detail: "Removes beef." },
  no_buffalo: { label: "No buffalo meat", labelTa: "எருமை இறைச்சி இல்லை", detail: "Removes buffalo meat." },
  no_pork: { label: "No pork", labelTa: "பன்றி இறைச்சி இல்லை", detail: "Removes pork." },
  no_red_meat: { label: "No red meat", labelTa: "சிவப்பு இறைச்சி இல்லை", detail: "Removes goat, lamb, beef, buffalo and pork." },
  no_seafood: { label: "No seafood", labelTa: "கடல் உணவு இல்லை", detail: "Removes prawns, crab, squid and shellfish." },
  no_egg: { label: "No egg", labelTa: "முட்டை இல்லை", detail: "Removes eggs and dishes made with egg." },
  no_onion_garlic: { label: "No onion or garlic", labelTa: "வெங்காயம், பூண்டு இல்லை", detail: "Removes onion and dishes that use it." },
  jain: { label: "Jain", labelTa: "ஜைன", detail: "No meat, fish, egg, onion, garlic or root vegetables." },
};
export const Restriction = z.enum(RESTRICTIONS);

/* ------------------------------------------------------------------ */
/* Presets, rules and settings                                         */
/* ------------------------------------------------------------------ */
export const DIET_PRESETS = ["vegetarian", "vegan", "eggetarian", "non_vegetarian", "pescatarian", "mixed", "custom"] as const;
export type DietPreset = (typeof DIET_PRESETS)[number];
export const DietPreset = z.enum(DIET_PRESETS);

/** What a food is, for diet rules. */
export const DIET_CLASSES = ["plant", "dairy", "egg", "poultry", "red_meat", "fish", "seafood"] as const;
export type DietClass = (typeof DIET_CLASSES)[number];

export const PREF_STATES = ["preferred", "allowed", "excluded"] as const;
export type PrefState = (typeof PREF_STATES)[number];
export const PrefState = z.enum(PREF_STATES);

export const EXCLUDE_REASONS = ["dislike", "not_enabled", "budget", "intolerance", "allergy", "religious", "other"] as const;
export const ExcludeReason = z.enum(EXCLUDE_REASONS);
export type ExcludeReason = z.infer<typeof ExcludeReason>;

export const FREQ_MODES = ["any", "daily", "days", "times", "occasionally", "never"] as const;
export const FreqMode = z.enum(FREQ_MODES);
export type FreqMode = z.infer<typeof FreqMode>;
export const MEAL_KINDS = ["breakfast", "lunch", "dinner", "snack"] as const;
export const MealKind = z.enum(MEAL_KINDS);
export type MealKind = z.infer<typeof MealKind>;

export const FoodRule = z.object({
  /** "cat:<categoryId>" or "food:<foodId>" */
  key: z.string().regex(/^(cat|food):[\w-]+$/),
  state: PrefState,
  reason: ExcludeReason.optional(),
  favourite: z.boolean().default(false),
  freq: FreqMode.default("any"),
  /** weekdays 0 = Sunday … 6 = Saturday, for freq = "days" */
  days: z.array(z.number().int().min(0).max(6)).default([]),
  /** for freq = "times" */
  timesPerWeek: z.number().int().min(1).max(21).optional(),
  /** empty = any meal */
  meals: z.array(MealKind).default([]),
  note: z.string().max(200).default(""),
  updatedAt: z.number(),
});
export type FoodRule = z.infer<typeof FoodRule>;

export const DietSettings = z.object({
  id: z.literal("diet"),
  preset: DietPreset,
  allergies: z.array(Allergen).default([]),
  intolerances: z.array(Allergen).default([]),
  restrictions: z.array(Restriction).default([]),
  /** weekly food budget in ₹, 0 = no limit */
  weeklyBudget: z.number().min(0).default(0),
  /** prefer cheaper protein when on */
  budgetMode: z.boolean().default(false),
  maxCookMinutes: z.number().int().min(0).max(240).default(0),
  cuisine: z.enum(["south_indian", "north_indian", "any_indian"]).default("south_indian"),
  /** true once the person has seen and accepted the cross-contamination warning */
  allergyWarningSeen: z.boolean().default(false),
  /** true for installs that existed before the food preferences upgrade */
  legacyDefaults: z.boolean().default(false),
  updatedAt: z.number(),
});
export type DietSettings = z.infer<typeof DietSettings>;

/** A category the person added themselves (built-in categories live in code). */
export const CustomCategory = z.object({
  id: z.string().regex(/^u_[\w-]+$/),
  name: z.string().min(1).max(40),
  nameTa: z.string().max(40).default(""),
  dietClass: z.enum(DIET_CLASSES),
  group: z.string(),
  createdAt: z.number(),
});
export type CustomCategory = z.infer<typeof CustomCategory>;
