import { router } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, Linking, Platform, View } from "react-native";
import { getDB } from "@/core/db";
import { nextOccurrence, remindersToIcs } from "@/core/reminders";
import { formatTime12, WEEKDAYS_SHORT } from "@/core/time";
import type { Reminder } from "@/core/types";
import { useLive } from "@/state/live";
import { usePrefs } from "@/state/hooks";
import { run, toast } from "@/state/ui";
import { shareText } from "@/services/files";
import { Notifications, permissionStatus, requestPermission, snooze, syncReminders, type Permission } from "@/services/notifications";
import { reminderRoute } from "@/core/reminders";
import { Button, Card, Chip, Group, Input, Note, Row, Screen, T, ToggleRow } from "@/ui/kit";
import { DateField } from "@/ui/DateField";

export default function Reminders() {
  const prefs = usePrefs();
  const list = useLive((db) => db.reminders.toArray(), []);
  const [perm, setPerm] = useState<Permission | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const refresh = () => { permissionStatus().then(setPerm); Notifications.getAllScheduledNotificationsAsync().then((n) => setPending(n.filter((x) => x.identifier.startsWith("rem:")).length)); };
  useEffect(() => { refresh(); const s = AppState.addEventListener("change", (st) => st === "active" && refresh()); return () => s.remove(); }, []);
  if (!list || !prefs) return null;

  const resync = async (msg?: string) => {
    const r = await run(() => syncReminders(getDB()));
    if (r && typeof r === "object") {
      setPending(r.scheduled);
      if (msg) toast(r.dropped ? `${msg}. ${r.dropped} reminders skipped (iPhone limit)` : msg);
    }
  };
  const update = async (id: string, patch: Partial<Reminder>) => {
    await run(() => getDB().reminders.update(id, patch));
    await resync();
  };
  const order: Reminder["kind"][] = ["wake", "meal", "water", "workout", "weight", "sleep", "grocery", "review", "custom"];
  const sorted = [...list].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.time.localeCompare(b.time));

  return (
    <Screen>
      <ListItemLink />
      <Card style={{ gap: 6 }} onPress={() => router.push("/wake-alarm")}>
        <T v="headline">Wake-up alarm</T>
        <T v="sub" c="text2">Set a morning alarm time and days. On Android you can also add it to the Clock app.</T>
      </Card>
      {perm !== "granted" && (
        <Card style={{ gap: 8 }}>
          <T v="headline">Allow notifications</T>
          <T v="sub" c="text2">Reminders are scheduled by {Platform.OS === "ios" ? "iOS" : "Android"} on this phone, so they arrive even when FitGain is closed, offline or after a restart. No server is used.</T>
          {perm === "denied"
            ? <Button title="Open Settings" icon="settings" onPress={() => Linking.openSettings()} />
            : <Button title="Allow notifications" icon="notifications" onPress={async () => { const p = await requestPermission(); setPerm(p); if (p === "granted") { await getDB().preferences.update("prefs", { remindersEnabled: true }); await resync("Reminders on"); } }} />}
        </Card>
      )}
      <Group footer={perm === "granted" ? `${pending ?? 0} reminders scheduled on this phone.` : undefined}>
        <ToggleRow icon="notifications" title="All reminders" value={prefs.remindersEnabled}
          onChange={async (v) => { await run(() => getDB().preferences.update("prefs", { remindersEnabled: v })); await resync(v ? "Reminders on" : "Reminders off"); }} />
      </Group>
      <Group title="Reminders" footer="Tap a reminder to change its time and days. From a notification you can also tap Snooze 10 min.">
        {sorted.map((r) => (
          <View key={r.id}>
            <ToggleRow title={r.label} subtitle={describe(r)} value={r.enabled} onChange={(v) => update(r.id, { enabled: v })} />
            <Row style={{ paddingHorizontal: 16, paddingBottom: 8, marginTop: -6 }} gap={8}>
              <Chip icon={open === r.id ? "chevron-up" : "create-outline"} label={open === r.id ? "Close" : "Edit"} onPress={() => setOpen(open === r.id ? null : r.id)} />
              {r.enabled && perm === "granted" && prefs.remindersEnabled && (
                <Chip icon="alarm-outline" label="Remind in 10 min" onPress={() => run(() => snooze(r.id, r.label, "Snoozed reminder", reminderRoute(r.kind)), "Snoozed for 10 minutes")} />
              )}
            </Row>
            {open === r.id && <Editor r={r} onSave={async (patch) => { await update(r.id, patch); setOpen(null); }} />}
          </View>
        ))}
      </Group>
      <Card style={{ gap: 8 }}>
        <T v="headline">Check it works</T>
        <T v="sub" c="text2">Sends one test notification in 5 seconds. Lock the phone to see it arrive.</T>
        <Button small kind="secondary" icon="paper-plane-outline" title="Send test notification" disabled={perm !== "granted"}
          onPress={() => run(() => Notifications.scheduleNotificationAsync({ content: { title: "FitGain test", body: "Notifications are working.", data: { url: "/reminders" } }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5 } }), "Test scheduled")} />
        <Button small kind="secondary" icon="calendar-outline" title="Export to Calendar (.ics)" onPress={() => run(async () => shareText("fitgain-reminders.ics", remindersToIcs(list.filter((r) => r.enabled)), "text/calendar", "public.calendar-event"))} />
      </Card>
      <Note>iPhone allows 64 scheduled notifications per app. FitGain uses one repeating notification per reminder time, so the default plan uses 23. If you add many water times, the least important are skipped and FitGain tells you.</Note>
    </Screen>
  );
}

