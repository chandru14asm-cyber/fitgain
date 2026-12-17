"""
Convert the person's rigged toon model (Fitness_Model_Rigged.blend, Blender 5.x) into the phone-sized .glb
that FitGain loads for its exercise demos.

Run (Blender 5.1+ because the source file was saved by 5.0.3):
  blender -b Fitness_Model_Rigged.blend --python tools/blender/build_trainer.py -- <out.glb> [keep_vest]

What it does
- drops everything that is not needed on a phone (cameras, lights, ink overlays, lashes, the red vest unless "keep_vest"),
  so the worked muscles stay visible; removes the Blender-only outline/mask modifiers (the app draws its own ink outline)
- reduces the 169k-vertex body to about 30k vertices, keeps the skin weights
- renames the deform bones to FitGain's contract (hips, spine, chest, neck, head, upperarm_l ...) and keeps the finger bones
- splits the body skin into one material per muscle region (rg_<region>) so the app can light the worked muscles
- replaces the toon shader nodes (not exportable) with plain colours taken from the toon ramps; the app re-applies 3-step shading
"""
import bpy, math, os, sys
from collections import Counter
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
OUT = argv[0]
KEEP_VEST = "keep_vest" in argv

KEEP = {"CHR_Body": 0.2, "CHR_Hair": 0.7, "CHR_Beard": 0.35, "CHR_Brow.L": 1, "CHR_Brow.R": 1, "CHR_Eye.L": 1, "CHR_Eye.R": 1, "CLO_Shorts": 0.7}
if KEEP_VEST:
    KEEP["CLO_Vest"] = 0.5
arm = bpy.data.objects["RIG_Character"]
arm.data.pose_position = "REST"
for pb in arm.pose.bones:   # make sure nothing is posed
    pb.location = (0, 0, 0); pb.rotation_quaternion = (1, 0, 0, 0); pb.rotation_euler = (0, 0, 0); pb.scale = (1, 1, 1)

# ---------- remove what the phone does not need ----------
for o in list(bpy.data.objects):
    if o.type in ("CAMERA", "LIGHT") or (o.type == "MESH" and o.name not in KEEP):
        bpy.data.objects.remove(o, do_unlink=True)

view = bpy.context.view_layer
def override(o):
    return bpy.context.temp_override(object=o, active_object=o, selected_objects=[o], selected_editable_objects=[o])

# ---------- modifiers: drop outline/mask, decimate the heavy meshes ----------
for name, ratio in KEEP.items():
    o = bpy.data.objects[name]
    for m in list(o.modifiers):
        if m.type in ("SOLIDIFY", "MASK"):
            o.modifiers.remove(m)
    before = len(o.data.vertices)
    if o.data.shape_keys:   # facial shape keys are not used by the exercise demos and block decimation
        with override(o):
            bpy.ops.object.shape_key_remove(all=True, apply_mix=False)
    if ratio < 1:
        d = o.modifiers.new("dec", "DECIMATE")
        d.ratio = ratio
        with override(o):
            bpy.ops.object.modifier_move_to_index(modifier="dec", index=0)
            bpy.ops.object.modifier_apply(modifier="dec")
    print("TRAINER mesh", name, before, "->", len(o.data.vertices))

# ---------- bones: FitGain names ----------
RENAME = {"pelvis": "hips", "upper_arm.L": "upperarm_l", "upper_arm.R": "upperarm_r", "forearm.L": "forearm_l", "forearm.R": "forearm_r",
          "hand.L": "hand_l", "hand.R": "hand_r", "thigh.L": "thigh_l", "thigh.R": "thigh_r", "shin.L": "shin_l", "shin.R": "shin_r",
          "foot.L": "foot_l", "foot.R": "foot_r"}
for old, new in RENAME.items():
    arm.data.bones[old].name = new
body = bpy.data.objects["CHR_Body"]
assert "hips" in body.vertex_groups and "upperarm_l" in body.vertex_groups, "vertex groups were not renamed with the bones"

# ---------- materials ----------
def mat(name, rgb, rough=0.6):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1)
    b.inputs["Roughness"].default_value = rough
    return m
SKIN = (0.591, 0.275, 0.133)      # middle step of the model's own skin ramp
SIMPLE = {"CHR_Hair": ("hair", (0.03, 0.028, 0.032)), "CHR_Beard": ("beard", (0.04, 0.03, 0.032)),
          "CHR_Brow.L": ("brow", (0.04, 0.024, 0.023)), "CHR_Brow.R": ("brow", (0.04, 0.024, 0.023)),
          "CHR_Eye.L": ("eye", (0.93, 0.91, 0.88)), "CHR_Eye.R": ("eye", (0.93, 0.91, 0.88)),
          "CLO_Shorts": ("brief", (0.05, 0.055, 0.07)), "CLO_Vest": ("vest", (0.66, 0.047, 0.02))}
cache = {}
def shared(name, rgb):
    if name not in cache:
        cache[name] = mat(name, rgb)
    return cache[name]
for oname, (mname, rgb) in SIMPLE.items():
    o = bpy.data.objects.get(oname)
    if o:
        o.data.materials.clear()
        o.data.materials.append(shared(mname, rgb))
        for p in o.data.polygons:
            p.material_index = 0

