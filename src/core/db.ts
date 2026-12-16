import type * as P from "./personal/types";
import type * as M from "./media/types";
import type {
  Profile, Targets, Preferences, Food, Recipe, MealTemplate, MealLog, Substitution,
  Exercise, WorkoutPlanDay, WorkoutSession, SetLog, WeightRecord, BodyMeasurement,
  ProgressPhoto, WaterLog, SleepLog, InventoryItem, PriceEntry, Purchase, GroceryCheck,
  Reminder, Recommendation, WeeklyReportRecord, NotificationEntry, AchievementRecord,
  MealPreset, Equipment, AssistantEntry, LifeMode, PlanVersion, ExerciseAsset,
} from "./types";
import type { CorrectionRecord, Goal, JournalEntry } from "./types3";
import type { CustomCategory, DietSettings, FoodRule } from "./diet/types";

export interface Meta { key: string; value: unknown }

/**
 * Minimal SQL driver. The app uses expo-sqlite (src/core/driver.expo.ts);
 * unit tests use Node's built-in SQLite (tests/nodeDriver.ts), so the same SQL,
 * schema, migrations and constraints are exercised in both.
 */
export interface SqlDriver {
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
  /** release the file (used when switching to another user's database) */
  close?(): Promise<void>;
}

/** Thrown when a UNIQUE constraint rejects a write (e.g. a second log for the same planned meal). */
export class ConstraintError extends Error {
  name = "ConstraintError";
}

type Col = { name: string; path: string; type: "TEXT" | "INTEGER" | "REAL" };
interface TableDef {
  pk: string;
  pkType?: "TEXT" | "INTEGER";
  cols?: Col[];
  indexes?: { cols: string[]; unique?: boolean }[];
}
const c = (name: string, type: Col["type"] = "TEXT", path = name): Col => ({ name, path, type });

/**
 * Schema. Every table stores the validated record as JSON in `data`, plus real,
 * typed, generated columns for every field that is searched, sorted or
 * constrained. Those columns carry the indexes and UNIQUE constraints.
 */
