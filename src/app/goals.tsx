import { router } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { addMilestone, CATEGORY_LABEL, deleteGoal, goalStatus, METRIC_INFO, removeMilestone, restoreGoal, reviewGoal, setGoalStatus, toggleMilestone, type GoalStatus } from "@/core/goals";
import { formatDay } from "@/core/time";
import type { Goal } from "@/core/types3";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run, runUndo } from "@/state/ui";
import { Sparkline } from "@/ui/charts";
import { Badge, Bar, Button, Card, Empty, IconButton, Input, Note, Row, Screen, Segmented, T } from "@/ui/kit";

type Tab = "active" | "paused" | "completed";
const fmt = (n: number | null, unit: string) => (n === null ? "no data yet" : `${Math.round(n * 10) / 10}${unit && unit !== "%" && unit !== "/week" ? " " : ""}${unit}`);

export default function Goals() {
  const { today } = useClock();
  const [tab, setTab] = useState<Tab>("active");
  const rows = useLive(async (db) => Promise.all((await db.goals.toArray()).sort((a, b) => a.createdAt - b.createdAt).map((g) => goalStatus(db, g, today))), [today]);
  if (!rows) return null;
  const shown = rows.filter((r) => r.goal.status === tab);
  const due = rows.filter((r) => r.reviewDue).length;
  return (
    <Screen right={<IconButton icon="add-circle" size={28} label="New goal" onPress={() => router.push("/goal-edit")} />}>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ key: "active", label: `Active ${rows.filter((r) => r.goal.status === "active").length}` }, { key: "paused", label: "Paused" }, { key: "completed", label: "Completed" }]} />
      {due > 0 && tab === "active" && <Note tone="accent" icon="time-outline">{due} goal{due > 1 ? "s are" : " is"} due for a review. Reviews save a progress point.</Note>}
      {shown.length === 0 ? (
        <Empty icon="flag-outline" title={tab === "active" ? "No active goals" : `No ${tab} goals`} body="Goals work best when they are about habits you can repeat: sleep, meals, training days. Small and steady beats fast."
          action={tab === "active" ? <Button icon="add" title="Create a goal" onPress={() => router.push("/goal-edit")} /> : undefined} />
      ) : shown.map((s) => <GoalCard key={s.goal.id} s={s} today={today} />)}
      <Note icon="leaf-outline">Progress is measured only from what you log. Goals never reward rapid weight change or extra exercise.</Note>
    </Screen>
  );
}

