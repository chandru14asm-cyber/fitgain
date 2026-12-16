import { BICEP_CURL_CONFIG, DEADLIFT_CONFIG, PUSHUP_CONFIG, SHOULDER_PRESS_CONFIG, SQUAT_CONFIG, type ExerciseConfig } from "react-native-nitro-pose-exercises";
import type { FormExerciseKey } from "@/core/formAssistant";

// MediaPipe indices: 11/12 shoulders, 13/14 elbows, 15/16 wrists, 23/24 hips, 25/26 knees
const ROW_CONFIG: ExerciseConfig = {
  name: "Dumbbell Row",
  type: "rep",
  postureFamily: "none",
  visibilityThreshold: 0.3,
  cameraAngle: "side",
  holdDurationMs: 0,
  angles: [
    { name: "elbow", landmarkA: 11, landmarkB: 13, landmarkC: 15 },
    { name: "hipHinge", landmarkA: 11, landmarkB: 23, landmarkC: 25 },
  ],
  phases: [
    { phase: "down", angleName: "elbow", minAngle: 140, maxAngle: 180 },
    { phase: "up", angleName: "elbow", minAngle: 30, maxAngle: 100 },
  ],
  repSequence: ["down", "up", "down"],
  formRules: [
    { name: "hinge", message: "Hinge forward with a flat back (chest toward the floor)", severity: "warning", angleName: "hipHinge", minAngle: 50, maxAngle: 140 },
  ],
};

export const FORM_CONFIGS: Record<FormExerciseKey, ExerciseConfig> = {
  squat: SQUAT_CONFIG, pushup: PUSHUP_CONFIG, curl: BICEP_CURL_CONFIG, press: SHOULDER_PRESS_CONFIG, row: ROW_CONFIG, rdl: DEADLIFT_CONFIG,
};
