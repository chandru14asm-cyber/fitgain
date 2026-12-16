import { describe, expect, it } from "vitest";
import { Targets } from "@/core/types";
import { computeNutrition, deriveActivity, microReferenceValues, restingEnergy, type NutritionInput } from "@/core/personal/nutritionEngine";
import { defaultPersonalization } from "@/core/personal/types";

const base: NutritionInput = {
  sex: "male", age: 24, heightCm: 185, weightKg: 59.5, activityLevel: "light", workoutsPerWeek: 3, experience: "beginner",
  goals: [{ kind: "healthy_weight_gain", role: "primary" }, { kind: "muscle", role: "secondary" }], asOf: "2026-12-16",
};
const calc = (p: Partial<NutritionInput>) => computeNutrition({ ...base, ...p });

describe("nutrition engine", () => {
  it("Mifflin-St Jeor matches the published equation", () => {
    expect(restingEnergy("male", 24, 185, 59.5)).toBeCloseTo(1636.25, 2);
    expect(restingEnergy("female", 30, 165, 60)).toBeCloseTo(600 + 1031.25 - 150 - 161, 2);
    expect(restingEnergy("other", 30, 170, 70)).toBeCloseTo(700 + 1062.5 - 150 - 78, 2);
  });

  it("weight gain: gentle surplus, valid targets, explained", () => {
    const n = calc({});
    expect(n.status).toBe("calculated");
    expect(n.energy!.bmr).toBe(1636);
    expect(n.energy!.tdee).toBe(2250);
    expect(n.energy!.adjustment).toBeGreaterThanOrEqual(250);
    expect(n.energy!.adjustment).toBeLessThanOrEqual(500);
    expect(n.energy!.expectedWeeklyChangeKg).toBeGreaterThan(0.2);
    expect(n.energy!.expectedWeeklyChangeKg).toBeLessThanOrEqual(0.5);
    expect(Targets.safeParse(n.targets).success).toBe(true);
    expect(n.targets!.kcal).toBeGreaterThan(2250);
    expect(n.targets!.protein).toBe(95); // 1.6 g/kg x 59.5
    expect(n.explanations.join(" ")).toMatch(/estimate|Real needs can differ/);
    expect(n.sources.map((s) => s.id)).toEqual(expect.arrayContaining(["mifflin", "icmr", "morton"]));
    // the macros add back up to the energy target within rounding
    const t = n.targets!;
    expect(Math.abs(t.protein * 4 + t.carbs * 4 + t.fat * 9 - t.kcal)).toBeLessThan(60);
  });

  it("maintenance and wellness have no surplus or deficit", () => {
    for (const k of ["maintenance", "wellness", "flexibility"] as const) {
      const n = calc({ goals: [{ kind: k, role: "primary" }] });
      expect(n.energy!.adjustment, k).toBeGreaterThan(-30);
      expect(n.energy!.adjustment, k).toBeLessThan(30);
      expect(n.targets!.weeklyGainMaxG).toBe(0);
    }
  });

  it("weight management: small deficit only when eligible", () => {
    const eligible = calc({ weightKg: 85, heightCm: 175, goals: [{ kind: "weight_management", role: "primary" }] });
    expect(eligible.energy!.adjustment).toBeLessThan(0);
    expect(eligible.energy!.adjustment).toBeGreaterThanOrEqual(-500);
    expect(eligible.targets!.kcal).toBeGreaterThanOrEqual(1500);
    expect(eligible.energy!.expectedWeeklyChangeKg).toBeGreaterThanOrEqual(-0.5);
    const normalBmi = calc({ weightKg: 65, heightCm: 175, goals: [{ kind: "weight_management", role: "primary" }] });
    expect(Math.abs(normalBmi.energy!.adjustment)).toBeLessThan(30);
    const underweight = calc({ weightKg: 52, heightCm: 175, goals: [{ kind: "weight_management", role: "primary" }] });
    expect(underweight.energy!.adjustment).toBeGreaterThanOrEqual(-30);
    expect(underweight.goalIssues.some((i) => i.kind === "blocked")).toBe(true);
    // a deficit is never taken from a secondary goal
    const secondary = calc({ weightKg: 85, heightCm: 175, goals: [{ kind: "muscle", role: "primary" }, { kind: "weight_management", role: "secondary" }] });
    expect(secondary.energy!.adjustment).toBeGreaterThanOrEqual(0);
  });

  it("deficit never goes below a safe minimum", () => {
    const small = calc({ sex: "female", age: 50, heightCm: 150, weightKg: 62, activityLevel: "sedentary", goals: [{ kind: "weight_management", role: "primary" }] });
    expect(small.targets!.kcal).toBeGreaterThanOrEqual(1200);
    expect(small.targets!.kcal).toBeGreaterThanOrEqual(small.energy!.bmr - 25);
  });

  it("gain plus weight management is a conflict and stays at maintenance", () => {
    const n = calc({ weightKg: 85, heightCm: 175, goals: [{ kind: "healthy_weight_gain", role: "primary" }, { kind: "weight_management", role: "secondary" }] });
    expect(n.goalIssues.some((i) => i.code === "GAIN_VS_MANAGEMENT")).toBe(true);
    expect(Math.abs(n.energy!.adjustment)).toBeLessThan(30);
  });

  it("surplus is smaller when BMI is already high", () => {
    const n = calc({ weightKg: 88, heightCm: 175, goals: [{ kind: "healthy_weight_gain", role: "primary" }] });
    expect(n.energy!.adjustment).toBeLessThanOrEqual(250);
    expect(n.warnings.join(" ")).toMatch(/BMI/);
  });

  it("protein follows the goal and diet; heavy weight uses an adjusted weight", () => {
    expect(calc({ goals: [{ kind: "muscle", role: "primary" }] }).macros!.proteinPerKg).toBe(1.6);
    expect(calc({ goals: [{ kind: "wellness", role: "primary" }] }).macros!.proteinPerKg).toBe(1);
    expect(calc({ goals: [{ kind: "endurance", role: "primary" }] }).macros!.proteinPerKg).toBe(1.2);
    expect(calc({ goals: [{ kind: "muscle", role: "primary" }], dietPreset: "vegan" }).macros!.proteinPerKg).toBe(1.76);
    const heavy = calc({ weightKg: 120, heightCm: 175, goals: [{ kind: "muscle", role: "primary" }] });
    expect(heavy.targets!.protein).toBeLessThan(120 * 1.6);
    expect(heavy.assumptions.join(" ")).toMatch(/BMI 27/);
  });

  it("endurance gets more water and a carbohydrate note", () => {
    const e = calc({ goals: [{ kind: "endurance", role: "primary" }], workoutsPerWeek: 5, activityLevel: "active" });
    const w = calc({ goals: [{ kind: "wellness", role: "primary" }], activityLevel: "active" });
    expect(e.hydrationMl!).toBeGreaterThan(w.hydrationMl!);
    expect(e.targets!.strengthDaysPerWeek).toBe(2);
  });

  it("activity level is derived and declared when missing", () => {
    expect(deriveActivity(0)).toBe("sedentary");
    expect(deriveActivity(3)).toBe("light");
    expect(deriveActivity(6)).toBe("active");
    const n = calc({ activityLevel: null, workoutsPerWeek: 4 });
    expect(n.assumptions.join(" ")).toMatch(/assumed/);
    expect(n.energy!.activityFactor).toBe(1.55);
  });

  it("meals per day: user choice wins, defaults follow the goal", () => {
    expect(calc({ mealsPerDay: 3 }).meals!.perDay).toBe(3);
    expect(calc({}).meals!.perDay).toBe(5);
    const m = calc({});
    expect(m.meals!.split.reduce((a, s) => a + s.pct, 0)).toBe(100);
  });

  it("manual targets are used as-is and only flagged", () => {
    const manual = Targets.parse({ id: "t1", effectiveFrom: "2026-12-01", kcal: 1100, protein: 70, carbs: 120, fat: 40, fibreMin: 20, fibreMax: 30, waterMl: 2000, sleepHours: 8, weeklyGainMinG: 0, weeklyGainMaxG: 0, strengthDaysPerWeek: 2 });
    const n = calc({ sex: "female", manualTargets: true, existingManual: manual });
    expect(n.status).toBe("manual");
    expect(n.targets).toEqual(manual);
    expect(n.warnings.length).toBe(1);
    expect(n.energy).toBeNull();
  });

  it("unsupported cases return no targets and a professional pointer", () => {
    const preg = calc({ sex: "female", health: { ...defaultPersonalization().health, consentAt: 1, pregnancy: "pregnant" } });
    expect(preg.status).toBe("professional");
    expect(preg.targets).toBeNull();
    expect(preg.explanations.join(" ")).toMatch(/doctor|dietitian/i);
    const minor = calc({ age: 15 });
    expect(minor.status).toBe("professional");
    expect(minor.targets).toBeNull();
  });

  it("missing inputs give unavailable, never a made-up number", () => {
    const n = calc({ age: null });
    expect(n.status).toBe("unavailable");
    expect(n.targets).toBeNull();
    expect(calc({ weightKg: null }).status).toBe("unavailable");
  });

  it("limited cases keep changes small and say so", () => {
    const n = calc({ health: { ...defaultPersonalization().health, consentAt: 1, conditions: ["x"] } });
    expect(n.status).toBe("calculated");
    expect(n.energy!.adjustment).toBeLessThanOrEqual(250);
    expect(n.warnings.join(" ")).toMatch(/limit/);
  });

  it("suggestions come only from enough real records and are never applied", () => {
    const flat = calc({ recent: { weeklyChangeKg: 0, weighInDays: 14, loggedFoodDays: 10, avgLoggedKcal: 2300 } });
    expect(flat.suggestion?.kcalChange).toBe(150);
    expect(flat.targets!.kcal).toBe(calc({}).targets!.kcal);
    expect(calc({ recent: { weeklyChangeKg: 0, weighInDays: 3, loggedFoodDays: 1, avgLoggedKcal: null } }).suggestion).toBeNull();
    expect(calc({ recent: { weeklyChangeKg: null, weighInDays: 0, loggedFoodDays: 0, avgLoggedKcal: null } }).suggestion).toBeNull();
    expect(calc({ recent: { weeklyChangeKg: 0.8, weighInDays: 14, loggedFoodDays: 10, avgLoggedKcal: 3000 } }).suggestion?.kcalChange).toBe(-150);
  });

  it("micronutrient references match the ICMR-NIN 2020 table and differ by sex", () => {
    const m = microReferenceValues("male"), f = microReferenceValues("female"), o = microReferenceValues("other");
    const v = (l: ReturnType<typeof microReferenceValues>, n: string) => l.find((x) => x.nutrient === n)!.amount;
    expect(v(m, "Iron")).toBe(19);
    expect(v(f, "Iron")).toBe(29);
    expect(v(f, "Zinc")).toBe(13);
    expect(v(m, "Magnesium")).toBe(440);
    expect(v(f, "Folate")).toBe(220);
    expect(v(o, "Iron")).toBe(29);
    expect(microReferenceValues("male", "vegan").find((x) => x.nutrient === "Vitamin B12")!.note).toMatch(/supplement/);
  });
});
