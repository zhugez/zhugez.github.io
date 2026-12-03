"""Turn a rigged Wuthering Waves fan model (assets/*_wuthering_waves.glb, from Sketchfab) into the character of the studio.

Usage: blender -b --factory-startup --python scripts/blender/wuwa.py -- <name> <out.glb>

The web app (src/components/room-character.ts) turns ten joints by name: body, head, leg_l/r, knee_l/r, arm_l/r, elbow_l/r.
A source model has about 600 bones, most of them for hair and cloth that the physics of the game moves. This script:
  1. keeps the meshes that a plain renderer can draw. The others are masks and hidden expressions for the shaders of the game.
  2. gives every vertex to the nearest of the ten joints up its chain of bones. Cloth below the hips swings half with the legs.
  3. lowers the arms from the A-pose into a relaxed stance, and builds a rig whose bones point up with no roll, so that the
     app can write angles to them directly.
Materials named skin_* get a warm shadow in the app, unlit_* stay unlit and glow_* are drawn additively.
The node "laptop" is hidden until the character picks the laptop up. Its lid uses assets/avatar/laptop-lid.png.
"""
import math
import os
import sys

import bpy
from mathutils import Euler, Matrix, Vector

name, out_glb = sys.argv[sys.argv.index("--") + 1:][:2]
ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets")
MODELS = {
    "xiangli": {
        "file": "xiangli_yao_wuthering_waves.glb",
        # mesh of the source: the name of its material in the app
        "keep": {"Object_619": "arm", "Object_620": "legs", "Object_621": "unlit_eye", "Object_622": "glow_eye", "Object_624": "skin_face",
                 "Object_626": "body", "Object_632": "hair_back", "Object_634": "hair_front"},
        "bones": {"body": "Hips_07", "head": "Head_060", "leg_l": "Left leg_012", "knee_l": "Left knee_013", "leg_r": "Right leg_08", "knee_r": "Right knee_09",
                  "arm_l": "Left arm_039", "elbow_l": "Left elbow_041", "arm_r": "Right arm_096", "elbow_r": "Right elbow_098"},
        "hand_r": "Right wrist_0100",
    },
}
PARENT = {"body": "character", "head": "body", "leg_l": "character", "knee_l": "leg_l", "leg_r": "character", "knee_r": "leg_r",
          "arm_l": "body", "elbow_l": "arm_l", "arm_r": "body", "elbow_r": "arm_r"}
ARM_ANGLE = 0.2     # the angle of the relaxed upper arm from straight down, in radians
FACE_FLAT = 0.6     # how far the normals of the face turn toward the front: cel shading keeps a face all in light or all in shade
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))

spec = MODELS[name]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(ASSETS, spec["file"]))
bpy.context.view_layer.update()
scene = bpy.context.scene
source = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")


def at(bone):
    return source.matrix_world @ source.pose.bones[bone].head


JOINTS = {"character": (Vector((0, 0, 0)), None)}
for joint, parent in PARENT.items():
    JOINTS[joint] = (at(spec["bones"][joint]), parent)
kept = [bpy.data.objects[mesh] for mesh in spec["keep"]]
face = bpy.data.objects[next(mesh for mesh, material in spec["keep"].items() if material == "skin_face")]
head_low, head_high = [min((face.matrix_world @ Vector(c))[i] for c in face.bound_box) for i in range(3)], [max((face.matrix_world @ Vector(c))[i] for c in face.bound_box) for i in range(3)]
assert head_low[2] - 0.05 < JOINTS["head"][0].z < head_high[2], "the bones and the meshes are not in the same space"

# ---- every bone of the source belongs to one joint ----
primary = {bone: joint for joint, bone in spec["bones"].items()}
hip = JOINTS["leg_l"][0].z


