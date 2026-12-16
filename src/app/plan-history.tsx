import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { archiveVersion, duplicateVersion, ensureBaselineVersion, hasUnsavedChanges, listVersions, periodStats, renameVersion, restoreVersion, saveVersion } from "@/core/planHistory";
import { addDays, formatDay } from "@/core/time";
import type { PlanVersion } from "@/core/types";
import { useClock } from "@/state/hooks";
import { useLive } from "@/state/live";
import { run } from "@/state/ui";
import { Badge, Button, Card, Chip, Empty, Input, Note, Row, Screen, T } from "@/ui/kit";

const SOURCE: Record<PlanVersion["source"], string> = { manual: "Manual change", recommended: "Recommended", weekly_planner: "Weekly planner", before_change: "Saved automatically" };

/** Every saved copy of your diet and workout plan. Restoring never changes your meal or workout logs. */
export default function PlanHistory() {
  const db = getDB();
  const { today } = useClock();
  const [showArchived, setShowArchived] = useState(false);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [pick, setPick] = useState<string | null>(null);
  useEffect(() => { void ensureBaselineVersion(db); }, [db]);
  const d = useLive(async (x) => ({ versions: await listVersions(x), unsaved: await hasUnsavedChanges(x) }), []);
  const periods = useLive(async (x) => {
    const vs = (await listVersions(x)).filter((v) => !v.archived).sort((a, b) => a.createdAt - b.createdAt);
    const out: Record<string, Awaited<ReturnType<typeof periodStats>> & { days: number }> = {};
    for (const [i, v] of vs.entries()) {
      const from = new Date(v.createdAt + 5.5 * 3600_000).toISOString().slice(0, 10);
      const to = vs[i + 1] ? new Date(vs[i + 1].createdAt + 5.5 * 3600_000).toISOString().slice(0, 10) : today;
      out[v.id] = { ...(await periodStats(x, from, addDays(to, to > from ? -1 : 0))), days: Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86400000)) };
    }
    return out;
  }, [today]);
  if (!d) return null;
  const list = d.versions.filter((v) => showArchived || !v.archived);

  const compareWith = (id: string) => {
    if (!pick) { setPick(id); return; }
    if (pick === id) { setPick(null); return; }
    router.push({ pathname: "/plan-compare", params: { a: pick, b: id } });
    setPick(null);
  };
  const save = () => run(async () => { await saveVersion(db, { name, reason, source: "manual" }); setName(""); setReason(""); }, "Version saved");
  const restore = (v: PlanVersion) => Alert.alert(`Restore "${v.name}"?`, "Your current plan is saved first, so you can come back to it. Your meal and workout logs are not changed.", [
    { text: "Cancel", style: "cancel" },
    { text: "Restore", onPress: () => { void run(() => restoreVersion(db, v.id), "Plan restored"); } },
  ]);

  return (
    <Screen>
      {d.unsaved && <Note tone="warn" icon="alert-circle-outline">Your plan has changed since the last saved version. Save it below to keep a copy.</Note>}
      <Card style={{ gap: 8 }}>
        <T v="headline">Save the current plan</T>
        <Input placeholder="Version name (optional)" value={name} onChangeText={setName} />
        <Input placeholder="Why are you changing it?" value={reason} onChangeText={setReason} />
        <Button icon="save-outline" title="Save version" onPress={save} />
      </Card>
      {pick && <Note tone="accent" icon="git-compare-outline">Tap "Compare" on a second version to see differences. Tap the same one again to cancel.</Note>}
      <Row style={{ justifyContent: "space-between" }}>
        <T v="headline">Versions</T>
        <Chip label="Show archived" on={showArchived} onPress={() => setShowArchived(!showArchived)} />
      </Row>
      {list.length === 0 ? <Empty icon="git-branch-outline" title="No saved versions" body="The first one is saved automatically." /> : list.map((v) => {
        const p = periods?.[v.id];
        return (
          <Card key={v.id} style={{ gap: 6, borderWidth: pick === v.id ? 2 : 0 }}>
            <Row style={{ justifyContent: "space-between" }}>
              <View style={{ flex: 1 }}><T v="callout" style={{ fontWeight: "600" }}>{v.name}</T><T v="caption" c="text2">{formatDay(new Date(v.createdAt + 5.5 * 3600_000).toISOString().slice(0, 10), { day: "numeric", month: "short", year: "numeric" })} · {SOURCE[v.source]}</T></View>
              {v.archived && <Badge tone="muted" label="Archived" />}
            </Row>
            {v.reason !== "" && <T v="sub">Reason: {v.reason}</T>}
            {v.changes.slice(0, 4).map((c, i) => <T key={i} v="caption" c="text2">• {c}</T>)}
            {v.changes.length > 4 && <T v="caption" c="text3">and {v.changes.length - 4} more</T>}
            {p && p.days > 0 && !v.archived && (
              <T v="caption" c="text3">While in use (about {p.days} days): {p.weightStart !== null && p.weightEnd !== null ? `weight ${p.weightStart} to ${p.weightEnd} kg, ` : "no weights logged, "}{p.mealsPlanned ? `${p.mealsDone} of ${p.mealsPlanned} meals completed, ` : ""}{p.workoutsDone} workout{p.workoutsDone === 1 ? "" : "s"}</T>
            )}
            {renaming === v.id && (
              <Row gap={8}><Input style={{ flex: 1 }} value={newName} onChangeText={setNewName} /><Button small title="Save" onPress={() => run(async () => { await renameVersion(db, v.id, newName); setRenaming(null); })} /></Row>
            )}
            <Row wrap gap={8}>
              <Button small kind="secondary" icon="git-compare-outline" title={pick ? "Compare" : "Compare…"} onPress={() => compareWith(v.id)} />
              <Button small kind="secondary" icon="eye-outline" title="vs now" onPress={() => router.push({ pathname: "/plan-compare", params: { a: v.id, b: "current" } })} />
              <Button small icon="arrow-undo" title="Restore" onPress={() => restore(v)} />
              <Button small kind="ghost" icon="copy-outline" title="Duplicate" onPress={() => run(() => duplicateVersion(db, v.id), "Duplicated")} />
              <Button small kind="ghost" icon="create-outline" title="Rename" onPress={() => { setRenaming(renaming === v.id ? null : v.id); setNewName(v.name); }} />
              <Button small kind="ghost" icon={v.archived ? "archive" : "archive-outline"} title={v.archived ? "Unarchive" : "Archive"} onPress={() => run(() => archiveVersion(db, v.id, !v.archived))} />
            </Row>
          </Card>
        );
      })}
      <Note icon="shield-checkmark-outline">Versions are only ever added. Restoring a version replaces the plan going forward and never rewrites what you've already logged.</Note>
    </Screen>
  );
}
