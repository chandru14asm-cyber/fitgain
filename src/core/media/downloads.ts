import type { FitGainDB } from "../db";
import { LIBRARY, LIB_BY_ID, type LibCategory } from "../library/catalog";
import type { WorkoutPlanDay } from "../types";
import type { ExerciseMedia, MediaQuality } from "./types";
import type { MediaFileIO, NetworkInfo } from "./io";

/* ---------- which exercises ---------- */

/** library exercise ids for a workout plan's exercise ids (planId / alsoFor in the catalog) */
export function libIdsForPlanExercises(planIds: string[]): string[] {
  const want = new Set(planIds);
  return LIBRARY.filter((e) => (e.planId && want.has(e.planId)) || e.alsoFor?.some((p) => want.has(p))).map((e) => e.id);
}
export function libIdsForSession(day: WorkoutPlanDay | undefined): string[] {
  if (!day) return [];
  return libIdsForPlanExercises([...day.warmup, ...day.main, ...day.cooldown].map((p) => p.exerciseId));
}
export function libIdsForWeek(plans: WorkoutPlanDay[]): string[] {
  return [...new Set(plans.flatMap(libIdsForSession))];
}
export function libIdsForCategory(cat: LibCategory): string[] {
  return LIBRARY.filter((e) => e.category === cat).map((e) => e.id);
}

/* ---------- which clips ---------- */

const RANK: Record<MediaQuality, number> = { low: 0, standard: 1, high: 2 };

/**
 * One clip per exercise + kind + angle: the wanted quality, else the closest one
 * (a lower one first, so we never silently pick something bigger than asked).
 * Adaptive streams (.m3u8) cannot be saved as one file, so they are left out here.
 */
export function pickClips(media: ExerciseMedia[], exerciseIds: string[], quality: MediaQuality): ExerciseMedia[] {
  const ids = new Set(exerciseIds);
  const groups = new Map<string, ExerciseMedia[]>();
  for (const m of media) {
    if (m.source !== "video" || !ids.has(m.exerciseId) || isStream(m.url)) continue;
    const k = `${m.exerciseId}|${m.kind}|${m.angle}`;
    groups.set(k, [...(groups.get(k) ?? []), m]);
  }
  const want = RANK[quality];
  return [...groups.values()].map((g) =>
    [...g].sort((a, b) => Math.abs(RANK[a.quality] - want) - Math.abs(RANK[b.quality] - want) || RANK[a.quality] - RANK[b.quality])[0]);
}
export const isStream = (url: string) => /\.m3u8(\?|$)/i.test(url);

export function clipFileName(m: Pick<ExerciseMedia, "id" | "url" | "contentVersion">): string {
  const ext = (/\.(mp4|mov|m4v|webm)(\?|$)/i.exec(m.url)?.[1] ?? "mp4").toLowerCase();
  return `${m.id.replace(/[^a-z0-9]+/gi, "_")}_v${m.contentVersion}.${ext}`;
}

/* ---------- queue ---------- */

export interface DownloadProgress { done: number; total: number; current: string; bytesDone: number; bytesTotal: number }
export interface CancelToken { cancelled: boolean; abort?: () => void }
export interface DownloadReport { downloaded: string[]; skipped: string[]; failed: { id: string; error: string }[]; cancelled: boolean; blocked: "wifi" | "offline" | null }

/**
 * Download clips one by one (a queue). Checks the network before each clip, so turning Wi-Fi
 * off or leaving it stops the queue. Cancel stops the running clip and removes its partial file.
 */
