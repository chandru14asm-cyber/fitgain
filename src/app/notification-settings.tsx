import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, Linking, Platform, View } from "react-native";
import { getDB } from "@/core/db";
import { DEFAULT_NOTIF_SETTINGS, getNotifSettings, MODE_CATEGORIES, MODE_INFO, saveNotifSettings, type NotifMode, type NotifSettings, type PopupKind } from "@/core/notifySettings";
import { ESSENTIAL_POPUPS, POPUP_LABEL } from "@/core/popups";
import type { NotifCategory } from "@/core/types";
import { usePrefs } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run, toast, useUI } from "@/state/ui";
import { permissionStatus, requestPermission, syncReminders, type Permission } from "@/services/notifications";
import { DateField } from "@/ui/DateField";
import { endCookingActivity, endWorkoutActivity } from "@/services/liveActivity";
import { Button, Card, Group, ListItem, Note, Row, Screen, Segmented, Stepper, T, ToggleRow } from "@/ui/kit";

const CAT_LABEL: Partial<Record<NotifCategory, string>> = {
  meal: "Meal reminders", water: "Water reminders", workout: "Workout reminders", rest_timer: "Rest timer alerts", sleep: "Sleep reminders",
  weight: "Weigh-in reminders", grocery: "Grocery reminders and alerts", report: "Weekly report", milestone: "Achievements and milestones",
  recommendation: "Recommendations", briefing: "Morning briefing", summary: "Evening summary", checkin: "Daily health check-in", meal_prep: "Meal prep (soaking, batter, curd…)",
};

