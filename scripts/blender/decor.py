"""Build the decor that makes the studio a lived-in room: a rug, cushions, two plants, a floor lamp, a wall clock and a string
of fairy lights. The web app loads it next to studio-room.glb (scripts/prepare-props.sh), so the room model stays as it is.

Usage: blender -b --factory-startup --python scripts/blender/decor.py -- <out.glb>

All positions are in the metres and axes of the web app (glTF: Y up, the back wall at z = -1.88, the right wall at x = 2.82,
the floor at y = 0.037). P() turns them into Blender axes. The nodes clock_hour and clock_minute turn about the middle of the
clock; the app sets them to the time of the visitor.
"""
import math
import os
import random
import sys
import tempfile

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

out_glb = sys.argv[sys.argv.index("--") + 1]
bpy.ops.wm.read_factory_settings(use_empty=True)
collection = bpy.context.scene.collection
random.seed(3)
FLOOR, BACK_WALL = 0.037, -1.88


def P(x, y, z):
    return Vector((x, -z, y))


def srgb(hex_color):
    return tuple((int(hex_color[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))


def material(name, hex_color="ffffff", rough=0.85, glow=0.0, image=None):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*srgb(hex_color), 1)
    bsdf.inputs["Roughness"].default_value = rough
    if glow:
        bsdf.inputs["Emission Color"].default_value = (*srgb(hex_color), 1)
        bsdf.inputs["Emission Strength"].default_value = glow
    if image:
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        mat.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def root(name):
    obj = bpy.data.objects.new(name, None)
    collection.objects.link(obj)
    return obj


def mesh(name, verts, faces, mat, parent, smooth=True, uvs=None, origin=None):
    """verts are in app axes. origin, also in app axes, becomes the pivot of the node."""
    pivot = P(*origin) if origin else Vector()
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(P(*v) - pivot) for v in verts], [], faces)
    data.update()
    if uvs:
        layer = data.uv_layers.new(name="UVMap")
        for poly in data.polygons:
            for loop, vert in zip(poly.loop_indices, poly.vertices):
                layer.data[loop].uv = uvs[vert]
    data.polygons.foreach_set("use_smooth", [smooth] * len(data.polygons))
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    obj.location = pivot
    obj.parent = parent
    collection.objects.link(obj)
    return obj


def lathe(name, profile, centre, mat, parent, segments=24, caps=(True, True)):
    """Turn a profile of (radius, height) about a vertical axis at centre = (x, z)."""
    verts, faces = [], []
    for radius, height in profile:
        for k in range(segments):
            a = 2 * math.pi * k / segments
            verts.append((centre[0] + radius * math.cos(a), height, centre[1] + radius * math.sin(a)))
    for i in range(len(profile) - 1):
        for k in range(segments):
            j = (k + 1) % segments
            faces.append((i * segments + k, (i + 1) * segments + k, (i + 1) * segments + j, i * segments + j))
    for which, row in ((0, 0), (1, len(profile) - 1)):
        if caps[which]:
            ring = [row * segments + k for k in range(segments)]
            faces.append(tuple(ring[::-1] if which else ring))
    return mesh(name, verts, faces, mat, parent)


def tube(name, points, radius, mat, parent, sides=6):
    verts, faces = [], []
    points = [Vector(p) for p in points]
    for i, point in enumerate(points):
        along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        side = along.cross(Vector((0, 1, 0)) if abs(along.y) < 0.95 else Vector((1, 0, 0))).normalized()
        up = along.cross(side)
        r = radius[i] if isinstance(radius, (list, tuple)) else radius
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(tuple(point + side * r * math.cos(a) + up * r * math.sin(a)))
    for i in range(len(points) - 1):
        for k in range(sides):
            j = (k + 1) % sides
            faces.append((i * sides + k, i * sides + j, (i + 1) * sides + j, (i + 1) * sides + k))
    return mesh(name, verts, faces, mat, parent)


def ball(name, centre, radius, mat, parent, segments=10, rings=6):
    profile = [(radius * math.cos(math.pi * (i / rings - 0.5)), centre[1] + radius * math.sin(math.pi * (i / rings - 0.5))) for i in range(rings + 1)]
    return lathe(name, profile, (centre[0], centre[2]), mat, parent, segments, caps=(False, False))


