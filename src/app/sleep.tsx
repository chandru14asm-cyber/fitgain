import { useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { mean } from "@/core/analytics";
import { logSleep } from "@/core/quick";
import { addDays, formatDay, formatTime12, rangeKeys, sleepMinutes } from "@/core/time";
import { useClock, useTargets } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { LineChart, type Pt } from "@/ui/charts";
import { Button, Card, Chip, Empty, Group, ListItem, Note, Row, Screen, Stat, T } from "@/ui/kit";
import { DateField } from "@/ui/DateField";

export default function Sleep() {
  const { today } = useClock();
  const t = useTargets(today);
  const [open, setOpen] = useState(false);
  const logs = useLive((db) => db.sleep.orderBy("date").reverse().toArray(), []);
  if (!logs || !t) return null;
  const by = new Map(logs.map((l) => [l.date, l]));
  const week = rangeKeys(addDays(today, -6), today);
  const last7 = week.map((d) => by.get(d)).filter((x) => !!x).map((l) => l!.minutes / 60);
  const prev7 = rangeKeys(addDays(today, -13), addDays(today, -7)).map((d) => by.get(d)).filter((x) => !!x).map((l) => l!.minutes / 60);
  const avg = mean(last7);
  const q = mean(week.map((d) => by.get(d)?.quality).filter((x): x is number => !!x));
  const pts: Pt[] = rangeKeys(addDays(today, -29), today).filter((d) => by.has(d)).map((d) => ({ date: d, y: Math.round((by.get(d)!.minutes / 60) * 10) / 10 }));
  const recs: string[] = [];
  if (avg !== null && avg < t.sleepHours - 1) recs.push(`You're averaging ${avg.toFixed(1)} h, about ${(t.sleepHours - avg).toFixed(1)} h short. Muscle repair and appetite both suffer with short sleep; try going to bed 30 minutes earlier this week.`);
  if (q !== null && q < 3) recs.push("Sleep quality is low. Keep the room dark and cool, avoid tea or coffee after 4 PM and screens for 30 minutes before bed.");
  const beds = week.map((d) => by.get(d)?.bedtime).filter((x): x is string => !!x);
  if (beds.length >= 3) {
    const mins = beds.map((b) => { const [h, m] = b.split(":").map(Number); return (h < 12 ? h + 24 : h) * 60 + m; });
    if (Math.max(...mins) - Math.min(...mins) > 90) recs.push("Your bedtime varies by more than 1.5 hours. A consistent bedtime improves recovery.");
  }
  if (!recs.length && avg !== null) recs.push("Sleep looks on track. Keep the bedtime milk and a regular schedule.");
  return (
    <Screen>
      {open ? <SleepForm onDone={() => setOpen(false)} /> : <Button title="Log sleep" icon="moon" onPress={() => setOpen(true)} />}
      <Row gap={10}>
        <Stat label="7-day average" value={avg !== null ? `${avg.toFixed(1)} h` : "–"} sub={`${last7.length} nights · target ${t.sleepHours} h`} />
        <Stat label="Previous 7 days" value={mean(prev7) !== null ? `${mean(prev7)!.toFixed(1)} h` : "–"} sub={q !== null ? `quality ${q.toFixed(1)}/5` : undefined} />
      </Row>
      <Card style={{ gap: 6 }}><T v="headline">Last 30 days</T><LineChart points={pts} unit=" h" height={170} /></Card>
      <Card style={{ gap: 6 }}>
        <T v="headline">Recovery recommendations</T>
        {(recs.length ? recs : ["Log a few nights to get recommendations."]).map((r) => <T key={r} v="sub">• {r}</T>)}
      </Card>
      <Group title="History" footer="Tap a night to delete it.">
        {logs.length === 0 ? <Empty icon="moon-outline" title="No sleep logged yet" /> : logs.slice(0, 60).map((l) => (
          <ListItem key={l.id} icon="moon" title={`${Math.floor(l.minutes / 60)}h ${l.minutes % 60}m${l.quality ? ` · quality ${l.quality}/5` : ""}`}
            subtitle={`${formatDay(l.date, { weekday: "short", day: "numeric", month: "short" })} · ${formatTime12(l.bedtime)} → ${formatTime12(l.wake)}`} chevron={false}
            onPress={() => Alert.alert("Delete this night?", undefined, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => run(() => getDB().sleep.delete(l.id), "Deleted") }])} />
        ))}
      </Group>
    </Screen>
  );
}

function SleepForm({ onDone }: { onDone: () => void }) {
  const { today } = useClock();
  const [date, setDate] = useState(today);
  const [bed, setBed] = useState("22:30");
  const [wake, setWake] = useState("06:30");
  const [quality, setQuality] = useState<number | null>(null);
  const mins = sleepMinutes(bed, wake);
  return (
    <Card style={{ gap: 8 }}>
      <T v="title2">Log sleep</T>
      <DateField label="Woke up on" value={date} onChange={setDate} max={today} />
      <DateField label="Bedtime" value={bed} onChange={setBed} mode="time" />
      <DateField label="Wake time" value={wake} onChange={setWake} mode="time" />
      <T v="sub" c={mins < 60 || mins > 960 ? "danger" : "text2"}>{Math.floor(mins / 60)} h {mins % 60} min</T>
      <T v="sub" c="text2" style={{ fontWeight: "600" }}>Quality (optional)</T>
      <Row gap={6}>{[1, 2, 3, 4, 5].map((i) => <Chip key={i} label={String(i)} on={quality === i} onPress={() => setQuality(quality === i ? null : i)} />)}</Row>
      <Row gap={8}>
        <View style={{ flex: 1 }}><Button kind="secondary" title="Cancel" onPress={onDone} /></View>
        <View style={{ flex: 1 }}><Button title="Save" onPress={async () => { const ok = await run(() => logSleep(getDB(), bed, wake, quality, date), "Sleep saved"); if (ok) onDone(); }} /></View>
      </Row>
      <Note>Logging the same date again updates that night.</Note>
    </Card>
  );
}