export const SCHEMA: Record<string, TableDef> = {
  profile: { pk: "id" },
  targets: { pk: "id", cols: [c("effectiveFrom")], indexes: [{ cols: ["effectiveFrom"] }] },
  preferences: { pk: "id" },
  foods: { pk: "id", cols: [c("name"), c("kind"), c("groceryCategory"), c("custom", "INTEGER")], indexes: [{ cols: ["name"] }, { cols: ["kind"] }] },
  recipes: { pk: "id", cols: [c("name"), c("inCollection", "INTEGER")] },
  mealTemplates: { pk: "id", cols: [c("weekday", "INTEGER"), c("order", "INTEGER")], indexes: [{ cols: ["weekday", "order"] }] },
  // one log per planned meal per day (duplicate prevention)
  mealLogs: { pk: "id", cols: [c("date"), c("key")], indexes: [{ cols: ["date"] }, { cols: ["date", "key"], unique: true }] },
  substitutions: { pk: "id", cols: [c("date")], indexes: [{ cols: ["date"] }] },
  exercises: { pk: "id", cols: [c("kind")] },
  workoutPlan: { pk: "weekday", pkType: "INTEGER" },
  workoutSessions: { pk: "id", cols: [c("date"), c("status")], indexes: [{ cols: ["date"] }, { cols: ["status"] }] },
  setLogs: {
    pk: "id",
    cols: [c("sessionId"), c("date"), c("exerciseId"), c("setIndex", "INTEGER")],
    indexes: [{ cols: ["sessionId"] }, { cols: ["exerciseId", "date"] }, { cols: ["sessionId", "exerciseId", "setIndex"], unique: true }],
  },
  weights: { pk: "id", cols: [c("date")], indexes: [{ cols: ["date"] }] },
  measurements: { pk: "id", cols: [c("date")], indexes: [{ cols: ["date"] }] },
  photos: { pk: "id", cols: [c("date"), c("view")], indexes: [{ cols: ["date"] }] },
  water: { pk: "id", cols: [c("date")], indexes: [{ cols: ["date"] }] },
  sleep: { pk: "id", cols: [c("date")], indexes: [{ cols: ["date"], unique: true }] },
  inventory: { pk: "foodId" },
  prices: { pk: "foodId" },
  purchases: { pk: "id", cols: [c("date"), c("foodId")], indexes: [{ cols: ["date"] }] },
  groceryChecks: { pk: "id" },
  reminders: { pk: "id", cols: [c("kind")] },
  recommendations: { pk: "id", cols: [c("date"), c("ruleId"), c("status")], indexes: [{ cols: ["date"] }, { cols: ["ruleId", "status"] }] },
  weeklyReports: { pk: "id", cols: [c("weekStart")], indexes: [{ cols: ["weekStart"] }] },
  meta: { pk: "key" },
  // v2: in-app notification history and achievements
  notifications: { pk: "id", cols: [c("createdAt", "INTEGER"), c("category"), c("read", "INTEGER")], indexes: [{ cols: ["createdAt"] }, { cols: ["read"] }] },
  achievements: { pk: "id" },
  // v3: meal presets, home equipment, Ask FitGain history
  mealPresets: { pk: "id", cols: [c("name"), c("slot"), c("favourite", "INTEGER"), c("archived", "INTEGER")], indexes: [{ cols: ["name"] }] },
  equipment: { pk: "id", cols: [c("type")] },
  assistantLog: { pk: "id", cols: [c("createdAt", "INTEGER"), c("status")], indexes: [{ cols: ["createdAt"] }] },
  // v4: travel/busy/recovery modes, plan version history
  modes: { pk: "id", cols: [c("start"), c("end"), c("kind")], indexes: [{ cols: ["start"] }] },
  planVersions: { pk: "id", cols: [c("createdAt", "INTEGER"), c("archived", "INTEGER")], indexes: [{ cols: ["createdAt"] }] },
  // v5: fitness journal, personal goals, data correction history
  journal: { pk: "id", cols: [c("date"), c("createdAt", "INTEGER")], indexes: [{ cols: ["date"] }] },
  goals: { pk: "id", cols: [c("status"), c("category")], indexes: [{ cols: ["status"] }] },
  corrections: { pk: "id", cols: [c("createdAt", "INTEGER")], indexes: [{ cols: ["createdAt"] }] },
  // v6: exercise library favourites and offline downloads
  exerciseAssets: { pk: "id", cols: [c("favourite", "INTEGER"), c("downloaded", "INTEGER")] },
  // v7: food preferences (diet type, allergies, per-category and per-food rules, custom categories)
  dietSettings: { pk: "id" },
  foodRules: { pk: "key", cols: [c("state"), c("freq")] },
  foodCategories: { pk: "id" },
  // v8: FitGain 2.0 personalization (all private to the profile's own file)
  personalization: { pk: "id" },
  fitGoals: { pk: "id", cols: [c("status"), c("kind"), c("priority", "INTEGER")], indexes: [{ cols: ["status"] }] },
  fitPhases: { pk: "id", cols: [c("status"), c("startDate")], indexes: [{ cols: ["startDate"] }] },
  workoutPlanVersions: { pk: "id", cols: [c("createdAt", "INTEGER"), c("archived", "INTEGER")], indexes: [{ cols: ["createdAt"] }] },
  dashboard: { pk: "id" },
  // v9: visual workout trainer media (original animations need no row; filmed clips from manifests)
  exerciseMedia: { pk: "id", cols: [c("exerciseId"), c("manifestId")], indexes: [{ cols: ["exerciseId"] }, { cols: ["manifestId"] }] },
};

