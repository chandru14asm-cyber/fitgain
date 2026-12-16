/**
 * Experimental camera form assistant: platform-free helpers (tested on Node).
 * Pose detection itself runs on the phone (Apple Vision / Google ML Kit) in
 * src/features/form; no frames or video are saved or sent anywhere.
 */
export const FORM_EXERCISES = [
  { key: "squat", label: "Squat", camera: "Side view, whole body in frame", note: "" },
  { key: "pushup", label: "Push-up", camera: "Side view, phone on the floor about 2 m away", note: "" },
  { key: "curl", label: "Bicep curl", camera: "Facing the camera, upper body and hips in frame", note: "" },
  { key: "press", label: "Shoulder press", camera: "Facing the camera, arms fully in frame", note: "" },
  { key: "row", label: "Dumbbell row", camera: "Side view, torso and working arm in frame", note: "Row counting uses FitGain's own elbow-angle rule and is the least tested." },
  { key: "rdl", label: "Romanian deadlift", camera: "Side view, whole body in frame", note: "Uses the library's deadlift hip-hinge model, which is close to but not the same as an RDL." },
] as const;
export type FormExerciseKey = (typeof FORM_EXERCISES)[number]["key"];

export interface Lm { x: number; y: number; z: number; visibility: number }

/** Landmarks (MediaPipe indices) each exercise depends on. */
export const KEY_LANDMARKS: Record<FormExerciseKey, number[]> = {
  squat: [23, 25, 27, 24, 26, 28],
  pushup: [11, 13, 15, 23, 27],
  curl: [11, 13, 15, 12, 14, 16],
  press: [11, 13, 15, 12, 14, 16],
  row: [11, 13, 15, 23],
  rdl: [11, 23, 25, 27],
};

export type Confidence = "none" | "low" | "medium" | "high";

/** How well the camera sees the joints that matter: mean visibility of the key landmarks. */
export function poseConfidence(lms: Lm[] | null | undefined, ex: FormExerciseKey): { level: Confidence; score: number } {
  if (!lms || lms.length < 29) return { level: "none", score: 0 };
  const idx = KEY_LANDMARKS[ex];
  const score = idx.reduce((s, i) => s + Math.max(0, Math.min(1, lms[i]?.visibility ?? 0)), 0) / idx.length;
  return { level: score >= 0.75 ? "high" : score >= 0.5 ? "medium" : score > 0.2 ? "low" : "none", score };
}

export const CONFIDENCE_TEXT: Record<Confidence, string> = {
  none: "Can't see you. Step back so the joints listed above are in frame.",
  low: "Low confidence: counts may be wrong. Improve lighting or step back.",
  medium: "Medium confidence.",
  high: "High confidence.",
};

/** Detected count plus your manual corrections, never below zero. */
export const correctedReps = (detected: number, adjustment: number) => Math.max(0, detected + adjustment);

export const FORM_DISCLAIMER =
  "Experimental. Rep counts and form tips come from on-device pose detection and are not medically or professionally validated. They can be wrong. Stop if anything hurts, and don't rely on it to judge whether an exercise is safe for you. Nothing from the camera is recorded or saved.";
