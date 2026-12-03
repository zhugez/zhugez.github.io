"""Build the character of the studio: the developer of assets/avatar/reference.png, drawn as an anime game character.

The body, the face and the hair come from HairSample_Male, a sample model of VRoid Studio that pixiv released under CC0
(https://vroid.pixiv.help/hc/en-us/articles/4402614652569). Put that file at assets/avatar/HairSample_Male.vrm.

Usage: blender -b --factory-startup --python scripts/blender/character.py -- <out.glb> [<preview-prefix>]

The web app (src/components/room-character.ts) turns ten joints by name: body, head, leg_l/r, knee_l/r, arm_l/r, elbow_l/r.
Each joint is a bone that points up with no roll, so its rest rotation is zero and the app can write angles to it directly.
The node "laptop" is hidden until the character picks the laptop up. Its sticker artwork is drawn by this script.
Names of materials tell the app how to draw: skin_* gets a warm shadow and a brown line, shine_* stays unlit.
"""
import hashlib
import math
import os
import shutil
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from painting import ellipse, image, paint, rgb, sstep, stroke

args = sys.argv[sys.argv.index("--") + 1:]
out_glb, preview = args[0], (args[1] if len(args) > 1 else None)
ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "avatar")
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))

# ---- the design ----
HEAD_SCALE = 0.88       # the sample is 7 heads tall. A smaller head gives the 8 heads of an adult in this style.
ARM_DROP = 1.37         # the arms come down from the T-pose by this angle, in radians
ELBOW_BEND = 0.28
CUFF = 0.43             # the sleeves end here, pushed up below the elbow (distance from the middle of the body)
OPEN_LOW, OPEN_HIGH = (0.848, 0.075), (1.43, 0.04)   # (height, half width) of the open front of the hoodie
FACE_FLAT = 0.6         # how far the normals of the face turn to the front: cel shading keeps a face all in light or all in shade
HAIR_ROUND = 0.7        # how far the normals of the hair turn away from the middle of the head: one shadow edge over all locks
EXPRESSION = {10: 0.14, 16: 0.22, 29: 0.3}   # morph targets of the sample: eyes a little closed, a sharper eye, a slight smile

work = tempfile.mkdtemp()
bpy.ops.wm.read_factory_settings(use_empty=True)
source_path = os.path.join(ASSETS, "HairSample_Male.vrm")
with open(source_path, "rb") as source_file:
    assert hashlib.file_digest(source_file, "sha256").hexdigest() == "7aeca142dabbc26ba0f5b9c998c8f3cb6df341287d67788427ac837223785a3f", "Unreviewed avatar source"
shutil.copyfile(source_path, os.path.join(work, "sample.glb"))   # a VRM file is a GLB file
bpy.ops.import_scene.gltf(filepath=os.path.join(work, "sample.glb"))
scene = bpy.context.scene
source = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")
face, figure, hair = (bpy.data.objects[name] for name in ("Face", "Body", "Hair001"))
for obj in list(bpy.data.objects):
    if obj not in {source, face, figure, hair}:
        bpy.data.objects.remove(obj, do_unlink=True)
# The sample looks along +Y. In the studio the character looks along -Y and +X is its left hand.
for obj in [obj for obj in bpy.data.objects if obj.parent is None]:
    obj.matrix_world = Matrix.Rotation(math.pi, 4, "Z") @ obj.matrix_world
bpy.context.view_layer.update()


def slot(obj, part):
    return next(i for i, entry in enumerate(obj.material_slots) if part in entry.material.name)


