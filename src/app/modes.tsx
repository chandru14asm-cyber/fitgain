import { useState } from "react";
import { Alert, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { getDB } from "@/core/db";
import { endMode, listModes, MODE_INFO, modeDaysLeft, startMode } from "@/core/modes";
import { MODE_KINDS, type ModeKind } from "@/core/types";
import { addDays, formatDay } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Chip, Input, Note, Row, Screen, T } from "@/ui/kit";
import { DateField } from "@/ui/DateField";
import { useColors } from "@/ui/theme";

/** Travel, Busy days, Rest & recovery: temporary changes with an end date. */
export default function Modes() {
  const c = useColors();
  const { today } = useClock();
  const modes = useLive((db) => listModes(db), []);
  const [kind, setKind] = useState<ModeKind>("travel");
  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(addDays(today, 3));
  const [note, setNote] = useState("");
  if (!modes) return <Screen><T c="text2">Loading…</T></Screen>;
  const current = modes.filter((m) => m.end >= today);
  const past = modes.filter((m) => m.end < today).slice(0, 10);
  const label = (s: string) => formatDay(s, { weekday: "short", day: "numeric", month: "short" });

  return (
    <Screen padBottom={false}>
      {current.map((m) => (
        <Card key={m.id} style={{ gap: 6, borderColor: c.accent, borderWidth: 1 }}>
          <Row gap={8}>
            <Ionicons name={MODE_INFO[m.kind].icon as never} size={22} color={c.accent} />
            <T v="headline" style={{ flex: 1 }}>{MODE_INFO[m.kind].label}</T>
            <Badge label={m.start > today ? "Planned" : `${modeDaysLeft(m, today)} day${modeDaysLeft(m, today) === 1 ? "" : "s"} left`} />
          </Row>
          <T v="sub" c="text2">{label(m.start)} to {label(m.end)}{m.note ? ` · ${m.note}` : ""}</T>
          {MODE_INFO[m.kind].effects.map((e) => <T key={e} v="caption" c="text2">• {e}</T>)}
          <Button small kind="secondary" icon="stop-circle-outline" title={m.start > today ? "Cancel this mode" : "End today"} onPress={() => Alert.alert(m.start > today ? "Cancel this mode?" : "End this mode today?", "Your normal plan applies again from tomorrow.", [{ text: "Keep", style: "cancel" }, { text: "End", onPress: () => run(() => endMode(getDB(), m.id, today), "Mode ended") }])} />
        </Card>
      ))}

      <Card style={{ gap: 10 }}>
        <T v="headline">Start a mode</T>
        <Row wrap gap={6}>{MODE_KINDS.map((k) => <Chip key={k} label={MODE_INFO[k].label} on={k === kind} onPress={() => setKind(k)} />)}</Row>
        <T v="sub" c="text2">{MODE_INFO[kind].hint}</T>
        {MODE_INFO[kind].effects.map((e) => <T key={e} v="caption" c="text2">• {e}</T>)}
        <DateField label="From" value={start} onChange={setStart} min={today} />
        <DateField label="Until (inclusive)" value={end} onChange={setEnd} min={start} />
        <Input label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. trip to Madurai" maxLength={200} />
        <Button icon="play" title={`Start ${MODE_INFO[kind].label}`} onPress={() => run(() => startMode(getDB(), { kind, start, end, note: note.trim() }, today), `${MODE_INFO[kind].label} mode set`)} />
      </Card>

      <Note icon="information-circle-outline">A mode never edits your weekly plan, meals or targets. It only changes what your workout days show between its dates, then your normal plan is back automatically. Days you changed yourself on the Workout tab keep your choice. Food is never reduced because of a mode or a missed workout.</Note>

      {past.length > 0 && (
        <View style={{ gap: 6 }}>
          <T v="headline">Past</T>
          {past.map((m) => <T key={m.id} v="sub" c="text2">{MODE_INFO[m.kind].label}: {label(m.start)} to {label(m.end)}{m.endedAt ? " (ended early)" : ""}</T>)}
        </View>
      )}
    </Screen>
  );
}
