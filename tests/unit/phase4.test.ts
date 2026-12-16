import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { migrate, MIGRATIONS } from "@/core/db";
import { exportBackup, importBackup } from "@/core/backup";
import { LIBRARY, LIB_CATEGORIES, LIB_BY_ID } from "@/core/library/catalog";
import { POSES, exerciseSvg } from "@/core/library/poses";
import { deleteDownloads, downloadExercises, equipmentAlternatives, filterLibrary, missingEquipment, reconcileDownloads, storageSummary, toggleFavourite, type AssetIO } from "@/core/library/library";
import { buildHealthReport, defaultOptions, healthReportToHtml, loadReportData } from "@/core/healthReport";
import { logPreset, savePreset } from "@/core/presets";
import { saveEquipment } from "@/core/equipment";
import { freshDB } from "./helpers";
import { nodeDriver } from "../nodeDriver";

const TODAY = "2026-12-16";
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-16T09:00:00+05:30")); });
afterAll(() => { vi.useRealTimers(); });

function memIO(opts: { failOn?: string } = {}): AssetIO & { files: Map<string, string> } {
  const files = new Map<string, string>();
  return {
    files,
    async write(n, t) { if (opts.failOn === n) throw new Error("No space left"); files.set(n, t); return t.length; },
    async remove(n) { files.delete(n); },
    async exists(n) { return files.has(n); },
  };
}

describe("migration v6", () => {
  it("adds exerciseAssets on a v4 database without touching data, and is idempotent", async () => {
    const d = nodeDriver();
    for (const m of MIGRATIONS.filter((x) => x.version <= 4)) await m.up(d);
    await d.exec("PRAGMA user_version = 4");
    await d.run(`INSERT INTO "weights" ("pk", data) VALUES ('w1', '{"id":"w1","date":"2026-12-01","time":"07:00","kg":60,"note":""}')`);
    expect(await migrate(d)).toBe(MIGRATIONS[MIGRATIONS.length - 1].version);
    expect((await d.all<{ n: number }>(`SELECT COUNT(*) AS n FROM "weights"`))[0].n).toBe(1);
    expect((await d.all(`SELECT COUNT(*) AS n FROM "exerciseAssets"`)).length).toBe(1);
    await migrate(d);
  });
});

describe("exercise catalog", () => {
  it("covers every category and has every required field on every exercise", () => {
    // Visual trainer split: the content thread adds barbell, machine, kettlebell and cardio entries and removes this filter.
    const PENDING = new Set(["barbell", "machine", "kettlebell", "cardio"]);
    for (const cat of LIB_CATEGORIES.filter((c) => !PENDING.has(c))) expect(LIBRARY.some((e) => e.category === cat), cat).toBe(true);
    expect(new Set(LIBRARY.map((e) => e.id)).size).toBe(LIBRARY.length);
    for (const e of LIBRARY) {
      expect(e.primary.length, e.id).toBeGreaterThan(0);
      expect(e.steps.length, e.id).toBeGreaterThanOrEqual(2);
      expect(e.mistakes.length, e.id).toBeGreaterThan(0);
      for (const f of [e.beginnerAlt, e.advancedVar, e.safety]) expect(f.length, e.id).toBeGreaterThan(5);
      for (const p of e.poses) expect(POSES[p], `${e.id} pose ${p}`).toBeDefined();
    }
  });
  it("links to real plan exercises", async () => {
    const db = await freshDB();
    for (const e of LIBRARY.filter((x) => x.planId)) expect(await db.exercises.get(e.planId!), e.id).toBeTruthy();
  });
  it("renders a valid self-contained SVG", () => {
    const e = LIB_BY_ID.get("lib_pushup")!;
    const svg = exerciseSvg(POSES[e.poses[0]], POSES[e.poses[1]], e.prop, "Push-up & <test>");
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("Push-up &amp; &lt;test>");
    expect(svg).not.toMatch(/NaN|undefined/);
  });
});

describe("library search, filters and equipment", () => {
  it("searches and filters", async () => {
    expect(filterLibrary({ query: "hamstring" }).map((e) => e.id)).toContain("lib_db_rdl");
    expect(filterLibrary({ category: "band" }).every((e) => e.category === "band")).toBe(true);
    expect(filterLibrary({ difficulty: "advanced" }).length).toBe(LIBRARY.filter((e) => e.difficulty === "advanced").length);
    expect(filterLibrary({ query: "zzzz" })).toEqual([]);
  });
  it("hides band exercises until a band is added, and suggests alternatives", async () => {
    const db = await freshDB();
    let gear = await db.equipment.toArray();
    const band = LIB_BY_ID.get("lib_band_row")!;
    expect(filterLibrary({ availableOnly: true, gear }).some((e) => e.equipment.includes("band"))).toBe(false);
    expect(filterLibrary({ availableOnly: true, gear }).some((e) => e.id === "lib_db_press")).toBe(true);
    expect(missingEquipment(band, gear)).toEqual(["band"]);
    const alts = equipmentAlternatives(band, gear);
    expect(alts.length).toBeGreaterThan(0);
    expect(alts.every((a) => missingEquipment(a, gear).length === 0)).toBe(true);
    await saveEquipment(db, { name: "Band", type: "band", weightKg: null, quantity: 1, resistance: "medium", purchaseDate: null, costInr: null });
    gear = await db.equipment.toArray();
    expect(missingEquipment(band, gear)).toEqual([]);
  });
});

