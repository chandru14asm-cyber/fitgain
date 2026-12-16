import { useEffect, useMemo, useState } from "react";
import { Stack } from "expo-router";
import { View } from "react-native";
import { getDB } from "@/core/db";
import { SECTION_IDS, SECTION_LABEL, KIND_LABEL, buildHealthReport, defaultOptions, healthReportToHtml, loadReportData, reportRange, type Block, type ReportOptions } from "@/core/healthReport";
import { sharePdf } from "@/services/files";
import { useClock } from "@/state/hooks";
import { run } from "@/state/ui";
import { Badge, Button, Card, Chip, Group, ListItem, Note, Row, Screen, T, ToggleRow } from "@/ui/kit";
import { DateField } from "@/ui/DateField";

type Loaded = Awaited<ReturnType<typeof loadReportData>>;

function BlockView({ b }: { b: Block }) {
  switch (b.type) {
    case "kv": return <View style={{ gap: 3 }}>{b.rows.map(([k, v]) => <Row key={k} style={{ justifyContent: "space-between" }}><T v="sub" c="text2" style={{ flex: 1 }}>{k}</T><T v="sub" style={{ flex: 1, textAlign: "right" }}>{v}</T></Row>)}</View>;
    case "table": return <View style={{ gap: 3 }}><T v="caption" c="text2">{b.head.join(" · ")}</T>{b.rows.slice(0, 12).map((r, i) => <T key={i} v="sub">{r.join(" · ")}</T>)}{b.rows.length > 12 && <T v="caption" c="text2">…and {b.rows.length - 12} more rows (all are in the PDF)</T>}</View>;
    case "list": return <View style={{ gap: 2 }}>{b.items.slice(0, 8).map((x, i) => <T key={i} v="sub">• {x}</T>)}{b.items.length > 8 && <T v="caption" c="text2">…and {b.items.length - 8} more</T>}</View>;
    case "text": return <T v="caption" c="text2">{b.text}</T>;
  }
}

export default function HealthReportScreen() {
  const { today } = useClock();
  const [opts, setOpts] = useState<ReportOptions>(() => defaultOptions(reportRange("90d", today).from, today));
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let alive = true;
    loadReportData(getDB(), opts.from, opts.to).then((l) => alive && setLoaded(l)).catch(() => {});
    return () => { alive = false; };
  }, [opts.from, opts.to]);
  const built = useMemo(() => {
    if (!loaded) return null;
    try { return { report: buildHealthReport(loaded, opts, today) }; } catch (e) { return { error: e instanceof Error ? e.message : String(e) }; }
  }, [loaded, opts, today]);
  const set = (p: Partial<ReportOptions>) => setOpts((o) => ({ ...o, ...p }));
  const preset = (k: "30d" | "90d" | "6m" | "1y") => set(reportRange(k, today));

  return (
    <Screen>
      <Stack.Screen options={{ title: "Health report" }} />
      <Note icon="shield-checkmark-outline">Made on this phone for you to share with a doctor or dietitian. Nothing is uploaded, and only what you switch on below is included. It contains no diagnosis or prediction.</Note>
      <Card style={{ gap: 6 }}>
        <T v="headline">Period</T>
        <Row gap={6} wrap>
          <Chip label="30 days" onPress={() => preset("30d")} /><Chip label="90 days" onPress={() => preset("90d")} />
          <Chip label="6 months" onPress={() => preset("6m")} /><Chip label="1 year" onPress={() => preset("1y")} />
        </Row>
        <DateField label="From" value={opts.from} max={opts.to} onChange={(v) => set({ from: v })} />
        <DateField label="To" value={opts.to} min={opts.from} max={today} onChange={(v) => set({ to: v })} />
      </Card>
      <Group title="Include these sections">
        {SECTION_IDS.map((id) => <ToggleRow key={id} title={SECTION_LABEL[id]} value={opts.sections[id]} onChange={(v) => set({ sections: { ...opts.sections, [id]: v } })} />)}
      </Group>
      <Group title="Private details (off by default)" footer="Free-text notes can contain personal information, so they are left out unless you switch them on. Ratings and averages are included without the notes.">
        <ToggleRow title="My name" value={opts.includeName} onChange={(v) => set({ includeName: v })} />
        <ToggleRow title="Age and sex" value={opts.includeAgeSex} onChange={(v) => set({ includeAgeSex: v })} />
        <ToggleRow title="My written notes and symptoms" subtitle="From weight, sleep, symptom and pain notes" value={opts.includeNotes} onChange={(v) => set({ includeNotes: v })} />
      </Group>
      <T v="headline">Preview</T>
      {!built ? null : "error" in built ? <Note tone="warn">{built.error}</Note> : (
        <>
          {built.report.patient.length > 0 && <Card><View style={{ gap: 3 }}>{built.report.patient.map(([k, v]) => <Row key={k} style={{ justifyContent: "space-between" }}><T v="sub" c="text2">{k}</T><T v="sub">{v}</T></Row>)}</View></Card>}
          {built.report.sections.map((s) => (
            <Card key={s.id} style={{ gap: 8 }}>
              <T v="headline">{s.title}</T>
              <Row gap={6} wrap>{s.kinds.map((k) => <Badge key={k} label={KIND_LABEL[k]} tone={k === "missing" ? "danger" : k === "estimated" ? "warn" : k === "measured" ? "accent" : "muted"} />)}</Row>
              {s.empty ? <T v="sub" c="text2">{s.empty}</T> : null}
              {s.blocks.map((b, i) => <BlockView key={i} b={b} />)}
            </Card>
          ))}
          <Card style={{ gap: 4 }}>
            <T v="headline">Missing or limited records</T>
            {built.report.missing.length ? built.report.missing.map((m, i) => <T key={i} v="sub">• {m}</T>) : <T v="sub" c="text2">No significant gaps found in the sections included.</T>}
          </Card>
          <Button icon="document-outline" title="Create PDF to share" onPress={() => run(() => sharePdf(healthReportToHtml(built.report), `fitgain-health-${opts.from}-to-${opts.to}.pdf`), "PDF created")} />
          <T v="caption" c="text3" center>Journal entries can be added to this report once the fitness journal is available.</T>
        </>
      )}
    </Screen>
  );
}
