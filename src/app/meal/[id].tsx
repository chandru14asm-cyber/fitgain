import DateTimePicker from "@react-native-community/datetimepicker";
import { router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Platform, Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import type { LogItem } from "@/core/types";
import { restoreMeal, completeMeal, deleteMeal, mealNutrients, removeItem, resetMeal, setItemActual, setItemNote, setItemStatus, skipMeal, updateMealMeta } from "@/core/mealLog";
import { formatQty, logItemNutrients, logItemPlanned, UNIT_LABEL } from "@/core/nutrition";
import { formatTime12, hmToLocalDate, localHM } from "@/core/time";
import { useLive } from "@/state/live";
import { useT } from "@/state/i18n";
import { run, runUndo } from "@/state/ui";
import { Button, Card, Chip, Input, Note, Row, Screen, Stepper, T } from "@/ui/kit";
import { MacroLine, stepFor } from "@/ui/food";
import { isConsumed } from "@/ui/nutrition/MealCard";
import { useColors } from "@/ui/theme";

export default function MealScreen() {
  const { id, item, confirm } = useLocalSearchParams<{ id: string; item?: string; confirm?: string }>();
  const c = useColors();
  const { t, lang } = useT();
  const meal = useLive((db) => db.mealLogs.get(id), [id]);
  const [open, setOpen] = useState<string | null>(item ?? null);
  const [notes, setNotes] = useState<string | null>(null);
  const [timePicker, setTimePicker] = useState(false);
  useEffect(() => { if (item) setOpen(item); }, [item]);

  if (meal === undefined) return <Screen><T c="text2">Loading…</T></Screen>;
  if (!meal) return <Screen><Note tone="warn">This meal no longer exists.</Note></Screen>;
  const db = getDB();
  const eaten = mealNutrients(meal);

  return (
    <Screen padBottom={false}>
      <Stack.Screen options={{ title: meal.title }} />
      {confirm === "1" && meal.status === "upcoming" && (
        <Card style={{ gap: 10, borderColor: c.accent }}>
          <T v="headline">Did you have {meal.title.toLowerCase()} as planned?</T>
          <T v="sub" c="text2">Nothing is logged until you choose. If you ate different amounts, tap the foods below instead.</T>
          <Button title="Yes, log as planned" icon="checkmark-done" onPress={async () => { const snap = meal; await runUndo(() => completeMeal(db, meal.id), `${meal.title} saved`, () => restoreMeal(db, snap)); router.setParams({ confirm: undefined }); }} />
          <Button kind="secondary" title="Not yet" onPress={() => router.setParams({ confirm: undefined })} />
        </Card>
      )}
      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <T v="title2">{meal.title}</T>
          <Pressable onPress={() => setTimePicker((v) => !v)} accessibilityRole="button" accessibilityLabel={`Time ${formatTime12(meal.time)}. Change time`}>
            <Row gap={4}><Ionicons name="time-outline" size={16} color={c.accent} /><T v="callout" c="accent">{formatTime12(meal.time)}</T></Row>
          </Pressable>
        </Row>
        {timePicker && (
          <DateTimePicker value={hmToLocalDate(meal.time)} mode="time" display={Platform.OS === "ios" ? "spinner" : "default"} minuteInterval={5}
            onChange={(e, d) => { if (Platform.OS !== "ios") setTimePicker(false); if (d && e.type === "set") run(() => updateMealMeta(db, meal.id, { time: localHM(d) })); }} />
        )}
        <T v="caption" c="text2">Eaten so far</T>
        <MacroLine n={eaten} />
        <T v="caption" c="text3">Changes here only affect {meal.date}. To change every week, edit the weekly plan.</T>
      </Card>

      {meal.items.map((i) => <ItemEditor key={i.id} mealId={meal.id} item={i} open={open === i.id} onToggle={() => setOpen(open === i.id ? null : i.id)} lang={lang} />)}

      {meal.source === "plan" && <Button kind="secondary" icon="swap-horizontal" title={`Swap whole meal (${meal.title.toLowerCase()} options only)`} onPress={() => router.push({ pathname: "/meal-swap", params: { mealId: meal.id } })} />}
      <Button kind="secondary" icon="add" title="Add a food to this meal" onPress={() => router.push({ pathname: "/add-food", params: { mealId: meal.id } })} />
      <Card style={{ gap: 10 }}>
        <Input label="Meal notes" multiline value={notes ?? meal.notes} onChangeText={setNotes} placeholder="e.g. ate at office, less oil" />
        {notes !== null && notes !== meal.notes && <Button small title="Save notes" onPress={async () => { await run(() => updateMealMeta(db, meal.id, { notes: notes.trim() }), "Saved"); setNotes(null); }} />}
      </Card>
      <Row gap={8} wrap>
        <Button title={t("markDone")} icon="checkmark-done" style={{ flexGrow: 1 }} onPress={() => run(() => completeMeal(db, meal.id), "Logged as planned")} />
        <Button kind="secondary" title="Skip meal" icon="play-skip-forward" style={{ flexGrow: 1 }} onPress={() => run(() => skipMeal(db, meal.id), "Meal skipped")} />
      </Row>
      <Button kind="ghost" icon="bookmark-outline" title="Save as a preset" onPress={() => router.push({ pathname: "/preset-edit", params: { fromMeal: meal.id } })} />
      <Button kind="ghost" icon="refresh" title="Reset to plan (undo logging)" onPress={() => run(() => resetMeal(db, meal.id), "Reset to plan")} />
      {meal.source === "extra" && (
        <Button kind="danger" icon="trash" title="Delete this extra meal" onPress={() => Alert.alert("Delete extra meal?", "This removes it from your log.", [
          { text: "Cancel", style: "cancel" },
          { text: "Delete", style: "destructive", onPress: async () => { if (await run(() => deleteMeal(db, meal.id), "Deleted")) router.back(); } },
        ])} />
      )}
      <View style={{ height: 40 }} />
    </Screen>
  );
}

function ItemEditor({ mealId, item: i, open, onToggle, lang }: { mealId: string; item: LogItem; open: boolean; onToggle: () => void; lang: string }) {
  const c = useColors();
  const db = getDB();
  const consumed = isConsumed(i);
  const [qty, setQty] = useState(i.status === "planned" ? i.plannedQty : i.actualQty);
  const [note, setNote] = useState(i.note);
  useEffect(() => { setQty(i.status === "planned" ? i.plannedQty : i.actualQty); setNote(i.note); }, [i.status, i.actualQty, i.plannedQty, i.note]);
  const preview = logItemNutrients({ ...i, actualQty: Number.isFinite(qty) ? qty : 0, status: "eaten" });
  const n = consumed ? logItemNutrients(i) : logItemPlanned(i);
  return (
    <Card pad={false}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${i.name}, ${i.status}`} style={{ padding: 14 }}>
        <Row gap={10}>
          <Ionicons name={consumed ? "checkmark-circle" : i.status === "skipped" ? "close-circle" : "ellipse-outline"} size={24} color={consumed ? c.accent : i.status === "skipped" ? c.danger : c.text3} />
          <View style={{ flex: 1 }}>
            <T v="callout" style={{ fontWeight: "600" }}>{lang === "ta" && i.nameTa ? i.nameTa : i.name}</T>
            <T v="caption" c="text2">{i.plannedQty > 0 ? `Plan ${formatQty(i.plannedQty, i.unit)}` : "Added"}{consumed ? ` · ate ${formatQty(i.actualQty, i.unit)}` : ""}{i.replacedFrom ? ` · instead of ${i.replacedFrom}` : ""}</T>
            <MacroLine n={n} muted={!consumed} />
          </View>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={c.text3} />
        </Row>
      </Pressable>
      {open && (
        <View style={{ padding: 14, paddingTop: 0, gap: 12 }}>
          <T v="caption" c="text2">{Math.round(i.gramsPerUnit)} {i.unit === "ml" ? "ml" : "g"} per {UNIT_LABEL[i.unit]}. Less than planned counts as partly eaten; 0 counts as skipped.</T>
          <Stepper label={`Amount eaten (${UNIT_LABEL[i.unit]})`} value={qty} onChange={setQty} step={stepFor(i.unit)} decimals={i.unit === "g" || i.unit === "ml" ? 0 : 2} />
          {i.plannedQty > 0 && (
            <Row gap={6}>{[0.25, 0.5, 0.75, 1].map((f) => <Chip key={f} label={`${f * 100}%`} on={Math.abs(qty - i.plannedQty * f) < 1e-6} onPress={() => setQty(+(i.plannedQty * f).toFixed(2))} />)}</Row>
          )}
          <View style={{ backgroundColor: c.cardAlt, borderRadius: 12, padding: 10 }}><MacroLine n={preview} /></View>
          <Button title="Save amount eaten" icon="checkmark" onPress={() => run(() => setItemActual(db, mealId, i.id, qty), "Updated")} />
          <Row gap={8}>
            <Button small kind="secondary" title="Replace" icon="swap-horizontal" style={{ flex: 1 }} onPress={() => router.push({ pathname: "/replace", params: { mealId, itemId: i.id } })} />
            <Button small kind="secondary" title="Skip" icon="close" style={{ flex: 1 }} onPress={() => run(() => setItemStatus(db, mealId, i.id, "skipped"))} />
            <Button small kind="ghost" title="Undo" icon="arrow-undo" style={{ flex: 1 }} onPress={() => run(() => setItemStatus(db, mealId, i.id, "planned"))} />
          </Row>
          <Input label="Note for this food" value={note} onChangeText={setNote} placeholder="optional" onEndEditing={() => note !== i.note && run(() => setItemNote(db, mealId, i.id, note.trim()))} />
          {i.plannedQty === 0 && <Button small kind="danger" title="Remove this food" icon="trash" onPress={() => run(() => removeItem(db, mealId, i.id), "Removed")} />}
        </View>
      )}
    </Card>
  );
}
