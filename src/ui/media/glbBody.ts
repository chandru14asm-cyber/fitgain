import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { REGIONS, type Region } from "@/core/media/muscles";
import { liftPose, type Joints, type V3 } from "@/core/three/rig";
import { POSES, type Pose } from "@/core/library/poses";

/**
 * A rigged body made in Blender (a .glb file), posed from FitGain's own joint positions.
 *
 * Model contract (see docs/3d-model.md and tools/blender/):
 * - glTF binary, Y up, the body faces +Z (Blender's default -Y front), feet on the ground, about 1.75 m tall.
 * - Bones named hips, spine, chest, neck, head, upperarm_l/r, forearm_l/r, hand_l/r, thigh_l/r, shin_l/r, foot_l/r.
 *   Extra bones (fingers, toes) are allowed and simply follow their parents.
 * - Materials: "rg_<region>" for each muscle region (see REGIONS) so the app can colour worked muscles,
 *   anything else (skin, briefs, eyes) keeps its own colour.
 */

type Side = "l" | "r";
type JointKey = keyof Joints;

/** Bone → the two joints whose direction it should point along. Parents come first. */
const CHAIN: { bone: string; from: (s: "L" | "R") => JointKey; to: (s: "L" | "R") => JointKey; tip: string | null; side?: boolean }[] = [
  { bone: "spine", from: () => "pelvis", to: () => "chest", tip: "chest" },
  { bone: "chest", from: () => "chest", to: () => "neck", tip: "neck" },
  { bone: "neck", from: () => "neck", to: () => "head", tip: "head" },
  { bone: "upperarm", from: (s) => `shoulder${s}`, to: (s) => `elbow${s}`, tip: "forearm", side: true },
  { bone: "forearm", from: (s) => `elbow${s}`, to: (s) => `hand${s}`, tip: "hand", side: true },
  { bone: "thigh", from: (s) => `hip${s}`, to: (s) => `knee${s}`, tip: "shin", side: true },
  { bone: "shin", from: (s) => `knee${s}`, to: (s) => `ankle${s}`, tip: "foot", side: true },
  { bone: "foot", from: (s) => `ankle${s}`, to: (s) => `toe${s}`, tip: null, side: true },
];

export const REQUIRED_BONES = ["hips", "spine", "chest", "neck", "head", ...(["upperarm", "forearm", "hand", "thigh", "shin", "foot"] as const).flatMap((b) => [`${b}_l`, `${b}_r`])];

const v3 = (a: V3) => new THREE.Vector3(a[0], a[1], a[2]);

/** Hermes may lack TextDecoder, which GLTFLoader uses for the JSON chunk. */
function ensureTextDecoder() {
  const g = globalThis as { TextDecoder?: unknown };
  if (g.TextDecoder) return;
  class Utf8Decoder {
    decode(input?: ArrayBufferView | ArrayBuffer) {
      if (!input) return "";
      const b = input instanceof ArrayBuffer ? new Uint8Array(input) : new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
      let out = "", i = 0;
      while (i < b.length) {
        const c = b[i++];
        if (c < 0x80) out += String.fromCharCode(c);
        else if (c < 0xe0) out += String.fromCharCode(((c & 0x1f) << 6) | (b[i++] & 0x3f));
        else if (c < 0xf0) out += String.fromCharCode(((c & 0x0f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f));
        else { const cp = (((c & 0x07) << 18) | ((b[i++] & 0x3f) << 12) | ((b[i++] & 0x3f) << 6) | (b[i++] & 0x3f)) - 0x10000; out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)); }
      }
      return out;
    }
  }
  g.TextDecoder = Utf8Decoder;
}

