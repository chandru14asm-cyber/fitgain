import type { Confidence, FormExerciseKey } from "@/core/formAssistant";

export interface FormCameraProps {
  exercise: FormExerciseKey;
  facing: "front" | "back";
  running: boolean;
  onReps: (n: number) => void;
  onFeedback: (message: string, severity: "info" | "warning" | "error") => void;
  onConfidence: (level: Confidence, score: number) => void;
  onError: (message: string) => void;
}