def pillow(name, centre, size, mat, parent, turn=(0, 0, 0)):
    """A soft box. turn is an Euler rotation in app axes."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=min(size) * 0.42, segments=4, affect="EDGES", profile=0.6)
    spin = Euler(turn).to_matrix()
    verts = [tuple(Vector(centre) + spin @ v.co) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return mesh(name, verts, faces, mat, parent)


# ---- rug: a woven pattern painted here, on a sheet 3 mm thick so that the contact shadows of the app stay above it ----
def rug_image():
    width, height = 512, 448
    ys, xs = np.mgrid[0:height, 0:width]
    u, v = xs / width, ys / height
    cream, indigo, clay, sand = (np.array(srgb_plain(c)) for c in ("e7dccb", "414f82", "c4725a", "d2c0a3"))
    image = np.broadcast_to(cream, (height, width, 3)).copy()
    weave = 0.03 * np.sin(xs * 2.2) * np.sin(ys * 2.2)
    edge = np.minimum(np.minimum(u, 1 - u) * width / height, np.minimum(v, 1 - v))
    image[(edge > 0.035) & (edge < 0.06)] = indigo
    image[(edge > 0.075) & (edge < 0.085)] = clay
    inner = edge > 0.11
    cell_u, cell_v = (u * 7) % 1 - 0.5, (v * 6) % 1 - 0.5
    diamond = np.abs(cell_u) + np.abs(cell_v)
    image[inner & (diamond < 0.34) & (diamond > 0.27)] = indigo
    image[inner & (diamond < 0.12)] = clay
    image[inner & (np.abs(diamond - 0.46) < 0.012)] = sand
    image = np.clip(image + weave[..., None], 0, 1)
    pixels = np.dstack([image, np.ones((height, width))])[::-1].astype(np.float32)
    picture = bpy.data.images.new("rug", width, height)
    picture.pixels.foreach_set(pixels.ravel())
    picture.filepath_raw = os.path.join(tempfile.mkdtemp(), "rug.png")
    picture.file_format = "PNG"
    picture.save()
    return picture


def srgb_plain(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4))


RUG = (-0.72, 0.25), (2.4, 2.0)   # centre (x, z), size: it lies under the coffee table and the front of both sofas
rug = root("decor_rug")
corner, steps = 0.12, 6
outline = []
for sx, sz, start in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
    for i in range(steps + 1):
        a = math.radians(start + 90 * i / steps)
        outline.append((RUG[0][0] + sx * (RUG[1][0] / 2 - corner) + corner * math.cos(a), RUG[0][1] + sz * (RUG[1][1] / 2 - corner) + corner * math.sin(a)))
top = [(x, FLOOR + 0.003, z) for x, z in outline]
mesh("rug_pile", top + [(RUG[0][0], FLOOR + 0.003, RUG[0][1])], [(len(top), (i + 1) % len(top), i) for i in range(len(top))], material("rug", image=rug_image(), rough=1.0), rug,
     smooth=False, uvs=[((x - RUG[0][0]) / RUG[1][0] + 0.5, (z - RUG[0][1]) / RUG[1][1] + 0.5) for x, _, z in top] + [(0.5, 0.5)])

# ---- cushions on the sofas: the two accent colours of the room ----
cushions = root("decor_cushions")
pillow("cushion_mustard", (-1.22, 0.6, 1.53), (0.42, 0.4, 0.13), material("cushion_mustard", "d7a03e"), cushions, (-0.42, 0.12, 0.05))
pillow("cushion_teal", (0.12, 0.6, 1.53), (0.42, 0.4, 0.13), material("cushion_teal", "2f7f86"), cushions, (-0.4, -0.15, -0.06))
pillow("cushion_cream", (-0.35, 0.58, 1.55), (0.36, 0.34, 0.12), material("cushion_cream", "e9e1d2"), cushions, (-0.5, 0.05, 0.0))
pillow("cushion_clay", (-2.44, 0.6, -0.45), (0.13, 0.4, 0.42), material("cushion_clay", "c4725a"), cushions, (0.0, 0.1, -0.4))

# ---- monstera by the shelves, in front of the floor lamp ----
def leaf(name, base, direction, length, tilt, mat, parent):
    """A heart-shaped leaf that starts at base and points along direction, with a fold along its rib."""
    direction = Vector(direction).normalized()
    side = direction.cross(Vector((0, 1, 0))).normalized()
    normal = side.cross(direction)
    verts, faces = [tuple(Vector(base))], []
    count = 20
    for i in range(count):
        t = 2 * math.pi * i / count
        across = 16 * math.sin(t) ** 3 / 16
        along = (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t) + 17) / 29
        droop = -0.28 * across * across - tilt * along * along
        verts.append(tuple(Vector(base) + direction * (1 - along) * length + side * across * length * 0.52 + normal * droop * length))
    for i in range(count):
        faces.append((0, 1 + i, 1 + (i + 1) % count))
    return mesh(name, verts, faces, mat, parent)


monstera = root("decor_monstera")
SPOT = (-2.2, -1.3)
lathe("monstera_pot", [(0.15, FLOOR), (0.17, FLOOR + 0.02), (0.21, FLOOR + 0.34), (0.19, FLOOR + 0.34), (0.185, FLOOR + 0.3)], SPOT, material("pot_clay", "c98a66"), monstera, 28, caps=(True, False))
lathe("monstera_soil", [(0.0, FLOOR + 0.3), (0.186, FLOOR + 0.3)], SPOT, material("soil", "3a2a22", 1.0), monstera, 16, caps=(False, False))
leaf_dark, leaf_light, stem_green = material("leaf_dark", "2f6b46"), material("leaf_light", "3f8a58"), material("stem", "4a7a4a")
for i in range(11):
    turn = i * 2.4 + random.uniform(-0.2, 0.2)
    reach, height = 0.2 + 0.03 * (i % 4), FLOOR + 0.62 + 0.065 * i
    foot = Vector((SPOT[0] + 0.05 * math.cos(turn), FLOOR + 0.3, SPOT[1] + 0.05 * math.sin(turn)))
    tip = Vector((SPOT[0] + reach * math.cos(turn), height, SPOT[1] + reach * math.sin(turn)))
    bend = (foot + tip) / 2 + Vector((0.02 * math.cos(turn), 0.12, 0.02 * math.sin(turn)))
    tube(f"monstera_stem_{i}", [foot, foot.lerp(bend, 0.6), bend, bend.lerp(tip, 0.6), tip], [0.011, 0.01, 0.009, 0.008, 0.007], stem_green, monstera, 5)
    leaf(f"monstera_leaf_{i}", tip, (math.cos(turn), -0.25 - 0.03 * (i % 3), math.sin(turn)), 0.3 + 0.025 * (i % 3), 0.18, leaf_dark if i % 3 else leaf_light, monstera)

# ---- snake plant by the right wall ----
snake = root("decor_snake_plant")
SPOT = (2.58, 1.8)
lathe("snake_pot", [(0.1, FLOOR), (0.115, FLOOR + 0.015), (0.13, FLOOR + 0.24), (0.118, FLOOR + 0.24), (0.115, FLOOR + 0.21)], SPOT, material("pot_white", "eceae4", 0.5), snake, 24, caps=(True, False))
lathe("snake_soil", [(0.0, FLOOR + 0.21), (0.116, FLOOR + 0.21)], SPOT, bpy.data.materials["soil"], snake, 14, caps=(False, False))
blade_dark, blade_edge = material("blade_dark", "2d5f44"), material("blade_edge", "b9c46a")
for i in range(10):
    turn = i * 2.0 + random.uniform(-0.3, 0.3)
    height, lean, wide = random.uniform(0.42, 0.72), random.uniform(0.02, 0.1), random.uniform(0.028, 0.04)
    foot = Vector((SPOT[0] + 0.05 * math.cos(turn), FLOOR + 0.21, SPOT[1] + 0.05 * math.sin(turn)))
    out, across = Vector((math.cos(turn), 0, math.sin(turn))), Vector((-math.sin(turn), 0, math.cos(turn)))
    verts, faces, rows = [], [], 7
    for r in range(rows + 1):
        t = r / rows
        middle = foot + Vector((0, height * t, 0)) + out * lean * t * t
        half = wide * (0.7 + 0.5 * math.sin(math.pi * min(1, t * 1.25))) * (1 - t ** 3) + 0.001
        twist = across * math.cos(0.5 * t) + out * math.sin(0.5 * t)
        verts += [tuple(middle - twist * half), tuple(middle + out * half * 0.25), tuple(middle + twist * half)]
    for r in range(rows):
        for k in range(2):
            a = r * 3 + k
            faces.append((a, a + 1, a + 4, a + 3))
    mesh(f"snake_blade_{i}", verts, faces, blade_dark if i % 4 else blade_edge, snake)

# ---- floor lamp in the back left corner, under the shelves (their underside is at 1.69) ----
lamp = root("decor_floor_lamp")
SPOT = (-2.64, -1.66)
brass = material("lamp_brass", "b08d57", 0.35)
lathe("lamp_base", [(0.0, FLOOR), (0.16, FLOOR), (0.16, FLOOR + 0.012), (0.03, FLOOR + 0.03)], SPOT, brass, lamp, 28, caps=(False, False))
tube("lamp_pole", [(SPOT[0], FLOOR + 0.02, SPOT[1]), (SPOT[0], 1.5, SPOT[1])], 0.011, brass, lamp, 8)
lathe("lamp_shade", [(0.13, 1.6), (0.2, 1.32)], SPOT, material("lamp_shade", "f1dfbe", 0.9, glow=1.1), lamp, 28, caps=(False, False))
ball("lamp_bulb", (SPOT[0], 1.44, SPOT[1]), 0.045, material("lamp_bulb", "ffd9a0", 0.4, glow=4.0), lamp)

# ---- wall clock between the TV and the posters. The beam hides the wall above 2.29 from the camera of the room. ----
clock = root("decor_clock")
MIDDLE, RADIUS = (0.545, 1.9), 0.13


def disc(name, radius, z0, z1, mat, parent, segments=36, origin=None):
    verts, faces = [], []
    for z in (z0, z1):
        for k in range(segments):
            a = 2 * math.pi * k / segments
            verts.append((MIDDLE[0] + radius * math.cos(a), MIDDLE[1] + radius * math.sin(a), z))
    for k in range(segments):
        j = (k + 1) % segments
        faces.append((k, j, segments + j, segments + k))
    faces.append(tuple(range(segments, 2 * segments)))
    return mesh(name, verts, faces, mat, parent, smooth=False, origin=origin)


def bar(name, x0, x1, y0, y1, z0, z1, mat, parent, turn=0.0, origin=None):
    spin = Matrix.Rotation(turn, 2)
    corners = []
    for z in (z0, z1):
        for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1)):
            p = spin @ Vector((x, y))
            corners.append((MIDDLE[0] + p.x, MIDDLE[1] + p.y, z))
    faces = [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    return mesh(name, corners, faces, mat, parent, smooth=False, origin=origin)


ink = material("clock_ink", "1b1d26", 0.5)
disc("clock_rim", RADIUS, BACK_WALL, BACK_WALL + 0.03, ink, clock)
disc("clock_face", RADIUS - 0.014, BACK_WALL + 0.02, BACK_WALL + 0.032, material("clock_face", "f1ecdf", 0.7, glow=0.25), clock)
for hour in range(12):
    long = hour % 3 == 0
    bar(f"clock_tick_{hour}", -0.004 if long else -0.0025, 0.004 if long else 0.0025, RADIUS - (0.045 if long else 0.034), RADIUS - 0.022, BACK_WALL + 0.032, BACK_WALL + 0.035, ink, clock, -hour * math.pi / 6)
PIVOT = (MIDDLE[0], MIDDLE[1], BACK_WALL + 0.036)
bar("clock_hour", -0.006, 0.006, -0.012, 0.064, BACK_WALL + 0.036, BACK_WALL + 0.04, ink, clock, origin=PIVOT)
bar("clock_minute", -0.004, 0.004, -0.015, 0.096, BACK_WALL + 0.041, BACK_WALL + 0.044, ink, clock, origin=PIVOT)
disc("clock_cap", 0.011, BACK_WALL + 0.044, BACK_WALL + 0.048, material("clock_cap", "c4725a", 0.4), clock)

# ---- fairy lights strung along the front edge of the beam (z = -1.42), where the camera of the room sees them ----
lights = root("decor_fairy_lights")
wire, bulb = material("fairy_wire", "20222b"), material("fairy_bulb", "ffd9a0", 0.4, glow=5.0)
HOOKS = [-2.9 + 0.82 * i for i in range(8)]
path = []
for a, b in zip(HOOKS, HOOKS[1:]):
    for i in range(8):
        t = i / 8
        path.append((a + (b - a) * t, 2.64 - 0.08 * math.sin(math.pi * t), -1.405))
path.append((HOOKS[-1], 2.64, -1.405))
tube("fairy_wire", path, 0.003, wire, lights, 4)
for i, (x, y, z) in enumerate(path):
    if i % 2 == 1:
        ball(f"fairy_bulb_{i}", (x, y - 0.022, z + 0.004), 0.015, bulb, lights, 8, 5)

# one mesh for each material inside a group keeps the draw calls low. The clock hands stay apart: they turn.
for group in (rug, cushions, monstera, snake, lamp, clock, lights):
    for mat in {child.data.materials[0] for child in group.children}:
        same = [child for child in group.children if child.data.materials[0] == mat and not child.name.startswith(("clock_hour", "clock_minute"))]
        if len(same) > 1:
            with bpy.context.temp_override(active_object=same[0], object=same[0], selected_objects=same, selected_editable_objects=same):
                bpy.ops.object.join()
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", export_yup=True, export_apply=True)
meshes = [o for o in bpy.data.objects if o.type == "MESH"]
print("DECOR", {"nodes": sorted(o.name for o in bpy.data.objects if o.parent is None), "meshes": len(meshes),
                "triangles": sum(len(p.vertices) - 2 for o in meshes for p in o.data.polygons)})
