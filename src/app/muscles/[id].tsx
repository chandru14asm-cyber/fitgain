import { Stack, useLocalSearchParams } from "expo-router";
import { CATEGORY_LABEL, LIB_BY_ID } from "@/core/library/catalog";
import { hasNoMap, highlightFor, REGION_LABEL, type Region } from "@/core/media/muscles";
import { Card, Note, Row, Screen, T } from "@/ui/kit";
import { MuscleMap } from "@/ui/media/MuscleMap";

const names = (ms: string[]) => ms.join(", ");

/** Front and back muscle map for one library exercise. */
export default function MusclesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const ex = LIB_BY_ID.get(id);
  if (!ex) return <Screen><Note tone="warn">Exercise not found.</Note></Screen>;
  const hi = highlightFor(ex);
  const regionNames = (lvl: "primary" | "secondary") => [...new Set([...hi].filter(([, l]) => l === lvl).map(([r]) => REGION_LABEL[r as Region]))];
  return (
    <Screen>
      <Stack.Screen options={{ title: "Muscles worked" }} />
      <Card style={{ gap: 10 }}>
        <T v="title2">{ex.name}</T>
        <T v="sub" c="text2">{CATEGORY_LABEL[ex.category]}</T>
        {hasNoMap(ex)
          ? <Note icon="information-circle-outline">This exercise is about breathing or relaxation, so no muscle is highlighted on the body map.</Note>
          : <MuscleMap ex={ex} />}
      </Card>
      <Card style={{ gap: 6 }}>
        <Row gap={6}><T v="headline" style={{ color: "#16A34A" }}>Main muscles</T></Row>
        <T v="callout">{names(ex.primary)}</T>
        {regionNames("primary").length > 0 && <T v="sub" c="text2">Shown on the map: {names(regionNames("primary"))}</T>}
        {ex.secondary.length > 0 && (<>
          <T v="headline" style={{ color: "#EA580C", marginTop: 6 }}>Helping muscles</T>
          <T v="callout">{names(ex.secondary)}</T>
          {regionNames("secondary").length > 0 && <T v="sub" c="text2">Shown on the map: {names(regionNames("secondary"))}</T>}
        </>)}
      </Card>
      <Note icon="information-circle-outline">This is a simplified original drawing to show which muscles do the work. It is for learning, not medical advice. Real muscles overlap more than any diagram shows. Some regions, such as the side shoulders, appear on both views.</Note>
    </Screen>
  );
}
