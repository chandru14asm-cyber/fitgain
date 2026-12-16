import { router } from "expo-router";
import { useState } from "react";
import { getDB } from "@/core/db";
import { deleteClips, downloadClips, formatMB, offlineStatus, pendingBytes, pickClips, type CancelToken } from "@/core/media/downloads";
import { getMediaSettings, mediaFor } from "@/core/media/store";
import { mediaIO, networkKind } from "@/services/mediaFiles";
import { useLive } from "@/state/live";
import { run, toast } from "@/state/ui";
import { Badge, Bar, Button, Card, Row, T } from "../kit";

/** Offline status and download/delete for one exercise's filmed clips (the animated diagram is built in). */
export function OfflineClips({ exerciseId }: { exerciseId: string }) {
  const d = useLive(async (db) => ({ media: await mediaFor(db, exerciseId), s: await getMediaSettings(db) }), [exerciseId]);
  const [prog, setProg] = useState<number | null>(null);
  const [tok, setTok] = useState<CancelToken | null>(null);
  if (!d) return null;
  const status = offlineStatus(d.media, exerciseId);
  const clips = pickClips(d.media, [exerciseId], d.s.downloadQuality);
  const saved = d.media.filter((m) => m.localPath).map((m) => m.id);
  const label = { none_available: "No filmed videos added", not_saved: "Not saved offline", partly: "Partly saved offline", saved: "Saved offline" }[status];
  const download = async () => {
    const t: CancelToken = { cancelled: false };
    setTok(t); setProg(0);
    const r = await downloadClips(getDB(), mediaIO, networkKind, clips, { wifiOnly: d.s.wifiOnly, cancel: t, onProgress: (p) => setProg(p.bytesTotal ? p.bytesDone / p.bytesTotal : p.total ? p.done / p.total : 0) });
    setTok(null); setProg(null);
    if (r.blocked === "wifi") toast("Wi-Fi only downloads are on. Connect to Wi-Fi or change it in Video settings.", "info");
    else if (r.blocked === "offline") toast("You're offline.", "error");
    else if (r.cancelled) toast("Download cancelled", "info");
    else if (r.failed.length) toast(`${r.failed.length} clip${r.failed.length > 1 ? "s" : ""} failed: ${r.failed[0].error}`, "error");
    else toast("Saved on this phone");
  };
  return (
    <Card style={{ gap: 8 }}>
      <Row style={{ justifyContent: "space-between" }}>
        <T v="headline">Offline</T>
        <Badge tone={status === "saved" ? "accent" : "muted"} label={label} />
      </Row>
      {status === "none_available" ? (
        <T v="caption" c="text2">The animated diagram is built into the app and always works offline. No filmed video has been added for this exercise yet; you can add licensed clips in Download manager.</T>
      ) : (
        <>
          {prog !== null ? (
            <>
              <Bar value={prog} max={1} />
              <Button small kind="secondary" icon="close" title="Cancel download" onPress={() => { if (tok) { tok.cancelled = true; tok.abort?.(); } }} />
            </>
          ) : (
            <Row gap={8}>
              {status !== "saved" && clips.length > 0 && <Button small icon="download-outline" title={`Save ${clips.length} clip${clips.length > 1 ? "s" : ""}${pendingBytes(clips) ? ` (${formatMB(pendingBytes(clips))})` : ""}`} onPress={download} />}
              {saved.length > 0 && <Button small kind="secondary" icon="trash-outline" title="Delete offline copy" onPress={() => run(() => deleteClips(getDB(), mediaIO, saved), "Removed from this phone")} />}
            </Row>
          )}
        </>
      )}
      <Button small kind="ghost" icon="cloud-download-outline" title="Download manager" onPress={() => router.push("/media-downloads")} />
    </Card>
  );
}
