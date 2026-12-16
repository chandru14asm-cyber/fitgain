import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { getDB } from "@/core/db";
import type { Exercise, WorkoutDayType, WorkoutPlanDay, WorkoutSession } from "@/core/types";
import { addDays, formatDay, todayKey as formatKeyNow, WEEKDAYS, WEEKDAYS_SHORT, weekday, weekStart } from "@/core/time";
import { choiceLabel, DAY_CHOICES, missedStrength, scheduleRange, setDayPlan } from "@/core/schedule";
import { useColors } from "@/ui/theme";
import { exerciseHistory, logActivityDay, personalRecords, progressionAdvice, recentStrengthCount, sessionVolume, type ProgressionAdvice } from "@/core/workout";
import { useLive } from "@/state/live";
import { describeGear } from "@/core/equipment";
import { useClock, usePrefs, useProfile } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { Badge, Button, Card, Empty, Group, IconButton, Input, ListItem, Note, Row, Screen, Segmented, Stepper, T } from "@/ui/kit";
import { Bars } from "@/ui/charts";
import { ExerciseGuide } from "@/ui/workout/ExerciseGuide";

type Tab = "today" | "progress" | "plan" | "library";

export default function WorkoutTab() {
  const { t } = useT();
  const params = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(params.tab ?? "today");
  const gear = useLive(async (db) => (await db.equipment.toArray()).filter((g) => g.active && g.type !== "bodyweight").map(describeGear).join(", ") || "bodyweight", []);
  return (
    <Screen title={t("workout")} subtitle={gear ? `Home · ${gear}` : "Home"}>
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
  const c = useColors();
  const [date, setDate] = useState(today);
  const [changing, setChanging] = useState(false);
  const ws = weekStart(date);
  const d = useLive(async (db) => ({
    days: await scheduleRange(db, addDays(ws, -2), 9),
    near: await scheduleRange(db, addDays(today, -2), 3),
    exercises: new Map((await db.exercises.toArray()).map((e) => [e.id, e])),
    startDate: (await db.profile.get("me"))?.startDate ?? null,
  }), [ws, today]);
  if (!d || !prefs) return null;
  const week = d.days.slice(2);
  const day = d.days.find((x) => x.date === date);
  const plan = day?.plan;
  const session = day?.session;
  const isToday = date === today;
  const missedRaw = isToday ? missedStrength(d.near, today) : null;
  // Don't count days before you started using the app.
  const missed = missedRaw && d.startDate && missedRaw >= d.startDate ? missedRaw : null;
  const label = isToday ? "Today" : date === addDays(today, -1) ? "Yesterday" : date === addDays(today, 1) ? "Tomorrow" : formatDay(date, { weekday: "long", day: "numeric", month: "short" });
  const choose = (type: WorkoutDayType | null) => run(() => setDayPlan(getDB(), date, type), type ? `${label}: ${choiceLabel(type)}` : `${label}: back to weekly plan`).then((ok) => { if (ok) setChanging(false); });

  return (
    <>
      <Card pad={false} style={{ paddingVertical: 10 }}>
        <Row style={{ justifyContent: "space-between", paddingHorizontal: 6 }}>
          <IconButton icon="chevron-back" label="Previous week" onPress={() => { setDate(addDays(date, -7)); setChanging(false); }} />
          <View style={{ alignItems: "center" }}>
            <T v="headline">{label}</T>
            <T v="caption" c="text2">Week of {formatDay(ws, { day: "numeric", month: "short" })}</T>
          </View>
          <IconButton icon="chevron-forward" label="Next week" onPress={() => { setDate(addDays(date, 7)); setChanging(false); }} />
        </Row>
        <Row gap={4} style={{ paddingHorizontal: 10, marginTop: 6 }}>
          {week.map((x) => {
            const on = x.date === date;
            const done = x.session?.status === "completed";
            const fg = on ? c.onAccent : undefined;
            return (
              <Pressable key={x.date} accessibilityRole="button" accessibilityState={{ selected: on }}
                accessibilityLabel={`${formatDay(x.date, { weekday: "long", day: "numeric", month: "long" })}: ${x.plan ? choiceLabel(x.plan.type) : "nothing planned"}${done ? ", done" : ""}${x.changed ? ", changed" : ""}`}
                onPress={() => { setDate(x.date); setChanging(false); }}
                style={{ flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 12, gap: 2, backgroundColor: on ? c.accent : "transparent" }}>
                <T v="caption" c={fg ?? "text2"}>{WEEKDAYS_SHORT[weekday(x.date)]}</T>
                <T v="headline" c={fg ?? (x.date === today ? "accent" : "text")}>{Number(x.date.slice(8))}</T>
                <Ionicons name={done ? "checkmark-circle" : (TYPE_ICON[x.plan?.type ?? "rest"] as never)} size={16} color={fg ?? (done ? c.accent : c.text2)} />
                <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: x.changed ? (fg ?? c.warn) : "transparent" }} />
              </Pressable>
            );
          })}
        </Row>
        <T v="caption" c="text3" style={{ textAlign: "center", marginTop: 4 }}>Tap a day to see or change it. A dot means you changed that day.</T>
      </Card>

      {missed && !changing && (
        <Card style={{ gap: 8 }}>
          <Row gap={8}><Ionicons name="alert-circle-outline" size={20} color={c.warn} /><T v="headline" style={{ flex: 1 }}>You missed {WEEKDAYS[weekday(missed)]}'s strength workout</T></Row>
          <T v="sub" c="text2">You can do it today instead. Today's {plan ? choiceLabel(plan.type).toLowerCase() : "plan"} will be replaced for today only.</T>
          <Button small title="Do the strength workout today" icon="barbell" onPress={() => choose("strength")} />
        </Card>
      )}

      <Card style={{ gap: 8 }}>
        <Row gap={8}>
          <View style={{ flex: 1 }}>
            <T v="caption" c="text2">{isToday ? "What to do today" : `Plan for ${label.toLowerCase()}`}</T>
            <T v="title2">{plan?.title ?? "Nothing planned"}</T>
          </View>
          {day?.changed && <Badge label="Changed" tone="warn" />}
          {session?.status === "completed" ? <Badge label="Done" /> : session ? <Badge label="In progress" tone="warn" /> : null}
        </Row>
        {!session && <Button small kind="secondary" icon={changing ? "close" : "swap-horizontal"} title={changing ? "Cancel" : "Change this day"} onPress={() => setChanging(!changing)} />}
        {changing && (
          <View style={{ gap: 6 }}>
            {DAY_CHOICES.map((ch) => {
              const current = plan?.type === ch.type;
              return <ListItem key={ch.type} icon={ch.icon as never} title={ch.label} subtitle={ch.hint}
                right={current ? <Badge label="Current" tone="muted" /> : undefined}
                onPress={current ? undefined : () => choose(ch.type)} />;
            })}
            {day?.changed && <Button small kind="secondary" icon="refresh" title="Go back to the weekly plan" onPress={() => choose(null)} />}
            <T v="caption" c="text3">This changes {label.toLowerCase()} only. Your weekly plan stays the same.</T>
          </View>
        )}
      </Card>

      {!changing && <DayBody date={date} isToday={isToday} plan={plan} session={session} exercises={d.exercises} beginner={prefs.beginnerMode} />}
    </>
  );
}

