import { View } from "react-native";
import { SPEEDS } from "@/core/media/animation";
import { Chip } from "../kit";

export const speedLabel = (s: number) => `${s}x`;

export function SpeedChips({ value, onChange }: { value: number; onChange: (s: (typeof SPEEDS)[number]) => void }) {
  return (
    <View style={{ flexDirection: "row", gap: 6 }} accessibilityLabel="Playback speed">
      {SPEEDS.map((s) => <Chip key={s} label={speedLabel(s)} on={value === s} onPress={() => onChange(s)} />)}
    </View>
  );
}
