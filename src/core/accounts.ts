import type { FitGainDB, SqlDriver } from "./db";
import { uid } from "./time";

/**
 * User registry. A small SQLite file of its own (`fitgain-accounts.db`) that
 * lists the people using FitGain on this phone and which one is active.
 *
 * Each user's personal records live in a separate database file of their own
 * (see docs/multiuser-audit.md), so one user's screens, queries, backups and
 * reminders can never read another user's rows. The registry holds no health
 * data: only a display name, the kind of profile and the file name.
 */

export const REGISTRY_FILE = "fitgain-accounts.db";
/** The file the single-user app always used. It becomes the first (owner) profile, in place. */
export const LEGACY_FILE = "fitgain.db";
export const OWNER_META_KEY = "ownerUserId";

export type UserKind = "owner" | "local" | "guest";
export type OnboardingState = "not_started" | "in_progress" | "done";

export interface UserRecord {
  id: string;
  name: string;
  kind: UserKind;
  dbFile: string;
  createdAt: number;
  lastActiveAt: number | null;
  onboarding: OnboardingState;
  /** step the person stopped at, so onboarding can resume */
  onboardingStep: number;
}

const REGISTRY_MIGRATIONS: { version: number; sql: string[] }[] = [
  {
    version: 1,
    sql: [
      `CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY NOT NULL,
        name TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL CHECK (kind IN ('owner','local','guest')),
        db_file TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL,
        last_active_at INTEGER,
        onboarding TEXT NOT NULL DEFAULT 'not_started' CHECK (onboarding IN ('not_started','in_progress','done')),
        onboarding_step INTEGER NOT NULL DEFAULT 0
      )`,
      // only one owner profile can exist
      `CREATE UNIQUE INDEX IF NOT EXISTS users_one_owner ON users(kind) WHERE kind = 'owner'`,
      `CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        started_at INTEGER NOT NULL,
        ended_at INTEGER
      )`,
      `CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id, started_at)`,
      `CREATE TABLE IF NOT EXISTS registry_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT)`,
    ],
  },
];

type Row = { id: string; name: string; kind: UserKind; db_file: string; created_at: number; last_active_at: number | null; onboarding: OnboardingState; onboarding_step: number };
const toUser = (r: Row): UserRecord => ({
  id: r.id, name: r.name, kind: r.kind, dbFile: r.db_file, createdAt: Number(r.created_at),
  lastActiveAt: r.last_active_at === null ? null : Number(r.last_active_at), onboarding: r.onboarding, onboardingStep: Number(r.onboarding_step),
});

export class Registry {
  constructor(public driver: SqlDriver) {}

  static async open(driver: SqlDriver): Promise<Registry> {
    await driver.exec("PRAGMA foreign_keys = ON");
    const [row] = await driver.all<{ user_version: number }>("PRAGMA user_version");
    let v = Number(row?.user_version ?? 0);
    for (const m of REGISTRY_MIGRATIONS) {
      if (m.version <= v) continue;
      await driver.exec("BEGIN IMMEDIATE");
      try {
        for (const s of m.sql) await driver.exec(s);
        await driver.exec(`PRAGMA user_version = ${m.version}`);
        await driver.exec("COMMIT");
      } catch (e) {
        await driver.exec("ROLLBACK");
        throw e;
      }
      v = m.version;
    }
    return new Registry(driver);
  }

