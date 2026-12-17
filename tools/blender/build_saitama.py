"""
Build FitGain's demo figure "Saitama" in Blender from the CC0 MakeHuman base mesh.

Run:  blender -b --factory-startup --python tools/blender/build_saitama.py -- <mpfb data dir> <out.glb> [preview_dir]

Only MakeHuman's CC0 data files are read (base.obj, .target.gz, rig/weights JSON from the MPFB repository).
No MPFB code is run. The result follows the model contract in docs/3d-model.md:
bones hips/spine/chest/neck/head/upperarm/forearm/hand/thigh/shin/foot (_l/_r), materials skin, brief, eye, rg_<region>.
"""
import bpy, bmesh, gzip, json, math, os, sys
import numpy as np
from mathutils import Vector

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)

argv = sys.argv[sys.argv.index("--") + 1:]
DATA, OUT = argv[0], argv[1]
PREVIEW = argv[2] if len(argv) > 2 and argv[2] != "-" else None
VARIANT = argv[3] if len(argv) > 3 else "classic"   # classic: peach skin, navy briefs; gold: golden skin, grey shorts

# ---------- body shape: lean, defined, athletic adult man ----------
MUSCLE, WEIGHT = 1.0, 0.22          # MakeHuman macro values (0.5 = average)
EXTRA = {                             # local modifiers, all CC0 MakeHuman targets
    "stomach/stomach-tone-incr": 1.0,
    "stomach/stomach-pregnant-decr": 0.6,
    "torso/torso-vshape-incr": 0.5,
    "torso/torso-muscle-pectoral-incr": 0.85,
    "torso/torso-muscle-dorsi-incr": 0.6,
    "torso/measure-waist-circ-decr": 0.45,
    "arms/l-upperarm-muscle-incr": 0.8, "arms/r-upperarm-muscle-incr": 0.8,
    "arms/l-upperarm-shoulder-muscle-incr": 0.8, "arms/r-upperarm-shoulder-muscle-incr": 0.8,
    "arms/l-lowerarm-muscle-incr": 0.6, "arms/r-lowerarm-muscle-incr": 0.6,
    "legs/l-upperleg-muscle-incr": 0.75, "legs/r-upperleg-muscle-incr": 0.75,
    "legs/l-lowerleg-muscle-incr": 0.6, "legs/r-lowerleg-muscle-incr": 0.6,
}

def parse_obj(path):
    vs, faces, group = [], [], None
    for line in open(path):
        if line.startswith("v "):
            vs.append([float(x) for x in line.split()[1:4]])
        elif line.startswith("g "):
            group = line.split()[1]
        elif line.startswith("f "):
            faces.append(([int(t.split("/")[0]) - 1 for t in line.split()[1:]], group))
    return np.array(vs), faces

def load_target(rel):
    off = {}
    with gzip.open(os.path.join(DATA, "targets", rel + ".target.gz"), "rt") as f:
        for line in f:
            p = line.split()
            if len(p) == 4 and not line.startswith("#"):
                off[int(p[0])] = (float(p[1]), float(p[2]), float(p[3]))
    return off

def apply(co, rel, w):
    if abs(w) < 1e-6:
        return
    t = load_target(rel)
    if not t:
        return
    idx = np.fromiter(t.keys(), int)
    co[idx] += w * np.array(list(t.values()))

def split(v, lo, mid, hi):
    """MakeHuman macro weights for a value 0..1 with average at 0.5."""
    if v < 0.5:
        return {lo: 1 - v / 0.5, mid: v / 0.5}
    return {mid: 1 - (v - 0.5) / 0.5, hi: (v - 0.5) / 0.5}

co, faces = parse_obj(os.path.join(DATA, "3dobjs", "base.obj"))
mus = split(MUSCLE, "minmuscle", "averagemuscle", "maxmuscle")
wei = split(WEIGHT, "minweight", "averageweight", "maxweight")
for race in ("african", "asian", "caucasian"):
    apply(co, f"macrodetails/{race}-male-young", 1 / 3)
for m, wm in mus.items():
    for w, ww in wei.items():
        apply(co, f"macrodetails/universal-male-young-{m}-{w}", wm * ww)
        apply(co, f"macrodetails/proportions/male-young-{m}-{w}-idealproportions", wm * ww)
for rel, w in EXTRA.items():
    apply(co, rel, w)

# MakeHuman: Y up, decimetres, facing +Z  ->  Blender: Z up, metres, facing -Y
bco = np.stack([co[:, 0], -co[:, 2], co[:, 1]], 1) * 0.1
ground = None

groups = {}
for f, g in faces:
    groups.setdefault(g, set()).update(f)
