import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { itemsFromMeal, presetNutrients, savePreset, slotLabel } from "@/core/presets";
import { formatQty } from "@/core/nutrition";
import { MEAL_SLOTS, type Food, type MealSlot, type PlanItem } from "@/core/types";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Button, Card, IconButton, Input, Row, Screen, Segmented, T } from "@/ui/kit";
import { FoodPicker, MacroLine } from "@/ui/food";

/** Create or edit a meal preset. `fromMeal` pre-fills it from a logged meal. */
export default function PresetEdit() {
  const { id, fromMeal } = useLocalSearchParams<{ id?: string; fromMeal?: string }>();
  const db = getDB();
  const foods = useLive(async (d) => new Map((await d.foods.toArray()).map((f) => [f.id, f])), []);
  const [name, setName] = useState("");
  const [slot, setSlot] = useState<MealSlot>("breakfast");
  const [items, setItems] = useState<PlanItem[]>([]);
  const [prep, setPrep] = useState("");
  const [picking, setPicking] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      if (id) {
        const p = await db.mealPresets.get(id);
        if (p) { setName(p.name); setSlot(p.slot); setItems(p.items); setPrep(p.prepNotes); }
      } else if (fromMeal) {
        const m = await db.mealLogs.get(fromMeal);
        if (m) { setName(m.title); setSlot(m.slot); setItems(itemsFromMeal(m)); }
      }
      setLoaded(true);
    })();
  }, [id, fromMeal, db]);

  if (!foods || !loaded) return <Screen><T c="text2">Loading…</T></Screen>;
  const n = presetNutrients({ items }, foods);
  return (
    <Screen padBottom={false}>
      <Card style={{ gap: 10 }}>
        <Input label="Preset name" value={name} onChangeText={setName} placeholder="e.g. Peanut banana shake" maxLength={60} />
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>Meal time</T>
        <Segmented<MealSlot> scroll value={slot} onChange={setSlot} options={MEAL_SLOTS.map((s) => ({ key: s, label: slotLabel(s) }))} />
        <Input label="Cooking needs (optional)" value={prep} onChangeText={setPrep} placeholder="e.g. soak chana overnight, pressure cooker" maxLength={300} />
      </Card>
      <Card style={{ gap: 6 }}>
        <T v="headline">Foods</T>
        {items.length === 0 && <T v="sub" c="text2">No foods yet.</T>}
        {items.map((it, k) => (
          <Row key={k}>
            <T style={{ flex: 1 }} numberOfLines={1}>{foods.get(it.foodId)?.name ?? "Missing food"}</T>
            <T c="text2">{formatQty(it.qty, it.unit)}</T>
            <IconButton icon="trash-outline" label={`Remove ${foods.get(it.foodId)?.name ?? "food"}`} onPress={() => setItems(items.filter((_, j) => j !== k))} />
          </Row>
        ))}
        {items.length > 0 && <MacroLine n={n} />}
      </Card>
      {picking
        ? <FoodPicker confirmLabel="Add to preset" onPick={(f: Food, qty, unit) => { setItems([...items, { foodId: f.id, qty, unit }]); setPicking(false); }} />
        : (
          <View style={{ gap: 8 }}>
            <Button kind="secondary" icon="add" title="Add a food" onPress={() => setPicking(true)} />
            <Button title={id ? "Save changes" : "Save preset"} icon="checkmark" onPress={async () => {
              const ok = await run(() => savePreset(db, { id, name, slot, items, prepNotes: prep.trim() }), id ? "Preset updated" : "Preset saved");
              if (ok) router.back();
            }} />
            {id && <T v="caption" c="text2">Changes apply the next time you log this preset. Meals already logged keep what they had.</T>}
          </View>
        )}
    </Screen>
  );
}
