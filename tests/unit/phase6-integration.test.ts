/// <reference types="node" />
// Phase 6: cross-phase integration and regression checks.
import { describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ALL_TABLES, MIGRATIONS, openFitGainDB, SCHEMA } from "@/core/db";
import { ensureSeeded } from "@/core/seed";
import { exportBackup, importBackup } from "@/core/backup";
import { completeMeal, getDayMeals, materializeDay } from "@/core/mealLog";
import { savePreset } from "@/core/presets";
import { ensureEquipment } from "@/core/equipment";
import { startMode } from "@/core/modes";
import { saveJournalEntry } from "@/core/journal";
import { saveGoal } from "@/core/goals";
import { nodeDriver } from "../nodeDriver";

const DAY = "2026-12-14";
const LATER_TABLES = ["dietSettings", "foodRules", "foodCategories", "personalization", "fitGoals", "fitPhases", "workoutPlanVersions", "dashboard", "exerciseMedia", "notifications", "achievements", "mealPresets", "equipment", "assistantLog", "modes", "planVersions", "journal", "goals", "corrections", "exerciseAssets"];

describe("upgrade from the first released database (v1)", () => {
  it("keeps every existing record and adds the new tables", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "fg6-")), "fitgain.db");
    const d1 = nodeDriver(file);
    const db1 = await openFitGainDB(d1);
    await ensureSeeded(db1);
    await materializeDay(db1, DAY);
    const meal = (await getDayMeals(db1, DAY))[0];
    await completeMeal(db1, meal.id);
    await db1.weights.add({ id: "w-old", date: DAY, time: "07:00", kg: 59.5, note: "before upgrade" });
    const before: Partial<Record<(typeof ALL_TABLES)[number], number>> = {};
    for (const t of ALL_TABLES) if (!LATER_TABLES.includes(t)) before[t] = await db1.table(t).count();
    // Turn it back into a v1-era file: drop everything later versions added.
    for (const t of LATER_TABLES) await d1.exec(`DROP TABLE IF EXISTS "${t}"`);
    await d1.exec("PRAGMA user_version = 1");
    d1.raw.close();

    const d2 = nodeDriver(file);
    const db2 = await openFitGainDB(d2);
    const [{ user_version }] = await d2.all<{ user_version: number }>("PRAGMA user_version");
    expect(user_version).toBe(MIGRATIONS.at(-1)!.version);
    for (const [t, n] of Object.entries(before) as [(typeof ALL_TABLES)[number], number][]) expect(await db2.table(t).count(), t).toBe(n);
    expect((await db2.weights.get("w-old"))?.note).toBe("before upgrade");
    expect((await getDayMeals(db2, DAY))[0].status).toBe("completed");
    const names = (await d2.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'")).map((r) => r.name);
    for (const t of LATER_TABLES) expect(names, t).toContain(t);
    expect(await ensureSeeded(db2)).toBe(false); // not re-seeded over the person's data
  });

  it("every table has a schema and is part of backups", () => {
    for (const t of ALL_TABLES) expect(SCHEMA[t], t).toBeTruthy();
    expect(Object.keys(SCHEMA).sort()).toEqual([...ALL_TABLES].sort());
  });
});

describe("backup and restore across all phases", () => {
  it("round-trips data from phases 1 to 4 without loss", async () => {
    const db = await openFitGainDB(nodeDriver());
    await ensureSeeded(db);
    await ensureEquipment(db);
    await savePreset(db, { name: "Oats shake", slot: "breakfast", items: [{ foodId: "oats", qty: 50, unit: "g" }] });
    await startMode(db, { kind: "busy", start: "2026-12-20", end: "2026-12-21" });
    await saveJournalEntry(db, { date: DAY, text: "Good energy", energy: 4 });
    await saveGoal(db, { name: "Reach 62 kg", category: "weight_gain", targetValue: 62, startValue: 59.5 }, DAY);
    const counts: Record<string, number> = {};
    for (const t of ALL_TABLES) counts[t] = await db.table(t).count();

    const json = await exportBackup(db, { includePhotos: false });
    const db2 = await openFitGainDB(nodeDriver());
    await ensureSeeded(db2);
    await importBackup(db2, json);
    for (const t of ALL_TABLES) if (t !== "photos") expect(await db2.table(t).count(), t).toBe(counts[t]);
    expect((await db2.mealPresets.toArray())[0].name).toBe("Oats shake");
  });
});

describe("performance on a year of data", () => {
  it("a year of daily logs stays fast to query", async () => {
    const db = await openFitGainDB(nodeDriver());
    await ensureSeeded(db);
    const t0 = performance.now();
    await db.transaction("rw", [db.weights], async () => {
      for (let i = 0; i < 365; i++) {
        const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
        await db.weights.add({ id: `w${i}`, date: d, time: "07:00", kg: 59.5 + i * 0.01, note: "" });
      }
    });
    const insertMs = performance.now() - t0;
    const t1 = performance.now();
    const month = await db.weights.where("date").between("2026-06-01", "2026-06-30", true, true).toArray();
    const queryMs = performance.now() - t1;
    expect(month).toHaveLength(30);
    expect(insertMs).toBeLessThan(2000);
    expect(queryMs).toBeLessThan(100);
  });
});