describe("favourites and offline downloads", () => {
  it("toggles favourites and filters by them", async () => {
    const db = await freshDB();
    expect(await toggleFavourite(db, "lib_pushup")).toBe(true);
    const assets = new Map((await db.exerciseAssets.toArray()).map((a) => [a.id, a]));
    expect(filterLibrary({ favouritesOnly: true, assets }).map((e) => e.id)).toEqual(["lib_pushup"]);
    expect(await toggleFavourite(db, "lib_pushup")).toBe(false);
    await expect(toggleFavourite(db, "nope")).rejects.toThrow(/Unknown/);
  });
  it("reports progress, records size, skips duplicates and deletes without losing favourites", async () => {
    const db = await freshDB();
    const io = memIO();
    await toggleFavourite(db, "lib_pushup");
    const seen: number[] = [];
    const r = await downloadExercises(db, ["lib_pushup", "lib_plank", "lib_cat_cow"], io, (p) => seen.push(p.done));
    expect(r.downloaded.length).toBe(3);
    expect(seen[seen.length - 1]).toBe(3);
    expect(io.files.size).toBe(3);
    const s = storageSummary(await db.exerciseAssets.toArray());
    expect(s.count).toBe(3);
    expect(s.bytes).toBe([...io.files.values()].reduce((a, t) => a + t.length, 0));
    io.files.set("lib_plank.svg", "x"); // already present: not rewritten
    await downloadExercises(db, ["lib_plank"], io);
    expect(io.files.get("lib_plank.svg")).toBe("x");
    expect(await deleteDownloads(db, ["lib_pushup", "lib_plank"], io)).toBe(2);
    expect(io.files.has("lib_pushup.svg")).toBe(false);
    expect((await db.exerciseAssets.get("lib_pushup"))?.favourite).toBe(true);
    expect((await db.exerciseAssets.get("lib_pushup"))?.downloaded).toBe(false);
  });
  it("keeps going when one file fails, and supports cancelling", async () => {
    const db = await freshDB();
    const r = await downloadExercises(db, ["lib_pushup", "lib_plank", "lib_cat_cow"], memIO({ failOn: "lib_plank.svg" }));
    expect(r.downloaded).toEqual(["lib_pushup", "lib_cat_cow"]);
    expect(r.failed[0]).toMatchObject({ id: "lib_plank", error: "No space left" });
    expect((await db.exerciseAssets.get("lib_plank"))?.downloaded ?? false).toBe(false);
    const sig = { cancelled: false };
    const r2 = await downloadExercises(db, ["lib_db_curl", "lib_db_lunge"], memIO(), (p) => { if (p.done === 1) sig.cancelled = true; }, sig);
    expect(r2.cancelled).toBe(true);
    expect(r2.downloaded.length).toBe(1);
  });
  it("reconciles flags with missing files and survives backup/restore", async () => {
    const db = await freshDB();
    const io = memIO();
    await downloadExercises(db, ["lib_pushup", "lib_plank"], io);
    const json = await exportBackup(db, { includePhotos: false });
    const db2 = await freshDB();
    await importBackup(db2, json);
    expect(await db2.exerciseAssets.count()).toBe(2);
    expect(await reconcileDownloads(db2, memIO())).toBe(2); // new phone: files not there
    expect(storageSummary(await db2.exerciseAssets.toArray()).count).toBe(0);
  });
});

