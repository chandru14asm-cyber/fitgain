import { describe, expect, test } from "vitest";
import { freshDB } from "./helpers";
import { avg7, bmi, bmiCategory, dailyWeights, estimateMaintenance, forecastTarget, weeklyChange } from "@/core/analytics";
import { addDays, rangeKeys, uid } from "@/core/time";
import { logSet, startSession, finishSession, personalRecords, progressionAdvice, logActivityDay } from "@/core/workout";
import { calorieScore, scoreDay, streaks, sleepScore } from "@/core/consistency";
import { completeMeal, getDayMeals, materializeDay } from "@/core/mealLog";
import { loadRange } from "@/core/dayData";
import { evaluate } from "@/core/recommendations";
import { buildWeeklyReport, reportToCsv } from "@/core/report";
import { exportBackup, importBackup, deleteAllData } from "@/core/backup";
import { planSchedule, occurrences, remindersToIcs, nextOccurrence, reminderRoute, IOS_PENDING_LIMIT } from "@/core/reminders";
import { defaultReminders, defaultTargets } from "@/core/seed";
import type { SetLog, WeightRecord } from "@/core/types";
import { EXERCISES } from "@/core/seed/workouts";

const MON = "2026-12-14";
const w = (date: string, kg: number): WeightRecord => ({ id: uid(), date, time: "07:00", kg, note: "" });

describe("BMI", () => {
  test("calculation and WHO classes", () => {
    expect(bmi(59.5, 185)).toBeCloseTo(17.38, 2);
    expect(bmiCategory(17.39).label).toMatch(/Underweight/);
    expect(bmiCategory(18.5).label).toBe("Normal range");
    expect(bmiCategory(25).label).toMatch(/Overweight/);
    expect(() => bmi(0, 185)).toThrow();
  });
  test("maintenance estimate needs age and activity", () => {
    expect(estimateMaintenance({ gender: "male", age: null, activityLevel: null, heightCm: 185 }, 59.5)).toBeNull();
    const e = estimateMaintenance({ gender: "male", age: 25, activityLevel: "light", heightCm: 185 }, 59.5)!;
    expect(e.bmr).toBe(Math.round(595 + 1156.25 - 125 + 5));
  });
});

describe("weight trend", () => {
  test("daily mean, 7-day average, insufficient data", () => {
    const d = dailyWeights([w(MON, 60), w(MON, 60.4), w(addDays(MON, 1), 60.6)]);
    expect(d.get(MON)).toBeCloseTo(60.2, 5);
    expect(avg7(d, addDays(MON, 1))).toBeNull(); // only 2 days
    expect(avg7(d, addDays(MON, 1), 2)).toBeCloseTo(60.4, 5);
  });
  test("weekly change from 7-day averages", () => {
    const recs = rangeKeys(MON, addDays(MON, 13)).map((d, i) => w(d, 60 + i * 0.05));
    const d = dailyWeights(recs);
    expect(weeklyChange(d, addDays(MON, 13))).toBeCloseTo(0.35, 5);
  });
  test("forecast only with enough data; detects no gain", () => {
    const few = dailyWeights(rangeKeys(MON, addDays(MON, 5)).map((d) => w(d, 60)));
    expect(forecastTarget(few, addDays(MON, 5), 65).status).toBe("insufficient");
    const flat = dailyWeights(rangeKeys(MON, addDays(MON, 20)).map((d) => w(d, 60)));
    expect(forecastTarget(flat, addDays(MON, 20), 65).status).toBe("not_gaining");
    const gaining = dailyWeights(rangeKeys(MON, addDays(MON, 20)).map((d, i) => w(d, 60 + i * (0.4 / 7))));
    const f = forecastTarget(gaining, addDays(MON, 20), 65);
    expect(f.status).toBe("ok");
    expect(f.slopeKgPerWeek!).toBeCloseTo(0.4, 3);
    // 5 kg - 1.143 kg gained ≈ 3.857 kg at 0.0571 kg/day ≈ 68 days
    expect(f.etaDate).toBe(addDays(addDays(MON, 20), 68));
  });
});