export const ALL_TABLES = [
  "profile", "targets", "preferences", "foods", "recipes", "mealTemplates", "mealLogs",
  "substitutions", "exercises", "workoutPlan", "workoutSessions", "setLogs", "weights",
  "measurements", "photos", "water", "sleep", "inventory", "prices", "purchases",
  "groceryChecks", "reminders", "recommendations", "weeklyReports", "meta",
  "notifications", "achievements", "mealPresets", "equipment", "assistantLog", "modes", "planVersions",
  "journal", "goals", "corrections", "exerciseAssets",
  "dietSettings", "foodRules", "foodCategories",
  "personalization", "fitGoals", "fitPhases", "workoutPlanVersions", "dashboard", "exerciseMedia",
] as const;
export type TableName = (typeof ALL_TABLES)[number];

const q = (s: string) => `"${s}"`;

function createTableSql(name: string, def: TableDef): string[] {
  const cols = [`${q("pk")} ${def.pkType ?? "TEXT"} PRIMARY KEY NOT NULL`, `data TEXT NOT NULL CHECK (json_valid(data))`];
  for (const col of def.cols ?? []) {
    cols.push(`${q(col.name)} ${col.type} GENERATED ALWAYS AS (json_extract(data, '$.${col.path}')) VIRTUAL`);
  }
  const out = [`CREATE TABLE IF NOT EXISTS ${q(name)} (${cols.join(", ")})`];
  for (const ix of def.indexes ?? []) {
    const ixName = `ix_${name}_${ix.cols.join("_")}`;
    out.push(`CREATE ${ix.unique ? "UNIQUE " : ""}INDEX IF NOT EXISTS ${q(ixName)} ON ${q(name)} (${ix.cols.map(q).join(", ")})`);
  }
  return out;
}

/**
 * Ordered migrations. Never edit a shipped migration: append a new one.
 * `PRAGMA user_version` records how many have run.
 */
export const MIGRATIONS: { version: number; up: (d: SqlDriver) => Promise<void> }[] = [
  {
    version: 1,
    up: async (d) => {
      for (const [name, def] of Object.entries(SCHEMA)) for (const sql of createTableSql(name, def)) await d.exec(sql);
    },
  },
  {
    // Notification history + achievements. IF NOT EXISTS makes this safe on fresh installs too.
    version: 2,
    up: async (d) => {
      for (const name of ["notifications", "achievements"]) for (const sql of createTableSql(name, SCHEMA[name])) await d.exec(sql);
    },
  },
  {
    // Meal presets, home equipment, Ask FitGain history. Additive only: no existing table is touched.
    version: 3,
    up: async (d) => {
      for (const name of ["mealPresets", "equipment", "assistantLog"]) for (const sql of createTableSql(name, SCHEMA[name])) await d.exec(sql);
    },
  },
  {
    // Travel/busy/recovery modes and plan version history. Additive only.
    version: 4,
    up: async (d) => {
      for (const name of ["modes", "planVersions"]) for (const sql of createTableSql(name, SCHEMA[name])) await d.exec(sql);
    },
  },
  {
    // Journal, goals, correction history. Additive only.
    version: 5,
    up: async (d) => {
      for (const name of ["journal", "goals", "corrections"]) for (const sql of createTableSql(name, SCHEMA[name])) await d.exec(sql);
    },
  },
  {
    // Exercise library favourites + offline downloads. Additive only (version 5 belongs to the journal/goals work).
    version: 6,
    up: async (d) => {
      for (const name of ["exerciseAssets"]) for (const sql of createTableSql(name, SCHEMA[name])) await d.exec(sql);
    },
  },
  {
    // Food preferences. Additive only: existing foods, plans and logs are untouched here;
    // new foods are added by ensureFoodCatalog (insert-only, never overwrites an id).
    version: 7,
    up: async (d) => {
      for (const name of ["dietSettings", "foodRules", "foodCategories"]) for (const sql of createTableSql(name, SCHEMA[name])) await d.exec(sql);
    },
  },
  {
    // FitGain 2.0: personalization, fitness goals, journey phases, workout plan versions, dashboard layout. Additive only.
    version: 8,
    up: async (d) => {
      for (const name of ["personalization", "fitGoals", "fitPhases", "workoutPlanVersions", "dashboard"]) for (const sql of createTableSql(name, SCHEMA[name])) await d.exec(sql);
    },
  },
  {
    // Visual workout trainer: exercise media records (filmed clips with licence info). Additive only.
    version: 9,
    up: async (d) => {
      for (const sql of createTableSql("exerciseMedia", SCHEMA.exerciseMedia)) await d.exec(sql);
    },
  },
];

