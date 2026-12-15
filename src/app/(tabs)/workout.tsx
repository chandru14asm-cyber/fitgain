import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import type { Exercise, WorkoutPlanDay } from "@/core/types";
import { addDays, formatDay, WEEKDAYS, weekday } from "@/core/time";
import { exerciseHistory, logActivityDay, personalRecords, progressionAdvice, recentStrengthCount, sessionVolume, type ProgressionAdvice } from "@/core/workout";
import { useLive } from "@/state/live";
import { useClock, usePrefs, useProfile } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { Badge, Button, Card, Empty, Group, Input, ListItem, Note, Row, Screen, Segmented, Stepper, T } from "@/ui/kit";
import { Bars } from "@/ui/charts";
import { ExerciseGuide } from "@/ui/workout/ExerciseGuide";

type Tab = "today" | "progress" | "plan" | "library";

export default function WorkoutTab() {
  const { t } = useT();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? "today");
  return (
    <Screen title={t("workout")} subtitle="Home · two 5 kg dumbbells">
      <Segmented<Tab> value={tab} onChange={setTab} scroll options={[
        { key: "today", label: "Today" }, { key: "progress", label: "Progress & PRs" }, { key: "plan", label: "Plan" }, { key: "library", label: "Exercises" },
      ]} />
      {tab === "today" && <Today />}
      {tab === "progress" && <ProgressTab />}
      {tab === "plan" && <PlanTab />}
      {tab === "library" && <Library />}
    </Screen>
  );
}

function Today() {
  const { today } = useClock();
  const prefs = usePrefs();
  const d = useLive(async (db) => ({
    plan: await db.workoutPlan.get(weekday(today)),
    session: await db.workoutSessions.where("date").equals(today).filter((s) => s.status !== "abandoned").first(),
    exercises: new Map((await db.exercises.toArray()).map((e) => [e.id, e])),
  }), [today]);
  if (!d || !prefs) return null;
  const { plan, session } = d;
  if (!plan || plan.type === "rest") {
    return <Card><Empty icon="moon-outline" title="Rest day" body="Rest is when muscles recover and grow. Eat your full meals, drink water and sleep well. Rest days never lower your consistency score." /></Card>;
  }
  if (plan.type !== "strength") return <ActivityDay plan={plan} done={session?.status === "completed" ? session.activityMinutes : null} exercises={d.exercises} />;
  const beginner = prefs.beginnerMode;
  const status = session?.status;
  return (
    <>
      <Card style={{ gap: 8 }}>
        <Row><T v="title2" style={{ flex: 1 }}>{plan.title}</T>{status === "completed" ? <Badge label="Done" /> : status ? <Badge label="In progress" tone="warn" /> : null}</Row>
        <T v="sub" c="text2">Warm-up ({plan.warmup.length}) · {plan.main.length} exercises · cool-down ({plan.cooldown.length}) · about 40 minutes</T>
        <Button title={status === "completed" ? "View workout" : status ? "Resume workout" : "Start workout"} icon={status ? "play" : "barbell"}
          onPress={() => router.push("/workout-session")} />
      </Card>
      <Group title="Main exercises">
        {plan.main.map((p) => {
          const e = d.exercises.get(p.exerciseId);
          return <ListItem key={p.exerciseId} title={e?.name ?? p.exerciseId} subtitle={e?.muscles.slice(0, 3).join(", ")}
            right={<T v="sub" c="text2">{beginner ? p.beginnerSets : p.sets} × {p.min}–{p.max}{e?.measure === "seconds" ? " s" : ""}{e?.perSide ? "/side" : ""}</T>}
            onPress={() => router.push({ pathname: "/exercise/[id]", params: { id: p.exerciseId } })} />;
        })}
      </Group>
    </>
  );
}