def step(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def components(faces):
    """Groups of faces that share edges."""
    left, groups = set(faces), []
    while left:
        stack = [left.pop()]
        group = []
        while stack:
            current = stack.pop()
            group.append(current)
            for edge in current.edges:
                for other in edge.link_faces:
                    if other in left:
                        left.remove(other)
                        stack.append(other)
        groups.append(group)
    return sorted(groups, key=len, reverse=True)


def span(points):
    points = list(points)
    return Vector(map(min, *points)), Vector(map(max, *points))


# ---- the face: no inner mouth, no layers that only an expression of the sample shows ----
mesh = bmesh.new()
mesh.from_mesh(face.data)
gone = {slot(face, part) for part in ("FaceMouth", "FaceEyelash", "EyeExtra")}
bmesh.ops.delete(mesh, geom=[f for f in mesh.faces if f.material_index in gone], context="FACES")
mesh.to_mesh(face.data)
mesh.free()

# ---- the clothes ----
to_world = figure.matrix_world.copy()
to_local = to_world.inverted()
mesh = bmesh.new()
mesh.from_mesh(figure.data)
SKIN, TOPS = slot(figure, "Body_00_SKIN"), slot(figure, "Tops")
at = lambda vert: to_world @ vert.co
figure.data.materials.append(None)
TEE = len(figure.data.materials) - 1
skin_copy = bmesh.ops.duplicate(mesh, geom=[f for f in mesh.faces if f.material_index == SKIN])
tee = [item for item in skin_copy['geom'] if isinstance(item, bmesh.types.BMFace)]
for f in tee:
    f.material_index = TEE
for point, normal in (((0, 0, 1.435), (0, 0, 1)), ((0, 0, 0.84), (0, 0, -1)), ((0.24, 0, 0), (1, 0, 0)), ((-0.24, 0, 0), (-1, 0, 0)), ((0, -0.02, 0), (0, 1, 0))):
    faces = [f for f in mesh.faces if f.material_index == TEE]
    geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
    bmesh.ops.bisect_plane(mesh, geom=geom, dist=1e-6, plane_co=to_local @ Vector(point), plane_no=to_local.to_3x3() @ Vector(normal), clear_outer=True)
tee = [f for f in mesh.faces if f.material_index == TEE]
assert tee
for vert in {v for f in tee for v in f.verts}:
    p = at(vert)
    assert 0.83999 <= p.z <= 1.43501 and abs(p.x) <= 0.24001 and p.y <= -0.01999, tuple(p)
    vert.co -= (to_local.to_3x3() @ Y) * 0.004
print('CONTINUOUS_TEE_FACES', len(tee), flush=True)
middle = lambda f: to_world @ f.calc_center_median()
# skin that the clothes hide: it would only show through them when a joint bends
hidden = lambda p: (p.z < 1.36 and abs(p.x) < 0.38) or (p.z >= 1.36 and 0.085 < abs(p.x) < 0.38)
bmesh.ops.delete(mesh, geom=[f for f in mesh.faces if f.material_index == SKIN and all(hidden(at(v)) for v in f.verts)], context="FACES")
parts = components([f for f in mesh.faces if f.material_index == TOPS])
# the drawstrings hang where the hoodie is open now
strings = [f for part in parts if len(part) < 60 for f in part if abs(span(at(v) for g in part for v in g.verts)[0].x) < 0.07 and span(at(v) for g in part for v in g.verts)[0].z > 1.15]
bmesh.ops.delete(mesh, geom=strings, context="FACES")


def cut(faces, point, normal, clear=False):
    """Cut faces with a plane given in world space. clear: remove what lies on the side of the normal."""
    faces = [f for f in faces if f.is_valid]
    geom = list({v for f in faces for v in f.verts}) + list({e for f in faces for e in f.edges}) + faces
    bmesh.ops.bisect_plane(mesh, geom=geom, dist=1e-5, plane_co=to_local @ point, plane_no=to_local.to_3x3() @ normal, clear_outer=clear)


# sleeves pushed up: they end below the elbow
for side in (1, -1):
    cut([f for f in mesh.faces if f.material_index == TOPS and side * middle(f).x > 0.3], Vector((side * CUFF, 0, 0)), Vector((side, 0, 0)), clear=True)
# the hoodie is open: the middle of its front becomes the tee, a little behind the edges of the hoodie
slope = (OPEN_HIGH[1] - OPEN_LOW[1]) / (OPEN_HIGH[0] - OPEN_LOW[0])
half = lambda z: OPEN_LOW[1] + slope * (z - OPEN_LOW[0])
for side in (1, -1):
    cut([f for f in mesh.faces if f.material_index == TEE], Vector((side * (OPEN_LOW[1] + 0.012), 0, OPEN_LOW[0])), Vector((side, 0, -slope)).normalized(), clear=True)
front = lambda: [f for f in mesh.faces if f.is_valid and f.material_index == TOPS and middle(f).y < -0.02 and abs(middle(f).x) < 0.2 and middle(f).z > 0.8]
for side in (1, -1):
    cut(front(), Vector((side * OPEN_LOW[1], 0, OPEN_LOW[0])), Vector((side, 0, -slope)).normalized())
bmesh.ops.delete(mesh, geom=[f for f in front() if f not in set(tee) and abs(middle(f).x) < half(middle(f).z)], context="FACES")
mesh.to_mesh(figure.data)
mesh.free()

# ---- hair: no antenna lock ----
to_world = hair.matrix_world.copy()
mesh = bmesh.new()
mesh.from_mesh(hair.data)
antenna = [f for part in components(list(mesh.faces)) if span(to_world @ v.co for g in part for v in g.verts)[1].z > 1.79 for f in part]
bmesh.ops.delete(mesh, geom=antenna, context="FACES")
mesh.to_mesh(hair.data)
mesh.free()

# ---- textures and materials ----
def pixels(picture):
    """RGBA rows of an image. Row 0 is the bottom."""
    rows = np.empty(picture.size[0] * picture.size[1] * 4, dtype=np.float32)
    picture.pixels.foreach_get(rows)
    return rows.reshape(picture.size[1], picture.size[0], 4).astype(np.float64)


def shrink(rows, factor):
    if factor == 1:
        return rows
    height, width = rows.shape[0] // factor, rows.shape[1] // factor
    return rows[:height * factor, :width * factor].reshape(height, factor, width, factor, 4).mean(axis=(1, 3))


def light(rows):
    return rows[..., 0] * 0.2126 + rows[..., 1] * 0.7152 + rows[..., 2] * 0.0722


def ramp(value, stops):
    """Colours along a ramp. value: 0 to 1. stops: (position, hex colour)."""
    places = [place for place, _ in stops]
    colors = np.array([rgb(color) for _, color in stops])
    return np.stack([np.interp(value, places, colors[:, i]) for i in range(3)], axis=-1)


def spread(value, low=2, high=98):
    a, b = np.percentile(value, low), np.percentile(value, high)
    return np.clip((value - a) / max(b - a, 1e-6), 0, 1)


def source_rows(obj, part, factor=1):
    nodes = obj.material_slots[slot(obj, part)].material.node_tree.nodes
    return shrink(pixels(next(node.image for node in nodes if node.type == "TEX_IMAGE" and node.image)), factor)


def material(name, hex_color="ffffff", rows=None, alpha=None, two_sided=False):
    """alpha: None, "blend" or "clip"."""
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*[c ** 2.2 for c in rgb(hex_color)], 1)
    bsdf.inputs["Roughness"].default_value = 0.8
    mat.use_backface_culling = not two_sided
    if rows is not None:
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image(name, rows, alpha=alpha is not None)
        mat.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha == "blend":
            mat.node_tree.links.new(node.outputs["Alpha"], bsdf.inputs["Alpha"])
            mat.surface_render_method = "BLENDED"
        elif alpha == "clip":   # the exporter writes alphaMode MASK for an alpha that goes through Round
            clip = mat.node_tree.nodes.new("ShaderNodeMath")
            clip.operation = "ROUND"
            mat.node_tree.links.new(node.outputs["Alpha"], clip.inputs[0])
            mat.node_tree.links.new(clip.outputs[0], bsdf.inputs["Alpha"])
    return mat


