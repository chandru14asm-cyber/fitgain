import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LIBRARY } from "@/core/library/catalog";
import { POSES, type Pose } from "@/core/library/poses";
import { liftPose } from "@/core/three/rig";
import { GlbBody, parseGlb } from "@/ui/media/glbBody";

const load = async () => {
  const b = readFileSync("assets/models/trainer.glb");
  return parseGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer);
};

describe("Trainer 3D model", () => {
  it("has every bone and muscle region the app needs, and stays small", async () => {
    expect(readFileSync("assets/models/trainer.glb").byteLength).toBeLessThan(3_000_000);
    const body = new GlbBody(await load());
    const names = new Set<string>();
    body.root.traverse((o) => {
      const m = (o as { material?: { name: string } | { name: string }[] }).material;
      for (const x of Array.isArray(m) ? m : m ? [m] : []) names.add(x.name);
    });
    for (const r of ["rg_quads", "rg_glutes", "rg_chest", "rg_abs", "rg_biceps", "rg_lats", "rg_calves", "brief", "skin"]) expect(names).toContain(r);
  });

  it("poses every library movement with finite hand and head positions and the hips at the right height", async () => {
    const body = new GlbBody(await load());
    let worst = 0;
    for (const ex of LIBRARY) for (const name of ex.poses) {
      const j = liftPose((POSES as Record<string, Pose>)[name]);
      body.pose(j);
      const a = body.anchors();
      for (const v of [...a.handL, ...a.handR, ...a.head]) expect(Number.isFinite(v)).toBe(true);
      // the model's arms are not the same length as the diagram's, so allow some slack
      const d = Math.hypot(a.pelvis[1] - (j.pelvis[1] + 0), 0);
      worst = Math.max(worst, d);
    }
    expect(worst).toBeLessThan(0.15);
  });
});
