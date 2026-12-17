import { describe, expect, it } from "vitest";
import { LIBRARY } from "@/core/library/catalog";
import { POSES, type Pose } from "@/core/library/poses";
import { CAMERA, bodyParts, figureFor, gearFor, liftPose, partLevel } from "@/core/three/rig";

const finite = (v: number[]) => v.every((x) => Number.isFinite(x));

describe("3D figure rig", () => {
  it("lifts a standing pose into a symmetric upright body", () => {
    const j = liftPose(POSES.stand as Pose);
    expect(j.head[1]).toBeGreaterThan(j.pelvis[1]);
    expect(j.pelvis[1]).toBeGreaterThan(j.ankleL[1]);
    expect(Math.sign(j.ankleL[2])).toBe(-Math.sign(j.ankleR[2]));
    expect(j.head[1]).toBeGreaterThan(1.4);
    expect(j.head[1]).toBeLessThan(2.0);
  });

  it("builds the same set of body parts for every pose", () => {
    const a = bodyParts(liftPose(POSES.stand as Pose)).map((p) => p.id).sort();
    const b = bodyParts(liftPose(POSES.hinge as Pose)).map((p) => p.id).sort();
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(30);
  });

  it("colours primary over secondary and leaves unrelated parts neutral", () => {
    const hl = new Map([["chest", "primary"], ["triceps", "secondary"]] as const);
    expect(partLevel(["chest", "triceps"] as never, hl as never)).toBe("primary");
    expect(partLevel(["triceps"] as never, hl as never)).toBe("secondary");
    expect(partLevel([] as never, hl as never)).toBeNull();
  });

  it("picks the right equipment", () => {
    expect(gearFor({ prop: "barbell", category: "barbell", equipment: ["barbell"] })).toContain("barbell");
    expect(gearFor({ prop: "barbell", category: "barbell", equipment: ["barbell"] })).not.toContain("dumbbell");
    expect(gearFor({ prop: "kettlebell", category: "kettlebell", equipment: ["kettlebell"] })).toEqual(["kettlebell"]);
    expect(gearFor({ prop: "machine", category: "machine", equipment: ["other"] })).toContain("machine");
    expect(gearFor({ prop: "none", category: "stretching", equipment: [] })).toEqual([]);
  });

  it("gives every library exercise a finite figure in each of its poses", () => {
    let checked = 0;
    for (const ex of LIBRARY) {
      for (const name of ex.poses) {
        const f = figureFor(ex, (POSES as Record<string, Pose>)[name]);
        for (const v of Object.values(f.joints)) expect(finite(v as number[])).toBe(true);
        for (const p of f.parts) {
          if (p.kind === "limb") expect(finite([...p.a, ...p.b, p.r0, p.r1])).toBe(true);
          else expect(finite([...p.at, ...p.radii])).toBe(true);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(LIBRARY.length * 2);
  });

  it("has front, side and rear camera angles", () => {
    expect(CAMERA.front.azimuth).toBeLessThan(CAMERA.side.azimuth);
    expect(CAMERA.side.azimuth).toBeLessThan(CAMERA.rear.azimuth);
  });
});