def recolor(rows, stops):
    out = rows.copy()
    out[..., :3] = ramp(spread(light(rows)), stops)
    return out


def tint(rows, color):
    out = rows.copy()
    out[..., :3] = np.clip(rows[..., :3] * np.array(color), 0, 1)
    return out


def inked(rows, hex_color):
    """A white drawing with alpha becomes a drawing in one colour."""
    out = rows.copy()
    out[..., :3] = rgb(hex_color)
    return out


SKIN_TINT = (1.0, 0.93, 0.87)
figure.data.materials[SKIN] = material("skin_body", rows=tint(source_rows(figure, "Body_00_SKIN", 2), SKIN_TINT))
figure.data.materials[TOPS] = material("hoodie", rows=recolor(source_rows(figure, "Tops", 2), [(0, "07080b"), (0.55, "181a20"), (1, "30333d")]), two_sided=True)
figure.data.materials[slot(figure, "Bottoms")] = material("jeans", rows=recolor(source_rows(figure, "Bottoms"), [(0, "0b0c0f"), (0.6, "1c1e24"), (1, "3a3d47")]), two_sided=True)
figure.data.materials[slot(figure, "Shoes")] = material("sneakers", rows=recolor(source_rows(figure, "Shoes"), [(0, "a9b0bf"), (0.5, "e4e7ee"), (1, "ffffff")]))
figure.data.materials[TEE] = material("tee", "eef0f5", two_sided=True)
hair.data.materials[0] = material("hair", rows=recolor(source_rows(hair, "Hair", 2), [(0, "090a0e"), (0.6, "1a1c25"), (1, "444b66")]), two_sided=True)
FACE = {"Face_00_SKIN": ("skin_face", lambda rows: tint(rows, SKIN_TINT), None, 1), "EyeWhite": ("eye_white", lambda rows: rows, None, 2),
        "EyeIris": ("eye_iris", lambda rows: rows, "clip", 2), "EyeHighlight": ("shine_eye", lambda rows: rows, "blend", 2),
        "FaceBrow": ("face_brow", lambda rows: inked(rows, "17161b"), "blend", 2), "FaceEyeline": ("face_line", lambda rows: inked(rows, "121116"), "blend", 2)}