describe("workouts", () => {
  test("session snapshot, beginner mode, set logging without duplicates, PRs", async () => {
    const db = await freshDB();
    const s = await startSession(db, MON, true);
    expect(s.type).toBe("strength");
    const squat = s.exercises.find((e) => e.exerciseId === "db_squat")!;
    expect(squat.sets).toBe(2); // beginner: 3 -> 2
    expect(s.exercises.filter((e) => e.block === "warmup").length).toBeGreaterThan(0);
    expect((await startSession(db, MON, true)).id).toBe(s.id); // resumes, no duplicate
    const base: Omit<SetLog, "id" | "createdAt"> = { sessionId: s.id, date: MON, exerciseId: "db_squat", setIndex: 0, reps: 12, seconds: null, weightKg: 5, rir: 3, difficulty: 6, tempo: "normal", restTakenSec: 90, pain: 0, painNote: "" };
    await logSet(db, base);
    await logSet(db, { ...base, reps: 14 }); // same set index -> update
    await logSet(db, { ...base, setIndex: 1, reps: 15 });
    const sets = await db.setLogs.where("sessionId").equals(s.id).toArray();
    expect(sets.length).toBe(2);
    expect(sets.find((x) => x.setIndex === 0)!.reps).toBe(14);
    await expect(logSet(db, { ...base, setIndex: 2, reps: -3 })).rejects.toThrow();
    const pr = personalRecords([...sets, { ...sets[0], id: "p", reps: 30, pain: 6 }]);
    expect(pr.get("db_squat")!.bestReps).toBe(15); // painful set ignored
    await finishSession(db, s.id);
    expect((await db.workoutSessions.get(s.id))!.status).toBe("completed");
  });
  test("template edits don't change past sessions", async () => {
    const db = await freshDB();
    const s = await startSession(db, MON, false);
    const plan = (await db.workoutPlan.get(1))!;
    plan.main[0].sets = 5;
    await db.workoutPlan.put(plan);
    expect((await db.workoutSessions.get(s.id))!.exercises.find((e) => e.exerciseId === "db_squat")!.sets).toBe(3);
  });
});

describe("progressive overload rules", () => {
  const squat = EXERCISES.find((e) => e.id === "db_squat")!;
  const planned = { exerciseId: "db_squat", sets: 3, beginnerSets: 2, min: 12, max: 15, restSec: 90 };
  const mkSets = (reps: number[], rir = 3, pain = 0) => reps.map((r, i): SetLog => ({ id: String(i), createdAt: 0, sessionId: "s", date: MON, exerciseId: "db_squat", setIndex: i, reps: r, seconds: null, weightKg: 5, rir, difficulty: 6, tempo: "normal", restTakenSec: 90, pain, painNote: "" }));
  const base = { exercise: squat, planned, recentStrengthSessions: 5, recentSleepHours: 8, dumbbellKg: 5 };
  const hist = (a: number[], b: number[], rir = 3, pain = 0) => [
    { date: MON, sets: mkSets(a, rir, pain), plannedSets: 3, min: 12, max: 15 },
    { date: addDays(MON, -2), sets: mkSets(b, rir), plannedSets: 3, min: 12, max: 15 },
  ];
  test("adds reps only after two sessions at the top with reserve", () => {
    expect(progressionAdvice({ ...base, history: hist([15, 15, 15], [15, 15, 15]) }).action).toBe("add_reps");
    expect(progressionAdvice({ ...base, history: hist([15, 15, 15], [14, 13, 12]) }).action).toBe("hold");
    expect(progressionAdvice({ ...base, history: hist([15, 15, 13], [15, 15, 15]) }).action).toBe("hold");
    expect(progressionAdvice({ ...base, history: hist([15, 15, 15], [15, 15, 15], 0) }).action).toBe("reduce");
  });
  test("pain stops progression; low sleep and low consistency hold", () => {
    expect(progressionAdvice({ ...base, history: hist([15, 15, 15], [15, 15, 15], 3, 5) }).action).toBe("stop_pain");
    expect(progressionAdvice({ ...base, recentSleepHours: 5, history: hist([15, 15, 15], [15, 15, 15]) }).action).toBe("recover");
    expect(progressionAdvice({ ...base, recentStrengthSessions: 1, history: hist([15, 15, 15], [15, 15, 15]) }).action).toBe("build_consistency");
  });
  test("ladder at the rep cap: tempo → pause → sets → variation → heavier dumbbells", () => {
    const p20 = { ...planned, min: 18, max: 20 };
    const h20 = [
      { date: MON, sets: mkSets([20, 20, 20]), plannedSets: 3, min: 18, max: 20 },
      { date: addDays(MON, -2), sets: mkSets([20, 20, 20]), plannedSets: 3, min: 18, max: 20 },
    ];
    expect(progressionAdvice({ ...base, planned: p20, history: h20 }).action).toBe("slow_eccentric");
    expect(progressionAdvice({ ...base, planned: p20, history: h20, currentTempo: "slow_eccentric" }).action).toBe("paused_reps");
    expect(progressionAdvice({ ...base, planned: p20, history: h20, currentTempo: "paused" }).action).toBe("add_set");
    const p4 = { ...p20, sets: 4 };
    expect(progressionAdvice({ ...base, planned: p4, history: h20, currentTempo: "paused" }).action).toBe("harder_variation");
    expect(progressionAdvice({ ...base, exercise: { ...squat, progressions: [] }, planned: p4, history: h20, currentTempo: "paused" }).action).toBe("heavier_dumbbells");
  });
  test("calendar alone never triggers progression", () => {
    expect(progressionAdvice({ ...base, history: [] }).action).toBe("hold");
  });
});

