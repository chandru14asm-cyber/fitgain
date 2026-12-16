import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { libraryFor } from "@/core/media/select";
import { getMediaSettings } from "@/core/media/store";
import { countdownLines, introLines, painLine } from "@/core/media/voice";
import type { MediaSettings } from "@/core/media/types";
import { exerciseHistory } from "@/core/workout";
import type { Exercise, SessionExercise, SetLog, WorkoutSession } from "@/core/types";
import { formatDay } from "@/core/time";
import { useLive } from "@/state/live";
import { say, stopSpeaking } from "@/services/voice";
import { Badge, Button, Card, IconButton, Row, Stepper, T } from "../kit";
import { WorkoutDemo } from "./WorkoutDemo";

/**
 * Active workout mode (visual trainer, section 5): the current exercise's
 * demonstration with everything needed to log a set without leaving it.
 * Logging goes through the same `onLog` as the detailed card below, so pain
 * checks, personal records, rest and moving on behave the same.
 */
export function FollowAlong({ session, idx, sets, exercise, dumbbellKg, onLog }: {
  session: WorkoutSession; idx: number; sets: SetLog[]; exercise?: Exercise; dumbbellKg: number;
  onLog: (v: { value: number; kg: number }) => Promise<void>;
}) {
  const se: SessionExercise = session.exercises[idx];
  const lib = libraryFor(se.exerciseId);
  const isTime = se.measure !== "reps";
  const unit = se.measure === "minutes" ? "min" : se.measure === "seconds" ? "s" : "reps";
  const [settings, setSettings] = useState<MediaSettings | null>(null);
  const [value, setValue] = useState(se.max);
  const lastWeight = sets.at(-1)?.weightKg;
  const [kg, setKg] = useState(lastWeight ?? (exercise?.usesDumbbells ? dumbbellKg : 0));
  const [busy, setBusy] = useState(false);
  const prev = useLive(async (db) => (await exerciseHistory(db, se.exerciseId, 2)).filter((h) => h.date !== session.date)[0] ?? null, [se.exerciseId, session.date]);
  const next = session.exercises.find((x, k) => k > idx && x.status === "pending");
  const setNo = Math.min(sets.length + 1, se.sets);
  const target = se.min === se.max ? `${se.min}` : `${se.min}-${se.max}`;

  useEffect(() => { void getMediaSettings(getDB()).then(setSettings); }, []);
  useEffect(() => { setValue(se.max); setKg(sets.at(-1)?.weightKg ?? (exercise?.usesDumbbells ? dumbbellKg : 0)); }, [se.exerciseId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Announce each new exercise (the next demo shows automatically because idx changes).
  useEffect(() => {
    if (!lib) return;
    void say((lang, s) => introLines(lib, lang, s.voice, { sets: se.sets, setNo, target, unit: se.measure }), { interrupt: true });
    return () => stopSpeaking();
  }, [se.exerciseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const log = async () => {
    setBusy(true);
    try { await onLog({ value, kg }); } finally { setBusy(false); }
  };

  return (
    <Card style={{ gap: 10 }}>
      <WorkoutDemo lib={lib} autoplay={settings?.autoplay ?? true} name={se.name} />
      <Row style={{ justifyContent: "space-between" }}>
        <View style={{ flex: 1 }}>
          <T v="title2" numberOfLines={2}>{se.name}</T>
          <T v="caption" c="text2">{(lib?.primary ?? exercise?.muscles ?? []).slice(0, 3).join(", ")}</T>
        </View>
        <View style={{ alignItems: "flex-end" }}>
          <T v="caption" c="text2">Set</T>
          <T v="title2">{setNo}/{se.sets}</T>
        </View>
      </Row>
      <Row gap={6} wrap>
        <Badge label={`Target ${target} ${unit}${se.perSide ? " per side" : ""}`} />
        {se.restSec > 0 && <Badge tone="muted" label={`Rest ${se.restSec}s`} />}
        {prev && <Badge tone="muted" label={`Last (${formatDay(prev.date)}): ${prev.sets.map((s) => (s.reps !== null ? `${s.reps}${s.weightKg ? `×${s.weightKg}` : ""}` : `${s.seconds}s`)).join(" · ")}`} />}
      </Row>
      {se.status === "pending" && (
        <>
          <Row gap={10}>
            <View style={{ flex: 1 }}><Stepper label={isTime ? `Done (${unit})` : "Reps done"} value={value} onChange={setValue} min={0} max={500} /></View>
            {(exercise?.usesDumbbells || kg > 0) && <View style={{ flex: 1 }}><Stepper label="kg each" value={kg} onChange={setKg} step={0.5} decimals={1} min={0} max={200} /></View>}
          </Row>
          <Row gap={8}>
            <IconButton icon="timer-outline" label="Start countdown" onPress={() => void say((lang, s) => (s.voice.countdown ? countdownLines(lang) : []), { interrupt: true })} />
            <View style={{ flex: 1 }}><Button icon="checkmark" title={`Log set ${setNo}: ${value} ${unit}${kg ? ` × ${kg} kg` : ""}`} loading={busy} onPress={log} /></View>
          </Row>
          <Row style={{ justifyContent: "space-between" }}>
            <T v="caption" c="text2" style={{ flex: 1 }}>Pain, effort and tempo: in the card below.</T>
            {lib && <Button small kind="ghost" icon="expand-outline" title="Full demo" onPress={() => router.push({ pathname: "/lib-exercise/[id]", params: { id: lib.id } })} />}
          </Row>
        </>
      )}
      <T v="caption" c="text2">{next ? `Next: ${next.name}` : "Last exercise"}{" · "}Stop if anything hurts.</T>
    </Card>
  );
}

/** Spoken on pain so the person hears it too. */
export const sayPain = () => say((lang) => [painLine(lang)], { interrupt: true });
