"""Build with blender -b --factory-startup -P scripts/blender/courtyard.py -- public/models/courtyard.glb"""
import math
import random
import sys
from collections import defaultdict
from functools import cache
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Vector

out = Path(sys.argv[sys.argv.index("--") + 1]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = "METRIC"
collection = bpy.data.collections.new("Harbor House")
scene.collection.children.link(collection)
batches = defaultdict(lambda: ([], [], []))
rng = random.Random(808)
pi = math.pi
walnut, teak, oak, brass = "5c3429", "996044", "ca8d54", "dfa359"
iron, slate, granite, ivory = "151a24", "33353e", "777478", "fff1d7"
linen, clay, moss, glow = "d9bea0", "b1482b", "6f874c", "ffbb63"


@cache
def shape(kind, dims, radius):
    bm = bmesh.new()
    if kind == "sphere":
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=.5)
    elif kind == "crown":
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=.5)
    elif kind == "stone":
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=.5)
    elif kind == "round":
        bmesh.ops.create_cone(bm, cap_ends=True, segments=20, radius1=.5, radius2=.5, depth=1)
    else:
        bmesh.ops.create_cube(bm, size=1)
    w, h, d = dims
    bmesh.ops.scale(bm, verts=list(bm.verts), vec=(w, d, h))
    if radius:
        bmesh.ops.bevel(bm, geom=[*bm.verts, *bm.edges], offset=radius, segments=2, affect="EDGES")
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.verts.index_update()
    vertices = [v.co.copy() for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    return vertices, faces


@cache
def rgb(color):
    return tuple((int(color[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)) + (1,)


def add(color, x, y, z, w, h, d, radius=0, kind="box", angle=0, pitch=0, finish="Matte", rotate=None):
    vs, fs, colors = batches[section, finish]
    if kind in ("stone", "crown"):
        unit, faces = shape(kind, (1, 1, 1), 0)
        vertices = [Vector((v.x*w, v.y*d, v.z*h)) for v in unit]
    else:
        vertices, faces = shape(kind, (w, h, d), radius)
    index = len(vs)
    center = Vector((x, -z, y))
    rotation = rotate or Euler((pitch, 0, angle)).to_matrix()
    vs.extend(center + rotation @ v for v in vertices)
    fs.extend(tuple(index + j for j in f) for f in faces)
    if kind == "crown":
        colors.extend(rgb("ff8623" if v.z > .19 else color if v.z > -.08 else "711722") for v in vertices)
    else:
        colors.extend([rgb(color)] * len(vertices))


def light(x, y, z, w, h, d, color=glow, kind="box"):
    add(color, x, y, z, w, h, d, kind=kind, finish="Light")


def beam(color, a, b, thick, kind="box"):
    delta = Vector(b) - Vector(a)
    rot = Vector((delta.x, -delta.z, delta.y)).to_track_quat("Z", "Y").to_matrix()
    add(color, *((Vector(a) + Vector(b)) / 2), thick, delta.length, thick, kind=kind, rotate=rot)


def ribs(x, y, z, w, h, count, depth=.12):
    for i in range(count):
        add(rng.choice([walnut, teak, "ad6741"]), x + w * ((i + .5) / count - .5), y, z,
            w * .52 / count, h, depth)


def planter(x, y, z, w, d):
    add(slate, x, y + .22, z, w, .45, d, .035)
    add("3f4231", x, y + .45, z, w - .08, .04, d - .08)
    for i in range(int(w * d * 28)):
        xx, zz = x + rng.uniform(-.4, .4) * w, z + rng.uniform(-.38, .38) * d
        h = rng.uniform(.4, 1.05)
        add(rng.choice([moss, "335343", "90a44a", "547c50"]), xx, y + .45 + h * .3, zz,
            .19, h, .24, kind="stone", pitch=rng.uniform(-.7, .7), angle=i * .88 + x)


def lantern(x, y, z, size):
    add(iron, x, y + size * .09, z, size * .74, size * .18, size * .74)
    light(x, y + size * .56, z, size * .53, size * .79, size * .53, "ffca7d")
    add(iron, x, y + size, z, size * .78, size * .12, size * .78)
    for i in [-1, 1]:
        for j in [-1, 1]:
            add(walnut, x + i * size * .27, y + .56 * size, z + j * size * .27, .03, size * .82, .03)


section = "Gallery"
add(iron, -.1, 2.934, .46, 20.48, .32, 6.84, .027)
add(teak, -.1, 2.793, .49, 20.34, .086, 6.68)
light(-.1, 2.755, 3.761, 20.18, .058, .06)
add(walnut, -.1, 3.132, .46, 20.27, .083, 6.64)
for x in [-9.89, -7.23, -3.6, 3.42, 6.99, 9.68]:
    add(walnut, x, 1.38, 2.675, .175, 2.79, .18)
    light(x, 1.37, 2.77, .023, 2.63, .024)
for x, w in [(-8.56, 2.38), (-4.17, .94), (6.92, 1.81), (9.45, .44)]:
    add(iron, x, 1.459, 2.565, w, 2.65, .095)
    ribs(x, 1.43, 2.679, w, 2.669, round(w * 7.4))
for x, w in [(-6.61, 1.09), (-5.38, 1.25), (4.76, 2.36), (8.56, 1.23)]:
    light(x, 1.4, 2.67, w, 2.58, .045, "f5ae67")
    for i in range(5):
        add(walnut, x - w / 2 + w * i / 4, 1.392, 2.715, .03, 2.6, .045)
    for y in [.19, .57, 1.87, 2.61]:
        add(walnut, x, y, 2.759, w + .032, .043, .044)
for x in [-3.01, -1.86, -.71, .44, 1.59, 2.74]:
    add("9cdcef", x, 1.384, 2.599, 1.137, 2.637, .02, finish="Glass")
    add(iron, x - .569, 1.378, 2.616, .043, 2.67, .07)
for x in [-6.95, -3.48, 3.61, 7.87]:
    lantern(x, .035, 3.01, .66)

section = "Terrace"
add("72513e", -.1, 3.212, .46, 20.2, .102, 6.6)
for i in range(25):
    add(rng.choice(["965635", "b47345", "aa6541", "a0623e"]), -.1, 3.26,
        -2.71 + i * .2585, 20.08, .04, .254)
for x, w in [(-2.74, 14.34), (8.18, 3.4)]:
    add("9ddce4", x, 3.766, 3.585, w, .994, .028, finish="Glass")
    add(iron, x, 4.276, 3.585, w + .066, .037, .054)
    add(iron, x, 3.313, 3.585, w + .01, .078, .086)
    for i in range(round(w / 1.65) + 1):
        add(iron, x + w * (i / round(w / 1.65) - .5), 3.793, 3.607, .029, .962, .045)
for x in [-9.91, 9.72]:
    add("91bbd0", x, 3.8, .48, .026, 1, 6.14, finish="Glass")
    add(iron, x, 4.296, .48, .056, .034, 6.16)
planter(-8.8, 3.28, 2.76, 1.41, 1.2)
planter(8.3, 3.28, 2.86, 2.46, 1.04)
planter(6.61, 3.28, -1.8, 5.34, 1.08)
for i in range(4):
    add(linen, 8.71, 3.56, -.96 + .62*i, 1.09, .5, .61, .09)
add(linen, 9.14, 3.89, -.035, .26, .78, 2.55, .081)
add(iron, 6.22, 3.58, -.14, 2.52, .59, 1.09, .067)
add(granite, 6.22, 3.87, -.14, 2.35, .055, .86)
for i in range(16):
    light(5.28 + .126*i, 3.968, -.14, .18, rng.uniform(.14, .46), .169, "ff8536", "stone")
for x in [3.55, 9.39]:
    for z in [-2.26, .92]:
        add(iron, x, 4.66, z, .11, 2.79, .11)
    add(iron, x, 6.01, -.65, .16, .15, 3.55)
for i in range(25):
    add(teak, 3.49 + i * .249, 6.127, -.65, .116, .14, 3.68)
add(iron, 6.45, 6.04, 1.09, 6.22, .16, .15)
light(6.45, 5.956, 1.11, 6.01, .023, .036)
for x in [5.52, 6.21, 6.9]:
    add(iron, x, 5.751, -.18, .016, .81, .016)
    light(x, 5.225, -.18, .45, .54, .45, "ffe0a2", "sphere")

section = "Salon"
for x, w in [(-7.15, 4.04), (-.8, 7.18)]:
    add(walnut, x, 4.76, -2.409, w, 3, .156)
    ribs(x, 4.77, -2.278, w, 2.91, round(w * 6.9))
    light(x, 3.414, -2.209, w - .13, .045, .093)
add("57412e", -9.22, 4.72, -.05, .24, 2.91, 4.66)
add("2d2529", -4.42, 4.75, -1.23, .18, 2.97, 2.4)
for i in range(2):
    for j in range(3):
        add("b9aa7b", -7.845 + j * 1.25, 3.321, -.943 + 1.18*i, 1.224, .082, 1.16)
add("3a2c26", -6.78, 3.574, -.63, 1.86, .39, .73, .05)
for x in [-7.32, -6.24]:
    for z in [-1.19, .015]:
        add("9b5235", x, 3.445, z, .69, .18, .47, .085)
    add(ivory, x, 3.837, -.6, .15, .146, .15, kind="round")
lantern(-8.73, 3.28, -1.8, .86)
add("ffb455", -6.87, 4.94, -2.157, 2.12, .059, 2.12, kind="round", pitch=pi/2, finish="Light")
for i in range(28):
    a = i * pi/14
    add(oak, -6.87 + math.sin(a)*1.067, 4.94 + math.cos(a)*1.067, -2.113, .101, .252, .12,
        rotate=Euler((0, a, 0)).to_matrix())
add("72544a", -.53, 3.314, -.47, 5.06, .065, 2.96, .024)
for i in range(4):
    add(ivory, -2.99 + .973*i, 3.616, -1.635, .96, .49, 1.02, .09)
    add(linen, -2.99 + .973*i, 3.961, -2.043, .972, .764, .294, .084)
    add([clay, "ac8745", "7f9277", clay][i], -2.99 + .973*i, 4.024, -1.766, .55, .49, .212, .097, pitch=.18)
add(iron, -.95, 3.569, -.45, 1.47, .447, .578, .042)
add(ivory, -.95, 3.791, -.45, 1.59, .086, .66, .033)
add(walnut, .62, 4.48, -1.13, .116, 2.4, 2.26)
add("43415a", 1.744, 3.311, -.785, 2.08, .055, 2.695, .023)
for x, accent in [(1.275, "38dcff"), (2.204, "ff5f72")]:
    add(iron, x, 3.81, -1.659, .832, .99, .798, .04)
    add(slate, x, 4.778, -1.781, .818, .984, .523, .052)
    add("0a152c", x, 4.825, -1.518, .699, .568, .033, .015)
    add(accent, x, 5.204, -1.484, .778, .081, .116, .011)
    add(accent, x, 3.478, -1.247, .721, .042, .048)
    add(teak, x, 4.331, -1.34, .879, .102, .47, .021)
    add(iron, x - .213, 4.436, -1.269, .035, .12, .035, kind="round")
    add(accent, x - .213, 4.51, -1.269, .104, .104, .104, kind="sphere")
    for i in range(3):
        add([ivory, clay, accent][i], x + .05 + i*.095, 4.395, -1.28, .074, .033, .074, kind="round")
    for j, row in enumerate(["11111", "00001", "01111", "00001", "11111"]):
        for i, pixel in enumerate(row):
            if pixel == "1":
                light(x + (i-2)*.085, 4.823 + (2-j)*.085, -1.496, .081, .081, .018)
add(iron, 2.9, 4.74, -1.14, .24, 2.96, 2.54)
for i in range(3):
    x = -1.72 + i*.759
    h = 5.32 + .36 * math.sin(i * 2)
    add(iron, x, (h + 6.25) / 2, -.43, .018, 6.25 - h, .018)
    light(x, h, -.43, .584, .571, .584, "ffdfaa", "sphere")
    for j in range(-3, 4):
        r = math.sqrt(.086 - (j*.074)**2)*2
        add(teak, x, h+j*.074, -.43, r, .012, r, kind="round")

section = "Penthouse"
add("191d26", -3.14, 6.391, -.14, 13.74, .308, 5.95, .044)
add(teak, -3.14, 6.226, -.14, 13.53, .065, 5.825)
add(slate, -3.14, 6.565, -.14, 13.11, .084, 5.44)
light(-3.14, 6.191, 2.74, 13.43, .047, .036)
light(3.557, 6.191, -.16, .041, .047, 5.71)
for x in [-9.12, -7.11, -5.08, -3.06, -1.04, .98]:
    add("89c2de", x + .981, 4.735, 2.025, 1.939, 2.924, .03, finish="Glass")
    add(iron, x, 4.725, 2.036, .075, 2.951, .115)
ribs(-8.41, 4.74, 2.134, 1.46, 2.949, 10)
ribs(-4.406, 4.74, 2.134, .654, 2.943, 5)
ribs(2.58, 4.74, 2.134, .944, 2.932, 7)

section = "Steps"
for i in range(19):
    z = 8.48 - (i + .5) * 4.86 / 19
    y = -.14 + (i + 1) * 3.42 / 19
    add("593322", 5.45, y - .077, z, 2, .138, .244, .015)
    add(oak, 5.45, y - .015, z, 2.018, .03, .258)
    light(5.45, y - .104, z + .127, 1.84, .024, .022)
    if i % 3 == 0:
        for x in [4.445, 6.455]:
            add(iron, x, y + .426, z, .04, 1.055, .04)
for x in [4.445, 6.455]:
    beam(iron, (x, .91, 8.5), (x, 4.369, 3.59), .064)
for x in [4.91, 5.99]:
    beam(slate, (x, -.29, 8.42), (x, 3.082, 3.57), .146)

section = "Court"
add(slate, 2.63, -.225, 7.331, 6.6, .153, 5.14)
for x, z, w, d in [(-9.41, 6.32, .36, 5.64), (-7.65, 9, 3.8, .32)]:
    add(slate, x, .274, z, w, .84, d)
    add(granite, x, .736, z, w + .103, .096, d + .09)
ribs(-7.65, 1.16, 9.04, 3.65, 1.12, 24)
for i in range(26):
    add(walnut, -9.46, 1.446, 3.7 + i*.2, .146, 1.57, .115)
add(iron, -9.44, 2.26, 6.19, .25, .104, 5.44)
for j in range(3):
    planter(8.64, -.14, 4.62 + j*1.57, 1.72, 1.54)
for j in range(6):
    for i in range(3):
        add(rng.choice([granite, "746969", "807672"]), .067+i*.704, -.14, 5.414+j*.771, .69, .054, .751, .013)
for i in range(4):
    add(granite, 2.286+i*.907, -.131, 9.271, .876, .044, 1.06, .018)
for x, z in [(-5.49, 4.52), (-6.95, 8.71), (7.706, 8.102)]:
    lantern(x, -.154, z, .78)
for i in range(23):
    a = i*2.4
    size = rng.uniform(.21, .67)
    add(rng.choice(["58545a", "49464a", "91827d"]), -6.95 + .75*math.sin(a), -.078, 6.36 + .85*math.cos(a),
        size*1.51, size, size*1.14, kind="stone", angle=a)
add("52603a", -6.95, -.048, 6.36, 1.88, .448, 2.02, kind="sphere")

section = "Maple"
base = (-6.96, -.15, 6.34)
fork = (-7.14, 1.64, 6.5)
beam("40312e", base, fork, .36, "round")
for i in range(10):
    a = i*2.4
    span = 1.04 + i*.103
    tip = (-7.1 + span*math.sin(a), 4.73 - i*.245, 6.34 + span*math.cos(a))
    elbow = (-7.29 + .42*span*math.sin(a), tip[1]-.69, 6.47+.47*span*math.cos(a))
    beam("513a31", fork, elbow, .164, "round")
    beam("493128", elbow, tip, .108, "round")
    for j in range(7):
        theta = a + j * pi / 3
        radius = .79 if j else 0
        x = tip[0] + radius * math.cos(theta)
        z = tip[2] + radius * math.sin(theta)
        y = tip[1] + (.19 if not j else rng.uniform(-.16,.07))
        add(rng.choice(["ce4223", "b63519", "df5923", "be241e"]), x, y, z, 1.41, .699, 1.036,
            kind="crown", angle=theta + .15, pitch=rng.uniform(-.38,.25))


def material(name):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    graph = mat.node_tree
    bsdf = next(n for n in graph.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = .13 if name == "Glass" else .68
    if name == "Glass":
        mat.surface_render_method = 'BLENDED'
        bsdf.inputs["Alpha"].default_value = .16
    if name == "Light":
        bsdf.inputs["Emission Color"].default_value = (1, .42, .127, 1)
        bsdf.inputs["Emission Strength"].default_value = 1.2
    return mat


finishes = {s: material(s) for s in ["Matte", "Light", "Glass"]}
for (part, finish), (verts, faces, colors) in batches.items():
    name = part + "_" + finish
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(finishes[finish])
    uv = data.uv_layers.new()
    cols = math.ceil(math.sqrt(len(faces)))
    for index, face in enumerate(faces):
        a, b, c = (verts[i] for i in face)
        axis = (b - a).normalized()
        up = axis.cross(c - a).normalized().cross(axis)
        u, v = (c - a).dot(axis), (c - a).dot(up)
        width = (b - a).length
        scale = .96 / max(width, width - u, u, v)
        for j, (s, t) in enumerate([(0, 0), (width, 0), (u, v)]):
            uv.data[index * 3 + j].uv = ((index % cols + .02 + (s - min(0, u)) * scale) / cols,
                                         (index // cols + .02 + t * scale) / cols)
    attr = data.color_attributes.new(name="Tint", type="BYTE_COLOR", domain="POINT")
    attr.data.foreach_set("color", [c for v in colors for c in v])
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    print(name, len(faces), "triangles")
bpy.context.view_layer.update()
print("Total:", sum(len(f) for _, f, _ in batches.values()), "triangles")
assert bpy.ops.wm.save_as_mainfile(filepath=str(out.with_suffix(".blend")), copy=True) == {"FINISHED"}
assert bpy.ops.export_scene.gltf(filepath=str(out), export_format="GLB", export_vertex_color="ACTIVE", export_texcoords=False) == {"FINISHED"}
