import { describe, expect, it } from "vitest";
import { openFitGainDB } from "@/core/db";
import { ensureSeeded } from "@/core/seed";
import { finishOnboarding, newDraft } from "@/core/personal/onboarding";
import { changedSections, draftFromRecords, saveSection } from "@/core/personal/settings";
import { affectedBy, recordPlanChoice, syncReminderRoutine } from "@/core/personal/impact";
import { nodeDriver } from "../nodeDriver";

const T = "2026-12-16";
async function ready() {
  const db = await openFitGainDB(nodeDriver());
  await ensureSeeded(db, "neutral");
  await finishOnboarding(db, newDraft({ name: "Ravi", ageYears: 30, sex: "male", heightCm: 175, weightKg: 70, activity: "light", location: "home", workoutDays: [1, 3], workoutTime: "18:00", goals: [{ kind: "wellness", role: "primary" }] }), 1, T);
  return db;
}

describe("personalization settings", () => {
  it("round-trips saved answers and detects only the changed section", async () => {
    const db = await ready();
    const a = await draftFromRecords(db);
    expect(a.name).toBe("Ravi");
    expect(a.workoutDays).toEqual([1, 3]);
    const b = { ...a, workoutDays: [1, 3, 5], maxMinutes: 40 };
    expect(changedSections(a, b)).toEqual(["workout"]);
    await saveSection(db, "workout", b);
    expect((await db.personalization.get("me"))?.workout.days).toEqual([1, 3, 5]);
    expect((await draftFromRecords(db)).maxMinutes).toBe(40);
  });
  it("does not change plans, targets or the weight history when a section is saved", async () => {
    const db = await ready();
    const targets = await db.targets.toArray(), weights = await db.weights.toArray(), plan = await db.workoutPlan.toArray();
    const d = await draftFromRecords(db);
    await saveSection(db, "workout", { ...d, workoutDays: [0, 6] });
    await saveSection(db, "personal", { ...d, heightCm: 180 });
    expect(await db.targets.toArray()).toEqual(targets);
    expect(await db.weights.toArray()).toEqual(weights);
    expect(await db.workoutPlan.toArray()).toEqual(plan);
    expect((await db.profile.get("me"))?.heightCm).toBe(180);
  });
  it("reminders only follow the new routine when the person chooses to update", async () => {
    const db = await ready();
    const d = await draftFromRecords(db);
    await saveSection(db, "workout", { ...d, workoutDays: [2, 4], workoutTime: "06:30" });
    expect((await db.reminders.get("rem_workout"))?.days).toEqual([1, 3]);
    expect((await syncReminderRoutine(db)).length).toBe(1);
    expect(await db.reminders.get("rem_workout")).toMatchObject({ days: [2, 4], time: "06:30" });
    expect(await syncReminderRoutine(db)).toEqual([]);
    await recordPlanChoice(db, "workout", "keep", 99);
    expect((await db.meta.get("planChoice:99"))?.value).toMatchObject({ choice: "keep" });
  });
  it("validates and handles health consent", async () => {
    const db = await ready();
    const d = await draftFromRecords(db);
    await expect(saveSection(db, "personal", { ...d, ageYears: 8 })).rejects.toThrow(/age/i);
    await saveSection(db, "health", { ...d, healthConsent: true, pregnancy: "postpartum", conditions: "asthma" }, 5);
    let per = (await db.personalization.get("me"))!;
    expect(per.health).toMatchObject({ consentAt: 5, pregnancy: "postpartum", conditions: ["asthma"] });
    expect(per.manualTargets).toBe(true);
    await saveSection(db, "health", { ...d, healthConsent: false });
    per = (await db.personalization.get("me"))!;
    expect(per.health.consentAt).toBeNull();
    expect(per.health.conditions).toEqual([]);
  });
  it("lists affected modules per area, none for units", () => {
    expect(affectedBy("units")).toEqual([]);
    expect(affectedBy("goals").map((x) => x.id)).toContain("workoutPlan");
    expect(affectedBy("diet").some((x) => x.id === "targets")).toBe(false);
  });
});
