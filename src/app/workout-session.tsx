import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getDB } from "@/core/db";
import type { Exercise, SessionExercise, SetLog, WorkoutSession } from "@/core/types";
import { isBusyOn } from "@/core/modes";
import { workoutActivityProps } from "@/core/liveActivityData";
import { endWorkoutActivity, syncWorkoutActivity } from "@/services/liveActivity";
import { planForDate, abandonSession, deleteSet, exerciseHistory, finishSession, logSet, replaceSessionExercise, startSession, updateSessionExercise } from "@/core/workout";
import { formatDay, weekday } from "@/core/time";
import { useLive } from "@/state/live";
import { useClock, usePrefs, useProfile } from "@/state/hooks";
import { haptic, run, toast } from "@/state/ui";
import { Badge, Button, Card, Chip, IconButton, Input, Note, Row, T, ToggleRow, Group } from "@/ui/kit";
import { ExerciseGuide } from "@/ui/workout/ExerciseGuide";
import { RestTimer, type RestState } from "@/ui/workout/RestTimer";
import { cancelRestTimer } from "@/services/notifications";
import { useColors } from "@/ui/theme";
import { FollowAlong, sayPain } from "@/ui/workout/FollowAlong";
import { completeLines } from "@/core/media/voice";
import { say } from "@/services/voice";

export default function WorkoutSessionScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { today } = useClock();
  const prefs = usePrefs();
  const profile = useProfile();
  const d = useLive(async (db) => ({
    plan: await planForDate(db, today),
    session: await db.workoutSessions.where("date").equals(today).filter((s) => s.status !== "abandoned").first(),
    rest: (await db.meta.get("restTimer"))?.value as RestState | null | undefined,
    busy: await isBusyOn(db, today),
  }), [today]);
  const [beginner, setBeginner] = useState<boolean | null>(null);

  const close = () => router.back();
  const header = (title: string, right?: React.ReactNode) => (
    <Row style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, paddingBottom: 8, backgroundColor: c.bg }}>
      <IconButton icon="chevron-down" label="Close workout screen" onPress={close} size={26} />
      <T v="headline" style={{ flex: 1, textAlign: "center" }} numberOfLines={1}>{title}</T>
      <View style={{ minWidth: 40, alignItems: "flex-end" }}>{right}</View>
    </Row>
  );
  if (!d || !prefs || !profile) return <View style={{ flex: 1, backgroundColor: c.bg }}>{header("Workout")}</View>;
  if (!d.plan || d.plan.type !== "strength") {
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {header("Workout")}
        <View style={{ padding: 16 }}><Note icon="moon-outline">Today isn't a strength day. Open the Workout tab to log a walk, mobility or recovery session.</Note></View>
      </View>
    );
  }
  if (!d.session) {
    const isB = beginner ?? (prefs.beginnerMode || d.busy);
    return (
      <View style={{ flex: 1, backgroundColor: c.bg }}>
        {header(d.plan.title)}
        <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
          <Card style={{ gap: 6 }}>
            <T v="title2">{d.plan.title}</T>
            <T v="sub" c="text2">Warm-up ({d.plan.warmup.length}) · {d.plan.main.length} exercises · cool-down ({d.plan.cooldown.length}) · about 40 minutes</T>
          </Card>
          <Group>
            <ToggleRow icon="leaf-outline" title="Shorter session" subtitle={d.busy ? "On because Busy days mode is on. Fewer sets per exercise" : "Fewer sets per exercise"} value={isB} onChange={setBeginner} />
          </Group>
          <Button title="Start workout" icon="play" onPress={() => run(() => startSession(getDB(), today, isB))} />
        </ScrollView>
      </View>
    );
  }
  return <Session session={d.session} rest={d.rest ?? null} dumbbellKg={profile.dumbbellKg} defaultRest={prefs.restSeconds} header={header} />;
}

