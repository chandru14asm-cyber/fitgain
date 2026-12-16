import { describe, expect, it } from "vitest";
import { LIBRARY, LIB_CATEGORIES } from "@/core/library/catalog";
import { POSES } from "@/core/library/poses";
import { breathingOf, tempoOf, isGeneric, locationsOf, objectivesOf } from "@/core/library/meta";
import { filterLibrary, missingEquipment } from "@/core/library/library";
import { EXERCISES } from "@/core/seed/workouts";
import { groupsOf, hasNoMap, highlightFor, MUSCLE_GROUPS, REGIONS, REGION_SHAPES, REGION_VIEW, unmappedMuscles } from "@/core/media/muscles";

describe("exercise content", () => {
  it("has entries in all 11 categories", () => {
    for (const c of LIB_CATEGORIES) expect(LIBRARY.some((e) => e.category === c), c).toBe(true);
  });
  it("covers every workout-plan exercise", () => {
    const have = new Set(LIBRARY.flatMap((e) => [e.planId, ...(e.alsoFor ?? [])]));
    expect(EXERCISES.filter((e) => !have.has(e.id)).map((e) => e.id)).toEqual([]);
  });
  it("gives every entry its own tempo, breathing, form, Tamil name and cue", () => {
    for (const e of LIBRARY) {
      expect(isGeneric(e, "tempo"), `${e.id} tempo`).toBe(false);
      expect(isGeneric(e, "breathing"), `${e.id} breathing`).toBe(false);
      expect(tempoOf(e).length).toBeGreaterThan(4);
      expect(breathingOf(e).length).toBeGreaterThan(8);
      expect(e.correctForm?.length ?? 0, `${e.id} correctForm`).toBeGreaterThanOrEqual(2);
      expect(/[஀-௿]/.test(e.nameTa ?? ""), `${e.id} nameTa`).toBe(true);
      expect(/[஀-௿]/.test(e.cueTa ?? ""), `${e.id} cueTa`).toBe(true);
      expect(locationsOf(e).length).toBeGreaterThan(0);
      expect(objectivesOf(e).length).toBeGreaterThan(0);
    }
  });
  it("uses real poses and labels every mistake pair", () => {
    for (const e of LIBRARY) {
      for (const p of [...e.poses, ...(e.mistakePoses ?? [])]) expect(POSES[p], `${e.id} ${p}`).toBeDefined();
      if (e.mistakePoses) expect(e.mistakeLabel?.length ?? 0, e.id).toBeGreaterThan(5);
    }
    // every exercise that moves a heavy load has a visual mistake
    for (const id of ["lib_bb_back_squat", "lib_bb_bench_press", "lib_kb_swing", "lib_pushup", "lib_plank"]) expect(LIBRARY.find((e) => e.id === id)?.mistakePoses, id).toBeDefined();
  });
  it("has unique ids and unique plan links", () => {
    expect(new Set(LIBRARY.map((e) => e.id)).size).toBe(LIBRARY.length);
    const plan = LIBRARY.flatMap((e) => [e.planId, ...(e.alsoFor ?? [])]).filter(Boolean);
    expect(new Set(plan).size).toBe(plan.length);
  });
  it("keeps machines and racks to the gym", () => {
    const m = LIBRARY.find((e) => e.id === "lib_leg_press")!;
    expect(missingEquipment(m, [])).toEqual(["other"]);
    expect(missingEquipment(m, [], true)).toEqual([]);
    expect(locationsOf(m)).toEqual(["gym"]);
  });
});

describe("muscle map", () => {
  it("maps every muscle name in the library and the workout plan", () => {
    const names = [...LIBRARY.flatMap((e) => [...e.primary, ...e.secondary]), ...EXERCISES.flatMap((e) => e.muscles)];
    expect(unmappedMuscles(names)).toEqual([]);
  });
  it("has a shape for every region on a valid view", () => {
    for (const r of REGIONS) { expect(REGION_SHAPES[r].length).toBeGreaterThan(0); expect(["front", "back"]).toContain(REGION_VIEW[r]); }
  });
  it("shows primary and secondary correctly, primary winning", () => {
    const sq = LIBRARY.find((e) => e.id === "lib_goblet_squat")!;
    const h = highlightFor(sq);
    expect(h.get("quads")).toBe("primary");
    expect(h.get("glutes")).toBe("primary");
    expect(h.get("abs")).toBe("secondary");
    expect(h.get("biceps")).toBeUndefined();
    expect(highlightFor({ primary: ["Shoulders"], secondary: ["Side shoulders"] }).get("delt_side")).toBe("primary");
  });
  it("highlights both views for back and front work", () => {
    const row = highlightFor(LIBRARY.find((e) => e.id === "lib_lat_pulldown")!);
    expect(row.get("lats")).toBe("primary");
    expect(row.get("biceps")).toBe("secondary");
    expect(hasNoMap(LIBRARY.find((e) => e.id === "lib_breathing")!)).toBe(true);
    for (const e of LIBRARY.filter((x) => x.id !== "lib_breathing")) expect(hasNoMap(e), e.id).toBe(false);
  });
  it("groups exercises by muscle group", () => {
    for (const e of LIBRARY.filter((x) => x.id !== "lib_breathing")) { const g = groupsOf(e); expect(g.length, e.id).toBeGreaterThan(0); for (const x of g) expect(MUSCLE_GROUPS).toContain(x); }
    expect(groupsOf(LIBRARY.find((e) => e.id === "lib_bb_bench_press")!)).toContain("Chest");
  });
});

describe("library filters", () => {
  it("filters by location, objective and equipment", () => {
    expect(filterLibrary({ location: "gym" }).length).toBeGreaterThan(filterLibrary({ location: "outdoors" }).length);
    expect(filterLibrary({ location: "outdoors" }).every((e) => locationsOf(e).includes("outdoors"))).toBe(true);
    expect(filterLibrary({ objective: "endurance" }).some((e) => e.category === "cardio")).toBe(true);
    expect(filterLibrary({ equipment: "kettlebell" }).every((e) => e.equipment.includes("kettlebell"))).toBe(true);
    expect(filterLibrary({ equipment: "bodyweight" }).every((e) => e.equipment.length === 0)).toBe(true);
  });
  it("finds exercises by Tamil name", () => {
    expect(filterLibrary({ query: "பார்பெல்" }).some((e) => e.category === "barbell")).toBe(true);
  });
  it("hides gym machines from 'for you' unless there is gym access", () => {
    expect(filterLibrary({ availableOnly: true, gear: [] }).some((e) => e.category === "machine")).toBe(false);
    expect(filterLibrary({ availableOnly: true, gear: [], gymAccess: true }).some((e) => e.category === "machine")).toBe(true);
  });
});
