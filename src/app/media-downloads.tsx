import { router, Stack } from "expo-router";
import { useRef, useState } from "react";
import { Alert, View } from "react-native";
import { getDB } from "@/core/db";
import { CATEGORY_LABEL, LIBRARY, LIB_BY_ID, LIB_CATEGORIES, type LibCategory } from "@/core/library/catalog";
import { deleteClips, downloadClips, formatMB, libIdsForCategory, libIdsForSession, libIdsForWeek, offlineStatus, pendingBytes, pickClips, reconcileClips, storageUsage, type CancelToken, type DownloadProgress } from "@/core/media/downloads";
import { missingReport, missingText } from "@/core/media/missing";
import { getMediaSettings, saveMediaSettings } from "@/core/media/store";
import { MEDIA_QUALITIES, type MediaQuality } from "@/core/media/types";
import { shareText } from "@/services/files";
import { mediaIO, networkKind } from "@/services/mediaFiles";
import { useLive } from "@/state/live";
import { run, toast } from "@/state/ui";
import { WEEKDAYS } from "@/core/time";
import { Badge, Bar, Button, Card, Chip, Group, ListItem, Note, Row, Screen, Segmented, T, ToggleRow } from "@/ui/kit";
import { useEffect } from "react";

const STATUS = { none_available: ["No clip", "muted"], not_saved: ["Online only", "warn"], partly: ["Partly saved", "warn"], saved: ["Offline", "accent"] } as const;

