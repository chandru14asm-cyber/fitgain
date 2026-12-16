import type { FitGainDB } from "../db";
import type { Profile } from "../types";
import type { DietClass } from "../diet/types";
import { PRESET_CLASSES } from "../diet/engine";
import type { FitGoal, FitnessGoal } from "./types";

/**
 * What the active profile is working towards, in the few terms the rest of the
 * app needs: which way (if any) body weight is meant to move, and whether
 * strength or endurance training matters. Reminders, recommendations, Ask
 * FitGain and plan checks read this instead of assuming weight gain.
 */
export interface GoalFocus {
  primary: FitnessGoal | null;
  kinds: FitnessGoal[];
  weight: "gain" | "loss" | "maintain" | null;
  strength: boolean;
  endurance: boolean;
  /** "goals" = from fitness goals; "legacy" = the original profile text (before goals were set); "none" = no goal chosen */
  source: "goals" | "legacy" | "none";
  /** plant/dairy/egg/... allowed by the diet setting, for food ideas in suggestions */
  dietClasses: DietClass[] | null;
  allergens: string[];
}

const WEIGHT: Partial<Record<FitnessGoal, GoalFocus["weight"]>> = {
  healthy_weight_gain: "gain", weight_management: "loss", maintenance: "maintain", recomposition: "maintain",
};

export function focusFrom(goals: FitGoal[], profile?: Pick<Profile, "primaryGoal" | "secondaryGoal"> | null): Omit<GoalFocus, "dietClasses" | "allergens"> {
  const active = goals.filter((g) => g.status === "active").sort((a, b) => (a.role === b.role ? a.priority - b.priority : a.role === "primary" ? -1 : 1));
  let kinds = active.map((g) => g.kind);
  let source: GoalFocus["source"] = kinds.length ? "goals" : "none";
  if (!kinds.length && profile) {
    // the first user's profile text, from before fitness goals existed
    const text = `${profile.primaryGoal} ${profile.secondaryGoal}`.toLowerCase();
    if (/weight gain/.test(text)) kinds.push("healthy_weight_gain");
    if (/muscle/.test(text)) kinds.push("muscle");
    if (kinds.length) source = "legacy";
  }
  kinds = [...new Set(kinds)];
  const weight = kinds.map((k) => WEIGHT[k]).find((w) => w) ?? null;
  return {
    primary: kinds[0] ?? null, kinds, weight, source,
    strength: kinds.some((k) => k === "muscle" || k === "strength" || k === "recomposition" || k === "healthy_weight_gain"),
    endurance: kinds.some((k) => k === "endurance" || k === "cardio" || k === "sport"),
  };
}

export async function loadGoalFocus(db: FitGainDB): Promise<GoalFocus> {
  const [goals, profile, diet] = await Promise.all([db.fitGoals.toArray(), db.profile.get("me"), db.dietSettings.get("diet")]);
  return {
    ...focusFrom(goals, profile),
    dietClasses: diet ? PRESET_CLASSES[diet.preset] : null,
    allergens: diet ? [...diet.allergies, ...diet.intolerances] : [],
  };
}

/** The first user's behaviour, used when no focus is passed (keeps older callers and tests unchanged). */
export const LEGACY_FOCUS: GoalFocus = {
  primary: "healthy_weight_gain", kinds: ["healthy_weight_gain", "muscle"], weight: "gain", strength: true, endurance: false, source: "legacy", dietClasses: null, allergens: [],
};
