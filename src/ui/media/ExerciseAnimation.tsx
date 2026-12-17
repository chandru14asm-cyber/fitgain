import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, View } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import { VIEW, poseShapes, type Prop } from "@/core/library/poses";
import { advance, cycleSeconds, frameAt, type Timeline } from "@/core/media/animation";
import { T } from "../kit";
import { useColors } from "../theme";
import { SeekBar } from "./SeekBar";
import { SpeedChips } from "./SpeedChips";
import { Figure3D } from "./Figure3D";
import type { LibExercise } from "@/core/library/catalog";

/**
 * FitGain's own animated diagram: loops start -> movement -> end -> back, with play/pause, speed and seek.
 * It is labelled as a diagram so nobody mistakes it for a filmed video.
 */
export function ExerciseAnimation({ timeline, prop, name, autoplay = true, speed: speed0 = 1, onSpeedChange, caption, tone = "demo", compact, exercise, angle = "side", threeD, onNo3D, onToggle3D }: {
  timeline: Timeline; prop: Prop; name: string; autoplay?: boolean; speed?: number; onSpeedChange?: (s: number) => void;
  caption?: string; tone?: "demo" | "mistake"; compact?: boolean;
  /** 3D muscle figure (needs the exercise); falls back to the line diagram */
  exercise?: LibExercise; angle?: "front" | "side" | "rear"; threeD?: boolean; onNo3D?: () => void; onToggle3D?: () => void;
}) {
  const c = useColors();
  const [playing, setPlaying] = useState(autoplay);
  const [speed, setSpeed] = useState(speed0);
  const [progress, setProgress] = useState(0);
  const seeking = useRef(false);
  const prog = useRef(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then((r) => { if (r) { setReduced(true); setPlaying(false); } }).catch(() => {}); }, []);
  useEffect(() => { prog.current = 0; setProgress(0); }, [timeline]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = 0;
    const tick = (now: number) => {
      if (last && !seeking.current) { prog.current = advance(timeline, prog.current, Math.min(now - last, 100), speed); setProgress(prog.current); }
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, speed, timeline]);

  const frame = useMemo(() => frameAt(timeline, progress), [timeline, progress]);
  const stroke = tone === "mistake" ? c.danger : c.accent;
  const seek = (v: number) => { prog.current = v; setProgress(v); };
  const changeSpeed = (s: number) => { setSpeed(s); onSpeedChange?.(s); };

  return (
    <View style={{ gap: 8 }}>
      <View accessible accessibilityLabel={`${name}: ${frame.label}. Animated diagram`} style={{ backgroundColor: c.cardAlt, borderRadius: 14, padding: 8, borderWidth: tone === "mistake" ? 1 : 0, borderColor: c.danger }}>
        {threeD && exercise ? (
          <Figure3D exercise={exercise} pose={frame.pose} angle={angle} height={compact ? 190 : 280} onUnsupported={onNo3D} />
        ) : (
          <Svg width="100%" height={compact ? 150 : 230} viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="xMidYMid meet">
          {poseShapes(frame.pose, prop).map((s, i) => s.t === "line"
            ? <Line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={i === 0 ? c.text3 : stroke} strokeWidth={s.w} strokeOpacity={s.o} strokeLinecap="round" strokeDasharray={s.dash ? "3 2" : undefined} />
            : <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} stroke={stroke} strokeWidth={3} fill="none" strokeOpacity={s.o} />)}
          </Svg>
        )}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 }}>
          <T v="sub" c={tone === "mistake" ? "danger" : "accent"} style={{ fontWeight: "700" }}>{frame.label}</T>
          <T v="caption" c="text3">{threeD && exercise ? `${angle[0].toUpperCase()}${angle.slice(1)} view · Saitama 3D figure, drag to turn · not a filmed video` : "Side view · animated diagram, not a filmed video"}</T>
        </View>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={playing ? "Pause" : "Play"} onPress={() => setPlaying((p) => !p)}
          style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
          <Ionicons name={playing ? "pause" : "play"} size={22} color={c.onAccent} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <SeekBar value={progress} onSeekStart={() => { seeking.current = true; }} onSeek={seek} onSeekEnd={() => { seeking.current = false; }} label="Seek through the movement" />
        </View>
        <T v="caption" c="text2">{cycleSeconds(timeline, speed).toFixed(1)} s</T>
      </View>
      <SpeedChips value={speed} onChange={changeSpeed} />
      {exercise && onToggle3D && (
        <Pressable accessibilityRole="button" onPress={onToggle3D} style={{ alignSelf: "flex-start", paddingVertical: 4 }}>
          <T v="caption" c="accent" style={{ fontWeight: "600" }}>{threeD ? "Show the line diagram instead" : "Show the 3D figure"}</T>
        </Pressable>
      )}
      {threeD && exercise && <T v="caption" c="text3">Green: main muscles · Orange: helping muscles · Grey: others</T>}
      {reduced && <T v="caption" c="text3">Reduce Motion is on, so the animation starts paused. Press play to watch.</T>}
      {caption ? <T v="callout" c="text2">{caption}</T> : null}
    </View>
  );
}
