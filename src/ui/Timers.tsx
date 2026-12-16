import { useEffect, useState } from "react";
import { View } from "react-native";
import { addTimer, fmtTimer, loadTimers, pauseTimer, remaining, removeTimer, resumeTimer, useTimers } from "@/state/timers";
import { haptic } from "@/state/ui";
import { Bar, Card, Chip, IconButton, Row, T } from "./kit";
import { useColors } from "./theme";

/** Live list of timers with quick-add buttons. */
export function TimerPanel({ presets, url, title = "Timers" }: { presets: { label: string; min: number }[]; url: string; title?: string }) {
  const c = useColors();
  const timers = useTimers((s) => s.timers);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { void loadTimers(); const i = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(i); }, []);
  useEffect(() => { if (timers.some((t) => t.endsAt && t.endsAt <= now && t.endsAt > now - 1100)) haptic.success(); }, [now, timers]);
  return (
    <Card style={{ gap: 8 }}>
      <T v="headline">{title}</T>
      {timers.length === 0 && <T v="caption" c="text2">No timers running. Several can run at once; you get a notification when each ends.</T>}
      {timers.map((t) => {
        const left = remaining(t, now);
        const done = left <= 0;
        return (
          <View key={t.id} style={{ gap: 4 }} accessibilityLabel={`${t.label}, ${done ? "done" : `${fmtTimer(left)} left`}`}>
            <Row>
              <T v="callout" style={{ flex: 1, fontWeight: "600" }} numberOfLines={1}>{t.label}</T>
              <T v="title2" c={done ? "accent" : "text"} style={{ fontVariant: ["tabular-nums"] }}>{done ? "Done" : fmtTimer(left)}</T>
              {!done && <IconButton icon={t.endsAt ? "pause" : "play"} label={t.endsAt ? "Pause" : "Resume"} onPress={() => (t.endsAt ? pauseTimer(t.id) : resumeTimer(t.id))} />}
              <IconButton icon="close" label={`Remove ${t.label} timer`} onPress={() => removeTimer(t.id)} />
            </Row>
            <Bar value={t.totalMs - left} max={t.totalMs} color={done ? c.accent : undefined} />
          </View>
        );
      })}
      <Row wrap gap={6}>{presets.map((p) => <Chip key={p.label} icon="timer-outline" label={`${p.label} ${p.min >= 60 ? `${p.min / 60} h` : `${p.min} min`}`} onPress={() => { void addTimer(p.label, p.min, url); }} />)}</Row>
    </Card>
  );
}