def centre(g):
    ids = sorted(groups[g])
    return Vector(bco[ids].mean(0))
ground = centre("joint-ground").z
bco[:, 2] -= ground

# ---------- carve a six-pack and chest line (small inward dents on the front of the stomach) ----------
def carve(bco, body):
    P = bco[body]
    navel = centre("joint-spine-4").z + 0.005
    zc = centre("joint-spine-1").z
    front_y = np.percentile(P[(np.abs(P[:, 0]) < 0.05) & (P[:, 2] > navel - 0.05) & (P[:, 2] < zc)][:, 1], 10)
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    zlo, zhi = navel - 0.06, zc - 0.035
    on = (np.abs(x) < 0.095) & (z > zlo) & (z < zhi) & (y < front_y + 0.045)
    g = np.exp(-(x / 0.006) ** 2)                      # line down the middle
    for k in np.linspace(zlo + 0.07, zhi - 0.015, 3):   # three cross lines
        g = np.maximum(g, 0.8 * np.exp(-((z - k) / 0.007) ** 2) * (np.abs(x) < 0.085))
    g = np.maximum(g, 0.9 * np.exp(-((np.abs(x) - 0.088) / 0.008) ** 2))   # outer edge of the abs
    d = 0.0055 * g * on
    bco[body, 1] += d                                    # +Y is into the body (front faces -Y)
    # lower edge of the chest
    chest_z = zc + 0.02
    on2 = (np.abs(x) < 0.16) & (np.abs(z - (chest_z + 0.03 * (np.abs(x) / 0.16) ** 2)) < 0.02) & (y < front_y + 0.06)
    bco[body, 1] += 0.004 * on2 * np.exp(-((z - chest_z - 0.03 * (np.abs(x) / 0.16) ** 2) / 0.008) ** 2)
    print("SAITAMA joints", {k: round(centre(k).z, 3) for k in ["joint-pelvis", "joint-spine-4", "joint-spine-3", "joint-spine-2", "joint-spine-1", "joint-neck"]})
    print("SAITAMA carved", int(on.sum()), int(on2.sum()), "navel", round(navel, 3), "chest", round(zc, 3))

# ---------- mesh: body and eyes only ----------
keep = [(f, g) for f, g in faces if g in ("body", "helper-l-eye", "helper-r-eye")]
mesh = bpy.data.meshes.new("Saitama")
mesh.from_pydata([tuple(v) for v in bco], [], [f for f, _ in keep])
mesh.update()
obj = bpy.data.objects.new("Saitama", mesh)
bpy.context.scene.collection.objects.link(obj)

# ---------- armature from the game-engine rig ----------
rig = json.load(open(os.path.join(DATA, "rigs", "standard", "rig.game_engine.json")))
RENAME = {"pelvis": "hips", "spine_01": "spine", "spine_03": "chest", "neck_01": "neck", "lowerarm_l": "forearm_l", "lowerarm_r": "forearm_r", "calf_l": "shin_l", "calf_r": "shin_r", "Root": "root"}
def jpos(spec):
    if spec["strategy"] == "CUBE":
        return centre(spec["cube_name"])
    return Vector(bco[spec["vertex_indices"]].mean(0))
arm = bpy.data.armatures.new("SaitamaRig")
aobj = bpy.data.objects.new("SaitamaRig", arm)
bpy.context.scene.collection.objects.link(aobj)
bpy.context.view_layer.objects.active = aobj
bpy.ops.object.mode_set(mode="EDIT")
for name, b in rig.items():
    eb = arm.edit_bones.new(RENAME.get(name, name))
    eb.head, eb.tail = jpos(b["head"]), jpos(b["tail"])
    if (eb.tail - eb.head).length < 1e-4:
        eb.tail = eb.head + Vector((0, 0, 0.02))
    eb.roll = b.get("roll", 0)
for name, b in rig.items():
    if b["parent"]:
        arm.edit_bones[RENAME.get(name, name)].parent = arm.edit_bones[RENAME.get(b["parent"], b["parent"])]
bpy.ops.object.mode_set(mode="OBJECT")

# ---------- skin weights ----------
weights = json.load(open(os.path.join(DATA, "rigs", "standard", "weights.game_engine.json")))["weights"]
nverts = len(mesh.vertices)
dominant = np.full(nverts, -1)
best = np.zeros(nverts)
bone_names = []
for bone, pairs in weights.items():
    bn = RENAME.get(bone, bone)
    vg = obj.vertex_groups.new(name=bn)
    bi = len(bone_names); bone_names.append(bn)
    for vi, w in pairs:
        if vi < nverts:
            vg.add([vi], w, "REPLACE")
            if w > best[vi]:
                best[vi], dominant[vi] = w, bi
