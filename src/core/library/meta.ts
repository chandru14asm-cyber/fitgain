import type { LibExercise, LibLocation, LibObjective } from "./catalog";

/**
 * Defaults for the optional visual-trainer fields, so every exercise has
 * something sensible until its own text is written. Generic text is marked
 * generic in the UI (see `isGeneric`).
 */
export function tempoOf(e: LibExercise): string {
  if (e.tempo) return e.tempo;
  if (e.timed) return "Hold steady; breathe slowly";
  if (e.category === "stretching" || e.category === "cooldown") return "Slow and gentle; hold each position";
  if (e.category === "cardio" || e.category === "warmup") return "Smooth, steady rhythm";
  return "2 s lowering, brief pause, 1-2 s lifting";
}

export function breathingOf(e: LibExercise): string {
  if (e.breathing) return e.breathing;
  if (e.timed) return "Keep breathing normally; don't hold your breath.";
  if (e.category === "stretching" || e.category === "cooldown" || e.category === "mobility") return "Breathe slowly; ease further into the position as you breathe out.";
  if (e.category === "cardio" || e.category === "warmup") return "Breathe steadily through the nose and mouth.";
  return "Breathe out as you push, pull or stand up; breathe in as you lower.";
}

export function locationsOf(e: LibExercise): LibLocation[] {
  if (e.locations) return e.locations;
  if (e.category === "machine" || e.category === "barbell") return ["gym"];
  if (e.category === "cardio") return ["home", "gym", "outdoors"];
  return ["home", "gym"];
}

export function objectivesOf(e: LibExercise): LibObjective[] {
  if (e.objectives) return e.objectives;
  switch (e.category) {
    case "dumbbell": case "barbell": case "machine": case "kettlebell": return ["strength", "muscle"];
    case "bodyweight": case "band": return ["strength", "general_fitness"];
    case "cardio": return ["endurance", "fat_loss_support"];
    default: return ["mobility", "general_fitness"];
  }
}

export const isGeneric = (e: LibExercise, field: "tempo" | "breathing") => !e[field];
