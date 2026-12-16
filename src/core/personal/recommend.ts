import type { FitGainDB } from "../db";
import { latestWeight } from "../analytics";
import { todayKey, uid } from "../time";
import { Targets, type WorkoutPlanDay } from "../types";
import { computeNutrition, type DietClassLabel, type GoalRef, type NutritionPlan } from "./nutritionEngine";
import { ageFromDob, assessSafety, eligibility, type SafetyAssessment, type SafetyInput } from "./safety";
import { activeGoals, getPersonalization } from "./store";
import type { Personalization, WorkoutPlanVersion } from "./types";
import { generateWorkoutPlan, type WorkoutResult } from "./workoutEngine";

/**
 * Phase 5 integration: gathers the active profile's own records into engine
 * inputs, and applies an engine result only when the person approves it.
 * Nothing here runs on its own; screens call it.
 */

export interface PersonalBasis {
  today: string;
  per: Personalization;
  age: number | null;
  sex: "male" | "female" | "other";
  heightCm: number | null;
  weightKg: number | null;
  weightDate: string | null;
  goals: GoalRef[];
  limitations: string[];
  diet: DietClassLabel | null;
}

export async function personalBasis(db: FitGainDB, today = todayKey()): Promise<PersonalBasis> {
  const [per, profile, weights, goals, diet] = await Promise.all([
    getPersonalization(db), db.profile.get("me"), db.weights.toArray(), activeGoals(db), db.dietSettings.get("diet"),
  ]);
  const last = latestWeight(weights);
  // Age from the date of birth when known, so it never goes stale; else the saved age.
  const age = ageFromDob(per.dateOfBirth, today) ?? profile?.age ?? null;
  const limitations = [...per.fitness.limitations, ...(per.health.consentAt && per.health.exerciseRestrictions.trim() ? [per.health.exerciseRestrictions.trim()] : [])];
  return {
    today, per, age, sex: profile?.gender ?? "other",
    heightCm: profile?.heightCm ?? null,
    // The latest weigh-in is authoritative; the starting weight is only a fallback.
    weightKg: last?.kg ?? profile?.startWeightKg ?? null,
    weightDate: last?.date ?? null,
    goals: goals.map((g) => ({ kind: g.kind, role: g.role })),
    limitations,
    diet: (diet?.preset as DietClassLabel | undefined) ?? null,
  };
}

export function safetyInputOf(b: PersonalBasis): SafetyInput {
  return {
    age: b.age, heightCm: b.heightCm, weightKg: b.weightKg,
    goals: b.goals.map((g) => g.kind), primaryGoal: b.goals.find((g) => g.role === "primary")?.kind ?? null,
    health: b.per.health, limitations: b.limitations,
  };
}

export async function personalSafety(db: FitGainDB, today = todayKey()): Promise<SafetyAssessment> {
  return assessSafety(safetyInputOf(await personalBasis(db, today)));
}

export async function personalEligibility(db: FitGainDB, scope: "nutrition" | "workout" | "goal", extraGoal?: GoalRef["kind"]) {
  const s = safetyInputOf(await personalBasis(db));
  if (extraGoal) s.goals = [...s.goals, extraGoal];
  return eligibility(s, scope);
}

async function currentTargets(db: FitGainDB, today: string): Promise<Targets | null> {
  const all = (await db.targets.toArray()).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  let t: Targets | null = null;
  for (const x of all) if (x.effectiveFrom <= today) t = x;
  return t ?? all[0] ?? null;
}

export async function recommendNutrition(db: FitGainDB, today = todayKey()): Promise<{ plan: NutritionPlan; current: Targets | null; basis: PersonalBasis }> {
  const b = await personalBasis(db, today);
  const current = await currentTargets(db, today);
  const plan = computeNutrition({
    sex: b.sex, age: b.age, heightCm: b.heightCm, weightKg: b.weightKg,
    activityLevel: (await db.profile.get("me"))?.activityLevel ?? null,
    workoutsPerWeek: b.per.fitness.workoutsPerWeekNow,
    availableDays: b.per.workout.days.length || null,
    experience: b.per.fitness.experience,
    goals: b.goals, health: b.per.health, limitations: b.limitations,
    dietPreset: b.diet, mealsPerDay: b.per.food.mealsPerDay,
    manualTargets: b.per.manualTargets, existingManual: current,
    asOf: today,
  });
  return { plan, current, basis: b };
}