export async function migrate(d: SqlDriver): Promise<number> {
  const [row] = await d.all<{ user_version: number }>("PRAGMA user_version");
  let v = Number(row?.user_version ?? 0);
  for (const m of MIGRATIONS) {
    if (m.version <= v) continue;
    await d.exec("BEGIN IMMEDIATE");
    try {
      await m.up(d);
      await d.exec(`PRAGMA user_version = ${m.version}`);
      await d.exec("COMMIT");
    } catch (e) {
      await d.exec("ROLLBACK");
      throw e;
    }
    v = m.version;
  }
  return v;
}

/* ------------------------------------------------------------------ */
/* A small Dexie-like query API, so the business logic reads naturally */
/* ------------------------------------------------------------------ */

type Cond = { sql: string; params: unknown[] };

function colExpr(def: TableDef, field: string): string {
  if (field === def.pk) return q("pk");
  if (def.cols?.some((c) => c.name === field)) return q(field);
  return `json_extract(data, '$.${field}')`;
}
function sqlValue(v: unknown): unknown {
  if (typeof v === "boolean") return v ? 1 : 0;
  return v;
}

export class Collection<T> {
  private filters: ((x: T) => boolean)[] = [];
  private _limit: number | null = null;
  private _reverse = false;
  constructor(private table: Table<T, unknown>, private cond: Cond | null, private order: string | null) {}

  filter(fn: (x: T) => boolean) { this.filters.push(fn); return this; }
  and(fn: (x: T) => boolean) { return this.filter(fn); }
  limit(n: number) { this._limit = n; return this; }
  reverse() { this._reverse = !this._reverse; return this; }

  async toArray(): Promise<T[]> {
    const order = this.order ? colExpr(this.table.def, this.order) : q("pk");
    let sql = `SELECT data FROM ${q(this.table.name)}`;
    if (this.cond) sql += ` WHERE ${this.cond.sql}`;
    sql += ` ORDER BY ${order} ${this._reverse ? "DESC" : "ASC"}, ${q("pk")} ${this._reverse ? "DESC" : "ASC"}`;
    const canLimit = this._limit != null && this.filters.length === 0;
    if (canLimit) sql += ` LIMIT ${this._limit}`;
    const rows = await this.table.db.driver.all<{ data: string }>(sql, this.cond?.params ?? []);
    let out = rows.map((r) => JSON.parse(r.data) as T);
    if (this.filters.length) out = out.filter((x) => this.filters.every((f) => f(x)));
    if (this._limit != null && !canLimit) out = out.slice(0, this._limit);
    return out;
  }
  async first(): Promise<T | undefined> { return (await this.toArray())[0]; }
  async last(): Promise<T | undefined> { const a = await this.toArray(); return a[a.length - 1]; }
  async count(): Promise<number> { return (await this.toArray()).length; }
  async sortBy(field: keyof T & string): Promise<T[]> {
    const a = await this.toArray();
    return a.sort((x, y) => {
      const xv = x[field] as unknown as number | string, yv = y[field] as unknown as number | string;
      return xv < yv ? -1 : xv > yv ? 1 : 0;
    });
  }
  async primaryKeys(): Promise<unknown[]> {
    const pk = this.table.def.pk;
    return (await this.toArray()).map((x) => (x as Record<string, unknown>)[pk]);
  }
  async delete(): Promise<number> {
    const keys = await this.primaryKeys();
    for (const k of keys) await this.table.delete(k);
    return keys.length;
  }
  async each(fn: (x: T) => void) { (await this.toArray()).forEach(fn); }
}