function describe(r: Reminder) {
  const days = r.days.length === 7 ? "Every day" : r.days.map((d) => WEEKDAYS_SHORT[d]).join(", ");
  const time = r.intervalMin > 0 && r.endTime ? `${formatTime12(r.time)}–${formatTime12(r.endTime)} every ${r.intervalMin} min` : formatTime12(r.time);
  const next = r.enabled ? nextOccurrence(r) : null;
  return `${time} · ${days}${next ? ` · next ${new Date(next).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })}` : ""}`;
}

function Editor({ r, onSave }: { r: Reminder; onSave: (p: Partial<Reminder>) => void }) {
  const [time, setTime] = useState(r.time);
  const [end, setEnd] = useState(r.endTime ?? "21:00");
  const [interval, setInterval] = useState(String(r.intervalMin || ""));
  const [days, setDays] = useState<number[]>(r.days);
  const [label, setLabel] = useState(r.label);
  const isInterval = r.kind === "water";
  return (
    <View style={{ paddingHorizontal: 16, paddingBottom: 14, gap: 8 }}>
      <Input label="Label" value={label} onChangeText={setLabel} />
      <DateField label={isInterval ? "From" : "Time"} value={time} onChange={setTime} mode="time" />
      {isInterval && <DateField label="Until" value={end} onChange={setEnd} mode="time" />}
      {isInterval && <Input label="Every (minutes, 0 = once)" keyboardType="number-pad" value={interval} onChangeText={setInterval} />}
      <Row gap={4} wrap>
        {[1, 2, 3, 4, 5, 6, 0].map((d) => <Chip key={d} label={WEEKDAYS_SHORT[d]} on={days.includes(d)} onPress={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort())} />)}
      </Row>
      <Button small title="Save" disabled={!days.length || !label.trim()} onPress={() => {
        const iv = Number(interval) || 0;
        if (isInterval && iv > 0 && (iv < 30 || end <= time)) { toast("Use at least 30 minutes, and an end time after the start", "error"); return; }
        onSave({ label: label.trim(), time, days, ...(isInterval ? { intervalMin: iv, endTime: end } : {}) });
      }} />
    </View>
  );
}

function ListItemLink() {
  return (
    <Card style={{ gap: 6 }} onPress={() => router.push("/notification-settings")}>
      <T v="headline">Smart notification settings</T>
      <T v="sub" c="text2">Mode (Minimal, Balanced, Detailed), quiet hours, snooze, sound, pop-ups. Reminders here set the times; FitGain skips the ones you've already logged.</T>
    </Card>
  );
}