export default function NotificationSettings() {
  const prefs = usePrefs();
  const s = useLive((db) => getNotifSettings(db), []);
  const [perm, setPerm] = useState<Permission | null>(null);
  useEffect(() => {
    if (Platform.OS === "web") return;
    const r = () => permissionStatus().then(setPerm).catch(() => {});
    r();
    const sub = AppState.addEventListener("change", (x) => x === "active" && r());
    return () => sub.remove();
  }, []);
  if (!s || !prefs) return null;

  const save = async (patch: Partial<NotifSettings>, msg?: string) => {
    const ok = await run(async () => {
      const next = await saveNotifSettings(getDB(), patch);
      useUI.setState({ hapticsOn: next.haptics });
      if (Platform.OS !== "web") await syncReminders(getDB());
    }, msg);
    return ok;
  };
  const cat = (k: NotifCategory, v: boolean) => save({ categories: { ...s.categories, [k]: v } });
  const allowedByMode = (k: NotifCategory) => MODE_CATEGORIES[s.mode].includes(k);
  const popupOn = (k: PopupKind) => !s.popupOff.includes(k);

  return (
    <Screen>
      {Platform.OS !== "web" && perm !== "granted" && (
        <Card style={{ gap: 8 }}>
          <T v="headline">Notifications are off for FitGain</T>
          <T v="sub" c="text2">Reminders are scheduled on this phone by {Platform.OS === "ios" ? "iOS" : "Android"}. They work offline and with the app closed, but only if you allow them.</T>
          {perm === "denied"
            ? <Button title="Open phone settings" icon="settings" onPress={() => Linking.openSettings()} />
            : <Button title="Allow notifications" icon="notifications" onPress={async () => { const p = await requestPermission(); setPerm(p); if (p === "granted") { await getDB().preferences.update("prefs", { remindersEnabled: true }); await syncReminders(getDB()); toast("Reminders on"); } }} />}
        </Card>
      )}

      <Group>
        <ToggleRow icon="notifications" title="Reminders" subtitle="Master switch for all device notifications" value={prefs.remindersEnabled}
          onChange={(v) => run(async () => { await getDB().preferences.update("prefs", { remindersEnabled: v }); if (Platform.OS !== "web") await syncReminders(getDB()); }, v ? "Reminders on" : "Reminders off")} />
      </Group>

      <Card style={{ gap: 8 }}>
        <T v="headline">How much should FitGain remind you?</T>
        <Segmented<NotifMode> value={s.mode} onChange={(m) => save({ mode: m }, `${MODE_INFO[m].label} mode`)} options={(["minimal", "balanced", "detailed"] as NotifMode[]).map((m) => ({ key: m, label: MODE_INFO[m].label }))} />
        <T v="sub" c="text2">{MODE_INFO[s.mode].hint}</T>
      </Card>

      <Group title="Categories" footer="Greyed-out categories are not part of the current mode. Switch to Detailed to use everything you've turned on.">
        {(Object.keys(CAT_LABEL) as NotifCategory[]).map((k) => (
          <ToggleRow key={k} title={CAT_LABEL[k]!} subtitle={allowedByMode(k) ? undefined : `Not in ${MODE_INFO[s.mode].label} mode`} value={s.categories[k] !== false} onChange={(v) => cat(k, v)} />
        ))}
      </Group>

      <Group title="Timing" footer="Meal reminders follow each meal's time (change it on the meal). Water repeats on the interval you set in Reminder times.">
        <ListItem icon="time" title="Reminder times and frequency" subtitle="Meal, water, workout, weigh-in, sleep and more" onPress={() => router.push("/reminders")} />
        <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
          <Stepper label="Snooze length" value={s.snoozeMin} step={5} min={5} max={120} unit="min" onChange={(v) => save({ snoozeMin: v })} />
        </View>
        <ToggleRow title="One gentle follow-up for meals" subtitle="45 min after a meal reminder, only if that meal still isn't logged. Off by default." value={s.followUps} onChange={(v) => save({ followUps: v })} />
      </Group>

      <Group title="Quiet hours" footer="No routine reminders in this window. The rest timer you start yourself still alerts.">
        <ToggleRow icon="moon" title="Quiet hours" value={s.quietHours.enabled} onChange={(v) => save({ quietHours: { ...s.quietHours, enabled: v } })} />
        {s.quietHours.enabled && (
          <View style={{ paddingHorizontal: 16, paddingBottom: 8 }}>
            <DateField mode="time" label="From" value={s.quietHours.start} onChange={(v) => save({ quietHours: { ...s.quietHours, start: v } })} />
            <DateField mode="time" label="Until" value={s.quietHours.end} onChange={(v) => save({ quietHours: { ...s.quietHours, end: v } })} />
          </View>
        )}
      </Group>

      <Group title="Sound and feel" footer={Platform.OS === "ios" ? "On iPhone, vibration follows your phone's sound and haptics settings." : undefined}>
        <ToggleRow icon="volume-high" title="Sound" value={s.sound} onChange={(v) => save({ sound: v })} />
        <ToggleRow icon="phone-portrait" title="Vibration" value={s.vibration} onChange={(v) => save({ vibration: v })} />
        <ToggleRow icon="hand-left" title="Haptic feedback in the app" value={s.haptics} onChange={(v) => save({ haptics: v })} />
        <ToggleRow icon="sparkles" title="Achievement animations" value={s.achievementAnimations} onChange={(v) => save({ achievementAnimations: v })} />
        <ToggleRow icon="chatbubble-ellipses" title="Motivational messages" value={s.motivational} onChange={(v) => save({ motivational: v })} />
      </Group>

      <Group title="App-opening pop-ups" footer="Only one pop-up at a time, the most relevant for the moment. Each one can be snoozed or dismissed.">
        <ToggleRow icon="albums" title="Smart pop-ups when you open the app" value={s.openPopups} onChange={(v) => save({ openPopups: v })} />
        <ToggleRow title="Morning briefing" subtitle="Once a day, in the morning" value={s.dailyBriefing} onChange={(v) => save({ dailyBriefing: v })} />
        <ToggleRow title="Evening summary" subtitle="Pop-up and notification at the time below" value={s.eveningSummary} onChange={(v) => save({ eveningSummary: v })} />
        {s.eveningSummary && <View style={{ paddingHorizontal: 16 }}><DateField mode="time" label="Evening summary time" value={s.eveningTime} onChange={(v) => save({ eveningTime: v })} /></View>}
        <ToggleRow title="Weekly review" subtitle="Weekly report notification and summary pop-up" value={s.weeklyReview} onChange={(v) => save({ weeklyReview: v })} />
        {(Object.keys(POPUP_LABEL) as PopupKind[]).filter((k) => !["briefing", "evening", "weekly"].includes(k)).map((k) => (
          <ToggleRow key={k} title={POPUP_LABEL[k]} subtitle={ESSENTIAL_POPUPS.includes(k) ? "Recommended" : undefined} value={popupOn(k)}
            onChange={(v) => save({ popupOff: v ? s.popupOff.filter((x) => x !== k) : [...s.popupOff, k] })} />
        ))}
      </Group>

      <Row gap={8}>
        <View style={{ flex: 1 }}><Button kind="secondary" small icon="refresh" title="Reset to defaults" onPress={() => save(DEFAULT_NOTIF_SETTINGS, "Notification settings reset")} /></View>
      </Row>
      <Note icon="information-circle-outline">Everything here stays on this phone. Notifications are local: no server, no account and no internet needed. FitGain plans reminders for the next few days and re-plans them each time you open the app or log something, so open it at least every 2–3 days to keep reminders coming.</Note>
      {Platform.OS === "ios" && <LiveActivityToggle />}
    </Screen>
  );
}

function LiveActivityToggle() {
  const on = useLive(async (db) => (await db.meta.get("liveActivities"))?.value !== false, []);
  if (on === undefined) return null;
  return (
    <Group title="Live Activities" footer="Shows the current exercise, set and rest countdown, or the cooking step and timer, on the Lock Screen and Dynamic Island. Needs iOS 16.2 or later.">
      <ToggleRow icon="phone-portrait-outline" title="Workout and cooking Live Activities" value={on} onChange={(v) => { void getDB().meta.put({ key: "liveActivities", value: v }); if (!v) { void endWorkoutActivity(); void endCookingActivity(); } }} />
    </Group>
  );
}
