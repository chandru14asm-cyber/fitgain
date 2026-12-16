import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Camera, useAsyncRunner, useCameraDevice, useCameraPermission, useFrameOutput } from "react-native-vision-camera";
import { nitroPoseExercises, type FormFeedback } from "react-native-nitro-pose-exercises";
import { poseConfidence, type FormExerciseKey } from "@/core/formAssistant";
import { FORM_CONFIGS } from "./configs";
import type { FormCameraProps } from "./types";

/**
 * Live camera + on-device pose detection (Apple Vision on iOS, ML Kit on Android).
 * Frames are analysed in memory and dropped; nothing is recorded or saved.
 */
export function FormCamera({ exercise, facing, running, onReps, onFeedback, onConfidence, onError }: FormCameraProps) {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice(facing);
  const runner = useAsyncRunner();
  const [ready, setReady] = useState(false);
  const isIOS = Platform.OS === "ios";
  const ex = useRef<FormExerciseKey>(exercise);
  ex.current = exercise;

  useEffect(() => { if (!hasPermission) void requestPermission(); }, [hasPermission, requestPermission]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await nitroPoseExercises.initialize("");
        nitroPoseExercises.loadExercise(FORM_CONFIGS[exercise]);
        nitroPoseExercises.onRepComplete = (d) => onReps(d.repNumber);
        nitroPoseExercises.onFormFeedback = (f: FormFeedback) => onFeedback(f.message, f.severity);
        nitroPoseExercises.onPoseLost = () => onConfidence("none", 0);
        if (alive) setReady(true);
      } catch (e) {
        onError((e as Error).message ?? "Pose detection is not available on this phone");
      }
    })();
    return () => { alive = false; try { nitroPoseExercises.stopSession(); nitroPoseExercises.release(); } catch { /* already released */ } };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exercise]);

  useEffect(() => {
    if (!ready) return;
    try {
      if (running) nitroPoseExercises.startSession(999, 3);
      else nitroPoseExercises.stopSession();
    } catch (e) { onError((e as Error).message); }
  }, [running, ready, onError]);

  // confidence indicator: sample the landmarks twice a second
  useEffect(() => {
    if (!ready) return;
    const id = setInterval(() => {
      try { const c = poseConfidence(nitroPoseExercises.landmarks, ex.current); onConfidence(c.level, c.score); } catch { /* not ready */ }
    }, 500);
    return () => clearInterval(id);
  }, [ready, onConfidence]);

  const frameOutput = useFrameOutput({
    pixelFormat: "rgb",
    onFrame(frame) {
      "worklet";
      const accepted = runner.runAsync(() => {
        "worklet";
        try {
          if (isIOS) nitroPoseExercises.processFrameIOS(frame);
          else nitroPoseExercises.processFrameAndroid(frame);
        } finally {
          frame.dispose();
        }
      });
      if (!accepted) frame.dispose();
    },
  });

  if (!hasPermission || !device) return <View style={StyleSheet.absoluteFill} />;
  return <Camera style={StyleSheet.absoluteFill} device={device} isActive outputs={[frameOutput]} />;
}

export const formCameraAvailable = true;