for part, (name, change, alpha, factor) in FACE.items():
    face.data.materials[slot(face, part)] = material(name, rows=change(source_rows(face, part, factor)), alpha=alpha)
for obj in (face, figure):   # slots of the faces that are gone
    used = {poly.material_index for poly in obj.data.polygons}
    for index in sorted(set(range(len(obj.data.materials))) - used, reverse=True):
        obj.data.materials.pop(index=index)

# ---- stance: the arms come down from the T-pose, the fingers curl ----
def turn(bone, axis, angle):
    """Turn a bone of the sample around an axis given in world space at rest."""
    rest = (source.matrix_world.to_3x3() @ source.data.bones[bone].matrix_local.to_3x3()).inverted()
    pose = source.pose.bones[bone]
    pose.rotation_mode = "QUATERNION"
    pose.rotation_quaternion = Quaternion(rest @ axis, angle)


for side, sign in (("L", 1), ("R", -1)):
    turn(f"J_Bip_{side}_Shoulder", Y, sign * 0.14)
    turn(f"J_Bip_{side}_UpperArm", Y, sign * (ARM_DROP - 0.14))
    turn(f"J_Bip_{side}_LowerArm", Z, -sign * ELBOW_BEND)
    for finger in ("Index", "Middle", "Ring", "Little"):
        for joint, angle in ((1, 0.3), (2, 0.42), (3, 0.3)):
            turn(f"J_Bip_{side}_{finger}{joint}", Y, sign * angle)
    turn(f"J_Bip_{side}_Thumb1", Z, -sign * 0.25)
