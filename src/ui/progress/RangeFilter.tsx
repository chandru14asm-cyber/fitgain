import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { addDays, keyToLocalDate, localKey } from "@/core/time";
import { Row, Segmented, T } from "../kit";
import { useColors } from "../theme";

export type RangeKey = "7" | "30" | "90" | "182" | "365" | "custom";

/** Weekly / monthly / quarterly / half-yearly / annual / custom range picker. */
export function useRange(today: string, initial: RangeKey = "30") {
  const c = useColors();
  const [key, setKey] = useState<RangeKey>(initial);
  const [from, setFrom] = useState(addDays(today, -29));
  const [to, setTo] = useState(today);
  const [androidPick, setAndroidPick] = useState<"from" | "to" | null>(null);
  const range = key === "custom" ? { from: from <= to ? from : to, to: from <= to ? to : from } : { from: addDays(today, -(Number(key) - 1)), to: today };
  const picker = (which: "from" | "to") => {
    const value = keyToLocalDate(which === "from" ? from : to);
    const set = (d?: Date) => { if (d) (which === "from" ? setFrom : setTo)(localKey(d)); };
    if (Platform.OS === "ios") return <DateTimePicker value={value} mode="date" display="compact" maximumDate={keyToLocalDate(today)} accentColor={c.accent} onChange={(_, d) => set(d)} />;
    return (
      <>
        <Pressable accessibilityRole="button" accessibilityLabel={`Choose ${which} date`} onPress={() => setAndroidPick(which)}><T v="callout" c="accent" style={{ paddingVertical: 6 }}>{which === "from" ? from : to}</T></Pressable>
        {androidPick === which && <DateTimePicker value={value} mode="date" maximumDate={keyToLocalDate(today)} onChange={(e, d) => { setAndroidPick(null); if (e.type === "set") set(d); }} />}
      </>
    );
  };
  const ui = (
    <View style={{ gap: 8 }}>
      <Segmented<RangeKey> value={key} onChange={setKey} options={[
        { key: "7", label: "1W" }, { key: "30", label: "1M" }, { key: "90", label: "3M" }, { key: "182", label: "6M" }, { key: "365", label: "1Y" }, { key: "custom", label: "Custom" },
      ]} />
      {key === "custom" && (
        <Row gap={10} style={{ justifyContent: "center" }}>
          <T v="sub" c="text2">From</T>{picker("from")}<T v="sub" c="text2">to</T>{picker("to")}
        </Row>
      )}
    </View>
  );
  return { range, ui };
}
