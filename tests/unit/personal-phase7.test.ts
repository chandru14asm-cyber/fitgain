import { describe, expect, it } from "vitest";
import { freshDB } from "./helpers";
import { openFitGainDB } from "@/core/db";
import { ensureSeeded } from "@/core/seed";
import { nodeDriver } from "../nodeDriver";
import { addDays, rangeKeys, uid } from "@/core/time";
import { completeMeal, getDayMeals, materializeDay } from "@/core/mealLog";
import { loadRange } from "@/core/dayData";
import { evaluate, ideasFor } from "@/core/recommendations";
import { focusFrom, loadGoalFocus, LEGACY_FOCUS } from "@/core/personal/goalFocus";
import { applyPreset, saveDietSettings } from "@/core/diet/engine";
import { ask, confirmEntry, parseCommand, undoEntry } from "@/core/ask";
import { getPersonalization, savePersonalization } from "@/core/personal/store";
import { loadGrocery } from "@/core/groceryActions";
import type { FitGoal } from "@/core/personal/types";

const MON = "2026-11-02";
const wt = (date: string, kg: number) => ({ id: uid("w"), date, time: "07:00", kg, note: "" });
const goal = (kind: FitGoal["kind"], role: FitGoal["role"] = "primary"): FitGoal => ({ id: uid("fg"), kind, role, priority: 1, customName: "", startingCondition: "", desiredOutcome: "", trackingGoalId: null, startDate: MON, reviewDate: null, status: "active", replacedBy: null, phaseId: null, history: [], createdAt: 0 });

async function neutralDB() {
  const db = await openFitGainDB(nodeDriver());
  await ensureSeeded(db, "neutral");
  return db;
}

/** three weeks of flat weight with every planned meal eaten */
async function flatWeeks(db: Awaited<ReturnType<typeof freshDB>>, today: string) {
  for (const d of rangeKeys(MON, addDays(today, -1))) {
    await db.weights.add(wt(d, 60));
    await materializeDay(db, d);
    for (const m of await getDayMeals(db, d)) await completeMeal(db, m.id);
  }
}

describe("goal focus", () => {
  it("reads goals, falls back to the original profile text, or none", () => {
    expect(focusFrom([goal("weight_management")]).weight).toBe("loss");
    expect(focusFrom([goal("endurance"), goal("maintenance", "secondary")])).toMatchObject({ primary: "endurance", weight: "maintain", endurance: true });
    expect(focusFrom([], { primaryGoal: "Healthy weight gain", secondaryGoal: "Muscle development" })).toMatchObject({ weight: "gain", source: "legacy", strength: true });
    expect(focusFrom([], { primaryGoal: "", secondaryGoal: "" })).toMatchObject({ weight: null, source: "none", primary: null });
  });
  it("the original user keeps weight-gain behaviour; a new profile has no goal", async () => {
    expect((await loadGoalFocus(await freshDB())).weight).toBe("gain");
    expect((await loadGoalFocus(await neutralDB())).weight).toBeNull();
  });
});

describe("recommendations follow the goal", () => {
  it("a flat weight is not a problem for a maintenance goal", async () => {
    const db = await freshDB();
    const today = addDays(MON, 21);
    await flatWeeks(db, today);
    await db.fitGoals.put(goal("maintenance"));
    const recs = evaluate(await loadRange(db, addDays(today, -28), today), today);
    expect(recs.some((r) => r.ruleId.startsWith("plateau") || r.ruleId === "gain_fast")).toBe(false);
  });
  it("still suggests +200 kcal on a plateau when weight gain is the goal", async () => {
    const db = await freshDB();
    const today = addDays(MON, 21);
    await flatWeeks(db, today);
    await db.fitGoals.put(goal("healthy_weight_gain"));
    const recs = evaluate(await loadRange(db, addDays(today, -28), today), today);
    expect(recs.find((r) => r.ruleId === "plateau_increase")).toBeTruthy();
  });
  it("food ideas never name foods the diet or allergies exclude", async () => {
    const db = await freshDB();
    await applyPreset(db, "vegan");
    const s = (await db.dietSettings.get("diet"))!;
    await saveDietSettings(db, { ...s, allergies: ["peanut"] });
    const f = await loadGoalFocus(db);
    const all = [...ideasFor(f).additions, ...ideasFor(f).protein].join(" ");
    expect(all).not.toMatch(/egg|milk|curd|paneer|ghee|peanut/i);
    expect(ideasFor(f).protein.length).toBeGreaterThan(0);
  });
  it("missing workout logs are not reported as missed sessions", async () => {
    const db = await freshDB();
    const today = addDays(MON, 21);
    await flatWeeks(db, today); // food logged, no workouts logged at all
    const recs = evaluate(await loadRange(db, addDays(today, -28), today), today);
    expect(recs.find((r) => r.ruleId === "workouts_low")).toBeUndefined();
  });
  it("weight management: quick loss gets a caution, not praise", async () => {
    const db = await freshDB();
    await db.fitGoals.put(goal("weight_management"));
    const today = addDays(MON, 21);
    for (const [i, d] of rangeKeys(MON, addDays(today, -1)).entries()) await db.weights.add(wt(d, 80 - i * 0.2));
    const recs = evaluate(await loadRange(db, addDays(today, -28), today), today);
    expect(recs.find((r) => r.ruleId === "loss_fast")?.severity).toBe("health");
    expect(recs.find((r) => r.ruleId === "weight_loss")).toBeUndefined();
  });
});