# the eyes ride on the head bone
eye_ids = sorted(groups["helper-l-eye"] | groups["helper-r-eye"])
obj.vertex_groups["head"].add(eye_ids, 1.0, "REPLACE")
mod = obj.modifiers.new("Armature", "ARMATURE"); mod.object = aobj
obj.parent = aobj

# ---------- materials: skin, brief, eyes, and one per muscle region ----------
def mat(name, rgb, rough=0.6):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*rgb, 1)
    bsdf.inputs["Roughness"].default_value = rough
    return m
SKIN = (0.93, 0.74, 0.64) if VARIANT == "classic" else (0.96, 0.70, 0.13)
mats = {"skin": mat("skin", SKIN, 0.55), "brief": mat("brief", (0.03, 0.04, 0.16) if VARIANT == "classic" else (0.16, 0.16, 0.18), 0.8), "eye": mat("eye", (0.92, 0.92, 0.9), 0.3)}
REGIONS = ["delt_front", "delt_side", "chest", "biceps", "forearm_f", "abs", "obliques", "hip_flexors", "quads", "adductors", "calf_f",
           "traps", "delt_rear", "lats", "mid_back", "triceps", "forearm_b", "lower_back", "glutes", "hamstrings", "calves"]
for r in REGIONS:
    mats["rg_" + r] = mat("rg_" + r, SKIN, 0.55)   # same skin colour; the app tints worked muscles
order = list(mats)
for k in order:
    obj.data.materials.append(mats[k])

B = {n: aobj.data.bones[n] for n in bone_names if n in aobj.data.bones}
def bhead(n): return aobj.data.bones[n].head_local
pel, chest, neck = bhead("hips"), bhead("chest"), bhead("neck")
crotch_z = min(bhead("thigh_l").z, bhead("thigh_r").z) - 0.09
waist_band = pel.z + 0.035
def region_for(face):
    c = face.center; n = face.normal
    eyes = all(v in eye_set for v in face.vertices)
    if eyes: return "eye"
    doms = [bone_names[dominant[v]] for v in face.vertices if dominant[v] >= 0]
    if not doms: return "skin"
    d = max(set(doms), key=doms.count)
    front = n.y < -0.25; back = n.y > 0.25
    ax = abs(c.x)
    # briefs: from the waist band down to just below the crotch, cut higher on the hips at the side
    side_lift = 0.75 * max(0.0, ax - 0.045) + 2.2 * max(0.0, ax - 0.11) ** 2
    if VARIANT == "gold":
        knee = bhead("shin_l").z
        hem = knee + 0.55 * (crotch_z + 0.09 - knee)
        if d in ("hips", "thigh_l", "thigh_r", "spine") and hem < c.z < waist_band:
            return "brief"
    elif d in ("hips", "thigh_l", "thigh_r", "spine") and crotch_z + side_lift < c.z < waist_band and ax < 0.2:
        return "brief"
    base = d.rstrip("_lr") if d.endswith(("_l", "_r")) else d
    if base in ("head", "neck"): return "rg_traps" if (back and c.z < bhead("head").z - 0.02 and ax > 0.03) else "skin"
    if base in ("hand",) or base.startswith(("thumb", "index", "middle", "ring", "pinky")): return "skin"
    if base in ("foot", "ball"): return "skin"
    if base == "clavicle":
        return "rg_traps" if back or c.z > neck.z - 0.04 else "rg_chest" if front else "rg_delt_side"
    if base == "upperarm":
        sh = bhead(d); el = aobj.data.bones[d].tail_local
        t = (c - sh).dot((el - sh).normalized()) / (el - sh).length
        if t < 0.32:
            return "rg_delt_front" if n.y < -0.35 else "rg_delt_rear" if n.y > 0.35 else "rg_delt_side"
        return "rg_biceps" if n.y < 0 else "rg_triceps"
    if base == "forearm":
        return "rg_forearm_f" if n.z > 0 else "rg_forearm_b"
    if base == "chest" or base == "spine_02":
        if front: return "rg_chest" if c.z > chest.z - 0.02 and ax < 0.17 else "rg_abs" if ax < 0.075 else "rg_obliques"
        if back: return "rg_traps" if c.z > chest.z + 0.06 and ax < 0.13 else "rg_lats" if ax > 0.06 else "rg_mid_back"
        return "rg_lats"
    if base == "spine":
        if front: return "rg_abs" if ax < 0.075 else "rg_obliques"
        if back: return "rg_lower_back"
        return "rg_obliques"
    if base == "hips":
        return "rg_glutes" if back else "rg_hip_flexors" if front else "rg_obliques"
    if base == "thigh":
        inner = (c.x * (1 if d.endswith("_l") else -1)) < bhead(d).x * (1 if d.endswith("_l") else -1) - 0.02 and abs(n.x) > 0.45
        if c.z > crotch_z + 0.02 and back and ax < 0.16: return "rg_glutes"
        if inner: return "rg_adductors"
        return "rg_quads" if n.y <= 0.15 else "rg_hamstrings"
    if base == "shin":
        return "rg_calves" if n.y > -0.1 else "rg_calf_f"
    return "skin"