for index, value in EXPRESSION.items():
    face.data.shape_keys.key_blocks[f"target_{index}"].value = value
kept = [face, figure, hair]
for obj in kept:
    for modifier in obj.modifiers:
        if modifier.type == "ARMATURE":
            modifier.use_deform_preserve_volume = True
bpy.context.view_layer.update()

BONES = {"body": "J_Bip_C_Hips", "head": "J_Bip_C_Head", "leg_l": "J_Bip_L_UpperLeg", "knee_l": "J_Bip_L_LowerLeg", "leg_r": "J_Bip_R_UpperLeg",
         "knee_r": "J_Bip_R_LowerLeg", "arm_l": "J_Bip_L_UpperArm", "elbow_l": "J_Bip_L_LowerArm", "arm_r": "J_Bip_R_UpperArm", "elbow_r": "J_Bip_R_LowerArm"}
PARENT = {"body": "character", "head": "body", "leg_l": "character", "knee_l": "leg_l", "leg_r": "character", "knee_r": "leg_r",
          "arm_l": "body", "elbow_l": "arm_l", "arm_r": "body", "elbow_r": "arm_r"}
posed = lambda bone: source.matrix_world @ source.pose.bones[bone].head
JOINTS = {"character": (Vector((0, 0, 0)), None)}
for joint, parent in PARENT.items():
    JOINTS[joint] = (posed(BONES[joint]), parent)
neck = JOINTS["head"][0]
small = lambda place, share: place.lerp(neck + (place - neck) * HEAD_SCALE, share)
hand = posed("J_Bip_R_Hand")

# ---- every bone of the sample belongs to one of the ten joints ----
primary = {bone: joint for joint, bone in BONES.items()}


def owner(bone):
    while bone and bone.name not in primary:
        bone = bone.parent
    return primary[bone.name] if bone else "body"


OWNER = {bone.name: owner(bone) for bone in source.data.bones}

# ---- the meshes as the stance shows them, on the ten joints ----
depsgraph = bpy.context.evaluated_depsgraph_get()
SHOWN = {}
for obj in kept:
    shown = obj.evaluated_get(depsgraph)
    data = shown.to_mesh()
    matrix = shown.matrix_world.copy()
    spin = matrix.to_3x3().inverted().transposed()
    SHOWN[obj.name] = ([matrix @ vert.co for vert in data.vertices], [(spin @ corner.vector).normalized() for corner in data.corner_normals])
    shown.to_mesh_clear()
skull = small(Vector((0, 0, max(place.z for place in SHOWN[face.name][0]))), 1.0)
crown = Vector((0, 0.01, skull.z - 0.1))
triangles = 0
for obj in kept:
    data = obj.data
    places, normals = SHOWN[obj.name]
    assert len(places) == len(data.vertices) and len(normals) == len(data.loops), obj.name
    joint_of = {group.index: OWNER.get(group.name, "body") for group in obj.vertex_groups}
    shares = []
    for vert in data.vertices:
        mix = {}
        for link in vert.groups:
            mix[joint_of[link.group]] = mix.get(joint_of[link.group], 0.0) + link.weight
        mix = {joint: share for joint, share in mix.items() if share > 1e-3} or {"body": 1.0}
        total = sum(mix.values())
        shares.append({joint: share / total for joint, share in mix.items()})
    if data.shape_keys:
        obj.shape_key_clear()
    for modifier in list(obj.modifiers):
        obj.modifiers.remove(modifier)
    obj.vertex_groups.clear()
    obj.parent = None
    obj.matrix_world = Matrix()
    for vert, place, mix in zip(data.vertices, places, shares):
        vert.co = small(place, mix.get("head", 0.0))
        for joint, share in mix.items():
            (obj.vertex_groups.get(joint) or obj.vertex_groups.new(name=joint)).add([vert.index], share, "REPLACE")
    moved = []
    for loop in data.loops:
        normal = normals[loop.index]
        if obj is face:
            normal = normal.lerp(Vector((0, -0.95, 0.3)).normalized(), FACE_FLAT)
        elif obj is hair:
            normal = normal.lerp((data.vertices[loop.vertex_index].co - crown).normalized(), HAIR_ROUND)
        moved.append(tuple(normal.normalized()))
    data.normals_split_custom_set(moved)
    triangles += sum(len(poly.vertices) - 2 for poly in data.polygons)
