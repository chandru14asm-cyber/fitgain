/**
 * Reusable workout templates and exercise metadata for the workout
 * personalization engine (src/core/personal/workoutEngine.ts).
 *
 * The exercises themselves live in seed/workouts.ts and stay global reference
 * data. This file only says how each one is used: which movement pattern it
 * trains, the lowest training level it suits, which kind of gear it needs and
 * which body areas it loads (so a limitation can exclude it).
 */

export type Pattern =
  | "squat" | "hinge" | "lunge" | "glute" | "push_h" | "push_v" | "pull_h" | "pull_v"
  | "core" | "biceps" | "shoulder_iso" | "calf";
export type GearTag = "bw" | "db" | "kb" | "band" | "bar" | "machine" | "pullup";
export type Stress = "knee" | "shoulder" | "back" | "wrist" | "hip" | "ankle" | "neck" | "elbow";

export interface ExerciseMeta {
  pattern: Pattern;
  /** lowest training level: 1 beginner, 2 intermediate, 3 advanced */
  level: 1 | 2 | 3;
  gear: GearTag;
  compound: boolean;
  stress: Stress[];
  /** fixed dose for timed exercises (seconds) */
  seconds?: [number, number];
}

const m = (pattern: Pattern, level: 1 | 2 | 3, gear: GearTag, compound: boolean, stress: Stress[] = [], seconds?: [number, number]): ExerciseMeta =>
  ({ pattern, level, gear, compound, stress, seconds });

export const EXERCISE_META: Record<string, ExerciseMeta> = {
  // existing exercises
  db_squat: m("squat", 1, "db", true, ["knee"]),
  box_squat: m("squat", 1, "bw", true, ["knee"]),
  split_squat: m("lunge", 1, "bw", true, ["knee", "hip"]),
  pushup: m("push_h", 1, "bw", true, ["wrist", "shoulder"]),
  incline_pushup: m("push_h", 1, "bw", true, ["wrist", "shoulder"]),
  knee_pushup: m("push_h", 1, "bw", true, ["wrist", "shoulder"]),
  db_floor_press: m("push_h", 1, "db", true, ["shoulder"]),
  db_row: m("pull_h", 1, "db", true, ["back"]),
  two_arm_row: m("pull_h", 1, "db", true, ["back"]),
  towel_row: m("pull_h", 1, "bw", true, ["elbow"]),
  db_rdl: m("hinge", 1, "db", true, ["back"]),
  glute_bridge: m("glute", 1, "bw", false, []),
  single_leg_glute_bridge: m("glute", 2, "bw", false, []),
  db_press: m("push_v", 1, "db", true, ["shoulder"]),
  seated_press_neutral: m("push_v", 1, "db", true, ["shoulder"]),
  pike_pushup: m("push_v", 2, "bw", true, ["shoulder", "wrist"]),
  db_curl: m("biceps", 1, "db", false, ["elbow"]),
  hammer_curl: m("biceps", 1, "db", false, ["elbow"]),
  towel_curl: m("biceps", 1, "bw", false, ["elbow"], [20, 30]),
  plank: m("core", 1, "bw", false, ["wrist", "shoulder"], [20, 45]),
  knee_plank: m("core", 1, "bw", false, ["wrist", "shoulder"], [20, 40]),
  dead_bug: m("core", 1, "bw", false, []),
  // added in FitGain 2.0
  reverse_lunge: m("lunge", 1, "bw", true, ["knee", "hip"]),
  step_up: m("lunge", 1, "bw", true, ["knee"]),
  bird_dog: m("core", 1, "bw", false, []),
  side_plank: m("core", 1, "bw", false, ["shoulder", "wrist"], [15, 40]),
  calf_raise: m("calf", 1, "bw", false, ["ankle"]),
  db_lunge: m("lunge", 2, "db", true, ["knee", "hip"]),
  db_lateral_raise: m("shoulder_iso", 1, "db", false, ["shoulder"]),
  db_bench_press: m("push_h", 1, "db", true, ["shoulder"]),
  kb_goblet_squat: m("squat", 1, "kb", true, ["knee"]),
  kb_swing: m("hinge", 2, "kb", true, ["back"]),
  band_row: m("pull_h", 1, "band", true, []),
  band_chest_press: m("push_h", 1, "band", true, ["shoulder"]),
  band_squat: m("squat", 1, "band", true, ["knee"]),
  band_pull_apart: m("shoulder_iso", 1, "band", false, []),
  band_shoulder_press: m("push_v", 1, "band", true, ["shoulder"]),
  pullup: m("pull_v", 2, "pullup", true, ["shoulder", "elbow"]),
  negative_pullup: m("pull_v", 1, "pullup", true, ["shoulder", "elbow"]),
  bb_back_squat: m("squat", 2, "bar", true, ["knee", "back"]),
  bb_bench_press: m("push_h", 2, "bar", true, ["shoulder"]),
  bb_rdl: m("hinge", 2, "bar", true, ["back"]),
  bb_row: m("pull_h", 2, "bar", true, ["back"]),
  bb_overhead_press: m("push_v", 2, "bar", true, ["shoulder", "back"]),
  leg_press: m("squat", 1, "machine", true, ["knee"]),
  lat_pulldown: m("pull_v", 1, "machine", true, ["shoulder"]),
  seated_cable_row: m("pull_h", 1, "machine", true, []),
  machine_chest_press: m("push_h", 1, "machine", true, ["shoulder"]),
  machine_shoulder_press: m("push_v", 1, "machine", true, ["shoulder"]),
};

