import { adoptLegacyOwner, assertOwner, claimDatabase, LEGACY_FILE, OWNER_META_KEY, Registry, REGISTRY_FILE, type UserKind, type UserRecord } from "./accounts";
import { openFitGainDB, setDB, type FitGainDB, type SqlDriver } from "./db";
import { ensureSeeded, type Starter } from "./seed";

/**
 * Opening, switching and deleting user profiles. Platform file access comes in
 * through `SessionIO`, so the same logic runs on the phone (expo-sqlite) and
 * in the unit tests (node:sqlite).
 */
export interface SessionIO {
  open(file: string): Promise<SqlDriver>;
  remove(file: string): Promise<void>;
}

export interface Session {
  registry: Registry;
  user: UserRecord | null;
  db: FitGainDB | null;
}

/** Opens a user's database, checks it is theirs, and seeds it if new. */
export async function openUserDb(io: SessionIO, user: UserRecord): Promise<FitGainDB> {
  const driver = await io.open(user.dbFile);
  let db: FitGainDB;
  try {
    db = await openFitGainDB(driver);
    const stamp = await db.meta.get(OWNER_META_KEY);
    const seeded = await db.meta.get("seedVersion");
    if (!stamp) {
      // only a brand-new, empty file can be claimed; data without a stamp is never silently taken over
      if (seeded && user.kind !== "owner") throw new Error("This profile's data file already holds data that is not stamped for it. Nothing was changed.");
      await claimDatabase(db, user.id);
    }
    await assertOwner(db, user.id);
    const starter: Starter = user.kind === "owner" && seeded ? "original" : "neutral";
    await ensureSeeded(db, starter);
  } catch (e) {
    setDB(null);
    await driver.close?.().catch(() => {});
    throw e;
  }
  return db;
}

/**
 * Start-up: open the registry, adopt the single-user database as the owner
 * profile if this is the first start after the upgrade, and open the active
 * user's data. Returns user null when nobody has a profile yet (fresh install).
 */
export async function startSession(io: SessionIO): Promise<Session> {
  const registry = await Registry.open(await io.open(REGISTRY_FILE));
  if (!(await registry.getMeta("legacyChecked"))) {
    let legacyDriver: SqlDriver | null = null;
    await adoptLegacyOwner(registry, async () => {
      legacyDriver = await io.open(LEGACY_FILE);
      return openFitGainDB(legacyDriver);
    });
    if (legacyDriver) await (legacyDriver as SqlDriver).close?.().catch(() => {});
    setDB(null);
    await registry.setMeta("legacyChecked", "1");
  }
  let id = await registry.activeUserId();
  if (!id) {
    const first = (await registry.users())[0];
    if (first) { await registry.activate(first.id); id = first.id; }
  }
  if (!id) return { registry, user: null, db: null };
  const user = (await registry.user(id))!;
  const db = await openUserDb(io, user);
  return { registry, user, db };
}

/** Creates a profile with an empty personal history. It still needs onboarding. */
export async function createProfile(reg: Registry, name: string, kind: Exclude<UserKind, "owner">): Promise<UserRecord> {
  if (kind === "guest" && (await reg.users()).some((u) => u.kind === "guest")) throw new Error("A guest profile already exists. Switch to it instead.");
  return reg.createUser({ name: name.trim() || (kind === "guest" ? "Guest" : ""), kind });
}

/**
 * Switches the active profile. The current database is closed first, so no
 * query can run against the previous person's data afterwards.
 */
export async function switchProfile(io: SessionIO, s: Session, userId: string, beforeClose?: (db: FitGainDB) => Promise<void>): Promise<Session> {
  const next = await s.registry.user(userId);
  if (!next) throw new Error("That profile no longer exists.");
  if (s.db) {
    if (beforeClose) await beforeClose(s.db);
    await s.db.driver.close?.();
    setDB(null);
  }
  try {
    const db = await openUserDb(io, next);
    await s.registry.activate(next.id);
    return { registry: s.registry, user: next, db };
  } catch (e) {
    // couldn't open the new profile: go back to the one that was open
    if (s.user) {
      const db = await openUserDb(io, s.user);
      Object.assign(s, { db });
    }
    throw e;
  }
}

/** Deletes a profile that is not active: its registry entry and its whole database file. */
export async function deleteProfile(io: SessionIO, reg: Registry, userId: string) {
  const u = await reg.user(userId);
  if (!u) return;
  const users = await reg.users();
  if (users.length <= 1) throw new Error("This is the only profile on this phone.");
  await reg.remove(userId); // refuses the active profile
  await io.remove(u.dbFile);
}
