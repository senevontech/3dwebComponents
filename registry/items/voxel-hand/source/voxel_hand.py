"""
Voxel Hand: source generator for registry/items/voxel-hand.

Builds the model in Blender from code, so it can be rebuilt and tweaked reproducibly:
  * a right hand voxelized into small bevelled, textured cubes (one mesh, one material)
  * a 16-bone armature (Wrist, Palm, 3 bones per finger, 3 for the thumb), each cube rigidly
    skinned to one bone
  * a baked "Gestures" action: open -> fist -> point -> peace -> open + wave (frames 0-240 @ 24 fps)
  * a 2x2 texture atlas (base color + normal map) generated with numpy and packed into the .blend

Run headless (no UI, no add-ons needed), from the repo root:

  blender --background --factory-startup --python registry/items/voxel-hand/source/voxel_hand.py -- \
    registry/items/voxel-hand/source/voxel-hand.glb [out.blend] [preview_dir]
  pnpm registry:compress voxel-hand     # required: the build only accepts compressed sources

This script is the source of truth. The .blend is optional and git-ignored: pass a path to get one
to open in Blender, and rebuild it from here whenever you need it.

Axes (Blender): +Z up, palm faces -Y (towards a camera at -Y), thumb on +X.
The glTF exporter converts to +Y up, so in three.js the palm faces +Z.
"""

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Quaternion, Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT_GLB = os.path.abspath(argv[0]) if argv else os.path.join(os.path.dirname(__file__), "voxel-hand.glb")
OUT_BLEND = os.path.abspath(argv[1]) if len(argv) > 1 and argv[1] else None
PREVIEW_DIR = os.path.abspath(argv[2]) if len(argv) > 2 and argv[2] else None

PITCH = 0.04  # voxel grid spacing (m)
CUBE = 0.0355  # cube edge; the rest is the gap between cubes
SEED = 7
FPS = 24

rng = random.Random(SEED)

# ---------------------------------------------------------------------------
# Hand layout (rest pose = relaxed open hand)
# ---------------------------------------------------------------------------


def rot_y(v, deg):
    """Rotate a vector about +Y (positive tilts +Z towards +X)."""
    return Quaternion((0, 1, 0), math.radians(deg)) @ Vector(v)


# name, MCP joint, splay (deg, + = towards thumb), length, radius, segment ratios
FINGERS = [
    ("Index", (0.36, 0.0, 1.00), 3.0, 0.64, 0.095, (0.45, 0.30, 0.25)),
    ("Middle", (0.12, 0.0, 1.03), 0.5, 0.72, 0.098, (0.45, 0.30, 0.25)),
    ("Ring", (-0.12, 0.0, 1.00), -2.0, 0.67, 0.095, (0.45, 0.30, 0.25)),
    ("Pinky", (-0.34, 0.0, 0.93), -6.0, 0.52, 0.085, (0.44, 0.30, 0.26)),
]
# Thumb joints: CMC, MCP, IP, tip; radii per segment
THUMB = [(0.24, -0.03, 0.38), (0.50, -0.09, 0.60), (0.65, -0.12, 0.77), (0.76, -0.13, 0.93)]
THUMB_R = (0.12, 0.105, 0.095)

PALM_NORMAL = Vector((0, -1, 0))  # palm side


def finger_joints(base, splay, length, ratios):
    d = rot_y((0, 0, 1), splay).normalized()
    pts = [Vector(base)]
    for r in ratios:
        pts.append(pts[-1] + d * (length * r))
    return pts, d


# Bones: name -> (head, tail, parent)
BONES = {
    "Wrist": (Vector((0, 0, 0.0)), Vector((0, 0, 0.34)), None),
    "Palm": (Vector((0, 0, 0.34)), Vector((0, 0, 0.98)), "Wrist"),
}
FINGER_DIR = {}
for name, base, splay, length, radius, ratios in FINGERS:
    pts, d = finger_joints(base, splay, length, ratios)
    FINGER_DIR[name] = d
    parent = "Palm"
    for i in range(3):
        bname = f"{name}{i + 1}"
        BONES[bname] = (pts[i], pts[i + 1], parent)
        parent = bname
parent = "Palm"
for i in range(3):
    bname = f"Thumb{i + 1}"
    BONES[bname] = (Vector(THUMB[i]), Vector(THUMB[i + 1]), parent)
    parent = bname

