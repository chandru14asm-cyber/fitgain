import { missingFor } from "../equipment";
import { LIBRARY, LIB_BY_ID, type LibExercise, type LibObjective } from "../library/catalog";
import { locationsOf, objectivesOf } from "../library/meta";
import { EXERCISE_META, LIMITATION_KEYS, SUPPORT_STRESS, type Stress } from "../seed/workoutTemplates";
import type { Equipment, EquipmentType, WorkoutPlanDay } from "../types";
import type { FitnessGoal, Personalization } from "../personal/types";

/**
 * Personalised demonstration choice (visual trainer, section 7). Pure.
 * Never offers an exercise that needs equipment the person doesn't have, or
 * one that loads a body area they listed as a limitation.
 */

/** Library entry that demonstrates a workout-plan exercise (planId or alsoFor). */
export function libraryFor(planExerciseId: string, list: LibExercise[] = LIBRARY): LibExercise | undefined {
  return list.find((e) => e.planId === planExerciseId) ?? list.find((e) => e.alsoFor?.includes(planExerciseId)) ?? LIB_BY_ID.get(planExerciseId);
}

const LEVEL = { beginner: 1, intermediate: 2, advanced: 3 } as const;

export function stressOf(e: LibExercise): Stress[] {
  const ids = [e.planId, ...(e.alsoFor ?? [])].filter((x): x is string => !!x);
  const out = new Set<Stress>();
  for (const id of ids) for (const s of EXERCISE_META[id]?.stress ?? SUPPORT_STRESS[id] ?? []) out.add(s);
  return [...out];
}

export function stressesFromText(texts: string[]): Set<Stress> {
  const out = new Set<Stress>();
  for (const t of texts) for (const k of LIMITATION_KEYS) if (k.re.test(t)) out.add(k.stress);
  return out;
}

const GOAL_OBJECTIVES: Partial<Record<FitnessGoal, LibObjective[]>> = {
  healthy_weight_gain: ["muscle", "strength"], muscle: ["muscle", "strength"], strength: ["strength"], recomposition: ["muscle", "strength"],
  weight_management: ["fat_loss_support", "endurance"], endurance: ["endurance"], cardio: ["endurance"], sport: ["endurance", "strength"],
  mobility: ["mobility"], flexibility: ["mobility"], wellness: ["general_fitness"], maintenance: ["general_fitness"],
};

export interface SelectInput {
  equipment: Equipment[];
  location: Personalization["workout"]["location"];
  experience: Personalization["fitness"]["experience"];
  goals: FitnessGoal[];
  limitations: string[];
  avoids: string[];
  enjoys: string[];
  plan: WorkoutPlanDay[];
}

export interface Pick { exercise: LibExercise; score: number; reasons: string[] }
export interface Excluded { exercise: LibExercise; why: string }

function libEquipmentMissing(e: LibExercise, gear: Equipment[], gymAccess: boolean): EquipmentType[] {
  if (gymAccess && (e.category === "machine" || e.category === "barbell")) return [];
  const have = new Set(gear.filter((g) => g.active).map((g) => g.type));
  const miss = e.equipment.filter((t) => !have.has(t) && !(e.category === "machine" && t === "other"));
  // machines are listed as "other" equipment; they need gym access or a matching item
  if (e.category === "machine" && !gymAccess) {
    const fake = { equipment: `Gym ${e.name}`, usesDumbbells: false };
    if (missingFor(fake, gear).length) miss.push("other");
  }
  return miss;
}

export function personalPicks(input: SelectInput, list: LibExercise[] = LIBRARY): { picks: Pick[]; excluded: Excluded[] } {
  const gymAccess = input.location === "gym";
  const level = input.experience === "advanced" ? 3 : input.experience === "intermediate" ? 2 : 1;
  const limits = stressesFromText(input.limitations);
  const avoid = input.avoids.map((a) => a.trim().toLowerCase()).filter(Boolean);
  const enjoy = input.enjoys.map((a) => a.trim().toLowerCase()).filter(Boolean);
  const wanted = new Set(input.goals.flatMap((g) => GOAL_OBJECTIVES[g] ?? []));
  const inPlan = new Set(input.plan.flatMap((d) => [...d.warmup, ...d.main, ...d.cooldown].map((x) => x.exerciseId)));
  const picks: Pick[] = [];
  const excluded: Excluded[] = [];
  for (const e of list) {
    const miss = libEquipmentMissing(e, input.equipment, gymAccess);
    if (miss.length) { excluded.push({ exercise: e, why: "Needs equipment you don't have" }); continue; }
    const hit = stressOf(e).filter((s) => limits.has(s));
    if (hit.length) { excluded.push({ exercise: e, why: `Loads your ${hit.join(", ")}, which you listed as a limitation` }); continue; }
    const name = e.name.toLowerCase();
    if (avoid.some((a) => name.includes(a))) { excluded.push({ exercise: e, why: "You asked to avoid it" }); continue; }
    if (input.location && input.location !== "mixed" && !locationsOf(e).includes(input.location)) { excluded.push({ exercise: e, why: `Not suited to training at ${input.location}` }); continue; }
    const reasons: string[] = [];
    let score = 0;
    const ids = [e.planId, ...(e.alsoFor ?? [])].filter((x): x is string => !!x);
    if (ids.some((id) => inPlan.has(id))) { score += 5; reasons.push("In your workout plan"); }
    const obj = objectivesOf(e).filter((o) => wanted.has(o));
    if (obj.length) { score += 2 * obj.length; reasons.push("Fits your goal"); }
    const lv = LEVEL[e.difficulty];
    if (lv > level) { score -= 3 * (lv - level); reasons.push("Harder than your level: try the easier version first"); }
    else if (lv === level) score += 1;
    if (enjoy.some((a) => name.includes(a))) { score += 2; reasons.push("You enjoy it"); }
    if (e.equipment.length) reasons.push("Works with your equipment");
    picks.push({ exercise: e, score, reasons });
  }
  picks.sort((a, b) => b.score - a.score || a.exercise.name.localeCompare(b.exercise.name));
  return { picks, excluded };
}