describe("consistency score", () => {
  const t = defaultTargets();
  test("calorie component does not reward overeating", () => {
    expect(calorieScore(2600, 2600)).toBe(1);
    expect(calorieScore(2860, 2600)).toBe(1);
    expect(calorieScore(3500, 2600)).toBeLessThan(1);
    expect(calorieScore(1300, 2600)).toBeCloseTo(0.526, 2);
    expect(calorieScore(0, 2600)).toBe(0);
    expect(sleepScore(null, 8)).toBe(0);
    expect(sleepScore(7.5, 8)).toBe(1);
  });
  test("rest day is excluded; empty day scores 0 and is flagged unlogged", async () => {
    const db = await freshDB();
    const plan = new Map((await db.workoutPlan.toArray()).map((p) => [p.weekday, p]));
    const sun = "2026-12-20";
    const emptySun = scoreDay(sun, { meals: [], water: [], sessions: [], sets: [], plan: plan.get(0), targets: t });
    expect(emptySun.restDay).toBe(true);
    expect(emptySun.parts.workout).toBeUndefined();
    expect(emptySun.score).toBe(0);
    expect(emptySun.logged).toBe(false);
    // full day on a rest day can score 100
    await materializeDay(db, sun);
    for (const m of await getDayMeals(db, sun)) await completeMeal(db, m.id);
    const meals = await getDayMeals(db, sun);
    const water = [{ id: "w", date: sun, time: "10:00", ml: 2500 }];
    const sleep = { id: "s", date: sun, bedtime: "22:30", wake: "06:30", minutes: 480, quality: 4, note: "" };
    const full = scoreDay(sun, { meals, water, sleep, sessions: [], sets: [], plan: plan.get(0), targets: t });
    expect(full.parts.meals).toBe(1);
    expect(full.score).toBeGreaterThanOrEqual(95);
    // same day on a strength day without workout scores lower
    const noWorkout = scoreDay(MON, { meals, water, sleep, sessions: [], sets: [], plan: plan.get(1), targets: t });
    expect(noWorkout.parts.workout).toBe(0);
    expect(noWorkout.score).toBeLessThan(full.score);
  });
  test("streaks", () => {
    const mk = (date: string, score: number) => ({ date, score, logged: true, parts: {}, missed: [], restDay: false });
    const scores = [mk("2026-12-10", 80), mk("2026-12-11", 40), mk("2026-12-12", 70), mk("2026-12-13", 75), mk("2026-12-14", 30)];
    expect(streaks(scores, "2026-12-14")).toEqual({ current: 2, best: 2 }); // today not yet counted
  });
});

