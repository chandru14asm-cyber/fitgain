import { useMemo, useState } from "react";
import { View, type GestureResponderEvent, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, G, Line, Path, Rect, Text as SvgText } from "react-native-svg";
import { diffDays, formatDay } from "@/core/time";
import { haptic } from "@/state/ui";
import { Row, T } from "./kit";
import { useColors } from "./theme";

export interface Pt { date: string; y: number }

function niceRange(min: number, max: number, steps = 4) {
  if (!isFinite(min) || !isFinite(max)) return { lo: 0, hi: 1, ticks: [0, 1] };
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / steps;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

/**
 * Line chart with a scrubbing crosshair. `points` = actual measurements (dots),
 * `trend` = derived average (solid line), `projection` = forecast (dashed, labelled).
 */
export function LineChart({ points, trend, projection, goal, height = 220, unit = "kg", decimals = 1, labels }: {
  points: Pt[]; trend?: Pt[]; projection?: Pt[]; goal?: number | null; height?: number; unit?: string; decimals?: number;
  labels?: { points: string; trend?: string; projection?: string };
}) {
  const c = useColors();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const all = [...points, ...(trend ?? []), ...(projection ?? [])];
  const dates = all.map((p) => p.date).sort();
  const d0 = dates[0], d1 = dates[dates.length - 1];
  const span = d0 && d1 ? Math.max(1, diffDays(d1, d0)) : 1;
  const ys = all.map((p) => p.y).concat(goal != null && projection?.length ? [goal] : []);
  const { lo, hi, ticks } = niceRange(Math.min(...ys), Math.max(...ys));
  const padL = 36, padR = 10, padT = 10, padB = 24;
  const iw = Math.max(1, w - padL - padR), ih = height - padT - padB;
  const X = (d: string) => padL + (diffDays(d, d0) / span) * iw;
  const Y = (v: number) => padT + (1 - (v - lo) / (hi - lo || 1)) * ih;
  const path = (ps: Pt[]) => ps.map((p, i) => `${i ? "L" : "M"}${X(p.date).toFixed(1)},${Y(p.y).toFixed(1)}`).join("");

  const sorted = useMemo(() => [...points].sort((a, b) => (a.date < b.date ? -1 : 1)), [points]);
  const onTouch = (e: GestureResponderEvent) => {
    if (!sorted.length) return;
    const x = e.nativeEvent.locationX;
    let best = 0, bd = Infinity;
    sorted.forEach((p, i) => { const d = Math.abs(X(p.date) - x); if (d < bd) { bd = d; best = i; } });
    if (best !== sel) { setSel(best); haptic.tap(); }
  };
  const s = sel !== null ? sorted[sel] : null;
  const trendAt = s && trend ? trend.find((t) => t.date === s.date) : undefined;

  if (!points.length) return <View style={{ height, alignItems: "center", justifyContent: "center" }}><T c="text2">No data in this range yet.</T></View>;
  return (
    <View>
      <View style={{ height: 40, justifyContent: "center" }}>
        {s ? (
          <Row gap={14}>
            <T v="sub" c="text2">{formatDay(s.date, { weekday: "short", day: "numeric", month: "short" })}</T>
            <T v="headline">{s.y.toFixed(decimals)} {unit}</T>
            {trendAt && <T v="sub" c="text2">avg {trendAt.y.toFixed(decimals + 1)}</T>}
          </Row>
        ) : (
          <T v="caption" c="text2">Touch and drag on the chart to see values.</T>
        )}
      </View>
      <View
        onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={onTouch} onResponderMove={onTouch} onResponderRelease={() => setTimeout(() => setSel(null), 1800)}
        onResponderTerminationRequest={() => false}
        accessible accessibilityLabel={`Chart of ${points.length} values from ${points[0]?.y} to ${points[points.length - 1]?.y} ${unit}`}
      >
        {w > 0 && (
          <Svg width={w} height={height}>
            {ticks.map((t) => (
              <G key={t}>
                <Line x1={padL} x2={w - padR} y1={Y(t)} y2={Y(t)} stroke={c.grid} strokeWidth={1} />
                <SvgText x={padL - 6} y={Y(t) + 4} fontSize={10} fill={c.text3} textAnchor="end">{t.toFixed(t % 1 ? 1 : 0)}</SvgText>
              </G>
            ))}
            {goal != null && goal >= lo && goal <= hi && (
              <Line x1={padL} x2={w - padR} y1={Y(goal)} y2={Y(goal)} stroke={c.accent} strokeWidth={1} strokeDasharray="2 4" />
            )}
            {projection && projection.length > 1 && <Path d={path(projection)} stroke={c.protein} strokeWidth={2} strokeDasharray="6 5" fill="none" />}
            {trend && trend.length > 1 && <Path d={path(trend)} stroke={c.accent} strokeWidth={2.5} fill="none" strokeLinejoin="round" />}
            {sorted.map((p, i) => (
              <Circle key={p.date + i} cx={X(p.date)} cy={Y(p.y)} r={sel === i ? 6 : 3.5} fill={trend ? c.card : c.accent} stroke={c.accent} strokeWidth={2} />
            ))}
            {s && <Line x1={X(s.date)} x2={X(s.date)} y1={padT} y2={padT + ih} stroke={c.text3} strokeWidth={1} />}
            <SvgText x={padL} y={height - 6} fontSize={10} fill={c.text3}>{formatDay(d0)}</SvgText>
            <SvgText x={w - padR} y={height - 6} fontSize={10} fill={c.text3} textAnchor="end">{formatDay(d1)}</SvgText>
          </Svg>
        )}
      </View>
      {(trend?.length || projection?.length) ? <Row gap={14} wrap style={{ marginTop: 6 }}>
        <Legend color={c.accent} label={labels?.points ?? "Weigh-ins"} dot />
        {trend && <Legend color={c.accent} label={labels?.trend ?? "7-day average"} />}
        {projection && projection.length > 1 && <Legend color={c.protein} label={labels?.projection ?? "Projection (estimate)"} dashed />}
        {goal != null && projection?.length ? <Legend color={c.accent} label="Goal" dotted /> : null}
      </Row> : null}
    </View>
  );
}

function Legend({ color, label, dashed, dot, dotted }: { color: string; label: string; dashed?: boolean; dot?: boolean; dotted?: boolean }) {
  return (
    <Row gap={6}>
      <Svg width={20} height={10}>
        {dot ? <Circle cx={10} cy={5} r={4} fill={color} /> : <Line x1={0} x2={20} y1={5} y2={5} stroke={color} strokeWidth={2.5} strokeDasharray={dashed ? "5 3" : dotted ? "2 3" : undefined} />}
      </Svg>
      <T v="caption" c="text2">{label}</T>
    </Row>
  );
}

/** Bars against an optional target line; tap or drag to read a value. Null = no data (no bar). Supports negatives. */
export function Bars({ data, target, height = 160, unit = "", color, fmt = (n: number) => String(Math.round(n)), dateFmt }: {
  data: { date: string; value: number | null }[]; target?: number; height?: number; unit?: string; color?: string; fmt?: (n: number) => string;
  dateFmt?: Intl.DateTimeFormatOptions;
}) {
  const c = useColors();
  const [w, setW] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const vals = data.map((d) => d.value).filter((v): v is number => v !== null);
  const max = Math.max(1, target ?? 0, ...vals) * 1.1;
  const min = Math.min(0, ...vals) * 1.1;
  const padB = 18, padT = 6;
  const ih = height - padB - padT;
  const Y = (v: number) => padT + ((max - v) / (max - min || 1)) * ih;
  const bw = data.length ? Math.max(2, Math.min(28, (w / data.length) * 0.66)) : 0;
  const step = data.length ? w / data.length : 0;
  const s = sel !== null ? data[sel] : null;
  const pick = (x: number) => { const i = Math.floor(x / (step || 1)); if (data[i] && i !== sel) { setSel(i); haptic.tap(); } };
  return (
    <View accessible accessibilityLabel={`Bar chart, ${data.length} bars${target ? `, target ${fmt(target)}${unit}` : ""}`}>
      <View style={{ height: 22 }}>
        {s ? <T v="sub"><T v="sub" c="text2">{formatDay(s.date, dateFmt ?? { weekday: "short", day: "numeric", month: "short" })}  </T>{s.value === null ? "no data" : `${fmt(s.value)}${unit}`}</T>
          : <T v="caption" c="text2">{target ? `Line = target ${fmt(target)}${unit}. ` : ""}Tap a bar for its value.</T>}
      </View>
      <View onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onResponderGrant={(e) => pick(e.nativeEvent.locationX)}
        onResponderMove={(e) => pick(e.nativeEvent.locationX)}>
        {w > 0 && (
          <Svg width={w} height={height}>
            {min < 0 && <Line x1={0} x2={w} y1={Y(0)} y2={Y(0)} stroke={c.grid} strokeWidth={1} />}
            {data.map((d, i) => {
              if (d.value === null) return null;
              const y0 = Y(0), y1 = Y(d.value);
              return <Rect key={d.date} x={i * step + (step - bw) / 2} y={Math.min(y0, y1)} width={bw} height={Math.max(0, Math.abs(y1 - y0))} rx={Math.min(4, bw / 2)}
                fill={d.value < 0 ? c.warn : color ?? c.accent} opacity={sel === null || sel === i ? 1 : 0.45} />;
            })}
            {target ? <Line x1={0} x2={w} y1={Y(target)} y2={Y(target)} stroke={c.text2} strokeWidth={1} strokeDasharray="4 4" /> : null}
            {data.length > 0 && <SvgText x={0} y={height - 4} fontSize={10} fill={c.text3}>{formatDay(data[0].date)}</SvgText>}
            {data.length > 1 && <SvgText x={w} y={height - 4} fontSize={10} fill={c.text3} textAnchor="end">{formatDay(data[data.length - 1].date)}</SvgText>}
          </Svg>
        )}
      </View>
    </View>
  );
}

/** Tiny trend line for the dashboard. */
export function Sparkline({ values, width = 120, height = 36, color }: { values: number[]; width?: number; height?: number; color?: string }) {
  const c = useColors();
  if (values.length < 2) return null;
  const lo = Math.min(...values), hi = Math.max(...values);
  const d = values.map((v, i) => `${i ? "L" : "M"}${(i / (values.length - 1)) * width},${height - 3 - ((v - lo) / (hi - lo || 1)) * (height - 6)}`).join("");
  return <Svg width={width} height={height}><Path d={d} stroke={color ?? c.accent} strokeWidth={2} fill="none" strokeLinejoin="round" /></Svg>;
}