describe("reminders for a new profile", () => {
  it("plain meal names, and no weigh-in reminder unless they choose it", async () => {
    const db = await neutralDB();
    const rs = await db.reminders.toArray();
    expect(rs.find((r) => r.id === "rem_morning")?.label).toBe("Early morning");
    expect(rs.find((r) => r.kind === "weight")?.enabled).toBe(false);
    const owner = await freshDB();
    expect((await owner.reminders.get("rem_morning"))?.label).toBe("Morning banana & milk");
    expect((await owner.reminders.get("rem_weight"))?.enabled).toBe(true);
  });
});

describe("Ask FitGain about the person", () => {
  it("parses goal, place and review questions", () => {
    expect(parseCommand("Change my goal to strength", MON).intent).toBe("me_goal_change");
    expect(parseCommand("I joined a gym", MON)).toMatchObject({ intent: "me_location", args: { location: "gym" } });
    expect(parseCommand("Review my progress over the last month", MON)).toMatchObject({ intent: "me_review", args: { days: 30 } });
    expect(parseCommand("What are my goals?", MON).intent).toBe("me_goals");
  });
  it("changes the main goal only after confirmation, keeps the old one as replaced, and can undo", async () => {
    const db = await freshDB();
    const old = goal("healthy_weight_gain");
    await db.fitGoals.put(old);
    const e = await ask(db, "change my goal to strength");
    expect(e.proposal?.action).toBe("me_goal_change");
    expect((await db.fitGoals.get(old.id))?.status).toBe("active"); // nothing changed yet
    const applied = await confirmEntry(db, e.id);
    const active = (await db.fitGoals.toArray()).filter((g) => g.status === "active");
    expect(active.map((g) => g.kind)).toEqual(["strength"]);
    expect((await db.fitGoals.get(old.id))?.status).toBe("replaced");
    await undoEntry(db, applied.id);
    expect((await db.fitGoals.toArray()).filter((g) => g.status === "active").map((g) => g.kind)).toEqual(["healthy_weight_gain"]);
  });
  it("refuses a weight-loss goal for someone below a healthy weight", async () => {
    const db = await freshDB(); // 185 cm
    await db.weights.add(wt("2026-12-10", 58)); // BMI ≈ 16.9
    const e = await ask(db, "change my goal to weight loss");
    expect(e.proposal).toBeNull();
    expect(e.answer).toMatch(/can't set that goal.*underweight range/);
  });
  it("sets the training place on confirmation and can undo", async () => {
    const db = await freshDB();
    const e = await ask(db, "I joined a gym");
    const applied = await confirmEntry(db, e.id);
    expect((await getPersonalization(db)).workout.location).toBe("gym");
    await undoEntry(db, applied.id);
    expect((await db.personalization.get("me"))?.workout.location ?? null).toBeNull();
  });
  it("a review counts only what was logged", async () => {
    const db = await freshDB();
    const e = await ask(db, "review my progress over the last month");
    expect(e.answer).toMatch(/food logged on 0 days/);
    expect(e.reasoning.join(" ")).toMatch(/unknown, not a missed day/);
  });
});

describe("grocery for a household", () => {
  it("scales quantities by household servings", async () => {
    const db = await freshDB();
    const today = "2026-12-21";
    const one = await loadGrocery(db, "week", today, false);
    await savePersonalization(db, { food: { ...(await getPersonalization(db)).food, householdServings: 2 } });
    const two = await loadGrocery(db, "week", today, false);
    const rice1 = one.rows.find((r) => r.foodId === "rice_raw")!;
    const rice2 = two.rows.find((r) => r.foodId === "rice_raw")!;
    expect(rice2.required).toBeGreaterThan(rice1.required * 1.8);
    expect(two.servings).toBe(2);
  });
});

it("LEGACY_FOCUS keeps the original behaviour for callers without data", () => {
  expect(LEGACY_FOCUS.weight).toBe("gain");
});
