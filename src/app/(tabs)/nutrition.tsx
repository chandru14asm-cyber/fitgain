import { Ionicons } from "@expo/vector-icons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { router } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, ScrollView, View } from "react-native";
import { getDB } from "@/core/db";
import { dayNutrients, getDayMeals, isMaterialized, materializeDay, previewDay } from "@/core/mealLog";
import { addDays, formatDay, keyToLocalDate, localKey, weekday, weekStart, WEEKDAYS_SHORT } from "@/core/time";
import { useLive } from "@/state/live";
import { useClock, useTargets } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { Button, Card, Chip, IconButton, MacroBar, Note, Row, Screen, T } from "@/ui/kit";
import { MealCard } from "@/ui/nutrition/MealCard";
import { useColors } from "@/ui/theme";

export default function Nutrition() {
  const c = useColors();
  const { today } = useClock();
  const { t } = useT();
  const [date, setDate] = useState(today);
  const [picker, setPicker] = useState(false);
  const targets = useTargets(date);
  const state = useLive(async (db) => {
    const mat = await isMaterialized(db, date);
    const logged = await getDayMeals(db, date);
    if (mat || logged.length || date === today) return { mode: "log" as const, meals: logged };
    return { mode: date > today ? ("future" as const) : ("past" as const), meals: await previewDay(db, date) };
  }, [date, today]);

  const ws = weekStart(date);
  const week = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const label = date === today ? t("today") : date === addDays(today, -1) ? "Yesterday" : date === addDays(today, 1) ? "Tomorrow" : formatDay(date, { weekday: "long", day: "numeric", month: "short" });
  const n = dayNutrients(state?.mode === "log" ? state.meals : []);

  return (
    <Screen title={t("nutrition")} right={<IconButton icon="calendar-outline" label="Choose date" onPress={() => setPicker(true)} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        <Chip icon="sparkles" label={t("whatToEat")} on onPress={() => router.push("/eat-now")} />
        <Chip icon="options-outline" label="Food preferences" onPress={() => router.push("/food-preferences")} />
        <Chip icon="star" label="Presets & favourites" onPress={() => router.push("/presets")} />
        <Chip icon="time-outline" label="Prep calendar" onPress={() => router.push("/meal-prep")} />
        <Chip icon="swap-horizontal" label="Meal swaps" onPress={() => router.push("/meal-swaps")} />
        <Chip icon="calendar" label="Weekly plan" onPress={() => router.push("/weekly-plan")} />
        <Chip icon="search" label="Foods" onPress={() => router.push("/foods")} />
        <Chip icon="book" label={t("recipes")} onPress={() => router.push("/recipes")} />
      </ScrollView>

      <Card pad={false} style={{ paddingVertical: 10 }}>
        <Row style={{ justifyContent: "space-between", paddingHorizontal: 6 }}>
          <IconButton icon="chevron-back" label="Previous week" onPress={() => setDate(addDays(date, -7))} />
          <View style={{ alignItems: "center" }}>
            <T v="headline">{label}</T>
            <T v="caption" c="text2">Week of {formatDay(ws, { day: "numeric", month: "short" })}</T>
          </View>
          <IconButton icon="chevron-forward" label="Next week" onPress={() => setDate(addDays(date, 7))} />
        </Row>
        <Row gap={4} style={{ paddingHorizontal: 10, marginTop: 6 }}>
          {week.map((d) => {
            const on = d === date;
            return (
              <Pressable key={d} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={formatDay(d, { weekday: "long", day: "numeric", month: "long" })}
                onPress={() => setDate(d)}
                style={{ flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 12, backgroundColor: on ? c.accent : "transparent" }}>
                <T v="caption" c={on ? c.onAccent : "text2"}>{WEEKDAYS_SHORT[weekday(d)]}</T>
                <T v="headline" c={on ? c.onAccent : d === today ? "accent" : "text"}>{Number(d.slice(8))}</T>
              </Pressable>
            );
          })}
        </Row>
      </Card>
      {picker && (
        <Card>
          <DateTimePicker value={keyToLocalDate(date)} mode="date" display={Platform.OS === "ios" ? "inline" : "default"} accentColor={c.accent} themeVariant={c.bg === "#000000" ? "dark" : "light"}
            onChange={(e, d) => { setPicker(false); if (d && e.type === "set") setDate(localKey(d)); }} />
        </Card>
      )}

      {state && targets && state.mode === "log" && (
        <Card style={{ gap: 10 }}>
          <Row gap={14}>
            <MacroBar label={t("calories")} value={n.kcal} max={targets.kcal} unit="kcal" />
            <MacroBar label={t("protein")} value={n.protein} max={targets.protein} color={c.protein} />
          </Row>
          <Row gap={14}>
            <MacroBar label={t("carbs")} value={n.carbs} max={targets.carbs} color={c.carbs} />
            <MacroBar label={t("fat")} value={n.fat} max={targets.fat} color={c.fat} />
          </Row>
          <T v="caption" c="text2">Fibre {Math.round(n.fibre)} g (target {targets.fibreMin}–{targets.fibreMax} g) · consumed only, planned food isn't counted</T>
        </Card>
      )}
      {state?.mode === "past" && (
        <Card style={{ gap: 10 }}>
          <T v="sub">Nothing was logged for this day. The planned meals below are for reference and don't count as eaten.</T>
          <Button kind="secondary" icon="calendar" title="Load this day's plan to back-fill" onPress={() => run(() => materializeDay(getDB(), date), "Plan loaded. Mark what you ate.")} />
        </Card>
      )}
      {state?.mode === "future" && <Note icon="time-outline">Preview of the repeating weekly plan. You can log it on the day.</Note>}

      {state?.meals.map((m) => <MealCard key={m.id} meal={m} readOnly={state.mode !== "log"} />)}
      {state?.mode === "log" && (
        <Button kind="secondary" icon="add" title="Add extra meal or snack" onPress={() => router.push({ pathname: "/add-food", params: { date } })} />
      )}
      <Row gap={6} style={{ justifyContent: "center" }}>
        <Ionicons name="swap-horizontal" size={14} color={c.text3} />
        <T v="caption" c="text3">Swipe a food left to skip or replace it. Tap it to log a partial amount.</T>
      </Row>
    </Screen>
  );
}
