import { z } from "zod";
import type { FitGainDB } from "../db";
import { LIB_BY_ID } from "../library/catalog";
import { ExerciseMedia, MEDIA_ANGLES, MEDIA_KINDS, MEDIA_QUALITIES, MediaLicense, mediaId } from "./types";
import type { MediaFileIO } from "./io";
import { clipFileName } from "./downloads";

/**
 * A media manifest is a small JSON file that lists licensed exercise clips.
 * Adding one needs no rebuild: import it from a file or a link you type.
 * FitGain never ships or fetches clips by itself.
 */
export const MANIFEST_FORMAT = 1;

const httpsUrl = z.string().max(1000).url().refine((u) => u.toLowerCase().startsWith("https://"), "Links must start with https://");

export const ManifestClip = z.object({
  exerciseId: z.string().min(1),
  kind: z.enum(MEDIA_KINDS).default("demo"),
  angle: z.enum(MEDIA_ANGLES).default("side"),
  quality: z.enum(MEDIA_QUALITIES).default("standard"),
  url: httpsUrl,
  thumbnailUrl: z.union([httpsUrl, z.literal("")]).default(""),
  durationSec: z.number().min(0).max(3600).nullable().default(null),
  bytes: z.number().int().min(0).default(0),
  contentVersion: z.number().int().min(1).default(1),
  license: MediaLicense.pick({ license: true, author: true, sourceUrl: true }),
});
export type ManifestClip = z.infer<typeof ManifestClip>;

export const MediaManifest = z.object({
  format: z.literal(MANIFEST_FORMAT),
  manifestId: z.string().min(1).max(80).regex(/^[a-z0-9][a-z0-9._-]*$/i, "Use letters, numbers, dots, dashes"),
  name: z.string().min(1).max(120),
  publisher: z.string().max(120).default(""),
  clips: z.array(ManifestClip).min(1).max(2000),
});
export type MediaManifest = z.infer<typeof MediaManifest>;

export type ParseResult = { ok: true; manifest: MediaManifest } | { ok: false; errors: string[] };

/** Parse and validate manifest text. Reports every problem in plain words. */
export function parseManifest(text: string): ParseResult {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, errors: ["This is not a valid JSON file."] }; }
  const r = MediaManifest.safeParse(raw);
  if (!r.success) {
    return { ok: false, errors: r.error.issues.slice(0, 8).map((i) => `${i.path.join(".") || "file"}: ${i.message}`) };
  }
  const errors: string[] = [];
  const seen = new Set<string>();
  r.data.clips.forEach((c, i) => {
    if (!LIB_BY_ID.has(c.exerciseId)) errors.push(`clips.${i}: unknown exercise "${c.exerciseId}"`);
    if (!c.license.license.trim()) errors.push(`clips.${i}: licence is required`);
    const id = mediaId(c.exerciseId, c.kind, c.angle, c.quality);
    if (seen.has(id)) errors.push(`clips.${i}: duplicate clip ${id}`);
    seen.add(id);
  });
  return errors.length ? { ok: false, errors: errors.slice(0, 8) } : { ok: true, manifest: r.data };
}

/** Fetch manifest text from a typed https link. Injected fetch keeps this testable. */
export async function fetchManifestText(url: string, f: typeof fetch = fetch): Promise<string> {
  if (!url.trim().toLowerCase().startsWith("https://")) throw new Error("The link must start with https://");
  const res = await f(url.trim());
  if (!res.ok) throw new Error(`The link answered ${res.status}.`);
  const t = await res.text();
  if (t.length > 2_000_000) throw new Error("That file is too large to be a manifest.");
  return t;
}

export interface ImportResult { added: number; replaced: number; unchanged: number; removed: number; olderSkipped: number }

/**
 * Import a validated manifest. The person must confirm they have the right to use the clips.
 * A higher contentVersion replaces the record and deletes its old download.
 * Clips that disappeared from a re-imported manifest are removed with their downloads.
 */
export async function importManifest(db: FitGainDB, io: MediaFileIO, manifest: MediaManifest, confirmedRights: boolean, now = Date.now()): Promise<ImportResult> {
  if (!confirmedRights) throw new Error("Please confirm you have the right to use these clips.");
  const res: ImportResult = { added: 0, replaced: 0, unchanged: 0, removed: 0, olderSkipped: 0 };
  const existing = new Map((await db.exerciseMedia.toArray()).map((m) => [m.id, m]));
  const keep = new Set<string>();
  const drop = async (m: ExerciseMedia) => {
    if (m.localPath) await io.remove(clipFileName(m)).catch(() => {});
    await db.exerciseMedia.delete(m.id);
  };
  for (const c of manifest.clips) {
    const id = mediaId(c.exerciseId, c.kind, c.angle, c.quality);
    keep.add(id);
    const old = existing.get(id);
    if (old && old.source === "video") {
      if (c.contentVersion < old.contentVersion) { res.olderSkipped++; continue; }
      if (c.contentVersion === old.contentVersion && old.url === c.url && old.manifestId === manifest.manifestId) { res.unchanged++; continue; }
      await drop(old);
      res.replaced++;
    } else res.added++;
    await db.exerciseMedia.put(ExerciseMedia.parse({
      id, exerciseId: c.exerciseId, source: "video", kind: c.kind, angle: c.angle, quality: c.quality,
      url: c.url, localPath: null, thumbnailUrl: c.thumbnailUrl, durationSec: c.durationSec, bytes: c.bytes, downloadedAt: null,
      license: { ...c.license, confirmedByUser: true }, contentVersion: c.contentVersion, manifestId: manifest.manifestId, addedAt: now,
    }));
  }
  for (const m of existing.values()) {
    if (m.manifestId === manifest.manifestId && !keep.has(m.id)) { await drop(m); res.removed++; }
  }
  return res;
}

/** Remove a whole manifest: its records and downloaded files. */
export async function removeManifest(db: FitGainDB, io: MediaFileIO, manifestId: string): Promise<number> {
  const recs = await db.exerciseMedia.where("manifestId").equals(manifestId).toArray();
  for (const m of recs) {
    if (m.localPath) await io.remove(clipFileName(m)).catch(() => {});
    await db.exerciseMedia.delete(m.id);
  }
  return recs.length;
}

export interface ManifestSummary { manifestId: string; clips: number; downloaded: number; bytes: number }
export function summarizeManifests(media: ExerciseMedia[]): ManifestSummary[] {
  const map = new Map<string, ManifestSummary>();
  for (const m of media) {
    if (m.source !== "video" || !m.manifestId) continue;
    const s = map.get(m.manifestId) ?? { manifestId: m.manifestId, clips: 0, downloaded: 0, bytes: 0 };
    s.clips++;
    if (m.localPath) { s.downloaded++; s.bytes += m.bytes; }
    map.set(m.manifestId, s);
  }
  return [...map.values()].sort((a, b) => a.manifestId.localeCompare(b.manifestId));
}
