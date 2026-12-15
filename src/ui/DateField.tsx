import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Platform, Pressable } from "react-native";
import { formatDay, hmToLocalDate, keyToLocalDate, localHM, localKey } from "@/core/time";
import { Row, T } from "./kit";
import { useColors, useScheme } from "./theme";

/** Native date (YYYY-MM-DD) or time (HH:MM) picker: compact inline on iOS, dialog on Android. */
export function DateField({ label, value, onChange, mode = "date", max, min }: {
  label: string; value: string; onChange: (v: string) => void; mode?: "date" | "time"; max?: string; min?: string;
}) {
  const c = useColors();
  const scheme = useScheme();
  const [open, setOpen] = useState(false);
  const date = mode === "date" ? keyToLocalDate(value) : hmToLocalDate(value);
  const out = (d: Date) => (mode === "date" ? localKey(d) : localHM(d));
  const props = {
    value: date, mode, accentColor: c.accent, themeVariant: scheme,
    maximumDate: max ? keyToLocalDate(max) : undefined, minimumDate: min ? keyToLocalDate(min) : undefined,
  } as const;
  return (
    <Row style={{ justifyContent: "space-between", minHeight: 44 }}>
      <T v="callout" c="text2">{label}</T>
      {Platform.OS === "ios" ? (
        <DateTimePicker {...props} display="compact" onChange={(_, d) => d && onChange(out(d))} accessibilityLabel={label} />
      ) : (
        <>
          <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value}`} onPress={() => setOpen(true)}
            style={{ backgroundColor: c.cardAlt, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 }}>
            <T v="callout">{mode === "date" ? formatDay(value, { day: "numeric", month: "short", year: "numeric" }) : value}</T>
          </Pressable>
          {open && <DateTimePicker {...props} onChange={(e, d) => { setOpen(false); if (e.type === "set" && d) onChange(out(d)); }} />}
        </>
      )}
    </Row>
  );
}
