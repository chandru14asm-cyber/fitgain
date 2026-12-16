import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { formatTime12, weekday, addDays, rangeKeys } from "@/core/time";
import { dayNutrients, mealCompletion, nextMeal } from "@/core/mealLog";
import { avg7, bmi, bmiCategory, dailyWeights, latestWeight } from "@/core/analytics";
import { scoreRange, streaks } from "@/core/consistency";
import { addWater } from "@/core/quick";
import { getDB } from "@/core/db";
import type { RangeData } from "@/core/dayData";
import type { Exercise, Profile, Targets, WorkoutPlanDay } from "@/core/types";
import type { FitPhase, WidgetKey } from "@/core/personal/types";
import { WIDGET_INFO } from "@/core/personal/dashboard";
import { PHASE_INFO } from "@/core/personal/journey";
import { run } from "@/state/ui";
import { Badge, Bar, Button, Card, MacroBar, Ring, Row, Section, T } from "@/ui/kit";
import { Sparkline } from "@/ui/charts";
import { useColors } from "@/ui/theme";

export type Lang = "en" | "ta";
export const tx = (lang: string, en: string, ta: string) => (lang === "ta" ? ta : en);

export interface WidgetCtx {
  today: string;
  minutes: number;
  lang: Lang;
  profile: Profile;
  targets: Targets;
  data: RangeData;
  plan: WorkoutPlanDay | undefined;
  exercises: Map<string, Exercise>;
  phase: FitPhase | null;
  /** weight targets/ladder shown only for a weight-gain goal (or before any goal exists) */
  weightLadder: boolean;
  t: (k: never) => string;
}

export function MiniStat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "accent" | "danger" }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.cardAlt, borderRadius: 12, padding: 10 }}>
      <T v="caption" c="text2">{label}</T>
      <T v="num" c={tone}>{value}</T>
      {sub ? <T v="caption" c="text2" numberOfLines={1}>{sub}</T> : null}
    </View>
  );
}

const sessionsIn = (d: RangeData, from: string, to: string) => rangeKeys(from, to).flatMap((k) => d.sessions.get(k) ?? []).filter((s) => s.status === "completed");

function Simple({ k, ctx, value, sub, href, empty }: { k: WidgetKey; ctx: WidgetCtx; value?: string; sub: string; href?: string; empty?: boolean }) {
  const info = WIDGET_INFO[k];
  const c = useColors();
  const title = tx(ctx.lang, info.title, info.titleTa);
  return (
    <Card onPress={href ? () => router.push(href as never) : undefined} accessibilityLabel={`${title}. ${empty ? "" : value ?? ""} ${sub}`}>
      <Row gap={8}><Ionicons name={info.icon as never} size={18} color={c.accent} /><T v="headline">{title}</T></Row>
      {value ? <T v="title2" style={{ marginTop: 6 }}>{value}</T> : null}
      <T v="caption" c="text2" style={{ marginTop: 2 }}>{sub}</T>
    </Card>
  );
}

