import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useKeepAwake } from "expo-keep-awake";
import * as Speech from "expo-speech";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { logCooked, saveLeftovers, scaledIngredients, stepMinutes } from "@/core/cooking";
import { formatQty } from "@/core/nutrition";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { addTimer, useTimers } from "@/state/timers";
import { cookingActivityProps, soonestTimer } from "@/core/liveActivityData";
import { endCookingActivity, syncCookingActivity } from "@/services/liveActivity";
import { Button, Card, IconButton, Row, Stepper, T, ToggleRow, Group } from "@/ui/kit";
import { TimerPanel } from "@/ui/Timers";
import { useColors } from "@/ui/theme";

/** Full-screen cooking mode: scaled ingredients, one step at a time, timers, screen stays on. */
export default function Cook() {
  useKeepAwake();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useLive(async (db) => ({ r: await db.recipes.get(id), foods: new Map((await db.foods.toArray()).map((f) => [f.id, f])) }), [id]);
  const [servings, setServings] = useState<number | null>(null);
  const [step, setStep] = useState(0);
  const [have, setHave] = useState<Set<number>>(new Set());
  const [voice, setVoice] = useState(false);
  const [eat, setEat] = useState(1);
  const [left, setLeft] = useState(0);
  const r = d?.r;
  useEffect(() => { if (voice && r?.steps[step]) { Speech.stop(); Speech.speak(`Step ${step + 1}. ${r.steps[step]}`); } }, [voice, step, r]);
  useEffect(() => () => { Speech.stop(); void endCookingActivity(); }, []);
  const timers = useTimers((s) => s.timers);
  // iPhone Live Activity: current step and the soonest timer on the Lock Screen / Dynamic Island
  useEffect(() => {
    if (!r) return;
    const t = soonestTimer(timers);
    void syncCookingActivity(cookingActivityProps(r, step, t), r.id);
    if (t) { const id = setTimeout(() => void syncCookingActivity(cookingActivityProps(r, step, soonestTimer(useTimers.getState().timers)), r.id), Math.max(1000, t.endsAt! - Date.now() + 500)); return () => clearTimeout(id); }
  }, [r, step, timers]);
  if (!d) return <View style={{ flex: 1, backgroundColor: c.bg }} />;
  if (!r) return <View style={{ flex: 1, backgroundColor: c.bg, padding: 24, paddingTop: insets.top + 24 }}><T>Recipe not found.</T><Button title="Close" onPress={() => router.back()} /></View>;
  const sv = servings ?? r.servings;
  const ings = scaledIngredients(r, sv, d.foods);
  const finished = step >= r.steps.length;
  const mins = !finished ? stepMinutes(r.steps[step]) : null;

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Row style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: 8 }}>
        <IconButton icon="close" label="Close cooking mode" size={26} onPress={() => router.back()} />
        <T v="headline" style={{ flex: 1, textAlign: "center" }} numberOfLines={1}>{r.name}</T>
        <View style={{ width: 40 }} />
      </Row>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: insets.bottom + 30 }}>
        <Card style={{ gap: 8 }}>
          <Stepper label={`Servings (${r.servingLabel})`} value={sv} onChange={(n) => setServings(Math.max(0.5, n))} step={0.5} decimals={1} min={0.5} max={50} />
          {ings.map((i, k) => (
            <Pressable key={k} onPress={() => { const n = new Set(have); if (n.has(k)) n.delete(k); else n.add(k); setHave(n); }} accessibilityRole="checkbox" accessibilityState={{ checked: have.has(k) }}
              style={{ flexDirection: "row", alignItems: "center", gap: 8, minHeight: 36 }}>
              <Ionicons name={have.has(k) ? "checkbox" : "square-outline"} size={22} color={have.has(k) ? c.accent : c.text3} />
              <T style={{ flex: 1, textDecorationLine: have.has(k) ? "line-through" : "none" }}>{i.name}</T>
              <T c="text2">{formatQty(i.qty, i.unit)}{i.grams && i.unit !== "g" ? ` (${i.grams} g)` : ""}</T>
            </Pressable>
          ))}
        </Card>

        {!finished ? (
          <Card style={{ gap: 12 }}>
            <T v="caption" c="text2">Step {step + 1} of {r.steps.length}</T>
            <T v="title2" style={{ lineHeight: 30 }}>{r.steps[step]}</T>
            {mins && <Button kind="secondary" icon="timer-outline" title={`Start ${mins >= 60 ? `${mins / 60} h` : `${mins} min`} timer`} onPress={() => run(() => addTimer(`${r.name}: step ${step + 1}`, mins, `/cook/${r.id}`), "Timer started")} />}
            <Row gap={8}>
              <Button kind="secondary" icon="chevron-back" title="Back" disabled={step === 0} style={{ flex: 1 }} onPress={() => setStep(step - 1)} />
              <Button icon="chevron-forward" title={step === r.steps.length - 1 ? "Finish" : "Next step"} style={{ flex: 2 }} onPress={() => setStep(step + 1)} />
            </Row>
          </Card>
        ) : (
          <Card style={{ gap: 10 }}>
            <T v="title2">Done cooking</T>
            <Stepper label="Servings you're eating now" value={eat} onChange={setEat} step={0.5} decimals={1} min={0} max={sv} />
            <Button icon="checkmark-done" title="Log as eaten" disabled={eat <= 0} onPress={() => run(() => logCooked(getDB(), r, eat), "Logged")} />
            <Stepper label="Leftover servings to keep" value={left} onChange={setLeft} step={0.5} decimals={1} min={0} max={sv} />
            <Button kind="secondary" icon="file-tray-stacked-outline" title="Save leftovers to kitchen inventory" disabled={left <= 0} onPress={() => run(() => saveLeftovers(getDB(), r, left), "Leftovers saved")} />
            <Button kind="ghost" title="Back to steps" onPress={() => setStep(r.steps.length - 1)} />
          </Card>
        )}

        <Group>
          <ToggleRow icon="volume-high-outline" title="Read steps aloud" subtitle="Uses your phone's built-in voice; works offline" value={voice} onChange={(v) => { setVoice(v); if (!v) Speech.stop(); }} />
        </Group>
        <TimerPanel url={`/cook/${r.id}`} presets={[{ label: "Simmer", min: 5 }, { label: "Cook", min: 10 }, { label: "Rest", min: 15 }]} />
        <T v="caption" c="text3" center>The screen stays on while cooking mode is open.</T>
      </ScrollView>
    </View>
  );
}
