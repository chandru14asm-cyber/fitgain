import { router, Stack, useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { availableUnits, gramsPerUnit, UNIT_LABEL } from "@/core/nutrition";
import { useLive } from "@/state/live";
import { Badge, Button, Card, Row, Screen, T } from "@/ui/kit";
import { SourceBadge } from "@/ui/food";
import { useColors } from "@/ui/theme";

export default function FoodDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const food = useLive((db) => db.foods.get(id), [id]);
  const price = useLive((db) => db.prices.get(id), [id]);
  if (!food) return <Screen><T c="text2">Loading…</T></Screen>;
  const units = availableUnits(food);
  return (
    <Screen>
      <Stack.Screen options={{ title: food.name }} />
      <Card style={{ gap: 6 }}>
        <T v="title2">{food.name}</T>
        {food.nameTa ? <T c="text2">{food.nameTa}</T> : null}
        <Row gap={6} wrap>
          <SourceBadge food={food} />
          <Badge tone="muted" label={food.kind === "dish" ? "Dish" : "Ingredient"} />
          <Badge tone="muted" label={food.state === "raw" ? "Raw weight" : food.state === "ready" ? "As eaten" : "Cooked weight"} />
          {food.containsEgg && <Badge tone="muted" label="Contains egg" />}
        </Row>
      </Card>
      <Card style={{ gap: 4 }}>
        <T v="headline">Per serving unit</T>
        <Row style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: c.border }}>
          {["Unit", "kcal", "Protein", "Carbs", "Fat", "Fibre"].map((h, i) => <T key={h} v="caption" c="text2" style={{ flex: i === 0 ? 1.6 : 1, fontWeight: "700" }}>{h}</T>)}
        </Row>
        {units.map((u) => {
          const g = u === food.baseUnit ? 100 : (gramsPerUnit(food, u) ?? 0);
          const label = u === food.baseUnit ? `100 ${u}` : `1 ${UNIT_LABEL[u]} (${Math.round(g)} ${food.baseUnit})`;
          const v = (x: number) => (x * g) / 100;
          return (
            <Row key={u} style={{ paddingVertical: 6 }}>
              <T v="caption" style={{ flex: 1.6 }}>{label}</T>
              <T v="caption" style={{ flex: 1 }}>{Math.round(v(food.per100.kcal))}</T>
              <T v="caption" style={{ flex: 1 }}>{v(food.per100.protein).toFixed(1)}</T>
              <T v="caption" style={{ flex: 1 }}>{v(food.per100.carbs).toFixed(1)}</T>
              <T v="caption" style={{ flex: 1 }}>{v(food.per100.fat).toFixed(1)}</T>
              <T v="caption" style={{ flex: 1 }}>{v(food.per100.fibre).toFixed(1)}</T>
            </Row>
          );
        })}
        {food.cookedYield ? <T v="caption" c="text2" style={{ marginTop: 6 }}>Cooking: 100 g raw becomes about {Math.round(food.cookedYield * 100)} g cooked.</T> : null}
      </Card>
      <Card style={{ gap: 4 }}>
        <T v="headline">Source</T>
        <T v="sub" c="text2" selectable>{food.source}</T>
        {food.notes ? <T v="sub" c="text2">{food.notes}</T> : null}
        {price && <T v="sub" c="text2">Price: ₹{price.price} per {price.per}{price.estimated ? " (starting estimate, edit in Grocery)" : ""}</T>}
      </Card>
      <View style={{ gap: 8 }}>
        {food.recipeId && <Button kind="secondary" icon="book" title="Open recipe" onPress={() => router.push({ pathname: "/recipe/[id]", params: { id: food.recipeId! } })} />}
        {!food.recipeId && <Button kind="secondary" icon="create-outline" title={food.custom ? "Edit food" : "Edit values (e.g. to match your brand)"} onPress={() => router.push({ pathname: "/custom-food", params: { id: food.id } })} />}
      </View>
    </Screen>
  );
}