const TYPE_ICON: Record<WorkoutDayType, string> = { strength: "barbell-outline", walk_mobility: "walk-outline", run: "speedometer-outline", active_recovery: "leaf-outline", rest: "moon-outline" };

function DayBody({ date, isToday, plan, session, exercises, beginner }: { date: string; isToday: boolean; plan: WorkoutPlanDay | undefined; session: WorkoutSession | undefined; exercises: Map<string, Exercise>; beginner: boolean }) {
  if (!plan || plan.type === "rest") {
    return <Card><Empty icon="moon-outline" title="Rest day" body="Rest is when muscles recover and grow. Eat your full meals, drink water and sleep well. Rest days never lower your consistency score." /></Card>;
  }
  if (plan.type !== "strength") {
    if (!isToday) return <PreviewList plan={plan} exercises={exercises} date={date} />;
    return <ActivityDay plan={plan} done={session?.status === "completed" ? session.activityMinutes : null} exercises={exercises} />;
  }
  const status = session?.status;
  return (
    <>
      {isToday ? (
        <Card style={{ gap: 8 }}>
          <T v="sub" c="text2">Warm-up ({plan.warmup.length}) · {plan.main.length} exercises · cool-down ({plan.cooldown.length}) · about 40 minutes</T>
          <Button title={status === "completed" ? "View workout" : status ? "Resume workout" : "Start workout"} icon={status ? "play" : "barbell"}
            onPress={() => router.push("/workout-session")} />
        </Card>
      ) : <Note icon="time-outline">{date > formatKeyNow() ? "You can start this workout on the day." : "Past days can't be started. If you missed it, change today to a strength workout."}</Note>}
      <Group title="Main exercises">
        {plan.main.map((p) => {
          const e = exercises.get(p.exerciseId);
          return <ListItem key={p.exerciseId} title={e?.name ?? p.exerciseId} subtitle={e?.muscles.slice(0, 3).join(", ")}
            right={<T v="sub" c="text2">{beginner ? p.beginnerSets : p.sets} × {p.min}–{p.max}{e?.measure === "seconds" ? " s" : ""}{e?.perSide ? "/side" : ""}</T>}
            onPress={() => router.push({ pathname: "/exercise/[id]", params: { id: p.exerciseId } })} />;
        })}
      </Group>
    </>
  );
}