face.name = face.data.name = "face"
figure.name = figure.data.name = "figure"
hair.name = hair.data.name = "hair"

hood_surface = BVHTree.FromPolygons([v.co for v in figure.data.vertices], [list(f.vertices) for f in figure.data.polygons if figure.data.materials[f.material_index].name == 'hoodie'])
tee_vertices = {i for f in figure.data.polygons if figure.data.materials[f.material_index].name == 'tee' for i in f.vertices}
corrected = 0
for index in tee_vertices:
    p = figure.data.vertices[index].co
    blend = step(half(p.z) - 0.018, half(p.z) + 0.008, abs(p.x))
    if blend == 0:
        continue
    x = math.copysign(half(p.z) + 0.014, p.x)
    hit = hood_surface.ray_cast(Vector((x, -1, p.z)), Y)[0]
    if hit is not None and hit.y < -0.02:
        p.y += max(0, hit.y + 0.003 - p.y) * blend
        corrected += 1
figure.data.normals_split_custom_set([(0, 0, 0)] * len(figure.data.loops))
figure.data.update()
print('TEE_EDGE_CORRECTED', corrected, flush=True)

# ---- laptop in the right hand: its own node, so the app can hide it ----
shell_material = material("laptop_shell", "1e2029")
lid_layers = [(lambda x, y: np.full_like(x, -1), "1e2029", 1),
              (lambda x, y: np.maximum(np.abs(x + 42) - 36, np.abs(y - 18) - 26), "e8e7df", 1),
              (ellipse(68, -34, 25, 25), "5a9291", 1),
              (lambda x, y: np.maximum(np.abs(x - 54) - 30, np.abs(y - 48) - 12), "768ba7", 1)]
for line in ((-59, 28, -70, 18), (-70, 18, -59, 8), (-46, 5, -36, 31), (-23, 28, -12, 18), (-12, 18, -23, 8)):
    lid_layers.append((stroke(*line, 2, 2), "252832", 1))
lid_material = material("laptop_lid_stickers", rows=pixels(paint("original_developer_stickers", 512, 320, 320, lid_layers)))
frame = Matrix.Translation(hand + Vector((-0.075, -0.02, 0.01))) @ Matrix.Rotation(0.3, 4, "Z") @ Matrix.Rotation(0.12, 4, "Y") @ Matrix.Rotation(0.3, 4, "X")
size = Vector((0.009, 0.162, 0.104))
# Fit the inner case face to the curled fingers. Both follow elbow_r, so contact survives posing.
skin_vertices = {i for f in figure.data.polygons if figure.data.materials[f.material_index].name == "skin_body" for i in f.vertices}
local = frame.inverted()
fingers = [local @ v.co for v in figure.data.vertices if v.index in skin_vertices and (v.co - hand).length < 0.1 and v.co.z < hand.z + 0.02
           and all(figure.vertex_groups[g.group].name == "elbow_r" for g in v.groups)]
gap = min(p.x for p in fingers if abs(p.y) < size.y and abs(p.z) < size.z) - size.x
assert 0 < gap < 0.08, gap
frame.translation += frame.to_3x3() @ X * (gap - 0.001)
corners = [Vector((sx * size.x, sy * size.y, sz * size.z)) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
lid = [Vector((-size.x - 0.0007, y, z)) for y, z in ((0.156, -0.098), (-0.156, -0.098), (-0.156, 0.098), (0.156, 0.098))]
laptop_data = bpy.data.meshes.new("laptop")
laptop_data.from_pydata([tuple(frame @ corner) for corner in corners + lid], [],
                        [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3), (8, 9, 10, 11)])