export type SessionKind = "full_body" | "upper" | "lower" | "push" | "pull" | "legs";

/** Each slot lists patterns in order of preference; the first with a usable exercise is used. */
export const SESSION_SLOTS: Record<SessionKind, { title: string; focus: string; slots: Pattern[][] }> = {
  full_body: { title: "Full-body strength", focus: "Whole body", slots: [["squat"], ["push_h"], ["pull_v", "pull_h"], ["hinge", "glute"], ["push_v", "shoulder_iso"], ["core"]] },
  upper: { title: "Upper-body strength", focus: "Chest, back, shoulders, arms", slots: [["push_h"], ["pull_h"], ["push_v"], ["pull_v", "pull_h"], ["biceps", "shoulder_iso"], ["core"]] },
  lower: { title: "Lower-body strength", focus: "Legs and glutes", slots: [["squat"], ["hinge"], ["lunge"], ["glute"], ["calf", "core"], ["core"]] },
  push: { title: "Push day", focus: "Chest, shoulders, triceps", slots: [["push_h"], ["push_v"], ["push_h", "shoulder_iso"], ["shoulder_iso", "core"], ["core"]] },
  pull: { title: "Pull day", focus: "Back and biceps", slots: [["pull_v", "pull_h"], ["pull_h"], ["shoulder_iso", "pull_h"], ["biceps"], ["core"]] },
  legs: { title: "Leg day", focus: "Legs and glutes", slots: [["squat"], ["hinge"], ["lunge"], ["glute"], ["calf", "core"]] },
};

/** Which sessions to rotate through for a number of strength days. */
export function sessionRotation(kind: "full_body" | "upper_lower" | "ppl", sessions: number): SessionKind[] {
  if (kind === "full_body") return Array.from({ length: sessions }, () => "full_body" as SessionKind);
  const seq: SessionKind[] = kind === "upper_lower" ? ["upper", "lower"] : sessions >= 4 ? ["push", "pull", "legs", "upper", "lower"] : ["push", "pull", "legs"];
  return Array.from({ length: sessions }, (_, i) => seq[i % seq.length]);
}

export const WARMUP_IDS = ["march", "arm_circles", "bw_squat", "hip_hinge", "cat_cow"];
export const COOLDOWN_IDS = ["slow_walk", "quad_stretch", "ham_stretch", "chest_stretch", "child_pose"];

/** Warm-up and cool-down items that load a body area, so they can be dropped for a limitation. */
export const SUPPORT_STRESS: Record<string, Stress[]> = {
  arm_circles: ["shoulder"], bw_squat: ["knee"], hip_hinge: ["back"], cat_cow: ["wrist", "back"],
  quad_stretch: ["knee", "ankle"], chest_stretch: ["shoulder"], child_pose: ["knee"],
};

/** Words in a person's own limitation text, mapped to the body area they refer to. */
export const LIMITATION_KEYS: { re: RegExp; stress: Stress }[] = [
  { re: /knee|patell|\bacl\b|meniscus/i, stress: "knee" },
  { re: /shoulder|rotator|clavicle|collarbone/i, stress: "shoulder" },
  { re: /back|spine|spinal|disc|sciatica|lumbar/i, stress: "back" },
  { re: /wrist|carpal/i, stress: "wrist" },
  { re: /\bhip\b|groin/i, stress: "hip" },
  { re: /ankle|achilles|foot|plantar/i, stress: "ankle" },
  { re: /neck|cervical/i, stress: "neck" },
  { re: /elbow|tennis/i, stress: "elbow" },
];
