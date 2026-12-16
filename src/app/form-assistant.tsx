import { router } from "expo-router";
import { useCallback, useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getDB } from "@/core/db";
import { CONFIDENCE_TEXT, correctedReps, FORM_DISCLAIMER, FORM_EXERCISES, type Confidence, type FormExerciseKey } from "@/core/formAssistant";
import { useLive } from "@/state/live";
import { Badge, Button, Card, Chip, IconButton, Note, Row, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";
import { FormCamera, formCameraAvailable } from "@/features/form/FormCamera";

/** Experimental: count reps and give simple form tips with on-device pose detection. Nothing is recorded. */
export default function FormAssistant() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const accepted = useLive(async (db) => (await db.meta.get("formDisclaimer"))?.value === true, []);
  const [ex, setEx] = useState<FormExerciseKey>("squat");
  const [facing, setFacing] = useState<"front" | "back">("front");
  const [running, setRunning] = useState(false);
  const [detected, setDetected] = useState(0);
  const [adj, setAdj] = useState(0);
  const [tip, setTip] = useState<{ m: string; s: string } | null>(null);
  const [conf, setConf] = useState<{ level: Confidence; score: number }>({ level: "none", score: 0 });
  const [err, setErr] = useState<string | null>(null);
  const onReps = useCallback((n: number) => setDetected(n), []);
  const onFeedback = useCallback((m: string, s: string) => setTip({ m, s }), []);
  const onConfidence = useCallback((level: Confidence, score: number) => setConf({ level, score }), []);
  const onError = useCallback((m: string) => { setErr(m); setRunning(false); }, []);
  const info = FORM_EXERCISES.find((e) => e.key === ex)!;
  const reset = () => { setDetected(0); setAdj(0); setTip(null); };

  if (accepted === undefined) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  if (!accepted) {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg, padding: 16, paddingTop: insets.top + 12, gap: 12 }}>
        <Row><IconButton icon="close" label="Close" onPress={() => router.back()} /><T v="headline" style={{ flex: 1, textAlign: "center" }}>Form assistant</T><View style={{ width: 40 }} /></Row>
        <Card style={{ gap: 10 }}>
          <Badge tone="warn" label="Experimental" />
          <T>{FORM_DISCLAIMER}</T>
          <T v="sub" c="text2">Works for squats, push-ups, bicep curls, shoulder presses, dumbbell rows and Romanian deadlifts. Pose detection runs on the phone (Apple Vision on iPhone, Google ML Kit on Android).</T>
          <Button title="I understand" icon="checkmark" onPress={() => getDB().meta.put({ key: "formDisclaimer", value: true })} />
        </Card>
      </View>
    );
  }

  const reps = correctedReps(detected, adj);
  const confTone = conf.level === "high" ? "accent" : conf.level === "medium" ? "muted" : "warn";
  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <View style={{ flex: 1 }}>
        <FormCamera exercise={ex} facing={facing} running={running && !err} onReps={onReps} onFeedback={onFeedback} onConfidence={onConfidence} onError={onError} />
        <Row style={{ position: "absolute", top: insets.top + 6, left: 12, right: 12 }}>
          <IconButton icon="close" label="Close form assistant" color="#fff" bg="rgba(0,0,0,0.45)" onPress={() => router.back()} />
          <View style={{ flex: 1 }} />
          <IconButton icon="camera-reverse-outline" label="Switch camera" color="#fff" bg="rgba(0,0,0,0.45)" onPress={() => { setFacing(facing === "front" ? "back" : "front"); }} />
        </Row>
        <View style={{ position: "absolute", top: insets.top + 60, alignSelf: "center", alignItems: "center", backgroundColor: "rgba(0,0,0,0.45)", borderRadius: 16, paddingHorizontal: 18, paddingVertical: 8 }}>
          <T v="bigNum" c="#fff">{reps}</T>
          <T v="caption" c="#fff">reps{adj !== 0 ? ` (detected ${detected}, corrected ${adj > 0 ? "+" : ""}${adj})` : ""}</T>
        </View>
      </View>
      <View style={{ backgroundColor: c.bg, padding: 14, paddingBottom: insets.bottom + 12, gap: 10 }}>
        <Row wrap gap={6}>{FORM_EXERCISES.map((e) => <Chip key={e.key} label={e.label} on={e.key === ex} onPress={() => { setRunning(false); reset(); setEx(e.key); }} />)}</Row>
        <T v="caption" c="text2">{info.camera}.{info.note ? ` ${info.note}` : ""}</T>
        <Row gap={8}>
          <Badge tone={confTone} label={`Confidence: ${conf.level}`} />
          <T v="caption" c="text2" style={{ flex: 1 }}>{CONFIDENCE_TEXT[conf.level]}</T>
        </Row>
        {tip && <Note tone={tip.s === "error" ? "danger" : "warn"} icon="body-outline">{tip.m}</Note>}
        {err && <Note tone="danger" icon="alert-circle-outline">{err}</Note>}
        <Row gap={8}>
          <Button kind="secondary" icon="remove" title="Rep" accessibilityLabel="Remove one rep" style={{ flex: 1 }} onPress={() => setAdj(adj - 1)} disabled={reps === 0} />
          <Button icon={running ? "stop" : "play"} title={running ? "Stop" : "Start (3 s)"} style={{ flex: 2 }} disabled={!formCameraAvailable} onPress={() => { if (!running) reset(); setRunning(!running); }} />
          <Button kind="secondary" icon="add" title="Rep" accessibilityLabel="Add one rep" style={{ flex: 1 }} onPress={() => setAdj(adj + 1)} />
        </Row>
        <T v="caption" c="text3">Experimental, not validated. Nothing is recorded. Stop if anything hurts.</T>
      </View>
    </View>
  );
}
