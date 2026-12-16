import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { getDB } from "@/core/db";
import type { Food } from "@/core/types";
import { dayNutrients, getDayMeals, replaceItem } from "@/core/mealLog";
import { suggestReplacements } from "@/core/replacement";
import { slotFoodIds, slotTitle } from "@/core/mealSwaps";
import { formatQty } from "@/core/nutrition";
import { useLive } from "@/state/live";
import { useFoodCtx } from "@/state/foodCtx";
import { gramsFor } from "@/core/nutrition";
import { MICRO_INFO, type MicroKey } from "@/core/diet/types";

/** Iron, calcium, zinc and B12 side by side, only where both foods have a known value. */
function MicroCompare({ a, aG, b, bG }: { a: Food; aG: number; b: Food; bG: number }) {
  const keys: MicroKey[] = ["iron", "calcium", "zinc", "vitB12"];
  const parts = keys.flatMap((k) => {
    const x = a.micros?.[k], y = b.micros?.[k];
    if (x === undefined || y === undefined) return [];
    const fx = (x * aG) / 100, fy = (y * bG) / 100;
    return [`${MICRO_INFO[k].label} ${fx.toFixed(1)} → ${fy.toFixed(1)} ${MICRO_INFO[k].unit}`];
  });
  if (!parts.length) return null;
  return <T v="caption" c="text2">{parts.join(" · ")}</T>;
}
import { useTargets } from "@/state/hooks";
import { run } from "@/state/ui";
import { Badge, Button, Card, Empty, Row, Screen, Segmented, T } from "@/ui/kit";
import { FoodPicker, MacroLine } from "@/ui/food";

/** Suggests swaps; nothing changes until you tap "Use this". */
export default function Replace() {
  const { mealId, itemId } = useLocalSearchParams<{ mealId: string; itemId: string }>();
  const [tab, setTab] = useState<"suggest" | "search">("suggest");
  const d = useLive(async (db) => {
    const meal = await db.mealLogs.get(mealId);
    return meal ? { meal, day: await getDayMeals(db, meal.date), templates: await db.mealTemplates.toArray() } : null;
  }, [mealId]);
  const fc = useFoodCtx();
  const targets = useTargets(d?.meal.date ?? "2000-01-01");
  if (!d || !fc || !targets) return <Screen><T c="text2">Loading…</T></Screen>;
  const item = d.meal.items.find((i) => i.id === itemId);
  if (!item) return <Screen><T>Food not found.</T></Screen>;
  const n = dayNutrients(d.day);
  const remaining = { kcal: targets.kcal - n.kcal, protein: targets.protein - n.protein, carbs: targets.carbs - n.carbs, fat: targets.fat - n.fat, fibre: 0 };
  const orig: Food = fc.fm.get(item.foodId) ?? ({ ...fc.foods[0], id: item.foodId, name: item.name, per100: item.per100, unitGrams: { [item.unit]: item.gramsPerUnit }, baseUnit: "g" } as Food);
  // Only suggest foods that belong to this meal time (breakfast foods for breakfast, etc.).
  const pool = slotFoodIds(d.meal.slot, d.templates, fc.fm);
  // Protein foods can be swapped for any allowed protein food (chicken → eggs, fish, paneer, soya …).
  const proteinSwap = orig.tags.includes("protein") || ["eggs", "chicken", "turkey", "duck", "goat", "lamb", "beef", "pork", "fish", "prawns", "crab", "squid", "shellfish", "paneer_cheese", "soya"].includes(orig.category ?? "");
  const candidates = d.meal.slot === "extra" ? fc.foods : fc.foods.filter((f) => pool.has(f.id) || (proteinSwap && f.tags.includes("protein") && (f.kind === "dish" || f.state !== "raw")));
  const suggestions = suggestReplacements({ food: { ...orig, per100: item.per100 }, qty: item.plannedQty || item.actualQty, unit: item.unit }, candidates, fc.ctx(remaining), 8);
  const confirm = async (f: Food, q: number, u: Food["defaultUnit"]) => {
    if (await run(() => replaceItem(getDB(), mealId, itemId, f, q, u), `Replaced with ${f.name}`)) router.back();
  };
  return (
    <Screen padBottom={false}>
      <T v="title2">Replace {item.name}</T>
      <T v="sub" c="text2">Planned {formatQty(item.plannedQty, item.unit)}. Suggestions are {d.meal.slot === "extra" ? "" : `${slotTitle(d.meal.slot).toLowerCase()} foods that `}match calories and protein. Nothing changes until you choose one.</T>
      <Segmented value={tab} onChange={setTab} options={[{ key: "suggest", label: "Suggestions" }, { key: "search", label: "Search any food" }]} />
      {tab === "suggest" ? (
        suggestions.length === 0 ? <Card><Empty title="No close matches" body="Search for any food instead." /></Card> :
        suggestions.map((s) => (
          <Card key={s.food.id} style={{ gap: 6 }}>
            <T v="headline">{formatQty(s.qty, s.unit)} {s.food.name}</T>
            <MacroLine n={s.nutrients} />
            <T v="caption" c={Math.abs(s.diff.kcal) > 60 || s.diff.protein < -3 ? "warn" : "text2"}>
              {s.diff.kcal >= 0 ? "+" : ""}{Math.round(s.diff.kcal)} kcal · {s.diff.protein >= 0 ? "+" : ""}{s.diff.protein.toFixed(1)} g protein vs planned
            </T>
            <Row gap={6} wrap>
              {s.reasons.map((r) => <Badge key={r} label={r} tone={r.includes("kitchen") ? "accent" : "muted"} />)}
              {s.costInr !== null && <Badge tone="muted" label={`≈ ₹${s.costInr.toFixed(0)}${s.costDiff !== null && s.costDiff !== 0 ? ` (${s.costDiff > 0 ? "+" : "−"}₹${Math.abs(s.costDiff)})` : ""}`} />}
            </Row>
            <MicroCompare a={orig} aG={(item.plannedQty || item.actualQty) * item.gramsPerUnit} b={s.food} bG={gramsFor(s.food, s.qty, s.unit)} />
            <Button small title="Use this" onPress={() => confirm(s.food, s.qty, s.unit)} />
          </Card>
        ))
      ) : (
        <FoodPicker confirmLabel="Use this instead" onPick={confirm} />
      )}
    </Screen>
  );
}