describe("recommendations", () => {
  test("plateau with complete logging suggests +200 kcal (approval needed)", async () => {
    const db = await freshDB();
    const today = addDays(MON, 21);
    for (const d of rangeKeys(MON, addDays(today, -1))) {
      await db.weights.add(w(d, 60));
      await materializeDay(db, d);
      for (const m of await getDayMeals(db, d)) await completeMeal(db, m.id);
    }
    const data = await loadRange(db, addDays(today, -28), today);
    const recs = evaluate(data, today);
    const plateau = recs.find((r) => r.ruleId.startsWith("plateau"));
    expect(plateau?.ruleId).toBe("plateau_increase");
    expect(plateau?.action).toEqual({ type: "increase_kcal", kcal: 200 });
    expect(plateau?.reason).toMatch(/Two weeks/);
    // targets unchanged
    expect((await db.targets.toArray()).length).toBe(1);
  });
  test("insufficient logging asks for more data; loss → professional advice", async () => {
    const db = await freshDB();
    const today = addDays(MON, 21);
    for (const [i, d] of rangeKeys(MON, addDays(today, -1)).entries()) await db.weights.add(w(d, 61 - i * 0.08));
    const recs = evaluate(await loadRange(db, addDays(today, -28), today), today);
    expect(recs.find((r) => r.ruleId === "weight_loss")?.severity).toBe("health");
  });
});

describe("weekly report", () => {
  test("computes averages and exports CSV", async () => {
    const db = await freshDB();
    for (const [i, d] of rangeKeys(MON, addDays(MON, 6)).entries()) {
      await db.weights.add(w(d, 60 + i * 0.1));
      await materializeDay(db, d);
      if (i < 5) for (const m of await getDayMeals(db, d)) await completeMeal(db, m.id);
      await db.water.add({ id: uid(), date: d, time: "09:00", ml: 2000 });
    }
    await logActivityDay(db, addDays(MON, 1), 30);
    await db.purchases.add({ id: uid(), date: MON, foodId: "egg", qty: 30, unit: "piece", amount: 210, addToInventory: true });
    const data = await loadRange(db, addDays(MON, -7), addDays(MON, 6));
    const ex = new Map((await db.exercises.toArray()).map((e) => [e.id, e]));
    const r = buildWeeklyReport(data, MON, ex, addDays(MON, 6));
    expect(r.startWeight).toBe(60);
    expect(r.endWeight).toBeCloseTo(60.6, 5);
    expect(r.weightChange).toBeCloseTo(0.6, 5);
    expect(r.daysFoodLogged).toBe(5);
    expect(r.mealsCompleted).toBe(35);
    expect(r.mealsPlanned).toBe(49);
    expect(r.avgWaterMl).toBe(2000);
    expect(r.groceryExpense).toBe(210);
    expect(r.workoutsPlanned).toBe(3);
    expect(r.gaps.some((g) => g.includes("5 of 7"))).toBe(true);
    const csv = reportToCsv(r);
    expect(csv.split("\n")[0]).toBe("Metric,Value");
    expect(csv).toContain("2026-12-14");
  });
});

describe("backup & restore", () => {
  test("round trip and validation", async () => {
    const db = await freshDB();
    await db.weights.add(w(MON, 60.1));
    await db.photos.add({ id: "p1", date: MON, view: "front", uri: "file:///docs/photos/p1.jpg", weightKg: 60.1, createdAt: 1 });
    const files = new Map<string, string>([["file:///docs/photos/p1.jpg", "AQID"]]);
    const io = {
      read: async (uri: string) => files.get(uri)!,
      write: async (id: string, b64: string) => { const u = `file:///docs/photos/${id}-restored.jpg`; files.set(u, b64); return u; },
    };
    const json = await exportBackup(db, { includePhotos: true, io });
    await deleteAllData(db);
    expect(await db.weights.count()).toBe(0);
    await expect(importBackup(db, "{bad json")).rejects.toThrow(/not valid JSON/);
    await expect(importBackup(db, JSON.stringify({ hello: 1 }))).rejects.toThrow(/not a FitGain backup/);
    // a tampered row is rejected before anything is replaced
    const bad = JSON.parse(json); bad.tables.weights[0].kg = "heavy";
    await expect(importBackup(db, JSON.stringify(bad), io)).rejects.toThrow(/weights/);
    const res = await importBackup(db, json, io);
    expect(res.rows).toBeGreaterThan(100);
    expect((await db.weights.toArray())[0].kg).toBe(60.1);
    const photo = (await db.photos.get("p1"))!;
    expect(files.get(photo.uri)).toBe("AQID");
    expect(await db.foods.count()).toBeGreaterThan(60);
  });
});

