import { describe, expect, it } from "vitest";
import { openFitGainDB } from "@/core/db";
import { ensureSeeded } from "@/core/seed";
import { buildPreview, cautionFor, cmToFtIn, finishOnboarding, ftInToCm, kgToLb, lbToKg, loadDraft, newDraft, saveDraft, shiftHM, stepError, ageFromDob } from "@/core/personal/onboarding";
import { activeGoals } from "@/core/personal/store";
import { nodeDriver } from "../nodeDriver";

const TODAY = "2026-12-16";
async function neutral() {
  const db = await openFitGainDB(nodeDriver());
  await ensureSeeded(db, "neutral");
  return db;
}
const good = () => newDraft({
  name: "Asha", dob: "1996-05-20", sex: "female", heightCm: 162, weightKg: 54, activity: "light", language: "ta", timezone: "Asia/Kolkata",
  goals: [{ kind: "healthy_weight_gain", role: "primary" }, { kind: "strength", role: "secondary", priority: 2 }],
  preset: "vegan", allergies: ["peanut"], restrictions: ["no_onion_garlic"], weeklyBudget: 1500, cuisine: "north_indian", mealsPerDay: 4, cookMinutes: 40,
  location: "gym", workoutDays: [1, 3, 5], workoutTime: "07:00", maxMinutes: 45, experience: "beginner",
  equipment: [{ choice: "dumbbell", weightKg: 8, quantity: 2, label: "" }, { choice: "band", weightKg: null, quantity: 1, label: "" }],
  bed: "23:00", wake: "06:30",
});

describe("onboarding rules", () => {
  it("step 2 needs age, sex option, height and weight within safe ranges, and 13+", () => {
    expect(stepError(newDraft(), 2, TODAY)).toMatch(/birth/);
    expect(stepError(newDraft({ dob: "2018-01-01", sex: "male", heightCm: 150, weightKg: 40 }), 2, TODAY)).toMatch(/13/);
    expect(stepError(newDraft({ ageYears: 30, sex: "male", heightCm: 90, weightKg: 70 }), 2, TODAY)).toMatch(/Height/);
    expect(stepError(newDraft({ ageYears: 30, sex: "male", heightCm: 170, weightKg: 70, timezone: "Nowhere/Land" }), 2, TODAY)).toMatch(/Time zone/);
    expect(stepError(newDraft({ ageYears: 30, sex: "other", heightCm: 170, weightKg: 70 }), 2, TODAY)).toBeNull();
  });
  it("converts units and ages", () => {
    expect(Math.round(lbToKg(kgToLb(72.5)) * 10) / 10).toBe(72.5);
    expect(Math.round(ftInToCm(5, 10))).toBe(178);
    expect(cmToFtIn(178)).toEqual({ ft: 5, inch: 10 });
    expect(ageFromDob("2000-12-17", TODAY)).toBe(25);
    expect(ageFromDob("2000-12-16", TODAY)).toBe(26);
    expect(shiftHM("00:10", -30)).toBe("23:40");
  });
  it("blocks equipment without weights and unnamed custom equipment", () => {
    expect(stepError(newDraft({ location: "home", equipment: [{ choice: "dumbbell", weightKg: null, quantity: 2, label: "" }] }), 6)).toMatch(/weight/);
    expect(stepError(newDraft({ location: "home", equipment: [{ choice: "custom", weightKg: null, quantity: 1, label: " " }] }), 6)).toMatch(/Name/);
    expect(stepError(newDraft({}), 6)).toMatch(/where/);
  });
  it("step 4 allows no goals but not two main goals", () => {
    expect(stepError(newDraft(), 4)).toBeNull();
    expect(stepError(newDraft({ goals: [{ kind: "muscle", role: "secondary" }] }), 4)).toMatch(/main goal/);
  });
});

describe("safety cautions at setup", () => {
  it("never gives calculated targets to minors, pregnancy, eating-disorder history or professional care", () => {
    expect(cautionFor(newDraft({ dob: "2010-01-01" }), TODAY).level).toBe("manual");
    for (const patch of [{ pregnancy: "pregnant" as const }, { eatingDisorderHistory: true }, { underProfessionalCare: true }]) {
      expect(cautionFor(newDraft({ ...patch, healthConsent: true, ageYears: 30 }), TODAY).level).toBe("manual");
    }
  });
  it("ignores health answers when consent was not given", () => {
    expect(cautionFor(newDraft({ pregnancy: "pregnant", eatingDisorderHistory: true, ageYears: 30 }), TODAY).level).toBe("ok");
  });
  it("blocks weight-loss goals for underweight people", () => {
    const d = newDraft({ ageYears: 30, heightCm: 175, weightKg: 52, goals: [{ kind: "weight_management", role: "primary" }] });
    expect(cautionFor(d, TODAY).level).toBe("manual");
    expect(cautionFor({ ...d, goals: [{ kind: "healthy_weight_gain", role: "primary" }] }, TODAY).level).toBe("ok");
  });
  it("flags conditions as limited, not manual", () => {
    expect(cautionFor(newDraft({ ageYears: 30, healthConsent: true, conditions: "asthma" }), TODAY).level).toBe("limited");
  });
});

