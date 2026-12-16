import { describe, expect, it } from "vitest";
import { freshDB } from "./helpers";
import { activateTransition, currentPhase, draftFromGoals, listPhases, phaseForDate, phasePrimaryKind, proposeTransition, timeline } from "@/core/personal/journey";
import { earnedIds, ACHIEVEMENTS } from "@/core/achievements";
import type { FitGoal } from "@/core/personal/types";

const goal = (id: string, kind: FitGoal["kind"], role: FitGoal["role"] = "primary"): FitGoal => ({
  id, kind, role, priority: 1, customName: "", startingCondition: "", desiredOutcome: "", trackingGoalId: null,
  startDate: "2026-12-01", reviewDate: null, status: "active", replacedBy: null, phaseId: null, history: [], createdAt: 1,
});

describe("fitness journey", () => {
  it("proposing a change writes nothing", async () => {
    const db = await freshDB();
    const before = await db.planVersions.count();
    const p = await proposeTransition(db, { kind: "muscle", primaryGoalId: null });
    expect(p.willDo.length).toBeGreaterThan(2);
    expect(await db.planVersions.count()).toBe(before);
    expect(await db.fitPhases.count()).toBe(0);
    expect(await db.workoutPlanVersions.count()).toBe(0);
  });
  it("transition keeps old plan versions and records, ends the old phase, starts a new one", async () => {
    const db = await freshDB();
    await db.fitGoals.put(goal("a", "healthy_weight_gain"));
    await db.fitGoals.put(goal("b", "endurance", "secondary"));
    await db.weights.put({ id: "w1", date: "2026-12-02", time: "07:00", kg: 60, note: "" } as never);
    const planDays = (await db.workoutPlan.toArray()).length;
    const p1 = await activateTransition(db, await proposeTransition(db, { ...draftFromGoals(await db.fitGoals.toArray()) }), "2026-12-05");
    expect(p1.status).toBe("active");
    expect(p1.mealPlanVersionId).toBeTruthy();
    expect((await db.workoutPlanVersions.get(p1.workoutPlanVersionId!))!.days.length).toBe(planDays);
    expect((await db.fitGoals.get("a"))!.phaseId).toBe(p1.id);

    const p2 = await activateTransition(db, await proposeTransition(db, { kind: "endurance", primaryGoalId: "b" }), "2026-12-20");
    const phases = await listPhases(db);
    expect(phases.map((x) => x.status)).toEqual(["ended", "active"]);
    expect(phases[0].endDate).toBe("2026-12-19");
    expect((await currentPhase(db))!.id).toBe(p2.id);
    expect(await db.planVersions.count()).toBe(2);
    expect(await db.workoutPlanVersions.count()).toBe(2);
    // history untouched and attached to its phase by date
    expect(await db.weights.get("w1")).toBeTruthy();
    expect(phaseForDate(phases, "2026-12-10")!.id).toBe(p1.id);
    expect(phaseForDate(phases, "2026-12-21")!.id).toBe(p2.id);
    expect(phaseForDate(phases, "2026-11-01")).toBeNull();
    // dashboard follows the phase's goal
    expect(await phasePrimaryKind(db)).toBe("endurance");
    const tl = await timeline(db, "2026-12-21");
    expect(tl).toHaveLength(2);
    expect(tl[0].weightChangeKg).toBeNull(); // one weigh-in only: no invented change
  });
  it("transition is atomic: a failure rolls everything back", async () => {
    const db = await freshDB();
    const p = await proposeTransition(db, { kind: "wellness", primaryGoalId: null });
    const bad = { ...p, draft: { ...p.draft, kind: "nonsense" as never } };
    await expect(activateTransition(db, bad, "2026-12-05")).rejects.toBeTruthy();
    expect(await db.fitPhases.count()).toBe(0);
    expect(await db.planVersions.count()).toBe(0);
  });
});

describe("achievements reward sustainable habits", () => {
  it("nothing is earned for a new empty profile", async () => {
    const db = await freshDB();
    expect((await earnedIds(db, "2026-12-16")).size).toBe(0);
  });
  it("catalogue has no reward for speed, extra volume or restriction", () => {
    const text = ACHIEVEMENTS.map((a) => `${a.id} ${a.title} ${a.body}`.toLowerCase()).join(" ");
    for (const bad of ["fast", "quick", "lose", "burn", "extra", "fewer calories", "skip"]) expect(text).not.toMatch(new RegExp(`\\b${bad}\\b`));
  });
  it("weight milestones are not earned by rapid gain, or for non-weight goals", async () => {
    const db = await freshDB();
    const prof = (await db.profile.get("me"))!;
    const today = "2026-12-16";
    await db.profile.put({ ...prof, startDate: "2026-12-09", startWeightKg: 59.5 });
    for (let i = 0; i < 4; i++) await db.weights.put({ id: `w${i}`, date: `2026-12-1${3 + i}`, time: "07:00", kg: 66, note: "" } as never);
    expect((await earnedIds(db, today)).has("weight_milestone_1")).toBe(false); // 6 kg in a week
    // slow gain over a long period is rewarded for a weight-gain goal
    await db.profile.put({ ...prof, startDate: "2026-01-01", startWeightKg: 59.5 });
    expect((await earnedIds(db, today)).has("weight_milestone_1")).toBe(true);
    // but not when the goal is endurance
    await db.fitGoals.put(goal("e", "endurance"));
    expect((await earnedIds(db, today)).has("weight_milestone_1")).toBe(false);
  });
  it("steady habits are earned from real logs", async () => {
    const db = await freshDB();
    const today = "2026-12-16";
    const t = (await db.targets.toArray())[0];
    for (let i = 0; i < 6; i++) {
      const d = `2026-12-${String(16 - i).padStart(2, "0")}`;
      await db.water.put({ id: `wa${i}`, date: d, time: "10:00", ml: t.waterMl } as never);
      await db.sleep.put({ id: `sl${i}`, date: d, bedtime: "22:00", wake: "06:00", minutes: 480, quality: 3, note: "" } as never);
    }
    const e = await earnedIds(db, today);
    expect(e.has("hydration_week")).toBe(true);
    expect(e.has("sleep_week")).toBe(true);
    expect(e.has("balanced_week")).toBe(false); // no food logged: never earned by missing data
  });
});