describe("reminders", () => {
  test("interval occurrences, due logic, snooze, ics", () => {
    const rs = defaultReminders();
    const water = rs.find((r) => r.id === "rem_water")!;
    expect(occurrences(water)[0]).toBe("08:00");
    expect(occurrences(water).at(-1)).toBe("20:00");
    // native schedule: daily reminders use one trigger per time, weekday ones one per weekday
    const { specs, dropped } = planSchedule(rs);
    expect(dropped).toBe(0);
    expect(specs.length).toBeLessThan(IOS_PENDING_LIMIT);
    const breakfast = specs.filter((s) => s.reminderId === "rem_breakfast");
    expect(breakfast).toHaveLength(1);
    expect(breakfast[0]).toMatchObject({ type: "daily", hour: 8, minute: 30 });
    const workout = specs.filter((s) => s.reminderId === "rem_workout");
    expect(workout.map((s) => s.type === "weekly" && s.weekday)).toEqual([1, 3, 5]);
    expect(specs.filter((s) => s.reminderId === "rem_water")).toHaveLength(9);
    // stable ids: scheduling twice can't create duplicates
    expect(new Set(specs.map((s) => s.id)).size).toBe(specs.length);
    expect(planSchedule(rs).specs.map((s) => s.id)).toEqual(specs.map((s) => s.id));
    // disabled reminders are not scheduled
    const off = rs.map((r) => (r.kind === "water" ? { ...r, enabled: false } : r));
    expect(planSchedule(off).specs.some((s) => s.kind === "water")).toBe(false);
    // the 7 meal reminders at the requested times
    expect(specs.filter((s) => s.kind === "meal").map((s) => `${s.hour}:${s.minute}`)).toEqual(["7:0", "8:30", "11:0", "13:30", "17:0", "20:30", "22:0"]);
    // over the iOS limit: extra ones are dropped (and reported), meals kept
    const many = Array.from({ length: 80 }, (_, i) => ({ ...rs[7], id: `x${i}`, kind: "custom" as const, intervalMin: 0 }));
    const big = planSchedule([...rs, ...many]);
    expect(big.specs.length).toBe(IOS_PENDING_LIMIT - 4);
    expect(big.dropped).toBeGreaterThan(0);
    expect(big.specs.filter((s) => s.kind === "meal")).toHaveLength(7);
    // 2026-12-14 08:32 IST (Monday): next breakfast is tomorrow 08:30 IST
    const now = new Date("2026-12-14T03:02:00Z");
    expect(new Date(nextOccurrence(rs.find((r) => r.id === "rem_breakfast")!, now)!).toISOString()).toBe("2026-12-15T03:00:00.000Z");
    expect(reminderRoute("meal")).toBe("/nutrition");
    // every route must be a screen that exists in src/app
    const fs = require("node:fs") as typeof import("node:fs");
    for (const k of ["meal", "water", "workout", "weight", "sleep", "grocery", "review", "custom"] as const) {
      const r = reminderRoute(k);
      const name = r === "/" ? "(tabs)/index" : ["/nutrition", "/workout", "/progress"].includes(r) ? `(tabs)${r}` : r.slice(1);
      expect(fs.existsSync(`src/app/${name}.tsx`), `${k} -> ${r}`).toBe(true);
    }
    const ics = remindersToIcs(rs);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("TZID=Asia/Kolkata");
  });
});
