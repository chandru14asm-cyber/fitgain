import { describe, expect, it } from "vitest";
import { freshDB } from "./helpers";
import { layoutFor, moveWidget, resetDashboard, resolveDashboard, setHideSensitive, setWidgetVisible, visibleWidgets, WIDGET_INFO, GROUP_LAYOUT, GOAL_GROUP } from "@/core/personal/dashboard";
import { WIDGET_KEYS, FITNESS_GOALS, type FitGoal } from "@/core/personal/types";
import { computeMetrics, metricKeysFor, layoutKind, weightGainFocus } from "@/core/personal/metrics";
import { loadGoalFocus } from "@/core/personal/goalFocus";

const goal = (kind: FitGoal["kind"], role: FitGoal["role"] = "primary", status: FitGoal["status"] = "active"): FitGoal => ({
  id: `g_${kind}`, kind, role, priority: 1, customName: "", startingCondition: "", desiredOutcome: "", trackingGoalId: null,
  startDate: "2026-12-01", reviewDate: null, status, replacedBy: null, phaseId: null, history: [], createdAt: 1,
});

describe("goal-specific dashboard", () => {
  it("every goal kind has a layout and every widget key has info", () => {
    for (const g of FITNESS_GOALS) expect(GROUP_LAYOUT[GOAL_GROUP[g]].length).toBeGreaterThan(3);
    for (const k of WIDGET_KEYS) expect(WIDGET_INFO[k].title).toBeTruthy();
  });
  it("different goals get different widget sets, and weight is not in endurance or wellness", () => {
    const vis = (k: Parameters<typeof layoutFor>[0]) => layoutFor(k).filter((w) => w.visible).map((w) => w.key);
    expect(vis("healthy_weight_gain")[0]).toBe("weight_trend");
    expect(vis("muscle")).toContain("workout_volume");
    expect(vis("muscle")).not.toContain("weight_trend");
    expect(vis("endurance")).toContain("distance");
    expect(vis("endurance")).not.toContain("weight_trend");
    expect(vis("wellness")).not.toContain("weight_trend");
    expect(vis("wellness")).toContain("mobility");
    // no goals: the layout from before 2.0
    expect(vis(null)).toEqual(["weight_trend", "nutrition_today", "meal_adherence", "next_workout", "sleep", "hydration", "habits"]);
    // each layout lists every key exactly once
    for (const k of [null, "muscle", "sleep"] as const) expect(new Set(layoutFor(k).map((w) => w.key)).size).toBe(WIDGET_KEYS.length);
  });
  it("add, remove, reorder, hide sensitive and reset", async () => {
    const db = await freshDB();
    let d = await resolveDashboard(db, "endurance");
    expect(d.followsGoal).toBe(true);
    const before = visibleWidgets(d);
    await setWidgetVisible(db, "endurance", "weight_trend", true);
    d = await resolveDashboard(db, "endurance");
    expect(d.followsGoal).toBe(false);
    expect(visibleWidgets(d).at(-1)).toBe("weight_trend");
    await moveWidget(db, "endurance", "weight_trend", -1);
    d = await resolveDashboard(db, "endurance");
    expect(visibleWidgets(d).at(-2)).toBe("weight_trend");
    await moveWidget(db, "endurance", before[0], -1); // already first: no change
    expect(visibleWidgets(await resolveDashboard(db, "endurance"))[0]).toBe(before[0]);
    await setWidgetVisible(db, "endurance", before[1], false);
    expect(visibleWidgets(await resolveDashboard(db, "endurance"))).not.toContain(before[1]);
    await setHideSensitive(db, "endurance", true);
    expect(visibleWidgets(await resolveDashboard(db, "endurance"))).not.toContain("weight_trend");
    // edited layout does not follow a goal change
    expect(visibleWidgets(await resolveDashboard(db, "muscle"))).not.toContain("workout_volume");
    await resetDashboard(db, "muscle");
    d = await resolveDashboard(db, "muscle");
    expect(d.followsGoal).toBe(true);
    expect(d.hideSensitive).toBe(true);
    expect(visibleWidgets(d)).toContain("workout_volume");
    expect(visibleWidgets(d)).not.toContain("weight_trend"); // not in muscle layout anyway
    // an unedited layout follows the goal when it changes
    expect(visibleWidgets(await resolveDashboard(db, "wellness"))).toContain("mobility");
  });
  it("dashboards of two profiles are separate files (a fresh profile has its own default)", async () => {
    const a = await freshDB(), b = await freshDB();
    await setWidgetVisible(a, "muscle", "grocery", true);
    expect((await resolveDashboard(b, "muscle")).followsGoal).toBe(true);
  });
});

describe("goal-based progress metrics", () => {
  it("weight gain focus (original user) keeps the weight ladder; wellness goals do not", async () => {
    const db = await freshDB();
    expect(weightGainFocus(await loadGoalFocus(db))).toBe(true); // legacy profile text
    await db.fitGoals.put(goal("endurance"));
    const f = await loadGoalFocus(db);
    expect(weightGainFocus(f)).toBe(false);
    expect(layoutKind(f)).toBe("endurance");
  });
  it("metric lists differ by goal and never only weight", () => {
    const k = (kinds: FitGoal["kind"][]) => metricKeysFor(kinds.map((x) => goal(x)), true);
    expect(k(["healthy_weight_gain"])[0]).toBe("weight");
    expect(k(["endurance"])).not.toContain("weight");
    expect(k(["wellness"])).not.toContain("weight");
    expect(k(["healthy_weight_gain"]).length).toBeGreaterThan(1);
  });
  it("missing records give 'no data yet', not zero or a judgement", async () => {
    const db = await freshDB();
    const m = await computeMetrics(db, [goal("strength"), goal("sleep", "secondary")], true, "2026-12-16");
    for (const x of m) if (x.key === "sleep" || x.key === "strength") expect(x.value).toBe("no data yet");
  });
  it("measured values come from real logs", async () => {
    const db = await freshDB();
    for (let i = 0; i < 4; i++) await db.sleep.put({ id: `s${i}`, date: `2026-12-1${i}`, bedtime: "22:30", wake: "06:30", minutes: 480, quality: 3, note: "" } as never);
    const m = await computeMetrics(db, [goal("sleep")], true, "2026-12-16");
    const sl = m.find((x) => x.key === "sleep")!;
    expect(sl.value).toBe("8.0 h");
    expect(sl.kind).toBe("measured");
  });
});