function Session({ session, rest, dumbbellKg, defaultRest, header }: { session: WorkoutSession; rest: RestState | null; dumbbellKg: number; defaultRest: number; header: (t: string, r?: React.ReactNode) => React.ReactNode }) {
  const c = useColors();
  const db = getDB();
  const insets = useSafeAreaInsets();
  const data = useLive(async (db) => ({
    sets: await db.setLogs.where("sessionId").equals(session.id).toArray(),
    exercises: new Map((await db.exercises.toArray()).map((e) => [e.id, e])),
  }), [session.id]);
  const [open, setOpen] = useState<number | null>(() => { const i = session.exercises.findIndex((e) => e.status === "pending"); return i < 0 ? null : i; });
  const [finishing, setFinishing] = useState(false);
  const [notes, setNotes] = useState("");
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const setRest = (r: RestState | null) => db.meta.put({ key: "restTimer", value: r });
  // iPhone Live Activity: Lock Screen / Dynamic Island while the workout is open
  useEffect(() => {
    if (!data) return;
    if (session.status === "completed") { void endWorkoutActivity(); return; }
    void syncWorkoutActivity(workoutActivityProps(session, data.sets, rest));
  }, [session, data, rest]);
  if (!data) return <View style={{ flex: 1, backgroundColor: c.bg }}>{header(session.title)}</View>;
  const done = session.status === "completed";
  const secs = Math.max(0, Math.round(((session.endedAt ?? now) - session.startedAt) / 1000));
  const duration = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
  const blocks: ["warmup" | "main" | "cooldown", string][] = [["warmup", "Warm-up"], ["main", "Main workout"], ["cooldown", "Cool-down"]];
  const total = session.exercises.length;
  const finished = session.exercises.filter((e) => e.status !== "pending").length;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {header(session.title, !done ? <Button small title="Finish" onPress={() => setFinishing(true)} /> : <Badge label="Done" />)}
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: insets.bottom + (rest ? 160 : 40) }} keyboardShouldPersistTaps="handled">
        <Card>
          <Row style={{ justifyContent: "space-between" }}>
            <View>
              <T v="caption" c="text2">{done ? "Completed" : "Duration"}</T>
              <T v="bigNum">{duration}</T>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <T v="caption" c="text2">Exercises</T>
              <T v="title2">{finished}/{total}</T>
              {session.beginner && <Badge label="Beginner" tone="muted" />}
            </View>
          </Row>
        </Card>
        {!done && open !== null && session.exercises[open]?.status === "pending" && (() => {
          const e = session.exercises[open];
          const i = open;
          const exSets = data.sets.filter((s) => s.exerciseId === e.exerciseId).sort((a, b) => a.setIndex - b.setIndex);
          const onLogged = (s: SetLog, lastOfExercise: boolean) => {
            const restSec = e.restSec || defaultRest;
            if (e.block !== "main" || !restSec) return;
            const nextName = lastOfExercise ? session.exercises.find((x, k) => k > i && x.status === "pending")?.name ?? "Cool-down" : e.name;
            setRest({ endsAt: Date.now() + restSec * 1000, startedAt: Date.now(), setId: s.id, exercise: nextName });
          };
          const onNext = () => { const n = session.exercises.findIndex((x, k) => k > i && x.status === "pending"); setOpen(n < 0 ? null : n); };
          return (
            <FollowAlong key={`fa-${i}`} session={session} idx={i} sets={exSets} exercise={data.exercises.get(e.exerciseId)} dumbbellKg={dumbbellKg}
              onLog={(v) => logAndAdvance(db, { session, idx: i, se: e, sets: exSets, simple: e.block !== "main" }, { value: v.value, kg: v.kg, rir: null, diff: null, tempo: "normal", pain: 0 }, onLogged, onNext)} />
          );
        })()}
        {blocks.map(([b, label]) => {
          const list = session.exercises.map((e, i) => ({ e, i })).filter(({ e }) => e.block === b);
          if (!list.length) return null;
          return (
            <View key={b} style={{ gap: 8 }}>
              <T v="sub" c="text2" style={{ textTransform: "uppercase", letterSpacing: 0.5, marginTop: 8, marginLeft: 4 }}>{label}</T>
              {list.map(({ e, i }) => (
                <ExerciseBlock key={`${i}-${e.exerciseId}`} se={e} idx={i} session={session} open={open === i} onToggle={() => setOpen(open === i ? null : i)}
                  sets={data.sets.filter((s) => s.exerciseId === e.exerciseId).sort((a, b) => a.setIndex - b.setIndex)}
                  exercise={data.exercises.get(e.exerciseId)} alternatives={(data.exercises.get(e.exerciseId)?.alternatives ?? []).map((id) => data.exercises.get(id)!).filter(Boolean)}
                  dumbbellKg={dumbbellKg} readOnly={done}
                  onLogged={(s, lastOfExercise) => {
                    const restSec = e.restSec || defaultRest;
                    if (e.block !== "main" || !restSec) return;
                    const nextName = lastOfExercise ? session.exercises.find((x, k) => k > i && x.status === "pending")?.name ?? "Cool-down" : e.name;
                    setRest({ endsAt: Date.now() + restSec * 1000, startedAt: Date.now(), setId: s.id, exercise: nextName });
                  }}
                  onNext={() => { const n = session.exercises.findIndex((x, k) => k > i && x.status === "pending"); setOpen(n < 0 ? null : n); }} />
              ))}
            </View>
          );
        })}
        {finishing && !done && (
          <Card style={{ gap: 10 }}>
            <T v="headline">Finish workout</T>
            <Input label="How did it feel? (optional)" multiline value={notes} onChangeText={setNotes} placeholder="Energy, soreness, anything that hurt…" />
            <Button title="Save workout" icon="checkmark-done" onPress={async () => {
              await cancelRestTimer(); await setRest(null); await endWorkoutActivity();
              if (await run(() => finishSession(db, session.id, { notes }), "Workout saved. Great work!")) { void say((lang) => completeLines(lang), { interrupt: true }); router.back(); }
            }} />
          </Card>
        )}
        {!done && (
          <Button kind="ghost" title="Discard workout" onPress={() => Alert.alert("Discard this workout?", "Logged sets stay in history but the session won't count.", [
            { text: "Keep", style: "cancel" },
            { text: "Discard", style: "destructive", onPress: async () => { await cancelRestTimer(); await setRest(null); if (await run(() => abandonSession(db, session.id), "Workout discarded")) router.back(); } },
          ])} />
        )}
      </ScrollView>
      {rest && !done && (
        <View style={{ position: "absolute", left: 12, right: 12, bottom: insets.bottom + 10 }}>
          <RestTimer rest={rest} onChange={setRest} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function ExerciseBlock({ se, idx, session, open, onToggle, sets, exercise, alternatives, dumbbellKg, readOnly, onLogged, onNext }: {
  se: SessionExercise; idx: number; session: WorkoutSession; open: boolean; onToggle: () => void; sets: SetLog[];
  exercise?: Exercise; alternatives: Exercise[]; dumbbellKg: number; readOnly: boolean;
  onLogged: (s: SetLog, last: boolean) => void; onNext: () => void;
}) {
  const c = useColors();
  const db = getDB();
  const [guide, setGuide] = useState(false);
  const [alt, setAlt] = useState(false);
  const isTime = se.measure !== "reps";
  const unit = se.measure === "minutes" ? "min" : se.measure === "seconds" ? "s" : "reps";
  const nextIdx = sets.length;
  const [val, setVal] = useState(String(se.max));
  const [kg, setKg] = useState(exercise?.usesDumbbells ? String(dumbbellKg) : "0");
  const [rir, setRir] = useState(2);
  const [diff, setDiff] = useState(7);
  const [tempo, setTempo] = useState<SetLog["tempo"]>("normal");
  const [pain, setPain] = useState(0);
  const painful = sets.some((s) => s.pain >= 4);
  const simple = se.block !== "main";
  const prev = useLive(async (db) => (simple || !open ? [] : (await exerciseHistory(db, se.exerciseId, 2)).filter((h) => h.date !== session.date)), [se.exerciseId, open, simple, session.date]);

  const add = async () => {
    const v = Number(val.replace(",", "."));
    await logAndAdvance(db, { session, idx, se, sets, simple }, { value: v, kg: Number(kg.replace(",", ".")) || 0, rir, diff, tempo, pain }, onLogged, onNext);
  };

  return (
    <Card pad={false}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${se.name}, ${sets.length} of ${se.sets} sets`} style={{ padding: 14 }}>
        <Row gap={12}>
          <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: se.status === "done" ? c.accent : c.cardAlt }}>
            {se.status === "done" ? <Ionicons name="checkmark" size={20} color={c.onAccent} /> : <T v="caption" style={{ fontWeight: "700" }}>{se.status === "skipped" ? "–" : `${sets.length}/${se.sets}`}</T>}
          </View>
          <View style={{ flex: 1 }}>
            <T v="callout" style={[{ fontWeight: "700" }, se.status === "skipped" && { textDecorationLine: "line-through" }]} c={se.status === "skipped" ? "text3" : "text"}>{se.name}</T>
            <T v="caption" c="text2">{se.sets} × {se.min === se.max ? se.min : `${se.min}–${se.max}`} {unit}{se.perSide ? " per side" : ""}{se.restSec ? ` · rest ${se.restSec}s` : ""}{se.replacedFrom ? ` · instead of ${se.replacedFrom}` : ""}</T>
            {exercise && open && <T v="caption" c="text3">{exercise.muscles.slice(0, 3).join(", ")}</T>}
          </View>
          {painful && <Ionicons name="warning" size={20} color={c.danger} accessibilityLabel="Pain logged" />}
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={c.text3} />
        </Row>
      </Pressable>
      {open && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 12 }}>
          {prev && prev.length > 0 && (
            <View style={{ backgroundColor: c.cardAlt, borderRadius: 12, padding: 10 }}>
              <T v="caption" c="text2">Last time ({formatDay(prev[0].date)})</T>
              <T v="sub">{prev[0].sets.map((s) => (s.reps !== null ? `${s.reps}${s.weightKg ? `×${s.weightKg}kg` : ""}` : `${s.seconds}s`)).join(" · ")}</T>
            </View>
          )}
          {sets.length > 0 && (
            <View style={{ gap: 2 }}>
              {sets.map((s) => (
                <Row key={s.id} style={{ paddingVertical: 6, borderTopWidth: 1, borderTopColor: c.border }}>
                  <T v="sub" style={{ width: 44 }} c="text2">Set {s.setIndex + 1}</T>
                  <T v="sub" style={{ flex: 1, fontWeight: "600" }}>
                    {isTime ? `${se.measure === "minutes" ? (s.seconds ?? 0) / 60 : s.seconds} ${unit}` : `${s.reps} reps`}{s.weightKg ? ` × ${s.weightKg} kg` : ""}
                    {!simple && s.rir !== null ? ` · RIR ${s.rir}` : ""}{!simple && s.difficulty !== null ? ` · ${s.difficulty}/10` : ""}
                  </T>
                  <T v="sub" c={s.pain >= 4 ? "danger" : "text2"}>pain {s.pain}</T>
                  {!readOnly && <IconButton icon="trash-outline" label={`Delete set ${s.setIndex + 1}`} size={18} onPress={() => run(() => deleteSet(db, s.id))} />}
                </Row>
              ))}
            </View>
          )}
          {painful && (
            <Note tone="danger" icon="hand-left">Stop this exercise. You logged pain. Don't train through it: try a pain-free alternative or skip it today. If pain persists, see a qualified professional.</Note>
          )}
          {!readOnly && se.status !== "skipped" && sets.length < se.sets + 2 && !painful && (
            <View style={{ gap: 10 }}>
              <Row gap={8}>
                <Input label={isTime ? `Time (${unit})` : se.perSide ? "Reps per side" : "Reps"} keyboardType="number-pad" value={val} onChangeText={setVal} style={{ flex: 1 }} />
                <Input label="kg per dumbbell" keyboardType="decimal-pad" value={kg} onChangeText={setKg} style={{ flex: 1 }} />
              </Row>
              {!simple && (
                <>
                  <NumRow label="Reps in reserve (how many more you could do)" values={[0, 1, 2, 3, 4, 5]} value={rir} onChange={setRir} fmt={(v) => (v === 5 ? "5+" : String(v))} />
                  <NumRow label="Difficulty 1–10" values={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} value={diff} onChange={setDiff} />
                  <Row gap={6} wrap>
                    {(["normal", "slow_eccentric", "paused"] as const).map((t) => <Chip key={t} label={{ normal: "Normal tempo", slow_eccentric: "3 s lowering", paused: "Paused" }[t]} on={tempo === t} onPress={() => setTempo(t)} />)}
                  </Row>
                </>
              )}
              <NumRow label="Pain or discomfort 0–10" values={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]} value={pain} onChange={setPain} danger={(v) => v >= 4} />
              <Button title={`Log set ${nextIdx + 1}${nextIdx >= se.sets ? " (extra)" : ` of ${se.sets}`}`} icon="checkmark" disabled={val.trim() === "" || !(Number(val.replace(",", ".")) >= 0)} onPress={add} />
            </View>
          )}
          <Row gap={6} wrap>
            <Button small kind="ghost" icon="information-circle-outline" title={guide ? "Hide how-to" : "How to"} onPress={() => setGuide(!guide)} />
            {!readOnly && alternatives.length > 0 && <Button small kind="ghost" icon="swap-horizontal" title="Replace" onPress={() => setAlt(!alt)} />}
            {!readOnly && se.status !== "skipped" && <Button small kind="ghost" icon="play-skip-forward" title="Skip" onPress={() => run(() => updateSessionExercise(db, session.id, idx, { status: "skipped" }))} />}
            {!readOnly && se.status !== "pending" && <Button small kind="ghost" icon="arrow-undo" title="Undo" onPress={() => run(() => updateSessionExercise(db, session.id, idx, { status: "pending" }))} />}
          </Row>
          {guide && exercise && <ExerciseGuide e={exercise} />}
          {alt && (
            <View style={{ gap: 8 }}>
              <T v="sub" c="text2">Use one of these if the movement hurts or you lack space or equipment.</T>
              {alternatives.map((a) => (
                <View key={a.id} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 10, gap: 4 }}>
                  <Row style={{ justifyContent: "space-between" }}>
                    <T v="callout" style={{ fontWeight: "600", flex: 1 }}>{a.name}</T>
                    <Button small title="Use" onPress={async () => { if (await run(() => replaceSessionExercise(db, session.id, idx, a), `Switched to ${a.name}`)) setAlt(false); }} />
                  </Row>
                  <T v="caption" c="text2">{a.muscles.join(", ")} · {a.equipment}</T>
                  <T v="caption">{a.steps[0]}</T>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

/** One set: save, personal-record check, pain stop, rest and moving on. Shared by the follow-along panel and the exercise card. */
async function logAndAdvance(
  db: ReturnType<typeof getDB>,
  ctx: { session: WorkoutSession; idx: number; se: SessionExercise; sets: SetLog[]; simple: boolean },
  v: { value: number; kg: number; rir: number | null; diff: number | null; tempo: SetLog["tempo"]; pain: number },
  onLogged: (s: SetLog, last: boolean) => void, onNext: () => void,
) {
  const { session, idx, se, sets, simple } = ctx;
  const isTime = se.measure !== "reps";
  const nextIdx = sets.length;
  const s = await run(() => logSet(db, {
    sessionId: session.id, date: session.date, exerciseId: se.exerciseId, setIndex: nextIdx,
    reps: isTime ? null : v.value, seconds: isTime ? (se.measure === "minutes" ? v.value * 60 : v.value) : null,
    weightKg: v.kg, rir: simple ? null : v.rir, difficulty: simple ? null : v.diff, tempo: v.tempo,
    restTakenSec: null, pain: v.pain, painNote: "",
  }));
  if (!s || s === true) return;
  haptic.success();
  // Personal record? Compare with every earlier pain-free set of this exercise.
  const earlier = (await db.setLogs.where("exerciseId").equals(se.exerciseId).toArray()).filter((x) => x.id !== s.id && x.pain < 4);
  const best = (x: { reps: number | null; seconds: number | null }) => x.reps ?? x.seconds ?? 0;
  const prevBest = earlier.reduce((m, x) => Math.max(m, best(x)), 0);
  const isPR = earlier.length > 0 && s.pain < 4 && best(s) > prevBest;
  toast(isPR ? `New personal record: ${se.name} ${isTime ? `${s.seconds} s` : `${s.reps} reps`}` : `Set ${nextIdx + 1} saved`, "ok",
    { label: "Undo", onPress: () => { void run(() => deleteSet(db, s.id), "Set removed"); } });
  if (s.pain >= 4) { haptic.warn(); void sayPain(); return; }
  const last = nextIdx + 1 >= se.sets;
  if (last) {
    await updateSessionExercise(db, session.id, idx, { status: "done" });
    onLogged(s, true);
    onNext();
  } else onLogged(s, false);
}

function NumRow({ label, values, value, onChange, fmt = String, danger }: { label: string; values: number[]; value: number; onChange: (n: number) => void; fmt?: (n: number) => string; danger?: (n: number) => boolean }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T v="caption" c="text2" style={{ fontWeight: "600" }}>{label}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {values.map((v) => {
          const on = v === value;
          const bad = danger?.(v);
          return (
            <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={`${label} ${fmt(v)}`} onPress={() => { haptic.tap(); onChange(v); }}
              style={{ minWidth: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, backgroundColor: on ? (bad ? c.danger : c.accent) : c.cardAlt }}>
              <T v="callout" c={on ? c.onAccent : bad ? "danger" : "text"} style={{ fontWeight: "700" }}>{fmt(v)}</T>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