function WeightWidget({ ctx }: { ctx: WidgetCtx }) {
  const { data, profile, today, lang } = ctx;
  const latest = latestWeight(data.weights);
  const current = latest?.kg ?? profile.startWeightKg;
  const daily = dailyWeights(data.weights);
  const trend = Array.from({ length: 14 }, (_, i) => avg7(daily, addDays(today, i - 13), 1)).filter((x): x is number => x !== null);
  const wkA = avg7(daily, today), wkB = avg7(daily, addDays(today, -7));
  const b = bmi(current, profile.heightCm);
  const tw = profile.targetWeights;
  const target = ctx.weightLadder ? [tw.initial, tw.intermediate, tw.longTerm].find((x) => x > current) ?? tw.longTerm : null;
  const gained = current - profile.startWeightKg;
  return (
    <Card onPress={() => router.push("/progress")} accessibilityLabel="Weight details">
      <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
        <View>
          <T v="caption" c="text2">{tx(lang, "Current weight", "தற்போதைய எடை")}</T>
          <T v="bigNum">{current.toFixed(1)}<T v="headline" c="text2"> kg</T></T>
          <T v="caption" c="text2">{latest ? (latest.date === today ? "logged today" : `last logged ${latest.date}`) : "starting weight"}</T>
        </View>
        {target !== null && (
          <View style={{ alignItems: "flex-end" }}>
            <T v="caption" c="text2">Next milestone</T>
            <T v="title">{target} kg</T>
            <T v="caption" c="text2">then {tw.intermediate} → {tw.longTerm} kg</T>
          </View>
        )}
      </Row>
      {target !== null && <View style={{ marginTop: 12 }}><Bar value={current - profile.startWeightKg} max={target - profile.startWeightKg} /></View>}
      <Row gap={8} style={{ marginTop: 12 }}>
        {target !== null && <MiniStat label="Gained" value={`${gained >= 0 ? "+" : ""}${gained.toFixed(1)} kg`} tone={gained < 0 ? "danger" : "accent"} />}
        {target !== null && <MiniStat label="To go" value={`${Math.max(0, target - current).toFixed(1)} kg`} />}
        <MiniStat label="BMI" value={b.toFixed(1)} sub={bmiCategory(b).label} />
      </Row>
      <Row style={{ justifyContent: "space-between", marginTop: 10 }}>
        <Sparkline values={trend} width={140} height={34} />
        <View style={{ alignItems: "flex-end" }}>
          <T v="caption" c="text2">7-day average, this week</T>
          <T v="sub" style={{ fontWeight: "700" }}>{wkA !== null && wkB !== null ? `${wkA - wkB >= 0 ? "+" : ""}${Math.round((wkA - wkB) * 1000)} g` : "Needs 3+ weigh-ins a week"}</T>
        </View>
      </Row>
      <T v="caption" c="text3" style={{ marginTop: 8 }}>Weights are measured. BMI is a rough adult screening number from height and weight only; it doesn't measure muscle or fat.</T>
    </Card>
  );
}

function NutritionWidget({ ctx }: { ctx: WidgetCtx }) {
  const c = useColors();
  const { targets, data, today, lang } = ctx;
  const n = dayNutrients(data.meals.get(today) ?? []);
  return (
    <Section title={tx(lang, "Today", "இன்று")} action={<Button small kind="ghost" title="Meals" icon="chevron-forward" onPress={() => router.push("/nutrition")} />}>
      <Card>
        <Row style={{ justifyContent: "space-around" }}>
          <Ring value={n.kcal} max={targets.kcal} size={116} stroke={11} label="Calories" color={n.kcal > targets.kcal * 1.1 ? c.warn : c.accent}>
            <T v="title2">{Math.round(n.kcal).toLocaleString("en-IN")}</T>
            <T v="caption" c="text2">/ {targets.kcal.toLocaleString("en-IN")}</T>
          </Ring>
          <Ring value={n.protein} max={targets.protein} size={116} stroke={11} label="Protein" color={c.protein}>
            <T v="title2">{Math.round(n.protein)} g</T>
            <T v="caption" c="text2">/ {targets.protein} g</T>
          </Ring>
        </Row>
        <View style={{ gap: 10, marginTop: 14 }}>
          <MacroBar label="Carbs" value={n.carbs} max={targets.carbs} color={c.carbs} />
          <MacroBar label="Fat" value={n.fat} max={targets.fat} color={c.fat} />
          <Row style={{ justifyContent: "space-between" }}>
            <T v="sub" c="text2">Fibre</T>
            <T v="sub" style={{ fontWeight: "600" }}>{Math.round(n.fibre)} g (target {targets.fibreMin}–{targets.fibreMax} g)</T>
          </Row>
        </View>
        <T v="caption" c="text3" style={{ marginTop: 8 }}>Only food you mark as eaten counts. Targets are adjustable estimates, not medical requirements.</T>
      </Card>
    </Section>
  );
}