export async function downloadClips(
  db: FitGainDB, io: MediaFileIO, net: NetworkInfo, clips: ExerciseMedia[],
  opts: { wifiOnly: boolean; onProgress?: (p: DownloadProgress) => void; cancel?: CancelToken; now?: () => number },
): Promise<DownloadReport> {
  const rep: DownloadReport = { downloaded: [], skipped: [], failed: [], cancelled: false, blocked: null };
  const cancel = opts.cancel ?? { cancelled: false };
  const todo: ExerciseMedia[] = [];
  for (const c of clips) {
    if (c.localPath && (await io.exists(clipFileName(c)))) rep.skipped.push(c.id); else todo.push(c);
  }
  const bytesTotal = todo.reduce((s, c) => s + c.bytes, 0);
  let bytesDone = 0;
  for (let i = 0; i < todo.length; i++) {
    if (cancel.cancelled) { rep.cancelled = true; break; }
    const n = await net();
    if (n === "none") { rep.blocked = "offline"; break; }
    if (opts.wifiOnly && n !== "wifi") { rep.blocked = "wifi"; break; }
    const c = todo[i];
    const name = clipFileName(c);
    const ctl = new AbortController();
    cancel.abort = () => ctl.abort();
    opts.onProgress?.({ done: i, total: todo.length, current: c.id, bytesDone, bytesTotal });
    try {
      const size = await io.download(c.url, name, (w) => opts.onProgress?.({ done: i, total: todo.length, current: c.id, bytesDone: bytesDone + w, bytesTotal }), ctl.signal);
      await db.exerciseMedia.put({ ...c, localPath: io.pathOf(name), bytes: size, downloadedAt: (opts.now ?? Date.now)() });
      bytesDone += size;
      rep.downloaded.push(c.id);
    } catch (e) {
      await io.remove(name).catch(() => {});
      if (cancel.cancelled) { rep.cancelled = true; break; }
      rep.failed.push({ id: c.id, error: e instanceof Error ? e.message : String(e) });
    }
  }
  cancel.abort = undefined;
  opts.onProgress?.({ done: todo.length, total: todo.length, current: "", bytesDone, bytesTotal });
  return rep;
}

export async function deleteClips(db: FitGainDB, io: MediaFileIO, ids: string[]): Promise<number> {
  let n = 0;
  for (const id of ids) {
    const m = await db.exerciseMedia.get(id);
    if (!m?.localPath) continue;
    await io.remove(clipFileName(m)).catch(() => {});
    await db.exerciseMedia.put({ ...m, localPath: null, downloadedAt: null });
    n++;
  }
  return n;
}

/* ---------- status and storage ---------- */

export interface StorageUsage { clips: number; downloaded: number; bytes: number }
export function storageUsage(media: ExerciseMedia[]): StorageUsage {
  const vids = media.filter((m) => m.source === "video");
  const dl = vids.filter((m) => m.localPath);
  return { clips: vids.length, downloaded: dl.length, bytes: dl.reduce((s, m) => s + m.bytes, 0) };
}
/** Pending download size for a set of clips (uses sizes from the manifest; 0 if unknown). */
export const pendingBytes = (clips: ExerciseMedia[]) => clips.filter((c) => !c.localPath).reduce((s, c) => s + c.bytes, 0);

export type OfflineStatus = "none_available" | "not_saved" | "partly" | "saved";
export function offlineStatus(media: ExerciseMedia[], exerciseId: string): OfflineStatus {
  const v = media.filter((m) => m.source === "video" && m.exerciseId === exerciseId && !isStream(m.url));
  if (!v.length) return "none_available";
  const n = v.filter((m) => m.localPath).length;
  return n === 0 ? "not_saved" : n === v.length ? "saved" : "partly";
}
export const hasLibraryEntry = (id: string) => LIB_BY_ID.has(id);

/** After a restore or a system clean-up: drop localPath when the file is gone. */
export async function reconcileClips(db: FitGainDB, io: MediaFileIO): Promise<number> {
  let fixed = 0;
  for (const m of await db.exerciseMedia.toArray()) {
    if (m.localPath && !(await io.exists(clipFileName(m)))) {
      await db.exerciseMedia.put({ ...m, localPath: null, downloadedAt: null });
      fixed++;
    }
  }
  return fixed;
}

export function formatMB(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${Math.max(0, Math.round(bytes / 1e3))} KB`;
}
