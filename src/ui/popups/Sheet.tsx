import { useEffect, useRef, type ReactNode } from "react";
import { Animated, Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { T } from "../kit";
import { useColors } from "../theme";

/** Bottom sheet used for all smart pop-ups: one at a time, dismissable by tapping outside. */
export function Sheet({ visible, onClose, icon, eyebrow, title, children, footer }: {
  visible: boolean; onClose: () => void; icon: keyof typeof Ionicons.glyphMap; eyebrow?: string; title: string; children?: ReactNode; footer?: ReactNode;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.35)" }} />
      <View accessibilityViewIsModal style={{ backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingTop: 10, paddingBottom: insets.bottom + 16, maxHeight: "85%" }}>
        <View style={{ alignSelf: "center", width: 40, height: 5, borderRadius: 3, backgroundColor: c.border, marginBottom: 12 }} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }} bounces={false}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.cardAlt, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name={icon} size={24} color={c.accent} />
            </View>
            <View style={{ flex: 1 }}>
              {eyebrow ? <T v="caption" c="text2">{eyebrow}</T> : null}
              <T v="title2">{title}</T>
            </View>
          </View>
          {children}
        </ScrollView>
        {footer ? <View style={{ paddingHorizontal: 20, paddingTop: 12, gap: 8 }}>{footer}</View> : null}
      </View>
    </Modal>
  );
}

/** Centered achievement card with a subtle scale-and-fade animation. */
export function AchievementCard({ visible, title, body, icon, animate, onClose }: { visible: boolean; title: string; body: string; icon: keyof typeof Ionicons.glyphMap; animate: boolean; onClose: () => void }) {
  const c = useColors();
  const scale = useRef(new Animated.Value(animate ? 0.85 : 1)).current;
  const opacity = useRef(new Animated.Value(animate ? 0 : 1)).current;
  useEffect(() => {
    if (!visible) return;
    if (!animate) { scale.setValue(1); opacity.setValue(1); return; }
    scale.setValue(0.85); opacity.setValue(0);
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
  }, [visible, animate]);
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center", padding: 28 }}>
        <Animated.View accessibilityViewIsModal accessibilityLiveRegion="polite" style={{ transform: [{ scale }], opacity, width: "100%", maxWidth: 380, backgroundColor: c.card, borderRadius: 28, padding: 24, alignItems: "center", gap: 10 }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
            <Ionicons name={icon} size={36} color={c.onAccent} />
          </View>
          <T v="caption" c="accent" style={{ fontWeight: "700", letterSpacing: 1 }}>ACHIEVEMENT UNLOCKED</T>
          <T v="title2" center>{title}</T>
          <T v="sub" c="text2" center>{body}</T>
          <Pressable accessibilityRole="button" onPress={onClose} style={{ marginTop: 8, alignSelf: "stretch", minHeight: 50, borderRadius: 14, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
            <T v="headline" c={c.onAccent}>Nice</T>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}
