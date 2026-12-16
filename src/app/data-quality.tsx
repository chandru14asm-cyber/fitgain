import { useCallback, useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { applyFix, dismissIssue, KIND_LABEL, scan, undoCorrection, type Issue } from "@/core/dataQuality";
import { formatDay } from "@/core/time";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Empty, Note, Row, Screen, Segmented, T } from "@/ui/kit";

type Tab = "issues" | "history";

/** Looks for likely mistakes in your logs. Nothing changes until you confirm a fix, and every fix can be undone. */
export default function DataQuality() {
  const db = getDB();
  const { today } = useClock();
  const [tab, setTab] = useState<Tab>("issues");
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [busy, setBusy] = useState(false);
  const rescan = useCallback(async () => { setBusy(true); try { setIssues(await scan(db, { today })); } finally { setBusy(false); } }, [db, today]);
  useEffect(() => { void rescan(); }, [rescan]);
  const history = useLive((x) => x.corrections.toArray().then((r) => r.sort((a, b) => b.createdAt - a.createdAt)), []);

  const confirm = (issue: Issue, fixKey: string, label: string, destructive: boolean) => Alert.alert(label, `${issue.record}\n\n${destructive ? "This removes the record, but you can undo it from the History tab." : "The original value is kept in History so you can undo it."}`, [
    { text: "Cancel", style: "cancel" },
    { text: destructive ? "Remove" : "Apply", style: destructive ? "destructive" : "default", onPress: async () => { if (await run(() => applyFix(db, issue, fixKey), "Done. Undo is in History.")) void rescan(); } },
  ]);

  return (
    <Screen>
      <Segmented<Tab> value={tab} onChange={setTab} options={[{ key: "issues", label: `To review${issues ? ` ${issues.length}` : ""}` }, { key: "history", label: "History" }]} />
      {tab === "issues" && (
        <>
          <Row style={{ justifyContent: "space-between" }}>
            <T v="sub" c="text2">Checked the last 90 days.</T>
            <Button small kind="secondary" icon="refresh" title="Scan again" loading={busy} onPress={rescan} />
          </Row>
          {issues === null ? <T c="text2">Scanning…</T> : issues.length === 0 ? (
            <Empty icon="checkmark-done-outline" title="Nothing to fix" body="No duplicates, missing amounts, unit mix-ups or unusual values were found in your recent logs." />
          ) : issues.map((i) => (
            <Card key={i.id} style={{ gap: 6 }}>
              <Row style={{ justifyContent: "space-between" }}><T v="callout" style={{ fontWeight: "600", flex: 1 }}>{i.title}</T><Badge tone="muted" label={KIND_LABEL[i.kind]} /></Row>
              <T v="sub">{i.detail}</T>
              <View style={{ backgroundColor: "rgba(127,127,127,0.12)", borderRadius: 8, padding: 8 }}><T v="caption" c="text2">Affected: {i.record}</T></View>
              <T v="sub" c="text2">Suggestion: {i.suggestion}</T>
              <Row wrap gap={8}>
                {i.fixes.map((f) => <Button key={f.key} small kind={f.destructive ? "secondary" : "primary"} icon={f.destructive ? "trash-outline" : "checkmark"} title={f.label} onPress={() => confirm(i, f.key, f.label, f.destructive)} />)}
                <Button small kind="ghost" title="Keep as is" onPress={() => run(() => dismissIssue(db, i), "Kept").then(() => rescan())} />
              </Row>
            </Card>
          ))}
          <Note icon="shield-checkmark-outline">Meals, workouts and weights are only changed after you confirm. Tapping "Keep as is" hides a finding without touching your data.</Note>
        </>
      )}
      {tab === "history" && (!history || history.length === 0 ? <Empty icon="time-outline" title="No corrections yet" body="Fixes you confirm will be listed here with an Undo button." /> : history.map((h) => (
        <Card key={h.id} style={{ gap: 4, opacity: h.undone ? 0.6 : 1 }}>
          <Row style={{ justifyContent: "space-between" }}>
            <T v="caption" c="text2">{formatDay(new Date(h.createdAt + 5.5 * 3600_000).toISOString().slice(0, 10), { day: "numeric", month: "short", year: "numeric" })}</T>
            <Badge tone={h.action === "dismissed" ? "muted" : "accent"} label={h.undone ? "Undone" : h.action === "deleted" ? "Removed" : h.action === "edited" ? "Edited" : "Kept as is"} />
          </Row>
          <T v="sub">{h.description}</T>
          {h.action !== "dismissed" && !h.undone && <Button small kind="secondary" icon="arrow-undo" title="Undo" onPress={() => run(async () => { await undoCorrection(db, h.id); }, "Restored").then(() => rescan())} />}
          {h.action === "dismissed" && !h.undone && <Button small kind="ghost" title="Show again" onPress={() => run(async () => { await db.corrections.put({ ...h, undone: true }); }).then(() => rescan())} />}
        </Card>
      )))}
    </Screen>
  );
}
