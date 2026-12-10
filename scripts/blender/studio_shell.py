import random
import sys
from collections import defaultdict

import bmesh
import bpy
from mathutils import Vector


out, source = sys.argv[sys.argv.index("--") + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
collection = bpy.data.collections.new("808 studio")
scene.collection.children.link(collection)
batches = defaultdict(bmesh.new)

LEFT, RIGHT, BACK, FRONT = -3.55, 3.35, -2.48, 2.62
FLOOR, TOP = .037, 2.68


def point(x, y, z):
    return Vector((x, -z, y))


def srgb(hex_color):
    rgb = [int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in rgb]


def finish(name, dusk, day, roughness=.8, metal=0, emission=0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(node for node in mat.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    mat.diffuse_color = color = (*srgb(dusk), 1)
    mat["day_color"] = srgb(day)
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Emission Color"].default_value = color
    bsdf.inputs["Emission Strength"].default_value = emission
    return mat


cream = finish("Acoustic linen", "253b81", "34509c", .94)
rust = finish("Fired orange wool", "26346b", "34478a", .97)
rose = finish("Rose plaster", "bc9590", "c9a8a3", .94)
sand = finish("Sand linen", "aa8865", "bd9f80", .94)
rib = finish("Oak rib", "986e4d", "ad8666", .66)
graphite = finish("Graphite powdercoat", "222339", "2e3049", .72)
wood = finish("Smoked veneer", "3e2827", "573c39", .67)
edge = finish("Veneer end grain", "947152", "a8876a", .66)
shadow = finish("Blackened steel", "1b1922", "28252f", .62, .3)
cloth = finish("Wine weave", "7d253f", "8f3a52", .96)
seat = finish("Wine seat", "ac4057", "bd586c", .96)
rug = finish("Sisal rug", "9b786a", "ad8e81", .99)
lamp = finish("Warm diffuser", "ffd999", "ffe2b8", .65, emission=.65)
planks = [finish(f"Smoked oak {i + 1}", dusk, day, .7) for i, (dusk, day) in enumerate([
    ("b29771", "c2a985"), ("ba9c75", "c9ae8a"), ("ad926d", "bea683"),
    ("c3a788", "d0b89b"), ("b39a7b", "c3ad91"), ("bb9f7e", "c9b193"),
])]


def box(part, mat, x0, x1, y0, y1, z0, z1, bevel=.006):
    bm = batches[part, mat]
    verts = bmesh.ops.create_cube(bm, size=1)["verts"]
    center = point((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
    for v in verts:
        v.co = center + Vector((v.co.x * (x1 - x0), v.co.y * (z1 - z0), v.co.z * (y1 - y0)))
    if bevel >= .008:
        edges = {edge for v in verts for edge in v.link_edges}
        width = min(bevel, min(x1 - x0, y1 - y0, z1 - z0) / 3)
        bmesh.ops.bevel(bm, geom=[*verts, *edges], offset=width, segments=2 if bevel >= .03 else 1, affect="EDGES")


rng = random.Random(808)
box("studio_floor", graphite, LEFT - .13, RIGHT + .13, -.13, FLOOR - .012, BACK - .13, FRONT, .012)
for i in range(37):
    x = LEFT - .002 + i * (RIGHT - LEFT + .004) / 37
    w = (RIGHT - LEFT + .004) / 37
    breaks = sorted([BACK, BACK + 1.12 + (i % 3) * .39, BACK + 2.76 + (i % 4) * .36, FRONT])
    for a, b in zip(breaks, breaks[1:]):
        box("studio_planks", rng.choice(planks), x + .0006, x + w - .0006, FLOOR - .022, FLOOR, a + .0008, b - .0008, 0)

box("wall_back", graphite, LEFT - .125, RIGHT + .125, FLOOR, TOP, BACK - .13, BACK, 0)
for i, (x0, x1) in enumerate(zip([-3.54, -2.26, -1.41, -.41, .53, 1.47, 2.32], [-2.27, -1.42, -.42, .52, 1.46, 2.31, 3.34])):
    box("wall_back", rust if i in (1, 5) else cream, x0, x1, .25, 2.39, BACK, BACK + .041, .003)
# A sixteen-step diffuser above the desk. Depth and height, not painted stripes.
for i, step in enumerate((4, 2, 5, 3, 6, 3, 4, 2, 5, 3, 7, 4, 2, 5, 3, 4)):
    x = -1.31 + i * .158
    box("wall_back", edge, x, x + .123, 2.12 - step * .045, 2.29, BACK + .041, BACK + .065 + step * .009, .008)
box("wall_back", wood, LEFT, RIGHT, FLOOR, .248, BACK + .002, BACK + .047)

for part, x, inward in [("wall_left", LEFT, 1), ("wall_right", RIGHT, -1)]:
    def panel(mat, lo, hi, bottom, top, z0, z1, bevel=.005):
        low, high = sorted((x + inward * lo, x + inward * hi))
        box(part, mat, low, high, bottom, top, z0, z1, bevel)

    panel(graphite, -.13, 0, FLOOR, TOP, BACK + .001, FRONT, 0)
    panel(wood, 0, .042, FLOOR, .223, BACK + .059, FRONT)
    for i, (z0, z1) in enumerate(zip([-2.431, -1.41, -.29, .82, 1.78], [-1.42, -.30, .81, 1.77, FRONT])):
        panel(rose if part == "wall_left" else sand, 0, .04, .225, 2.387, z0, z1, .003)

# Wide ribs leave the vinyl rail clear and cast shadows even at thumbnail scale.
for z in (.10, .27, .44, .61, .78, .95, 1.12, 1.29):
    box("wall_right", rib, RIGHT - .082, RIGHT - .04, 1.65, 2.36, z, z + .095, .003)

box("studio_ceiling", cream, LEFT, RIGHT, TOP, TOP + .068, BACK, FRONT, 0)
box("studio_ceiling", shadow, LEFT + .026, RIGHT - .026, TOP - .04, TOP, -1.51, -1.47)
for x in (-2.45, -.38, 1.85, 2.86):
    box("studio_ceiling", graphite, x - .065, x + .065, TOP - .12, TOP - .033, -1.56, -1.43, .008)
    box("studio_ceiling", lamp, x - .047, x + .047, TOP - .123, TOP - .12, -1.54, -1.45, .001)

box("Cube005", wood, -1.99, -1.13, .105, .195, -.665, 1.55, .016)
box("Cube005", cloth, -1.99, -1.14, .187, .344, -.675, 1.56, .055)
for z in (-.544, 1.397):
    box("Cube005", cloth, -1.95, -1.183, .297, .589, z - .094, z + .094, .03)
for x in (-1.90, -1.28):
    for z in (-.54, 1.42):
        box("Cube005", shadow, x - .034, x + .034, FLOOR, .12, z - .04, z + .04)
for a, b in [(-.446, .426), (.437, 1.277)]:
    box("Cube006", seat, -1.975, -1.345, .311, .456, a, b, .055)
    box("Cube007", cloth, -1.376, -1.12, .317, .903, a - .002, b + .002, .067)

box("lounge_rug", rug, -2.916, -.99, FLOOR - .009, FLOOR + .011, -1.10, 1.95, .002)
for x in (-2.89, -1.058):
    box("lounge_rug", edge, x, x + .015, FLOOR + .011, FLOOR + .013, -1.06, 1.91, 0)

box("Plane007", shadow, -3.489, -3.036, FLOOR, .117, -1.53, 1.15)
box("Plane007", wood, -3.503, -2.96, .111, .496, -1.625, 1.24, .013)
box("Plane007", edge, -3.506, -2.949, .495, .525, -1.638, 1.252)
for z in (-1.602, -.664, .274):
    box("Plane007", wood, -2.96, -2.936, .143, .478, z, z + .888)
    box("Plane007", shadow, -2.937, -2.930, .432, .456, z + .34, z + .54, .003)

box("Cylinder002", wood, -2.886, -2.143, .448, .483, -.344, .771, .019)
for x in (-2.825, -2.23):
    for z in (-.275, .702):
        box("Cylinder002", shadow, x - .027, x + .027, FLOOR, .46, z - .038, z + .038)

box("record_facing", shadow, 2.769, 3.256, FLOOR, .109, -.027, 1.927)
box("record_facing", wood, 2.71, 3.309, .557, .580, -.11, 1.99)
box("record_facing", wood, 3.266, 3.307, .104, .56, -.105, 1.982)
for z in (-.105, .594, 1.935):
    box("record_facing", wood, 2.716, 3.264, .103, .557, z, z + .047)
box("record_facing", edge, 2.72, 3.267, .118, .14, -.058, .594)
box("record_facing", edge, 2.72, 3.267, .118, .14, .641, 1.935)
for z in (.68, 1.307):
    box("record_facing", wood, 2.694, 2.73, .143, .54, z, z + .593, .004)
    box("record_facing", shadow, 2.686, 2.697, .485, .506, z + .24, z + .351, .003)

box("wall_right", wood, 3.201, 3.306, 1.025, 1.061, .05, 1.34, .003)
box("wall_right", shadow, 3.199, 3.219, 1.058, 1.075, .055, 1.335, .002)
box("wall_right", wood, 3.275, 3.314, 1.57, 1.611, -.047, 1.436, .004)
box("wall_right", lamp, 3.283, 3.296, 1.567, 1.571, .017, 1.362, .001)

box("desk_facing", wood, -1.11, 1.15, .751, .802, -2.444, -1.501, .012)
box("desk_facing", shadow, -1.068, -.915, FLOOR, .105, -2.3, -1.676)
box("desk_facing", wood, -1.096, -.887, .094, .752, -2.319, -1.654, .012)
for y in (.107, .326, .549):
    box("desk_facing", edge, -1.087, -.896, y, y + .194, -1.656, -1.632, .005)
    box("desk_facing", shadow, -1.053, -.930, y + .146, y + .166, -1.633, -1.621, .003)

parts = {}


def root(name):
    if name not in parts:
        parts[name] = bpy.data.objects.new(name, None)
        collection.objects.link(parts[name])
    return parts[name]


for (part, mat), bm in batches.items():
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    # Meter-scale planar UVs let the cut oak and woven finishes keep their scale.
    uv = bm.loops.layers.uv.new("Surface")
    bm.normal_update()
    for face in bm.faces:
        axis = max(range(3), key=lambda i: abs(face.normal[i]))
        u, v = ((1, 2), (0, 2), (0, 1))[axis]
        for loop in face.loops:
            co = loop.vert.co
            loop[uv].uv = (co[u], co[v])
    data = bpy.data.meshes.new(part + " " + mat.name)
    bm.to_mesh(data)
    bm.free()
    mesh = bpy.data.objects.new(data.name, data)
    collection.objects.link(mesh)
    mesh.parent = root(part)
    mesh.data.materials.append(mat)

for name, xyz in (
    # Both face the desk: the hex sign above the monitor, the circuit mural to its right.
    ("acoustic_shell_sign", (-.03, 1.63, BACK + .046)),
    ("acoustic_shell_mural", (.88, 1.30, BACK + .043)),
    ("vinyl_wall_mount", (3.271, 1.061, .705)),
):
    anchor = root(name)
    anchor.location = point(*xyz)

bpy.ops.wm.save_as_mainfile(filepath=source)
bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_extras=True)
