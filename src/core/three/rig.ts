import type { LibExercise } from "../library/catalog";
import type { Pose, Pt } from "../library/poses";
import { highlightFor, type Level, type Region } from "../media/muscles";

/**
 * 3D muscle figure (pure part, no graphics library).
 *
 * The library's original 2D poses are side views (facing right, y down). They
 * are lifted into 3D: x = forward, y = up, z = the person's left (+) / right
 * (-) side, in metres. Limbs drawn only once in 2D are mirrored to the other
 * side; a pose with a "far" limb (knee2, hand2 ...) moves that side separately.
 * The figure is a stylised mannequin built from FitGain's own shapes, so there
 * is nothing to license. It shows the idea of the movement from any angle; it
 * is not a motion-captured or anatomical model.
 */

export type V3 = [number, number, number];
const S = 1.75 / 59; // 2D units -> metres (standing figure: head top 7.5 .. ankle 72)
const HIP_W = 0.1;
const SHOULDER_W = 0.19;

const to3 = (p: Pt, z: number): V3 => [(p[0] - 60) * S, (72 - p[1]) * S, z];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lerp3 = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

export interface Joints {
  head: V3; neck: V3; chest: V3; pelvis: V3;
  shoulderL: V3; shoulderR: V3; elbowL: V3; elbowR: V3; handL: V3; handR: V3;
  hipL: V3; hipR: V3; kneeL: V3; kneeR: V3; ankleL: V3; ankleR: V3; toeL: V3; toeR: V3;
  /** torso frame: up along the spine, fwd = chest facing, lat = +z */
  up: V3; fwd: V3; lat: V3;
}

/** Near limbs (the ones drawn solid in 2D) are the figure's left side (+z, nearest a side camera). */
export function liftPose(p: Pose): Joints {
  const lat: V3 = [0, 0, 1];
  const pelvis = to3(p.hip, 0);
  const neck = to3(p.neck, 0);
  const chest = p.mid ? to3(p.mid, 0) : lerp3(pelvis, neck, 0.62);
  const up = norm(sub(neck, pelvis));
  const fwd = norm(cross(up, lat));
  const sh = sub(neck, mul(up, 0.04));
  const side = (pt: Pt | undefined, fallback: Pt, z: number) => to3(pt ?? fallback, z);
  const ankleL = side(p.ankle, p.ankle, HIP_W), ankleR = side(p.ankle2, p.ankle, -HIP_W);
  const footDir = (a: V3): V3 => add(a, [0.17, 0, 0]);
  return {
    head: to3(p.head, 0), neck, chest, pelvis,
    shoulderL: add(sh, [0, 0, SHOULDER_W]), shoulderR: add(sh, [0, 0, -SHOULDER_W]),
    elbowL: side(p.elbow, p.elbow, SHOULDER_W + 0.02), elbowR: side(p.elbow2, p.elbow, -SHOULDER_W - 0.02),
    handL: side(p.hand, p.hand, SHOULDER_W), handR: side(p.hand2, p.hand, -SHOULDER_W),
    hipL: add(pelvis, [0, 0, HIP_W]), hipR: add(pelvis, [0, 0, -HIP_W]),
    kneeL: side(p.knee, p.knee, HIP_W), kneeR: side(p.knee2, p.knee, -HIP_W),
    ankleL, ankleR, toeL: footDir(ankleL), toeR: footDir(ankleR),
    up, fwd, lat,
  };
}

/* ---------------- body parts ---------------- */

/** A capsule between two points, or an ellipsoid placed in the torso frame. */
export type Part =
  | { kind: "limb"; id: string; a: V3; b: V3; r0: number; r1: number; regions: Region[] }
  | { kind: "blob"; id: string; at: V3; radii: V3; regions: Region[] };

/** Torso-relative point: u along the spine from the pelvis, f forward, l to the left. */
const tp = (j: Joints, u: number, f: number, l: number): V3 => add(add(add(j.pelvis, mul(j.up, u)), mul(j.fwd, f)), mul(j.lat, l));