# finer faces around the briefs so their edges are smooth, not stepped
bm = bmesh.new(); bm.from_mesh(mesh)
band = [] if VARIANT == "gold" else [e for e in bm.edges if all(crotch_z - 0.12 < v.co.z < waist_band + 0.06 and abs(v.co.x) < 0.24 for v in e.verts)]
bmesh.ops.subdivide_edges(bm, edges=band, cuts=2, use_grid_fill=True)
torso_front = [e for e in bm.edges if all(waist_band - 0.04 < v.co.z < chest.z + 0.16 and abs(v.co.x) < 0.2 and v.co.y < chest.y - 0.02 for v in e.verts)]
bmesh.ops.subdivide_edges(bm, edges=torso_front, cuts=2, use_grid_fill=True)
bm.to_mesh(mesh); bm.free(); mesh.update()
eye_set_pre = set(eye_ids)
coords = np.array([v.co[:] for v in mesh.vertices])
body_ids = np.array([i for i in range(len(coords)) if i not in eye_set_pre])
carve(coords, body_ids)
for i in body_ids:
    mesh.vertices[i].co = coords[i]
mesh.update()
nverts = len(mesh.vertices)
dominant = np.full(nverts, -1); best = np.zeros(nverts)
gi = {g.index: g.name for g in obj.vertex_groups}
for v in mesh.vertices:
    for g in v.groups:
        if g.weight > best[v.index]:
            best[v.index] = g.weight; dominant[v.index] = bone_names.index(gi[g.group]) if gi[g.group] in bone_names else -1
eye_set = set(eye_ids)
for poly in mesh.polygons:
    poly.material_index = order.index(region_for(poly))
    poly.use_smooth = True

# tidy: drop vertices that belong to no kept face (helpers, joint cubes)
bpy.context.view_layer.objects.active = obj
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.mesh.delete_loose(use_verts=True, use_edges=True, use_faces=False)
bpy.ops.object.mode_set(mode="OBJECT")

h = max(v.co.z for v in mesh.vertices)
print("SAITAMA height m", round(h, 3), "verts", len(mesh.vertices), "faces", len(mesh.polygons))

# ---------- export ----------
bpy.ops.object.select_all(action="DESELECT")
obj.select_set(True); aobj.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_skins=True,
                          export_animations=False, export_morph=False, export_texcoords=False, export_normals=True,
                          export_draco_mesh_compression_enable=False)
print("SAITAMA exported", OUT, os.path.getsize(OUT))

# ---------- preview renders ----------
if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.samples = 48
    sc.cycles.device = "CPU"
    sc.cycles.use_denoising = False
    sc.cycles.samples = 96
    sc.render.resolution_x, sc.render.resolution_y = 600, 1000
    sc.render.film_transparent = False
    sc.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w"); sc.world = world; world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.93, 0.95, 0.94, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.22
    def light(name, loc, energy, size=2):
        L = bpy.data.lights.new(name, "AREA"); L.energy = energy; L.size = size
        o = bpy.data.objects.new(name, L); o.location = loc
        o.rotation_euler = (Vector((0, 0, 0.95)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        sc.collection.objects.link(o)
    light("key", (2.4, -2.6, 2.6), 150, 1.2); light("fill", (-3, -2, 1.2), 35); light("rim", (-1.5, 3.5, 2.5), 140, 1)
    camd = bpy.data.cameras.new("cam"); camd.lens = 70
    cam = bpy.data.objects.new("cam", camd); sc.collection.objects.link(cam); sc.camera = cam
    for label, az in (("front", 0), ("three-quarter", 35), ("side", 90), ("back", 180)):
        a = math.radians(az); d = 7.2
        cam.location = (math.sin(a) * d, -math.cos(a) * d, 0.95)
        cam.rotation_euler = (Vector((0, 0, 0.92)) - cam.location).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(PREVIEW, f"saitama-{label}.png")
        bpy.ops.render.render(write_still=True)
    print("SAITAMA previews", PREVIEW)