describe("plan preview", () => {
  it("shows only what was entered and labels the energy figure as an estimate", () => {
    const p = buildPreview(good(), TODAY);
    expect(p.goals.map((g) => g.role)).toEqual(["primary", "secondary"]);
    expect(p.maintenance?.tdee).toBeGreaterThan(1500);
    expect(p.workoutDays).toEqual([1, 3, 5]);
    expect(p.recoveryDays).toEqual([0, 2, 4, 6]);
    expect(p.equipment).toEqual(["Dumbbells 8 kg × 2", "Resistance bands"]);
    expect(p.assumptions.join(" ")).toMatch(/medical advice/i);
    expect(p.metrics.some((m) => /optional|only if/i.test(m))).toBe(true);
  });
  it("does not offer weight metrics to a wellness-only person", () => {
    const p = buildPreview(newDraft({ ageYears: 30, sex: "male", heightCm: 170, weightKg: 70, activity: "light", goals: [{ kind: "wellness", role: "primary" }] }), TODAY);
    expect(p.metrics.join(" ")).not.toMatch(/Weight trend/);
  });
});

describe("resume and finish", () => {
  it("saves the draft and restores it", async () => {
    const db = await neutral();
    expect((await loadDraft(db, { language: "ta" })).language).toBe("ta");
    await saveDraft(db, good());
    const back = await loadDraft(db);
    expect(back.name).toBe("Asha");
    expect(back.equipment).toHaveLength(2);
  });
  it("writes the approved answers, creates no history, and removes the draft", async () => {
    const db = await neutral();
    await saveDraft(db, good());
    await finishOnboarding(db, good(), 5000, TODAY);
    const p = (await db.profile.get("me"))!;
    expect(p).toMatchObject({ name: "Asha", heightCm: 162, startWeightKg: 54, age: 30, onboarded: true, gender: "female" });
    expect(await db.weights.count()).toBe(1);
    expect(await db.mealLogs.count()).toBe(0);
    expect(await db.workoutSessions.count()).toBe(0);
    expect((await db.targets.toArray())).toHaveLength(1);
    expect((await db.targets.toArray())[0].weeklyGainMaxG).toBe(0);
    expect((await db.preferences.get("prefs"))?.language).toBe("ta");
    const eq = await db.equipment.toArray();
    expect(eq.map((e) => e.type).sort()).toEqual(["band", "bodyweight", "dumbbell"]);
    expect(eq.find((e) => e.type === "dumbbell")).toMatchObject({ weightKg: 8, quantity: 2 });
    const diet = (await db.dietSettings.get("diet"))!;
    expect(diet).toMatchObject({ preset: "vegan", allergies: ["peanut"], weeklyBudget: 1500, cuisine: "north_indian" });
    expect((await activeGoals(db)).map((g) => g.kind)).toEqual(["healthy_weight_gain", "strength"]);
    const per = (await db.personalization.get("me"))!;
    expect(per.workout).toMatchObject({ location: "gym", days: [1, 3, 5], maxMinutes: 45 });
    expect(per.health.consentAt).toBeNull();
    const rw = (await db.reminders.get("rem_workout"))!;
    expect(rw).toMatchObject({ time: "07:00", days: [1, 3, 5], enabled: true });
    expect((await db.reminders.get("rem_weight"))?.enabled).toBe(false);
    expect((await db.reminders.get("rem_sleep"))?.time).toBe("22:30");
    expect(await db.meta.get("onboardingDraft")).toBeUndefined();
    await expect(finishOnboarding(db, good(), 6000, TODAY)).rejects.toThrow(/already/);
  });
  it("refuses incomplete answers and writes nothing", async () => {
    const db = await neutral();
    await expect(finishOnboarding(db, newDraft(), 1, TODAY)).rejects.toThrow();
    expect((await db.profile.get("me"))?.onboarded).toBe(false);
    expect(await db.weights.count()).toBe(0);
  });
  it("stores health answers only with consent, and marks targets manual for protected cases", async () => {
    const db = await neutral();
    const d = { ...good(), healthConsent: true, pregnancy: "pregnant" as const, conditions: "anaemia, asthma" };
    await finishOnboarding(db, d, 7000, TODAY);
    const per = (await db.personalization.get("me"))!;
    expect(per.health).toMatchObject({ consentAt: 7000, pregnancy: "pregnant", conditions: ["anaemia", "asthma"] });
    expect(per.manualTargets).toBe(true);
  });
  it("changes to one profile do not touch another", async () => {
    const a = await neutral(), b = await neutral();
    await finishOnboarding(a, good(), 1, TODAY);
    expect((await b.profile.get("me"))?.onboarded).toBe(false);
    expect(await b.fitGoals.count()).toBe(0);
    expect((await b.dietSettings.get("diet"))?.preset).not.toBe("vegan");
  });
});