function ActivityDay({ plan, done, exercises }: { plan: WorkoutPlanDay; done: number | null; exercises: Map<string, Exercise> }) {
  const { today } = useClock();
  const [mins, setMins] = useState(plan.main[0]?.max ?? 20);
  const [notes, setNotes] = useState("");
  return (
    <>
      <Card style={{ gap: 10 }}>
        <T v="title2">{plan.title}</T>
        <T v="sub" c="text2">Easy effort: you should be able to talk. This helps recovery and appetite without burning much energy.</T>
        {done !== null ? <Badge label={`Logged · ${done} min`} /> : (
          <>
            <Stepper label="Minutes of activity" value={mins} onChange={setMins} step={5} min={5} max={180} unit="min" />
            <Input label="Notes (optional)" value={notes} onChangeText={setNotes} />
            <Button title="Mark done" icon="checkmark" onPress={() => run(() => logActivityDay(getDB(), today, mins, notes), "Activity logged")} />
          </>
        )}
      </Card>
      {plan.main.map((p) => {
        const e = exercises.get(p.exerciseId);
        return e ? <Card key={p.exerciseId} style={{ gap: 8 }}><T v="headline">{e.name} · {p.min}–{p.max} min</T><ExerciseGuide e={e} /></Card> : null;
      })}
    </>
  );
}