export class WhereClause<T> {
  constructor(private table: Table<T, unknown>, private field: string) {}
  private col() { return colExpr(this.table.def, this.field); }
  private coll(sql: string, params: unknown[]) { return new Collection<T>(this.table, { sql, params }, this.field); }
  equals(v: unknown) { return this.coll(`${this.col()} = ?`, [sqlValue(v)]); }
  notEqual(v: unknown) { return this.coll(`${this.col()} IS NOT ?`, [sqlValue(v)]); }
  anyOf(vs: unknown[]) { return this.coll(`${this.col()} IN (${vs.map(() => "?").join(",") || "NULL"})`, vs.map(sqlValue)); }
  above(v: unknown) { return this.coll(`${this.col()} > ?`, [sqlValue(v)]); }
  aboveOrEqual(v: unknown) { return this.coll(`${this.col()} >= ?`, [sqlValue(v)]); }
  below(v: unknown) { return this.coll(`${this.col()} < ?`, [sqlValue(v)]); }
  belowOrEqual(v: unknown) { return this.coll(`${this.col()} <= ?`, [sqlValue(v)]); }
  between(a: unknown, b: unknown, includeLower = true, includeUpper = false) {
    return this.coll(`${this.col()} ${includeLower ? ">=" : ">"} ? AND ${this.col()} ${includeUpper ? "<=" : "<"} ?`, [sqlValue(a), sqlValue(b)]);
  }
  startsWith(prefix: string) {
    return this.coll(`substr(${this.col()}, 1, ?) = ?`, [prefix.length, prefix]);
  }
}

export class Table<T, K = string> {
  constructor(public db: FitGainDB, public name: TableName, public def: TableDef) {}

  private pkOf(obj: T): unknown {
    const v = (obj as Record<string, unknown>)[this.def.pk];
    if (v === undefined || v === null) throw new Error(`${this.name}: missing primary key ${this.def.pk}`);
    return v;
  }
  private wrap(e: unknown): never {
    const msg = String((e as Error)?.message ?? e);
    if (/UNIQUE constraint failed|constraint failed/i.test(msg)) throw new ConstraintError(`${this.name}: ${msg}`);
    throw e;
  }
  private changed() { this.db.notify(this.name); }

