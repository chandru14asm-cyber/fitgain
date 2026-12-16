import { useEffect, useRef, useState } from "react";
import { AppState, Vibration, View } from "react-native";
import { getDB } from "@/core/db";
import { cancelRestTimer, scheduleRestTimer } from "@/services/notifications";
import { haptic } from "@/state/ui";
import { countdownLines, restLines, restOverLines } from "@/core/media/voice";
import { say } from "@/services/voice";
import { Bar, Button, Row, T } from "../kit";
import { useColors } from "../theme";

export interface RestState { endsAt: number; startedAt: number; setId: string; exercise: string }

/**
 * Countdown from a stored end timestamp (not a JS interval count), so it stays
 * right after the app is backgrounded, the screen locks, or the app restarts.
 * A local notification fires at the end time even if FitGain isn't open.
 */
export function RestTimer({ rest, onChange }: { rest: RestState; onChange: (r: RestState | null) => void }) {
  const c = useColors();
  const [now, setNow] = useState(Date.now());
  const fired = useRef(false);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    const sub = AppState.addEventListener("change", () => setNow(Date.now()));
    return () => { clearInterval(id); sub.remove(); };
  }, []);
  useEffect(() => { fired.current = rest.endsAt <= Date.now(); scheduleRestTimer(rest.endsAt, rest.exercise).catch(() => {}); }, [rest.endsAt, rest.exercise]);
  const left = Math.max(0, Math.ceil((rest.endsAt - now) / 1000));
  // spoken guidance (off unless turned on in Video & voice settings)
  useEffect(() => { void say((lang) => restLines(lang, Math.round((rest.endsAt - rest.startedAt) / 1000), rest.exercise)); }, [rest.setId]); // eslint-disable-line react-hooks/exhaustive-deps
  const spoken = useRef(new Set<number>());
  useEffect(() => {
    if (left > 0 && left <= 3 && !spoken.current.has(left)) { spoken.current.add(left); void say((lang, s) => (s.voice.countdown ? [countdownLines(lang, 3)[3 - left]] : [])); }
    if (left === 0 && rest.endsAt > rest.startedAt && !spoken.current.has(0) && !fired.current) { spoken.current.add(0); void say((lang) => restOverLines(lang, rest.exercise)); }
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (left === 0 && !fired.current) {
      fired.current = true;
      haptic.success();
      Vibration.vibrate([0, 250, 120, 250]);
      getDB().setLogs.update(rest.setId, { restTakenSec: Math.round((rest.endsAt - rest.startedAt) / 1000) }).catch(() => {});
    }
  }, [left, rest]);
  const total = Math.max(1, (rest.endsAt - rest.startedAt) / 1000);
  const adjust = (s: number) => onChange({ ...rest, endsAt: Math.max(Date.now(), rest.endsAt) + s * 1000 });
  const close = () => {
    cancelRestTimer().catch(() => {});
    if (left > 0) getDB().setLogs.update(rest.setId, { restTakenSec: Math.round((Date.now() - rest.startedAt) / 1000) }).catch(() => {});
    onChange(null);
  };
  return (
    <View accessibilityRole="timer" accessibilityLiveRegion="polite" accessibilityLabel={`Rest ${left} seconds left`}
      style={{ backgroundColor: c.card, borderRadius: 20, padding: 14, gap: 10, borderWidth: 1, borderColor: c.border, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <View>
          <T v="caption" c="text2">Rest · next: {rest.exercise}</T>
          <T v="bigNum" c={left === 0 ? "accent" : "text"}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</T>
        </View>
        <Row gap={6}>
          <Button small kind="secondary" title="−15s" onPress={() => onChange({ ...rest, endsAt: Math.max(Date.now() + 1000, rest.endsAt - 15000) })} accessibilityLabel="Remove 15 seconds" />
          <Button small kind="secondary" title="+15s" onPress={() => adjust(15)} accessibilityLabel="Add 15 seconds" />
          <Button small kind={left === 0 ? "primary" : "ghost"} title={left === 0 ? "Go" : "Skip"} onPress={close} />
        </Row>
      </Row>
      <Bar value={total - left} max={total} />
    </View>
  );
}
