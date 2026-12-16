import { describe, expect, it } from "vitest";
import { missingFor } from "@/core/equipment";
import { applyPreset, judge, loadDietContext, saveDietSettings } from "@/core/diet/engine";
import { computeNutrition, type GoalRef, type NutritionInput } from "@/core/personal/nutritionEngine";
import { generateWorkoutPlan, type WorkoutInput } from "@/core/personal/workoutEngine";
import { defaultPersonalization, type Personalization } from "@/core/personal/types";
import { EXERCISES } from "@/core/seed/workouts";
import { EXERCISE_META } from "@/core/seed/workoutTemplates";
import type { Equipment } from "@/core/types";
import { freshDB } from "./helpers";

/**
 * Synthetic test profiles A to G (spec section 24). They exist only in this
 * file. They are never seeded into a real profile database.
 */
const eq = (type: Equipment["type"], name: string, weightKg: number | null = null, quantity = 1): Equipment =>
  ({ id: `eq_${name}`, name, type, weightKg, quantity, resistance: "", purchaseDate: null, costInr: null, active: true, createdAt: 0 });
const BW = eq("bodyweight", "Bodyweight");
const H = defaultPersonalization().health;
const goals = (primary: GoalRef["kind"], ...secondary: GoalRef["kind"][]): GoalRef[] => [{ kind: primary, role: "primary" }, ...secondary.map((kind) => ({ kind, role: "secondary" as const }))];

interface Synthetic {
  key: string;
  sex: "male" | "female" | "other";
  age: number; heightCm: number; weightKg: number;
  activity: NutritionInput["activityLevel"];
  experience: WorkoutInput["experience"];
  goals: GoalRef[];
  diet: NutritionInput["dietPreset"];
  location: WorkoutInput["location"];
  days: number[];
  maxMinutes: number | null;
  equipment: Equipment[];
  styles?: WorkoutInput["styles"];
  limitations?: string[];
  health?: Personalization["health"];
}

const PROFILES: Record<string, Synthetic> = {
  A: { key: "A", sex: "male", age: 24, heightCm: 185, weightKg: 59.5, activity: "light", experience: "beginner", goals: goals("healthy_weight_gain", "muscle"), diet: "eggetarian", location: "home", days: [1, 3, 5], maxMinutes: 60, equipment: [BW, eq("dumbbell", "5 kg dumbbells", 5, 2)], styles: ["dumbbell"] },
  B: { key: "B", sex: "male", age: 28, heightCm: 178, weightKg: 75, activity: "moderate", experience: "intermediate", goals: goals("muscle", "strength"), diet: "mixed", location: "gym", days: [1, 2, 4, 5], maxMinutes: 75, equipment: [BW, eq("dumbbell", "Dumbbells", 20, 2), eq("barbell", "Barbell"), eq("bench", "Bench"), eq("pullup_bar", "Pull-up bar"), eq("other", "Gym machines")], styles: ["gym"] },
  C: { key: "C", sex: "female", age: 32, heightCm: 165, weightKg: 58, activity: "light", experience: "beginner", goals: goals("maintenance"), diet: "vegan", location: "home", days: [2, 4, 6], maxMinutes: 45, equipment: [BW, eq("mat", "Mat")], styles: ["bodyweight"] },
  D: { key: "D", sex: "male", age: 35, heightCm: 172, weightKg: 68, activity: "active", experience: "intermediate", goals: goals("endurance", "cardio"), diet: "mixed", location: "outdoors", days: [1, 2, 4, 6, 0], maxMinutes: 60, equipment: [BW], styles: ["running"] },
  E: { key: "E", sex: "female", age: 40, heightCm: 160, weightKg: 62, activity: "sedentary", experience: "none", goals: goals("wellness", "activity"), diet: "vegetarian", location: "home", days: [2, 4], maxMinutes: 20, equipment: [BW] },
  F: { key: "F", sex: "female", age: 30, heightCm: 168, weightKg: 65, activity: "moderate", experience: "beginner", goals: goals("muscle"), diet: "vegan", location: "home", days: [1, 3, 5], maxMinutes: 40, equipment: [BW, eq("band", "Resistance band")], styles: ["bands"], limitations: ["knee pain"] },
  G: { key: "G", sex: "female", age: 29, heightCm: 163, weightKg: 70, activity: "light", experience: "beginner", goals: goals("weight_management"), diet: "vegetarian", location: "home", days: [1, 3, 5], maxMinutes: 30, equipment: [BW], health: { ...H, consentAt: 1, pregnancy: "pregnant", underProfessionalCare: true, exerciseRestrictions: "Doctor advice only" } },
};

