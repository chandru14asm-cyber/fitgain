import { router, Stack, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { CATEGORY_LABEL, LIB_BY_ID } from "@/core/library/catalog";
import { deleteDownloads, downloadExercises, equipmentAlternatives, formatBytes, missingEquipment, toggleFavourite } from "@/core/library/library";
import { EQUIPMENT_LABEL } from "@/core/equipment";
import { assetIO } from "@/services/libraryFiles";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Group, ListItem, Note, Row, Screen, T } from "@/ui/kit";
import { DemoPlayer } from "@/ui/media/DemoPlayer";
import { OfflineClips } from "@/ui/workout/OfflineClips";
import { breathingOf, tempoOf } from "@/core/library/meta";

export default function LibExercise() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ex = LIB_BY_ID.get(id);
  const d = useLive(async (db) => ({ a: await db.exerciseAssets.get(id), gear: await db.equipment.toArray() }), [id]);
  if (!ex || !d) return <Screen><Note tone="warn">Exercise not found.</Note></Screen>;
  const missing = missingEquipment(ex, d.gear);
  const alts = missing.length ? equipmentAlternatives(ex, d.gear) : [];
  return (
    <Screen>
      <Stack.Screen options={{ title: ex.name }} />
      <Card style={{ gap: 10 }}>
        <T v="title2">{ex.name}</T>
        <Row gap={6} wrap>
          <Badge label={CATEGORY_LABEL[ex.category]} /><Badge label={ex.difficulty} tone="muted" />
          {d.a?.downloaded && <Badge label={`Offline · ${formatBytes(d.a.sizeBytes)}`} />}
        </Row>
        <DemoPlayer exercise={ex} />
        <Button small kind="secondary" icon="expand-outline" title="Full demonstration screen" onPress={() => router.push({ pathname: "/exercise-demo/[id]", params: { id: ex.id } })} />
        <Row gap={8}>
          <View style={{ flex: 1 }}><Button small kind={d.a?.favourite ? "primary" : "secondary"} icon={d.a?.favourite ? "heart" : "heart-outline"} title={d.a?.favourite ? "Favourite" : "Add favourite"} onPress={() => run(() => toggleFavourite(getDB(), ex.id))} /></View>
          <View style={{ flex: 1 }}>{d.a?.downloaded
            ? <Button small kind="secondary" icon="trash-outline" title="Remove offline copy" onPress={() => run(() => deleteDownloads(getDB(), [ex.id], assetIO), "Removed from this phone")} />
            : <Button small kind="secondary" icon="download-outline" title="Save offline" onPress={() => run(async () => { const r = await downloadExercises(getDB(), [ex.id], assetIO); if (r.failed.length) throw new Error(r.failed[0].error); }, "Saved on this phone")} />}</View>
        </Row>
      </Card>
      <OfflineClips exerciseId={ex.id} />
      <Card style={{ gap: 4 }}>
        <T v="caption" c="text2">Muscles</T>
        <T v="callout">Main: {ex.primary.join(", ")}</T>
        {ex.secondary.length > 0 && <T v="callout" c="text2">Also: {ex.secondary.join(", ")}</T>}
        <T v="caption" c="text2" style={{ marginTop: 6 }}>Equipment</T>
        <T v="callout">{ex.equipment.length ? ex.equipment.map((t) => EQUIPMENT_LABEL[t]).join(", ") : "Bodyweight only"}</T>
      </Card>
      {missing.length > 0 && (
        <Note tone="warn" icon="alert-circle-outline">You don't have {missing.map((t) => EQUIPMENT_LABEL[t].toLowerCase()).join(", ")} in your equipment list.{alts.length ? ` Try instead: ${alts.map((a) => a.name).join(", ")}.` : ""}</Note>
      )}
      <Group title="Position, tempo and breathing">
        <ListItem icon="flag-outline" title="Starting position" subtitle={ex.steps[0]} />
        <ListItem icon="checkmark-circle-outline" title="Ending position" subtitle={ex.steps[ex.steps.length - 1]} />
        <ListItem icon="speedometer-outline" title="Tempo" subtitle={tempoOf(ex)} />
        <ListItem icon="cloud-outline" title="Breathing" subtitle={breathingOf(ex)} />
      </Group>
      <Group title="How to do it">{ex.steps.map((s, i) => <ListItem key={i} title={`${i + 1}. ${s}`} />)}</Group>
      {ex.correctForm && ex.correctForm.length > 0 && (
        <Group title="Correct form">{ex.correctForm.map((s, i) => <ListItem key={i} icon="checkmark-circle-outline" iconColor="#059669" title={s} />)}</Group>
      )}
      <Card style={{ gap: 8 }}>
        <T v="headline">Correct form and common mistake</T>
        <T v="sub" c="text2">Two separate demonstrations, so you can compare.</T>
        <DemoPlayer exercise={ex} kind="correct" compact hideAngles />
        <DemoPlayer exercise={ex} kind="mistake" compact hideAngles />
      </Card>
      <Group title="Common mistakes">{ex.mistakes.map((s, i) => <ListItem key={i} icon="close-circle-outline" iconColor="#D97706" title={s} />)}</Group>
      <Group title="Make it easier or harder">
        <ListItem icon="arrow-down-circle-outline" title="Easier" subtitle={ex.beginnerAlt} />
        <ListItem icon="arrow-up-circle-outline" title="Harder" subtitle={ex.advancedVar} />
      </Group>
      <Note tone="warn" icon="warning-outline">{ex.safety}</Note>
      <Button kind="secondary" icon="body-outline" title="Muscles worked (front and back)" onPress={() => router.push(`/muscles/${ex.id}` as never)} />
      <Note icon="information-circle-outline">Demonstration source: {d.a?.downloaded ? "saved copy of the " : ""}original FitGain animated diagram (side view). No filmed video is bundled. Educational guidance only, not medical or rehabilitation advice.</Note>
      {ex.planId && <Button kind="secondary" icon="barbell-outline" title="Open in my workout plan" onPress={() => router.push({ pathname: "/exercise/[id]", params: { id: ex.planId! } })} />}
    </Screen>
  );
}
