import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, Pressable, View } from "react-native";
import { getDB } from "@/core/db";
import { ACHIEVEMENTS, markAchievementSeen } from "@/core/achievements";
import { completeMeal, dayNutrients, mealPlannedNutrients, restoreMeal, skipMeal } from "@/core/mealLog";
import { getNotifSettings, saveNotifSettings, type NotifSettings, type PopupKind } from "@/core/notifySettings";
import { choosePopup, ESSENTIAL_POPUPS, markPopupShown, popupFacts, POPUP_LABEL, saveCheckIn, snoozePopup, type PopupChoice } from "@/core/popups";

import { loadRange, targetsFor } from "@/core/dayData";
import { buildWeeklyReport } from "@/core/report";
import { addDays, formatTime12, minutesNow, todayKey, weekStart } from "@/core/time";
import { effectivePlan } from "@/core/schedule";
import type { AchievementRecord } from "@/core/types";
import { useLive } from "@/state/live";
import { useOverlay } from "@/state/overlay";
import { haptic, run, runUndo, toast } from "@/state/ui";
import { Button, Row, T } from "../kit";
import { MacroLine } from "../food";
import { useColors } from "../theme";
import { AchievementCard, Sheet } from "./Sheet";

const ICON: Record<PopupKind, "sunny" | "heart" | "restaurant" | "barbell" | "stats-chart" | "moon" | "bulb" | "cart"> = {
  briefing: "sunny", checkin: "heart", pendingMeal: "restaurant", pendingWorkout: "barbell", weekly: "stats-chart", evening: "moon", recommendation: "bulb", grocery: "cart",
};

/**
 * Shows at most one thing at a time: an unseen achievement first, otherwise
 * the single most relevant smart pop-up. Checked when the app opens or comes
 * back to the foreground, never in a loop.
 */
export function OverlayHost() {
  const forced = useOverlay((s) => s.forced);
  const clearForced = useOverlay((s) => s.clear);
  const tick = useOverlay((s) => s.checkTick);
  const [choice, setChoice] = useState<PopupChoice | null>(null);
  const [settings, setSettings] = useState<NotifSettings | null>(null);
  const unseen = useLive((db) => db.achievements.toArray().then((a) => a.filter((x) => !x.seen).sort((x, y) => x.unlockedAt - y.unlockedAt)), []);
  const ach: AchievementRecord | undefined = unseen?.[0];

  const check = async (force: PopupKind | null) => {
    const db = getDB();
    const s = await getNotifSettings(db);
    setSettings(s);
    const f = await popupFacts(db, todayKey(), minutesNow());
    let c = choosePopup(f, s);
    if (force) c = { kind: force, key: force === "weekly" ? weekStart(f.today) : f.today, mealId: f.meals.find((m) => m.status === "upcoming")?.id };
    if (c) { if (!force) await markPopupShown(db, c); setChoice(c); }
  };

  useEffect(() => {
    const t = setTimeout(() => check(null).catch(() => {}), 1200); // let the first screen render
    const sub = AppState.addEventListener("change", (st) => { if (st === "active") check(null).catch(() => {}); });
    return () => { clearTimeout(t); sub.remove(); };
  }, []);
  useEffect(() => { if (tick) check(null).catch(() => {}); }, [tick]);
  useEffect(() => { if (forced) { check(forced).catch(() => {}); clearForced(); } }, [forced]);

  // achievements win over pop-ups, and only one modal is ever on screen
  if (ach && settings?.categories.milestone !== false) {
    const def = ACHIEVEMENTS.find((a) => a.id === ach.id);
    return <AchievementCard visible title={ach.title} body={ach.body} icon={(def?.icon ?? "trophy") as never} animate={settings?.achievementAnimations ?? true}
      onClose={() => { haptic.success(); markAchievementSeen(getDB(), ach.id).catch(() => {}); }} />;
  }
  if (ach && settings && settings.categories.milestone === false) { markAchievementSeen(getDB(), ach.id).catch(() => {}); }
  if (!choice || !settings) return null;
  const close = () => setChoice(null);
  return <PopupSheet choice={choice} settings={settings} onClose={close} />;
}

