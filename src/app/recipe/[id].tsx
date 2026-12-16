import { router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import type { MealTemplate } from "@/core/types";
import { formatQty, recipeNutrition } from "@/core/nutrition";
import { recipeCostPerServing } from "@/core/grocery";
import { formatTime12, timeToMinutes, WEEKDAYS, WEEKDAYS_SHORT } from "@/core/time";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Chip, Row, Screen, Stepper, T } from "@/ui/kit";
import { MacroLine } from "@/ui/food";
import { useColors } from "@/ui/theme";

export default function RecipeDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const d = useLive(async (db) => {
    const [r, foods, prices, templates] = await Promise.all([db.recipes.get(id), db.foods.toArray(), db.prices.toArray(), db.mealTemplates.toArray()]);
    return { r, foods: new Map(foods.map((f) => [f.id, f])), prices: new Map(prices.map((p) => [p.foodId, p])), templates };
  }, [id]);
  const [plan, setPlan] = useState(false);
  const [wd, setWd] = useState(1);
  const [mealId, setMealId] = useState("");
  const [servings, setServings] = useState(1);
  if (!d?.r) return <Screen><T c="text2">Loading…</T></Screen>;
  const r = d.r;
  const n = recipeNutrition(r, d.foods);
  const cost = recipeCostPerServing(r, d.foods, d.prices);
  const meals = d.templates.filter((t) => t.weekday === wd).sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
  const target = meals.find((m) => m.id === mealId) ?? meals[0];
  const addToGrocery = () => run(async () => {
    const db = getDB();
    const cur = ((await db.meta.get("groceryExtras"))?.value as { foodId: string; servings: number; addedAt: number }[] | undefined) ?? [];
    await db.meta.put({ key: "groceryExtras", value: [...cur, { foodId: r.foodId!, servings: 1, addedAt: Date.now() }] });
  }, "Ingredients added to this week's grocery list");

  return (
    <Screen>
      <Stack.Screen options={{ title: r.name }} />
      <Card style={{ gap: 6 }}>
        <T v="title2">{r.name}</T>
        {r.nameTa ? <T c="text2">{r.nameTa}</T> : null}
        <Row gap={6} wrap>
          <Badge tone="warn" label="Recipe estimate" />
          <Badge tone="muted" label={r.servingLabel} />
          {cost !== null && <Badge label={`≈ ₹${cost.toFixed(0)} per serving`} />}
          <Badge tone="muted" label={`${r.prepMinutes >= 120 ? `Soak ${Math.round(r.prepMinutes / 60)} h` : `Prep ${r.prepMinutes} min`} · cook ${r.cookMinutes} min`} />
        </Row>
        <View style={{ backgroundColor: c.accentSoft, borderRadius: 12, padding: 10, marginTop: 4 }}>
          <T v="sub" style={{ fontWeight: "700" }}>Per serving (≈{Math.round(n.servingGrams)} g)</T>
          <MacroLine n={n.perServing} />
        </View>
      </Card>
      <Card style={{ gap: 4 }}>
        <T v="headline">Ingredients</T>
        <T v="caption" c="text2">{r.servings} serving{r.servings === 1 ? "" : "s"} · raw {Math.round(n.rawGrams)} g → cooked {Math.round(n.cookedGrams)} g</T>
        {r.ingredients.map((i, k) => <T key={k} v="sub">• {formatQty(i.qty, i.unit)} {d.foods.get(i.foodId)?.name ?? i.foodId}{d.foods.get(i.foodId)?.state === "raw" ? " (raw)" : ""}</T>)}
      </Card>
      {r.steps.length > 0 && (
        <Card style={{ gap: 6 }}>
          <T v="headline">Steps</T>
          {r.steps.map((s, k) => <T key={k} v="sub">{k + 1}. {s}</T>)}
        </Card>
      )}
      <Row gap={8}>
        <Button kind="secondary" icon="calendar" title="Add to plan" style={{ flex: 1 }} onPress={() => setPlan(!plan)} />
        <Button kind="secondary" icon="cart" title="Add to grocery" style={{ flex: 1 }} onPress={addToGrocery} />
      </Row>
      {plan && (
        <Card style={{ gap: 10 }}>
          <T v="headline">Add to the weekly plan</T>
          <Row gap={6} wrap>{[1, 2, 3, 4, 5, 6, 0].map((x) => <Chip key={x} label={WEEKDAYS_SHORT[x]} on={x === wd} onPress={() => { setWd(x); setMealId(""); }} />)}</Row>
          <Row gap={6} wrap>{meals.map((m) => <Chip key={m.id} label={`${m.title} ${formatTime12(m.time)}`} on={m.id === target?.id} onPress={() => setMealId(m.id)} />)}</Row>
          <Stepper label="Servings" value={servings} onChange={setServings} step={0.5} min={0.5} decimals={1} />
          <Button title={`Add to every ${WEEKDAYS[wd]}`} disabled={!target || !r.foodId} onPress={async () => {
            const t: MealTemplate = { ...target!, items: [...target!.items, { foodId: r.foodId!, qty: servings, unit: "serving" }] };
            if (await run(() => getDB().mealTemplates.put(t), `Added to every ${WEEKDAYS[wd]}`)) setPlan(false);
          }} />
        </Card>
      )}
      <Button icon="flame-outline" title="Cooking mode" onPress={() => router.push({ pathname: "/cook/[id]", params: { id: r.id } })} />
      <Button kind="ghost" icon="create-outline" title={r.custom ? "Edit recipe" : "Edit ingredients / yield"} onPress={() => router.push({ pathname: "/recipe-builder", params: { id: r.id } })} />
    </Screen>
  );
}
