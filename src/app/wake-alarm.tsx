import { useEffect, useState } from "react";
import { Linking, Platform, View } from "react-native";
import { getDB } from "@/core/db";
import { defaultReminders } from "@/core/seed";
import { formatTime12, WEEKDAYS_SHORT } from "@/core/time";
import { useLive } from "@/state/live";
import { usePrefs } from "@/state/hooks";
import { run, toast } from "@/state/ui";
import { permissionStatus, requestPermission, syncReminders, type Permission } from "@/services/notifications";
import { Button, Card, Chip, Group, Note, Row, Screen, T, ToggleRow } from "@/ui/kit";
import { DateField } from "@/ui/DateField";

/**
 * Morning wake-up alarm. FitGain schedules it as a loud notification on this
 * phone (one per profile). On Android it can also be added to the Clock app,
 * which rings like a normal alarm even in silent mode.
 */
export default function WakeAlarm() {
  const prefs = usePrefs();
  const r = useLive(async (db) => (await db.reminders.get("rem_wake")) ?? null, []);
  const [perm, setPerm] = useState<Permission | null>(null);
  const [time, setTime] = useState<string | null>(null);
  const [days, setDays] = useState<number[] | null>(null);
  useEffect(() => { void permissionStatus().then(setPerm); }, []);
  if (r === undefined || !prefs) return null;
  const rem = r ?? defaultReminders().find((x) => x.id === "rem_wake")!;
  const t = time ?? rem.time;
  const d = days ?? rem.days;

  const save = (patch: { enabled?: boolean; time?: string; days?: number[] }) => run(async () => {
    const db = getDB();
    if (patch.enabled && perm !== "granted") {
      const p = await requestPermission();
      setPerm(p);
      if (p !== "granted") throw new Error("Allow notifications for FitGain to use the wake-up alarm.");
    }
    await db.reminders.put({ ...rem, ...patch });
    if (patch.enabled && !prefs.remindersEnabled) await db.preferences.update("prefs", { remindersEnabled: true });
    if (Platform.OS !== "web") await syncReminders(db);
  }, patch.enabled === false ? "Wake-up alarm off" : "Wake-up alarm saved");

  const addToClock = () => run(async () => {
    const [h, m] = t.split(":").map(Number);
    await Linking.sendIntent("android.intent.action.SET_ALARM", [
      { key: "android.intent.extra.alarm.HOUR", value: h },
      { key: "android.intent.extra.alarm.MINUTES", value: m },
      { key: "android.intent.extra.alarm.MESSAGE", value: "FitGain wake-up" },
    ]);
  });

  return (
    <Screen>
      <Group>
        <ToggleRow icon="alarm-outline" title="Wake-up alarm" subtitle={rem.enabled ? `${formatTime12(rem.time)} · ${rem.days.length === 7 ? "every day" : rem.days.map((x) => WEEKDAYS_SHORT[x]).join(", ")}` : "Off"}
          value={rem.enabled} onChange={(v) => void save({ enabled: v, time: t, days: d })} />
      </Group>
      <Card style={{ gap: 10 }}>
        <DateField label="Wake-up time" value={t} onChange={setTime} mode="time" />
        <T v="sub" c="text2">Days</T>
        <Row gap={4} wrap>
          {[1, 2, 3, 4, 5, 6, 0].map((x) => <Chip key={x} label={WEEKDAYS_SHORT[x]} on={d.includes(x)} onPress={() => setDays(d.includes(x) ? d.filter((y) => y !== x) : [...d, x].sort())} />)}
        </Row>
        <Button title="Save" icon="checkmark" disabled={!d.length} onPress={() => void save({ time: t, days: d, enabled: true })} />
        <T v="caption" c="text2">The alarm shows your first meal and today's workout. Quiet hours never silence it. It has Snooze and I'm up buttons.</T>
      </Card>
      {Platform.OS === "android" && (
        <Card style={{ gap: 8 }}>
          <T v="headline">Ring even on silent</T>
          <T v="sub" c="text2">A notification follows the phone's sound settings. To be sure it rings, also add the same time to your Clock app (choose the days there).</T>
          <Button kind="secondary" icon="alarm" title={`Add ${formatTime12(t)} to the Clock app`} onPress={() => void addToClock()} />
        </Card>
      )}
      {Platform.OS === "ios" && (
        <Note icon="information-circle-outline">
          On iPhone, an app's alert can't ring when the phone is on silent or in a Focus; only the Clock app's alarms can. If you need it to ring for sure, also set the same time in the Clock app.
        </Note>
      )}
      {perm === "denied" && (
        <View style={{ gap: 8 }}>
          <Note tone="warn" icon="notifications-off-outline">Notifications are off for FitGain, so the alarm can't ring.</Note>
          <Button kind="secondary" icon="settings-outline" title="Open Settings" onPress={() => { Linking.openSettings().catch(() => toast("Open Settings → FitGain → Notifications", "info")); }} />
        </View>
      )}
    </Screen>
  );
}
