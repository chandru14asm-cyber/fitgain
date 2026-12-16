import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { deletePreset, duplicatePreset, logPreset, presetCost, presetNutrients, setPresetFlags, slotLabel, sortPresets } from "@/core/presets";
import { inr } from "@/core/planCost";
import { formatQty } from "@/core/nutrition";
import type { Food, MealPreset, PriceEntry, Recipe } from "@/core/types";
import { useLive } from "@/state/live";
import { run, runUndo } from "@/state/ui";
import { Button, Card, Empty, Note, Row, Screen, Segmented, T } from "@/ui/kit";
import { MacroLine } from "@/ui/food";
import { useColors } from "@/ui/theme";

type Tab = "favourites" | "recent" | "frequent" | "name" | "archived";

/** Saved meals you can log in one tap. */
export default function Presets() {
  const [tab, setTab] = useState<Tab>("favourites");
  const d = useLive(async (db) => {
    const [presets, foods, recipes, prices] = await Promise.all([db.mealPresets.toArray(), db.foods.toArray(), db.recipes.toArray(), db.prices.toArray()]);
    return { presets, foods: new Map(foods.map((f) => [f.id, f])), recipes: new Map(recipes.map((r) => [r.id, r])), prices: new Map(prices.map((p) => [p.foodId, p])) };
  }, []);
  if (!d) return <Screen><T c="text2">Loading…</T></Screen>;
  const list = tab === "archived" ? d.presets.filter((p) => p.archived).sort((a, b) => a.name.localeCompare(b.name)) : sortPresets(d.presets, tab);
  const empty: Record<Tab, string> = {
    favourites: "Tap the star on a preset to keep it here.", recent: "Presets you log show up here.", frequent: "Presets you log most often show up here.",
    name: "Save a meal you eat often, then log it in one tap.", archived: "Nothing archived.",
  };
  return (
    <Screen padBottom={false}>
      <Segmented<Tab> scroll value={tab} onChange={setTab} options={[{ key: "favourites", label: "★ Favourites" }, { key: "recent", label: "Recent" }, { key: "frequent", label: "Frequent" }, { key: "name", label: "All" }, { key: "archived", label: "Archived" }]} />
      <Button icon="add" title="New preset" onPress={() => router.push("/preset-edit")} />
      {list.length === 0 ? <Card><Empty icon="bookmark-outline" title="No presets here" body={empty[tab]} /></Card>
        : list.map((p) => <PresetCard key={p.id} p={p} d={d} />)}
      <Note icon="information-circle-outline">Logging a preset saves a copy of its foods and amounts with that day. Editing or deleting the preset later never changes what you already logged. You can also save any logged meal as a preset from the meal screen.</Note>
    </Screen>
  );
}

function PresetCard({ p, d }: { p: MealPreset; d: { foods: Map<string, Food>; recipes: Map<string, Recipe>; prices: Map<string, PriceEntry> } }) {
  const c = useColors();
  const db = getDB();
  const foods = d.foods;
  const n = presetNutrients(p, foods);
  const cost = presetCost(p, foods, d.recipes, d.prices);
  const more = () => Alert.alert(p.name, undefined, [
    { text: "Edit", onPress: () => router.push({ pathname: "/preset-edit", params: { id: p.id } }) },
    { text: "Duplicate", onPress: () => run(() => duplicatePreset(db, p.id), "Duplicated") },
    { text: p.archived ? "Restore from archive" : "Archive", onPress: () => run(() => setPresetFlags(db, p.id, { archived: !p.archived }), p.archived ? "Restored" : "Archived") },
    { text: "Delete", style: "destructive", onPress: () => Alert.alert("Delete preset?", "Meals you already logged with it stay in your history.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => run(() => deletePreset(db, p.id), "Deleted") }]) },
    { text: "Cancel", style: "cancel" },
  ]);
  return (
    <Card style={{ gap: 6 }}>
      <Row>
        <View style={{ flex: 1 }}>
          <T v="caption" c="text2">{slotLabel(p.slot)}{p.useCount ? ` · logged ${p.useCount}×` : ""}</T>
          <T v="headline">{p.name}</T>
        </View>
        <Pressable onPress={() => run(() => setPresetFlags(db, p.id, { favourite: !p.favourite }))} hitSlop={10} accessibilityRole="button" accessibilityLabel={p.favourite ? "Remove from favourites" : "Add to favourites"} style={{ padding: 6 }}>
          <Ionicons name={p.favourite ? "star" : "star-outline"} size={22} color={p.favourite ? c.warn : c.text3} />
        </Pressable>
        <Pressable onPress={more} hitSlop={10} accessibilityRole="button" accessibilityLabel={`More options for ${p.name}`} style={{ padding: 6 }}>
          <Ionicons name="ellipsis-horizontal" size={22} color={c.text2} />
        </Pressable>
      </Row>
      <T v="sub" c="text2">{p.items.map((i) => `${foods.get(i.foodId)?.name ?? "Missing food"} ${formatQty(i.qty, i.unit)}`).join(" · ")}</T>
      <MacroLine n={n} />
      <T v="caption" c="text3">{cost === null ? "No price data" : `≈ ${inr(cost)} per serving (from your grocery prices)`}{p.prepNotes ? ` · ${p.prepNotes}` : ""}</T>
      {!p.archived && (
        <Button small icon="checkmark-done" title="Log now" onPress={() => runUndo(() => logPreset(db, p.id), `${p.name} logged`, async (log) => { await db.mealLogs.delete(log.id); await db.mealPresets.put(p); })} />
      )}
    </Card>
  );
}