export default function MediaDownloads() {
  const d = useLive(async (db) => ({ media: await db.exerciseMedia.toArray(), plan: await db.workoutPlan.toArray(), settings: await getMediaSettings(db) }), []);
  const [prog, setProg] = useState<DownloadProgress | null>(null);
  const [cat, setCat] = useState<LibCategory>("bodyweight");
  const [showMissing, setShowMissing] = useState(false);
  const cancel = useRef<CancelToken>({ cancelled: false });
  useEffect(() => { reconcileClips(getDB(), mediaIO).catch(() => {}); }, []);
  if (!d) return null;
  const { media, plan, settings } = d;
  const use = storageUsage(media);
  const busy = !!prog;

  const start = (ids: string[], label: string) => {
    const clips = pickClips(media, ids, settings.downloadQuality);
    if (!clips.length) { toast(`No downloadable clips for ${label} yet. Import a manifest first.`, "info"); return; }
    const todo = clips.filter((c) => !c.localPath);
    if (!todo.length) { toast("Already saved on this phone", "info"); return; }
    const go = () => {
      cancel.current = { cancelled: false };
      setProg({ done: 0, total: todo.length, current: "", bytesDone: 0, bytesTotal: 0 });
      run(async () => {
        const r = await downloadClips(getDB(), mediaIO, networkKind, clips, { wifiOnly: settings.wifiOnly, onProgress: setProg, cancel: cancel.current });
        if (r.blocked === "wifi") throw new Error("Not on Wi-Fi. Connect to Wi-Fi or turn off Wi-Fi only in settings.");
        if (r.blocked === "offline") throw new Error("No internet connection.");
        if (r.failed.length) throw new Error(`${r.failed.length} clip(s) failed: ${r.failed[0].error}`);
        if (r.cancelled) toast(`Stopped. ${r.downloaded.length} saved.`, "info");
      }, "Saved for offline").finally(() => setProg(null));
    };
    const size = pendingBytes(todo);
    Alert.alert(`Download ${label}?`, `${todo.length} clips${size ? `, about ${formatMB(size)}` : ""}, ${settings.downloadQuality} quality${settings.wifiOnly ? ", Wi-Fi only" : ""}.`, [
      { text: "Cancel", style: "cancel" }, { text: "Download", onPress: go },
    ]);
  };
  const removeIds = (ids: string[], label: string) => Alert.alert(`Delete ${label}?`, "The clips stay available online; only the saved files are deleted.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => run(() => deleteClips(getDB(), mediaIO, ids), "Deleted") },
  ]);
  const downloadedIds = media.filter((m) => m.localPath).map((m) => m.id);
  const withClips = [...new Set(media.filter((m) => m.source === "video").map((m) => m.exerciseId))];
  const report = missingReport(media);
  const strengthDays = plan.filter((p) => p.type !== "rest").sort((a, b) => a.weekday - b.weekday);

  return (
    <Screen>
      <Stack.Screen options={{ title: "Video downloads" }} />
      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <T v="headline">Offline clips</T>
            <T v="sub" c="text2">{use.downloaded} of {use.clips} saved · {formatMB(use.bytes)} used on this phone</T>
          </View>
          <Badge label={use.downloaded ? "Offline" : "None saved"} tone={use.downloaded ? "accent" : "muted"} />
        </Row>
        {prog ? (
          <View style={{ gap: 6 }}>
            <Bar value={prog.bytesTotal > 0 ? prog.bytesDone : prog.done} max={Math.max(1, prog.bytesTotal > 0 ? prog.bytesTotal : prog.total)} />
            <T v="sub" c="text2">Clip {Math.min(prog.done + 1, prog.total)} of {prog.total}{prog.bytesTotal ? ` · ${formatMB(prog.bytesDone)} of ${formatMB(prog.bytesTotal)}` : ""}</T>
            <Button title="Cancel download" kind="secondary" icon="close-circle-outline" onPress={() => { cancel.current.cancelled = true; cancel.current.abort?.(); }} />
          </View>
        ) : null}
        {use.clips === 0 && (
          <Note icon="film-outline">No filmed clips are installed. FitGain’s animated diagrams work offline already. To add licensed clips, import a manifest.</Note>
        )}
        <Row wrap>
          <Button small title="Import clips" icon="add-circle-outline" kind="secondary" onPress={() => router.push("/media-import")} />
          <Button small title="Settings" icon="settings-outline" kind="secondary" onPress={() => router.push("/media-settings")} />
        </Row>
      </Card>

      <Group title="Download options">
        <ToggleRow title="Wi-Fi only" subtitle="Never use mobile data" value={settings.wifiOnly} onChange={(v) => run(() => saveMediaSettings(getDB(), { wifiOnly: v }))} />
      </Group>
      <T v="headline">Quality</T>
      <Segmented<MediaQuality> value={settings.downloadQuality} options={MEDIA_QUALITIES.map((q) => ({ key: q, label: q[0].toUpperCase() + q.slice(1) }))} onChange={(q) => run(() => saveMediaSettings(getDB(), { downloadQuality: q }))} />

      <Group title="Save for offline">
        <ListItem icon="calendar-outline" title="Whole weekly plan" subtitle={`${strengthDays.length} training days`} onPress={busy ? undefined : () => start(libIdsForWeek(plan), "the weekly plan")} />
        {strengthDays.map((p) => (
          <ListItem key={p.weekday} icon="barbell-outline" title={`${WEEKDAYS[p.weekday]}: ${p.title}`} subtitle="One workout session" onPress={busy ? undefined : () => start(libIdsForSession(p), `${WEEKDAYS[p.weekday]}’s session`)} />
        ))}
      </Group>
      <Card style={{ gap: 8 }}>
        <T v="headline">A category</T>
        <Row wrap>{LIB_CATEGORIES.map((c) => <Chip key={c} label={CATEGORY_LABEL[c]} on={cat === c} onPress={() => setCat(c)} />)}</Row>
        <Button title={`Save ${CATEGORY_LABEL[cat]} clips`} icon="download-outline" disabled={busy} onPress={() => start(libIdsForCategory(cat), CATEGORY_LABEL[cat])} />
      </Card>

      <Group title="Exercises with clips" footer={withClips.length ? undefined : "Nothing here until a manifest is imported."}>
        {withClips.map((id) => {
          const ex = LIB_BY_ID.get(id); const st = offlineStatus(media, id); const [label, tone] = STATUS[st];
          const mine = media.filter((m) => m.exerciseId === id && m.localPath).map((m) => m.id);
          return <ListItem key={id} icon="play-circle-outline" title={ex?.name ?? id} subtitle={label}
            right={<Badge label={label} tone={tone} />}
            onPress={busy ? undefined : () => (st === "saved" ? removeIds(mine, ex?.name ?? id) : start([id], ex?.name ?? id))} />;
        })}
      </Group>
      {downloadedIds.length > 0 && <Button title="Delete all downloads" kind="secondary" icon="trash-outline" onPress={() => removeIds(downloadedIds, "all downloads")} />}

      <Card style={{ gap: 8 }}>
        <Row style={{ justifyContent: "space-between" }}>
          <View style={{ flex: 1 }}>
            <T v="headline">Missing videos</T>
            <T v="sub" c="text2">{report.missingClips} of {report.neededClips} filmed clips are missing · {report.exercisesWithAll} of {report.exercises} exercises complete</T>
          </View>
        </Row>
        <Note icon="information-circle-outline">Until filmed clips exist, FitGain shows its own animated diagram (side view). Front and rear views have no video yet.</Note>
        <Row wrap>
          <Button small title={showMissing ? "Hide list" : "Show list"} kind="secondary" onPress={() => setShowMissing((s) => !s)} />
          <Button small title="Share list" icon="share-outline" kind="secondary" onPress={() => run(() => shareText("fitgain-missing-clips.txt", missingText(report), "text/plain", "public.plain-text"))} />
        </Row>
        {showMissing && report.rows.filter((r) => r.missing.length).map((r) => (
          <T key={r.exerciseId} v="sub" c="text2">{r.name}: {r.have}/{r.needed} clips</T>
        ))}
      </Card>
    </Screen>
  );
}