function MealsWidget({ ctx }: { ctx: WidgetCtx }) {
  const c = useColors();
  const { data, today, minutes, lang } = ctx;
  const meals = data.meals.get(today) ?? [];
  const comp = mealCompletion(meals);
  const next = nextMeal(meals, minutes);
  return (
    <Card>
      <Row style={{ justifyContent: "space-between", marginBottom: 10 }}>
        <T v="headline">{tx(lang, "Meals", "உணவு")}</T>
        <T v="sub" c="text2">{comp.done}/{comp.planned} done{comp.partial ? ` · ${comp.partial} partial` : ""}</T>
      </Row>
      <View style={{ gap: 2 }}>
        {meals.map((m) => {
          const done = m.status === "completed" || m.status === "replaced";
          const color = done ? c.accent : m.status === "partial" ? c.carbs : m.status === "skipped" ? c.danger : c.text3;
          const icon = done ? "checkmark-circle" : m.status === "skipped" ? "close-circle" : "ellipse-outline";
          const isNext = next?.id === m.id;
          return (
            <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={`${m.title} at ${formatTime12(m.time)}, ${m.status}`} onPress={() => router.push(`/meal/${m.id}`)}
              style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, paddingHorizontal: 8, borderRadius: 12, backgroundColor: isNext ? c.accentSoft : pressed ? c.cardAlt : "transparent" })}>
              <Ionicons name={icon} size={22} color={color} />
              <T v="sub" c="text2" style={{ width: 66, fontVariant: ["tabular-nums"] }}>{formatTime12(m.time)}</T>
              <View style={{ flex: 1 }}>
                <T v="callout" style={{ fontWeight: isNext ? "700" : "500" }} numberOfLines={1}>{m.title}</T>
                {isNext && <T v="caption" c="accent" numberOfLines={1}>Next · {m.items.map((i) => (lang === "ta" && i.nameTa ? i.nameTa : i.name)).join(", ")}</T>}
              </View>
              <Ionicons name="chevron-forward" size={16} color={c.text3} />
            </Pressable>
          );
        })}
        {meals.length === 0 && <T v="sub" c="text2">No meals planned today.</T>}
      </View>
    </Card>
  );
}

function WorkoutWidget({ ctx }: { ctx: WidgetCtx }) {
  const c = useColors();
  const { plan, data, today } = ctx;
  const session = (data.sessions.get(today) ?? [])[0];
  return (
    <Card onPress={() => router.push("/workout")}>
      <Row style={{ justifyContent: "space-between" }}>
        <T v="headline">{tx(ctx.lang, "Today's workout", "இன்றைய பயிற்சி")}</T>
        {session?.status === "completed" && <Ionicons name="checkmark-circle" size={20} color={c.accent} />}
      </Row>
      <T v="callout" style={{ marginTop: 6, fontWeight: "600" }} numberOfLines={2}>{plan?.title ?? "–"}</T>
      <T v="caption" c="text2" style={{ marginTop: 2 }}>{!plan ? "No plan for today." : plan.type === "rest" ? "Rest day. Recovery is part of training." : plan.type === "strength" ? `${plan.main.length} exercises` : "Easy movement and mobility"}</T>
      {plan?.type === "strength" && session?.status !== "completed" && <Button small title={session ? "Continue" : "Start"} style={{ marginTop: 10 }} onPress={() => router.push("/workout-session")} />}
    </Card>
  );
}

