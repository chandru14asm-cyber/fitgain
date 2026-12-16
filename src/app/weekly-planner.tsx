import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { approveWeek, draftNextWeek, weekApproval, type WeekDraft } from "@/core/planner";
import { inr } from "@/core/planCost";
import { RULE_LABEL } from "@/core/prep";
import { formatDay, formatTime12, WEEKDAYS } from "@/core/time";
import { useClock } from "@/state/hooks";
import { run } from "@/state/ui";
import { Badge, Button, Card, Note, Row, Screen, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";

/** Draft of next week: review, pick any suggested additions, approve. */
export default function WeeklyPlanner() {
  const c = useColors();
  const { today } = useClock();
  const [draft, setDraft] = useState<WeekDraft | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [approved, setApproved] = useState<Awaited<ReturnType<typeof weekApproval>>>(undefined);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    (async () => {
      const d = await draftNextWeek(getDB(), today);
      setDraft(d);
      setApproved(await weekApproval(getDB(), d.weekStart));
    })().catch(() => {});
  }, [today, tick]);
  if (!draft) return <Screen><T c="text2">Preparing next week's draft…</T></Screen>;
  const togg = (id: string) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); setPicked(n); };
  const extra = draft.suggestions.filter((s) => picked.has(s.id));
  const prepCount = new Map<string, number>();
  for (const t of draft.prep) prepCount.set(RULE_LABEL[t.rule], (prepCount.get(RULE_LABEL[t.rule]) ?? 0) + 1);

  return (
    <Screen padBottom={false}>
      <Card style={{ gap: 6 }}>
        <T v="caption" c="text2">Draft for the week of</T>
        <T v="title2">{formatDay(draft.weekStart, { weekday: "long", day: "numeric", month: "long" })}</T>
        {approved ? <Badge label={`Approved ${new Date(approved.at).toLocaleDateString()}${approved.changes.length ? ` with ${approved.changes.length} change${approved.changes.length > 1 ? "s" : ""}` : ", no changes"}`} />
          : <Badge tone="warn" label="Not approved yet. Nothing has changed." />}
        {draft.notes.map((n) => <T key={n} v="caption" c="text2">• {n}</T>)}
      </Card>

      <Card style={{ gap: 8 }}>
        <T v="headline">Changes compared with your current plan</T>
        {draft.suggestions.length === 0
          ? <T v="sub" c="text2">None needed. Every day meets your calorie and protein targets, so the plan repeats as it is.</T>
          : <T v="sub" c="text2">Optional small additions for days that fall short. Pick any you want; nothing is removed or reduced.</T>}
        {draft.suggestions.map((s) => (
          <Pressable key={s.id} onPress={() => togg(s.id)} accessibilityRole="checkbox" accessibilityState={{ checked: picked.has(s.id) }} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start", paddingVertical: 4 }}>
            <Ionicons name={picked.has(s.id) ? "checkbox" : "square-outline"} size={22} color={picked.has(s.id) ? c.accent : c.text3} />
            <View style={{ flex: 1 }}>
              <T v="sub" style={{ fontWeight: "600" }}>{WEEKDAYS[s.weekday]}, {s.mealTitle}: + {s.label}</T>
              <T v="caption" c="text2">+{s.kcal} kcal, +{s.protein} g protein{s.cost !== null ? `, ≈ ${inr(s.cost)}` : ""}. {s.reason}.</T>
            </View>
          </Pressable>
        ))}
      </Card>

      <Card style={{ gap: 4 }}>
        <T v="headline">Estimated grocery expense</T>
        <T v="title2">{inr(draft.costNow + extra.reduce((a, s) => a + (s.cost ?? 0), 0))}</T>
        <T v="caption" c="text2">Current plan {inr(draft.costNow)}{extra.length ? ` + about ${inr(extra.reduce((a, s) => a + (s.cost ?? 0), 0))} for the additions you picked` : ""}.{draft.usesEstimates ? " Uses starting price estimates." : ""}</T>
        <T v="caption" c="text2">To buy (after kitchen stock): {draft.grocery.slice(0, 8).map((g) => `${g.name} ${g.qty}`).join(", ")}{draft.grocery.length > 8 ? `, +${draft.grocery.length - 8} more` : ""}</T>
      </Card>

      <Card style={{ gap: 6 }}>
        <T v="headline">Week at a glance</T>
        {draft.days.map((d) => (
          <Row key={d.date}>
            <T v="sub" style={{ width: 44, fontWeight: "600" }}>{WEEKDAYS[d.weekday].slice(0, 3)}</T>
            <T v="sub" style={{ flex: 1 }}>{d.workout}{d.changedByMode ? " (mode)" : ""}</T>
            <T v="caption" c="text2">{d.kcal} kcal · {d.protein} g P</T>
          </Row>
        ))}
      </Card>

      <Card style={{ gap: 4 }}>
        <T v="headline">Meal prep</T>
        <T v="sub" c="text2">{[...prepCount].map(([k, n]) => `${k} ×${n}`).join(" · ") || "No prep tasks"}</T>
        <Button small kind="ghost" icon="calendar-outline" title="Open prep calendar" onPress={() => router.push("/meal-prep")} />
      </Card>

      <Card style={{ gap: 4 }}>
        <T v="headline">Reminders</T>
        {draft.reminders.map((r) => <T key={r} v="caption" c="text2">• {r}</T>)}
      </Card>

      <Card style={{ gap: 4 }}>
        <T v="headline">Objectives</T>
        {draft.objectives.map((o) => <T key={o} v="sub">• {o}</T>)}
      </Card>

      <Button icon="checkmark-done" title={extra.length ? `Approve with ${extra.length} change${extra.length > 1 ? "s" : ""}` : "Approve as is"}
        onPress={async () => { if (await run(() => approveWeek(getDB(), draft, [...picked]), extra.length ? "Plan updated and saved to version history" : "Week approved")) { setPicked(new Set()); setTick(tick + 1); } }} />
      <Note icon="information-circle-outline">Approving saves your current plan and the new one as versions, then updates the weekly meal plan from now on. Meals you already logged keep exactly what you logged. Workouts are never changed here; change single days on the Workout tab.</Note>
      <T v="caption" c="text3">Meal times: {draft.days[0]?.meals.map((m) => `${m.title} ${formatTime12(m.time)}`).join(", ")}</T>
    </Screen>
  );
}
