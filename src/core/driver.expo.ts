import * as SQLite from "expo-sqlite";
import type { SqlDriver } from "./db";

type Bind = SQLite.SQLiteBindValue;

/** expo-sqlite driver. The database file lives in the app's private sandbox. */
export async function openExpoDriver(name = "fitgain.db"): Promise<SqlDriver & { raw: SQLite.SQLiteDatabase }> {
  const db = await SQLite.openDatabaseAsync(name);
  return {
    raw: db,
    all: async <T,>(sql: string, params: unknown[] = []) => (await db.getAllAsync(sql, params as Bind[])) as T[],
    run: async (sql, params = []) => {
      const r = await db.runAsync(sql, params as Bind[]);
      return { changes: r.changes };
    },
    exec: (sql) => db.execAsync(sql),
    close: () => db.closeAsync(),
  };
}

/** Deletes a database file from the app sandbox (used when a profile is deleted). */
export async function deleteExpoDatabase(name: string) {
  await SQLite.deleteDatabaseAsync(name);
}
