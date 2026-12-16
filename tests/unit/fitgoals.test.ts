import { describe, expect, it } from "vitest";
import { openFitGainDB } from "@/core/db";
import { ensureSeeded } from "@/core/seed";
import { applyGoalSelection, detectConflicts, setGoalStatus, validateChoices, allGoals } from "@/core/personal/goals";
import { migrateOwnerPersonalization, goalKindFromText } from "@/core/personal/ownerMigration";
import { activeGoals } from "@/core/personal/store";
import { nodeDriver } from "../nodeDriver";

async function neutral() {
  const db = await openFitGainDB(nodeDriver());
  await ensureSeeded(db, "neutral");
  return db;
}

describe("fitness goal engine", () => {
  it("needs exactly one main goal and a name for a custom goal", () => {
    expect(validateChoices([])).toBeNull();
    expect(validateChoices([{ kind: "muscle", role: "secondary" }])).toMatch(/main goal/);
    expect(validateChoices([{ kind: "muscle", role: "primary" }, { kind: "strength", role: "primary" }])).toMatch(/main goal/);
    expect(validateChoices([{ kind: "custom", role: "primary" }])).toMatch(/name/);
    expect(validateChoices([{ kind: "muscle", role: "primary" }, { kind: "muscle", role: "secondary" }])).toMatch(/once/);
  });

  it("explains conflicts and tensions, and ignores paused goals", () => {
    const c = detectConflicts([{ kind: "healthy_weight_gain" }, { kind: "weight_management" }]);
    expect(c).toHaveLength(1);
    expect(c[0].severity).toBe("conflict");
    expect(c[0].explain.length).toBeGreaterThan(40);
    expect(c[0].explainTa.length).toBeGreaterThan(10);
    expect(detectConflicts([{ kind: "weight_management", status: "active" }, { kind: "muscle", status: "active" }])[0].severity).toBe("tension");
    expect(detectConflicts([{ kind: "healthy_weight_gain", status: "active" }, { kind: "weight_management", status: "paused" }])).toHaveLength(0);
    expect(detectConflicts([{ kind: "wellness" }, { kind: "sleep" }])).toHaveLength(0);
  });

  it("saves priorities, keeps history, archives dropped goals and replaces the main goal", async () => {
    const db = await neutral();
    const r1 = await applyGoalSelection(db, [
      { kind: "muscle", role: "primary" }, { kind: "sleep", role: "secondary", priority: 3 }, { kind: "wellness", role: "secondary", priority: 2 },
    ], 1000, "2026-12-01");
    expect(r1.created).toHaveLength(3);
    let act = await activeGoals(db);
    expect(act.map((g) => g.kind)).toEqual(["muscle", "wellness", "sleep"]);
    expect(act.map((g) => g.priority)).toEqual([1, 2, 3]);
    expect((await db.profile.get("me"))?.primaryGoal).toBe("Muscle development");

    // change the main goal, drop sleep
    const oldMain = act[0].id;
    const r2 = await applyGoalSelection(db, [{ kind: "strength", role: "primary" }, { kind: "wellness", role: "secondary" }], 2000, "2026-12-10");
    expect(r2.replaced).toEqual([oldMain]);
    expect(r2.archived).toHaveLength(1);
    const all = await allGoals(db);
    expect(all).toHaveLength(4); // nothing deleted
    const replaced = all.find((g) => g.id === oldMain)!;
    expect(replaced.status).toBe("replaced");
    expect(replaced.replacedBy).toBe((await activeGoals(db))[0].id);
    expect(replaced.history.map((h) => h.status)).toEqual(["active", "replaced"]);
    expect(all.find((g) => g.kind === "sleep")?.status).toBe("archived");
    act = await activeGoals(db);
    expect(act.map((g) => g.kind)).toEqual(["strength", "wellness"]);
    // saving the same selection again changes nothing
    const r3 = await applyGoalSelection(db, [{ kind: "strength", role: "primary" }, { kind: "wellness", role: "secondary" }], 3000);
    expect(r3).toEqual({ created: [], updated: [], archived: [], replaced: [] });
  });

  it("pauses, resumes and completes goals with a note, and refuses a second active main goal", async () => {
    const db = await neutral();
    await applyGoalSelection(db, [{ kind: "endurance", role: "primary" }, { kind: "mobility", role: "secondary" }], 1, "2026-12-01");
    const [main, sec] = await activeGoals(db);
    await setGoalStatus(db, sec.id, "paused", "Busy month", 5);
    expect((await activeGoals(db)).map((g) => g.kind)).toEqual(["endurance"]);
    await setGoalStatus(db, sec.id, "active", "", 6);
    await setGoalStatus(db, main.id, "completed", "Ran 5 km", 7);
    expect((await db.fitGoals.get(main.id))?.history.at(-1)).toMatchObject({ status: "completed", note: "Ran 5 km" });
    await applyGoalSelection(db, [{ kind: "cardio", role: "primary" }, { kind: "mobility", role: "secondary" }], 8);
    await expect(setGoalStatus(db, main.id, "active")).rejects.toThrow(/main goal/);
    await expect(setGoalStatus(db, main.id, "replaced")).rejects.toThrow();
  });

  it("two profiles keep separate goals", async () => {
    const a = await neutral(), b = await neutral();
    await applyGoalSelection(a, [{ kind: "muscle", role: "primary" }]);
    expect(await b.fitGoals.count()).toBe(0);
  });
});

describe("owner goal migration (section 20)", () => {
  it("adds goals from the existing profile once, without touching existing records", async () => {
    const db = await openFitGainDB(nodeDriver());
    await ensureSeeded(db, "original");
    await db.profile.update("me", { onboarded: true, age: 24, activityLevel: "light" });
    const before = JSON.stringify(await db.profile.get("me"));
    const w = await db.targets.toArray();
    const r = await migrateOwnerPersonalization(db);
    expect(r).toEqual({ ran: true, goals: 2 });
    const g = await activeGoals(db);
    expect(g.map((x) => [x.kind, x.role])).toEqual([["healthy_weight_gain", "primary"], ["muscle", "secondary"]]);
    expect(g[0].desiredOutcome).toMatch(/75 kg/);
    expect(JSON.stringify(await db.profile.get("me"))).toBe(before);
    expect(await db.targets.toArray()).toEqual(w);
    expect((await db.equipment.toArray()).some((e) => e.weightKg === 5 && e.quantity === 2)).toBe(true);
    expect((await db.personalization.get("me"))?.workout.location).toBe("home");
    // repeat-safe
    expect(await migrateOwnerPersonalization(db)).toEqual({ ran: false, goals: 0 });
    expect(await db.fitGoals.count()).toBe(2);
  });

  it("never runs for a new profile or before the old setup is finished", async () => {
    const n = await neutral();
    await n.profile.update("me", { onboarded: true });
    expect((await migrateOwnerPersonalization(n)).ran).toBe(false);
    const o = await openFitGainDB(nodeDriver());
    await ensureSeeded(o, "original");
    await o.profile.update("me", { onboarded: false });
    expect((await migrateOwnerPersonalization(o)).ran).toBe(false);
  });

  it("reads free-text goals", () => {
    expect(goalKindFromText("Healthy weight gain")).toBe("healthy_weight_gain");
    expect(goalKindFromText("Muscle development")).toBe("muscle");
    expect(goalKindFromText("")).toBeNull();
  });
});