export async function recommendWorkout(db: FitGainDB, today = todayKey()): Promise<{ result: WorkoutResult; current: WorkoutPlanDay[]; basis: PersonalBasis }> {
  const b = await personalBasis(db, today);
  const [equipment, exercises, current] = await Promise.all([db.equipment.toArray(), db.exercises.toArray(), db.workoutPlan.toArray()]);
  // No training days saved yet (e.g. the original profile): use the strength days of the plan you follow now.
  const days = b.per.workout.days.length ? b.per.workout.days : current.filter((d) => d.type === "strength").map((d) => d.weekday);
  const result = generateWorkoutPlan({
    asOf: today, age: b.age, heightCm: b.heightCm, weightKg: b.weightKg,
    experience: b.per.fitness.experience, goals: b.goals,
    location: b.per.workout.location, days, restDays: b.per.lifestyle.restDays,
    maxMinutes: b.per.workout.maxMinutes, styles: b.per.workout.styles,
    enjoys: b.per.workout.enjoys, avoids: b.per.workout.avoids, limitations: b.limitations,
    health: b.per.health, equipment, exercises,
  });
  return { result, current: current.sort((x, y) => x.weekday - y.weekday), basis: b };
}

/**
 * Applies approved targets from today. Earlier targets stay, so past days keep
 * the targets that applied then. Sleep is kept from the current targets.
 */
export async function applyNutritionTargets(db: FitGainDB, plan: NutritionPlan, today = todayKey()): Promise<{ targets: Targets; replaced: Targets | null }> {
  if (plan.status !== "calculated" || !plan.targets) throw new Error("There are no calculated targets to apply.");
  const cur = await currentTargets(db, today);
  const next = Targets.parse({ ...plan.targets, sleepHours: cur?.sleepHours ?? plan.targets.sleepHours, id: `t_${today}`, effectiveFrom: today });
  const replaced = (await db.targets.get(next.id)) ?? null;
  await db.targets.put(next);
  await db.meta.put({ key: `planChoice:${Date.now()}`, value: { area: "targets", choice: "applied", at: Date.now(), from: cur?.id ?? null } });
  return { targets: next, replaced };
}

/** Undo for applyNutritionTargets: removes today's new row and puts back what it replaced. */
export async function undoNutritionTargets(db: FitGainDB, r: { targets: Targets; replaced: Targets | null }) {
  await db.targets.delete(r.targets.id);
  if (r.replaced) await db.targets.put(r.replaced);
}

/** Saves the current weekly plan as a version, then makes the generated plan the weekly plan. */
export async function applyWorkoutPlan(db: FitGainDB, result: WorkoutResult, now = Date.now()): Promise<{ applied: WorkoutPlanVersion; savedBeforeId: string | null }> {
  if (result.status !== "generated" || !result.plan) throw new Error("There is no generated plan to apply.");
  const plan = result.plan;
  return db.transaction(async () => {
    const old = (await db.workoutPlan.toArray()).sort((a, b) => a.weekday - b.weekday);
    let savedBeforeId: string | null = null;
    if (old.length) {
      savedBeforeId = uid("wpv");
      await db.workoutPlanVersions.put({
        id: savedBeforeId, createdAt: now - 1, label: "Before the generated plan", reason: "Saved automatically before you approved a new plan",
        source: "before_change", days: old, basis: {}, archived: false,
      });
    }
    const saved: WorkoutPlanVersion = { ...plan, id: plan.id || uid("wpv"), createdAt: now };
    await db.workoutPlanVersions.put(saved);
    await db.workoutPlan.clear();
    for (const d of plan.days) await db.workoutPlan.put(d);
    return { applied: saved, savedBeforeId };
  });
}

/** Puts back an earlier saved plan (for example the one saved before a change). */
export async function restoreWorkoutVersion(db: FitGainDB, id: string): Promise<void> {
  const v = await db.workoutPlanVersions.get(id);
  if (!v) throw new Error("That saved plan was not found.");
  await db.transaction(async () => {
    await db.workoutPlan.clear();
    for (const d of v.days) await db.workoutPlan.put(d);
  });
}