function GoalCard({ s, today }: { s: GoalStatus; today: string }) {
  const db = getDB();
  const g = s.goal;
  const info = METRIC_INFO[g.metric];
  const [open, setOpen] = useState(false);
  const [val, setVal] = useState("");
  const [ms, setMs] = useState("");
  const [msVal, setMsVal] = useState("");
  const review = () => run(async () => {
    const manual = !info.auto || val.trim() !== "";
    if (manual && !Number.isFinite(Number(val)) ) throw new Error("Enter the current value as a number");
    await reviewGoal(db, g.id, today, manual ? Number(val) : undefined);
    setVal("");
  }, "Progress saved");
  const status = (st: Goal["status"], msg: string) => run(() => setGoalStatus(db, g.id, st), msg);
  return (
    <Card style={{ gap: 8 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <View style={{ flex: 1 }}>
          <T v="headline">{g.name}</T>
          <T v="caption" c="text2">{CATEGORY_LABEL[g.category]} · {info.label}</T>
        </View>
        {s.reviewDue && <Badge tone="warn" label="Review due" />}
      </Row>
      <Row style={{ justifyContent: "space-between" }}>
        <T v="sub" c="text2">Start {fmt(g.startValue, g.unit)}</T>
        <T v="sub" style={{ fontWeight: "600" }}>Now {fmt(s.current, g.unit)}</T>
        <T v="sub" c="text2">Aim {fmt(g.targetValue, g.unit)}</T>
      </Row>
      <Bar value={s.fraction} max={1} height={10} />
      <T v="caption" c="text2">{Math.round(s.fraction * 100)}% of the way{s.current === null ? ". Log a few days of data and this fills in." : ""}</T>
      {s.pacing && <Note tone="warn" icon="speedometer-outline">{s.pacing}</Note>}
      {s.nextMilestone && <T v="sub">Next milestone: {s.nextMilestone.title}{s.nextMilestone.value !== null ? ` (${s.nextMilestone.value}${g.unit ? " " + g.unit : ""})` : ""}</T>}
      <Button small kind="ghost" icon={open ? "chevron-up" : "chevron-down"} title={open ? "Hide details" : "Details, milestones and history"} onPress={() => setOpen(!open)} />
      {open && (
        <View style={{ gap: 10 }}>
          {g.notes !== "" && <T v="sub" c="text2">{g.notes}</T>}
          <T v="caption" c="text3">{info.hint}. Reviewed every {g.reviewEveryDays} days{g.lastReviewed ? `, last ${formatDay(g.lastReviewed)}` : ", not yet reviewed"}.</T>
          {g.status === "active" && (
            <Row gap={8}>
              <Input style={{ flex: 1 }} placeholder={info.auto ? "Leave empty to use your records" : `Current value${g.unit ? " (" + g.unit + ")" : ""}`} keyboardType="decimal-pad" value={val} onChangeText={setVal} />
              <Button small icon="checkmark" title="Review now" onPress={review} />
            </Row>
          )}
          {g.history.length >= 2 && <Sparkline values={g.history.map((h) => h.value)} width={260} height={44} />}
          {g.history.slice(-5).reverse().map((h) => <T key={h.date} v="caption" c="text2">{formatDay(h.date)}: {fmt(h.value, g.unit)}{h.note ? ` · ${h.note}` : ""}</T>)}
          <T v="sub" style={{ fontWeight: "600" }}>Milestones</T>
          {g.milestones.length === 0 && <T v="caption" c="text3">None yet. Smaller steps make a goal easier to stick with.</T>}
          {g.milestones.map((m) => (
            <Row key={m.id} style={{ justifyContent: "space-between" }}>
              <Button small kind={m.reachedOn ? "secondary" : "ghost"} icon={m.reachedOn ? "checkmark-circle" : "ellipse-outline"} title={`${m.title}${m.value !== null ? ` · ${m.value}` : ""}${m.reachedOn ? ` · ${formatDay(m.reachedOn)}` : ""}`} onPress={() => run(() => toggleMilestone(db, g.id, m.id, today))} />
              <IconButton icon="close" label={`Remove ${m.title}`} onPress={() => run(() => removeMilestone(db, g.id, m.id))} />
            </Row>
          ))}
          <Row gap={8}>
            <Input style={{ flex: 2 }} placeholder="New milestone" value={ms} onChangeText={setMs} />
            <Input style={{ flex: 1 }} placeholder="Value" keyboardType="decimal-pad" value={msVal} onChangeText={setMsVal} />
            <IconButton icon="add-circle" size={30} label="Add milestone" onPress={() => run(async () => { await addMilestone(db, g.id, ms, msVal.trim() === "" ? null : Number(msVal)); setMs(""); setMsVal(""); })} />
          </Row>
          <Row wrap gap={8}>
            <Button small kind="secondary" icon="create-outline" title="Edit" onPress={() => router.push({ pathname: "/goal-edit", params: { id: g.id } })} />
            {g.status === "active" && <Button small kind="secondary" icon="pause" title="Pause" onPress={() => status("paused", "Paused")} />}
            {g.status !== "active" && <Button small kind="secondary" icon="play" title="Resume" onPress={() => status("active", "Active again")} />}
            {g.status !== "completed" && <Button small icon="trophy-outline" title={s.fraction >= 1 ? "Mark completed" : "Complete"} onPress={() => status("completed", "Goal completed")} />}
            <Button small kind="ghost" icon="trash-outline" title="Delete" onPress={() => Alert.alert(`Delete "${g.name}"?`, "You can undo right after.", [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => { void runUndo(() => deleteGoal(db, g.id), "Goal deleted", () => restoreGoal(db, g)); } }])} />
          </Row>
        </View>
      )}
    </Card>
  );
}
