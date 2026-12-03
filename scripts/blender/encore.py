"""Adapt the user-supplied static Encore model to the existing mascot's nine pivots.

Run with Blender: --python scripts/blender/encore.py -- output.glb
Source and reported license: docs/mascot-sources.md.
"""
import hashlib
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

SOURCE = os.path.join(os.path.dirname(__file__), '../../assets/encorenew1_1_wuthering_waves.glb')
out = sys.argv[sys.argv.index('--') + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.abspath(SOURCE))
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
assert len(meshes) == 37
points = [o.matrix_world @ v.co for o in meshes for v in o.data.vertices]
bottom, top = min(p.z for p in points), max(p.z for p in points)
scale = 0.78 / (top - bottom)
parents = {'character': None, 'body': 'character', 'head': 'body', 'arm_l': 'body', 'arm_r': 'body',
           'leg_l': 'character', 'leg_r': 'character', 'tail_l': 'head', 'tail_r': 'head'}
positions = {'character': (0, 0, bottom), 'body': (0, 0, 2.15), 'head': (0, 0, 3.22),
             'arm_l': (0.31, 0, 2.98), 'arm_r': (-0.31, 0, 2.98),
             'leg_l': (0.17, 0, 1.65), 'leg_r': (-0.17, 0, 1.65),
             'tail_l': (0.4, 0.12, 3.60), 'tail_r': (-0.4, 0.12, 3.60)}

def smooth(a, b, value):
    t = min(1, max(0, (value - a) / (b - a)))
    return t * t * (3 - 2 * t)

def normalized(p):
    return (p - Vector((0, 0, bottom))) * scale

arm_parts = 0
for index, obj in enumerate(meshes):
    matrix = obj.matrix_world.copy()
    vertices = [matrix @ v.co for v in obj.data.vertices]
    normals = [(matrix.to_3x3().inverted().transposed() @ n.vector).normalized() for n in obj.data.corner_normals]
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    has_arms = max(abs(p.x) for p in vertices) > 0.9 and max(p.z for p in vertices) > 2.9
    arm_parts += has_arms
    hair = obj.name.startswith('MI_Hair_')
    is_head = min(p.z for p in vertices) > 3.17
    weights, rotations = [], []
    for vertex, p in zip(obj.data.vertices, vertices):
        side = 'l' if p.x >= 0 else 'r'
        mix = {'body': 1.0}
        arm = smooth(0.29, 0.59, abs(p.x)) if has_arms and p.z > 2.25 else 0
        if arm:
            # Bake a relaxed arm angle before binding; runtime rotations start at zero.
            pivot = Vector(positions['arm_' + side])
            rotation = Matrix.Rotation(0.48 if side == 'l' else -0.48, 3, 'Y')
            p = p.lerp(pivot + rotation @ (p - pivot), arm)
            mix = {'body': 1 - arm, 'arm_' + side: arm}
        elif hair:
            tail = 0.85 * (1 - smooth(2.7, 3.7, p.z))
            mix = {'head': 1 - tail, 'tail_' + side: tail}
        elif is_head:
            mix = {'head': 1.0}
        elif p.z > 2.98:
            head = smooth(2.98, 3.25, p.z)
            mix = {'body': 1 - head, 'head': head}
        elif p.z < 1.6 and abs(p.x) < 0.39 and not (p.y > 0.3):
            leg = 1 - smooth(1.3, 1.6, p.z)
            mix = {'body': 1 - leg, 'leg_' + side: leg}
        vertex.co = normalized(p)
        weights.append({name: weight for name, weight in mix.items() if weight > 0})
        rotations.append((arm, side))
    transformed = []
    for loop, normal in zip(obj.data.loops, normals):
        arm, side = rotations[loop.vertex_index]
        if arm:
            turn = Matrix.Rotation(0.48 if side == 'l' else -0.48, 3, 'Y')
            normal = normal.lerp(turn @ normal, arm).normalized()
        transformed.append(tuple(normal))
    obj.data.normals_split_custom_set(transformed)
    for name in parents:
        obj.vertex_groups.new(name=name)
    for vertex, mix in zip(obj.data.vertices, weights):
        assert abs(sum(mix.values()) - 1) < 1e-6
        for name, weight in mix.items():
            obj.vertex_groups[name].add([vertex.index], weight, 'REPLACE')
    obj.name = 'encore_part_' + str(index)
assert arm_parts == 2, arm_parts

for obj in list(bpy.data.objects):
    if obj not in meshes:
        bpy.data.objects.remove(obj, do_unlink=True)
rig = bpy.data.objects.new('encore_rig', bpy.data.armatures.new('encore_rig'))
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
rig.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for name, parent in parents.items():
    bone = rig.data.edit_bones.new(name)
    bone.head = normalized(Vector(positions[name]))
    bone.tail = bone.head + Vector((0, 0, 0.04))
    if parent:
        bone.parent = rig.data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
for obj in meshes:
    obj.parent = rig
    obj.modifiers.new('mascot', 'ARMATURE').object = rig
for bone in rig.pose.bones:
    bone.rotation_mode = 'XYZ'
    assert sum(abs(a) for a in bone.rotation_euler) < 1e-6
bpy.context.scene['source'] = 'Encore(new)1_1 wuthering waves, ilyakardailskiy; metadata reports CC-BY-4.0; see docs/mascot-sources.md'
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, use_selection=True, export_extras=True)
print('MASCOT', {'meshes': len(meshes), 'height': 0.78, 'source_sha256': hashlib.sha256(open(SOURCE, 'rb').read()).hexdigest()})