function PreviewList({ plan, exercises, date }: { plan: WorkoutPlanDay; exercises: Map<string, Exercise>; date: string }) {
  return (
    <>
      <Note icon="time-outline">{date > formatKeyNow() ? "You can log this on the day." : "This day has passed."}</Note>
      <Group title="Activities">
        {plan.main.map((p) => {
          const e = exercises.get(p.exerciseId);
          return <ListItem key={p.exerciseId} title={e?.name ?? p.exerciseId} subtitle={`${p.min}–${p.max} min`}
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
        <T v="sub" c="text2">{plan.type === "run"
          ? "Easy pace: you should be able to speak in short sentences. Walk whenever you need to. Running burns extra calories, so add a snack (e.g. banana + peanuts) today."
          : "Easy effort: you should be able to talk. This helps recovery and appetite without burning much energy."}</T>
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
      <Group>
        <ListItem icon="barbell-outline" title="Home equipment" subtitle="What you own and which exercises it allows" onPress={() => router.push("/equipment")} />
        <ListItem icon="scan-outline" title="Form assistant (experimental)" subtitle="Camera rep counter for 6 exercises; nothing is recorded" onPress={() => router.push("/form-assistant")} />
        <ListItem icon="library-outline" title="Exercise library" subtitle="Demonstrations, muscle maps, search, favourites" onPress={() => router.push("/exercise-library")} />
        <ListItem icon="cloud-download-outline" title="Download manager" subtitle="Offline videos, storage, missing videos" onPress={() => router.push("/media-downloads")} />
        <ListItem icon="videocam-outline" title="Video and voice settings" subtitle="Autoplay, speed, voice guidance (English/Tamil)" onPress={() => router.push("/media-settings")} />
        <ListItem icon="cloud-download-outline" title="Video downloads" subtitle="Offline clips, import, voice and video settings" onPress={() => router.push("/media-downloads")} />
      </Group>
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
      <Note icon="information-circle-outline">FitGain includes written step-by-step instructions and simple original diagrams. No third-party images or videos are bundled, to avoid licensing issues.</Note>
    </>
  );
}