# ---------------------------------------------------------------------------
# Signed distance fields (numpy, vectorized over voxel centers)
# ---------------------------------------------------------------------------


def sd_capsule(P, a, b, r):
    a = np.array(a, dtype=np.float64)
    b = np.array(b, dtype=np.float64)
    pa = P - a
    ba = b - a
    t = (pa @ ba) / (ba @ ba)
    h = np.clip(t, 0.0, 1.0)
    return np.linalg.norm(pa - np.outer(h, ba), axis=1) - r, t


def sd_round_box(P, center, half, r):
    q = np.abs(P - np.array(center)) - (np.array(half) - r)
    outside = np.linalg.norm(np.maximum(q, 0.0), axis=1)
    inside = np.minimum(np.max(q, axis=1), 0.0)
    return outside + inside - r


def sd_palm(P):
    # Tapers towards the wrist and is slightly thinner at the finger edge.
    z = P[:, 2]
    k = np.clip((z - 0.30) / 0.76, 0.0, 1.0)
    hx = 0.38 + 0.08 * k
    Q = P.copy()
    Q[:, 0] = (P[:, 0] - 0.03 * k) * (0.46 / hx)
    return sd_round_box(Q, (0.0, 0.0, 0.69), (0.46, 0.13, 0.38), 0.045)


def sd_wrist(P):
    return sd_round_box(P, (0.0, 0.0, 0.17), (0.31, 0.155, 0.22), 0.06)


def build_voxels():
    xs = np.arange(-0.64, 0.96, PITCH)
    ys = np.arange(-0.32, 0.33, PITCH)
    zs = np.arange(PITCH / 2, 1.85, PITCH)
    gx, gy, gz = np.meshgrid(xs, ys, zs, indexing="ij")
    P = np.stack([gx.ravel(), gy.ravel(), gz.ravel()], axis=1)

    parts = []  # (bone, distance for inclusion, distance for assignment)
    d = sd_wrist(P)
    parts.append(("Wrist", d, d))
    d_palm = sd_palm(P)
    parts.append(("Palm", d_palm, d_palm))
    for name, base, splay, length, radius, ratios in FINGERS:
        pts, _ = finger_joints(base, splay, length, ratios)
        for i in range(3):
            r = radius * (1.0 - 0.06 * i)
            d, t = sd_capsule(P, pts[i], pts[i + 1], r)
            assign = d.copy()
            if i == 0:
                # Knuckle rule: everything inside the palm block stays with the palm, so the
                # seam between palm and finger sits on the palm's top edge, like a real knuckle.
                assign[(t < -0.02) | (d_palm < -0.015)] = np.inf
            parts.append((f"{name}{i + 1}", d, assign))
    for i in range(3):
        d, t = sd_capsule(P, THUMB[i], THUMB[i + 1], THUMB_R[i])
        parts.append((f"Thumb{i + 1}", d, d))

    inc = np.min(np.stack([p[1] for p in parts]), axis=0)
    asg = np.argmin(np.stack([p[2] for p in parts]), axis=0)
    inside = inc < 0.0

    shape = gx.shape
    occ = inside.reshape(shape)
    bone_idx = asg.reshape(shape)

    # Hollow the palm and wrist: drop cubes whose 6 neighbours are all present.
    # Fingers stay solid so bent joints never show an empty core.
    pad = np.pad(occ, 1)
    interior = (
        pad[2:, 1:-1, 1:-1] & pad[:-2, 1:-1, 1:-1]
        & pad[1:-1, 2:, 1:-1] & pad[1:-1, :-2, 1:-1]
        & pad[1:-1, 1:-1, 2:] & pad[1:-1, 1:-1, :-2]
    )
    hollow_bones = {0, 1}  # Wrist, Palm
    is_hollow_bone = np.isin(bone_idx, list(hollow_bones))
    keep = occ & ~(interior & is_hollow_bone)

    idx = np.argwhere(keep)
    centers = np.stack([xs[idx[:, 0]], ys[idx[:, 1]], zs[idx[:, 2]]], axis=1)
    bones = [parts[i][0] for i in bone_idx[keep]]
    # Distance to the surface, used for colour (tips and edges get the accent).
    depth = -inc.reshape(shape)[keep]
    return centers, bones, depth