  async users(): Promise<UserRecord[]> {
    const rows = await this.driver.all<Row>("SELECT * FROM users ORDER BY CASE kind WHEN 'owner' THEN 0 WHEN 'local' THEN 1 ELSE 2 END, created_at");
    return rows.map(toUser);
  }
  async user(id: string): Promise<UserRecord | undefined> {
    const [r] = await this.driver.all<Row>("SELECT * FROM users WHERE id = ?", [id]);
    return r ? toUser(r) : undefined;
  }
  async getMeta(key: string): Promise<string | null> {
    const [r] = await this.driver.all<{ value: string | null }>("SELECT value FROM registry_meta WHERE key = ?", [key]);
    return r?.value ?? null;
  }
  async setMeta(key: string, value: string | null) {
    await this.driver.run("INSERT INTO registry_meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, value]);
  }
  async activeUserId(): Promise<string | null> {
    const id = await this.getMeta("activeUserId");
    if (id && (await this.user(id))) return id;
    return null;
  }

  /** Adds a user record. The database file name is derived from the id and never reused. */
  async createUser(input: { name: string; kind: Exclude<UserKind, "owner"> } | { name: string; kind: "owner"; dbFile: string; onboarding: OnboardingState }): Promise<UserRecord> {
    const name = input.name.trim().slice(0, 60);
    const id = uid("u");
    const dbFile = input.kind === "owner" ? input.dbFile : `fitgain-${id}.db`;
    const onboarding: OnboardingState = input.kind === "owner" ? input.onboarding : "not_started";
    await this.driver.run(
      "INSERT INTO users(id, name, kind, db_file, created_at, last_active_at, onboarding, onboarding_step) VALUES(?, ?, ?, ?, ?, NULL, ?, 0)",
      [id, name, input.kind, dbFile, Date.now(), onboarding],
    );
    return (await this.user(id))!;
  }
  async rename(id: string, name: string) {
    await this.driver.run("UPDATE users SET name = ? WHERE id = ?", [name.trim().slice(0, 60), id]);
  }
  async setOnboarding(id: string, state: OnboardingState, step = 0) {
    await this.driver.run("UPDATE users SET onboarding = ?, onboarding_step = ? WHERE id = ?", [state, step, id]);
  }

  /** Makes a user active and records a session. Ends the previous session. */
  async activate(id: string, now = Date.now()) {
    if (!(await this.user(id))) throw new Error("That profile no longer exists.");
    await this.driver.exec("BEGIN IMMEDIATE");
    try {
      await this.driver.run("UPDATE sessions SET ended_at = ? WHERE ended_at IS NULL", [now]);
      await this.driver.run("INSERT INTO sessions(id, user_id, started_at, ended_at) VALUES(?, ?, ?, NULL)", [uid("s"), id, now]);
      await this.driver.run("UPDATE users SET last_active_at = ? WHERE id = ?", [now, id]);
      await this.driver.run("INSERT INTO registry_meta(key, value) VALUES('activeUserId', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [id]);
      await this.driver.exec("COMMIT");
    } catch (e) {
      await this.driver.exec("ROLLBACK");
      throw e;
    }
  }

  /** Removes the registry entry (its sessions go with it). The caller deletes the database file. */
  async remove(id: string) {
    const active = await this.activeUserId();
    if (active === id) throw new Error("Switch to another profile before deleting this one.");
    await this.driver.run("DELETE FROM users WHERE id = ?", [id]);
  }
}

/* ------------------------------------------------------------------ */
/* Ownership of a user's database file                                 */
/* ------------------------------------------------------------------ */

/** Stamps an unclaimed database with its owner. Never re-stamps a claimed file. */
export async function claimDatabase(db: FitGainDB, userId: string) {
  const cur = await db.meta.get(OWNER_META_KEY);
  if (cur && cur.value !== userId) throw new Error("This data belongs to a different profile.");
  if (!cur) await db.meta.put({ key: OWNER_META_KEY, value: userId });
}

/** Refuses to use a database file that belongs to someone else. */
export async function assertOwner(db: FitGainDB, userId: string) {
  const cur = await db.meta.get(OWNER_META_KEY);
  if (!cur || cur.value !== userId) throw new Error("FitGain refused to open this profile's data because it is stamped for a different profile. Nothing was changed.");
}

/**
 * First start after the upgrade. If the single-user database exists and has
 * data, it becomes the owner profile, in place: no records are copied, moved
 * or rewritten, so nothing can be lost. Safe to run on every start.
 *
 * `legacy` returns the old database if the file exists (without creating it),
 * or null on a fresh install.
 */
export async function adoptLegacyOwner(reg: Registry, legacy: () => Promise<FitGainDB | null>): Promise<UserRecord | null> {
  const existing = (await reg.users()).find((u) => u.kind === "owner");
  if (existing) return existing;
  const db = await legacy();
  if (!db) return null;
  const seeded = await db.meta.get("seedVersion");
  if (!seeded) return null; // an empty file: treat as a fresh install
  const profile = await db.profile.get("me");
  const stamped = await db.meta.get(OWNER_META_KEY);
  // a stamp without a registry row means the registry was lost: re-register the same id
  const owner = stamped && typeof stamped.value === "string"
    ? await reRegisterOwner(reg, stamped.value, profile?.name ?? "", profile?.onboarded ? "done" : "not_started")
    : await reg.createUser({ name: profile?.name ?? "", kind: "owner", dbFile: LEGACY_FILE, onboarding: profile?.onboarded ? "done" : "not_started" });
  await claimDatabase(db, owner.id);
  if (!(await reg.activeUserId())) await reg.activate(owner.id);
  return owner;
}

async function reRegisterOwner(reg: Registry, id: string, name: string, onboarding: OnboardingState): Promise<UserRecord> {
  await reg.driver.run(
    "INSERT OR IGNORE INTO users(id, name, kind, db_file, created_at, last_active_at, onboarding, onboarding_step) VALUES(?, ?, 'owner', ?, ?, NULL, ?, 0)",
    [id, name.trim().slice(0, 60), LEGACY_FILE, Date.now(), onboarding],
  );
  return (await reg.user(id))!;
}

export const KIND_LABEL: Record<UserKind, [string, string]> = {
  owner: ["Main profile", "முதன்மை சுயவிவரம்"],
  local: ["Profile on this phone", "இந்த போனில் உள்ள சுயவிவரம்"],
  guest: ["Guest", "விருந்தினர்"],
};
