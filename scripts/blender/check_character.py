"""Validate an exported character GLB: rig, materials, weights, clearance and runtime poses.

Pass the GLB path after --, with an optional render prefix. Decode meshopt before Blender import.
"""
import json
import math
import struct
import sys

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index("--") + 1:]
path, preview = args[0], args[1] if len(args) > 1 else None
with open(path, "rb") as exported:
    raw = exported.read()
length = struct.unpack_from("<I", raw, 12)[0]
document = json.loads(raw[20:20 + length])
exported_names = {node.get("name") for node in document["nodes"]}
assert "Icosphere" not in exported_names
assert not document.get("animations")
assert all("bufferView" in picture and "uri" not in picture for picture in document["images"])
assert {picture["name"] for picture in document["images"]} == {"face_brow", "eye_iris", "shine_eye", "eye_white", "skin_face", "face_line", "skin_body", "hoodie", "jeans", "sneakers", "hair", "laptop_lid_stickers"}
materials = {entry["name"]: entry for entry in document["materials"]}
for name, mode in {"face_brow": "BLEND", "shine_eye": "BLEND", "face_line": "BLEND", "eye_iris": "MASK"}.items():
    assert materials[name]["alphaMode"] == mode, name
assert materials["eye_iris"].get("alphaCutoff", 0.5) == 0.5
for name in ("hoodie", "jeans", "tee", "hair"):
    assert materials[name]["doubleSided"], name
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=path)
rig = next(obj for obj in bpy.data.objects if obj.type == "ARMATURE")
parents = {"character": None, "body": "character", "head": "body", "leg_l": "character", "leg_r": "character",
           "knee_l": "leg_l", "knee_r": "leg_r", "arm_l": "body", "arm_r": "body", "elbow_l": "arm_l", "elbow_r": "arm_r"}
assert set(rig.data.bones.keys()) == set(parents)
for name, parent in parents.items():
    bone = rig.data.bones[name]
    assert (bone.parent.name if bone.parent else None) == parent, name
    axes = bone.matrix_local.to_3x3()
    assert (axes @ Vector((1, 0, 0)) - Vector((1, 0, 0))).length < 1e-5, name
    assert (axes @ Vector((0, 1, 0)) - Vector((0, 0, 1))).length < 1e-5, name
    assert abs(rig.pose.bones[name].matrix_basis.to_quaternion().angle) < 1e-5, name
helpers = {bone.custom_shape for bone in rig.pose.bones if bone.custom_shape}
for helper in helpers:
    assert helper.name == "Icosphere" and helper.name not in exported_names
    assert {c.name for c in helper.users_collection} == {"glTF_not_exported"}
    bpy.data.objects.remove(helper, do_unlink=True)
meshes = [obj for obj in bpy.data.objects if obj.type == "MESH"]
expected = {"face", "figure", "hair", "laptop", "pendant_chain", "code_pendant", "pendant_mark", "developer_wristband"}
assert {obj.name for obj in meshes} == expected
assert {document["nodes"][i]["name"] for skin in document["skins"] for i in skin["joints"]} == set(parents)
assert {node["name"] for node in document["nodes"] if "mesh" in node} == expected
assert set(bpy.data.objects) == set(meshes + [rig])
assert not bpy.data.actions
triangles = sum(len(f.vertices) - 2 for obj in meshes for f in obj.data.polygons)
assert triangles < 60000, triangles
for obj in meshes:
    assert any(mod.type == "ARMATURE" and mod.object == rig for mod in obj.modifiers), obj.name
    assert all(group.name in parents for group in obj.vertex_groups), obj.name
    for v in obj.data.vertices:
        assert all(math.isfinite(c) for c in v.co), (obj.name, v.index)
        assert abs(sum(g.weight for g in v.groups) - 1) < 1e-3, (obj.name, v.index)
for picture in bpy.data.images:
    assert picture.packed_file is not None, picture.name
