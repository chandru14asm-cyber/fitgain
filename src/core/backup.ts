import * as M from "./media/types";
import * as P from "./personal/types";
import { z } from "zod";
import type { FitGainDB } from "./db";
import { ALL_TABLES } from "./db";
import type { ProgressPhoto } from "./types";
import * as D from "./diet/types";
import * as T from "./types";
import * as T3 from "./types3";
import { Profile, Targets } from "./types";

/** Zod schema per table: every row of a backup is validated before anything is replaced. */
const ROW_SCHEMAS: Partial<Record<string, z.ZodType>> = {
  profile: T.Profile, targets: T.Targets, preferences: T.Preferences, foods: T.Food, recipes: T.Recipe,
  mealTemplates: T.MealTemplate, mealLogs: T.MealLog, substitutions: T.Substitution, exercises: T.Exercise,
  workoutPlan: T.WorkoutPlanDay, workoutSessions: T.WorkoutSession, setLogs: T.SetLog, weights: T.WeightRecord,
  measurements: T.BodyMeasurement, photos: T.ProgressPhoto, water: T.WaterLog, sleep: T.SleepLog,
  inventory: T.InventoryItem, prices: T.PriceEntry, purchases: T.Purchase, groceryChecks: T.GroceryCheck,
  reminders: T.Reminder, recommendations: T.Recommendation, weeklyReports: T.WeeklyReportRecord,
  mealPresets: T.MealPreset, equipment: T.Equipment, assistantLog: T.AssistantEntry,
  modes: T.LifeMode, planVersions: T.PlanVersion,
  journal: T3.JournalEntry, goals: T3.Goal, corrections: T3.CorrectionRecord,
  exerciseAssets: T.ExerciseAsset,
  dietSettings: D.DietSettings, foodRules: D.FoodRule, foodCategories: D.CustomCategory,
  personalization: P.Personalization, fitGoals: P.FitGoal, fitPhases: P.FitPhase, workoutPlanVersions: P.WorkoutPlanVersion, dashboard: P.DashboardPrefs, exerciseMedia: M.ExerciseMedia,
};

export const BACKUP_FORMAT = "fitgain-backup";
export const BACKUP_VERSION = 1;

const BackupFile = z.object({
  format: z.literal(BACKUP_FORMAT),
  version: z.number().int().min(1).max(BACKUP_VERSION),
  exportedAt: z.string(),
  tables: z.record(z.string(), z.array(z.unknown())),
});

/** Reads/writes photo files. Injected so the core stays platform-free (see src/app-lib/photoFiles.ts). */
export interface PhotoIO {
  read(uri: string): Promise<string>; // base64
  write(id: string, base64: string): Promise<string>; // returns new uri
}

export async function exportBackup(db: FitGainDB, opts: { includePhotos: boolean; io?: PhotoIO }): Promise<string> {
  const tables: Record<string, unknown[]> = {};
  for (const t of ALL_TABLES) {
    if (t === "photos") {
      if (!opts.includePhotos) continue;
      const photos = await db.photos.toArray();
      if (!opts.io) throw new Error("Photo export needs file access");
      const io = opts.io;
      tables.photos = await Promise.all(photos.map(async (p) => ({ ...p, base64: await io.read(p.uri) })));
      continue;
    }
    tables[t] = await db.table(t).toArray();
  }
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), tables });
}

export interface RestoreResult { tables: number; rows: number; fromOtherProfile: boolean }

/** The owner stamp of a profile's database is never replaced by a restore or a reset. */
const OWNER_KEY = "ownerUserId";

/** Replaces ALL local data with the backup. Validates before touching anything. */
export async function importBackup(db: FitGainDB, json: string, io?: PhotoIO): Promise<RestoreResult> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new Error("This file is not valid JSON. Choose a FitGain backup (.json) file.");
  }
  const res = BackupFile.safeParse(parsed);
  if (!res.success) throw new Error("This is not a FitGain backup file (or it is from a newer version).");
  const { tables } = res.data;
  const unknown = Object.keys(tables).filter((t) => !(ALL_TABLES as readonly string[]).includes(t));
  if (unknown.length) throw new Error(`Backup contains unknown tables: ${unknown.join(", ")}`);
  if (!tables.profile?.length || !tables.targets?.length) throw new Error("Backup is missing the profile or targets.");
  // validate key records strictly
  const p = Profile.safeParse(tables.profile[0]);
  if (!p.success) throw new Error(`Profile in backup is invalid: ${p.error.issues[0]?.message}`);
  for (const t of tables.targets) {
    const r = Targets.safeParse(t);
    if (!r.success) throw new Error(`Targets in backup are invalid: ${r.error.issues[0]?.message}`);
  }
  let photos: ProgressPhoto[] | null = null;
  if (tables.photos) {
    if (!io) throw new Error("Restoring photos needs file access");
    photos = [];
    for (const x of tables.photos as (ProgressPhoto & { base64?: string })[]) {
      const { base64, ...rest } = x;
      if (typeof base64 !== "string" || !base64) throw new Error("Invalid photo data in backup");
      photos.push({ ...rest, uri: await io.write(x.id, base64) });
    }
  }
  for (const [t, list] of Object.entries(tables)) {
    const schema = ROW_SCHEMAS[t];
    if (!schema || t === "photos") continue;
    list.forEach((row, i) => {
      const r = schema.safeParse(row);
      if (!r.success) throw new Error(`Backup row ${i + 1} in "${t}" is invalid: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}`);
    });
  }
  let rows = 0;
  const owner = await db.meta.get(OWNER_KEY);
  const backupOwner = (tables.meta as { key: string; value: unknown }[] | undefined)?.find((m) => m.key === OWNER_KEY)?.value;
  await db.transaction("rw", ALL_TABLES.map((t) => db.table(t)), async () => {
    for (const t of ALL_TABLES) {
      if (t === "photos" && !tables.photos) continue; // keep existing photos if backup excluded them
      await db.table(t).clear();
      const raw = t === "photos" ? photos! : tables[t] ?? [];
      // the restored data belongs to the profile it is restored into
      const data = t === "meta" ? (raw as { key: string }[]).filter((m) => m.key !== OWNER_KEY) : raw;
      if (data.length) await db.table(t).bulkAdd(data);
      rows += data.length;
    }
    if (owner) await db.meta.put(owner);
  });
  return { tables: Object.keys(tables).length, rows, fromOtherProfile: !!owner && backupOwner !== undefined && backupOwner !== owner.value };
}

export async function deleteAllData(db: FitGainDB) {
  const owner = await db.meta.get(OWNER_KEY);
  await db.transaction("rw", ALL_TABLES.map((t) => db.table(t)), async () => {
    for (const t of ALL_TABLES) await db.table(t).clear();
    if (owner) await db.meta.put(owner);
  });
}

