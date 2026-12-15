import { Ionicons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useUI } from "@/state/ui";
import { T } from "./kit";
import { useColors } from "./theme";

export function Toasts() {
  const toasts = useUI((s) => s.toasts);
  const dismiss = useUI((s) => s.dismiss);
  const c = useColors();
  const insets = useSafeAreaInsets();
  if (!toasts.length) return null;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 16, right: 16, top: insets.top + 8, gap: 8 }}>
      {toasts.map((t) => (
        <Pressable key={t.id} onPress={() => dismiss(t.id)} accessibilityRole="alert" accessibilityLiveRegion="polite"
          style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 16, backgroundColor: t.tone === "error" ? c.dangerSoft : c.card, borderWidth: 1, borderColor: t.tone === "error" ? c.danger : c.border, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 }}>
          <Ionicons name={t.tone === "error" ? "alert-circle" : "checkmark-circle"} size={22} color={t.tone === "error" ? c.danger : c.accent} />
          <T v="callout" style={{ flex: 1 }}>{t.text}</T>
        </Pressable>
      ))}
    </View>
  );
}
