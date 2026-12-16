import { useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { getDB } from "@/core/db";
import { markWeekReviewed } from "@/core/achievements";
import { View } from "react-native";
import { loadRange } from "@/core/dayData";
import { buildWeeklyReport, reportRows, reportToCsv, reportToHtml, reportToJson } from "@/core/report";
import { addDays, formatDay, weekStart } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { sharePdf, shareText } from "@/services/files";
import { Badge, Button, Card, Group, IconButton, ListItem, Note, Row, Screen, T } from "@/ui/kit";
import { useColors } from "@/ui/theme";

export default function Reports() {
  const c = useColors();
  const { today } = useClock();
  const { week } = useLocalSearchParams<{ week?: string }>();
  const [ws, setWs] = useState(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? weekStart(week) : weekStart(today));
  const d = useLive(async (db) => {
    const data = await loadRange(db, addDays(ws, -7), addDays(ws, 6));
    const ex = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    return { r: buildWeeklyReport(data, ws, ex, today), saved: await db.weeklyReports.count() };
  }, [ws, today]);
  const current = ws === weekStart(today);
  // Looking at a finished week's report counts as your weekly review.
  useEffect(() => { if (!current) markWeekReviewed(getDB(), ws).catch(() => {}); }, [ws, current]);
  if (!d) return null;
  const { r } = d;
  const base = `fitgain-report-${r.weekStart}`;
  return (
    <Screen>
      <Card pad={false} style={{ paddingVertical: 8 }}>
        <Row style={{ justifyContent: "space-between", paddingHorizontal: 6 }}>
          <IconButton icon="chevron-back" label="Previous week" onPress={() => setWs(addDays(ws, -7))} />
          <View style={{ alignItems: "center", gap: 2 }}>
            <T v="headline">{formatDay(r.weekStart)} – {formatDay(r.weekEnd, { day: "numeric", month: "short", year: "numeric" })}</T>
            {current && <Badge label="In progress" tone="warn" />}
          </View>
          <IconButton icon="chevron-forward" label="Next week" color={current ? c.text3 : undefined} onPress={() => !current && setWs(addDays(ws, 7))} />
        </Row>
      </Card>
      <Row gap={8}>
        <View style={{ flex: 1 }}><Button small kind="secondary" icon="document-outline" title="PDF" onPress={() => run(() => sharePdf(reportToHtml(r), `${base}.pdf`), "Report generated")} /></View>
        <View style={{ flex: 1 }}><Button small kind="secondary" icon="grid-outline" title="CSV" onPress={() => run(() => shareText(`${base}.csv`, reportToCsv(r), "text/csv", "public.comma-separated-values-text"), "Report generated")} /></View>
        <View style={{ flex: 1 }}><Button small kind="secondary" icon="code-slash-outline" title="JSON" onPress={() => run(() => shareText(`${base}.json`, reportToJson(r), "application/json", "public.json"), "Report generated")} /></View>
      </Row>
      <Group>
        {reportRows(r).slice(1).map(([k, v]) => <ListItem key={k} title={k} right={<T v="callout" style={{ fontWeight: "600", maxWidth: 170, textAlign: "right" }}>{v}</T>} />)}
      </Group>
      {r.strength.length > 0 && (
        <Group title="Strength">
          {r.strength.map((s) => <ListItem key={s.exercise} title={s.exercise} subtitle={`last week ${s.lastWeek}`} right={<Row gap={6}><T v="callout">{s.thisWeek}</T>{s.improved && <Badge label="↑" />}</Row>} />)}
        </Group>
      )}
      <Card style={{ gap: 6 }}><T v="headline">Nutritional gaps</T>{(r.gaps.length ? r.gaps : ["No gaps found on logged days."]).map((g) => <T key={g} v="sub">• {g}</T>)}</Card>
      <Card style={{ gap: 6 }}><T v="headline">Suggested improvements for next week</T>{r.suggestions.map((g) => <T key={g} v="sub">• {g}</T>)}</Card>
      <Note>A report for each finished week is generated automatically when you open FitGain and kept on this phone ({d.saved} saved). Exports are created on the phone and shared only where you choose in the share sheet.</Note>
    </Screen>
  );
}
