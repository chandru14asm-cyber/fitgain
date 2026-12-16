import { View } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import { POSES, VIEW, poseShapes, type PoseName, type Prop } from "@/core/library/poses";
import { T } from "../kit";
import { useColors } from "../theme";

function One({ pose, prop, size }: { pose: PoseName; prop: Prop; size: number }) {
  const c = useColors();
  return (
    <Svg width={size} height={size * (VIEW.h / VIEW.w)} viewBox={`0 0 ${VIEW.w} ${VIEW.h}`}>
      {poseShapes(POSES[pose], prop).map((s, i) => s.t === "line"
        ? <Line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={i === 0 ? c.text3 : c.accent} strokeWidth={s.w} strokeOpacity={s.o} strokeLinecap="round" strokeDasharray={s.dash ? "3 2" : undefined} />
        : <Circle key={i} cx={s.cx} cy={s.cy} r={s.r} stroke={c.accent} strokeWidth={3} fill="none" strokeOpacity={s.o} />)}
    </Svg>
  );
}

/** Start and end position side by side. Original diagrams drawn in the app, no images or video. */
export function PoseFigure({ poses, prop, name }: { poses: [PoseName, PoseName]; prop: Prop; name: string }) {
  const c = useColors();
  return (
    <View accessible accessibilityLabel={`Start and end position diagram for ${name}`} style={{ flexDirection: "row", gap: 8, backgroundColor: c.cardAlt, borderRadius: 12, padding: 8 }}>
      {(["Start", "End"] as const).map((l, i) => (
        <View key={l} style={{ flex: 1, alignItems: "center" }}>
          <One pose={poses[i]} prop={prop} size={150} />
          <T v="caption" c="text2">{l}</T>
        </View>
      ))}
    </View>
  );
}