function SleepWidget({ ctx }: { ctx: WidgetCtx }) {
  const sleep = ctx.data.sleep.get(ctx.today);
  return (
    <Card onPress={() => router.push("/sleep")}>
      <T v="headline">{tx(ctx.lang, "Sleep", "தூக்கம்")}</T>
      {sleep ? (
        <>
          <T v="title2" style={{ marginTop: 6 }}>{Math.floor(sleep.minutes / 60)}h {sleep.minutes % 60}m</T>
          <T v="caption" c="text2">{formatTime12(sleep.bedtime)} → {formatTime12(sleep.wake)}</T>
        </>
      ) : <T v="caption" c="text2" style={{ marginTop: 6 }}>Last night isn't logged. Tap to add.</T>}
      <T v="caption" c="text3" style={{ marginTop: 4 }}>Target {ctx.targets.sleepHours} h</T>
    </Card>
  );
}

function WaterWidget({ ctx }: { ctx: WidgetCtx }) {
  const c = useColors();
  const ml = (ctx.data.water.get(ctx.today) ?? []).reduce((a, w) => a + w.ml, 0);
  return (
    <Card>
      <Row style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <Row gap={6}><Ionicons name="water" size={18} color={c.water} /><T v="headline">{tx(ctx.lang, "Water", "தண்ணீர்")}</T></Row>
        <T v="sub" c="text2">{ml} / {ctx.targets.waterMl} ml</T>
      </Row>
      <Bar value={ml} max={ctx.targets.waterMl} color={c.water} height={10} />
      <Row gap={8} style={{ marginTop: 12 }}>
        {[100, 250, 500].map((v) => <Button key={v} small kind="secondary" title={`+${v}`} style={{ flex: 1 }} onPress={() => run(() => addWater(getDB(), v), `+${v} ml water`)} />)}
      </Row>
    </Card>
  );
}

function HabitsWidget({ ctx }: { ctx: WidgetCtx }) {
  const c = useColors();
  const { data, today, lang } = ctx;
  const scores = scoreRange(data, today);
  const todayScore = scores.at(-1)!;
  const week = scores.slice(-7);
  const st = streaks(scores, today);
  return (
    <Section title={tx(lang, "Daily completion", "தினசரி நிறைவு")} action={<Button small kind="ghost" title="Details" icon="chevron-forward" onPress={() => router.push("/progress?tab=analytics")} />}>
      <Card>
        <Row gap={16}>
          <Ring value={todayScore.score} max={100} size={84} stroke={9}><T v="title2">{todayScore.score}</T></Ring>
          <View style={{ flex: 1, gap: 6 }}>
            <T v="caption" c="text2">This week</T>
            <Row gap={6} style={{ alignItems: "flex-end", height: 48 }}>
              {week.map((s) => (
                <View key={s.date} style={{ flex: 1, alignItems: "center", gap: 3 }}>
                  <View style={{ width: "70%", height: Math.max(3, (s.score / 100) * 40), borderRadius: 4, backgroundColor: s.date === today ? c.accent : s.score >= 60 ? c.accent + "99" : c.track }} />
                  <T v="caption" c="text3">{["S", "M", "T", "W", "T", "F", "S"][weekday(s.date)]}</T>
                </View>
              ))}
            </Row>
            <T v="caption" c="text2">Best streak {st.best} days · a streak day scores 60+. Days you didn't log aren't counted as missed.</T>
          </View>
        </Row>
      </Card>
    </Section>
  );
}

export function renderWidget(key: WidgetKey, ctx: WidgetCtx) {
  const { data, today, targets, lang } = ctx;
  const wkFrom = addDays(today, -6);
  const week = sessionsIn(data, wkFrom, today);
  const mins = (s: { activityMinutes: number; startedAt: number; endedAt: number | null }) => s.activityMinutes || (s.endedAt ? Math.round((s.endedAt - s.startedAt) / 60000) : 0);
  switch (key) {
    case "weight_trend": return <WeightWidget ctx={ctx} />;
    case "nutrition_today": return <NutritionWidget ctx={ctx} />;
    case "meal_adherence": return <MealsWidget ctx={ctx} />;
    case "next_workout": return <WorkoutWidget ctx={ctx} />;
    case "sleep": return <SleepWidget ctx={ctx} />;
    case "hydration": return <WaterWidget ctx={ctx} />;
    case "habits": return <HabitsWidget ctx={ctx} />;
    case "protein": {
      const n = dayNutrients(data.meals.get(today) ?? []);
      return <Simple k={key} ctx={ctx} value={`${Math.round(n.protein)} / ${targets.protein} g`} sub={n.protein >= targets.protein ? "Target reached for today" : `${Math.round(targets.protein - n.protein)} g to go. Only food marked as eaten counts.`} href="/nutrition" />;
    }
    case "next_meal": {
      const nm = nextMeal(data.meals.get(today) ?? [], ctx.minutes);
      return <Simple k={key} ctx={ctx} value={nm ? nm.title : "All meals done"} sub={nm ? formatTime12(nm.time) : "Nothing else planned today"} href="/nutrition" />;
    }
    case "strength": {
      const n = week.filter((s) => s.type === "strength").length;
      const pain = data.sets.filter((s) => s.date >= wkFrom && s.pain >= 4).length;
      return <Simple k={key} ctx={ctx} value={`${n} strength ${n === 1 ? "session" : "sessions"} this week`} sub={pain ? "You reported pain on some sets. Keep loads the same until it settles." : n ? "Progress is shown in Workout → Progress." : "No strength session logged this week yet."} href="/workout" />;
    }
    case "recovery": {
      const sl = data.sleep.get(today) ?? data.sleep.get(addDays(today, -1));
      const pain = data.sets.filter((s) => s.date >= wkFrom && s.pain >= 4).length;
      const rest = rangeKeys(wkFrom, today).filter((d) => (data.dayOverrides.get(d) ?? data.plan.get(weekday(d))?.type) === "rest").length;
      return <Simple k={key} ctx={ctx} value={sl ? `${Math.floor(sl.minutes / 60)}h ${sl.minutes % 60}m sleep` : "Sleep not logged"} sub={`${rest} planned rest ${rest === 1 ? "day" : "days"} this week${pain ? ` · pain reported on ${pain} sets` : ""}`} href="/sleep" />;
    }
    case "workout_volume": {
      const sets = data.sets.filter((s) => s.date >= wkFrom);
      const kg = Math.round(sets.reduce((a, s) => a + s.weightKg * (s.reps ?? 0), 0));
      return <Simple k={key} ctx={ctx} value={`${sets.length} sets`} sub={kg ? `${kg.toLocaleString("en-IN")} kg lifted in total (weight × reps), last 7 days` : "Bodyweight and timed sets have no load total"} href="/workout" empty={!sets.length} />;
    }
    case "exercise_history": {
      const last = rangeKeys(addDays(today, -59), today).flatMap((d) => data.sessions.get(d) ?? []).filter((s) => s.status === "completed").sort((a, b) => b.startedAt - a.startedAt).slice(0, 3);
      return <Simple k={key} ctx={ctx} value={last.length ? last.map((s) => s.title).join(" · ") : undefined} sub={last.length ? last.map((s) => s.date).join(" · ") : "Completed sessions will appear here."} href="/workout" />;
    }
    case "muscle_groups": {
      const by = new Map<string, number>();
      for (const s of data.sets.filter((x) => x.date >= wkFrom)) for (const m of ctx.exercises.get(s.exerciseId)?.muscles ?? []) by.set(m, (by.get(m) ?? 0) + 1);
      const top = [...by].sort((a, b) => b[1] - a[1]).slice(0, 5);
      return <Simple k={key} ctx={ctx} value={top.length ? top.map(([m, n]) => `${m} ${n}`).join(" · ") : undefined} sub={top.length ? "Sets per muscle group, last 7 days (from the exercise library)" : "Log sets in a strength session to see which muscles you trained."} href="/body-map" />;
    }
    case "activity": {
      const dayMin = (data.sessions.get(today) ?? []).filter((s) => s.status === "completed").reduce((a, s) => a + mins(s), 0);
      const wk = week.reduce((a, s) => a + mins(s), 0);
      return <Simple k={key} ctx={ctx} value={`${dayMin} min today`} sub={`${wk} min over the last 7 days (minutes you entered or session length)`} href="/workout" />;
    }
    case "workout_consistency": {
      const per = [0, 1, 2, 3].map((i) => sessionsIn(data, addDays(today, -6 - i * 7), addDays(today, -i * 7)).length).reverse();
      return <Simple k={key} ctx={ctx} value={per.join(" · ")} sub="Completed sessions per week, oldest to newest (last 4 weeks)" href="/workout" />;
    }
    case "training_time": {
      const wk = week.reduce((a, s) => a + mins(s), 0);
      return <Simple k={key} ctx={ctx} value={`${wk} min`} sub="Training time in the last 7 days" href="/workout" />;
    }
    case "distance": {
      const km = week.reduce((a, s) => { const m = /(\d+(?:\.\d+)?)\s*km/i.exec(s.notes); return a + (m ? Number(m[1]) : 0); }, 0);
      return <Simple k={key} ctx={ctx} value={km ? `${km.toFixed(1)} km` : undefined} sub={km ? "From distances you wrote in session notes, last 7 days" : "Add a distance to a session note (for example “3.2 km”) and it is totalled here."} href="/workout" />;
    }
    case "cardio_sessions": {
      const n = week.filter((s) => s.type === "run" || s.type === "walk_mobility").length;
      return <Simple k={key} ctx={ctx} value={`${n} this week`} sub="Walks and runs completed in the last 7 days" href="/workout" />;
    }
    case "mobility": {
      const n = week.filter((s) => s.type === "walk_mobility" || s.type === "active_recovery").length;
      return <Simple k={key} ctx={ctx} value={`${n} this week`} sub="Mobility and recovery sessions in the last 7 days" href="/workout" />;
    }
    case "grocery": return <Simple k={key} ctx={ctx} sub={tx(lang, "Shopping list, kitchen stock and spending", "மளிகைப் பட்டியல், சமையலறை இருப்பு, செலவு")} href="/grocery" />;
    case "journey": {
      const p = ctx.phase;
      return <Simple k={key} ctx={ctx} value={p ? p.name : "Not started"} sub={p ? `Since ${p.startDate}${p.reviewDate ? ` · review ${p.reviewDate}` : ""}` : "Start your first phase in the journey timeline."} href="/journey" />;
    }
  }
}

export { PHASE_INFO, Badge };
