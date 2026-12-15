import { router, Stack, useLocalSearchParams } from "expo-router";
import { formatDay } from "@/core/time";
import { exerciseHistory, personalRecords } from "@/core/workout";
import { useLive } from "@/state/live";
import { Card, Empty, Group, ListItem, Screen, T } from "@/ui/kit";
import { ExerciseGuide } from "@/ui/workout/ExerciseGuide";

export default function ExerciseScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useLive(async (db) => {
    const e = await db.exercises.get(id);
    if (!e) return { e: null };
    const alts = (await Promise.all(e.alternatives.map((a) => db.exercises.get(a)))).filter((x): x is NonNullable<typeof x> => !!x);
    const history = await exerciseHistory(db, id, 8);
    const pr = personalRecords(await db.setLogs.where("exerciseId").equals(id).toArray()).get(id);
    return { e, alts, history, pr };
  }, [id]);
  if (!d) return null;
  if (!d.e) return <Screen><Empty title="Exercise not found" /></Screen>;
  const { e } = d;
  const unit = e.measure === "seconds" ? "s" : e.measure === "minutes" ? "min" : "reps";
  return (
    <Screen>
      <Stack.Screen options={{ title: e.name }} />
      <Card style={{ gap: 6 }}>
        <T v="title2">{e.name}</T>
        {e.nameTa ? <T v="sub" c="text2">{e.nameTa}</T> : null}
        <ExerciseGuide e={e} />
      </Card>
      {d.pr && (
        <Card>
          <T v="caption" c="text2">Personal best</T>
          <T v="bigNum">{d.pr.bestReps !== null ? `${d.pr.bestReps} reps` : `${d.pr.bestSeconds} s`}</T>
          {d.pr.date ? <T v="sub" c="text2">{formatDay(d.pr.date)}</T> : null}
        </Card>
      )}
      <Group title="Recent sessions">
        {d.history.length === 0 ? <Empty icon="time-outline" title="Not logged yet" /> : d.history.map((h) => (
          <ListItem key={h.date} title={formatDay(h.date, { weekday: "short", day: "numeric", month: "short" })}
            subtitle={h.sets.map((s) => `${s.reps ?? s.seconds ?? "–"}${s.weightKg ? ` × ${s.weightKg} kg` : ""}${s.rir !== null && s.rir !== undefined ? ` @RIR ${s.rir}` : ""}`).join(" · ")}
            right={<T v="caption" c="text2">target {h.min}–{h.max} {unit}</T>} />
        ))}
      </Group>
      {d.alts.length > 0 && (
        <Group title="Alternatives">
          {d.alts.map((a) => <ListItem key={a.id} title={a.name} subtitle={a.muscles.join(", ")} onPress={() => router.push({ pathname: "/exercise/[id]", params: { id: a.id } })} />)}
        </Group>
      )}
    </Screen>
  );
}