const nutrition = (s: Synthetic) => computeNutrition({
  sex: s.sex, age: s.age, heightCm: s.heightCm, weightKg: s.weightKg, activityLevel: s.activity, experience: s.experience, goals: s.goals,
  dietPreset: s.diet, health: s.health, limitations: s.limitations, availableDays: s.days.length, asOf: "2026-12-16",
});
const workout = (s: Synthetic) => generateWorkoutPlan({
  asOf: "2026-12-16", age: s.age, heightCm: s.heightCm, weightKg: s.weightKg, experience: s.experience, goals: s.goals, location: s.location, days: s.days,
  maxMinutes: s.maxMinutes, styles: s.styles, limitations: s.limitations, health: s.health, equipment: s.equipment, exercises: EXERCISES,
});
const used = (s: Synthetic) => workout(s).plan!.days.flatMap((d) => [...d.warmup, ...d.main, ...d.cooldown].map((x) => x.exerciseId));

describe("synthetic profiles A to G", () => {
  it("every profile gets personal, different nutrition", () => {
    const kcal = Object.fromEntries(["A", "B", "C", "D", "E", "F"].map((k) => [k, nutrition(PROFILES[k]).targets!.kcal]));
    expect(new Set(Object.values(kcal)).size).toBe(6);
    // A: gradual gain, matches the original owner's ballpark
    const a = nutrition(PROFILES.A);
    expect(a.energy!.adjustment).toBeGreaterThanOrEqual(250);
    expect(a.targets!.kcal).toBe(2600);
    // B: muscle, more protein per kg than wellness profile E
    expect(nutrition(PROFILES.B).macros!.proteinPerKg).toBe(1.6);
    expect(nutrition(PROFILES.E).macros!.proteinPerKg).toBe(1);
    // C: maintenance, no surplus, vegan protein uplift is only for goals that raise it (1.0 x 1.1)
    const c = nutrition(PROFILES.C);
    expect(Math.abs(c.energy!.adjustment)).toBeLessThan(30);
    expect(c.macros!.proteinPerKg).toBe(1.1);
    expect(c.micronutrients.find((m) => m.nutrient === "Vitamin B12")!.note).toMatch(/supplement/);
    // D: endurance, most water
    expect(nutrition(PROFILES.D).hydrationMl!).toBeGreaterThan(nutrition(PROFILES.E).hydrationMl!);
    // E: sedentary, wellness
    expect(Math.abs(nutrition(PROFILES.E).energy!.adjustment)).toBeLessThan(30);
    expect(nutrition(PROFILES.E).targets!.weeklyGainMaxG).toBe(0);
  });

  it("every profile gets a different, equipment-appropriate workout", () => {
    const A = workout(PROFILES.A), B = workout(PROFILES.B), C = workout(PROFILES.C), D = workout(PROFILES.D), E = workout(PROFILES.E), F = workout(PROFILES.F);
    expect(A.summary).toMatchObject({ strengthDays: 3, split: "full_body" });
    expect(B.summary).toMatchObject({ strengthDays: 4, split: "upper_lower" });
    expect(D.plan!.days.some((d) => d.type === "run")).toBe(true);
    expect(D.summary.strengthDays).toBe(2);
    expect(E.summary.strengthDays).toBe(2);
    expect(E.summary.weeklyMinutes).toBeLessThanOrEqual(2 * 20 + 20 * 2 + 20);
    for (const r of [A, B, C, D, E, F]) expect(r.status).toBe("generated");
    const titles = new Set([A, B, C, D, E, F].map((r) => JSON.stringify(r.plan!.days.map((d) => d.type + d.title))));
    expect(titles.size).toBe(6);

    for (const k of ["A", "B", "C", "D", "E", "F"]) {
      for (const id of used(PROFILES[k])) {
        const ex = EXERCISES.find((e) => e.id === id)!;
        expect(missingFor(ex, PROFILES[k].equipment), `${k}:${id}`).toEqual([]);
      }
    }
    // A uses its 5 kg dumbbells; B uses gym kit; C and E use none
    expect(used(PROFILES.A).some((id) => EXERCISE_META[id]?.gear === "db")).toBe(true);
    expect(used(PROFILES.B).some((id) => ["bar", "machine", "pullup"].includes(EXERCISE_META[id]?.gear))).toBe(true);
    expect(used(PROFILES.C).every((id) => !EXERCISE_META[id] || EXERCISE_META[id].gear === "bw")).toBe(true);
    expect(used(PROFILES.E).every((id) => !EXERCISE_META[id] || EXERCISE_META[id].gear === "bw")).toBe(true);
    // beginners never see advanced-level exercises, even B-style goals
    for (const k of ["A", "C", "E", "F"]) expect(used(PROFILES[k]).some((id) => (EXERCISE_META[id]?.level ?? 1) > 1), k).toBe(false);
  });

  it("E's limited experience and short time give short, simple sessions", () => {
    const E = workout(PROFILES.E);
    for (const d of E.days) expect(d.estimatedMinutes).toBeLessThanOrEqual(20);
    expect(E.plan!.days.filter((d) => d.type !== "rest").length).toBeLessThanOrEqual(2);
  });

  it("F: knee limitation and band-only equipment are both respected", () => {
    const ids = used(PROFILES.F);
    expect(ids.some((id) => EXERCISE_META[id]?.stress.includes("knee"))).toBe(false);
    expect(ids.some((id) => EXERCISE_META[id]?.gear === "band")).toBe(true);
    expect(workout(PROFILES.F).safety.workout).toBe("limited");
    expect(nutrition(PROFILES.F).status).toBe("calculated");
  });

  it("F: allergies and restricted categories stay excluded for suggestions", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegan");
    await saveDietSettings(db, { allergies: ["peanut", "tree_nut", "soy"], restrictions: ["no_onion_garlic"] });
    const ctx = await loadDietContext(db);
    for (const id of ["peanuts", "almonds", "egg", "paneer", "chicken_breast"]) expect(judge((await db.foods.get(id))!, ctx).state, id).toBe("excluded");
    expect(judge((await db.foods.get("idli"))!, ctx).state).toBe("allowed");
  });

  it("G: automatic nutrition and workout are both manual only, with professional guidance", () => {
    const n = nutrition(PROFILES.G), w = workout(PROFILES.G);
    expect(n.status).toBe("professional");
    expect(n.targets).toBeNull();
    expect(n.goalIssues.some((i) => i.code === "LOSS_NEEDS_PROFESSIONAL")).toBe(true);
    expect(w.status).toBe("manual_only");
    expect(w.plan).toBeNull();
    expect(n.explanations.join(" ")).toMatch(/doctor|dietitian/i);
    expect(w.safety.suggestProfessional).toBe(true);
  });

  it("changing one profile's inputs never changes another's output", () => {
    const before = JSON.stringify([nutrition(PROFILES.B), workout(PROFILES.B)]);
    const changed = { ...PROFILES.A, weightKg: 80, goals: goals("endurance"), equipment: [BW] };
    expect(JSON.stringify([nutrition(changed), workout(changed)])).not.toBe(JSON.stringify([nutrition(PROFILES.A), workout(PROFILES.A)]));
    expect(JSON.stringify([nutrition(PROFILES.B), workout(PROFILES.B)])).toBe(before);
  });

  it("the engines are deterministic", () => {
    for (const k of Object.keys(PROFILES)) expect(JSON.stringify(workout(PROFILES[k]))).toBe(JSON.stringify(workout(PROFILES[k])));
  });
});
