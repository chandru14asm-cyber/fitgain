/// <reference types="node" />
import { DatabaseSync } from "node:sqlite";
import type { SqlDriver } from "../src/core/db";

/** Node's built-in SQLite, used to run the real schema and queries in unit tests. */
export function nodeDriver(path = ":memory:"): SqlDriver & { raw: DatabaseSync } {
  const db = new DatabaseSync(path);
  const norm = (p: unknown[]) => p.map((v) => (v === undefined ? null : v)) as (string | number | null)[];
  return {
    raw: db,
    all: async <T,>(sql: string, params: unknown[] = []) => db.prepare(sql).all(...norm(params)) as T[],
    run: async (sql, params = []) => ({ changes: Number(db.prepare(sql).run(...norm(params)).changes) }),
    exec: async (sql) => { db.exec(sql); },
  };
}
