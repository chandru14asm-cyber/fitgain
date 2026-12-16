import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { getDB } from "@/core/db";
import { generateDraft, type GenDraft } from "@/core/diet/generator";
import { applyDraftAsWeeklyPlan, applyDraftToDates } from "@/core/diet/applyDraft";
import { PRESET_INFO } from "@/core/diet/engine";
import { SLOT_INFO } from "@/core/seed/mealPlan";
import type { MealSlot } from "@/core/types";
import { addDays, formatDay, WEEKDAYS } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { DateField } from "@/ui/DateField";
import { MacroLine } from "@/ui/food";
import { Badge, Button, Card, Chip, Note, Row, Screen, Segmented, Stepper, T } from "@/ui/kit";

type Span = "meal" | "1" | "3" | "7" | "custom";
const MEAL_SLOTS: MealSlot[] = ["morning", "breakfast", "midmorning", "lunch", "evening", "dinner", "bedtime"];

/**
 * Generate meals from your food preferences: one meal, a day, 3 days, a week
 * or a custom number of days. Always a draft first; nothing changes until you
 * choose how to use it.
 */
export default function MealGenerator() {
  const params = useLocalSearchParams<{ mode?: "future" | "new" }>();
  const { today } = useClock();
  const [span, setSpan] = useState<Span>(params.mode === "new" ? "7" : params.mode === "future" ? "3" : "1");
  const [custom, setCustom] = useState(14);
  const [start, setStart] = useState(addDays(today, 1));
  const [slot, setSlot] = useState<MealSlot>("lunch");
  const [seed, setSeed] = useState(1);
  const [draft, setDraft] = useState<GenDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const diet = useLive((db) => db.dietSettings.get("diet"), []);

  const days = span === "meal" ? 1 : span === "custom" ? custom : Number(span);
  const make = async (nextSeed = seed) => {
    setBusy(true);
    try {
      setDraft(await generateDraft(getDB(), { start, days, slots: span === "meal" ? [slot] : undefined, seed: nextSeed }));
    } finally {
      setBusy(false);
    }
  };
  const again = () => { const s = seed + 1; setSeed(s); void make(s); };

  const useDates = () => {
    if (!draft) return;
    Alert.alert("Use for these dates?", `Planned meals on ${draft.days.length === 1 ? formatDay(draft.days[0].date) : `${formatDay(draft.days[0].date)} – ${formatDay(draft.days.at(-1)!.date)}`} will be replaced. Your weekly plan stays the same, and meals you have already logged are not changed.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Use", onPress: () => void run(async () => {
        const r = await applyDraftToDates(getDB(), draft, today);
        return r;
      }, "Meals updated").then((ok) => { if (ok) router.back(); }) },
    ]);
  };
  const useWeekly = () => {
    if (!draft) return;
    Alert.alert("Make this your weekly plan?", "Your current weekly plan is saved in Plan history first, so you can restore it. Meals you have already logged are not changed.", [
      { text: "Cancel", style: "cancel" },
      { text: "Replace weekly plan", onPress: () => void run(() => applyDraftAsWeeklyPlan(getDB(), draft), "Weekly plan updated").then((ok) => { if (ok) router.back(); }) },
    ]);
  };

  return (
    <Screen padBottom={false}>
      <T v="sub" c="text2">
        Builds meals from your food settings{diet ? ` (${PRESET_INFO[diet.preset].name.toLowerCase()})` : ""}: excluded foods and allergies are never used, and preferred foods come first. You see a draft first; nothing changes until you choose.
      </T>
      <Button title="Change food preferences" kind="ghost" small icon="options-outline" onPress={() => router.push("/food-preferences")} />
      <Segmented<Span> value={span} onChange={(v) => { setSpan(v); setDraft(null); }} options={[{ key: "meal", label: "1 meal" }, { key: "1", label: "1 day" }, { key: "3", label: "3 days" }, { key: "7", label: "7 days" }, { key: "custom", label: "Custom" }]} />
      {span === "custom" && <Stepper label="Number of days" value={custom} min={2} max={28} onChange={(n) => { setCustom(n); setDraft(null); }} />}
      {span === "meal" && (
        <Row gap={6} wrap>{MEAL_SLOTS.map((s) => <Chip key={s} label={SLOT_INFO[s].title} on={slot === s} onPress={() => { setSlot(s); setDraft(null); }} />)}</Row>
      )}
      <DateField label="Start date" value={start} min={today} onChange={(v) => { setStart(v); setDraft(null); }} />
      <Row gap={8}>
        <Button title={draft ? "Generate again" : "Generate draft"} icon="sparkles-outline" loading={busy} onPress={() => (draft ? again() : make())} style={{ flex: 1 }} />
      </Row>

      {draft && (
        <>
          {draft.warnings.map((w) => <Note key={w} tone="warn" icon="alert-circle-outline">{w}</Note>)}
          {draft.days.map((d) => (
            <Card key={d.date} style={{ gap: 8 }}>
              <Row gap={8} style={{ justifyContent: "space-between" }}>
                <T v="headline">{WEEKDAYS[d.weekday]}, {formatDay(d.date)}</T>
                <Badge tone="muted" label={d.cost === null ? "some prices missing" : `≈ ₹${d.cost}`} />
              </Row>
              {span !== "meal" && <MacroLine n={d.totals} />}
              {span !== "meal" && <T v="caption" c={d.totals.protein < draft.target.protein * 0.85 ? "warn" : "text2"}>Target {draft.target.kcal} kcal · {draft.target.protein} g protein</T>}
              {d.meals.map((m) => (
                <Card key={m.slot} style={{ gap: 2 }}>
                  <T v="caption" c="text2">{SLOT_INFO[m.slot].title} · {m.time}</T>
                  <T>{m.title}</T>
                  <T v="caption" c="text2">{Math.round(m.nutrients.kcal)} kcal · {m.nutrients.protein.toFixed(0)} g protein{m.cost !== null ? ` · ≈ ₹${m.cost}` : ""}</T>
                  {m.why.length > 0 && <T v="caption" c="accent">{m.why.join(" · ")}</T>}
                </Card>
              ))}
            </Card>
          ))}
          <Note icon="information-circle-outline">Nutrition for dishes is estimated from their recipes. Ingredient filtering can't guarantee that food is free from cross-contamination; if you have a serious allergy, check how food is prepared.</Note>
          <Button title={draft.days.length === 1 && span === "meal" ? "Use this meal" : "Use for these dates"} icon="checkmark-circle-outline" onPress={useDates} />
          {draft.days.length === 7 && span !== "meal" && <Button kind="secondary" title="Make this my weekly plan" icon="calendar-outline" onPress={useWeekly} />}
          <Button kind="ghost" title="Keep my current plan" onPress={() => router.back()} />
        </>
      )}
    </Screen>
  );
}