let ramp: THREE.DataTexture | null = null;
/** Three light steps (shadow, mid, lit) for the toon look. */
function toonRamp() {
  if (!ramp) {
    ramp = new THREE.DataTexture(new Uint8Array([95, 95, 95, 255, 175, 175, 175, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
  }
  return ramp;
}

export function parseGlb(bytes: ArrayBuffer): Promise<GLTF> {
  ensureTextDecoder();
  return new Promise((resolve, reject) => new GLTFLoader().parse(bytes, "", resolve, reject));
}

interface Rest { worldQ: THREE.Quaternion; dir: THREE.Vector3; parentWorldQ: THREE.Quaternion }

export class GlbBody {
  readonly root = new THREE.Group();
  private bones = new Map<string, THREE.Bone>();
  private rest = new Map<string, Rest>();
  private hipsRestWorldQ = new THREE.Quaternion();
  private hipsOffset = new THREE.Vector3();
  private regionMats = new Map<Region, THREE.MeshStandardMaterial[]>();
  /** our rig's "L" joints sit at +z; this maps them onto the model's bone suffix. */
  private sideFor: Record<"L" | "R", Side> = { L: "l", R: "r" };

  constructor(gltf: GLTF, opts: { toon?: boolean } = {}) {
    const model = cloneSkinned(gltf.scene);
    const toon = opts.toon ?? true;
    const outlines: THREE.SkinnedMesh[] = [];
    // the model faces +Z; FitGain's rig faces +X
    model.rotation.y = Math.PI / 2;
    this.root.add(model);
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.set(o.name.toLowerCase(), o as THREE.Bone);
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.frustumCulled = false;
        const mats = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => {
          const src = m as THREE.MeshStandardMaterial;
          // anime-style flat shading: three tones instead of smooth light
          const c = (toon ? new THREE.MeshToonMaterial({ color: src.color.clone(), gradientMap: toonRamp(), name: src.name }) : src.clone()) as THREE.MeshStandardMaterial;
          const reg = /^rg_(.+?)(\.\d+)?$/.exec(m.name)?.[1] as Region | undefined;
          if (reg && (REGIONS as readonly string[]).includes(reg)) {
            const list = this.regionMats.get(reg) ?? [];
            list.push(c);
            this.regionMats.set(reg, list);
            c.userData.base = c.color.clone();
          }
          return c;
        });
        mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
        if (toon && (mesh as THREE.SkinnedMesh).isSkinnedMesh) outlines.push(mesh as THREE.SkinnedMesh);
      }
    });
    // dark ink outline: the same skinned body drawn slightly bigger, back faces only
    for (const m of outlines) {
      const ink = new THREE.MeshBasicMaterial({ color: 0x2a1f1c, side: THREE.BackSide });
      ink.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n  transformed += normalize( objectNormal ) * 0.008;");
      };
      const ol = new THREE.SkinnedMesh(m.geometry, ink);
      ol.bind(m.skeleton, m.bindMatrix);
      ol.frustumCulled = false;
      ol.position.copy(m.position); ol.quaternion.copy(m.quaternion); ol.scale.copy(m.scale);
      m.parent!.add(ol);
    }
    const missing = REQUIRED_BONES.filter((b) => !this.bones.has(b));
    if (missing.length) throw new Error(`3D model is missing bones: ${missing.join(", ")}`);
    this.root.updateMatrixWorld(true);
    const wp = (name: string) => this.bones.get(name)!.getWorldPosition(new THREE.Vector3());
    // fit the model's leg length to the poses' so feet stay on the floor whatever the model's proportions
    const stand0 = liftPose(POSES.stand as Pose);
    const legModel = wp("hips").y - wp("foot_l").y, legRig = stand0.pelvis[1] - stand0.ankleL[1];
    if (legModel > 0.2 && legRig > 0.2) {
      this.root.scale.setScalar(legRig / legModel);
      this.root.updateMatrixWorld(true);
    }
    if (wp("upperarm_l").z < wp("upperarm_r").z) this.sideFor = { L: "r", R: "l" };
    const stand = liftPose(POSES.stand as Pose);
    this.hipsOffset.copy(wp("hips")).sub(v3(stand.pelvis));
    this.hipsRestWorldQ = this.bones.get("hips")!.getWorldQuaternion(new THREE.Quaternion());
    for (const link of CHAIN) {
      for (const s of link.side ? (["l", "r"] as Side[]) : [null]) {
        const name = s ? `${link.bone}_${s}` : link.bone;
        const b = this.bones.get(name)!;
        const head = wp(name);
        const tipName = link.tip ? (s && link.side ? `${link.tip}_${s}` : link.tip) : null;
        const dir = tipName && this.bones.has(tipName) ? wp(tipName).sub(head).normalize() : new THREE.Vector3(1, -0.35, 0).normalize();
        this.rest.set(name, { worldQ: b.getWorldQuaternion(new THREE.Quaternion()), dir, parentWorldQ: b.parent!.getWorldQuaternion(new THREE.Quaternion()) });
      }
    }
  }

  /** Green for main muscles, orange for helpers, the model's own colour for the rest. */
  colour(levels: Map<Region, "primary" | "secondary">, colors: { primary: string; secondary: string }) {
    for (const [reg, mats] of this.regionMats) {
      const lv = levels.get(reg);
      for (const m of mats) {
        if (lv) m.color.set(lv === "primary" ? colors.primary : colors.secondary).lerp(m.userData.base as THREE.Color, 0.25);
        else m.color.copy(m.userData.base as THREE.Color);
      }
    }
  }

  /** Point each bone along FitGain's joint positions for this frame. */
  pose(j: Joints) {
    const hips = this.bones.get("hips")!;
    // torso orientation: rest frame (up +y, facing +x) to this frame's (up, fwd)
    const basis = (up: THREE.Vector3, fwd: THREE.Vector3) => {
      const lat = new THREE.Vector3().crossVectors(fwd, up).normalize();
      const f = new THREE.Vector3().crossVectors(up, lat).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(f, up, lat));
    };
    const hipsUp = v3(j.up);
    const turn = basis(hipsUp, v3(j.fwd)).multiply(basis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)).invert());
    const parentQ = hips.parent!.getWorldQuaternion(new THREE.Quaternion());
    hips.quaternion.copy(parentQ.clone().invert().multiply(turn.clone().multiply(this.hipsRestWorldQ)));
    const target = v3(j.pelvis).add(this.hipsOffset);
    hips.parent!.updateWorldMatrix(true, false);
    hips.position.copy(hips.parent!.worldToLocal(target));
    hips.updateMatrixWorld(true);

    for (const link of CHAIN) {
      for (const S of link.side ? (["L", "R"] as const) : (["L"] as const)) {
        const name = link.side ? `${link.bone}_${this.sideFor[S]}` : link.bone;
        const b = this.bones.get(name)!;
        const rest = this.rest.get(name)!;
        const a = v3(j[link.from(S)] as V3), z = v3(j[link.to(S)] as V3);
        const want = z.sub(a);
        if (want.lengthSq() < 1e-8) continue;
        want.normalize();
        b.parent!.updateWorldMatrix(true, false);
        const pq = b.parent!.getWorldQuaternion(new THREE.Quaternion());
        const delta = pq.clone().multiply(rest.parentWorldQ.clone().invert());
        const carried = delta.clone().multiply(rest.worldQ);
        const dir = rest.dir.clone().applyQuaternion(delta);
        const swing = new THREE.Quaternion().setFromUnitVectors(dir, want);
        const world = swing.multiply(carried);
        b.quaternion.copy(pq.invert().multiply(world));
        b.updateMatrixWorld(true);
      }
    }
  }

  /** Where the model's hands, head and pelvis actually are, so equipment sits in its hands. */
  anchors(): Pick<Joints, "handL" | "handR" | "head" | "pelvis"> {
    const at = (n: string, lead = 0): V3 => {
      const b = this.bones.get(n)!;
      const p = b.getWorldPosition(new THREE.Vector3());
      if (lead) {
        const fore = this.bones.get(n.replace("hand", "forearm"))!.getWorldPosition(new THREE.Vector3());
        p.add(p.clone().sub(fore).normalize().multiplyScalar(lead));
      }
      return [p.x, p.y, p.z];
    };
    return { handL: at(`hand_${this.sideFor.L}`, 0.07), handR: at(`hand_${this.sideFor.R}`, 0.07), head: at("head"), pelvis: at("hips") };
  }

  dispose() {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose());
    });
  }
}
