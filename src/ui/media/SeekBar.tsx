import { useRef, useState } from "react";
import { PanResponder, View } from "react-native";
import { useColors } from "../theme";

/** Draggable progress bar, value 0..1. Tap or drag to seek. */
export function SeekBar({ value, onSeekStart, onSeek, onSeekEnd, label = "Seek" }: {
  value: number; onSeek: (v: number) => void; onSeekStart?: () => void; onSeekEnd?: () => void; label?: string;
}) {
  const c = useColors();
  const [w, setW] = useState(1);
  const wRef = useRef(1);
  const cb = useRef({ onSeek, onSeekStart, onSeekEnd });
  cb.current = { onSeek, onSeekStart, onSeekEnd };
  const at = (x: number) => Math.min(1, Math.max(0, x / wRef.current));
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => { cb.current.onSeekStart?.(); cb.current.onSeek(at(e.nativeEvent.locationX)); },
    onPanResponderMove: (e) => cb.current.onSeek(at(e.nativeEvent.locationX)),
    onPanResponderRelease: () => cb.current.onSeekEnd?.(),
    onPanResponderTerminate: () => cb.current.onSeekEnd?.(),
  })).current;
  const v = Math.min(1, Math.max(0, value));
  return (
    <View
      accessible accessibilityRole="adjustable" accessibilityLabel={label} accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => cb.current.onSeek(Math.min(1, Math.max(0, v + (e.nativeEvent.actionName === "increment" ? 0.1 : -0.1))))}
      onLayout={(e) => { wRef.current = Math.max(1, e.nativeEvent.layout.width); setW(wRef.current); }}
      style={{ height: 32, justifyContent: "center" }} {...pan.panHandlers}>
      <View pointerEvents="none" style={{ height: 5, borderRadius: 3, backgroundColor: c.track }}>
        <View style={{ width: `${v * 100}%`, height: 5, borderRadius: 3, backgroundColor: c.accent }} />
      </View>
      <View pointerEvents="none" style={{ position: "absolute", left: Math.max(0, v * w - 8), width: 16, height: 16, borderRadius: 8, backgroundColor: c.accent, borderWidth: 2, borderColor: c.card }} />
    </View>
  );
}