# ---------------------------------------------------------------------------
# Texture atlas: 2x2 tiles of 256 px. Base colour + OpenGL normal map.
# ---------------------------------------------------------------------------

TILE = 256
ATLAS = TILE * 2
UV_PAD = 6 / ATLAS


def value_noise(size, cells, nrng, cells_y=None):
    cy = cells_y or cells
    g = nrng.random((cy, cells))

    def axis(n, c):
        x = np.arange(n) * c / n
        i0 = np.floor(x).astype(int)
        f = x - i0
        return i0 % c, (i0 + 1) % c, f * f * (3 - 2 * f)

    x0, x1, fx = axis(size, cells)
    y0, y1, fy = axis(size, cy)
    a = g[y0][:, x0]
    b = g[y0][:, x1]
    c = g[y1][:, x0]
    d = g[y1][:, x1]
    fx = fx[None, :]
    fy = fy[:, None]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(size, nrng, octaves=((4, 0.45), (8, 0.25), (16, 0.16), (32, 0.09), (64, 0.05))):
    out = np.zeros((size, size))
    for cells, amp in octaves:
        out += value_noise(size, cells, nrng) * amp
    return out / sum(a for _, a in octaves)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def make_tile(kind, nrng):
    x = np.arange(TILE) + 0.5
    dx = np.minimum(x, TILE - x)
    d = np.minimum(dx[None, :], dx[:, None])  # px to the nearest edge

    grain = fbm(TILE, nrng)
    fine = value_noise(TILE, 96, nrng)
    height = smoothstep(0, 26, d) + 0.05 * grain + 0.02 * fine
    albedo = 0.90 + 0.12 * (grain - 0.5) * 2 + 0.05 * (fine - 0.5)

    if kind == 1:  # speckled stone
        pits = (value_noise(TILE, 40, nrng) > 0.78).astype(float)
        pits = pits * smoothstep(0.78, 0.9, value_noise(TILE, 40, nrng) + 0.2)
        height -= 0.12 * pits
        albedo -= 0.22 * pits
    elif kind == 2:  # brushed
        streak = value_noise(TILE, 3, nrng, cells_y=128)
        height += 0.05 * streak
        albedo += 0.10 * (streak - 0.5)
    elif kind == 3:  # inset panel
        groove = np.exp(-(((d - 58) / 5.0) ** 2))
        height -= 0.35 * groove
        albedo -= 0.20 * groove

    # Edge wear: darker rim, slightly lighter just inside it.
    albedo *= 0.74 + 0.26 * smoothstep(1, 10, d)
    albedo += 0.05 * np.exp(-(((d - 18) / 6.0) ** 2))
    albedo = np.clip(albedo, 0.0, 1.0)

    gy, gx = np.gradient(height)
    strength = 9.0
    n = np.stack([-gx * strength, -gy * strength, np.ones_like(height)], axis=-1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return albedo, n * 0.5 + 0.5


def make_atlas():
    nrng = np.random.default_rng(SEED)
    base = np.zeros((ATLAS, ATLAS))
    normal = np.zeros((ATLAS, ATLAS, 3))
    for k in range(4):
        tx, ty = k % 2, k // 2
        a, n = make_tile(k, nrng)
        base[ty * TILE:(ty + 1) * TILE, tx * TILE:(tx + 1) * TILE] = a
        normal[ty * TILE:(ty + 1) * TILE, tx * TILE:(tx + 1) * TILE] = n

    def to_image(name, rgb, non_color):
        img = bpy.data.images.new(name, ATLAS, ATLAS, alpha=False)
        rgba = np.ones((ATLAS, ATLAS, 4), dtype=np.float32)
        rgba[..., :3] = rgb
        img.pixels.foreach_set(rgba.ravel())
        if non_color:
            img.colorspace_settings.name = "Non-Color"
        img.file_format = "PNG"
        img.pack()
        return img

    # Base colour is authored as linear grey; convert to sRGB for the colour texture.
    srgb = np.where(base <= 0.0031308, base * 12.92, 1.055 * np.power(base, 1 / 2.4) - 0.055)
    return (
        to_image("VoxelHand_BaseColor", np.repeat(srgb[..., None], 3, axis=-1), False),
        to_image("VoxelHand_Normal", normal, True),
    )


# ---------------------------------------------------------------------------
# Scene
# ---------------------------------------------------------------------------


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 0
    scene.frame_end = 240
    return scene


def make_material(base_img, normal_img):
    mat = bpy.data.materials.new("VoxelHand")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = 0.55
    bsdf.inputs["Metallic"].default_value = 0.0

    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = base_img
    tex.location = (-700, 300)
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Color"
    vcol.location = (-700, 0)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.location = (-350, 200)
    mix.inputs[0].default_value = 1.0
    rgba_in = [s for s in mix.inputs if s.type == "RGBA"]
    rgba_out = next(s for s in mix.outputs if s.type == "RGBA")
    nt.links.new(tex.outputs["Color"], rgba_in[0])
    nt.links.new(vcol.outputs["Color"], rgba_in[1])
    nt.links.new(rgba_out, bsdf.inputs["Base Color"])

    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = normal_img
    ntex.location = (-700, -300)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.location = (-350, -300)
    nmap.inputs["Strength"].default_value = 1.0
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


CLAY = np.array([0.86, 0.80, 0.72])  # linear
ACCENT = np.array([0.98, 0.45, 0.02])

# Cube corners: index = x + 2y + 4z; faces wound counter-clockwise from outside.
FACES = [(0, 4, 6, 2), (1, 3, 7, 5), (0, 1, 5, 4), (2, 6, 7, 3), (0, 2, 3, 1), (4, 5, 7, 6)]
CORNER_UV = [(0, 0), (1, 0), (1, 1), (0, 1)]


def make_mesh(centers, bones, depth, material):
    mesh = bpy.data.meshes.new("VoxelHand")
    obj = bpy.data.objects.new("VoxelHand", mesh)
    bpy.context.scene.collection.objects.link(obj)
    group_index = {name: obj.vertex_groups.new(name=name).index for name in BONES}

    bm = bmesh.new()
    deform = bm.verts.layers.deform.verify()
    uv = bm.loops.layers.uv.new("UVMap")
    col = bm.loops.layers.float_color.new("Color")

    h = CUBE / 2
    tips = {f"{n}3" for n, *_ in FINGERS} | {"Thumb3"}
    for c, bone, dep in zip(centers, bones, depth):
        cx, cy, cz = c
        vs = []
        for i in range(8):
            v = bm.verts.new((cx + (h if i & 1 else -h), cy + (h if i & 2 else -h), cz + (h if i & 4 else -h)))
            v[deform][group_index[bone]] = 1.0
            vs.append(v)

        shade = 0.82 + 0.18 * rng.random()
        accent = rng.random() < (0.22 if bone in tips else 0.045)
        rgb = ACCENT * (0.85 + 0.15 * rng.random()) if accent else CLAY * shade
        color = (*rgb, 1.0)
        tile = rng.randrange(4)
        tx, ty = (tile % 2) * 0.5, (tile // 2) * 0.5
        for face in FACES:
            f = bm.faces.new([vs[i] for i in face])
            f.smooth = False
            rot = rng.randrange(4)
            for k, loop in enumerate(f.loops):
                u, v = CORNER_UV[(k + rot) % 4]
                loop[uv].uv = (tx + UV_PAD + u * (0.5 - 2 * UV_PAD), ty + UV_PAD + v * (0.5 - 2 * UV_PAD))
                loop[col] = color
            f.material_index = 0

    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    mesh.color_attributes.active_color_name = "Color"
    mesh.color_attributes.render_color_index = mesh.color_attributes.active_color_index
    return obj


def make_armature():
    arm = bpy.data.armatures.new("HandRig")
    obj = bpy.data.objects.new("HandRig", arm)
    bpy.context.scene.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    for name, (head, tail, parent) in BONES.items():
        eb = arm.edit_bones.new(name)
        eb.head = head
        eb.tail = tail
        eb.roll = 0.0
        if parent:
            eb.parent = arm.edit_bones[parent]
            eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return obj


# ---------------------------------------------------------------------------
# Poses. Every rotation is authored in armature rest space and converted to
# bone-local space, so bone roll never matters.
# ---------------------------------------------------------------------------


def local_rot(arm_obj, bone, q_world):
    rest = arm_obj.data.bones[bone].matrix_local.to_quaternion()
    return rest.inverted() @ q_world @ rest


def finger_curl_axis(name):
    return FINGER_DIR[name].cross(PALM_NORMAL).normalized()


THUMB_DIR2 = (Vector(THUMB[2]) - Vector(THUMB[1])).normalized()


def thumb_rots(target, amount, tip_curl):
    """Swing the thumb towards `target` direction (split over Thumb1/Thumb2), then curl the tip."""
    full = THUMB_DIR2.rotation_difference(Vector(target).normalized())
    ident = Quaternion()
    q1 = ident.slerp(full, 0.35 * amount)
    q2 = ident.slerp(full, 0.65 * amount)
    d3 = full @ (Vector(THUMB[3]) - Vector(THUMB[2])).normalized()
    axis3 = d3.cross(Vector((-0.6, -1.0, 0.0)).normalized()).normalized()
    # tip curl axis is defined after the swing; express it back in rest space for Thumb3
    axis3_rest = full.inverted() @ axis3
    q3 = Quaternion(axis3_rest, tip_curl)
    return q1, q2, q3


OPEN = (0.06, 0.08, 0.05)
FIST = (1.45, 1.75, 1.05)
R = math.radians

POSES = {
    "open": dict(
        fingers={"Index": (*OPEN, 0.0), "Middle": (*OPEN, 0.0), "Ring": (*OPEN, 0.0), "Pinky": (*OPEN, 0.0)},
        thumb=((-0.3, -1.0, 0.2), 0.0, 0.05),
        palm=(0.0, 0.0),
    ),
    "spread": dict(
        fingers={"Index": (0.0, 0.0, 0.0, R(7)), "Middle": (0.0, 0.0, 0.0, R(1)),
                 "Ring": (0.0, 0.0, 0.0, R(-5)), "Pinky": (0.0, 0.0, 0.0, R(-11))},
        thumb=((1.0, -0.2, 0.3), 0.25, 0.0),
        palm=(0.0, 0.0),
    ),
    "fist": dict(
        fingers={"Index": (*FIST, R(-3)), "Middle": (*FIST, 0.0), "Ring": (*FIST, R(2)), "Pinky": (*FIST, R(6))},
        thumb=((-1.0, -0.75, 0.15), 1.0, 0.35),
        palm=(R(-8), 0.0),
    ),
    "point": dict(
        fingers={"Index": (0.0, 0.0, 0.0, R(2)), "Middle": (*FIST, 0.0), "Ring": (*FIST, R(2)), "Pinky": (*FIST, R(6))},
        thumb=((-1.0, -0.8, 0.35), 0.95, 0.35),
        palm=(R(-4), R(-6)),
    ),
    "peace": dict(
        fingers={"Index": (0.0, 0.0, 0.0, R(9)), "Middle": (0.0, 0.0, 0.0, R(-7)),
                 "Ring": (*FIST, R(2)), "Pinky": (*FIST, R(6))},
        thumb=((-1.0, -0.85, 0.2), 0.95, 0.4),
        palm=(R(-3), R(5)),
    ),
}


def apply_pose(arm_obj, pose, wave=0.0):
    pbs = arm_obj.pose.bones
    for name, (c1, c2, c3, spread) in pose["fingers"].items():
        axis = finger_curl_axis(name)
        q_spread = Quaternion((0, 1, 0), spread)
        pbs[f"{name}1"].rotation_quaternion = local_rot(arm_obj, f"{name}1", q_spread @ Quaternion(axis, c1))
        pbs[f"{name}2"].rotation_quaternion = local_rot(arm_obj, f"{name}2", Quaternion(axis, c2))
        pbs[f"{name}3"].rotation_quaternion = local_rot(arm_obj, f"{name}3", Quaternion(axis, c3))
    target, amount, tip = pose["thumb"]
    for i, q in enumerate(thumb_rots(target, amount, tip)):
        pbs[f"Thumb{i + 1}"].rotation_quaternion = local_rot(arm_obj, f"Thumb{i + 1}", q)
    tilt, roll = pose["palm"]
    # The whole hand turns at the wrist; the palm only tilts a little, so it never tears off the wrist.
    q_wrist = Quaternion((0, 1, 0), roll + wave)
    pbs["Wrist"].rotation_quaternion = local_rot(arm_obj, "Wrist", q_wrist)
    pbs["Palm"].rotation_quaternion = local_rot(arm_obj, "Palm", Quaternion((1, 0, 0), tilt))


# frame, pose, wave (rad)
TIMELINE = [
    (0, "open", 0.0),
    (24, "open", 0.0),
    (60, "fist", 0.0),
    (84, "fist", 0.0),
    (112, "point", 0.0),
    (136, "point", 0.0),
    (164, "peace", 0.0),
    (188, "peace", 0.0),
    (210, "spread", 0.0),
    (218, "spread", R(-14)),
    (226, "spread", R(14)),
    (234, "spread", R(-10)),
    (240, "spread", 0.0),
]


def animate(arm_obj):
    arm_obj.animation_data_create()
    for frame, name, wave in TIMELINE:
        apply_pose(arm_obj, POSES[name], wave)
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert("rotation_quaternion", frame=frame, group=pb.name)
    action = arm_obj.animation_data.action
    action.name = "Gestures"
    # Holds stay still: flatten handles of repeated keys by using auto-clamped beziers.
    fcurves = getattr(action, "fcurves", None)
    if fcurves is None:  # Blender 4.4+ layered actions
        fcurves = [fc for layer in action.layers for strip in layer.strips
                   for bag in strip.channelbags for fc in bag.fcurves]
    for fc in fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
            kp.handle_left_type = "AUTO_CLAMPED"
            kp.handle_right_type = "AUTO_CLAMPED"
        fc.update()
    return action


# ---------------------------------------------------------------------------
# Export + previews
# ---------------------------------------------------------------------------


def export_glb(path):
    props = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
    wanted = dict(
        filepath=path,
        export_format="GLB",
        export_yup=True,
        export_apply=False,
        export_skins=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_force_sampling=True,
        export_optimize_animation_size=True,
        export_def_bones=True,
        export_normals=True,
        export_texcoords=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="WEBP",
        export_vertex_color="MATERIAL",
        export_cameras=False,
        export_lights=False,
        export_extras=False,
        export_morph=False,
        use_selection=False,
    )
    kwargs = {k: v for k, v in wanted.items() if k in props}
    if "export_image_format" in kwargs:
        fmt = bpy.ops.export_scene.gltf.get_rna_type().properties["export_image_format"]
        if "WEBP" not in {e.identifier for e in fmt.enum_items}:
            kwargs["export_image_format"] = "AUTO"
    bpy.ops.export_scene.gltf(**kwargs)


def render_previews(out_dir, hand_obj):
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 60
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (1.6, -5.6, 1.6)
    direction = Vector((0.1, 0, 0.9)) - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    try:
        scene.render.engine = "BLENDER_WORKBENCH"
    except TypeError:
        pass
    shading = scene.display.shading
    shading.light = "STUDIO"
    shading.color_type = "TEXTURE"
    shading.show_cavity = True
    scene.render.resolution_x = 520
    scene.render.resolution_y = 640
    scene.render.film_transparent = False
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world

    for frame in (0, 60, 112, 164, 226):
        scene.frame_set(frame)
        scene.render.filepath = os.path.join(out_dir, f"frame_{frame:03d}.png")
        bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam)
    bpy.data.worlds.remove(world)


def main():
    reset()
    centers, bones, depth = build_voxels()
    base_img, normal_img = make_atlas()
    mat = make_material(base_img, normal_img)
    hand = make_mesh(centers, bones, depth, mat)
    rig = make_armature()
    hand.parent = rig
    mod = hand.modifiers.new("Armature", "ARMATURE")
    mod.object = rig
    animate(rig)
    bpy.context.scene.frame_set(0)

    counts = {}
    for b in bones:
        counts[b] = counts.get(b, 0) + 1
    print(f"[voxel-hand] cubes={len(centers)} tris={len(centers) * 12} bones={len(BONES)}")
    print("[voxel-hand] per bone:", ", ".join(f"{k}={v}" for k, v in sorted(counts.items())))

    if OUT_BLEND:
        os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
        if os.path.exists(OUT_BLEND):
            os.remove(OUT_BLEND)  # otherwise Blender keeps a .blend1 backup next to it
        bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND, compress=True)
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    export_glb(OUT_GLB)
    print(f"[voxel-hand] wrote {OUT_GLB}")
    if PREVIEW_DIR:
        render_previews(PREVIEW_DIR, hand)


main()
