import * as THREE from "three";
import type { LibExercise } from "@/core/library/catalog";
import { POSES, type Pose } from "@/core/library/poses";
import { highlightFor } from "@/core/media/muscles";
import type { GlbBody } from "./glbBody";
import { figureFor, lerp3, add, mul, type Gear, type Joints, type Part, type V3 } from "@/core/three/rig";

/**
 * Builds the three.js scene for one exercise and moves it to any pose.
 * Meshes are created once; each frame only updates their transforms.
 */
export interface FigureColors { neutral: string; primary: string; secondary: string; metal: string; ground: string; skin: string }

const v = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);
const Y = new THREE.Vector3(0, 1, 0);

function placeBetween(obj: THREE.Object3D, a: V3, b: V3) {
  const A = v(a), B = v(b);
  const d = B.clone().sub(A);
  const l = Math.max(d.length(), 1e-4);
  obj.position.copy(A).add(B).multiplyScalar(0.5);
  obj.quaternion.setFromUnitVectors(Y, d.normalize());
  obj.scale.set(1, l, 1);
}

export class FigureScene {
  scene = new THREE.Scene();
  private parts = new Map<string, { group: THREE.Object3D; caps?: [THREE.Mesh, THREE.Mesh] }>();
  private gear = new Map<string, THREE.Object3D>();
  private gearKinds: Gear[] = [];
  center = new THREE.Vector3(0, 0.9, 0);
  extent = 1;

