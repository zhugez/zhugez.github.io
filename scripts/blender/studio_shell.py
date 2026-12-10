import math
import sys
from collections import defaultdict

import bmesh
import bpy
from mathutils import Vector


out, source = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
collection = bpy.data.collections.new("Studio shell")
scene.collection.children.link(collection)
batches = defaultdict(bmesh.new)

LEFT, RIGHT, BACK, FRONT = -3.0, 2.821, -1.88, 2.0
BASE = -0.398


def point(x, y, z):
    return Vector((x, -z, y))


def linear(hex_color):
    def channel(i):
        v = int(hex_color[i:i + 2], 16) / 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return [channel(i) for i in (0, 2, 4)]


def material(name, dark, light, roughness, metal=0, emission=0):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    color = (*linear(dark), 1)
    mat.diffuse_color = color
    mat["day_color"] = linear(light)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Emission Color"].default_value = color
    bsdf.inputs["Emission Strength"].default_value = emission
    return mat


plaster = material("Shell_plaster", "af9b82", "e1d2b9", .88)
oak = material("Shell_walnut", "8d603d", "ad825b", .58)
felt = material("Shell_felt", "374b44", "566d60", .95)
graphite = material("Shell_graphite", "282724", "443e35", .81)
brass = material("Shell_brass", "bb8d59", "bc955f", .43, .64)
light_strip = material("Shell_diffuser", "f4c579", "ffe2b2", .65, emission=.5)


def box(mat, x0, x1, y0, y1, z0, z1, bevel=.006):
    bm = batches[mat]
    verts = bmesh.ops.create_cube(bm, size=1)["verts"]
    center = point((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    for v in verts:
        v.co = center + Vector((v.co.x * (x1 - x0), v.co.y * (z1 - z0), v.co.z * (y1 - y0)))
    edges = {edge for v in verts for edge in v.link_edges}
    width = min(bevel, min(x1 - x0, y1 - y0, z1 - z0) / 3)
    bmesh.ops.bevel(bm, geom=[*verts, *edges], offset=width, segments=2, affect="EDGES")


def stepped_wall():
    bm = batches[plaster]
    ribs = []
    for i in range(25):
        z = BACK + .001 + (FRONT - BACK - .001) * i / 24
        t = max(0, (z - .35) / (FRONT - .35))
        top = 2.45 - .58 * t * t * (3 - 2 * t)
        ribs.append([bm.verts.new(point(x, y, z)) for x, y in
                     [(RIGHT, BASE), (RIGHT + .145, BASE), (RIGHT + .145, top), (RIGHT, top)]])
    bm.faces.new(ribs[0][::-1])
    for left, right in zip(ribs, ribs[1:]):
        for i in range(4):
            j = (i + 1) % 4
            bm.faces.new((left[i], left[j], right[j], right[i]))
    bm.faces.new(ribs[-1])


box(plaster, LEFT, RIGHT + .145, BASE, 2.7, BACK - .12, BACK)
stepped_wall()
box(oak, LEFT + .015, RIGHT - .012, BASE + .003, .4, BACK + .001, BACK + .025)
box(oak, RIGHT - .026, RIGHT - .001, BASE + .003, .41, BACK + .032, FRONT - .015)
box(brass, LEFT + .018, RIGHT - .033, .4, .419, BACK + .002, BACK + .025, .003)

box(graphite, -1.93, .15, .52, 1.91, BACK + .001, BACK + .015)
box(felt, .54, 2.78, 1.36, 2.44, BACK + .001, BACK + .012)
for x in (.56, 1.33, 2.04, 2.745):
    box(oak, x, x + .023, 1.385, 2.404, BACK + .013, BACK + .032, .004)
box(oak, .556, 2.768, 2.408, 2.437, BACK + .013, BACK + .039, .003)

box(felt, RIGHT - .018, RIGHT - .001, 1.49, 2.25, -1.22, .32)
for i in range(29):
    z = -1.19 + i * .052
    box(oak, RIGHT - .03, RIGHT - .019, 1.515, 2.224, z, z + .027, .003)
box(brass, RIGHT - .034, RIGHT - .002, 1.478, 1.494, -1.218, .318, .002)
box(brass, RIGHT - .034, RIGHT - .002, 2.246, 2.262, -1.218, .318, .002)

box(felt, RIGHT - .030, RIGHT - .001, 1.035, 1.625, .875, 1.975)
box(oak, RIGHT - .052, RIGHT - .026, 1.618, 1.648, .875, 1.975, .004)
box(oak, RIGHT - .127, RIGHT - .031, 1.042, 1.075, .900, 1.950)
box(brass, RIGHT - .119, RIGHT - .108, 1.070, 1.091, .901, 1.949, .003)

box(plaster, LEFT + .02, RIGHT - .014, 2.625, 2.7, BACK + .001, -1.44)
box(graphite, LEFT + .04, RIGHT - .03, 2.606, 2.624, -1.493, -1.443, .003)
box(light_strip, LEFT + .06, RIGHT - .05, 2.6, 2.605, -1.477, -1.456, .001)

for mat, bm in batches.items():
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    data = bpy.data.meshes.new(mat.name)
    bm.to_mesh(data)
    bm.free()
    mesh = bpy.data.objects.new(mat.name, data)
    collection.objects.link(mesh)
    mesh.data.materials.append(mat)

for name, xyz in (
    ("acoustic_shell_sign", (RIGHT - .055, 1.858, -.454)),
    ("acoustic_shell_mural", (RIGHT - .016, 1.60, -1.49)),
    ("vinyl_wall_mount", (RIGHT - .043, 1.062, 1.425)),
):
    anchor = bpy.data.objects.new(name, None)
    anchor.location = point(*xyz)
    collection.objects.link(anchor)

bpy.ops.wm.save_as_mainfile(filepath=source)
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_extras=True)