def step(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def owner(bone):
    """The joint that moves a bone of the source. Cloth that hangs below the hips swings half with the legs."""
    link = bone
    while link and link.name not in primary:
        link = link.parent
    joint = primary[link.name] if link else "body"
    if joint != "body" or bone.name in primary:
        return {joint: 1.0}
    place = at(bone.name)
    swing = 0.5 * step(hip - 0.02, hip - 0.25, place.z)
    if swing <= 0:
        return {"body": 1.0}
    left = step(-0.04, 0.04, place.x)
    return {"body": 1 - swing, "leg_l": swing * left, "leg_r": swing * (1 - left)}


OWNER = {bone.name: owner(bone) for bone in source.data.bones}

# ---- a relaxed stance: the arms come down from the A-pose, the forearms forward ----
def lowered(side):
    shoulder, elbow = JOINTS[f"arm_{side}"][0], JOINTS[f"elbow_{side}"][0]
    angle = math.atan2(abs(elbow.x - shoulder.x), shoulder.z - elbow.z)
    return (angle - ARM_ANGLE) * (1 if side == "l" else -1)


RELAX = {"arm_l": Euler((0.05, lowered("l"), 0)), "arm_r": Euler((0.05, lowered("r"), 0)), "elbow_l": Euler((-0.28, 0, 0)), "elbow_r": Euler((-0.28, 0, 0))}
STANCE = {}


def relaxed(joint):
    if joint not in STANCE:
        head, parent = JOINTS[joint]
        turn = Matrix.Translation(head) @ RELAX.get(joint, Euler()).to_matrix().to_4x4() @ Matrix.Translation(-head)
        STANCE[joint] = (relaxed(parent) @ turn) if parent else turn
    return STANCE[joint]


POSED = {joint: (relaxed(parent) @ head if parent else head.copy()) for joint, (head, parent) in JOINTS.items()}
hand = relaxed("elbow_r") @ at(spec["hand_r"])

# ---- the meshes: world space, the ten joints, the relaxed stance ----
# The file binds the meshes in one pose and shows them in another. The shape that counts is the one on show, so the points
# and the normals come from the meshes as the source rig deforms them.
depsgraph = bpy.context.evaluated_depsgraph_get()
SHOWN = {}
for obj in kept:
    shown = obj.evaluated_get(depsgraph)
    mesh = shown.to_mesh()
    matrix = shown.matrix_world.copy()
    turn = matrix.to_3x3().inverted().transposed()
    SHOWN[obj.name] = ([matrix @ vert.co for vert in mesh.vertices], [(turn @ corner.vector).normalized() for corner in mesh.corner_normals])
    shown.to_mesh_clear()
triangles = 0
for obj in kept:
    data = obj.data
    places, normals = SHOWN[obj.name]
    assert len(places) == len(data.vertices) and len(normals) == len(data.loops), obj.name
    of_group = {group.index: OWNER.get(group.name, {"body": 1.0}) for group in obj.vertex_groups}
    shares = []
    for vert in data.vertices:
        mix = {}
        for link in vert.groups:
            for joint, part in of_group[link.group].items():
                mix[joint] = mix.get(joint, 0.0) + link.weight * part
        mix = {joint: share for joint, share in mix.items() if share > 1e-3} or {"body": 1.0}
        total = sum(mix.values())
        shares.append({joint: share / total for joint, share in mix.items()})
    for modifier in list(obj.modifiers):
        obj.modifiers.remove(modifier)
    obj.vertex_groups.clear()
    obj.parent = None
    obj.matrix_world = Matrix()
    for vert, place, mix in zip(data.vertices, places, shares):
        vert.co = sum(((relaxed(joint) @ place) * share for joint, share in mix.items()), Vector())
        for joint, share in mix.items():
            (obj.vertex_groups.get(joint) or obj.vertex_groups.new(name=joint)).add([vert.index], share, "REPLACE")
    moved = []
    for loop in data.loops:
        normal = sum(((relaxed(joint).to_3x3() @ normals[loop.index]) * share for joint, share in shares[loop.vertex_index].items()), Vector())
        if obj is face:
            normal = normal.normalized().lerp(Vector((0, -0.95, 0.3)).normalized(), FACE_FLAT)
        moved.append(tuple(normal.normalized()))
    data.normals_split_custom_set(moved)
    material = data.materials[0]
    material.name = spec["keep"][obj.name]
    obj.name = data.name = material.name
    triangles += sum(len(poly.vertices) - 2 for poly in data.polygons)

# ---- laptop in the right hand: its own node, so the app can hide it ----
def flat(hex_color):
    return tuple((int(hex_color[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,)


shell_material = bpy.data.materials.new("laptop_shell")
shell_material.use_nodes = True
shell_material.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = flat("1e2029")
lid_material = bpy.data.materials.new("laptop_lid_stickers")
lid_material.use_nodes = True
picture = lid_material.node_tree.nodes.new("ShaderNodeTexImage")
picture.image = bpy.data.images.load(os.path.join(ASSETS, "avatar", "laptop-lid.png"))
lid_material.node_tree.links.new(picture.outputs["Color"], lid_material.node_tree.nodes["Principled BSDF"].inputs["Base Color"])
frame = Matrix.Translation(hand + Vector((-0.075, -0.02, 0.01))) @ Euler((0.3, 0.12, 0.3)).to_matrix().to_4x4()
half = Vector((0.009, 0.162, 0.104))
corners = [Vector((sx * half.x, sy * half.y, sz * half.z)) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
lid = [Vector((-half.x - 0.0007, y, z)) for y, z in ((0.156, -0.098), (-0.156, -0.098), (-0.156, 0.098), (0.156, 0.098))]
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
middle = frame @ Vector((0, 0, 0))
for poly in laptop_data.polygons:   # every face looks away from the middle of the laptop
    if poly.normal.dot(poly.center - middle) < 0:
        poly.flip()
laptop = bpy.data.objects.new("laptop", laptop_data)
scene.collection.objects.link(laptop)
laptop.vertex_groups.new(name="elbow_r").add(list(range(len(laptop_data.vertices))), 1.0, "REPLACE")

# ---- rig: bones that point up, with no roll ----
rig = bpy.data.objects.new("rig", bpy.data.armatures.new("rig"))
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for joint, (_, parent) in JOINTS.items():
    bone = rig.data.edit_bones.new(joint)
    bone.head = POSED[joint]
    bone.tail = POSED[joint] + Vector((0, 0, 0.06))
    bone.roll = 0
    if parent:
        bone.parent = rig.data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
for joint in JOINTS:
    turn = rig.data.bones[joint].matrix_local.to_3x3()
    assert (turn @ X - X).length < 1e-5 and (turn @ Y - Z).length < 1e-5, (joint, turn)
parts = kept + [laptop]
for obj in parts:
    obj.parent = rig
    obj.modifiers.new("rig", "ARMATURE").object = rig
for obj in [obj for obj in bpy.data.objects if obj is not rig and obj not in parts]:
    bpy.data.objects.remove(obj, do_unlink=True)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", export_yup=True, export_apply=True)

# ---- checks ----
low = min(vert.co.z for obj in kept for vert in obj.data.vertices)
top = max(vert.co.z for obj in kept for vert in obj.data.vertices)
for obj in parts:
    for vert in obj.data.vertices:
        assert abs(sum(link.weight for link in vert.groups) - 1) < 1e-3, (obj.name, vert.index)
assert abs(low) < 0.02, low
assert 1.4 < top < 2.0, top
assert triangles < 110000, triangles
print("CHARACTER", {"model": name, "meshes": [obj.name for obj in kept], "triangles": triangles, "height": round(top, 3),
                    "hip": round(JOINTS["leg_l"][0].z, 3), "knee": round(JOINTS["knee_l"][0].z, 3), "arm_lowered": round(abs(lowered("l")), 2)})
