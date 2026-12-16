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
          <Ionicons name={t.tone === "error" ? "alert-circle" : t.tone === "info" ? "information-circle" : "checkmark-circle"} size={22} color={t.tone === "error" ? c.danger : c.accent} />
          <T v="callout" style={{ flex: 1 }}>{t.text}</T>
          {t.action && (
            <Pressable accessibilityRole="button" accessibilityLabel={`${t.action.label}: ${t.text}`} hitSlop={10}
              onPress={() => { t.action!.onPress(); dismiss(t.id); }}
              style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 12, backgroundColor: c.cardAlt, minHeight: 36, justifyContent: "center" }}>
              <T v="callout" c="accent" style={{ fontWeight: "700" }}>{t.action.label}</T>
            </Pressable>
          )}
        </Pressable>
      ))}
    </View>
  );
}
