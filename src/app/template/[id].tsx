import DateTimePicker from "@react-native-community/datetimepicker";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, View } from "react-native";
import { getDB } from "@/core/db";
import type { MealTemplate } from "@/core/types";
import { formatQty, nutrientsFor, UNIT_LABEL } from "@/core/nutrition";
import { hmToLocalDate, localHM, WEEKDAYS } from "@/core/time";
import { useLive } from "@/state/live";
import { useFoodMap } from "@/state/hooks";
import { run } from "@/state/ui";
import { Button, Card, IconButton, Input, Row, Screen, Stepper, T } from "@/ui/kit";
import { FoodPicker, MacroLine, stepFor } from "@/ui/food";

export default function TemplateEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const tpl = useLive((db) => db.mealTemplates.get(id), [id]);
  const foods = useFoodMap();
  const [draft, setDraft] = useState<MealTemplate | null>(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (tpl && !draft) setDraft(tpl); }, [tpl, draft]);
  if (!draft || !foods) return <Screen><T c="text2">Loading…</T></Screen>;
  const dirty = JSON.stringify(draft) !== JSON.stringify(tpl);
  const save = async () => {
    if (!draft.title.trim()) return run(async () => { throw new Error("Give the meal a name"); });
    if (await run(() => getDB().mealTemplates.put({ ...draft, title: draft.title.trim() }), "Weekly plan updated")) router.back();
  };
  return (
    <Screen padBottom={false}>
      <T v="sub" c="text2">Every {WEEKDAYS[draft.weekday]} from now on. Past days keep what you logged.</T>
      <Card style={{ gap: 12 }}>
        <Input label="Meal name" value={draft.title} onChangeText={(title) => setDraft({ ...draft, title })} />
        <Row style={{ justifyContent: "space-between" }}>
          <T v="sub" c="text2" style={{ fontWeight: "600" }}>Time</T>
          <DateTimePicker value={hmToLocalDate(draft.time)} mode="time" display={Platform.OS === "ios" ? "compact" : "default"} minuteInterval={5}
            onChange={(_, d) => d && setDraft({ ...draft, time: localHM(d) })} />
        </Row>
      </Card>
      {draft.items.map((it, idx) => {
        const f = foods.get(it.foodId);
        let n = null;
        try { n = f ? nutrientsFor(f, it.qty, it.unit) : null; } catch { n = null; }
        return (
          <Card key={idx} style={{ gap: 8 }}>
            <Row>
              <View style={{ flex: 1 }}>
                <T v="callout" style={{ fontWeight: "600" }}>{f?.name ?? `Missing food (${it.foodId})`}</T>
                <T v="caption" c="text2">{formatQty(it.qty, it.unit)}</T>
              </View>
              <IconButton icon="trash-outline" label={`Remove ${f?.name ?? "food"}`} onPress={() => setDraft({ ...draft, items: draft.items.filter((_, i) => i !== idx) })} />
            </Row>
            <Stepper label={`Serving (${UNIT_LABEL[it.unit]})`} value={it.qty} step={stepFor(it.unit)} min={stepFor(it.unit)} decimals={it.unit === "g" || it.unit === "ml" ? 0 : 2}
              onChange={(q) => setDraft({ ...draft, items: draft.items.map((x, i) => (i === idx ? { ...x, qty: q } : x)) })} />
            {n && <MacroLine n={n} />}
          </Card>
        );
      })}
      {adding ? (
        <Card><FoodPicker confirmLabel="Add to this meal" onPick={(f, q, u) => { setDraft({ ...draft, items: [...draft.items, { foodId: f.id, qty: q, unit: u }] }); setAdding(false); }} /></Card>
      ) : (
        <Button kind="secondary" icon="add" title="Add a food" onPress={() => setAdding(true)} />
      )}
      <Button title="Save for every week" icon="checkmark" disabled={!dirty} onPress={save} />
      <Button kind="danger" icon="trash" title="Remove this meal from the plan" onPress={() => Alert.alert(`Remove ${draft.title}?`, `It will no longer be planned on ${WEEKDAYS[draft.weekday]}s. Past days keep their log.`, [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: async () => { if (await run(() => getDB().mealTemplates.delete(draft.id), "Removed from plan")) router.back(); } },
      ])} />
      <View style={{ height: 40 }} />
    </Screen>
  );
}
