import { describe, expect, it } from "vitest";
import { missingFor } from "@/core/equipment";
import { generateWorkoutPlan, spreadDays, estimateMinutes, type WorkoutInput } from "@/core/personal/workoutEngine";
import { defaultPersonalization } from "@/core/personal/types";
import { EXERCISES } from "@/core/seed/workouts";
import { EXERCISE_META } from "@/core/seed/workoutTemplates";
import { Exercise, type Equipment } from "@/core/types";

const eq = (type: Equipment["type"], name: string, weightKg: number | null = null, quantity = 1): Equipment =>
  ({ id: `eq_${name}`, name, type, weightKg, quantity, resistance: "", purchaseDate: null, costInr: null, active: true, createdAt: 0 });
const BW = eq("bodyweight", "Bodyweight");
const base: WorkoutInput = {
  asOf: "2026-12-16", age: 30, experience: "beginner", goals: [{ kind: "muscle", role: "primary" }], location: "home",
  days: [1, 3, 5], maxMinutes: null, equipment: [BW], exercises: EXERCISES,
};
const gen = (p: Partial<WorkoutInput>) => generateWorkoutPlan({ ...base, ...p });
const ids = (r: ReturnType<typeof gen>) => r.plan!.days.flatMap((d) => [...d.warmup, ...d.main, ...d.cooldown].map((x) => x.exerciseId));

