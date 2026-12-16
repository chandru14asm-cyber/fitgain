import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LEGACY_FILE, OWNER_META_KEY, REGISTRY_FILE } from "@/core/accounts";
import { openFitGainDB } from "@/core/db";
import { ensureSeeded } from "@/core/seed";
import { createProfile, deleteProfile, openUserDb, startSession, switchProfile, type SessionIO } from "@/core/session";
import { deleteAllData, exportBackup, importBackup } from "@/core/backup";
import { applyPreset } from "@/core/diet/engine";
import { starterTargets } from "@/core/analytics";
import { nodeDriver } from "../nodeDriver";

let dir: string;
let io: SessionIO;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "fg-"));
  io = {
    open: async (f) => { const d = nodeDriver(join(dir, f)); return { ...d, close: async () => d.raw.close() }; },
    remove: async (f) => { for (const x of [f, `${f}-wal`, `${f}-shm`]) rmSync(join(dir, x), { force: true }); },
  };
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** The single-user app's database as it exists on the person's phone today. */
async function makeLegacy() {
  const drv = await io.open(LEGACY_FILE);
  const db = await openFitGainDB(drv);
  await ensureSeeded(db);
  await db.profile.update("me", { age: 24, activityLevel: "light", onboarded: true, name: "Owner" });
  await db.weights.add({ id: "w1", date: "2026-12-01", time: "07:00", kg: 60.2, note: "" });
  await db.weights.add({ id: "w2", date: "2026-12-15", time: "07:00", kg: 61.0, note: "" });
  await drv.close!();
}

describe("multi-user: migration of the existing user", () => {
  it("adopts the existing database as the owner profile in place, without changing records", async () => {
    await makeLegacy();
    const s = await startSession(io);
    expect(s.user?.kind).toBe("owner");
    expect(s.user?.dbFile).toBe(LEGACY_FILE);
    expect(s.user?.onboarding).toBe("done");
    const ws = await s.db!.weights.toArray();
    expect(ws.map((w) => w.kg)).toEqual([60.2, 61.0]);
    const p = await s.db!.profile.get("me");
    expect([p?.heightCm, p?.dumbbellKg, p?.name]).toEqual([185, 5, "Owner"]);
    expect((await s.db!.equipment.toArray()).some((e) => e.id === "eq_db5")).toBe(true);
    expect((await s.db!.meta.get(OWNER_META_KEY))?.value).toBe(s.user!.id);
  });
  it("is repeat-safe: a second start does not create another owner", async () => {
    await makeLegacy();
    const a = await startSession(io);
    await a.db!.driver.close!(); await a.registry.driver.close!();
    const b = await startSession(io);
    const users = await b.registry.users();
    expect(users.length).toBe(1);
    expect(b.user!.id).toBe(a.user!.id);
  });
  it("recovers the same owner id if the user list is lost", async () => {
    await makeLegacy();
    const a = await startSession(io);
    await a.db!.driver.close!(); await a.registry.driver.close!();
    await io.remove(REGISTRY_FILE);
    const b = await startSession(io);
    expect(b.user!.id).toBe(a.user!.id);
    expect(await b.db!.weights.count()).toBe(2);
  });
});

describe("multi-user: new profiles", () => {
  it("a fresh install has no profile; a new profile starts empty, unclaimed values never leak", async () => {
    const s = await startSession(io);
    expect(s.user).toBeNull();
    const u = await createProfile(s.registry, "Asha", "local");
    const db = await openUserDb(io, u);
    expect(await db.weights.count()).toBe(0);
    expect(await db.mealLogs.count()).toBe(0);
    expect(await db.workoutSessions.count()).toBe(0);
    const p = (await db.profile.get("me"))!;
    expect(p.onboarded).toBe(false);
    expect(p.heightCm).not.toBe(185);
    expect(p.dumbbellKg).toBe(0);
    expect(p.dietRules).toEqual([]);
    expect((await db.equipment.toArray()).map((e) => e.type)).toEqual(["bodyweight"]);
    expect((await db.meta.get("starter"))?.value).toBe("neutral");
    // shared reference data is there
    expect(await db.foods.count()).toBeGreaterThan(100);
    expect(await db.exercises.count()).toBeGreaterThan(10);
  });
  it("only one guest profile", async () => {
    const s = await startSession(io);
    await createProfile(s.registry, "", "guest");
    await expect(createProfile(s.registry, "", "guest")).rejects.toThrow(/guest/);
  });
});

