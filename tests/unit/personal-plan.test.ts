import { describe, expect, it } from "vitest";
import { applyGoalSelection } from "@/core/personal/goals";
import { applyNutritionTargets, applyWorkoutPlan, personalBasis, recommendNutrition, recommendWorkout, restoreWorkoutVersion, undoNutritionTargets } from "@/core/personal/recommend";
import { savePersonalization, getPersonalization } from "@/core/personal/store";
import { cautionFor, newDraft, buildPreview } from "@/core/personal/onboarding";
import { eligibility, missingFor } from "@/core/equipment";
import type { Equipment, Exercise } from "@/core/types";
import { freshDB } from "./helpers";

const TODAY = "2026-12-17";

async function ownerWithGoal() {
  const db = await freshDB();
  const prof = (await db.profile.get("me"))!;
  await db.profile.put({ ...prof, age: 30, gender: "male", activityLevel: "moderate" });
  await applyGoalSelection(db, [{ kind: "healthy_weight_gain", role: "primary" }, { kind: "strength", role: "secondary" }], 1000, TODAY);
  const per = await getPersonalization(db);
  await savePersonalization(db, { workout: { ...per.workout, location: "home", days: [1, 3, 5], maxMinutes: 45 }, fitness: { ...per.fitness, experience: "beginner" } });
  return db;
}

describe("your personal plan (engines wired to your records)", () => {
  it("uses your latest weigh-in, not the starting weight", async () => {
    const db = await ownerWithGoal();
    await db.weights.put({ id: "w_test", date: "2026-12-16", time: "07:00", kg: 61.3, note: "" } as never);
    const b = await personalBasis(db, TODAY);
    expect(b.weightKg).toBe(61.3);
    expect(b.goals[0]).toEqual({ kind: "healthy_weight_gain", role: "primary" });
  });

  it("suggests goal targets, applies them only when asked, from today, and can undo", async () => {
    const db = await ownerWithGoal();
    const before = await db.targets.toArray();
    const { plan, current } = await recommendNutrition(db, TODAY);
    expect(plan.status).toBe("calculated");
    expect(plan.targets!.kcal).toBeGreaterThan(plan.energy!.tdee); // gain goal = surplus
    expect(await db.targets.count()).toBe(before.length); // nothing changed yet
    const res = await applyNutritionTargets(db, plan, TODAY);
    const after = await db.targets.toArray();
    expect(after.length).toBe(before.length + 1);
    expect(res.targets.effectiveFrom).toBe(TODAY);
    expect(res.targets.sleepHours).toBe(current!.sleepHours);
    expect(after.filter((t) => t.effectiveFrom < TODAY).length).toBe(before.length); // history kept
    await undoNutritionTargets(db, res);
    expect((await db.targets.toArray()).length).toBe(before.length);
  });

  it("refuses to calculate targets when a professional should set them", async () => {
    const db = await ownerWithGoal();
    const per = await getPersonalization(db);
    await savePersonalization(db, { health: { ...per.health, consentAt: 1, pregnancy: "pregnant" } });
    const { plan } = await recommendNutrition(db, TODAY);
    expect(plan.status).toBe("professional");
    expect(plan.targets).toBeNull();
    await expect(applyNutritionTargets(db, plan, TODAY)).rejects.toThrow();
    const { result } = await recommendWorkout(db, TODAY);
    expect(result.status).toBe("manual_only");
  });

  it("generates a weekly plan from your days and gear, saves the old plan first, and can go back", async () => {
    const db = await ownerWithGoal();
    const old = (await db.workoutPlan.toArray()).sort((a, b) => a.weekday - b.weekday);
    const { result } = await recommendWorkout(db, TODAY);
    expect(result.status).toBe("generated");
    const strengthDays = result.plan!.days.filter((d) => d.type === "strength").map((d) => d.weekday).sort();
    expect(strengthDays.every((d) => [1, 3, 5].includes(d))).toBe(true);
    const ex = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    for (const d of result.plan!.days) for (const pe of d.main) expect(ex.get(pe.exerciseId)!.equipment).not.toMatch(/^gym |barbell/i);
    const r = await applyWorkoutPlan(db, result);
    expect(r.savedBeforeId).toBeTruthy();
    expect((await db.workoutPlan.toArray()).length).toBe(result.plan!.days.length);
    await restoreWorkoutVersion(db, r.savedBeforeId!);
    expect((await db.workoutPlan.toArray()).sort((a, b) => a.weekday - b.weekday)).toEqual(old);
  });
});

describe("original profile without saved training days", () => {
  it("keeps the strength days of the plan you follow now", async () => {
    const db = await freshDB();
    const prof = (await db.profile.get("me"))!;
    await db.profile.put({ ...prof, age: 30, gender: "male", activityLevel: "moderate" });
    await applyGoalSelection(db, [{ kind: "healthy_weight_gain", role: "primary" }], 1000, TODAY);
    const nowDays = (await db.workoutPlan.toArray()).filter((d) => d.type === "strength").map((d) => d.weekday).sort();
    const { result } = await recommendWorkout(db, TODAY);
    const got = result.plan!.days.filter((d) => d.type === "strength").map((d) => d.weekday).sort();
    expect(got.every((d) => nowDays.includes(d))).toBe(true);
    expect(result.assumptions.join(" ")).not.toMatch(/No training days were chosen/);
  });
});

describe("gym machines need gym access", () => {
  const press = { id: "x", equipment: "Gym leg press machine", usesDumbbells: false, alternatives: [] } as unknown as Exercise;
  const db5: Equipment = { id: "g1", type: "dumbbell", name: "5 kg dumbbells", weightKg: 5, quantity: 2, active: true, createdAt: 1 } as Equipment;
  it("is not doable at home with dumbbells only", () => {
    expect(missingFor(press, [db5]).map((n) => n.label)).toEqual(["gym machine"]);
    expect(eligibility([press], [db5]).doable).toHaveLength(0);
  });
  it("is doable when you train at a gym or list the machine", () => {
    expect(missingFor(press, [db5], { gymAccess: true })).toEqual([]);
    expect(missingFor(press, [db5, { ...db5, id: "g2", type: "other", name: "Leg press machine", quantity: 1, weightKg: null }])).toEqual([]);
  });
});

describe("setup uses the shared safety layer", () => {
  it("gives Tamil reasons too, and shows the goal plan estimate only when appropriate", () => {
    const minor = cautionFor(newDraft({ ageYears: 16 }), TODAY);
    expect(minor.level).toBe("manual");
    expect(minor.reasonsTa.length).toBe(minor.reasons.length);
    const d = newDraft({ ageYears: 30, sex: "male", heightCm: 175, weightKg: 60, activity: "moderate", goals: [{ kind: "healthy_weight_gain", role: "primary" }] });
    const p = buildPreview(d, TODAY);
    expect(p.goalPlan!.kcal).toBeGreaterThan(p.maintenance!.tdee);
    expect(buildPreview({ ...d, ageYears: 16 }, TODAY).goalPlan).toBeNull();
  });
});
