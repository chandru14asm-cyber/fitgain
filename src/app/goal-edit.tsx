import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView } from "react-native";
import { getDB } from "@/core/db";
import { CATEGORY_LABEL, currentValue, DEFAULT_METRIC, METRIC_INFO, saveGoal } from "@/core/goals";
import { GOAL_CATEGORIES, GOAL_METRICS, type GoalCategory, type GoalMetric } from "@/core/types3";
import { useClock } from "@/state/hooks";
import { run } from "@/state/ui";
import { Button, Card, Chip, Input, Note, Row, Screen, T } from "@/ui/kit";

export default function GoalEdit() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const db = getDB();
  const { today } = useClock();
  const [name, setName] = useState("");
  const [cat, setCat] = useState<GoalCategory>("weight_gain");
  const [metric, setMetric] = useState<GoalMetric>(DEFAULT_METRIC.weight_gain);
  const [start, setStart] = useState("");
  const [target, setTarget] = useState("");
  const [every, setEvery] = useState("7");
  const [notes, setNotes] = useState("");
  const [loaded, setLoaded] = useState(!id);
  const [hint, setHint] = useState<string | null>(null);
  useEffect(() => {
    if (!id) return;
    void db.goals.get(id).then((g) => { if (g) { setName(g.name); setCat(g.category); setMetric(g.metric); setStart(String(g.startValue)); setTarget(String(g.targetValue)); setEvery(String(g.reviewEveryDays)); setNotes(g.notes); } setLoaded(true); });
  }, [id, db]);
  useEffect(() => {
    if (id) return;
    void currentValue(db, { metric, history: [], startValue: 0 }, today).then((v) => { setHint(v === null ? null : String(v)); });
  }, [metric, id, db, today]);
  if (!loaded) return null;
  const pickCat = (c: GoalCategory) => { setCat(c); if (!id) setMetric(DEFAULT_METRIC[c]); };
  const save = async () => {
    const ok = await run(async () => {
      const t = Number(target);
      if (!Number.isFinite(t) || target.trim() === "") throw new Error("Enter the number you're aiming for");
      const s = start.trim() === "" ? undefined : Number(start);
      if (s !== undefined && !Number.isFinite(s)) throw new Error("Starting point must be a number");
      await saveGoal(db, { id, name: name.trim(), category: cat, metric, targetValue: t, startValue: s, reviewEveryDays: Math.max(1, Math.min(90, Math.round(Number(every)) || 7)), notes }, today);
    }, "Goal saved");
    if (ok) router.back();
  };
  return (
    <Screen title={id ? "Edit goal" : "New goal"}>
      <Input label="Goal name" value={name} onChangeText={setName} placeholder="e.g. Sleep 7.5 hours" />
      <Card style={{ gap: 8 }}>
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>Category</T>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {GOAL_CATEGORIES.map((c) => <Chip key={c} label={CATEGORY_LABEL[c]} on={c === cat} onPress={() => pickCat(c)} />)}
        </ScrollView>
        <T v="sub" c="text2" style={{ fontWeight: "600" }}>What to measure</T>
        <Row wrap gap={8}>{GOAL_METRICS.map((m) => <Chip key={m} label={METRIC_INFO[m].label} on={m === metric} onPress={() => setMetric(m)} />)}</Row>
        <T v="caption" c="text2">{METRIC_INFO[metric].hint}.</T>
      </Card>
      <Row gap={10}>
        <Input style={{ flex: 1 }} label={`Starting point${METRIC_INFO[metric].unit ? ` (${METRIC_INFO[metric].unit})` : ""}`} keyboardType="decimal-pad" value={start} onChangeText={setStart} placeholder={hint ?? "0"} hint={!id && hint ? "Empty uses your latest value" : undefined} />
        <Input style={{ flex: 1 }} label="Aim" keyboardType="decimal-pad" value={target} onChangeText={setTarget} />
      </Row>
      <Input label="Review every (days)" keyboardType="number-pad" value={every} onChangeText={setEvery} />
      <Input label="Notes" value={notes} onChangeText={setNotes} multiline />
      {cat === "weight_gain" && <Note icon="leaf-outline">A steady 0.25 to 0.5 kg a week is a sensible pace. FitGain will point out if you gain faster than that.</Note>}
      <Button icon="checkmark" title="Save goal" onPress={save} />
    </Screen>
  );
}