laptop_data.materials.append(shell_material)
laptop_data.materials.append(lid_material)
laptop_data.polygons[6].material_index = 1
layer = laptop_data.uv_layers.new(name="UVMap")
for loop, uv in zip(laptop_data.polygons[6].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
    layer.data[loop].uv = uv
laptop_data.update()
for poly in laptop_data.polygons:   # every face looks away from the middle of the laptop
    if poly.normal.dot(poly.center - frame.translation) < 0:
        poly.flip()
laptop = bpy.data.objects.new("laptop", laptop_data)
scene.collection.objects.link(laptop)
laptop.vertex_groups.new(name="elbow_r").add(list(range(len(laptop_data.vertices))), 1.0, "REPLACE")

# ---- recognizable developer details ----
surface = BVHTree.FromPolygons([v.co for v in figure.data.vertices], [list(f.vertices) for f in figure.data.polygons if figure.data.materials[f.material_index].name in {'tee', 'hoodie', 'skin_body'}])
def surface_y(x, z):
    hit = surface.ray_cast(Vector((x, -1, z)), Y)[0]
    assert hit is not None, (x, z)
    return hit.y
pendant_back_y = min(surface_y(x, z) for x in np.linspace(-0.027, 0.027, 9) for z in np.linspace(1.189, 1.241, 9)) - 0.0015
pendant_y = pendant_back_y - 0.0015
chain_material = material("pendant_chain", "aeb4c2")
pendant_material = material("code_pendant", "252832")
mark_material = material("pendant_mark", "e5e8ef")
wrist_material = material("wristband", "15161b")
details = []


def bone_bound(obj, joint):
    # Bake object transforms: the armature's weights are in character-space coordinates.
    obj.data.transform(obj.matrix_world)
    obj.matrix_world = Matrix()
    obj.vertex_groups.new(name=joint).add(list(range(len(obj.data.vertices))), 1.0, "REPLACE")
    details.append(obj)
    return obj


curve_data = bpy.data.curves.new("pendant_chain", "CURVE")
curve_data.dimensions = "3D"
curve_data.bevel_depth = 0.002
curve_data.bevel_resolution = 2
for sign in (-1, 1):
    spline = curve_data.splines.new("BEZIER")
    spline.bezier_points.add(15)
    for point, t in zip(spline.bezier_points, np.linspace(0, 1, 16)):
        x, z = sign * 0.065 * (1 - t), 1.405 + (1.244 - 1.405) * t
        y = surface_y(x, z) - 0.003
        if t > 0.85:
            y = y * (1 - (t - 0.85) / 0.15) + (pendant_y - 0.002) * ((t - 0.85) / 0.15)
        point.co = (x, y, z)
        point.handle_left_type = point.handle_right_type = "AUTO"
chain = bpy.data.objects.new("pendant_chain", curve_data)
scene.collection.objects.link(chain)
chain.data.materials.append(chain_material)
bpy.context.view_layer.objects.active = chain
chain.select_set(True)
bpy.ops.object.convert(target="MESH")
chain = bpy.context.object
bone_bound(chain, "body")

bpy.ops.mesh.primitive_cube_add(size=1, location=(0, pendant_y, 1.215))
pendant = bpy.context.object
pendant.name = "code_pendant"
pendant.dimensions = (0.054, 0.003, 0.052)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
pendant.data.materials.append(pendant_material)
bone_bound(pendant, "body")

bpy.ops.object.text_add(location=(0, pendant_y - 0.002, 1.215), rotation=(math.pi / 2, 0, 0))
mark = bpy.context.object
mark.name = "pendant_mark"
mark.data.body = "</>"
mark.data.align_x = "CENTER"
mark.data.align_y = "CENTER"
mark.data.size = 0.020
mark.data.extrude = 0.0007
mark.data.materials.append(mark_material)
bpy.ops.object.convert(target="MESH")
bone_bound(bpy.context.object, "body")

bpy.ops.mesh.primitive_torus_add(major_radius=0.034, minor_radius=0.006, major_segments=24, minor_segments=8, location=hand)
wristband = bpy.context.object
wristband.name = "developer_wristband"
wristband.data.materials.append(wrist_material)
bone_bound(wristband, "elbow_r")

# ---- rig: bones that point up, with no roll ----
rig = bpy.data.objects.new("rig", bpy.data.armatures.new("rig"))
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for joint, (place, parent) in JOINTS.items():
    bone = rig.data.edit_bones.new(joint)
    bone.head = place
    bone.tail = place + Vector((0, 0, 0.06))
    bone.roll = 0
    if parent:
        bone.parent = rig.data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
for joint in JOINTS:
    spin = rig.data.bones[joint].matrix_local.to_3x3()
    assert (spin @ X - X).length < 1e-5 and (spin @ Y - Z).length < 1e-5, (joint, spin)
parts = kept + [laptop] + details
for obj in parts:
    obj.parent = rig
    obj.modifiers.new("rig", "ARMATURE").object = rig
bpy.data.objects.remove(source, do_unlink=True)
bpy.context.view_layer.update()

# ---- checks ----
low = min(vert.co.z for obj in kept for vert in obj.data.vertices)
top = max(vert.co.z for obj in kept for vert in obj.data.vertices)
chin = min(vert.co.z for vert in face.data.vertices)
for obj in parts:
    for vert in obj.data.vertices:
        assert abs(sum(link.weight for link in vert.groups) - 1) < 1e-3, (obj.name, vert.index)
assert abs(low) < 0.02, low
assert 1.6 < top < 1.9, top
assert triangles < 60000, triangles
print("CHARACTER", {"triangles": triangles, "height": round(skull.z, 3), "with_hair": round(top, 3), "heads": round(skull.z / (skull.z - chin), 2),
                    "hip": round(JOINTS["leg_l"][0].z, 3), "knee": round(JOINTS["knee_l"][0].z, 3), "shoulder": round(JOINTS["arm_l"][0].z, 3)})

assert set(bpy.data.objects) == set(parts + [rig]), "Unexpected export objects"
bpy.ops.object.select_all(action="DESELECT")
for obj in parts + [rig]:
    obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", export_yup=True, use_selection=True)
shutil.rmtree(work)

# ---- previews ----
if preview:
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.2
    scene.collection.objects.link(sun)
    scene.world = bpy.data.worlds.new("world")
    if scene.world.node_tree is None:
        scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.44, 0.5, 1)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    laptop.hide_render = True
    SHOTS = {"front": ((0, -1, 0.05), 0.89, 1.9, (520, 900)), "back": ((0, 1, 0.05), 0.89, 1.9, (520, 900)), "side": ((1, -0.15, 0.05), 0.89, 1.9, (520, 900)),
             "three": ((-0.6, -0.8, 0.12), 0.89, 1.9, (520, 900)), "bust": ((-0.35, -0.93, 0.1), 1.42, 0.8, (800, 800)), "face": ((0, -1, 0), 1.6, 0.34, (800, 800))}
    for name, (direction, height, scale, resolution) in SHOTS.items():
        direction, target = Vector(direction).normalized(), Vector((0, 0, height))
        camera.location = target + direction * 6
        camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
        sun.rotation_euler = (Vector((0.35, 0.2, 1)).normalized() + direction * 1.2).to_track_quat("Z", "Y").to_euler()
        camera.data.ortho_scale = scale
        scene.render.resolution_x, scene.render.resolution_y = resolution
        scene.render.filepath = f"{preview}-{name}.png"
        bpy.ops.render.render(write_still=True)
