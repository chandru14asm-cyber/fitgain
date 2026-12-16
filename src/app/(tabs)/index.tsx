import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { addDays } from "@/core/time";
import { loadRange } from "@/core/dayData";
import { planForDate } from "@/core/workout";
import { scoreRange, streaks } from "@/core/consistency";
import { evaluate } from "@/core/recommendations";
import { addWater } from "@/core/quick";
import { getDB } from "@/core/db";
import { activeGoals } from "@/core/personal/store";
import { primaryGoalKind, resolveDashboard, visibleWidgets } from "@/core/personal/dashboard";
import { currentPhase, phasePrimaryKind } from "@/core/personal/journey";
import { showWeightLadder } from "@/core/personal/metrics";
import { useLive } from "@/state/live";
import { useClock, usePrefs, useProfile, useTargets } from "@/state/hooks";
import { useT } from "@/state/i18n";
import { run } from "@/state/ui";
import { Badge, Button, Card, QuickAction, Row, Screen, Section, T } from "@/ui/kit";
import { renderWidget, tx, type Lang } from "@/ui/dashboard/widgets";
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
    const goals = await activeGoals(db);
    const hasStored = (await db.fitGoals.count()) > 0;
    const kind = (await phasePrimaryKind(db)) ?? primaryGoalKind(goals);
    const dash = await resolveDashboard(db, kind);
    const phase = await currentPhase(db);
    const exercises = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    return { data, plan, unread, goals, hasStored, dash, phase, exercises };
  }, [today]);

  if (!profile || !targets || !d) return <Screen title=" "><T c="text2">Loading…</T></Screen>;
  const { data } = d;
  const scores = scoreRange(data, today);
  const st = streaks(scores, today);
  const recs = evaluate(data, today, data.measurements).slice(0, 2);
  const hello = minutes < 720 ? tx(lang, "Good morning", "காலை வணக்கம்") : minutes < 1020 ? tx(lang, "Good afternoon", "மதிய வணக்கம்") : tx(lang, "Good evening", "மாலை வணக்கம்");
  const backupDue = prefs && prefs.backupReminderDays > 0 && data.weights.length > 0 &&
    (prefs.lastBackupAt ? Date.now() - Date.parse(prefs.lastBackupAt) > prefs.backupReminderDays * 86400000 : profile.startDate <= addDays(today, -prefs.backupReminderDays));
  const dateLabel = new Intl.DateTimeFormat(lang === "ta" ? "ta-IN" : "en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${today}T00:00:00Z`));
  const ctx = {
    today, minutes, lang: lang as Lang, profile, targets, data, plan: d.plan, exercises: d.exercises, phase: d.phase,
    weightLadder: showWeightLadder(d.goals, d.hasStored), t: t as never,
  };
  const keys = visibleWidgets(d.dash);
  const plan = d.plan;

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

      {/* Quick actions */}
      <Row gap={8}>
        <QuickAction icon="restaurant" label={t("logMeal")} onPress={() => router.push("/nutrition")} />
        <QuickAction icon="scale" label={t("logWeight")} onPress={() => router.push("/log-weight")} />
        <QuickAction icon="water" label={t("addWater")} tint={c.water} onPress={() => run(() => addWater(getDB(), 250), "+250 ml water")} />
        <QuickAction icon="barbell" label={t("startWorkout")} onPress={() => router.push(plan?.type === "strength" ? "/workout-session" : "/workout")} />
        <QuickAction icon="moon" label={t("logSleep")} onPress={() => router.push("/sleep")} />
      </Row>

      {keys.map((k) => <View key={k}>{renderWidget(k, ctx)}</View>)}

      <Pressable onPress={() => router.push("/dashboard-edit")} accessibilityRole="button" accessibilityLabel={tx(lang, "Customize dashboard", "டாஷ்போர்டை மாற்று")}
        style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}>
        <Ionicons name="options-outline" size={18} color={c.accent} />
        <T v="sub" c="accent">{tx(lang, "Customize dashboard", "டாஷ்போர்டை மாற்று")}</T>
      </Pressable>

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
