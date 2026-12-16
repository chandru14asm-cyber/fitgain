import { describe, expect, it } from "vitest";
import { ageFromDob, assessSafety, bmiOf, checkGoals, checkWording, decideProgression, eligibility, maxWeeklyChangeKg, reviewManualEnergy } from "@/core/personal/safety";
import { Personalization, defaultPersonalization } from "@/core/personal/types";

const base = { age: 30, heightCm: 175, weightKg: 70, goals: ["wellness" as const] };
const health = (patch: Partial<Personalization["health"]>): Personalization["health"] => ({ ...defaultPersonalization().health, consentAt: 1, ...patch });

describe("safety and eligibility", () => {
  it("a healthy adult is ok", () => {
    const a = assessSafety(base);
    expect(a.nutrition).toBe("ok");
    expect(a.workout).toBe("ok");
    expect(a.maxTrainingLevel).toBe(3);
  });

  it("bmi and age helpers", () => {
    expect(bmiOf(185, 59.5)).toBe(17.4);
    expect(bmiOf(null, 60)).toBeNull();
    expect(ageFromDob("2000-06-15", "2026-06-14")).toBe(25);
    expect(ageFromDob("2000-06-15", "2026-06-15")).toBe(26);
    expect(ageFromDob("garbage", "2026-06-15")).toBeNull();
  });

  it("under 18: no automatic nutrition, workouts limited", () => {
    const a = assessSafety({ ...base, age: 16 });
    expect(a.nutrition).toBe("manual_only");
    expect(a.workout).toBe("limited");
    expect(a.allowDeficit).toBe(false);
    expect(a.suggestProfessional).toBe(true);
  });

  it("pregnancy stops both; postpartum stops nutrition and limits workout", () => {
    const p = assessSafety({ ...base, health: health({ pregnancy: "pregnant" }) });
    expect([p.nutrition, p.workout]).toEqual(["manual_only", "manual_only"]);
    const pp = assessSafety({ ...base, health: health({ pregnancy: "postpartum" }) });
    expect([pp.nutrition, pp.workout]).toEqual(["manual_only", "limited"]);
  });

  it("eating-disorder history and professional care mean manual targets only", () => {
    expect(assessSafety({ ...base, health: health({ eatingDisorderHistory: true }) }).nutrition).toBe("manual_only");
    const pc = assessSafety({ ...base, health: health({ underProfessionalCare: true }) });
    expect(pc.nutrition).toBe("manual_only");
    expect(pc.workout).toBe("limited");
    expect(assessSafety({ ...base, health: health({ underProfessionalCare: true, exerciseRestrictions: "no impact" }) }).workout).toBe("manual_only");
  });

  it("conditions, medication and injuries limit but do not stop", () => {
    const c = assessSafety({ ...base, health: health({ conditions: ["asthma"] }) });
    expect([c.nutrition, c.workout]).toEqual(["limited", "limited"]);
    expect(assessSafety({ ...base, health: health({ takesMedication: true }) }).nutrition).toBe("limited");
    const i = assessSafety({ ...base, limitations: ["bad knee"] });
    expect([i.nutrition, i.workout]).toEqual(["ok", "limited"]);
    expect(i.maxTrainingLevel).toBe(1);
    expect(i.maxSessionsPerWeek).toBe(3);
  });

  it("health answers without consent are ignored, and the person is told", () => {
    const a = assessSafety({ ...base, health: { ...defaultPersonalization().health, consentAt: null, pregnancy: "pregnant", conditions: ["x"] } });
    expect(a.nutrition).toBe("ok");
    expect(a.reasons.some((r) => r.code === "HEALTH_NO_CONSENT")).toBe(true);
  });

  it("older adults get gentle workouts", () => {
    expect(assessSafety({ ...base, age: 70 }).workout).toBe("limited");
  });

  it("deficit only for weight management, adults, BMI 23 or more, no flags", () => {
    const wm = { ...base, goals: ["weight_management" as const], primaryGoal: "weight_management" as const };
    expect(assessSafety({ ...wm, weightKg: 85 }).allowDeficit).toBe(true);        // BMI 27.8
    expect(assessSafety({ ...wm, weightKg: 65 }).allowDeficit).toBe(false);       // BMI 21.2
    expect(assessSafety({ ...wm, weightKg: 85, age: 17 }).allowDeficit).toBe(false);
    expect(assessSafety({ ...wm, weightKg: 85, health: health({ conditions: ["x"] }) }).allowDeficit).toBe(false);
    expect(assessSafety({ ...base, goals: ["muscle"], primaryGoal: "muscle", weightKg: 85 }).allowDeficit).toBe(false);
  });

  it("underweight plus weight management is blocked as a goal", () => {
    const a = assessSafety({ ...base, weightKg: 52, goals: ["weight_management"], primaryGoal: "weight_management" });
    expect(a.bmi).toBeLessThan(18.5);
    expect(a.allowDeficit).toBe(false);
    expect(checkGoals(["weight_management"], a).some((i) => i.code === "LOSS_WHEN_UNDERWEIGHT" && i.kind === "blocked")).toBe(true);
    const e = eligibility({ ...base, weightKg: 52, goals: ["weight_management"] }, "goal");
    expect(e.status).toBe("limited");
    expect(e.reasons.length).toBe(1);
    expect(e.reasonsTa[0]).toMatch(/[஀-௿]/);
  });

  it("goal conflicts are explained", () => {
    const a = assessSafety(base);
    const issues = checkGoals(["healthy_weight_gain", "weight_management"], a);
    expect(issues.find((i) => i.code === "GAIN_VS_MANAGEMENT")?.kind).toBe("conflict");
    expect(checkGoals(["muscle", "wellness"], a)).toEqual([]);
  });

  it("eligibility wrapper for nutrition and workout", () => {
    expect(eligibility(base).status).toBe("ok");
    expect(eligibility({ ...base, age: 15 }).status).toBe("manual_only");
    expect(eligibility({ ...base, age: 15 }, "workout").status).toBe("limited");
    expect(eligibility({ ...base, age: 15 }).reasons[0]).toMatch(/adults/);
  });

  it("weekly change is capped and manual energy is only flagged", () => {
    expect(maxWeeklyChangeKg(60, "gain")).toBe(0.5);
    expect(maxWeeklyChangeKg(60, "loss")).toBe(0.3);
    expect(maxWeeklyChangeKg(120, "loss")).toBe(0.5);
    expect(reviewManualEnergy(1000, "female")).toHaveLength(1);
    expect(reviewManualEnergy(2200, "male")).toEqual([]);
  });

  it("pain and symptoms block progression; missing records do not", () => {
    expect(decideProgression({ pain: true, completedTopOfRange: true }).action).toBe("reduce");
    expect(decideProgression({ concerningSymptoms: true }).action).toBe("stop_and_seek_advice");
    expect(decideProgression({ feelsRunDown: true, completedTopOfRange: true }).action).toBe("hold");
    expect(decideProgression({ sleepHoursAvg: 5, completedTopOfRange: true }).action).toBe("hold");
    expect(decideProgression({ sleepHoursAvg: null, completedTopOfRange: true }).action).toBe("progress");
    expect(decideProgression({ completedTopOfRange: true }, { workout: "limited" }).action).toBe("hold");
    expect(decideProgression({ weeksSinceEasyWeek: 7 }).action).toBe("reduce");
  });

  it("wording guard catches unsafe promises", () => {
    expect(checkWording("You will lose 10 kg in 2 weeks, guaranteed").map((x) => x.code)).toEqual(expect.arrayContaining(["GUARANTEE", "RAPID_CHANGE"]));
    expect(checkWording("No pain, no gain!").map((x) => x.code)).toContain("THROUGH_PAIN");
    expect(checkWording("Try a crash diet").map((x) => x.code)).toContain("EXTREME_RESTRICTION");
    expect(checkWording("You have diabetes").map((x) => x.code)).toContain("DIAGNOSIS");
    expect(checkWording("A gradual gain of about 0.25 to 0.5 kg a week is a common aim. Rest if anything hurts.")).toEqual([]);
  });

  it("personalization schema still parses defaults", () => {
    expect(Personalization.parse(defaultPersonalization()).health.consentAt).toBeNull();
  });
});