  async get(key: K): Promise<T | undefined> {
    const rows = await this.db.driver.all<{ data: string }>(`SELECT data FROM ${q(this.name)} WHERE ${q("pk")} = ?`, [key]);
    return rows[0] ? (JSON.parse(rows[0].data) as T) : undefined;
  }
  async put(obj: T): Promise<K> {
    const k = this.pkOf(obj);
    try {
      await this.db.driver.run(
        `INSERT INTO ${q(this.name)} (${q("pk")}, data) VALUES (?, ?) ON CONFLICT(${q("pk")}) DO UPDATE SET data = excluded.data`,
        [k, JSON.stringify(obj)],
      );
    } catch (e) { this.wrap(e); }
    this.changed();
    return k as K;
  }
  async add(obj: T): Promise<K> {
    const k = this.pkOf(obj);
    try {
      await this.db.driver.run(`INSERT INTO ${q(this.name)} (${q("pk")}, data) VALUES (?, ?)`, [k, JSON.stringify(obj)]);
    } catch (e) { this.wrap(e); }
    this.changed();
    return k as K;
  }
  async bulkPut(objs: T[]) { await this.db.transaction(async () => { for (const o of objs) await this.put(o); }); }
  async bulkAdd(objs: T[]) { await this.db.transaction(async () => { for (const o of objs) await this.add(o); }); }
  async update(key: K, changes: Partial<T>): Promise<number> {
    const cur = await this.get(key);
    if (!cur) return 0;
    await this.put({ ...cur, ...changes });
    return 1;
  }
  async delete(key: unknown): Promise<void> {
    await this.db.driver.run(`DELETE FROM ${q(this.name)} WHERE ${q("pk")} = ?`, [key]);
    this.changed();
  }
  async bulkDelete(keys: unknown[]) { for (const k of keys) await this.delete(k); }
  async clear(): Promise<void> {
    await this.db.driver.run(`DELETE FROM ${q(this.name)}`);
    this.changed();
  }
  async count(): Promise<number> {
    const [r] = await this.db.driver.all<{ n: number }>(`SELECT COUNT(*) AS n FROM ${q(this.name)}`);
    return Number(r?.n ?? 0);
  }
  toArray(): Promise<T[]> { return new Collection<T>(this as Table<T, unknown>, null, null).toArray(); }
  toCollection() { return new Collection<T>(this as Table<T, unknown>, null, null); }
  orderBy(field: string) { return new Collection<T>(this as Table<T, unknown>, null, field); }
  where(field: string) { return new WhereClause<T>(this as Table<T, unknown>, field); }
  filter(fn: (x: T) => boolean) { return this.toCollection().filter(fn); }
}

type Listener = (tables: Set<string>) => void;

/** Local, offline-first database (SQLite on the device). Nothing here is sent anywhere. */
export class FitGainDB {
  profile: Table<Profile>;
  targets: Table<Targets>;
  preferences: Table<Preferences>;
  foods: Table<Food>;
  recipes: Table<Recipe>;
  mealTemplates: Table<MealTemplate>;
  mealLogs: Table<MealLog>;
  substitutions: Table<Substitution>;
  exercises: Table<Exercise>;
  workoutPlan: Table<WorkoutPlanDay, number>;
  workoutSessions: Table<WorkoutSession>;
  setLogs: Table<SetLog>;
  weights: Table<WeightRecord>;
  measurements: Table<BodyMeasurement>;
  photos: Table<ProgressPhoto>;
  water: Table<WaterLog>;
  sleep: Table<SleepLog>;
  inventory: Table<InventoryItem>;
  prices: Table<PriceEntry>;
  purchases: Table<Purchase>;
  groceryChecks: Table<GroceryCheck>;
  reminders: Table<Reminder>;
  recommendations: Table<Recommendation>;
  weeklyReports: Table<WeeklyReportRecord>;
  meta: Table<Meta>;
  notifications: Table<NotificationEntry>;
  achievements: Table<AchievementRecord>;
  mealPresets: Table<MealPreset>;
  equipment: Table<Equipment>;
  assistantLog: Table<AssistantEntry>;
  modes: Table<LifeMode>;
  planVersions: Table<PlanVersion>;
  journal: Table<JournalEntry>;
  goals: Table<Goal>;
  corrections: Table<CorrectionRecord>;
  exerciseAssets: Table<ExerciseAsset>;
  dietSettings: Table<DietSettings>;
  foodRules: Table<FoodRule>;
  foodCategories: Table<CustomCategory>;
  personalization: Table<P.Personalization>;
  fitGoals: Table<P.FitGoal>;
  fitPhases: Table<P.FitPhase>;
  workoutPlanVersions: Table<P.WorkoutPlanVersion>;
  dashboard: Table<P.DashboardPrefs>;
  exerciseMedia: Table<M.ExerciseMedia>;

  private txDepth = 0;
  private txQueue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<Listener>();
  private pending = new Set<string>();
  private flushScheduled = false;

