import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { addDays, formatTime12, weekday } from "@/core/time";
import { dayNutrients, mealCompletion, nextMeal } from "@/core/mealLog";
import { avg7, bmi, bmiCategory, dailyWeights, latestWeight } from "@/core/analytics";
import { loadRange } from "@/core/dayData";
import { planForDate } from "@/core/workout";
import { scoreRange, streaks } from "@/core/consistency";
import { evaluate } from "@/core/recommendations";
import { addWater } from "@/core/quick";
import { getDB } from "@/core/db";
import { useLive } from "@/state/live";
import { useClock, usePrefs, useProfile, useTargets } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { Badge, Bar, Button, Card, MacroBar, QuickAction, Ring, Row, Screen, Section, T } from "@/ui/kit";
import { Sparkline } from "@/ui/charts";
import { useColors } from "@/ui/theme";

export default function Home() {
  const c = useColors();
  const { today, minutes } = useClock();
  const { t, lang } = useT();
  const profile = useProfile();
  const prefs = usePrefs();
  const targets = useTargets(today);
  const d = useLive(async (db) => {
    const data = await loadRange(db, addDays(today, -59), today);
    const plan = await planForDate(db, today);
    const unread = (await db.notifications.toArray()).filter((n) => !n.read).length;
    return { data, plan, unread };
  }, [today]);

  if (!profile || !targets || !d) return <Screen title=" "><T c="text2">Loading…</T></Screen>;
  const { data, plan } = d;
  const meals = data.meals.get(today) ?? [];
  const n = dayNutrients(meals);
  const comp = mealCompletion(meals);
  const waterMl = (data.water.get(today) ?? []).reduce((a, w) => a + w.ml, 0);
  const sleep = data.sleep.get(today);
  const session = (data.sessions.get(today) ?? [])[0];
  const latest = latestWeight(data.weights);
  const current = latest?.kg ?? profile.startWeightKg;
  const tw = profile.targetWeights;
  const target = [tw.initial, tw.intermediate, tw.longTerm].find((x) => x > current) ?? tw.longTerm;
  const gained = current - profile.startWeightKg;
  const b = bmi(current, profile.heightCm);
  const bc = bmiCategory(b);
  const daily = dailyWeights(data.weights);
  const trend = Array.from({ length: 14 }, (_, i) => avg7(daily, addDays(today, i - 13), 1)).filter((x): x is number => x !== null);
  const wkA = avg7(daily, today);
  const wkB = avg7(daily, addDays(today, -7));
  const scores = scoreRange(data, today);
  const todayScore = scores.at(-1)!;
  const week = scores.slice(-7);
  const st = streaks(scores, today);
  const next = nextMeal(meals, minutes);
  const recs = evaluate(data, today, data.measurements).slice(0, 2);
  const hello = minutes < 720 ? "Good morning" : minutes < 1020 ? "Good afternoon" : "Good evening";
  const backupDue = prefs && prefs.backupReminderDays > 0 && data.weights.length > 0 &&
    (prefs.lastBackupAt ? Date.now() - Date.parse(prefs.lastBackupAt) > prefs.backupReminderDays * 86400000 : profile.startDate <= addDays(today, -prefs.backupReminderDays));
  const dateLabel = new Intl.DateTimeFormat(lang === "ta" ? "ta-IN" : "en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${today}T00:00:00Z`));

  return (
    <Screen
      title={`${hello}${profile.name ? `, ${profile.name}` : ""}`}
      subtitle={dateLabel}
      right={
        <Row gap={14}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Streak ${st.current} days`} onPress={() => router.push("/progress?tab=analytics")} style={{ alignItems: "flex-end" }}>
            <Row gap={4}><Ionicons name="flame" size={16} color={c.warn} /><T v="headline">{st.current}</T></Row>
            <T v="caption" c="text2">{t("streak")}</T>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={d.unread ? `Notifications, ${d.unread} unread` : "Notifications"} hitSlop={8} onPress={() => router.push("/notifications")}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.card, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: c.border }}>
            <Ionicons name="notifications-outline" size={22} color={c.text} />
            {d.unread > 0 && (
              <View style={{ position: "absolute", top: 4, right: 4, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.danger, alignItems: "center", justifyContent: "center" }}>
                <T v="caption" c="#fff" style={{ fontSize: 11, fontWeight: "700" }}>{d.unread > 9 ? "9+" : d.unread}</T>
              </View>
            )}
          </Pressable>
        </Row>
      }
    >
      {backupDue && (
        <Card onPress={() => router.push("/backup")} style={{ backgroundColor: c.warnSoft, borderColor: c.warn }}>
          <Row gap={10}>
            <Ionicons name="cloud-offline-outline" size={20} color={c.warn} />
            <T v="sub" style={{ flex: 1 }}><T v="sub" style={{ fontWeight: "700" }}>Back up your data. </T>{prefs?.lastBackupAt ? `Last backup was over ${prefs.backupReminderDays} days ago.` : "You haven't exported a backup yet."} Uninstalling the app deletes data that isn't backed up.</T>
          </Row>
        </Card>
      )}

      <Pressable onPress={() => router.push("/ask")} accessibilityRole="button" accessibilityLabel="Ask FitGain"
        style={{ flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: c.card, borderRadius: 14, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, minHeight: 46 }}>
        <Ionicons name="sparkles" size={18} color={c.accent} />
        <T v="sub" c="text2" style={{ flex: 1 }}>Ask FitGain… "protein left today?"</T>
        <Ionicons name="chevron-forward" size={16} color={c.text3} />
      </Pressable>

      {/* Weight */}
      <Card onPress={() => router.push("/progress")} accessibilityLabel="Weight details">
        <Row style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
          <View>
            <T v="caption" c="text2">Current weight</T>
            <T v="bigNum">{current.toFixed(1)}<T v="headline" c="text2"> kg</T></T>
            <T v="caption" c="text2">{latest ? (latest.date === today ? "logged today" : `last logged ${latest.date}`) : "starting weight"}</T>
          </View>
          <View style={{ alignItems: "flex-end" }}>
            <T v="caption" c="text2">Next milestone</T>
            <T v="title">{target} kg</T>
            <T v="caption" c="text2">then {tw.intermediate} → {tw.longTerm} kg</T>
          </View>
        </Row>
        <View style={{ marginTop: 12 }}>
          <Bar value={current - profile.startWeightKg} max={target - profile.startWeightKg} />
        </View>
        <Row gap={8} style={{ marginTop: 12 }}>
          <MiniStat label={t("gained")} value={`${gained >= 0 ? "+" : ""}${gained.toFixed(1)} kg`} tone={gained < 0 ? "danger" : "accent"} />
          <MiniStat label={t("toGo")} value={`${Math.max(0, target - current).toFixed(1)} kg`} />
          <MiniStat label={t("bmi")} value={b.toFixed(1)} sub={bc.label} />
        </Row>
        <Row style={{ justifyContent: "space-between", marginTop: 10 }}>
          <Sparkline values={trend} width={140} height={34} />
          <View style={{ alignItems: "flex-end" }}>
            <T v="caption" c="text2">7-day average, this week</T>
            <T v="sub" style={{ fontWeight: "700" }}>{wkA !== null && wkB !== null ? `${wkA - wkB >= 0 ? "+" : ""}${Math.round((wkA - wkB) * 1000)} g` : "Needs 3+ weigh-ins a week"}</T>
          </View>
        </Row>
        <T v="caption" c="text3" style={{ marginTop: 8 }}>BMI is a WHO adult category from height and weight only. It doesn't measure muscle or fat.</T>
      </Card>

      {/* Quick actions */}
      <Row gap={8}>
        <QuickAction icon="restaurant" label={t("logMeal")} onPress={() => router.push("/nutrition")} />
        <QuickAction icon="scale" label={t("logWeight")} onPress={() => router.push("/log-weight")} />
        <QuickAction icon="water" label={t("addWater")} tint={c.water} onPress={() => run(() => addWater(getDB(), 250), "+250 ml water")} />
        <QuickAction icon="barbell" label={t("startWorkout")} onPress={() => router.push(plan?.type === "strength" ? "/workout-session" : "/workout")} />
        <QuickAction icon="moon" label={t("logSleep")} onPress={() => router.push("/sleep")} />
      </Row>

      {/* Nutrition */}
      <Section title={t("today")} action={<Button small kind="ghost" title="Meals" icon="chevron-forward" onPress={() => router.push("/nutrition")} />}>
        <Card>
          <Row style={{ justifyContent: "space-around" }}>
            <Ring value={n.kcal} max={targets.kcal} size={116} stroke={11} label={t("calories")} color={n.kcal > targets.kcal * 1.1 ? c.warn : c.accent}>
              <T v="title2">{Math.round(n.kcal).toLocaleString("en-IN")}</T>
              <T v="caption" c="text2">/ {targets.kcal.toLocaleString("en-IN")}</T>
            </Ring>
            <Ring value={n.protein} max={targets.protein} size={116} stroke={11} label={t("protein")} color={c.protein}>
              <T v="title2">{Math.round(n.protein)} g</T>
              <T v="caption" c="text2">/ {targets.protein} g</T>
            </Ring>
          </Row>
          <View style={{ gap: 10, marginTop: 14 }}>
            <MacroBar label={t("carbs")} value={n.carbs} max={targets.carbs} color={c.carbs} />
            <MacroBar label={t("fat")} value={n.fat} max={targets.fat} color={c.fat} />
            <Row style={{ justifyContent: "space-between" }}>
              <T v="sub" c="text2">{t("fibre")}</T>
              <T v="sub" style={{ fontWeight: "600" }}>{Math.round(n.fibre)} g (target {targets.fibreMin}–{targets.fibreMax} g)</T>
            </Row>
          </View>
          <Row gap={8} style={{ marginTop: 12 }}>
            <MiniStat label={n.kcal <= targets.kcal ? "Calories left" : "Calories over"} value={`${Math.abs(Math.round(targets.kcal - n.kcal))}`} />
            <MiniStat label={n.protein <= targets.protein ? "Protein left" : "Protein over"} value={`${Math.abs(Math.round(targets.protein - n.protein))} g`} />
          </Row>
          <T v="caption" c="text3" style={{ marginTop: 8 }}>Only food you mark as eaten counts. Targets are adjustable estimates, not medical requirements.</T>
        </Card>
      </Section>

      {/* Meal timeline */}
      <Card>
        <Row style={{ justifyContent: "space-between", marginBottom: 10 }}>
          <T v="headline">{t("meals")}</T>
          <T v="sub" c="text2">{comp.done}/{comp.planned} done{comp.partial ? ` · ${comp.partial} partial` : ""}</T>
        </Row>
        <View style={{ gap: 2 }}>
          {meals.map((m) => {
            const done = m.status === "completed" || m.status === "replaced";
            const color = done ? c.accent : m.status === "partial" ? c.carbs : m.status === "skipped" ? c.danger : c.text3;
            const icon = done ? "checkmark-circle" : m.status === "partial" ? "ellipse-outline" : m.status === "skipped" ? "close-circle" : "ellipse-outline";
            const isNext = next?.id === m.id;
            return (
              <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={`${m.title} at ${formatTime12(m.time)}, ${m.status}`} onPress={() => router.push(`/meal/${m.id}`)}
                style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 12, backgroundColor: isNext ? c.accentSoft : pressed ? c.cardAlt : "transparent" })}>
                <Ionicons name={icon} size={22} color={color} />
                <T v="sub" c="text2" style={{ width: 66, fontVariant: ["tabular-nums"] }}>{formatTime12(m.time)}</T>
                <View style={{ flex: 1 }}>
                  <T v="callout" style={{ fontWeight: isNext ? "700" : "500" }} numberOfLines={1}>{m.title}</T>
                  {isNext && <T v="caption" c="accent" numberOfLines={1}>{t("nextMeal")} · {m.items.map((i) => (lang === "ta" && i.nameTa ? i.nameTa : i.name)).join(", ")}</T>}
                </View>
                <Ionicons name="chevron-forward" size={16} color={c.text3} />
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Row gap={12} style={{ alignItems: "stretch" }}>
        {/* Workout */}
        <Card style={{ flex: 1 }} onPress={() => router.push("/workout")}>
          <Row style={{ justifyContent: "space-between" }}>
            <T v="headline">{t("workout")}</T>
            {session?.status === "completed" && <Ionicons name="checkmark-circle" size={20} color={c.accent} />}
          </Row>
          <T v="callout" style={{ marginTop: 6, fontWeight: "600" }} numberOfLines={2}>{plan?.title ?? "–"}</T>
          <T v="caption" c="text2" style={{ marginTop: 2 }}>{plan?.type === "rest" ? "Rest day. Recovery builds muscle." : plan?.type === "strength" ? `${plan.main.length} exercises · ~40 min` : "20–30 min walk + mobility"}</T>
          {plan?.type === "strength" && session?.status !== "completed" && (
            <Button small title={session ? "Continue" : "Start"} style={{ marginTop: 10 }} onPress={() => router.push("/workout-session")} />
          )}
        </Card>
        {/* Sleep */}
        <Card style={{ flex: 1 }} onPress={() => router.push("/sleep")}>
          <T v="headline">{t("sleep")}</T>
          {sleep ? (
            <>
              <T v="title2" style={{ marginTop: 6 }}>{Math.floor(sleep.minutes / 60)}h {sleep.minutes % 60}m</T>
              <T v="caption" c="text2">{formatTime12(sleep.bedtime)} → {formatTime12(sleep.wake)}</T>
            </>
          ) : (
            <T v="caption" c="text2" style={{ marginTop: 6 }}>Last night isn't logged. Tap to add.</T>
          )}
          <T v="caption" c="text3" style={{ marginTop: 4 }}>Target {targets.sleepHours} h</T>
        </Card>
      </Row>

      {/* Water */}
      <Card>
        <Row style={{ justifyContent: "space-between", marginBottom: 8 }}>
          <Row gap={6}><Ionicons name="water" size={18} color={c.water} /><T v="headline">{t("water")}</T></Row>
          <T v="sub" c="text2">{waterMl} / {targets.waterMl} ml</T>
        </Row>
        <Bar value={waterMl} max={targets.waterMl} color={c.water} height={10} />
        <Row gap={8} style={{ marginTop: 12 }}>
          {[100, 250, 500].map((ml) => <Button key={ml} small kind="secondary" title={`+${ml}`} style={{ flex: 1 }} onPress={() => run(() => addWater(getDB(), ml), `+${ml} ml water`)} />)}
        </Row>
      </Card>

      {/* Daily score + week */}
      <Section title="Daily completion" action={<Button small kind="ghost" title="Details" icon="chevron-forward" onPress={() => router.push("/progress?tab=analytics")} />}>
        <Card>
          <Row gap={16}>
            <Ring value={todayScore.score} max={100} size={84} stroke={9}>
              <T v="title2">{todayScore.score}</T>
            </Ring>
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
              <T v="caption" c="text2">Best streak {st.best} days · a streak day scores 60+</T>
            </View>
          </Row>
        </Card>
      </Section>

      {/* Recommendations */}
      <Section title="Smart recommendations" action={<Button small kind="ghost" title="All" icon="chevron-forward" onPress={() => router.push("/insights")} />}>
        {recs.length === 0 ? (
          <Card><T v="sub" c="text2">No suggestions right now. Advice appears once there are about 2 weeks of weigh-ins and food logs.</T></Card>
        ) : recs.map((r) => (
          <Card key={r.ruleId} onPress={() => router.push("/insights")}>
            <Row gap={10} style={{ alignItems: "flex-start" }}>
              <Ionicons name={r.severity === "health" ? "medkit" : r.severity === "action" ? "bulb" : "information-circle"} size={20} color={r.severity === "health" ? c.danger : r.severity === "action" ? c.warn : c.text2} />
              <View style={{ flex: 1 }}>
                <T v="callout" style={{ fontWeight: "700" }}>{r.title}</T>
                <T v="sub" c="text2" numberOfLines={3}>{r.suggestion}</T>
              </View>
              {r.action?.type === "increase_kcal" && <Badge label="Needs approval" tone="warn" />}
            </Row>
          </Card>
        ))}
      </Section>
      <T v="caption" c="text3" center>All data stays on this phone.</T>
    </Screen>
  );
}

function MiniStat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "accent" | "danger" }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: c.cardAlt, borderRadius: 12, padding: 10 }}>
      <T v="caption" c="text2">{label}</T>
      <T v="num" c={tone}>{value}</T>
      {sub ? <T v="caption" c="text2" numberOfLines={1}>{sub}</T> : null}
    </View>
  );
}