describe("multi-user: isolation", () => {
  it("records and preferences of one profile never appear in another", async () => {
    await makeLegacy();
    let s = await startSession(io);
    const owner = s.user!;
    const b = await createProfile(s.registry, "B", "local");
    s = await switchProfile(io, s, b.id);
    expect(await s.db!.weights.count()).toBe(0);
    await s.db!.weights.add({ id: "wb", date: "2026-12-16", time: "08:00", kg: 80, note: "" });
    await applyPreset(s.db!, "vegan");
    await s.db!.profile.update("me", { heightCm: 160 });
    s = await switchProfile(io, s, owner.id);
    expect((await s.db!.weights.toArray()).map((w) => w.id)).toEqual(["w1", "w2"]);
    expect((await s.db!.dietSettings.get("diet"))?.preset).toBe("eggetarian");
    expect((await s.db!.profile.get("me"))?.heightCm).toBe(185);
    expect(await s.registry.activeUserId()).toBe(owner.id);
  });
  it("the previous profile's database is closed after switching", async () => {
    await makeLegacy();
    let s = await startSession(io);
    const old = s.db!;
    const b = await createProfile(s.registry, "B", "local");
    s = await switchProfile(io, s, b.id);
    await expect(old.weights.count()).rejects.toThrow();
  });
  it("refuses to open a file stamped for a different profile, and changes nothing", async () => {
    await makeLegacy();
    const s = await startSession(io);
    await s.db!.driver.close!();
    // a corrupted user list pointing a second profile at the owner's file
    await s.registry.driver.run("INSERT INTO users(id, name, kind, db_file, created_at, onboarding, onboarding_step) VALUES('u_evil', 'X', 'local', 'evil.db', 0, 'done', 0)");
    const intruder = { ...(await s.registry.user("u_evil"))!, dbFile: LEGACY_FILE };
    await expect(openUserDb(io, intruder)).rejects.toThrow(/different profile|not stamped/);
    const again = await openUserDb(io, s.user!);
    expect(await again.weights.count()).toBe(2);
    expect((await again.meta.get(OWNER_META_KEY))?.value).toBe(s.user!.id);
  });
});

describe("multi-user: backups, reset and deletion stay scoped", () => {
  it("restoring another profile's backup keeps this profile's owner stamp", async () => {
    await makeLegacy();
    let s = await startSession(io);
    const owner = s.user!;
    const ownerBackup = await exportBackup(s.db!, { includePhotos: false });
    const b = await createProfile(s.registry, "B", "local");
    s = await switchProfile(io, s, b.id);
    const r = await importBackup(s.db!, ownerBackup);
    expect(r.fromOtherProfile).toBe(true);
    expect((await s.db!.meta.get(OWNER_META_KEY))?.value).toBe(b.id);
    // reopening works (ownership intact), and the owner's own file is unchanged
    s = await switchProfile(io, s, owner.id);
    s = await switchProfile(io, s, b.id);
    expect(await s.db!.weights.count()).toBe(2);
  });
  it("deleting all data keeps the stamp, so the profile still opens", async () => {
    const s = await startSession(io);
    const u = await createProfile(s.registry, "C", "local");
    const db = await openUserDb(io, u);
    await deleteAllData(db);
    await ensureSeeded(db, "neutral");
    expect((await db.meta.get(OWNER_META_KEY))?.value).toBe(u.id);
  });
  it("deletes a profile's file; refuses the active one and the last one", async () => {
    await makeLegacy();
    let s = await startSession(io);
    const owner = s.user!;
    const b = await createProfile(s.registry, "B", "local");
    s = await switchProfile(io, s, b.id);
    await expect(deleteProfile(io, s.registry, b.id)).rejects.toThrow(/Switch to another/);
    s = await switchProfile(io, s, owner.id);
    await deleteProfile(io, s.registry, b.id);
    expect(existsSync(join(dir, b.dbFile))).toBe(false);
    expect((await s.registry.users()).map((u) => u.id)).toEqual([owner.id]);
    await expect(deleteProfile(io, s.registry, owner.id)).rejects.toThrow(/only profile/);
    expect(await s.db!.weights.count()).toBe(2);
  });
});

describe("starter targets for a new profile", () => {
  it("uses maintenance energy and per-kg protein, no surplus or deficit", () => {
    const t = starterTargets({ gender: "female", age: 30, activityLevel: "moderate", heightCm: 160 }, 55)!;
    // Mifflin–St Jeor: 10*55 + 6.25*160 - 5*30 - 161 = 1239; × 1.55 = 1920 → 1900
    expect(t.kcal).toBe(1900);
    expect(t.protein).toBe(55);
    expect(t.waterMl).toBe(1900);
    expect(t.weeklyGainMinG).toBe(0);
    expect(starterTargets({ gender: "male", age: null, activityLevel: "light", heightCm: 170 }, 70)).toBeNull();
  });
});
