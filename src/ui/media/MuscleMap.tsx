import { View } from "react-native";
import Svg, { Ellipse, Circle, Rect } from "react-native-svg";
import { BODY_PARTS, highlightFor, MAP_COLORS, REGIONS, REGION_SHAPES, VIEWS_OF, type MapView } from "@/core/media/muscles";
import type { LibExercise } from "@/core/library/catalog";
import { T } from "../kit";
import { useScheme } from "../theme";

/** One body view (front or back). Primary muscles green, secondary orange, the rest grey. Original simplified drawing. */
export function MuscleMapView({ ex, view, width = 150 }: { ex: Pick<LibExercise, "primary" | "secondary" | "name">; view: MapView; width?: number }) {
  const k = MAP_COLORS[useScheme()];
  const hi = highlightFor(ex);
  const B = BODY_PARTS;
  const fill = (r: (typeof REGIONS)[number]) => { const l = hi.get(r); return l === "primary" ? k.primary : l === "secondary" ? k.secondary : k.neutral; };
  // draw neutral regions first so highlighted ones sit on top
  const regions = REGIONS.filter((r) => VIEWS_OF(r).includes(view)).sort((a, b) => Number(hi.has(a)) - Number(hi.has(b)));
  const label = `${view === "front" ? "Front" : "Back"} view. ` + [...hi].map(([r, l]) => `${r.replace("_", " ")} ${l}`).join(", ");
  return (
    <View accessible accessibilityLabel={`${ex.name}: ${label}`} style={{ alignItems: "center" }}>
      <Svg width={width} height={width * 2.1} viewBox="0 0 100 210">
        <Circle cx={B.head.cx} cy={B.head.cy} r={B.head.r} fill={k.body} stroke={k.line} strokeWidth={0.8} />
        <Rect x={B.neck.x} y={B.neck.y} width={B.neck.w} height={B.neck.h} fill={k.body} />
        <Rect x={B.torso.x} y={B.torso.y} width={B.torso.w} height={B.torso.h} rx={B.torso.r} fill={k.body} stroke={k.line} strokeWidth={0.8} />
        <Rect x={B.arm.x} y={B.arm.y} width={B.arm.w} height={B.arm.h} rx={B.arm.r} fill={k.body} stroke={k.line} strokeWidth={0.8} />
        <Rect x={B.arm.mirrorX} y={B.arm.y} width={B.arm.w} height={B.arm.h} rx={B.arm.r} fill={k.body} stroke={k.line} strokeWidth={0.8} />
        <Rect x={B.leg.x} y={B.leg.y} width={B.leg.w} height={B.leg.h} rx={B.leg.r} fill={k.body} stroke={k.line} strokeWidth={0.8} />
        <Rect x={B.leg.mirrorX} y={B.leg.y} width={B.leg.w} height={B.leg.h} rx={B.leg.r} fill={k.body} stroke={k.line} strokeWidth={0.8} />
        {regions.flatMap((r) => REGION_SHAPES[r].flatMap((s, i) => {
          const parts = s.mirror ? [s.cx, 100 - s.cx] : [s.cx];
          return parts.map((cx, j) => <Ellipse key={`${r}${i}${j}`} cx={cx} cy={s.cy} rx={s.rx} ry={s.ry} fill={fill(r)} opacity={hi.has(r) ? 0.95 : 0.8} />);
        }))}
      </Svg>
      <T v="caption" c="text2">{view === "front" ? "Front" : "Back"}</T>
    </View>
  );
}

/** Front and back side by side with a colour key. */
export function MuscleMap({ ex, width = 140 }: { ex: Pick<LibExercise, "primary" | "secondary" | "name">; width?: number }) {
  const k = MAP_COLORS[useScheme()];
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", justifyContent: "space-around" }}>
        <MuscleMapView ex={ex} view="front" width={width} />
        <MuscleMapView ex={ex} view="back" width={width} />
      </View>
      <View style={{ flexDirection: "row", justifyContent: "center", gap: 14 }}>
        {([["Main muscles", k.primary], ["Helping muscles", k.secondary], ["Not used much", k.neutral]] as const).map(([l, col]) => (
          <View key={l} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: col }} />
            <T v="caption" c="text2">{l}</T>
          </View>
        ))}
      </View>
    </View>
  );
}
