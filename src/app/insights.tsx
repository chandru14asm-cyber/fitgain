import { useEffect } from "react";
import { Alert, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { loadRange } from "@/core/dayData";
import { applyKcalIncrease, recordRecs, setRecStatus } from "@/core/quick";
import { evaluate, type Rec } from "@/core/recommendations";
import { addDays, formatDay } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Empty, Group, ListItem, Note, Row, Screen, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";

export default function Insights() {
  const c = useColors();
  const { today } = useClock();
  const d = useLive(async (db) => {
    const data = await loadRange(db, addDays(today, -28), today);
    return { recs: evaluate(data, today, data.measurements), history: await db.recommendations.orderBy("date").reverse().limit(40).toArray() };
  }, [today]);
  useEffect(() => { if (d?.recs.length) void recordRecs(getDB(), d.recs, today); }, [d?.recs, today]);
  if (!d) return null;
  const statusOf = (r: Rec) => d.history.find((h) => h.date === today && h.ruleId === r.ruleId)?.status ?? "new";
  const setStatus = (r: Rec, s: "accepted" | "dismissed") => run(() => setRecStatus(getDB(), r.ruleId, today, s));
  const applyKcal = (r: Rec, kcal: number) => Alert.alert(`Raise calories by ${kcal} kcal?`, "Your daily calorie target goes up from today. Carbs and fat rise to match. Past days keep their old targets. You can change it back in Nutrition targets.", [
    { text: "Cancel", style: "cancel" },
    { text: "Apply", onPress: () => run(async () => { await applyKcalIncrease(getDB(), kcal, today); await setRecStatus(getDB(), r.ruleId, today, "accepted"); }, "Target updated") },
  ]);
  const icon = (s: Rec["severity"]) => s === "health" ? <Ionicons name="medkit" size={20} color={c.danger} /> : s === "action" ? <Ionicons name="bulb" size={20} color={c.warn} /> : <Ionicons name="information-circle" size={20} color={c.text2} />;
  return (
    <Screen>
      <Note>Rule-based checks on your logged food, weight, workouts, sleep and check-ins over the last 2–4 weeks. Each shows why it appeared. These are general suggestions, not medical advice, and nothing changes without your approval.</Note>
      {d.recs.length === 0 && <Card><Empty icon="bulb-outline" title="No suggestions right now" body="Keep logging. Advice needs at least 2 weeks of weigh-ins (3+ per week) and food logs on 5+ days a week." /></Card>}
      {d.recs.map((r) => {
        const st = statusOf(r);
        return (
          <Card key={r.ruleId} style={{ gap: 6 }}>
            <Row gap={10} style={{ alignItems: "flex-start" }}>
              {icon(r.severity)}
              <View style={{ flex: 1, gap: 4 }}>
                <Row><T v="headline" style={{ flex: 1 }}>{r.title}</T>{st !== "new" && <Badge label={st} tone={st === "accepted" ? "accent" : "muted"} />}</Row>
                <T v="sub"><T v="sub" style={{ fontWeight: "600" }}>Why: </T><T v="sub" c="text2">{r.reason}</T></T>
                <T v="sub"><T v="sub" style={{ fontWeight: "600" }}>Suggestion: </T>{r.suggestion}</T>
              </View>
            </Row>
            {st === "new" && (
              <Row gap={8} wrap>
                {r.action?.type === "increase_kcal" && <Button small title={`Apply +${r.action.kcal} kcal`} onPress={() => { if (r.action?.type === "increase_kcal") applyKcal(r, r.action.kcal); }} />}
                <Button small kind="secondary" title="Got it" onPress={() => setStatus(r, "accepted")} />
                <Button small kind="ghost" title="Dismiss" onPress={() => setStatus(r, "dismissed")} />
              </Row>
            )}
          </Card>
        );
      })}
      <Group title="History">
        {d.history.length === 0 ? <ListItem title="Nothing yet" /> : d.history.map((h) => <ListItem key={h.id} title={h.title} subtitle={formatDay(h.date)} right={<Badge label={h.status} tone={h.status === "accepted" ? "accent" : "muted"} />} />)}
      </Group>
    </Screen>
  );
}
