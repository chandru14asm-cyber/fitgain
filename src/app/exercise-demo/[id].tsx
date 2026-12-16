import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { LIB_BY_ID, CATEGORY_LABEL } from "@/core/library/catalog";
import { breathingOf, tempoOf } from "@/core/library/meta";
import type { MediaKind } from "@/core/media/types";
import { Badge, Button, Card, Group, ListItem, Note, Row, Screen, Segmented, T } from "@/ui/kit";
import { DemoPlayer } from "@/ui/media/DemoPlayer";

const KINDS: { key: MediaKind; label: string }[] = [
  { key: "demo", label: "Demo" },
  { key: "correct", label: "Correct" },
  { key: "mistake", label: "Mistake" },
];

/** Full demonstration screen: big player, kind and angle selection, position cues. */
export default function ExerciseDemo() {
  const { id, kind: kind0 } = useLocalSearchParams<{ id: string; kind?: string }>();
  const ex = LIB_BY_ID.get(id);
  const [kind, setKind] = useState<MediaKind>(KINDS.some((k) => k.key === kind0) ? (kind0 as MediaKind) : "demo");
  if (!ex) return <Screen><Note tone="warn">Exercise not found.</Note></Screen>;
  const first = ex.steps[0];
  const last = ex.steps[ex.steps.length - 1];
  const middle = ex.steps.slice(1, ex.steps.length - 1);
  return (
    <Screen>
      <Stack.Screen options={{ title: ex.name }} />
      <Card style={{ gap: 12 }}>
        <T v="title2">{ex.name}</T>
        <Row gap={6} wrap><Badge label={CATEGORY_LABEL[ex.category]} /><Badge label={ex.difficulty} tone="muted" /></Row>
        <Segmented<MediaKind> value={kind} options={KINDS} onChange={setKind} />
        <DemoPlayer exercise={ex} kind={kind} />
      </Card>
      {kind === "mistake" && ex.mistakeLabel && <Note tone="warn" icon="close-circle-outline">{ex.mistakeLabel}</Note>}
      <Group title="Position cues">
        <ListItem icon="flag-outline" title="Starting position" subtitle={first} />
        {middle.length > 0 && <ListItem icon="repeat-outline" title="Movement" subtitle={middle.join(" ")} />}
        <ListItem icon="checkmark-circle-outline" title="Ending position" subtitle={last} />
        <ListItem icon="speedometer-outline" title="Tempo" subtitle={tempoOf(ex)} />
        <ListItem icon="cloud-outline" title="Breathing" subtitle={breathingOf(ex)} />
      </Group>
      <Note tone="warn" icon="warning-outline">{ex.safety}</Note>
      <View style={{ gap: 8 }}>
        <Button kind="secondary" icon="information-circle-outline" title="Exercise details" onPress={() => router.push({ pathname: "/lib-exercise/[id]", params: { id: ex.id } })} />
      </View>
    </Screen>
  );
}
