import { View } from "react-native";
import type { Exercise } from "@/core/types";
import { Badge, Note, Row, T } from "../kit";

export function ExerciseGuide({ e }: { e: Exercise }) {
  return (
    <View style={{ gap: 8 }}>
      <Row gap={6} wrap>{e.muscles.map((m) => <Badge key={m} label={m} />)}</Row>
      <T v="sub" c="text2">Equipment: {e.equipment}</T>
      {e.steps.map((s, i) => <T key={i} v="sub">{i + 1}. {s}</T>)}
      {e.cues.length > 0 && <T v="sub" c="text2">Cues: {e.cues.join(" · ")}</T>}
      {e.progressions.length > 0 && <T v="sub" c="text2">Harder versions: {e.progressions.join(" → ")}</T>}
      <Note tone="warn" icon="warning-outline">Stop if you feel sharp or joint pain. Muscle effort is normal; pain is not. Use an alternative instead of training through it.</Note>
    </View>
  );
}