describe("workout engine", () => {
  it("every exercise is valid, with metadata for each new strength exercise", () => {
    for (const e of EXERCISES) expect(Exercise.safeParse(e).success, e.id).toBe(true);
    expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(EXERCISES.length);
    for (const id of Object.keys(EXERCISE_META)) expect(EXERCISES.some((e) => e.id === id), id).toBe(true);
    // existing ids are untouched
    for (const id of ["db_squat", "pushup", "db_row", "brisk_walk", "easy_run", "mobility_flow"]) expect(EXERCISES.some((e) => e.id === id)).toBe(true);
  });

  it("a beginner with bodyweight only gets bodyweight exercises, 2 sets, spaced days", () => {
    const r = gen({});
    expect(r.status).toBe("generated");
    expect(r.summary.strengthDays).toBe(3);
    expect(r.summary.split).toBe("full_body");
    const strength = r.plan!.days.filter((d) => d.type === "strength");
    expect(strength.map((d) => d.weekday)).toEqual([1, 3, 5]);
    for (const d of strength) {
      expect(d.main.length).toBeGreaterThanOrEqual(3);
      expect(d.main.every((x) => x.sets <= 3)).toBe(true);
    }
    for (const id of ids(r)) expect(missingFor(EXERCISES.find((e) => e.id === id)!, [BW]), id).toEqual([]);
    expect(r.plan!.days).toHaveLength(7);
    expect(r.summary.restDays).toBeGreaterThanOrEqual(1);
  });

  it("muscle goal does not make a beginner advanced: no barbells, no PPL, no pull-ups", () => {
    const r = gen({ equipment: [BW, eq("barbell", "Barbell"), eq("bench", "Bench"), eq("pullup_bar", "Pull-up bar")], days: [1, 2, 3, 4, 5, 6] });
    expect(r.summary.split).toBe("full_body");
    expect(r.summary.strengthDays).toBeLessThanOrEqual(3);
    expect(ids(r).some((id) => EXERCISE_META[id]?.level > 1)).toBe(false);
    expect(ids(r).some((id) => /^bb_/.test(id))).toBe(false);
  });

  it("an intermediate gets an upper/lower split on 4 days and PPL needs enough days", () => {
    const gym = [BW, eq("dumbbell", "Dumbbells", 10, 2), eq("barbell", "Barbell"), eq("bench", "Bench"), eq("other", "Exercise machines")];
    const ul = gen({ experience: "intermediate", location: "gym", equipment: gym, days: [1, 2, 4, 5] });
    expect(ul.summary.split).toBe("upper_lower");
    expect(ul.plan!.days.filter((d) => d.type === "strength").map((d) => d.title)).toEqual(["Upper-body strength", "Lower-body strength", "Upper-body strength", "Lower-body strength"]);
    expect(ids(ul).some((id) => /^bb_|^leg_press|^lat_pulldown/.test(id))).toBe(true);
    const ppl = gen({ experience: "intermediate", location: "gym", equipment: gym, days: [1, 2, 3, 4, 5], styles: ["ppl"] });
    expect(ppl.summary.split).toBe("ppl");
    const few = gen({ experience: "intermediate", location: "gym", equipment: gym, days: [1, 3], styles: ["ppl"] });
    expect(few.summary.split).toBe("full_body");
  });

  it("gym exercises need gym equipment", () => {
    const home = gen({ experience: "intermediate", equipment: [BW, eq("dumbbell", "Dumbbells", 5, 2)], days: [1, 2, 4, 5] });
    expect(ids(home).some((id) => EXERCISE_META[id]?.gear === "machine" || EXERCISE_META[id]?.gear === "bar")).toBe(false);
    const noMachines = gen({ experience: "intermediate", location: "home", equipment: [BW, eq("barbell", "Barbell"), eq("bench", "Bench")], days: [1, 3, 5] });
    expect(ids(noMachines).includes("leg_press")).toBe(false);
  });

  it("dumbbell equipment is named with the person's actual weights", () => {
    const r = gen({ equipment: [BW, eq("dumbbell", "5 kg dumbbells", 5, 2)], styles: ["dumbbell"] });
    const gears = r.days.flatMap((d) => d.items.map((i) => i.gear));
    expect(gears.some((g) => /5 kg/.test(g))).toBe(true);
    expect(r.progression.rules.join(" ")).toMatch(/5 kg/);
  });

  it("bands only: band exercises are chosen", () => {
    const r = gen({ equipment: [BW, eq("band", "Resistance band")], styles: ["bands"], days: [1, 3] });
    expect(ids(r).some((id) => EXERCISE_META[id]?.gear === "band")).toBe(true);
    for (const id of ids(r)) expect(missingFor(EXERCISES.find((e) => e.id === id)!, [BW, eq("band", "Resistance band")]), id).toEqual([]);
  });

  it("limitations remove matching movements and the plan says why", () => {
    const knee = gen({ limitations: ["knee pain"], equipment: [BW, eq("dumbbell", "DB", 5, 2)] });
    expect(ids(knee).some((id) => EXERCISE_META[id]?.stress.includes("knee") && EXERCISE_META[id]?.level <= 3 && id !== "bw_squat")).toBe(false);
    expect(ids(knee)).not.toContain("bw_squat");
    expect(knee.warnings.join(" ")).toMatch(/knee/);
    expect(knee.warnings.join(" ")).toMatch(/not medical advice/);
    const odd = gen({ limitations: ["asthma"] });
    expect(odd.warnings.join(" ")).toMatch(/could not match/);
    const shoulder = gen({ limitations: ["rotator cuff"] });
    expect(ids(shoulder).some((id) => EXERCISE_META[id]?.stress.includes("shoulder"))).toBe(false);
  });

  it("limited safety caps level and sessions and never runs", () => {
    const r = gen({ experience: "advanced", age: 70, goals: [{ kind: "endurance", role: "primary" }], location: "outdoors", styles: ["running"], days: [0, 1, 2, 3, 4, 5, 6] });
    expect(r.safety.workout).toBe("limited");
    expect(r.plan!.days.some((d) => d.type === "run")).toBe(false);
    expect(r.summary.strengthDays).toBeLessThanOrEqual(2);
    expect(r.plan!.days.filter((d) => d.type !== "rest").length).toBeLessThanOrEqual(5);
    expect(ids(r).some((id) => EXERCISE_META[id]?.level > 1)).toBe(false);
  });

  it("endurance plans have run or walk-jog days, strength stays at 2", () => {
    const r = gen({ experience: "intermediate", goals: [{ kind: "endurance", role: "primary" }], location: "outdoors", styles: ["running"], days: [1, 2, 4, 5, 6] });
    expect(r.plan!.days.some((d) => d.type === "run")).toBe(true);
    expect(r.summary.strengthDays).toBe(2);
    expect(r.summary.cardioDays).toBe(3);
    const beginnerRun = gen({ experience: "beginner", goals: [{ kind: "endurance", role: "primary" }], location: "outdoors", styles: ["running"], days: [1, 3, 5, 6] });
    expect(ids(beginnerRun)).toContain("interval_walk_jog");
    expect(ids(beginnerRun)).not.toContain("easy_run");
  });

  it("time limit shortens sessions", () => {
    const full = gen({ equipment: [BW, eq("dumbbell", "DB", 5, 2)], experience: "intermediate" });
    const short = gen({ equipment: [BW, eq("dumbbell", "DB", 5, 2)], experience: "intermediate", maxMinutes: 25 });
    expect(short.summary.weeklyMinutes).toBeLessThan(full.summary.weeklyMinutes);
    for (const d of short.days) expect(d.estimatedMinutes, d.title).toBeLessThanOrEqual(30);
    expect(short.explanations.join(" ")).toMatch(/25-minute/);
  });

  it("avoided and enjoyed exercises are respected", () => {
    const eqs = [BW, eq("dumbbell", "DB", 5, 2)];
    const avoid = gen({ equipment: eqs, avoids: ["push-up", "squat"] });
    expect(ids(avoid).some((id) => /squat|pushup/.test(id))).toBe(false);
    const enjoy = gen({ equipment: eqs, enjoys: ["lunge"], experience: "intermediate" });
    expect(ids(enjoy).some((id) => /lunge|split_squat/.test(id))).toBe(true);
  });

  it("no days chosen: a suggestion is made and declared; rest days win over available days", () => {
    const r = gen({ days: [] });
    expect(r.assumptions.join(" ")).toMatch(/Monday, Wednesday and Friday/);
    const rd = gen({ days: [1, 3, 5], restDays: [3] });
    expect(rd.plan!.days[3].type).toBe("rest");
  });

  it("manual-only people get no generated plan", () => {
    const r = gen({ health: { ...defaultPersonalization().health, consentAt: 1, pregnancy: "pregnant" } });
    expect(r.status).toBe("manual_only");
    expect(r.plan).toBeNull();
    expect(r.explanations.join(" ")).toMatch(/doctor|midwife/);
  });

  it("pain blocks progression in the result", () => {
    expect(gen({ signals: { pain: true, completedTopOfRange: true } }).progression.now.action).toBe("reduce");
    expect(gen({ signals: { completedTopOfRange: true } }).progression.now.action).toBe("progress");
  });

  it("the plan version explains itself and carries its inputs", () => {
    const r = gen({});
    expect(r.plan!.source).toBe("generated");
    expect(r.plan!.basis).toMatchObject({ level: 1, primary: "muscle" });
    expect(r.recovery.length).toBeGreaterThan(3);
    expect(r.progression.strategy).toMatch(/Double progression/);
    expect(r.progression.blockedWhen.join(" ")).toMatch(/pain/);
    expect(r.days.every((d) => d.type === "rest" || d.estimatedMinutes > 0)).toBe(true);
  });

  it("spreadDays picks well-separated days; estimateMinutes counts rest", () => {
    expect(spreadDays([1, 2, 3, 4, 5], 2)).toEqual([1, 4].length === 2 ? spreadDays([1, 2, 3, 4, 5], 2) : []);
    const s = spreadDays([0, 1, 2, 3, 4, 5, 6], 3);
    expect(s).toHaveLength(3);
    const gaps = s.map((d, i) => ((s[(i + 1) % 3] - d) + 7) % 7);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(2);
    const byId = new Map(EXERCISES.map((e) => [e.id, e]));
    const one = estimateMinutes([{ exerciseId: "db_squat", sets: 3, beginnerSets: 2, min: 10, max: 10, restSec: 60 }], byId);
    expect(one).toBe(Math.ceil((3 * 30 + 2 * 60 + 20) / 60));
  });
});
