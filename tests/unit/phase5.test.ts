import { describe, expect, it } from "vitest";
import { cookingActivityProps, soonestTimer, workoutActivityProps } from "@/core/liveActivityData";
import { correctedReps, FORM_EXERCISES, KEY_LANDMARKS, poseConfidence } from "@/core/formAssistant";
import type { WorkoutSession } from "@/core/types";

const se = (name: string, status: "pending" | "done", sets = 3) => ({ exerciseId: name.toLowerCase(), name, sets, beginnerSets: 2, min: 8, max: 12, restSec: 90, measure: "reps" as const, perSide: false, block: "main" as const, status });
const session = { id: "s1", date: "2026-12-16", type: "strength", title: "Full body A", startedAt: 1_000_000, endedAt: null, status: "in_progress", beginner: false, notes: "",
  exercises: [se("Squat", "done"), se("Row", "pending"), se("Press", "pending")] } as unknown as WorkoutSession;

describe("Live Activity content", () => {
  it("shows the current exercise, set, target, next exercise and progress", () => {
    const sets = [{ exerciseId: "row" }] as never;
    const p = workoutActivityProps(session, sets, null, 2_000_000);
    expect(p).toMatchObject({ exercise: "Row", setLabel: "Set 2 of 3", target: "8–12 reps", next: "Press", doneCount: 1, total: 3, restEndsAt: 0, startedAt: 1_000_000 });
  });
  it("shows a rest countdown only while rest is running", () => {
    const rest = { endsAt: 2_090_000, startedAt: 2_000_000, exercise: "Row" };
    expect(workoutActivityProps(session, [], rest, 2_050_000)).toMatchObject({ restEndsAt: 2_090_000, restStartedAt: 2_000_000, exercise: "Rest, then Row" });
    expect(workoutActivityProps(session, [], rest, 2_100_000).restEndsAt).toBe(0);
  });
  it("cooking: current and next step, soonest running timer", () => {
    const r = { name: "Idli", steps: ["Soak", "Grind", "Steam"] };
    const timers = [{ label: "B", endsAt: 5000, totalMs: 4000 }, { label: "A", endsAt: 3000, totalMs: 2000 }, { label: "P", endsAt: null, totalMs: 1 }];
    const t = soonestTimer(timers, 1000);
    expect(t?.label).toBe("A");
    expect(cookingActivityProps(r, 1, t, 1000)).toMatchObject({ stepNo: 2, steps: 3, step: "Grind", next: "Steam", timerLabel: "A", timerEndsAt: 3000, timerStartedAt: 1000 });
    expect(cookingActivityProps(r, 3, null)).toMatchObject({ step: "Done cooking", next: "", timerEndsAt: 0 });
  });
});

describe("form assistant helpers", () => {
  it("covers the six requested exercises", () => {
    expect(FORM_EXERCISES.map((e) => e.key)).toEqual(["squat", "pushup", "curl", "press", "row", "rdl"]);
  });
  it("rates confidence from the visibility of the joints that matter", () => {
    const lms = (v: number) => Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: v }));
    expect(poseConfidence(null, "squat").level).toBe("none");
    expect(poseConfidence(lms(0.9), "squat").level).toBe("high");
    expect(poseConfidence(lms(0.6), "squat").level).toBe("medium");
    expect(poseConfidence(lms(0.3), "squat").level).toBe("low");
    const partial = lms(0.95);
    for (const i of KEY_LANDMARKS.squat.slice(0, 3)) partial[i].visibility = 0; // one leg hidden
    expect(poseConfidence(partial, "squat").level).toBe("low");
  });
  it("applies manual corrections and never goes below zero", () => {
    expect(correctedReps(10, -2)).toBe(8);
    expect(correctedReps(1, -5)).toBe(0);
  });
});