function PopupSheet({ choice, settings, onClose }: { choice: PopupChoice; settings: NotifSettings; onClose: () => void }) {
  const db = getDB();
  const essential = ESSENTIAL_POPUPS.includes(choice.kind);
  const go = (url: string) => { onClose(); setTimeout(() => router.push(url as never), 250); };
  const snooze = async () => { await snoozePopup(db, choice, 60); toast("I'll remind you in an hour", "info"); onClose(); };
  const off = async () => { await saveNotifSettings(db, { popupOff: [...settings.popupOff, choice.kind] }); toast(`${POPUP_LABEL[choice.kind]} pop-ups turned off. Turn them back on in Notification settings.`, "info"); onClose(); };
  const secondary = (
    <Row gap={8}>
      <View style={{ flex: 1 }}><Button kind="secondary" small title="Remind me in 1 h" icon="time-outline" onPress={snooze} /></View>
      <View style={{ flex: 1 }}><Button kind="ghost" small title="Dismiss" onPress={onClose} /></View>
    </Row>
  );
  const offLink = !essential && (
    <Pressable accessibilityRole="button" onPress={off} style={{ alignSelf: "center", padding: 6 }}><T v="caption" c="text3">Don't show {POPUP_LABEL[choice.kind].toLowerCase()} pop-ups</T></Pressable>
  );
  const Body = BODIES[choice.kind];
  return <Body choice={choice} settings={settings} onClose={onClose} go={go} secondary={secondary} offLink={offLink || null} />;
}

type BodyProps = { choice: PopupChoice; settings: NotifSettings; onClose: () => void; go: (u: string) => void; secondary: React.ReactNode; offLink: React.ReactNode };

function Briefing({ onClose, go, secondary, offLink, settings }: BodyProps) {
  const today = todayKey();
  const d = useLive(async (db) => {
    const meals = (await db.mealLogs.where("date").equals(today).toArray()).filter((m) => m.source === "plan").sort((a, b) => a.time.localeCompare(b.time));
    const planned = meals.reduce((a, m) => { const n = mealPlannedNutrients(m); return { kcal: a.kcal + n.kcal, protein: a.protein + n.protein }; }, { kcal: 0, protein: 0 });
    const plan = await effectivePlan(db, today);
    const weighed = (await db.weights.where("date").equals(today).count()) > 0;
    const t = targetsFor(await db.targets.toArray(), today);
    const checked = !!(await db.meta.get(`checkin:${today}`));
    return { meals, planned, plan, weighed, t, checked };
  }, [today]);
  if (!d) return null;
  const next = d.meals.find((m) => m.status === "upcoming");
  const tasks = [
    !d.weighed && "Weigh in (after the toilet, before food)",
    `Drink ${(d.t.waterMl / 1000).toFixed(1)} L of water`,
    !d.checked && "Do your 20-second health check-in",
  ].filter(Boolean) as string[];
  return (
    <Sheet visible onClose={onClose} icon="sunny" eyebrow="Morning briefing" title="Your plan for today"
      footer={<><Button title="Start my day" icon="checkmark" onPress={onClose} />{secondary}{offLink}</>}>
      <Card2 title={`${d.meals.length} meals · ${Math.round(d.planned.kcal)} kcal · ${Math.round(d.planned.protein)} g protein`}
        sub={next ? `Next: ${next.title} at ${formatTime12(next.time)}` : "All meals logged"} onPress={() => go("/nutrition")} />
      <Card2 title={d.plan ? d.plan.title : "Nothing planned"} sub={d.plan?.type === "rest" ? "Rest day: eat well and sleep well" : "Workout tab has the details"} onPress={() => go("/workout")} />
      {tasks.map((t) => <Row key={t} gap={8}><T c="accent">•</T><T v="sub" style={{ flex: 1 }}>{t}</T></Row>)}
      {settings.motivational && <T v="caption" c="text2">Steady beats fast. Eat your planned meals and the progress follows.</T>}
    </Sheet>
  );
}

const SCALES: { key: "energy" | "appetite" | "sleepQuality" | "soreness"; label: string; low: string; high: string }[] = [
  { key: "energy", label: "Energy", low: "Very low", high: "Great" },
  { key: "appetite", label: "Appetite", low: "Poor", high: "Very good" },
  { key: "sleepQuality", label: "Sleep quality", low: "Bad", high: "Great" },
  { key: "soreness", label: "Muscle soreness", low: "None", high: "Very sore" },
];