  constructor(private ex: LibExercise, start: Pose, private colors: FigureColors, private body?: GlbBody) {
    // the Blender body uses toon shading, which needs softer fill light so its shadow tones show
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x445544, body ? 0.9 : 1.6));
    const key = new THREE.DirectionalLight(0xffffff, body ? 1.9 : 2.2);
    key.position.set(2, 4, 3);
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xffffff, 0.8);
    rim.position.set(-3, 2, -2);
    this.scene.add(rim);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(1.6, 48), new THREE.MeshStandardMaterial({ color: colors.ground, roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.03;
    this.scene.add(ground);

    const f = figureFor(ex, start);
    if (body) {
      this.scene.add(body.root);
      body.colour(highlightFor(ex), colors);
    } else for (const p of f.parts) this.addPart(p, p.level);
    this.gearKinds = f.gear;
    for (const g of f.gear) this.addGear(g);
    const all = [f.joints];
    for (const name of ex.poses ?? []) { const q = (POSES as Record<string, Pose>)[name]; if (q) all.push(figureFor(ex, q).joints); }
    this.frameFor(all);
    if (body) { this.extent *= 1.2; this.center.y += 0.06; }   // the model is a little taller than the diagram figure
    this.setPose(start);
  }

  private mat(level: "primary" | "secondary" | null, id: string) {
    const c = level === "primary" ? this.colors.primary : level === "secondary" ? this.colors.secondary : /head|hand|foot|neck/.test(id) ? this.colors.skin : this.colors.neutral;
    return new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05 });
  }

  private addPart(p: Part, level: "primary" | "secondary" | null) {
    const m = this.mat(level, p.id);
    if (p.kind === "blob") {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m);
      mesh.matrixAutoUpdate = false;
      this.scene.add(mesh);
      this.parts.set(p.id, { group: mesh });
    } else {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(p.r1, p.r0, 1, 20, 1, true), m);
      g.add(body);
      this.scene.add(g);
      const c0 = new THREE.Mesh(new THREE.SphereGeometry(p.r0, 16, 12), m);
      const c1 = new THREE.Mesh(new THREE.SphereGeometry(p.r1, 16, 12), m);
      this.scene.add(c0, c1);
      this.parts.set(p.id, { group: g, caps: [c0, c1] });
    }
  }

  private addGear(kind: Gear) {
    const metal = new THREE.MeshStandardMaterial({ color: this.colors.metal, roughness: 0.35, metalness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: "#2B2F33", roughness: 0.6, metalness: 0.2 });
    const make = (): THREE.Object3D => {
      const g = new THREE.Group();
      switch (kind) {
        case "dumbbell": {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 10), metal);
          const pl = new THREE.CylinderGeometry(0.055, 0.055, 0.035, 18);
          const a = new THREE.Mesh(pl, dark), b = new THREE.Mesh(pl, dark);
          a.position.y = 0.085; b.position.y = -0.085;
          g.add(bar, a, b);
          break;
        }
        case "barbell": {
          g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.7, 10), metal));
          for (const y of [0.62, -0.62]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.05, 28), dark); p.position.y = y; g.add(p); }
          break;
        }
        case "kettlebell": {
          const bell = new THREE.Mesh(new THREE.SphereGeometry(0.08, 20, 14), dark);
          bell.position.y = -0.1;
          const handle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 20), dark);
          handle.position.y = -0.02;
          g.add(bell, handle);
          break;
        }
        case "band":
          g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), new THREE.MeshStandardMaterial({ color: "#2563EB", roughness: 0.8 })));
          break;
        case "bench": {
          const top = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.07, 0.32), new THREE.MeshStandardMaterial({ color: "#374151", roughness: 0.7 }));
          top.position.y = 0.42;
          g.add(top);
          for (const x of [-0.45, 0.45]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.42, 0.28), metal); leg.position.set(x, 0.21, 0); g.add(leg); }
          break;
        }
        case "pullup_bar":
          g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.2, 10), metal));
          break;
        case "machine": {
          const frame = new THREE.MeshStandardMaterial({ color: "#4B5563", roughness: 0.5, metalness: 0.4 });
          for (const z of [-0.35, 0.35]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2, 0.06), frame); post.position.set(-0.55, 1, z); g.add(post); }
          const top = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.76), frame); top.position.set(-0.55, 2, 0); g.add(top);
          const stack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.5, 0.25), dark); stack.position.set(-0.7, 0.3, 0); g.add(stack);
          break;
        }
      }
      return g;
    };
    if (kind === "dumbbell" || kind === "kettlebell") {
      for (const s of ["L", "R"]) { const o = make(); this.scene.add(o); this.gear.set(`${kind}${s}`, o); }
    } else if (kind === "band") {
      for (const s of ["L", "R"]) { const o = make(); this.scene.add(o); this.gear.set(`${kind}${s}`, o); }
    } else {
      const o = make(); this.scene.add(o); this.gear.set(kind, o);
    }
    if (kind === "machine") {
      const pad = new THREE.MeshStandardMaterial({ color: "#374151", roughness: 0.7 });
      const seat = new THREE.Group();
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.4), pad); seat.add(cushion);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1, 0.06), metal); post.position.y = -0.5; seat.add(post);
      this.scene.add(seat); this.gear.set("machineSeat", seat);
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.62, 10), metal);
      this.scene.add(handle); this.gear.set("machineHandle", handle);
    }
  }

  /** Camera target and size from the starting pose, so the view stays still during the movement. */
  private frameFor(js: Joints[]) {
    const pts = js.flatMap((j) => [j.head, j.handL, j.handR, j.ankleL, j.ankleR, j.toeL, j.pelvis, j.neck]);
    const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
    for (const p of pts) { min[0] = Math.min(min[0], p[0]); max[0] = Math.max(max[0], p[0]); min[1] = Math.min(min[1], p[1]); max[1] = Math.max(max[1], p[1]); }
    this.center.set((min[0] + max[0]) / 2, Math.max(0.35, (min[1] + max[1]) / 2), 0);
    this.extent = Math.max(max[0] - min[0], max[1] - min[1], 1.2);
  }

  setPose(pose: Pose) {
    const f = figureFor(this.ex, pose);
    let j = f.joints;
    if (this.body) {
      this.body.pose(j);
      j = { ...j, ...this.body.anchors() };
    }
    for (const p of this.body ? [] : f.parts) {
      const it = this.parts.get(p.id);
      if (!it) continue;
      if (p.kind === "blob") {
        const m = new THREE.Matrix4().makeBasis(v(j.lat), v(j.up), v(mul(j.fwd, -1)));
        m.scale(new THREE.Vector3(p.radii[0], p.radii[1], p.radii[2]));
        m.setPosition(v(p.at));
        if (p.id === "head" || /^delt|^hand/.test(p.id)) m.makeScale(p.radii[0], p.radii[1], p.radii[2]).setPosition(v(p.at));
        it.group.matrix.copy(m);
      } else {
        placeBetween(it.group, p.a, p.b);
        it.caps![0].position.copy(v(p.a));
        it.caps![1].position.copy(v(p.b));
      }
    }
    // equipment follows the hands
    const lat = v(j.lat);
    for (const [k, o] of this.gear) {
      const side = k.endsWith("R") ? "R" : "L";
      const hand = side === "L" ? j.handL : j.handR;
      if (k.startsWith("dumbbell") && /goblet/.test(this.ex.id)) {
        // one dumbbell held upright at the chest in both hands
        o.visible = side === "L";
        o.position.copy(v(lerp3(j.handL, j.handR, 0.5)));
        o.quaternion.identity();
      }
      else if (k.startsWith("dumbbell")) { o.position.copy(v(hand)); o.quaternion.setFromUnitVectors(Y, lat); }
      else if (k.startsWith("kettlebell")) { o.position.copy(v(hand)); o.visible = side === "L" || this.ex.equipment.filter((e) => e === "kettlebell").length > 1; }
      else if (k.startsWith("band")) { const anchor = add(hand, [-0.9, 0, 0]); placeBetween(o, anchor, hand); }
      else if (k === "barbell") { o.position.copy(v(lerp3(j.handL, j.handR, 0.5))); o.quaternion.setFromUnitVectors(Y, lat); }
      else if (k === "pullup_bar") { const top = Math.max(j.handL[1], j.handR[1], j.head[1] + 0.25); o.position.set(j.handL[0], top + 0.02, 0); o.quaternion.setFromUnitVectors(Y, lat); }
      else if (k === "bench") { o.position.set(j.pelvis[0] + 0.1, 0, 0); }
      else if (k === "machine") { o.position.set(j.pelvis[0], 0, 0); }
      else if (k === "machineSeat") {
        // only when the movement is done seated (hips well below standing height)
        const seated = j.pelvis[1] < 0.75;
        o.visible = seated;
        const y = Math.max(0.12, j.pelvis[1] - 0.12);
        o.position.set(j.pelvis[0] - 0.03, y, 0);
        o.scale.set(1, 1, 1);
        (o.children[1] as THREE.Object3D).scale.y = y; (o.children[1] as THREE.Object3D).position.y = -y / 2;
      }
      else if (k === "machineHandle") { o.position.copy(v(lerp3(j.handL, j.handR, 0.5))); o.quaternion.setFromUnitVectors(Y, lat); o.visible = /pulldown|row|press/.test(this.ex.id) && !/leg_press/.test(this.ex.id); }
    }
  }

  dispose() {
    this.body?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
    });
  }

  get gearList() { return this.gearKinds; }
}

/** Camera position for an azimuth (0 = in front of the figure, which faces +x). */
export function cameraFor(cam: THREE.PerspectiveCamera, center: THREE.Vector3, extent: number, azimuth: number) {
  const d = 1.0 * extent / Math.tan((cam.fov * Math.PI) / 360) / 2 + 0.6;
  cam.position.set(center.x + Math.cos(azimuth) * d, center.y + 0.35, center.z + Math.sin(azimuth) * d);
  cam.lookAt(center);
}
