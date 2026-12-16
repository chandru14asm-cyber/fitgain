import { describe, expect, it } from "vitest";
import { freshDB } from "./helpers";
import { importManifest, parseManifest, removeManifest, summarizeManifests } from "@/core/media/manifest";
import { clipFileName, deleteClips, downloadClips, libIdsForCategory, libIdsForSession, offlineStatus, pickClips, reconcileClips, storageUsage } from "@/core/media/downloads";
import { missingReport, missingText } from "@/core/media/missing";
import type { MediaFileIO, NetKind } from "@/core/media/io";
import { LIBRARY } from "@/core/library/catalog";

const ex = LIBRARY[0].id;
const clip = (o: Record<string, unknown> = {}) => ({ exerciseId: ex, kind: "demo", angle: "front", quality: "standard", url: "https://cdn.example.com/a.mp4", bytes: 1000, contentVersion: 1, license: { license: "CC BY 4.0", author: "Studio" }, ...o });
const man = (clips: unknown[], id = "pack1") => JSON.stringify({ format: 1, manifestId: id, name: "Pack", clips });

function fakeIO() {
  const files = new Map<string, number>();
  const io: MediaFileIO & { files: Map<string, number>; fail?: string; onStart?: () => void } = {
    files,
    async download(url, name, onBytes, signal) {
      io.onStart?.();
      if (io.fail === url) throw new Error("boom");
      if (signal.aborted) throw new Error("aborted");
      onBytes(500, 1000);
      files.set(name, 1000);
      return 1000;
    },
    async remove(n) { files.delete(n); },
    async exists(n) { return files.has(n); },
    pathOf: (n) => `file:///clips/${n}`,
  };
  return io;
}
const netOf = (k: NetKind) => async () => k;

describe("manifest import", () => {
  it("rejects http, unknown exercise, missing licence and bad JSON", () => {
    expect(parseManifest("nope").ok).toBe(false);
    expect(parseManifest(man([clip({ url: "http://x.com/a.mp4" })])).ok).toBe(false);
    expect(parseManifest(man([clip({ exerciseId: "zzz" })])).ok).toBe(false);
    expect(parseManifest(man([clip({ license: { license: "" } })])).ok).toBe(false);
    expect(parseManifest(man([clip(), clip()])).ok).toBe(false);
  });
  it("needs the rights tick, then stores records", async () => {
    const db = await freshDB(); const io = fakeIO();
    const p = parseManifest(man([clip()])); if (!p.ok) throw new Error();
    await expect(importManifest(db, io, p.manifest, false)).rejects.toThrow(/right/);
    const r = await importManifest(db, io, p.manifest, true);
    expect(r.added).toBe(1);
    const rec = (await db.exerciseMedia.toArray())[0];
    expect(rec.license.confirmedByUser).toBe(true);
    expect(rec.source).toBe("video");
  });
  it("higher version replaces and deletes the old download; same version is unchanged", async () => {
    const db = await freshDB(); const io = fakeIO();
    const p1 = parseManifest(man([clip()])); if (!p1.ok) throw new Error();
    await importManifest(db, io, p1.manifest, true);
    await downloadClips(db, io, netOf("wifi"), await db.exerciseMedia.toArray(), { wifiOnly: true });
    const old = (await db.exerciseMedia.toArray())[0];
    expect(io.files.has(clipFileName(old))).toBe(true);
    expect((await importManifest(db, io, p1.manifest, true)).unchanged).toBe(1);
    const p2 = parseManifest(man([clip({ contentVersion: 2, url: "https://cdn.example.com/b.mp4" })])); if (!p2.ok) throw new Error();
    expect((await importManifest(db, io, p2.manifest, true)).replaced).toBe(1);
    expect(io.files.size).toBe(0);
    const now = (await db.exerciseMedia.toArray())[0];
    expect(now.contentVersion).toBe(2); expect(now.localPath).toBeNull();
    const p0 = parseManifest(man([clip({ contentVersion: 1 })])); if (!p0.ok) throw new Error();
    expect((await importManifest(db, io, p0.manifest, true)).olderSkipped).toBe(1);
  });
  it("re-import drops clips that left the manifest; removeManifest removes all", async () => {
    const db = await freshDB(); const io = fakeIO();
    const a = parseManifest(man([clip(), clip({ angle: "side" })])); if (!a.ok) throw new Error();
    await importManifest(db, io, a.manifest, true);
    const b = parseManifest(man([clip()])); if (!b.ok) throw new Error();
    expect((await importManifest(db, io, b.manifest, true)).removed).toBe(1);
    expect(summarizeManifests(await db.exerciseMedia.toArray())[0].clips).toBe(1);
    expect(await removeManifest(db, io, "pack1")).toBe(1);
    expect(await db.exerciseMedia.toArray()).toHaveLength(0);
  });
});

