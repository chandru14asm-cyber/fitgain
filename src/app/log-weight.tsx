import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { latestWeight } from "@/core/analytics";
import { logWeight } from "@/core/quick";
import { hhmmNow } from "@/core/time";
import { useClock, useProfile } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run, runUndo } from "@/state/ui";
import { Button, Card, Input, Note, Screen, SheetHeader, Stepper, T } from "@/ui/kit";
import { DateField } from "@/ui/DateField";

export default function LogWeight() {
  const { today } = useClock();
  const profile = useProfile();
  const last = useLive(async (db) => latestWeight(await db.weights.toArray()), []);
  const [kg, setKg] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [time, setTime] = useState(hhmmNow());
  const [note, setNote] = useState("");
  useEffect(() => {
    if (kg === null && last !== undefined && profile) setKg(last?.kg ?? profile.startWeightKg);
  }, [kg, last, profile]);
  if (kg === null) return null;
  const save = async () => {
    const ok = await runUndo(() => logWeight(getDB(), kg, date, time, note.trim()), `Weight saved: ${kg.toFixed(1)} kg`, (id) => getDB().weights.delete(id));
    if (ok) router.back();
  };
  return (
    <Screen padBottom={false}>
      <SheetHeader title="Log weight" onClose={() => router.back()} />
      <Card style={{ alignItems: "center", gap: 8 }}>
        <T v="bigNum">{kg.toFixed(1)} kg</T>
        {last ? <T v="sub" c="text2">Last: {last.kg} kg ({kg - last.kg >= 0 ? "+" : ""}{(kg - last.kg).toFixed(1)})</T> : null}
        <View style={{ alignSelf: "stretch" }}><Stepper label="Weight" value={kg} onChange={setKg} step={0.1} min={25} max={300} unit="kg" decimals={1} /></View>
      </Card>
      <Card pad style={{ gap: 4 }}>
        <DateField label="Date" value={date} onChange={setDate} max={today} />
        <DateField label="Time" value={time} onChange={setTime} mode="time" />
      </Card>
      <Input label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. after travel" />
      <Button title="Save" icon="checkmark" onPress={save} />
      <Note icon="information-circle-outline">Weigh in the morning after using the toilet, before eating, in similar clothing. Daily numbers jump around; the 7-day average shows the real trend.</Note>
    </Screen>
  );
}