function ProgressTab() {
  const { today } = useClock();
  const profile = useProfile();
  const d = useLive(async (db) => {
    const plans = await db.workoutPlan.toArray();
    const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    const sets = await db.setLogs.toArray();
    const sessions = (await db.workoutSessions.where("status").equals("completed").toArray()).sort((a, b) => b.date.localeCompare(a.date));
    const recent = await recentStrengthCount(db, today);
    const sleeps = (await db.sleep.where("date").between(addDays(today, -2), today, true, true).toArray()).map((s) => s.minutes / 60);
    const seen = new Set<string>();
    const advice: ProgressionAdvice[] = [];
    for (const day of plans.filter((p) => p.type === "strength")) {
      for (const p of day.main) {
        const e = exercises.get(p.exerciseId);
        if (!e || seen.has(e.id)) continue;
        seen.add(e.id);
        const history = await exerciseHistory(db, e.id);
        advice.push(progressionAdvice({
          exercise: e, planned: p, history, recentStrengthSessions: recent,
          recentSleepHours: sleeps.length ? sleeps.reduce((a, b) => a + b, 0) / sleeps.length : null,
          currentTempo: history[0]?.sets.at(-1)?.tempo, dumbbellKg: profile?.dumbbellKg ?? 5,
        }));
      }
    }
    return { exercises, sets, sessions, advice };
  }, [today, profile?.dumbbellKg]);
  if (!d) return null;
  const prs = personalRecords(d.sets);
  const volume = d.sessions.filter((s) => s.type === "strength").slice(0, 14).reverse()
    .map((s) => ({ date: s.date, value: Math.round(sessionVolume(d.sets.filter((x) => x.sessionId === s.id))) }));

  const apply = (a: ProgressionAdvice) => {
    if (!a.proposal) return;
    const { note: _n, ...change } = a.proposal;
    const name = d.exercises.get(a.exerciseId)?.name ?? "this exercise";
    Alert.alert("Apply to plan?", `${a.title} for ${name}. Future workouts change; past sessions stay as logged.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Apply", onPress: () => run(async () => {
        const db = getDB();
        await db.transaction("rw", db.workoutPlan, async () => {
          for (const day of await db.workoutPlan.toArray()) {
            await db.workoutPlan.put({ ...day, main: day.main.map((m) => (m.exerciseId === a.exerciseId ? { ...m, ...change } : m)) });
          }
        });
      }, "Plan updated for future workouts") },
    ]);
  };
  const tone = (a: ProgressionAdvice) => a.action === "stop_pain" ? "danger" as const : ["hold", "reduce", "recover", "build_consistency"].includes(a.action) ? "muted" as const : "accent" as const;

  return (
    <>
      <T v="headline">Next steps (rule-based)</T>
      {d.advice.map((a) => (
        <Card key={a.exerciseId} style={{ gap: 6 }}>
          <Row>
            <View style={{ flex: 1 }}>
              <T v="caption" c="text2">{d.exercises.get(a.exerciseId)?.name}</T>
              <T v="headline">{a.title}</T>
            </View>
            <Badge label={a.action.replace(/_/g, " ")} tone={tone(a)} />
          </Row>
          <T v="sub" c="text2">{a.reason}</T>
          {a.proposal?.note ? <T v="sub">{a.proposal.note}</T> : null}
          {a.proposal && Object.keys(a.proposal).some((k) => k !== "note") && <Button small kind="secondary" icon="trending-up" title="Apply to my plan" onPress={() => apply(a)} />}
        </Card>
      ))}
      <Note icon="information-circle-outline">Progression only happens when your logged reps, effort (RIR), pain, sleep and consistency say you are ready, never just because time passed. Nothing changes unless you tap Apply.</Note>

      <Group title="Personal records">
        {prs.size === 0 ? <Empty icon="trophy-outline" title="No records yet" body="Log sets during a workout to see your bests." /> :
          [...prs.values()].map((p) => (
            <ListItem key={p.exerciseId} icon="trophy-outline" title={d.exercises.get(p.exerciseId)?.name ?? p.exerciseId}
              subtitle={p.date ? formatDay(p.date) : undefined}
              right={<T v="num">{p.bestReps !== null ? `${p.bestReps} reps` : `${p.bestSeconds} s`}</T>} />
          ))}
      </Group>
      {volume.length > 1 && (
        <Card style={{ gap: 6 }}>
          <T v="headline">Strength trend</T>
          <T v="caption" c="text2">Reps × kg per session (bodyweight sets count as 1 kg). Tap a bar.</T>
          <Bars data={volume} />
        </Card>
      )}
      <Group title="History">
        {d.sessions.length === 0 ? <Empty title="No workouts yet" icon="barbell-outline" /> :
          d.sessions.slice(0, 30).map((s) => {
            const ss = d.sets.filter((x) => x.sessionId === s.id);
            const pain = ss.some((x) => x.pain >= 4);
            return <ListItem key={s.id} icon={s.type === "strength" ? "barbell-outline" : "walk-outline"}
              title={`${formatDay(s.date, { weekday: "short", day: "numeric", month: "short" })} · ${s.title}`}
              subtitle={[pain ? "Pain logged" : "", s.notes].filter(Boolean).join(" · ") || undefined}
              right={<T v="sub" c="text2">{s.type === "strength" ? `${ss.length} sets` : `${s.activityMinutes} min`}</T>} />;
          })}
      </Group>
    </>
  );
}

function PlanTab() {
  const d = useLive(async (db) => ({ plan: await db.workoutPlan.toArray(), ex: new Map((await db.exercises.toArray()).map((e) => [e.id, e])) }), []);
  if (!d) return null;
  const byWd = new Map(d.plan.map((p) => [p.weekday, p]));
  return (
    <>
      {[1, 2, 3, 4, 5, 6, 0].map((wd) => {
        const p = byWd.get(wd);
        if (!p) return null;
        return (
          <Group key={wd} title={`${WEEKDAYS[wd]} · ${p.title}`}>
            {p.type === "strength" ? p.main.map((m, i) => (
              <ListItem key={m.exerciseId} title={d.ex.get(m.exerciseId)?.name ?? m.exerciseId}
                subtitle={`${m.sets} sets (beginner ${m.beginnerSets}) × ${m.min}–${m.max} · rest ${m.restSec}s`}
                onPress={() => router.push({ pathname: "/workout-plan", params: { wd: String(wd), idx: String(i) } })} />
            )) : <ListItem title={p.type === "rest" ? "Rest" : p.main.map((m) => d.ex.get(m.exerciseId)?.name).join(", ")} icon={p.type === "rest" ? "moon-outline" : "walk-outline"} />}
          </Group>
        );
      })}
      <Note>Tap an exercise to change sets, reps or rest. Changes apply to future workouts only; past sessions keep what you did.</Note>
    </>
  );
}

function Library() {
  const ex = useLive((db) => db.exercises.toArray(), []);
  if (!ex) return null;
  const groups: [Exercise["kind"], string][] = [["strength", "Strength"], ["warmup", "Warm-up"], ["cooldown", "Cool-down"], ["cardio", "Walking"], ["mobility", "Mobility"]];
  return (
    <>
      {groups.map(([k, l]) => {
        const list = ex.filter((e) => e.kind === k);
        if (!list.length) return null;
        return (
          <Group key={k} title={l}>
            {list.map((e) => <ListItem key={e.id} title={e.name} subtitle={`${e.muscles.join(", ")} · ${e.equipment}`}
              onPress={() => router.push({ pathname: "/exercise/[id]", params: { id: e.id } })} />)}
          </Group>
        );
      })}
      <Note icon="information-circle-outline">FitGain includes written step-by-step instructions only. No third-party images or videos are bundled, to avoid licensing issues.</Note>
    </>
  );
}