describe("download queue", () => {
  async function setup(clips: unknown[]) {
    const db = await freshDB(); const io = fakeIO();
    const p = parseManifest(man(clips)); if (!p.ok) throw new Error(p.errors.join());
    await importManifest(db, io, p.manifest, true);
    return { db, io };
  }
  const two = [clip(), clip({ angle: "side", url: "https://cdn.example.com/s.mp4" })];
  it("downloads with progress and records size and path", async () => {
    const { db, io } = await setup(two);
    const seen: number[] = [];
    const r = await downloadClips(db, io, netOf("wifi"), await db.exerciseMedia.toArray(), { wifiOnly: true, onProgress: (p) => seen.push(p.done) });
    expect(r.downloaded).toHaveLength(2); expect(seen).toContain(1);
    const u = storageUsage(await db.exerciseMedia.toArray());
    expect(u).toMatchObject({ downloaded: 2, bytes: 2000 });
    expect(offlineStatus(await db.exerciseMedia.toArray(), ex)).toBe("saved");
  });
  it("Wi-Fi only blocks cellular; offline blocks; allowed when switch is off", async () => {
    const { db, io } = await setup(two);
    const all = await db.exerciseMedia.toArray();
    expect((await downloadClips(db, io, netOf("cellular"), all, { wifiOnly: true })).blocked).toBe("wifi");
    expect((await downloadClips(db, io, netOf("none"), all, { wifiOnly: false })).blocked).toBe("offline");
    expect((await downloadClips(db, io, netOf("cellular"), all, { wifiOnly: false })).downloaded).toHaveLength(2);
  });
  it("cancel stops the queue and leaves no partial file", async () => {
    const { db, io } = await setup(two);
    const cancel = { cancelled: false } as { cancelled: boolean };
    io.download = async () => { cancel.cancelled = true; throw new Error("aborted"); };
    const r = await downloadClips(db, io, netOf("wifi"), await db.exerciseMedia.toArray(), { wifiOnly: false, cancel });
    expect(r.cancelled).toBe(true); expect(io.files.size).toBe(0);
    expect(storageUsage(await db.exerciseMedia.toArray()).downloaded).toBe(0);
  });
  it("a failed clip is reported and the rest continue", async () => {
    const { db, io } = await setup(two);
    io.fail = "https://cdn.example.com/a.mp4";
    const r = await downloadClips(db, io, netOf("wifi"), await db.exerciseMedia.toArray(), { wifiOnly: true });
    expect(r.failed).toHaveLength(1); expect(r.downloaded).toHaveLength(1);
    expect(offlineStatus(await db.exerciseMedia.toArray(), ex)).toBe("partly");
  });
  it("delete and reconcile fix the status", async () => {
    const { db, io } = await setup(two);
    await downloadClips(db, io, netOf("wifi"), await db.exerciseMedia.toArray(), { wifiOnly: true });
    const all = await db.exerciseMedia.toArray();
    io.files.delete(clipFileName(all[0]));
    expect(await reconcileClips(db, io)).toBe(1);
    expect(await deleteClips(db, io, all.map((m) => m.id))).toBe(1);
    expect(io.files.size).toBe(0);
    expect(offlineStatus(await db.exerciseMedia.toArray(), ex)).toBe("not_saved");
  });
  it("quality choice and streams", async () => {
    const { db } = await setup([clip({ quality: "low" }), clip({ quality: "high" }), clip({ angle: "side", url: "https://cdn.example.com/s.m3u8" })]);
    const all = await db.exerciseMedia.toArray();
    expect(pickClips(all, [ex], "high")[0].quality).toBe("high");
    expect(pickClips(all, [ex], "standard")[0].quality).toBe("low");
    expect(pickClips(all, [ex], "high")).toHaveLength(1); // stream is not downloadable
  });
  it("selects exercises by session and category", async () => {
    const db = await freshDB();
    const plan = (await db.workoutPlan.toArray()).find((p) => p.type === "strength")!;
    expect(libIdsForSession(plan).length).toBeGreaterThan(0);
    expect(libIdsForCategory("dumbbell").length).toBeGreaterThan(0);
  });
});

describe("missing report", () => {
  it("lists everything missing with no clips, and shrinks when one is added", async () => {
    const r0 = missingReport([]);
    expect(r0.haveClips).toBe(0); expect(r0.missingClips).toBe(r0.neededClips);
    expect(missingText(r0)).toMatch(/missing filmed clips/);
    const db = await freshDB(); const io = fakeIO();
    const p = parseManifest(man([clip()])); if (!p.ok) throw new Error();
    await importManifest(db, io, p.manifest, true);
    const r1 = missingReport(await db.exerciseMedia.toArray());
    expect(r1.haveClips).toBe(1);
  });
});