export function bodyParts(j: Joints): Part[] {
  const spine = len(sub(j.neck, j.pelvis));
  const u = (k: number) => k * spine;
  const parts: Part[] = [
    // torso
    { kind: "blob", id: "torso", at: tp(j, u(0.58), 0, 0), radii: [0.19, spine * 0.56, 0.125], regions: [] },
    { kind: "blob", id: "oblL", at: tp(j, u(0.35), 0.02, 0.13), radii: [0.05, spine * 0.2, 0.08], regions: ["obliques"] },
    { kind: "blob", id: "oblR", at: tp(j, u(0.35), 0.02, -0.13), radii: [0.05, spine * 0.2, 0.08], regions: ["obliques"] },
    { kind: "blob", id: "chestL", at: tp(j, u(0.8), 0.095, 0.08), radii: [0.1, 0.085, 0.06], regions: ["chest"] },
    { kind: "blob", id: "chestR", at: tp(j, u(0.8), 0.095, -0.08), radii: [0.1, 0.085, 0.06], regions: ["chest"] },
    { kind: "blob", id: "abs", at: tp(j, u(0.42), 0.1, 0), radii: [0.085, spine * 0.25, 0.045], regions: ["abs"] },
    { kind: "blob", id: "traps", at: tp(j, u(0.96), -0.03, 0), radii: [0.15, 0.065, 0.075], regions: ["traps"] },
    { kind: "blob", id: "latsL", at: tp(j, u(0.68), -0.05, 0.14), radii: [0.07, spine * 0.27, 0.085], regions: ["lats"] },
    { kind: "blob", id: "latsR", at: tp(j, u(0.68), -0.05, -0.14), radii: [0.07, spine * 0.27, 0.085], regions: ["lats"] },
    { kind: "blob", id: "midBack", at: tp(j, u(0.74), -0.1, 0), radii: [0.08, spine * 0.18, 0.045], regions: ["mid_back"] },
    { kind: "blob", id: "lowBack", at: tp(j, u(0.3), -0.095, 0), radii: [0.07, spine * 0.15, 0.045], regions: ["lower_back"] },
    { kind: "blob", id: "pelvis", at: tp(j, u(0.05), 0, 0), radii: [0.17, 0.1, 0.115], regions: ["hip_flexors"] },
    { kind: "blob", id: "gluteL", at: tp(j, u(0.02), -0.08, 0.075), radii: [0.09, 0.095, 0.08], regions: ["glutes"] },
    { kind: "blob", id: "gluteR", at: tp(j, u(0.02), -0.08, -0.075), radii: [0.09, 0.095, 0.08], regions: ["glutes"] },
    // head and neck
    { kind: "limb", id: "neck", a: j.neck, b: lerp3(j.neck, j.head, 0.5), r0: 0.065, r1: 0.055, regions: [] },
    { kind: "blob", id: "head", at: j.head, radii: [0.1, 0.12, 0.09], regions: [] },
  ];
  for (const s of ["L", "R"] as const) {
    const sh = s === "L" ? j.shoulderL : j.shoulderR, el = s === "L" ? j.elbowL : j.elbowR, ha = s === "L" ? j.handL : j.handR;
    const hip = s === "L" ? j.hipL : j.hipR, kn = s === "L" ? j.kneeL : j.kneeR, an = s === "L" ? j.ankleL : j.ankleR, to = s === "L" ? j.toeL : j.toeR;
    parts.push(
      { kind: "blob", id: `delt${s}`, at: sh, radii: [0.095, 0.09, 0.095], regions: ["delt_front", "delt_side", "delt_rear"] },
      { kind: "limb", id: `upperArm${s}`, a: sh, b: el, r0: 0.07, r1: 0.05, regions: ["biceps", "triceps"] },
      { kind: "limb", id: `bicep${s}`, a: lerp3(sh, el, 0.3), b: lerp3(sh, el, 0.7), r0: 0.06, r1: 0.06, regions: ["biceps", "triceps"] },
      { kind: "limb", id: `forearm${s}`, a: el, b: ha, r0: 0.055, r1: 0.035, regions: ["forearm_f", "forearm_b"] },
      { kind: "blob", id: `hand${s}`, at: ha, radii: [0.04, 0.04, 0.04], regions: [] },
      { kind: "limb", id: `thigh${s}`, a: hip, b: kn, r0: 0.115, r1: 0.07, regions: ["quads", "hamstrings", "adductors"] },
      { kind: "limb", id: `quadBulge${s}`, a: lerp3(hip, kn, 0.25), b: lerp3(hip, kn, 0.65), r0: 0.1, r1: 0.09, regions: ["quads", "hamstrings", "adductors"] },
      { kind: "limb", id: `calf${s}`, a: lerp3(kn, an, 0.15), b: lerp3(kn, an, 0.45), r0: 0.065, r1: 0.06, regions: ["calves", "calf_f"] },
      { kind: "limb", id: `shin${s}`, a: kn, b: an, r0: 0.072, r1: 0.042, regions: ["calves", "calf_f"] },
      { kind: "limb", id: `foot${s}`, a: an, b: to, r0: 0.04, r1: 0.035, regions: [] },
    );
  }
  return parts;
}

/** Strongest highlight among a part's regions (primary beats secondary). */
export function partLevel(regions: Region[], hl: Map<Region, Level>): Level | null {
  let out: Level | null = null;
  for (const r of regions) {
    const l = hl.get(r);
    if (l === "primary") return "primary";
    if (l === "secondary") out = "secondary";
  }
  return out;
}

/* ---------------- equipment ---------------- */

export type Gear = "dumbbell" | "barbell" | "kettlebell" | "band" | "bench" | "pullup_bar" | "machine";

/** Which 3D equipment to draw, from the exercise's prop, category and equipment list. */
export function gearFor(ex: Pick<LibExercise, "prop" | "category" | "equipment">): Gear[] {
  const out = new Set<Gear>();
  if (ex.prop === "dumbbell" || ex.category === "dumbbell") out.add("dumbbell");
  if (ex.prop === "band" || ex.category === "band") out.add("band");
  if (ex.prop === "barbell" || ex.category === "barbell" || ex.equipment.includes("barbell")) out.add("barbell");
  if (ex.prop === "kettlebell" || ex.category === "kettlebell" || ex.equipment.includes("kettlebell")) out.add("kettlebell");
  if (ex.prop === "machine" || ex.category === "machine") out.add("machine");
  if (ex.equipment.includes("bench")) out.add("bench");
  if (ex.equipment.includes("pullup_bar")) out.add("pullup_bar");
  // a barbell or kettlebell replaces the generic dumbbell
  if (out.has("barbell") || out.has("kettlebell")) out.delete("dumbbell");
  return [...out];
}

export function figureFor(ex: LibExercise, pose: Pose) {
  const j = liftPose(pose);
  const hl = highlightFor(ex);
  return { joints: j, parts: bodyParts(j).map((p) => ({ ...p, level: partLevel(p.regions, hl) })), gear: gearFor(ex) };
}

/** Camera positions for the three viewing angles (the figure faces +x). */
export const CAMERA: Record<"front" | "side" | "rear", { azimuth: number }> = {
  front: { azimuth: 0.35 },
  side: { azimuth: Math.PI / 2 - 0.45 },
  rear: { azimuth: Math.PI - 0.35 },
};
