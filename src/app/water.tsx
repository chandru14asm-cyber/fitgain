import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { addWater } from "@/core/quick";
import { addDays, formatTime12, rangeKeys } from "@/core/time";
import { useClock, useTargets } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run, runUndo } from "@/state/ui";
import { Bars } from "@/ui/charts";
import { Bar, Button, Card, Empty, Group, Input, ListItem, Note, Row, Screen, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";

export default function Water() {
  const c = useColors();
  const { today } = useClock();
  const t = useTargets(today);
  const { add, confirm } = useLocalSearchParams<{ add?: string; confirm?: string }>();
  const confirmMl = Number(confirm) > 0 ? Number(confirm) : null;
  const handled = useRef(false);
  const [custom, setCustom] = useState("");
  // Quick action / widget deep link: fitgain://water?add=250 logs once.
  useEffect(() => {
    if (handled.current || !add) return;
    handled.current = true;
    const ml = Number(add);
    if (ml > 0) void runUndo(() => addWater(getDB(), ml), `+${ml} ml water recorded`, (id) => getDB().water.delete(id));
    router.setParams({ add: undefined });
  }, [add]);
  const logs = useLive((db) => db.water.where("date").between(addDays(today, -29), today, true, true).toArray(), [today]);
  if (!logs || !t) return null;
  const todays = logs.filter((l) => l.date === today).sort((a, b) => a.time.localeCompare(b.time));
  const total = todays.reduce((a, l) => a + l.ml, 0);
  const chart = rangeKeys(addDays(today, -29), today).map((d) => ({ date: d, value: logs.filter((l) => l.date === d).reduce((a, l) => a + l.ml, 0) || null }));
  return (
    <Screen>
      {confirmMl && (
        <Card style={{ gap: 10, borderColor: c.accent }}>
          <T v="headline">Add {confirmMl} ml of water?</T>
          <T v="sub" c="text2">From your reminder. Nothing is recorded until you tap Add.</T>
          <Row gap={8}>
            <View style={{ flex: 1 }}><Button title={`Add ${confirmMl} ml`} icon="water" onPress={async () => { await runUndo(() => addWater(getDB(), confirmMl), `+${confirmMl} ml water recorded`, (id) => getDB().water.delete(id)); router.setParams({ confirm: undefined }); }} /></View>
            <View style={{ flex: 1 }}><Button kind="secondary" title="Not now" onPress={() => router.setParams({ confirm: undefined })} /></View>
          </Row>
        </Card>
      )}
      <Card style={{ gap: 10 }}>
        <Row style={{ alignItems: "flex-end" }}>
          <T v="bigNum" style={{ flex: 1 }}>{(total / 1000).toFixed(2)} L</T>
          <T v="sub" c="text2">of {(t.waterMl / 1000).toFixed(1)} L</T>
        </Row>
        <Bar value={total} max={t.waterMl} color={c.water} height={10} />
        <Row gap={8}>{[100, 250, 500].map((ml) => <View key={ml} style={{ flex: 1 }}><Button kind="secondary" title={`+${ml} ml`} onPress={() => runUndo(() => addWater(getDB(), ml), `+${ml} ml water recorded`, (id) => getDB().water.delete(id))} /></View>)}</Row>
        <Row gap={8} style={{ alignItems: "flex-end" }}>
          <View style={{ flex: 1 }}><Input placeholder="Custom ml" keyboardType="number-pad" value={custom} onChangeText={setCustom} accessibilityLabel="Custom amount in millilitres" /></View>
          <Button title="Add" disabled={!custom} onPress={async () => { const r = await runUndo(() => addWater(getDB(), Number(custom)), `+${custom} ml water recorded`, (id) => getDB().water.delete(id)); if (r) setCustom(""); }} />
        </Row>
      </Card>
      <Group title="Today" footer="Tap an entry to delete it.">
        {todays.length === 0 ? <Empty icon="water-outline" title="No water logged today" /> : todays.map((l) => (
          <ListItem key={l.id} icon="water" iconColor={c.water} title={`${l.ml} ml`} subtitle={formatTime12(l.time)} chevron={false}
            onPress={() => Alert.alert("Delete this entry?", `${l.ml} ml at ${formatTime12(l.time)}`, [
              { text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => run(() => getDB().water.delete(l.id), "Deleted") },
            ])} />
        ))}
      </Group>
      <Card style={{ gap: 6 }}><T v="headline">Last 30 days</T><Bars data={chart} target={t.waterMl} unit=" ml" color={c.water} /></Card>
      <Note>Water reminders are set in More → Notifications. The target is in More → Nutrition targets.</Note>
    </Screen>
  );
}
