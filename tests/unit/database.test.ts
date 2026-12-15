/// <reference types="node" />
import { describe, expect, test } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openFitGainDB, MIGRATIONS, ConstraintError } from "@/core/db";
import { ensureSeeded } from "@/core/seed";
import { materializeDay, completeMeal, getDayMeals } from "@/core/mealLog";
import { nodeDriver } from "../nodeDriver";

const DAY = "2026-12-14";

describe("SQLite database", () => {
  test("migrations run once and set user_version", async () => {
    const d = nodeDriver();
    await openFitGainDB(d);
    const [{ user_version }] = await d.all<{ user_version: number }>("PRAGMA user_version");
    expect(user_version).toBe(MIGRATIONS.at(-1)!.version);
    // re-opening the same database doesn't re-run or fail
    await openFitGainDB(d);
    const tables = await d.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name");
    expect(tables.map((t) => t.name)).toEqual(expect.arrayContaining(["mealLogs", "setLogs", "weights", "photos", "reminders", "weeklyReports"]));
    const idx = await d.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'ix_%'");
    expect(idx.length).toBeGreaterThan(15);
  });

  test("data survives closing and reopening the database file (app restart)", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "fg-")), "fitgain.db");
    const d1 = nodeDriver(file);
    const db1 = await openFitGainDB(d1);
    await ensureSeeded(db1);
    await materializeDay(db1, DAY);
    const meal = (await getDayMeals(db1, DAY))[1];
    await completeMeal(db1, meal.id);
    await db1.weights.add({ id: "w1", date: DAY, time: "07:00", kg: 59.6, note: "" });
    d1.raw.close(); // force quit

    const d2 = nodeDriver(file);
    const db2 = await openFitGainDB(d2);
    expect(await ensureSeeded(db2)).toBe(false); // not re-seeded
    expect((await db2.weights.get("w1"))!.kg).toBe(59.6);
    const again = await getDayMeals(db2, DAY);
    expect(again).toHaveLength(7);
    expect(again.find((m) => m.id === meal.id)!.status).toBe("completed");
    d2.raw.close();
  });

  test("unique constraints prevent duplicates (meal per day, sleep per night, set per session)", async () => {
    const db = await openFitGainDB(nodeDriver());
    await ensureSeeded(db);
    await materializeDay(db, DAY);
    const [m] = await getDayMeals(db, DAY);
    await expect(db.mealLogs.add({ ...m, id: "other" })).rejects.toBeInstanceOf(ConstraintError);
    await db.sleep.add({ id: "s1", date: DAY, bedtime: "22:30", wake: "06:30", minutes: 480, quality: 4, note: "" } as never);
    await expect(db.sleep.add({ id: "s2", date: DAY, bedtime: "23:00", wake: "07:00", minutes: 480, quality: 3, note: "" } as never)).rejects.toBeInstanceOf(ConstraintError);
    // concurrent materialisation still gives exactly 7 meals
    await Promise.all([materializeDay(db, "2026-12-15"), materializeDay(db, "2026-12-15"), materializeDay(db, "2026-12-15")]);
    expect(await getDayMeals(db, "2026-12-15")).toHaveLength(7);
  });

  test("transactions roll back completely on error", async () => {
    const db = await openFitGainDB(nodeDriver());
    await expect(
      db.transaction(async () => {
        await db.weights.add({ id: "a", date: DAY, time: "07:00", kg: 60, note: "" });
        await db.weights.add({ id: "b", date: DAY, time: "07:05", kg: 60.2, note: "" });
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await db.weights.count()).toBe(0);
  });

  test("queries: indexes, ranges, order, prefix", async () => {
    const db = await openFitGainDB(nodeDriver());
    for (let i = 1; i <= 9; i++) await db.weights.add({ id: `w${i}`, date: `2026-12-0${i}`, time: "07:00", kg: 59 + i / 10, note: "" });
    expect((await db.weights.where("date").between("2026-12-03", "2026-12-05", true, true).toArray()).map((w) => w.id)).toEqual(["w3", "w4", "w5"]);
    expect((await db.weights.orderBy("date").reverse().limit(2).toArray()).map((w) => w.id)).toEqual(["w9", "w8"]);
    await db.meta.put({ key: "day:2026-12-01", value: 1 });
    await db.meta.put({ key: "other", value: 1 });
    expect(await db.meta.where("key").startsWith("day:").count()).toBe(1);
    let notified = 0;
    const off = db.subscribe(() => notified++);
    await db.weights.update("w1", { kg: 61 });
    await new Promise((r) => setTimeout(r, 0));
    expect(notified).toBe(1);
    off();
  });
});