  constructor(public driver: SqlDriver) {
    const t = <X, K = string>(n: TableName) => new Table<X, K>(this, n, SCHEMA[n]);
    this.profile = t("profile"); this.targets = t("targets"); this.preferences = t("preferences");
    this.foods = t("foods"); this.recipes = t("recipes"); this.mealTemplates = t("mealTemplates");
    this.mealLogs = t("mealLogs"); this.substitutions = t("substitutions"); this.exercises = t("exercises");
    this.workoutPlan = t<WorkoutPlanDay, number>("workoutPlan"); this.workoutSessions = t("workoutSessions");
    this.setLogs = t("setLogs"); this.weights = t("weights"); this.measurements = t("measurements");
    this.photos = t("photos"); this.water = t("water"); this.sleep = t("sleep"); this.inventory = t("inventory");
    this.prices = t("prices"); this.purchases = t("purchases"); this.groceryChecks = t("groceryChecks");
    this.reminders = t("reminders"); this.recommendations = t("recommendations");
    this.weeklyReports = t("weeklyReports"); this.meta = t("meta");
    this.notifications = t("notifications"); this.achievements = t("achievements");
    this.mealPresets = t("mealPresets"); this.equipment = t("equipment"); this.assistantLog = t("assistantLog");
    this.modes = t("modes"); this.planVersions = t("planVersions");
    this.journal = t("journal"); this.goals = t("goals"); this.corrections = t("corrections");
    this.exerciseAssets = t("exerciseAssets");
    this.dietSettings = t("dietSettings");
    this.foodRules = t("foodRules");
    this.foodCategories = t("foodCategories");
    this.personalization = t("personalization");
    this.fitGoals = t("fitGoals");
    this.fitPhases = t("fitPhases");
    this.workoutPlanVersions = t("workoutPlanVersions");
    this.dashboard = t("dashboard");
    this.exerciseMedia = t("exerciseMedia");
  }

  table(name: TableName): Table<unknown, unknown> {
    return (this as unknown as Record<string, Table<unknown, unknown>>)[name];
  }

  /**
   * Run `fn` atomically. Accepts Dexie-style leading arguments (mode, tables)
   * which are ignored: SQLite locks the whole database. Nested calls join the
   * outer transaction; separate transactions are queued.
   */
  async transaction<R>(...args: unknown[]): Promise<R> {
    const fn = args[args.length - 1] as () => Promise<R>;
    if (this.txDepth > 0) return fn();
    const run = async () => {
      this.txDepth++;
      await this.driver.exec("BEGIN IMMEDIATE");
      try {
        const r = await fn();
        await this.driver.exec("COMMIT");
        return r;
      } catch (e) {
        await this.driver.exec("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        this.txDepth--;
        this.flush();
      }
    };
    const p = this.txQueue.then(run, run);
    this.txQueue = p.catch(() => {});
    return p;
  }

  /* change notifications drive live UI updates */
  notify(table: string) {
    this.pending.add(table);
    if (this.txDepth > 0) return;
    this.flush();
  }
  private flush() {
    if (this.flushScheduled || this.pending.size === 0 || this.txDepth > 0) return;
    this.flushScheduled = true;
    queueMicrotask(() => {
      this.flushScheduled = false;
      const set = new Set(this.pending);
      this.pending.clear();
      this.listeners.forEach((l) => l(set));
    });
  }
  subscribe(l: Listener) { this.listeners.add(l); return () => { this.listeners.delete(l); }; }
}

let _db: FitGainDB | null = null;
export function getDB(): FitGainDB {
  if (!_db) throw new Error("Database not opened yet");
  return _db;
}
export function setDB(db: FitGainDB | null) { _db = db; }
/** true while a user's database is open */
export const hasDB = () => _db !== null;

export async function openFitGainDB(driver: SqlDriver): Promise<FitGainDB> {
  await driver.exec("PRAGMA journal_mode = WAL");
  await driver.exec("PRAGMA foreign_keys = ON");
  await migrate(driver);
  const db = new FitGainDB(driver);
  setDB(db);
  return db;
}
