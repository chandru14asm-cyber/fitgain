import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { formatDay, uid } from "@/core/time";
import { BodyMeasurement, MEASUREMENT_FIELDS } from "@/core/types";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Button, Card, Chip, Empty, IconButton, Input, Note, Row, Screen, T } from "@/ui/kit";
import { DateField } from "@/ui/DateField";

const RATINGS = [["appetite", "Appetite"], ["energy", "Energy"], ["digestion", "Digestive comfort"], ["sleepQuality", "Sleep quality"]] as const;

export default function Measurements() {
  const { add } = useLocalSearchParams<{ add?: string }>();
  const [open, setOpen] = useState(add === "1");
  const list = useLive((db) => db.measurements.orderBy("date").reverse().toArray(), []);
  return (
    <Screen>
      {open ? <MeasureForm onDone={() => setOpen(false)} /> : <Button title="Add measurements & check-in" icon="add" onPress={() => setOpen(true)} />}
      {list && list.length === 0 && !open && <Card><Empty icon="body-outline" title="No measurements yet" body="Measure every 2–4 weeks: chest, waist, shoulders, arms, forearm, thigh and calf." /></Card>}
      {list?.map((m) => (
        <Card key={m.id} style={{ gap: 6 }}>
          <Row>
            <T v="headline" style={{ flex: 1 }}>{formatDay(m.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</T>
            <IconButton icon="trash-outline" label="Delete entry" onPress={() => Alert.alert("Delete this entry?", undefined, [
              { text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => run(() => getDB().measurements.delete(m.id), "Deleted") },
            ])} />
          </Row>
          <Row wrap gap={0}>
            {MEASUREMENT_FIELDS.map(([k, l]) => m[k] !== null && <View key={k} style={{ width: "50%", paddingVertical: 2 }}><T v="sub"><T v="sub" c="text2">{l} </T>{m[k]} cm</T></View>)}
            {RATINGS.map(([k, l]) => m[k] !== null && <View key={k} style={{ width: "50%", paddingVertical: 2 }}><T v="sub"><T v="sub" c="text2">{l} </T>{m[k]}/5</T></View>)}
          </Row>
          {m.symptoms ? <Note tone="warn" icon="medkit-outline">Symptoms: {m.symptoms}</Note> : null}
          {m.note ? <T v="sub" c="text2">{m.note}</T> : null}
        </Card>
      ))}
    </Screen>
  );
}

function MeasureForm({ onDone }: { onDone: () => void }) {
  const { today } = useClock();
  const [date, setDate] = useState(today);
  const [v, setV] = useState<Record<string, string>>({});
  const [r, setR] = useState<Record<string, number | null>>({});
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const num = (k: string) => (v[k]?.trim() ? Number(v[k].replace(",", ".")) : null);
    const rec = {
      id: uid("m"), date,
      ...Object.fromEntries(MEASUREMENT_FIELDS.map(([k]) => [k, num(k)])),
      ...Object.fromEntries(RATINGS.map(([k]) => [k, r[k] ?? null])),
      symptoms: v.symptoms?.trim() ?? "", note: v.note?.trim() ?? "",
    };
    const p = BodyMeasurement.safeParse(rec);
    if (!p.success) return setErr(`${p.error.issues[0].path.join(".")}: ${p.error.issues[0].message}`);
    if (MEASUREMENT_FIELDS.every(([k]) => p.data[k] === null) && RATINGS.every(([k]) => p.data[k] === null) && !p.data.symptoms) return setErr("Enter at least one value.");
    const ok = await run(() => getDB().measurements.add(p.data), "Saved");
    if (ok) {
      if (p.data.symptoms) Alert.alert("Symptoms noted", "If stomach pain, dizziness, joint pain or other symptoms continue, please talk to a doctor or registered dietitian.");
      onDone();
    }
  };
  return (
    <Card style={{ gap: 12 }}>
      <Row><T v="title2" style={{ flex: 1 }}>New check-in</T><IconButton icon="close" label="Cancel" onPress={onDone} /></Row>
      <DateField label="Date" value={date} onChange={setDate} max={today} />
      <Row wrap gap={10}>
        {MEASUREMENT_FIELDS.map(([k, l]) => (
          <View key={k} style={{ width: "47%" }}>
            <Input label={l} suffix="cm" keyboardType="decimal-pad" value={v[k] ?? ""} onChangeText={(t) => setV({ ...v, [k]: t })} />
          </View>
        ))}
      </Row>
      {RATINGS.map(([k, l]) => (
        <View key={k} style={{ gap: 6 }}>
          <T v="sub" c="text2" style={{ fontWeight: "600" }}>{l} (1 poor – 5 great)</T>
          <Row gap={6}>{[1, 2, 3, 4, 5].map((i) => <Chip key={i} label={String(i)} on={r[k] === i} onPress={() => setR({ ...r, [k]: r[k] === i ? null : i })} />)}</Row>
        </View>
      ))}
      <Input label="Symptoms (optional)" hint="e.g. stomach pain, bloating, dizziness, joint pain" value={v.symptoms ?? ""} onChangeText={(t) => setV({ ...v, symptoms: t })} />
      <Input label="Notes" multiline value={v.note ?? ""} onChangeText={(t) => setV({ ...v, note: t })} />
      {err && <Note tone="danger">{err}</Note>}
      <Button title="Save" icon="checkmark" onPress={save} />
    </Card>
  );
}
