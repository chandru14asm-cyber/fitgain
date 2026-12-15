import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { recipeNutrition } from "@/core/nutrition";
import { recipeCostPerServing } from "@/core/grocery";
import { useLive } from "@/state/live";
import { Badge, Button, Card, Empty, Row, Screen, Segmented, T } from "@/ui/kit";
import { MacroLine } from "@/ui/food";
import { useColors } from "@/ui/theme";

export default function Recipes() {
  const c = useColors();
  const [tab, setTab] = useState<"collection" | "all" | "mine">("collection");
  const d = useLive(async (db) => {
    const [recipes, foods, prices] = await Promise.all([db.recipes.toArray(), db.foods.toArray(), db.prices.toArray()]);
    return { recipes, foods: new Map(foods.map((f) => [f.id, f])), prices: new Map(prices.map((p) => [p.foodId, p])) };
  }, []);
  if (!d) return <Screen><T c="text2">Loading…</T></Screen>;
  const list = d.recipes.filter((r) => (tab === "collection" ? r.inCollection : tab === "mine" ? r.custom : true)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Screen>
      <Segmented value={tab} onChange={setTab} options={[{ key: "collection", label: "Weight gain" }, { key: "all", label: "All dishes" }, { key: "mine", label: "Mine" }]} />
      <Button icon="construct-outline" kind="secondary" title="Recipe builder & calculator" onPress={() => router.push("/recipe-builder")} />
      {list.length === 0 && <Card><Empty icon="book-outline" title="No recipes yet" body="Use the recipe builder to create one." /></Card>}
      {list.map((r) => {
        const n = recipeNutrition(r, d.foods);
        const cost = recipeCostPerServing(r, d.foods, d.prices);
        return (
          <Card key={r.id} onPress={() => router.push({ pathname: "/recipe/[id]", params: { id: r.id } })} style={{ gap: 4 }} accessibilityLabel={r.name}>
            <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
              <View style={{ flex: 1 }}>
                <T v="headline">{r.name}</T>
                {r.nameTa ? <T v="caption" c="text2">{r.nameTa}</T> : null}
              </View>
              {cost !== null && <Badge label={`≈ ₹${cost.toFixed(0)}/serving`} />}
            </Row>
            <T v="caption" c="text2">{r.servingLabel}</T>
            <MacroLine n={n.perServing} />
            <Row gap={4}><Ionicons name="time-outline" size={12} color={c.text3} /><T v="caption" c="text3">{r.prepMinutes >= 120 ? "soak ahead + " : r.prepMinutes ? `${r.prepMinutes} min prep + ` : ""}{r.cookMinutes} min cooking</T></Row>
          </Card>
        );
      })}
      <T v="caption" c="text2">Nutrition is calculated from IFCT 2017 ingredient values, oil and cooked yield, so it's an estimate. Cost uses your grocery prices.</T>
    </Screen>
  );
}
