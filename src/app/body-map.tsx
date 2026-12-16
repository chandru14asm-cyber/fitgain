import { router } from "expo-router";
import { useState } from "react";
import { Image, ScrollView, View } from "react-native";
import Svg, { Circle, G, Rect } from "react-native-svg";
import { BACK_VIEW, CHANGE_LABEL, FRONT_VIEW, PERIODS, periodRange, photosNear, REGION_LABEL, regionChange, regionSeries, relatedExercises, STEADY_BAND_CM, type Change, type Region } from "@/core/bodyMap";
import { formatDay } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { LineChart } from "@/ui/charts";
import { DateField } from "@/ui/DateField";
import { Badge, Button, Card, Chip, Empty, ListItem, Group, Note, Row, Screen, Segmented, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";

type Side = "front" | "back";

/** Rectangles per region, left and right where the body has both. Coordinates in a 200 x 360 box. */
const SHAPES: Record<Region, { x: number; y: number; w: number; h: number; r: number }[]> = {
  shoulders: [{ x: 46, y: 62, w: 32, h: 20, r: 10 }, { x: 122, y: 62, w: 32, h: 20, r: 10 }],
  chest: [{ x: 78, y: 66, w: 44, h: 44, r: 10 }],
  back: [{ x: 78, y: 66, w: 44, h: 44, r: 10 }],
  upperArm: [{ x: 42, y: 86, w: 18, h: 56, r: 8 }, { x: 140, y: 86, w: 18, h: 56, r: 8 }],
  forearm: [{ x: 36, y: 146, w: 16, h: 58, r: 8 }, { x: 148, y: 146, w: 16, h: 58, r: 8 }],
  waist: [{ x: 80, y: 114, w: 40, h: 46, r: 8 }],
  thigh: [{ x: 78, y: 166, w: 20, h: 92, r: 9 }, { x: 102, y: 166, w: 20, h: 92, r: 9 }],
  calf: [{ x: 80, y: 264, w: 16, h: 80, r: 8 }, { x: 104, y: 264, w: 16, h: 80, r: 8 }],
};

export default function BodyMap() {
  const { today } = useClock();
  const c = useColors();
  const [side, setSide] = useState<Side>("front");
  const [period, setPeriod] = useState<string>("30");
  const [custom, setCustom] = useState({ from: "2026-01-01", to: today });
  const [selRaw, setSel] = useState<Region>("waist");
  const data = useLive(async (db) => ({ ms: await db.measurements.toArray(), ex: await db.exercises.toArray(), photos: await db.photos.toArray() }), []);
  if (!data) return null;
  const range = periodRange(today, period, custom);
  const changes = new Map(data.ms.length ? (side === "front" ? FRONT_VIEW : BACK_VIEW).map((r) => [r, regionChange(r, data.ms, range.from, range.to)] as const) : []);
  const colourOf = (ch: Change | undefined): string => (ch === "up" ? c.protein : ch === "down" ? c.carbs : ch === "steady" ? c.text3 : c.track);
  const regions = side === "front" ? FRONT_VIEW : BACK_VIEW;
  const sel: Region = regions.includes(selRaw) ? selRaw : regions[0];
  const sc = regionChange(sel, data.ms, range.from, range.to);
  const series = regionSeries(sel, data.ms);
  const inRange = series.filter((p) => p.date >= range.from && p.date <= range.to);
  const photos = photosNear(data.photos, range.from, range.to, sel);
  const related = relatedExercises(sel, data.ex).slice(0, 6);

  return (
    <Screen>
      <Segmented<Side> value={side} onChange={setSide} options={[{ key: "front", label: "Front" }, { key: "back", label: "Back" }]} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {PERIODS.map((p) => <Chip key={p.key} label={p.label} on={period === p.key} onPress={() => setPeriod(p.key)} />)}
        <Chip label="Custom" on={period === "custom"} onPress={() => setPeriod("custom")} />
      </ScrollView>
      {period === "custom" && (
        <Card>
          <DateField label="From" value={custom.from} max={custom.to} onChange={(v) => setCustom({ ...custom, from: v })} />
          <DateField label="To" value={custom.to} min={custom.from} max={today} onChange={(v) => setCustom({ ...custom, to: v })} />
        </Card>
      )}
      <Card style={{ alignItems: "center", gap: 8 }}>
        <Svg width={240} height={330} viewBox="0 0 200 360" accessibilityLabel={`${side} body map. Tap a region.`}>
          <Circle cx={100} cy={32} r={20} fill={c.cardAlt} stroke={c.border} />
          <Rect x={92} y={50} width={16} height={14} fill={c.cardAlt} />
          {regions.map((r) => (
            <G key={r} onPress={() => setSel(r)}>
              {SHAPES[r].map((s, i) => (
                <Rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.r} fill={colourOf(changes.get(r)?.change)} opacity={sel === r ? 1 : 0.8}
                  stroke={sel === r ? c.text : c.border} strokeWidth={sel === r ? 2.5 : 1} strokeDasharray={changes.get(r)?.change === "none" || !changes.get(r) ? "4 3" : undefined} />
              ))}
            </G>
          ))}
        </Svg>
        <Row wrap gap={10} style={{ justifyContent: "center" }}>
          <Legend color={c.protein} label="Measured larger" /><Legend color={c.carbs} label="Measured smaller" /><Legend color={c.text3} label={`About the same (under ${STEADY_BAND_CM} cm)`} /><Legend color={c.track} label="Not enough data" />
        </Row>
        <T v="caption" c="text2" center>Colours show how a tape measurement changed. Bigger or smaller isn't good or bad: it could be muscle, fat or measuring differences.</T>
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {regions.map((r) => <Chip key={r} label={REGION_LABEL[r]} on={sel === r} onPress={() => setSel(r)} />)}
      </ScrollView>

      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <T v="title2">{REGION_LABEL[sel]}</T>
          <Badge tone="muted" label={CHANGE_LABEL[sc.change]} />
        </Row>
        {sel === "back" ? (
          <T v="sub" c="text2">There is no tape measurement for the back, so no number is shown. Use progress photos to compare.</T>
        ) : !sc.latest ? (
          <Empty icon="resize-outline" title="No measurements yet" body={`Add a ${REGION_LABEL[sel].toLowerCase()} measurement to start tracking it.`} action={<Button icon="add" title="Add measurements" onPress={() => router.push("/measurements")} />} />
        ) : (
          <>
            <Row style={{ justifyContent: "space-between" }}>
              <View><T v="caption" c="text2">Latest (measured)</T><T v="title2">{sc.latest.value} cm</T><T v="caption" c="text3">{formatDay(sc.latest.date, { day: "numeric", month: "short", year: "numeric" })}</T></View>
              {sc.baseline && sc.deltaCm !== null && (
                <View style={{ alignItems: "flex-end" }}><T v="caption" c="text2">vs {formatDay(sc.baseline.date, { day: "numeric", month: "short" })}</T><T v="title2">{sc.deltaCm > 0 ? "+" : ""}{sc.deltaCm} cm</T><T v="caption" c="text3">{sc.baselineInsidePeriod ? "first in this period" : `${sc.baseline.value} cm then`}</T></View>
              )}
            </Row>
            {sc.change === "none" && <T v="sub" c="text2">Need two measurements on different dates in or before this period to show a change.</T>}
            {inRange.length >= 2 && <LineChart points={inRange.map((p) => ({ date: p.date, y: p.value }))} height={170} unit="cm" />}
            <T v="sub" style={{ fontWeight: "600" }}>Previous measurements</T>
            {series.slice(-6).reverse().map((p) => <T key={p.date} v="sub" c="text2">{formatDay(p.date, { day: "numeric", month: "short", year: "numeric" })}: {p.value} cm</T>)}
            {sel === "upperArm" && <T v="caption" c="text3">Average of left and right where both were measured.</T>}
          </>
        )}
      </Card>

      {related.length > 0 && (
        <Group title="Exercises that work this area">
          {related.map((e) => <ListItem key={e.id} icon="barbell-outline" title={e.name} subtitle={e.muscles.join(", ")} />)}
        </Group>
      )}
      <Card style={{ gap: 6 }}>
        <T v="headline">Progress photos</T>
        {photos.length === 0 ? <T v="sub" c="text2">No photos in this period{sel === "back" ? " from the back view" : ""}.</T> : (
          <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
            {photos.map((p) => <View key={p.id}><Image source={{ uri: p.uri }} style={{ width: 90, height: 120, borderRadius: 8 }} accessibilityLabel={`${p.view} photo ${p.date}`} /><T v="caption" c="text2">{formatDay(p.date)}</T></View>)}
          </ScrollView>
        )}
        <Button small kind="secondary" icon="camera" title="Open photos" onPress={() => router.push("/photos")} />
      </Card>
      <Note icon="information-circle-outline">Everything here is data you measured yourself. FitGain doesn't estimate muscle or fat from it.</Note>
    </Screen>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return <Row gap={4}><View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: color }} /><T v="caption" c="text2">{label}</T></Row>;
}
