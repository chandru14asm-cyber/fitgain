import { describe, expect, it } from "vitest";
import { LIBRARY } from "@/core/library/catalog";
import { libraryFor, personalPicks, stressOf } from "@/core/media/select";
import { completeLines, countdownLines, introLines, restLines, shouldSpeak } from "@/core/media/voice";
import { MediaSettings } from "@/core/media/types";
import { getMediaSettings, saveMediaSettings } from "@/core/media/store";
import type { Equipment } from "@/core/types";
import { freshDB } from "./helpers";

const gear = (type: Equipment["type"], extra: Partial<Equipment> = {}): Equipment => ({ id: `g_${type}`, type, name: type, weightKg: type === "dumbbell" ? 5 : null, quantity: type === "dumbbell" ? 2 : 1, active: true, createdAt: 1, ...extra } as Equipment);
const base = { location: "home" as const, experience: "beginner" as const, goals: ["muscle" as const], limitations: [], avoids: [], enjoys: [], plan: [] };

describe("personalised demonstrations", () => {
  it("home user with only 5 kg dumbbells never sees band, barbell or machine exercises", () => {
    const { picks, excluded } = personalPicks({ ...base, equipment: [gear("bodyweight"), gear("dumbbell")] });
    expect(picks.length).toBeGreaterThan(5);
    for (const p of picks) for (const t of p.exercise.equipment) expect(["dumbbell", "bodyweight", "mat"]).toContain(t);
    expect(picks.some((p) => p.exercise.category === "band")).toBe(false);
    expect(excluded.some((x) => x.exercise.category === "band")).toBe(true);
  });
  it("drops exercises that load a listed limitation and ones the person avoids", () => {
    const withKnee = personalPicks({ ...base, equipment: [gear("bodyweight"), gear("dumbbell")], limitations: ["bad knee"], avoids: ["curl"] });
    for (const p of withKnee.picks) {
      expect(stressOf(p.exercise)).not.toContain("knee");
      expect(p.exercise.name.toLowerCase()).not.toContain("curl");
    }
    expect(withKnee.excluded.some((x) => /knee/.test(x.why))).toBe(true);
  });
  it("puts plan exercises first and flags exercises above the person's level", () => {
    const squat = libraryFor("db_squat")!;
    const plan = [{ weekday: 1, type: "strength" as const, title: "A", warmup: [], cooldown: [], main: [{ exerciseId: "db_squat", sets: 3, beginnerSets: 2, min: 8, max: 12, restSec: 90 }] }];
    const { picks } = personalPicks({ ...base, equipment: [gear("bodyweight"), gear("dumbbell")], plan });
    expect(picks[0].exercise.id).toBe(squat.id);
    const hard = picks.find((p) => p.exercise.difficulty === "advanced" || p.exercise.difficulty === "intermediate");
    if (hard) expect(hard.reasons.join(" ")).toMatch(/Harder than your level/);
  });
  it("maps workout-plan exercises to their library demonstration", () => {
    expect(libraryFor("db_squat")?.id).toBe("lib_goblet_squat");
    expect(LIBRARY.filter((e) => e.planId).length).toBeGreaterThan(10);
  });
});

describe("voice guidance", () => {
  const e = libraryFor("db_squat")!;
  it("builds English and Tamil lines, and stays silent unless turned on and unmuted", () => {
    const en = introLines(e, "en", { tempo: true }, { sets: 3, setNo: 1, target: "8-12", unit: "reps" });
    expect(en[0].text).toMatch(/Set 1 of 3\. 8-12 reps/);
    expect(en.some((l) => /Tempo/.test(l.text))).toBe(true);
    const ta = introLines(e, "ta", { tempo: true }, { sets: 3, setNo: 1, target: "8-12", unit: "reps" });
    expect(ta.every((l) => l.lang === "ta")).toBe(true);
    expect(ta[0].text).toMatch(/செட் 1/);
    expect(countdownLines("en").map((l) => l.text)).toEqual(["3", "2", "1", "Go"]);
    expect(restLines("ta", 90, "Push-up")[1].text).toMatch(/அடுத்தது/);
    expect(completeLines("en")[0].text).toMatch(/complete/);
    const s = MediaSettings.parse({});
    expect(shouldSpeak(s)).toBe(false);
    expect(shouldSpeak({ ...s, voice: { ...s.voice, enabled: true } })).toBe(true);
    expect(shouldSpeak({ ...s, voice: { ...s.voice, enabled: true, muted: true } })).toBe(false);
    expect(shouldSpeak({ ...s, videoMuted: false, voice: { ...s.voice, enabled: true } })).toBe(true);
  });
  it("keeps media settings per profile with safe defaults", async () => {
    const db = await freshDB();
    expect((await getMediaSettings(db)).autoplay).toBe(true);
    await saveMediaSettings(db, { autoplay: false, voice: { ...(await getMediaSettings(db)).voice, lang: "ta" } });
    const s = await getMediaSettings(db);
    expect(s.autoplay).toBe(false);
    expect(s.voice.lang).toBe("ta");
    expect(s.wifiOnly).toBe(true);
  });
});