assert "laptop_lid_stickers" in bpy.data.materials
figure = bpy.data.objects["figure"]
laptop = bpy.data.objects["laptop"]
case = BVHTree.FromPolygons([laptop.matrix_world @ v.co for v in laptop.data.vertices], [list(f.vertices) for f in laptop.data.polygons])
skin_vertices = {i for f in figure.data.polygons if figure.data.materials[f.material_index].name == "skin_body" for i in f.vertices}
hand_points = [figure.matrix_world @ v.co for v in figure.data.vertices if v.index in skin_vertices and all(figure.vertex_groups[g.group].name == "elbow_r" for g in v.groups)]
hand_gap = min(case.find_nearest(p)[3] for p in hand_points)
assert 0.0002 < hand_gap < 0.003, ("Laptop floats away from hand", hand_gap)
tee_faces = [list(f.vertices) for f in figure.data.polygons if figure.data.materials[f.material_index].name == "tee"]
tee = BVHTree.FromPolygons([figure.matrix_world @ v.co for v in figure.data.vertices], tee_faces)
pendant = bpy.data.objects["code_pendant"]
points = [pendant.matrix_world @ v.co for v in pendant.data.vertices]
x0, x1 = min(v.x for v in points), max(v.x for v in points)
z0, z1 = min(v.z for v in points), max(v.z for v in points)
back = max(v.y for v in points)
clearance = []
for ix in range(9):
    for iz in range(9):
        x, z = x0 + (x1 - x0) * ix / 8, z0 + (z1 - z0) * iz / 8
        hit = tee.ray_cast(Vector((x, back, z)), Vector((0, 1, 0)), 0.03)[0]
        assert hit is not None, ("Pendant misses tee", x, z)
        clearance.append(hit.y - back)
assert min(clearance) > 0.0005 and max(clearance) < 0.015, (min(clearance), max(clearance))
tee_points = [figure.matrix_world @ figure.data.vertices[i].co for f in tee_faces for i in f]
assert max(v.z for v in tee_points) < 1.44, "Neckline vertices protrude"
assert min(v.z for v in tee_points) > 0.83, "Tee hem protrudes"
poses = {
    "rest": {},
    "wave": {"arm_r": (-2.6, 0, 0.25)},
    "sit": {"leg_l": (-1.45, 0, 0), "leg_r": (-1.45, 0, 0), "knee_l": (1.45, 0, 0), "knee_r": (1.45, 0, 0), "arm_l": (-0.6, 0, 0), "arm_r": (-0.6, 0, 0), "elbow_l": (-0.8, 0, 0), "elbow_r": (-0.8, 0, 0), "body": (0.22, 0, 0)},
    "carry": {"arm_r": (-0.4, 0, 0), "elbow_r": (-1.2, 0, 0)},
}
scene = bpy.context.scene
if preview:
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = 2.0
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3.2
    scene.collection.objects.link(sun)
    scene.world = bpy.data.worlds.new("world")
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.42, 0.44, 0.5, 1)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.render.resolution_x, scene.render.resolution_y = 650, 800
for name, pose in poses.items():
    for bone in rig.pose.bones:
        bone.rotation_mode = "XYZ"
        bone.rotation_euler = pose.get(bone.name, (0, 0, 0))
    bpy.data.objects["laptop"].hide_render = name != "carry"
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    for obj in meshes:
        evaluated = obj.evaluated_get(graph)
        data = evaluated.to_mesh()
        points = [evaluated.matrix_world @ v.co for v in data.vertices]
        assert all(math.isfinite(c) and abs(c) < 3 for p in points for c in p), (name, obj.name)
        evaluated.to_mesh_clear()
    if preview:
        views = (-0.55, 0.55) if name == "rest" else (-0.55,)
        for side in views:
            direction = Vector((side, -0.93, 0.12)).normalized()
            target = Vector((0, -0.1 if name == "sit" else 0, 1.0))
            camera.location = target + direction * 6
            camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
            sun.rotation_euler = (Vector((0.35, 0.2, 1)).normalized() + direction * 1.2).to_track_quat("Z", "Y").to_euler()
            scene.render.filepath = f"{preview}-{name}-{'left' if side < 0 else 'right'}.png"
            bpy.ops.render.render(write_still=True)
print("PASS reimport-character", {"meshes": len(meshes), "triangles": triangles, "poses": list(poses), "pendant_clearance_mm": [round(min(clearance) * 1000, 2), round(max(clearance) * 1000, 2)]})
