import { useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { formatReady, loadPrep, RULE_LABEL, setPrepState, type PrepTask } from "@/core/prep";
import { isBusyOn } from "@/core/modes";
import { addDays, formatDay, formatTime12 } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { addTimer } from "@/state/timers";
import { Badge, Button, Card, Empty, Note, Row, Screen, Segmented, T } from "@/ui/kit";
import { TimerPanel } from "@/ui/Timers";
import { useColors } from "@/ui/theme";

/** Meal-prep calendar: what to soak, grind, set or cook, and when, for the coming days. */
export default function MealPrep() {
  const { today } = useClock();
  const [range, setRange] = useState<"3" | "7">("3");
  const d = useLive(async (db) => ({ ...(await loadPrep(db, today, Number(range))), busy: await isBusyOn(db, today) }), [today, range]);
  if (!d) return <Screen><T c="text2">Loading…</T></Screen>;
  const byDate = new Map<string, PrepTask[]>();
  for (const t of d.tasks) byDate.set(t.date, [...(byDate.get(t.date) ?? []), t]);
  return (
    <Screen padBottom={false}>
      <Segmented value={range} onChange={setRange} options={[{ key: "3", label: "Next 3 days" }, { key: "7", label: "Next 7 days" }]} />
      {d.busy && <Note icon="briefcase-outline">Busy days mode is on. Long tasks (soaking, batter, curd) are marked so you can do them the evening before.</Note>}
      <TimerPanel url="/meal-prep" presets={[{ label: "Boil eggs", min: 10 }, { label: "Pressure cooker", min: 15 }, { label: "Soak", min: 480 }]} />
      {d.tasks.length === 0 && <Card><Empty icon="restaurant-outline" title="Nothing to prep" body="Your weekly plan has no soaking, batter, curd or cooking tasks for these days." /></Card>}
      {[...byDate].map(([date, tasks]) => (
        <View key={date} style={{ gap: 8 }}>
          <T v="headline">{date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : formatDay(date, { weekday: "long", day: "numeric", month: "short" })}</T>
          {tasks.map((t) => <TaskCard key={t.id} t={t} state={d.states.get(t.id)} busy={d.busy} />)}
        </View>
      ))}
      <Note icon="information-circle-outline">Made from your weekly meal plan. The same task on the same day is listed once, and one batter batch covers up to 3 days. Reminders arrive at each start time (Notification settings → Meal prep).</Note>
    </Screen>
  );
}

function TaskCard({ t, state, busy }: { t: PrepTask; state?: { checked: number[]; done: boolean }; busy: boolean }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const checked = new Set(state?.checked ?? []);
  const done = !!state?.done;
  const toggle = (i: number) => {
    const next = new Set(checked);
    if (next.has(i)) next.delete(i); else next.add(i);
    void run(() => setPrepState(getDB(), t.id, { checked: [...next], done: next.size === t.steps.length }));
  };
  const long = t.durationMin >= 240;
  return (
    <Card pad={false} style={{ opacity: done ? 0.6 : 1 }}>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ padding: 14, gap: 4 }}>
        <Row gap={10}>
          <Ionicons name={done ? "checkmark-circle" : "time-outline"} size={22} color={done ? c.accent : c.text2} />
          <View style={{ flex: 1 }}>
            <T v="caption" c="text2">{formatTime12(t.start)} · {RULE_LABEL[t.rule]} · ready by {formatReady(t.readyBy)}</T>
            <T v="callout" style={{ fontWeight: "600" }}>{t.title}</T>
          </View>
          <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={c.text3} />
        </Row>
        {busy && long && !done && <Badge tone="warn" label="Long task: start it the evening before" />}
      </Pressable>
      {open && (
        <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 8 }}>
          <T v="sub">{t.ingredients.map((i) => (i.pieces ? `${i.pieces} × ${i.name}` : `${i.name}: ${i.grams} g`)).join(" · ")}</T>
          <T v="caption" c="text2">For: {t.meals.map((m) => `${formatDay(m.date, { weekday: "short" })} ${m.title}`).join(", ")}</T>
          {t.steps.map((s, i) => (
            <Pressable key={i} onPress={() => toggle(i)} accessibilityRole="checkbox" accessibilityState={{ checked: checked.has(i) }} style={{ flexDirection: "row", gap: 8, alignItems: "center", minHeight: 36 }}>
              <Ionicons name={checked.has(i) ? "checkbox" : "square-outline"} size={22} color={checked.has(i) ? c.accent : c.text3} />
              <T v="sub" style={{ flex: 1, textDecorationLine: checked.has(i) ? "line-through" : "none" }}>{s}</T>
            </Pressable>
          ))}
          <Row gap={8}>
            <Button small kind="secondary" icon="timer-outline" title={`Timer ${t.durationMin >= 60 ? `${Math.round(t.durationMin / 60)} h` : `${t.durationMin} min`}`} style={{ flex: 1 }} onPress={() => run(() => addTimer(t.title, t.durationMin, "/meal-prep"), "Timer started")} />
            <Button small kind={done ? "ghost" : "primary"} icon={done ? "arrow-undo" : "checkmark-done"} title={done ? "Not done" : "All done"} style={{ flex: 1 }}
              onPress={() => run(() => setPrepState(getDB(), t.id, done ? { checked: [], done: false } : { checked: t.steps.map((_, i) => i), done: true }))} />
          </Row>
        </View>
      )}
    </Card>
  );
}