# ---------- body: one material per muscle region ----------
REGIONS = ["delt_front", "delt_side", "chest", "biceps", "forearm_f", "abs", "obliques", "hip_flexors", "quads", "adductors", "calf_f",
           "traps", "delt_rear", "lats", "mid_back", "triceps", "forearm_b", "lower_back", "glutes", "hamstrings", "calves"]
body.data.materials.clear()
order = ["skin"] + ["rg_" + r for r in REGIONS]
for k in order:
    body.data.materials.append(mat(k, SKIN, 0.55))
gname = {g.index: g.name for g in body.vertex_groups}
mesh = body.data
bone = arm.data.bones
def head(n): return bone[n].head_local.copy()
def tail(n): return bone[n].tail_local.copy()
waist, shoulder = head("spine").z, head("clavicle.L").z
pec_z = waist + 0.52 * (shoulder - waist)
low_z = waist + 0.22 * (shoulder - waist)
trap_z = waist + 0.78 * (shoulder - waist)
crotch_z = head("thigh_l").z - 0.09
FINGERS = ("thumb", "index", "middle", "ring", "pinky")

def dominant(poly):
    votes = Counter()
    for vi in poly.vertices:
        gs = [x for x in mesh.vertices[vi].groups if gname[x.group] in bone]   # skip outline_weight / under_clothes
        if gs:
            g = max(gs, key=lambda x: x.weight)
            votes[gname[g.group]] += 1
    return votes.most_common(1)[0][0] if votes else "hips"

def region_for(poly):
    c, n = poly.center, poly.normal
    d = dominant(poly)
    base = d[:-2] if d.endswith(("_l", "_r", ".L", ".R")) else d
    side_l = d.endswith(("_l", ".L"))
    front, back, ax = n.y < -0.25, n.y > 0.25, abs(c.x)
    if base in ("head", "eye") or base.startswith("eye"): return "skin"
    if base == "neck": return "rg_traps" if (back and ax > 0.025) else "skin"
    if base.startswith(FINGERS) or base in ("hand", "toe", "foot"): return "skin"
    if base == "clavicle":
        return "rg_traps" if back or c.z > shoulder - 0.03 else "rg_chest" if front else "rg_delt_side"
    if base == "upper_arm" or base == "upperarm":
        n_ = "upperarm_" + ("l" if side_l else "r")
        sh = head(n_ if n_ in bone else "upper_arm." + ("L" if side_l else "R")); el = tail(n_ if n_ in bone else "upper_arm." + ("L" if side_l else "R"))
        t = (c - sh).dot((el - sh).normalized()) / (el - sh).length
        if t < 0.34:
            return "rg_delt_front" if n.y < -0.35 else "rg_delt_rear" if n.y > 0.35 else "rg_delt_side"
        # biceps face forward/up in rest pose, triceps backward
        return "rg_biceps" if n.y < 0.05 else "rg_triceps"
    if base == "forearm":
        return "rg_forearm_f" if n.y < 0.1 else "rg_forearm_b"
    if base in ("chest", "upper_chest", "spine"):
        if front:
            if c.z > pec_z and ax < 0.19: return "rg_chest"
            if ax < 0.085: return "rg_abs"
            return "rg_obliques"
        if back:
            if c.z > trap_z and ax < 0.14: return "rg_traps"
            if c.z < low_z: return "rg_lower_back"
            return "rg_lats" if ax > 0.075 else "rg_mid_back"
        return "rg_lats" if c.z > low_z else "rg_obliques"
    if base == "hips":
        return "rg_glutes" if back else "rg_hip_flexors" if front else "rg_obliques"
    if base == "thigh":
        sgn = 1 if side_l else -1
        inner = c.x * sgn < head("thigh_l").x - 0.045 and abs(n.x) > 0.45
        if back and c.z > crotch_z + 0.01 and ax < 0.17: return "rg_glutes"
        if inner: return "rg_adductors"
        return "rg_quads" if n.y <= 0.2 else "rg_hamstrings"
    if base == "shin":
        return "rg_calves" if n.y > -0.1 else "rg_calf_f"
    return "skin"

for poly in mesh.polygons:
    poly.material_index = order.index(region_for(poly))
    poly.use_smooth = True
print("TRAINER regions", dict(Counter(order[p.material_index] for p in mesh.polygons).most_common(8)))

for name in KEEP:
    o = bpy.data.objects.get(name)
    if o:
        for p in o.data.polygons:
            p.use_smooth = True

print("TRAINER height", round(max(v.co.z for v in mesh.vertices), 3), "bones", [b.name for b in arm.data.bones if b.use_deform][:14])

# ---------- export ----------
bpy.ops.object.select_all(action="DESELECT")
for o in bpy.data.objects:
    if o.type in ("MESH", "ARMATURE"):
        o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", use_selection=True, export_yup=True, export_skins=True, export_def_bones=True,
                          export_animations=False, export_morph=False, export_texcoords=False, export_normals=True,
                          export_draco_mesh_compression_enable=False)
print("TRAINER exported", OUT, os.path.getsize(OUT))