function CheckInBody({ onClose, secondary, offLink }: BodyProps) {
  const c = useColors();
  const [v, setV] = useState<Record<string, number>>({});
  const done = SCALES.every((s) => v[s.key]);
  const save = async () => {
    const ok = await run(() => saveCheckIn(getDB(), todayKey(), { energy: v.energy, appetite: v.appetite, sleepQuality: v.sleepQuality, soreness: v.soreness }), "Check-in saved");
    if (!ok) return;
    if (v.soreness >= 4) toast("Very sore today? You can switch today's workout to a walk or rest in the Workout tab.", "info");
    else if (v.appetite <= 2) toast("Low appetite: try smaller, more frequent meals and a milkshake. Note it if it lasts.", "info");
    onClose();
  };
  return (
    <Sheet visible onClose={onClose} icon="heart" eyebrow="Daily check-in" title="How are you feeling today?"
      footer={<><Button title="Save check-in" icon="checkmark" disabled={!done} onPress={save} />{secondary}{offLink}</>}>
      {SCALES.map((s) => (
        <View key={s.key} style={{ gap: 6 }}>
          <Row style={{ justifyContent: "space-between" }}><T v="headline">{s.label}</T><T v="caption" c="text2">{s.low} → {s.high}</T></Row>
          <Row gap={6}>
            {[1, 2, 3, 4, 5].map((n) => {
              const on = v[s.key] === n;
              return (
                <Pressable key={n} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${s.label} ${n} of 5`}
                  onPress={() => { haptic.tap(); setV({ ...v, [s.key]: n }); }}
                  style={{ flex: 1, minHeight: 46, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accent : c.card, borderWidth: 1, borderColor: on ? c.accent : c.border }}>
                  <T v="headline" c={on ? c.onAccent : "text"}>{n}</T>
                </Pressable>
              );
            })}
          </Row>
        </View>
      ))}
    </Sheet>
  );
}

function PendingMeal({ choice, onClose, go, secondary }: BodyProps) {
  const meal = useLive((db) => db.mealLogs.get(choice.mealId ?? ""), [choice.mealId]);
  if (!meal) return null;
  const n = mealPlannedNutrients(meal);
  return (
    <Sheet visible onClose={onClose} icon="restaurant" eyebrow={`${meal.title} · ${formatTime12(meal.time)}`} title={`Did you have ${meal.title.toLowerCase()}?`}
      footer={<>
        <Button title="Yes, log as planned" icon="checkmark-done" onPress={async () => { const snap = meal; await runUndo(() => completeMeal(getDB(), meal.id), `${meal.title} saved`, () => restoreMeal(getDB(), snap)); onClose(); }} />
        <Row gap={8}>
          <View style={{ flex: 1 }}><Button kind="secondary" small title="Ate something else" onPress={() => go(`/meal/${meal.id}`)} /></View>
          <View style={{ flex: 1 }}><Button kind="secondary" small title="Skipped it" onPress={async () => { const snap = meal; await runUndo(() => skipMeal(getDB(), meal.id), `${meal.title} marked skipped`, () => restoreMeal(getDB(), snap)); onClose(); }} /></View>
        </Row>
        {secondary}
      </>}>
      <T v="sub" c="text2">It isn't logged yet. That doesn't mean you missed it, so just tell me what happened.</T>
      {meal.items.filter((i) => i.plannedQty > 0).map((i) => <T key={i.id} v="sub">• {i.name}</T>)}
      <MacroLine n={n} />
    </Sheet>
  );
}

function PendingWorkout({ onClose, go, secondary }: BodyProps) {
  const plan = useLive((db) => effectivePlan(db, todayKey()), []);
  if (!plan) return null;
  return (
    <Sheet visible onClose={onClose} icon="barbell" eyebrow="Today's training" title={plan.title}
      footer={<>
        <Button title={plan.type === "strength" ? "Start workout" : "Open today's activity"} icon="play" onPress={() => go(plan.type === "strength" ? "/workout-session" : "/workout")} />
        <Button kind="secondary" small title="Change today (walk, run or rest)" onPress={() => go("/workout")} />
        {secondary}
      </>}>
      <T v="sub" c="text2">{plan.type === "strength" ? "About 40 minutes with your dumbbells. If you trained elsewhere or feel unwell, change today instead." : "Keep it easy. You should be able to talk."}</T>
    </Sheet>
  );
}

function Evening({ onClose, go, secondary, offLink, settings }: BodyProps) {
  const today = todayKey();
  const d = useLive(async (db) => {
    const meals = (await db.mealLogs.where("date").equals(today).toArray()).filter((m) => m.source === "plan" || m.status !== "upcoming");
    const all = await db.mealLogs.where("date").equals(today).toArray();
    const water = (await db.water.where("date").equals(today).toArray()).reduce((a, w) => a + w.ml, 0);
    const t = targetsFor(await db.targets.toArray(), today);
    const plan = await effectivePlan(db, today);
    const done = !!(await db.workoutSessions.where("date").equals(today).filter((s) => s.status === "completed").first());
    return { meals, n: dayNutrients(all), water, t, plan, done };
  }, [today]);
  if (!d) return null;
  const logged = d.meals.filter((m) => m.status !== "upcoming").length;
  const plannedCount = d.meals.filter((m) => m.source === "plan").length;
  const rows: [string, string][] = [
    ["Meals logged", `${logged} of ${plannedCount}`],
    ["Calories", `${Math.round(d.n.kcal)} of ${d.t.kcal} kcal`],
    ["Protein", `${Math.round(d.n.protein)} of ${d.t.protein} g`],
    ["Water", `${(d.water / 1000).toFixed(1)} of ${(d.t.waterMl / 1000).toFixed(1)} L`],
    ["Training", d.plan?.type === "rest" ? "Rest day" : d.done ? `${d.plan?.title ?? "Workout"} done` : `${d.plan?.title ?? "Workout"} not logged`],
  ];
  const pending = plannedCount - logged;
  return (
    <Sheet visible onClose={onClose} icon="moon" eyebrow="Evening review" title="How today went"
      footer={<><Button title={pending > 0 ? "Log remaining meals" : "Looks good"} icon={pending > 0 ? "restaurant" : "checkmark"} onPress={() => (pending > 0 ? go("/nutrition") : onClose())} />{secondary}{offLink}</>}>
      {rows.map(([k, v]) => <Row key={k} style={{ justifyContent: "space-between" }}><T v="sub" c="text2">{k}</T><T v="headline">{v}</T></Row>)}
      {pending > 0 && <T v="caption" c="text2">Unlogged meals aren't counted as missed. Log them if you ate them, so your totals are right.</T>}
      {settings.motivational && pending === 0 && <T v="caption" c="text2">Every meal logged today. That's the habit that drives progress.</T>}
    </Sheet>
  );
}

function Weekly({ onClose, go, secondary, offLink }: BodyProps) {
  const today = todayKey();
  const ws = addDays(weekStart(today), -7);
  const r = useLive(async (db) => {
    const data = await loadRange(db, addDays(ws, -7), addDays(ws, 6));
    const ex = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    return buildWeeklyReport(data, ws, ex, today);
  }, [ws, today]);
  if (!r) return null;
  const rows: [string, string][] = [
    ["Weight change", r.weightChange !== null ? `${r.weightChange >= 0 ? "+" : ""}${r.weightChange.toFixed(1)} kg` : "Not enough weigh-ins"],
    ["Meals logged", `${r.mealsCompleted} of ${r.mealsPlanned}`],
    ["Workouts", `${r.workoutsCompleted} of ${r.workoutsPlanned}`],
    ["Avg protein", r.avgProtein !== null ? `${Math.round(r.avgProtein)} g/day` : "–"],
  ];
  return (
    <Sheet visible onClose={onClose} icon="stats-chart" eyebrow="Weekly progress" title="Last week at a glance"
      footer={<><Button title="Open full report" icon="document-text" onPress={() => go(`/reports?week=${ws}`)} />{secondary}{offLink}</>}>
      {rows.map(([k, v]) => <Row key={k} style={{ justifyContent: "space-between" }}><T v="sub" c="text2">{k}</T><T v="headline">{v}</T></Row>)}
      {r.suggestions[0] && <T v="sub">{r.suggestions[0]}</T>}
    </Sheet>
  );
}

function RecommendationBody({ choice, onClose, go, secondary, offLink }: BodyProps) {
  const rec = useLive((db) => db.recommendations.get(choice.recId ?? ""), [choice.recId]);
  if (!rec) return null;
  return (
    <Sheet visible onClose={onClose} icon="bulb" eyebrow={rec.severity === "health" ? "Health note" : "Recommendation"} title={rec.title}
      footer={<><Button title="See all recommendations" icon="bulb" onPress={() => go("/insights")} />{secondary}{offLink}</>}>
      <T v="sub" c="text2">{rec.reason}</T>
      <T v="sub">{rec.suggestion}</T>
      <T v="caption" c="text3">Suggestions only. Nothing changes unless you approve it.</T>
    </Sheet>
  );
}

function Grocery({ onClose, go, secondary, offLink }: BodyProps) {
  return (
    <Sheet visible onClose={onClose} icon="cart" eyebrow="Kitchen check" title="Tomorrow's meals need a few things"
      footer={<><Button title="Open grocery list" icon="cart" onPress={() => go("/grocery")} />{secondary}{offLink}</>}>
      <T v="sub" c="text2">Based on tomorrow's plan and your kitchen inventory, some items are missing or low.</T>
    </Sheet>
  );
}

function Card2({ title, sub, onPress }: { title: string; sub: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ backgroundColor: c.card, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: c.border, gap: 2 }}>
      <T v="headline">{title}</T>
      <T v="sub" c="text2">{sub}</T>
    </Pressable>
  );
}

const BODIES: Record<PopupKind, (p: BodyProps) => React.ReactNode> = {
  briefing: Briefing, checkin: CheckInBody, pendingMeal: PendingMeal, pendingWorkout: PendingWorkout,
  weekly: Weekly, evening: Evening, recommendation: RecommendationBody, grocery: Grocery,
};