describe("health report", () => {
  async function seedData() {
    const db = await freshDB();
    const profile = (await db.profile.get("me"))!;
    await db.weights.bulkPut([
      { id: "w1", date: "2026-11-20", time: "07:00", kg: 60, note: "private weight note" },
      { id: "w2", date: "2026-12-02", time: "07:00", kg: 61, note: "" },
      { id: "w3", date: "2026-12-14", time: "07:00", kg: 62, note: "" },
    ]);
    await db.sleep.put({ id: "s1", date: "2026-12-10", bedtime: "23:00", wake: "06:00", minutes: 420, quality: 4, note: "slept well" });
    await db.measurements.put({ id: "m1", date: "2026-12-12", chest: null, waist: null, shoulders: null, bicepsL: null, bicepsR: null, forearm: null, thigh: null, calf: null, appetite: 3, energy: 4, digestion: 2, sleepQuality: null, symptoms: "bloating after dinner", note: "" });
    return { db, profile };
  }

  it("summarises weight, sleep and wellbeing, and labels the kind of each section", async () => {
    const { db, profile } = await seedData();
    const loaded = await loadReportData(db, "2026-11-17", TODAY);
    const r = buildHealthReport(loaded, defaultOptions("2026-11-17", TODAY), TODAY);
    const w = r.sections.find((s) => s.id === "weight")!;
    expect(w.kinds).toEqual(["measured", "calculated"]);
    const kv = w.blocks[0] as { type: "kv"; rows: [string, string][] };
    expect(kv.rows.find(([k]) => k === "Change over the period")![1]).toBe("+2 kg");
    expect(r.sections.find((s) => s.id === "sleep")!.blocks[0]).toMatchObject({ type: "kv" });
    expect(r.sections.find((s) => s.id === "wellbeing")!.kinds).toEqual(["reported"]);
    expect(r.sections.find((s) => s.id === "nutrition")!.kinds[0]).toMatch(/estimated|missing/);
    expect(r.patient.find(([k]) => k === "Height")![1]).toBe(`${profile.heightCm} cm`);
  });

  it("leaves private details out by default and includes them only when chosen", async () => {
    const { db } = await seedData();
    const loaded = await loadReportData(db, "2026-11-17", TODAY);
    const off = healthReportToHtml(buildHealthReport(loaded, defaultOptions("2026-11-17", TODAY), TODAY));
    for (const t of ["private weight note", "slept well", "bloating", "Age", "Name"]) expect(off, t).not.toContain(t);
    const on = healthReportToHtml(buildHealthReport(loaded, { ...defaultOptions("2026-11-17", TODAY), includeNotes: true, includeAgeSex: true }, TODAY));
    for (const t of ["private weight note", "slept well", "bloating after dinner"]) expect(on, t).toContain(t);
  });

  it("drops sections the user switches off, and says plainly when records are missing", async () => {
    const { db } = await seedData();
    const loaded = await loadReportData(db, "2026-11-17", TODAY);
    const o = defaultOptions("2026-11-17", TODAY);
    o.sections.sleep = false; o.sections.weight = false;
    const r = buildHealthReport(loaded, o, TODAY);
    expect(r.sections.map((s) => s.id)).not.toContain("sleep");
    expect(r.sections.map((s) => s.id)).not.toContain("weight");
    const empty = await freshDB();
    await empty.weights.clear();
    const r2 = buildHealthReport(await loadReportData(empty, "2026-12-01", TODAY), defaultOptions("2026-12-01", TODAY), TODAY);
    expect(r2.sections.find((s) => s.id === "weight")).toMatchObject({ kinds: ["missing"] });
    expect(r2.missing.length).toBeGreaterThan(0);
    expect(() => buildHealthReport({ ...loaded }, defaultOptions(TODAY, "2026-11-01"), TODAY)).toThrow(/after the end/);
  });

  it("escapes HTML and never contains diagnosis wording", async () => {
    const { db } = await seedData();
    await db.weights.put({ id: "w9", date: "2026-12-15", time: "07:00", kg: 62, note: "<script>x</script>" });
    const loaded = await loadReportData(db, "2026-11-17", TODAY);
    const html = healthReportToHtml(buildHealthReport(loaded, { ...defaultOptions("2026-11-17", TODAY), includeNotes: true }, TODAY));
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toMatch(/no diagnosis/i);
    expect(html).toContain("Measured");
  });

  it("averages logged food over logged days only and labels it as estimated", async () => {
    const { db } = await seedData();
    const p = await savePreset(db, { name: "Peanut milk", slot: "evening", items: [{ foodId: "milk_toned", qty: 250, unit: "ml" }, { foodId: "peanuts", qty: 30, unit: "g" }] });
    await logPreset(db, p.id, "2026-12-14", "17:00");
    const r = buildHealthReport(await loadReportData(db, "2026-12-01", TODAY), defaultOptions("2026-12-01", TODAY), TODAY);
    const n = r.sections.find((s) => s.id === "nutrition")!;
    expect(n.kinds).toEqual(["estimated"]);
    const t = n.blocks[0] as { type: "table"; rows: string[][] };
    expect(Number(t.rows[0][1])).toBeGreaterThan(100);
    expect(JSON.stringify(n.blocks[1])).toContain("1 of 16 days");
    expect(r.missing.join(" ")).toMatch(/only 1 of 16 days/);
  });
});
