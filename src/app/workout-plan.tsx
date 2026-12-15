import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { PlannedExercise } from "@/core/types";
import { WEEKDAYS } from "@/core/time";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Button, Note, Row, Screen, SheetHeader, Stepper, T } from "@/ui/kit";

export default function WorkoutPlanItem() {
  const { wd, idx } = useLocalSearchParams<{ wd: string; idx: string }>();
  const w = Number(wd), i = Number(idx);
  const d = useLive(async (db) => {
    const day = await db.workoutPlan.get(w);
    const m = day?.main[i];
    return { day, m, e: m ? await db.exercises.get(m.exerciseId) : undefined };
  }, [w, i]);
  const [v, setV] = useState<PlannedExercise | null>(null);
  useEffect(() => { if (d?.m && !v) setV(d.m); }, [d?.m, v]);
  if (!d || !v || !d.day) return null;
  const ok = PlannedExercise.safeParse(v).success && v.max >= v.min;
  const unit = d.e?.measure === "seconds" ? "s" : d.e?.measure === "minutes" ? "min" : "reps";
  const save = async () => {
    const res = await run(async () => {
      const db = getDB();
      const day = await db.workoutPlan.get(w);
      if (!day) throw new Error("Plan day not found");
      await db.workoutPlan.put({ ...day, main: day.main.map((x, k) => (k === i ? v : x)) });
    }, "Saved for future workouts");
    if (res) router.back();
  };
  return (
    <Screen padBottom={false}>
      <SheetHeader title={d.e?.name ?? "Exercise"} onClose={() => router.back()} />
      <T v="sub" c="text2">{WEEKDAYS[w]} · {d.day.title}</T>
      <Row gap={12}>
        <View style={{ flex: 1 }}><Stepper label="Sets" value={v.sets} min={1} max={10} onChange={(n) => setV({ ...v, sets: n })} /></View>
        <View style={{ flex: 1 }}><Stepper label="Beginner sets" value={v.beginnerSets} min={1} max={10} onChange={(n) => setV({ ...v, beginnerSets: n })} /></View>
      </Row>
      <Row gap={12}>
        <View style={{ flex: 1 }}><Stepper label={`Min ${unit}`} value={v.min} min={1} max={300} onChange={(n) => setV({ ...v, min: n })} /></View>
        <View style={{ flex: 1 }}><Stepper label={`Max ${unit}`} value={v.max} min={1} max={300} onChange={(n) => setV({ ...v, max: n })} /></View>
      </Row>
      <Stepper label="Rest between sets" unit="s" value={v.restSec} step={15} min={0} max={600} onChange={(n) => setV({ ...v, restSec: n })} />
      {!ok && <Note tone="danger">Max must be at least min, and sets at least 1.</Note>}
      <Button title="Save" icon="checkmark" disabled={!ok} onPress={save} />
      <Note>Past sessions keep what you actually did.</Note>
    </Screen>
  );
}
