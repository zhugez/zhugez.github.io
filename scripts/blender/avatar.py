"""Build the studio avatar: a young developer in a black zip hoodie, white tee, black slim jeans and white sneakers, after
assets/avatar/reference.png, drawn in the manner of an anime game character: one skinned mesh, a narrow face with painted eyes,
hair made of pointed strands, and cel shading in the web app.

Usage: blender -b --factory-startup --python scripts/blender/avatar.py -- <out.glb> <front.png> <side.png>

The web app (src/components/room-character.ts) turns the joints by name: body, head, leg_l/r, knee_l/r, arm_l/r, elbow_l/r.
Each joint is a bone that points up with no roll, so its rest rotation is zero and the app can write angles to it directly.
The node "laptop" is hidden until the character picks the laptop up. Its lid uses assets/avatar/laptop-lid.png.
Materials named unlit_* stay unlit in the app. Backpack is a separate asset.
"""
import math
import os
import random
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

out_glb, out_png, side_png = sys.argv[sys.argv.index("--") + 1:][:3]
lid_png = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "assets", "avatar", "laptop-lid.png")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
collection = scene.collection
random.seed(11)
textures = tempfile.mkdtemp()

# ---- proportions, in metres. Blender axes: Z up, the character looks along -Y, +X is the left hand of the character. ----
CROWN, CHIN = 1.76, 1.525          # 7.5 heads
EYE_Z, EYE_X = 1.619, 0.0335
KNEE, ELBOW = 0.475, 1.135
JOINTS = {
    "character": ((0, 0, 0), None),
    "body": ((0, 0, 0.93), "character"),
    "head": ((0, 0, 1.5), "body"),
    "leg_l": ((0.08, 0, 0.92), "character"), "knee_l": ((0.08, 0, KNEE), "leg_l"),
    "leg_r": ((-0.08, 0, 0.92), "character"), "knee_r": ((-0.08, 0, KNEE), "leg_r"),
    "arm_l": ((0.158, 0, 1.405), "body"), "elbow_l": ((0.172, 0, ELBOW), "arm_l"),
    "arm_r": ((-0.158, 0, 1.405), "body"), "elbow_r": ((-0.172, 0, ELBOW), "arm_r"),
}
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
FRONT = -Y


def srgb(hex_color):
    return tuple((int(hex_color[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))


def material(name, hex_color="ffffff", rough=0.8, image=None, alpha=False):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*srgb(hex_color), 1)
    bsdf.inputs["Roughness"].default_value = rough
    mat.diffuse_color = (*srgb(hex_color), 1)
    if image:
        node = mat.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = image
        mat.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha:
            mat.node_tree.links.new(node.outputs["Alpha"], bsdf.inputs["Alpha"])
            if hasattr(mat, "surface_render_method"):
                mat.surface_render_method = "BLENDED"
            else:
                mat.blend_method = "BLEND"
    return mat


# ---- painted textures: shapes are signed distances on a millimetre canvas, so every edge is antialiased ----
def sstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def ellipse(cx, cy, rx, ry):
    return lambda x, y: (np.sqrt(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2) - 1) * min(rx, ry)


def stroke(x0, y0, x1, y1, r0, r1):
    def distance(x, y):
        dx, dy = x1 - x0, y1 - y0
        t = np.clip(((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy), 0, 1)
        return np.hypot(x - (x0 + t * dx), y - (y0 + t * dy)) - (r0 + (r1 - r0) * t)
    return distance


def curve(height, x0, x1, r0, r1, steps=14):
    parts = []
    for i in range(steps):
        a, b = x0 + (x1 - x0) * i / steps, x0 + (x1 - x0) * (i + 1) / steps
        parts.append(stroke(a, height(a), b, height(b), r0 + (r1 - r0) * i / steps, r0 + (r1 - r0) * (i + 1) / steps))
    return lambda x, y: np.minimum.reduce([part(x, y) for part in parts])


def both(*shapes):
    return lambda x, y: np.maximum.reduce([shape(x, y) for shape in shapes])


def rgb(hex_color):
    return np.array([int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def paint(name, width, height, width_mm, layers):
    px = width_mm / width
    xs = (np.arange(width) + 0.5) * px - width_mm / 2
    ys = (height / 2 - (np.arange(height) + 0.5)) * px
    gx, gy = np.meshgrid(xs, ys)
    color = np.zeros((height, width, 3))
    alpha = np.zeros((height, width))
    for shape, fill, opacity in layers:
        cover = np.clip(0.5 - shape(gx, gy) / px, 0, 1) * opacity
        tint = fill(gx, gy) if callable(fill) else np.broadcast_to(rgb(fill), color.shape)
        total = cover + alpha * (1 - cover)
        color = (tint * cover[..., None] + color * (alpha * (1 - cover))[..., None]) / np.maximum(total, 1e-6)[..., None]
        alpha = total
    color[alpha <= 0] = color[alpha > 0].mean(axis=0)  # no dark fringe where the texture is filtered
    pixels = np.dstack([color, alpha])[::-1].astype(np.float32)
    image = bpy.data.images.new(name, width, height, alpha=True)
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = os.path.join(textures, name + ".png")
    image.file_format = "PNG"
    image.save()
    return image


def eye_image():
    """The left eye of the character: the outer corner is at +x. The right eye mirrors it."""
    reach = 16.0
    span = lambda x: np.clip(1 - (x / reach) ** 2, 0, 1)
    top = lambda x: 7.6 * span(x) ** 0.5 + 0.07 * x - 1.0
    bottom = lambda x: -5.6 * span(x) ** 0.85 + 0.03 * x - 0.4
    opening = lambda x, y: np.maximum.reduce([y - top(x), bottom(x) - y, np.abs(x) - reach])
    iris = ellipse(0.3, 0.6, 7.0, 8.2)
    at = lambda x: float(top(np.array(float(x))))

    def white(x, y):
        shade = sstep(-1.0, 4.5, y - top(x) + 5.0)[..., None]
        return rgb("f7f4f2") * (1 - shade) + rgb("b3adc2") * shade

    def iris_fill(x, y):
        low = sstep(-7.5, 6.0, -y)[..., None]
        base = rgb("26150f") * (1 - low) + rgb("b0703c") * low
        spokes = (0.5 + 0.5 * np.sin(np.arctan2(y - 0.6, x - 0.3) * 22))[..., None] * 0.07
        rim = sstep(-1.3, 0.0, iris(x, y))[..., None]
        return (base + spokes * rgb("d9a060")) * (1 - rim) + rgb("140a07") * rim

    lash_top = lambda x: top(x) + 1.2 + 1.9 * sstep(2, 16, x) + 0.5 * sstep(8, 16, -x)
    lash = lambda x, y: np.maximum.reduce([y - lash_top(x), top(x) - 0.7 - y, np.abs(x + 0.2) - (reach + 0.9)])
    return paint("eye", 512, 384, 42.0, [
        (curve(lambda x: top(x) + 2.6, -11.0, 15.0, 1.7, 2.0), "d7a590", 0.4),
        (opening, white, 1.0),
        (both(opening, iris), iris_fill, 1.0),
        (both(opening, ellipse(0.3, -3.9, 4.9, 3.0)), "dba060", 0.6),
        (both(opening, ellipse(0.3, -5.9, 3.4, 1.2)), "f4c98c", 0.7),
        (both(opening, ellipse(0.3, 1.0, 2.9, 3.8)), "0d0706", 1.0),
        (both(opening, iris, lambda x, y: 3.2 - y), "0d0706", 0.5),
        (both(opening, ellipse(-3.0, 3.6, 2.4, 1.8)), "ffffff", 1.0),
        (both(opening, ellipse(3.5, -3.2, 1.0, 0.9)), "ffffff", 0.9),
        (curve(bottom, 2.0, 15.0, 0.22, 0.5), "5d362f", 0.9),
        (curve(lambda x: top(x) + 4.4 - 0.008 * x * x, -9.5, 12.0, 0.26, 0.34), "b98170", 0.8),
        (lash, "150e0c", 1.0),
        (stroke(13.5, at(13.5) + 1.5, 20.0, at(15.5) + 4.2, 1.7, 0.12), "150e0c", 1.0),
        (stroke(11.5, at(11.5) + 2.4, 16.2, at(11.5) + 6.0, 0.95, 0.1), "150e0c", 1.0),
        (stroke(8.0, at(8.0) + 2.4, 11.0, at(8.0) + 5.2, 0.7, 0.08), "150e0c", 1.0),
        (stroke(-15.2, at(-15.2) + 0.4, -17.2, at(-15.2) - 1.3, 0.45, 0.1), "150e0c", 0.9),
    ])


def brow_image():
    return paint("brow", 256, 64, 40.0, [(curve(lambda x: 0.07 * x - 0.003 * x * x + 0.2, -15.5, 16.5, 2.3, 0.45, 18), "1a1412", 0.96)])


def mouth_image():
    return paint("mouth", 128, 48, 20.0, [
        (curve(lambda x: 0.014 * x * x - 0.35, -5.4, 5.4, 0.3, 0.3), "8f4f4b", 0.95),
        (stroke(-5.4, 0.06, -6.3, 0.5, 0.3, 0.1), "8f4f4b", 0.9),
        (stroke(5.4, 0.06, 6.3, 0.5, 0.3, 0.1), "8f4f4b", 0.9),
        (stroke(-1.8, -2.3, 1.8, -2.3, 0.5, 0.5), "e0a195", 0.55),
    ])


def nose_image():
    return paint("nose", 32, 48, 6.0, [(stroke(-0.9, -1.9, 0.9, -1.9, 0.45, 0.45), "d2947f", 0.7), (stroke(1.1, 2.4, 0.9, -0.6, 0.3, 0.4), "dba592", 0.5)])


def hair_image():
    """u runs across a strand, v from the root (0) to the tip (1): dark roots, a broken band of light, lighter tips."""
    width, height = 64, 256
    noise = np.random.default_rng(5)
    column = noise.normal(0, 1, width)
    column = np.convolve(np.r_[column, column], np.ones(3) / 3, "same")[:width]
    v = (np.arange(height) + 0.5) / height
    grid_v, grid_c = np.meshgrid(v, column, indexing="ij")
    band = np.exp(-(((grid_v - 0.40 - 0.035 * grid_c) / 0.055) ** 2))
    value = 0.62 + 0.10 * grid_c + 0.95 * band + 0.55 * sstep(0.62, 1.0, grid_v) - 0.25 * (1 - sstep(0.0, 0.2, grid_v))
    base = rgb("18181e")
    color = np.clip(base[None, None, :] * value[..., None] + np.array([0.02, 0.02, 0.05])[None, None, :] * band[..., None], 0, 1)
    pixels = np.dstack([color, np.ones((height, width))])[::-1].astype(np.float32)
    image = bpy.data.images.new("hair", width, height, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = os.path.join(textures, "hair.png")
    image.file_format = "PNG"
    image.save()
    return image


M = {
    "skin": material("skin", "f4d6c3"),
    "neck": material("skin_neck", "e0b8a2"),
    "hair": material("hair", "ffffff", image=hair_image()),
    "jacket": material("jacket", "16171c"),
    "jacket_trim": material("jacket_trim", "25272f"),
    "metal": material("metal", "9aa0ae", 0.4),
    "string": material("string", "aeb2bd"),
    "piping": material("piping", "e2e4ea"),
    "tee": material("tee", "f3f3f5"),
    "jeans": material("jeans", "1d1f27"),
    "sneaker": material("sneaker", "f4f4f6"),
    "sole": material("sneaker_sole", "cfd3db"),
    "air": material("sneaker_air", "8f96a6"),
    "band": material("band", "131317"),
    "cord": material("cord", "0c0c0f"),
    "print": material("unlit_print", "f5f5f5"),
    "laptop": material("laptop_shell", "1e2029"),
    "lid": material("laptop_lid_stickers", image=bpy.data.images.load(lid_png)),
    "eye": material("unlit_eye", image=eye_image(), alpha=True),
    "brow": material("unlit_brow", image=brow_image(), alpha=True),
    "mouth": material("unlit_mouth", image=mouth_image(), alpha=True),
    "nose": material("unlit_nose", image=nose_image(), alpha=True),
}

# ---- mesh helpers. Every mesh is built in world space, so the bind pose needs no object transform. ----
PARTS, WEIGHTS = [], {}


def step(a, b, x):
    t = min(1.0, max(0.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


def spow(value, power):
    return math.copysign(abs(value) ** power, value)


def make(name, verts, faces, mat, weights, uvs=None, smooth=True):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.update()
    if uvs:
        layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            for loop, vert in zip(poly.loop_indices, poly.vertices):
                layer.data[loop].uv = uvs[vert]
    mesh.polygons.foreach_set("use_smooth", [smooth] * len(mesh.polygons))
    mesh.materials.append(mat)
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    PARTS.append(obj)
    WEIGHTS[name] = weights
    return obj


def facing(verts, face, hint):
    a, b, c = (Vector(verts[i]) for i in face[:3])
    return face if (b - a).cross(c - a).dot(hint) >= 0 else face[::-1]


def loft(name, sections, mat, weights, n=20, arc=None, caps=(True, True), solid=0.0):
    """Skin a row of superellipse rings. A section is (centre, rx, ry, power, u, v): the ring lies in the plane of u and v,
    angle 0 is at v and grows toward u. arc=(from, to) in degrees leaves the ring open, for a jacket front."""
    verts, faces, rings = [], [], []
    for section in sections:
        centre, rx, ry, power = Vector(section[0]), section[1], section[2], section[3]
        u, v = (section[4], section[5]) if len(section) > 4 else (X, FRONT)
        ring = []
        for k in range(n + (1 if arc else 0)):
            angle = math.radians(arc[0] + (arc[1] - arc[0]) * k / n) if arc else 2 * math.pi * k / n
            ring.append(len(verts))
            verts.append(centre + u * rx * spow(math.sin(angle), power) + v * ry * spow(math.cos(angle), power))
        rings.append((ring, centre))
    for (low, c0), (high, c1) in zip(rings, rings[1:]):
        for k in range(len(low) - (1 if arc else 0)):
            j = (k + 1) % len(low)
            quad = [low[k], low[j], high[j], high[k]]
            hint = (verts[low[k]] + verts[low[j]] + verts[high[j]] + verts[high[k]]) / 4 - (c0 + c1) / 2
            faces.append(facing(verts, quad, hint))
    if not arc:
        for which, (ring, centre) in ((0, rings[0]), (1, rings[-1])):
            if not caps[which]:
                continue
            other = rings[1][1] if which == 0 else rings[-2][1]
            hub = len(verts)
            verts.append(centre)
            for k in range(len(ring)):
                faces.append(facing(verts, [hub, ring[k], ring[(k + 1) % len(ring)]], centre - other))
    obj = make(name, verts, faces, mat, weights)
    if solid:
        mod = obj.modifiers.new("solid", "SOLIDIFY")
        mod.thickness = solid
        mod.offset = 1
    return obj


def tube(name, points, radii, mat, weights, n=8, flat=1.0):
    points = [Vector(p) for p in points]
    sections = []
    for i, point in enumerate(points):
        along = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        u = along.cross(Y if abs(along.dot(Y)) < 0.9 else X).normalized()
        radius = radii[i] if isinstance(radii, (list, tuple)) else radii
        sections.append((point, radius, radius * flat, 1.0, u, along.cross(u).normalized()))
    return loft(name, sections, mat, weights, n)


def ellipsoid(name, centre, radii, mat, weights, segments=16, rings=10, keep=None, shape=None):
    centre = Vector(centre)
    verts, faces, index = [], [], {}
    for i in range(rings + 1):
        lat = math.pi * (i / rings - 0.5)
        for k in range(segments):
            lon = 2 * math.pi * k / segments
            unit = Vector((math.cos(lat) * math.sin(lon), -math.cos(lat) * math.cos(lon), math.sin(lat)))
            index[i, k] = len(verts)
            verts.append(shape(unit) if shape else centre + Vector((unit.x * radii[0], unit.y * radii[1], unit.z * radii[2])))
    for i in range(rings):
        for k in range(segments):
            j = (k + 1) % segments
            quad = [index[i, k], index[i, j], index[i + 1, j], index[i + 1, k]]
            middle = sum((verts[q] for q in quad), Vector()) / 4
            if keep and not keep(middle):
                continue
            faces.append(facing(verts, quad, middle - centre))
    return make(name, verts, faces, mat, weights)


def box(name, centre, half, mat, weights, rotation=(0, 0, 0)):
    turn = Euler(rotation).to_matrix()
    corners = [Vector(centre) + turn @ Vector((sx * half[0], sy * half[1], sz * half[2])) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
    quads = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    faces = [facing(corners, list(q), sum((corners[i] for i in q), Vector()) / 4 - Vector(centre)) for q in quads]
    return make(name, corners, faces, mat, weights, smooth=False)


def blend(low, high, z0, z1):
    return lambda co: {low: 1 - step(z0, z1, co.z), high: step(z0, z1, co.z)}


# ---- legs: slim jeans with a stack of folds at the ankle, chunky sneakers ----
loft("jeans_seat", [((0, 0.006, 0.845), 0.095, 0.08, 1.0), ((0, 0.006, 0.885), 0.14, 0.098, 0.85), ((0, 0.006, 0.93), 0.146, 0.102, 0.8),
                    ((0, 0.006, 0.99), 0.134, 0.094, 0.8)], M["jeans"], "body", 24)
for side, s in (("l", 1), ("r", -1)):
    def leg_weights(co, side=side):
        knee = 1 - step(KNEE - 0.055, KNEE + 0.055, co.z)
        body = step(0.87, 0.96, co.z)
        return {f"knee_{side}": knee, "body": body, f"leg_{side}": max(0.0, 1 - knee - body)}
    x = 0.08 * s
    loft(f"jeans_leg_{side}", [
        ((x * 0.94, 0.0, 0.066), 0.044, 0.046, 1.0), ((x * 0.94, 0.0, 0.074), 0.049, 0.051, 1.0), ((x * 0.94, 0.0, 0.092), 0.045, 0.047, 1.0),
        ((x * 0.94, 0.0, 0.108), 0.050, 0.051, 1.0), ((x * 0.95, 0.0, 0.128), 0.045, 0.046, 1.0), ((x * 0.96, 0.002, 0.26), 0.048, 0.05, 1.0),
        ((x * 0.98, 0.004, 0.39), 0.054, 0.057, 1.0), ((x * 0.99, 0.0, KNEE - 0.03), 0.053, 0.056, 1.0), ((x, -0.005, KNEE), 0.057, 0.061, 1.0),
        ((x, -0.002, KNEE + 0.028), 0.0545, 0.058, 1.0), ((x, 0.0, 0.54), 0.059, 0.063, 1.0),
        ((x, 0.002, 0.70), 0.065, 0.072, 1.0), ((x, 0.004, 0.85), 0.07, 0.08, 0.95), ((x, 0.006, 0.94), 0.068, 0.082, 0.9),
    ], M["jeans"], leg_weights, 20)
    foot = f"knee_{side}"
    along = [(0.082, 0.047, 0.0, 0.034), (0.03, 0.051, 0.0, 0.036), (-0.06, 0.053, 0.0, 0.036), (-0.13, 0.052, 0.002, 0.036),
             (-0.175, 0.045, 0.005, 0.034), (-0.196, 0.03, 0.01, 0.03)]
    loft(f"sole_{side}", [((x, y, (low + high) / 2), half, (high - low) / 2, 0.6, X, Z) for y, half, low, high in along], M["sole"], foot, 16)
    upper = [(0.074, 0.036, 0.03, 0.105), (0.045, 0.043, 0.03, 0.128), (0.0, 0.046, 0.03, 0.124), (-0.05, 0.048, 0.03, 0.104),
             (-0.105, 0.049, 0.03, 0.082), (-0.155, 0.045, 0.03, 0.066), (-0.188, 0.028, 0.03, 0.05)]
    loft(f"sneaker_{side}", [((x, y, (low + high) / 2), half, (high - low) / 2, 0.75, X, Z) for y, half, low, high in upper], M["sneaker"], foot, 16)
    loft(f"sneaker_collar_{side}", [((x, 0.03, 0.118), 0.04, 0.05, 1.0), ((x, 0.03, 0.136), 0.043, 0.053, 1.0), ((x, 0.03, 0.146), 0.038, 0.048, 1.0)],
         M["sole"], foot, 16)
    loft(f"sneaker_toe_{side}", [((x, -0.15, 0.05), 0.04, 0.012, 0.8, X, Z), ((x, -0.185, 0.044), 0.03, 0.012, 0.8, X, Z),
                                 ((x, -0.198, 0.038), 0.018, 0.008, 0.8, X, Z)], M["sole"], foot, 12)
    for i in range(4):
        box(f"lace_{side}_{i}", (x, -0.035 - 0.026 * i, 0.117 - 0.011 * i), (0.021, 0.0045, 0.003), M["sole"], foot, (0.42, 0, 0))
    box(f"air_{side}", (x + 0.05 * s, 0.035, 0.019), (0.003, 0.034, 0.009), M["air"], foot)
    box(f"heel_tab_{side}", (x, 0.079, 0.085), (0.012, 0.004, 0.022), M["air"], foot)
    for edge in (1, -1):
        box(f"panel_{side}_{edge}", (x + 0.0475 * edge, -0.055, 0.062), (0.0025, 0.05, 0.011), M["sole"], foot, (0.16, 0, -0.03 * edge))
        box(f"stripe_{side}_{edge}", (x + 0.049 * edge, -0.03, 0.07), (0.0025, 0.03, 0.005), M["air"], foot, (0.5, 0, -0.03 * edge))

# ---- torso: tee, then the hoodie as an open shell over it ----
TORSO = (0, 0.008)
loft("tee", [((*TORSO, 0.868), 0.146, 0.103, 0.8), ((*TORSO, 0.886), 0.147, 0.104, 0.8), ((*TORSO, 0.906), 0.141, 0.099, 0.8), ((*TORSO, 0.95), 0.126, 0.086, 0.8), ((*TORSO, 1.08), 0.116, 0.08, 0.85), ((*TORSO, 1.22), 0.132, 0.09, 0.8),
             ((*TORSO, 1.33), 0.142, 0.094, 0.78), ((*TORSO, 1.40), 0.136, 0.086, 0.8), ((*TORSO, 1.447), 0.095, 0.07, 0.9),
             ((*TORSO, 1.474), 0.052, 0.052, 1.0)], M["tee"], "body", 28)
loft("tee_collar", [((0, 0.006, 1.462), 0.052, 0.051, 1.0), ((0, 0.006, 1.476), 0.048, 0.048, 1.0), ((0, 0.006, 1.482), 0.043, 0.044, 1.0)],
     M["tee"], "body", 20, caps=(False, False))
loft("neck", [((0, 0.01, 1.44), 0.041, 0.042, 1.0), ((0, 0.008, 1.49), 0.037, 0.039, 1.0), ((0, 0.004, 1.548), 0.036, 0.04, 1.0)],
     M["neck"], blend("body", "head", 1.47, 1.53), 16)
# (height, half width, half depth, squareness, half angle of the open front)
HOODIE = [(0.918, 0.152, 0.112, 0.8, 12), (0.97, 0.158, 0.116, 0.8, 12), (1.08, 0.15, 0.11, 0.82, 13), (1.22, 0.164, 0.116, 0.8, 15),
          (1.33, 0.17, 0.118, 0.8, 18), (1.40, 0.156, 0.106, 0.86, 23), (1.45, 0.104, 0.082, 0.95, 33), (1.488, 0.072, 0.068, 1.0, 46)]
ROWS = [tuple(a + (b - a) * t for a, b in zip(low, high)) for low, high in zip(HOODIE, HOODIE[1:]) for t in (0, 0.2, 0.4, 0.6, 0.8)] + [HOODIE[-1]]


def hoodie_at(angle, z, grow=0.0):
    """A point on the hoodie: angle in degrees from the front toward the left hand. Loose cloth folds above the hem."""
    low, high = next(((a, b) for a, b in zip(HOODIE, HOODIE[1:]) if a[0] <= z <= b[0]), (HOODIE[-2], HOODIE[-1]))
    t = min(1.0, max(0.0, (z - low[0]) / (high[0] - low[0])))
    _, w, d, p, _ = (a + (b - a) * t for a, b in zip(low, high))
    turn = math.radians(angle)
    fold = 0.003 * math.sin(z * 62 + 2.2 * math.sin(turn * 2)) * step(0.94, 1.02, z) * (1 - step(1.16, 1.3, z))
    fold += 0.002 * math.sin(z * 40 + turn * 3) * step(1.2, 1.3, z) * (1 - step(1.36, 1.42, z)) * abs(math.sin(turn))
    return Vector((TORSO[0] + (w + grow + fold) * spow(math.sin(turn), p), TORSO[1] - (d + grow + fold) * spow(math.cos(turn), p), z))


def shell(name, mat, arc_of, n, grow=0.0, thick=0.007):
    """One open sheet around the torso. The open angle changes with the height, so each row has its own arc."""
    verts, faces = [], []
    for z, _, _, _, gap in ROWS:
        start, end = arc_of(gap)
        for k in range(n + 1):
            verts.append(hoodie_at(start + (end - start) * k / n, z, grow))
    for row in range(len(ROWS) - 1):
        for k in range(n):
            a = row * (n + 1) + k
            quad = [a, a + 1, a + n + 2, a + n + 1]
            middle = sum((verts[q] for q in quad), Vector()) / 4
            faces.append(facing(verts, quad, middle - Vector((TORSO[0], TORSO[1], middle.z))))
    sheet = make(name, verts, faces, M[mat], "body")
    mod = sheet.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = thick
    mod.offset = 1
    return sheet


shell("hoodie", "jacket", lambda gap: (gap, 360 - gap), 48)
shell("hoodie_tape_l", "jacket_trim", lambda gap: (gap, gap + 3.6), 2, 0.003, 0.004)
shell("hoodie_tape_r", "jacket_trim", lambda gap: (360 - gap - 3.6, 360 - gap), 2, 0.003, 0.004)
shell("hoodie_zip_l", "metal", lambda gap: (gap - 0.9, gap + 0.5), 1, 0.006, 0.003)
shell("hoodie_zip_r", "metal", lambda gap: (360 - gap - 0.5, 360 - gap + 0.9), 1, 0.006, 0.003)
loft("hoodie_hem", [((*TORSO, 0.9), 0.145, 0.106, 0.8), ((*TORSO, 0.912), 0.153, 0.113, 0.8), ((*TORSO, 0.94), 0.153, 0.113, 0.8),
                    ((*TORSO, 0.952), 0.147, 0.108, 0.8)], M["jacket_trim"], "body", 28, arc=(11, 349), solid=0.004)
loft("hood", [((0, 0.062, 1.515), 0.07, 0.03, 0.9), ((0, 0.088, 1.49), 0.108, 0.05, 0.9), ((0, 0.112, 1.43), 0.128, 0.062, 0.85),
              ((0, 0.122, 1.36), 0.118, 0.056, 0.85), ((0, 0.12, 1.3), 0.08, 0.036, 0.9)], M["jacket"], "body", 20)
RIM = [(math.radians(a), 0.01 + 0.011 * math.sin(math.radians((a - 42) / 276 * 180)) ** 0.5) for a in range(42, 319, 23)]
loft("hood_rim", [((0.08 * math.sin(a), 0.016 - 0.07 * math.cos(a), 1.468 + 0.03 * (1 - math.cos(a)) / 2), r, r * 1.25, 1.0,
                   Vector((math.sin(a), -math.cos(a), 0)), Z) for a, r in RIM], M["jacket"], "body", 8)
for side, s in (("l", 1), ("r", -1)):
    tube(f"drawstring_{side}", [(0.05 * s, -0.062, 1.462), (0.054 * s, -0.104, 1.42), (0.056 * s, -0.124, 1.33), (0.058 * s, -0.128, 1.25)],
         0.004, M["string"], "body")
    tube(f"aglet_{side}", [(0.058 * s, -0.128, 1.25), (0.058 * s, -0.129, 1.228)], 0.0052, M["metal"], "body")
    ellipsoid(f"eyelet_{side}", (0.05 * s, -0.064, 1.462), (0.0065, 0.004, 0.0065), M["metal"], "body", 8, 6)
    tube(f"pocket_{side}", [hoodie_at(s * (20 + 30 * t), 1.108 - 0.105 * t, 0.009) for t in (0, 0.25, 0.5, 0.75, 1)], 0.0042, M["jacket_trim"], "body", 6)
    tube(f"necklace_{side}", [(0.04 * s, -0.046, 1.472), (0.022 * s, -0.086, 1.41), (0.0, -0.093, 1.372)], 0.0018, M["cord"], "body", 6)
tube("chest_zip", [hoodie_at(37, 1.3, 0.0085), hoodie_at(37, 1.265, 0.0085), hoodie_at(37, 1.23, 0.0085)], 0.0026, M["metal"], "body", 6)
box("zip_pull", hoodie_at(12.4, 0.975, 0.011), (0.004, 0.003, 0.011), M["metal"], "body")
box("pendant", (0, -0.095, 1.358), (0.012, 0.004, 0.014), M["cord"], "body")
box("pendant_mark", (0, -0.0995, 1.358), (0.006, 0.0006, 0.002), M["print"], "body")
for name, centre, half, turn in (("prompt_a", (0.086, -0.1115, 1.342), (0.009, 0.002, 0.0026), (0, 0.6, 0)), ("prompt_b", (0.086, -0.1115, 1.332), (0.009, 0.002, 0.0026), (0, -0.6, 0)),
                                 ("prompt_c", (0.106, -0.105, 1.326), (0.01, 0.002, 0.0026), (0, 0, 0.3))):
    box(name, centre, half, M["print"], "body", turn)

# ---- arms: baggy sleeves pushed up to the forearm, bare forearms, simple hands ----
for side, s in (("l", 1), ("r", -1)):
    arm, elbow = f"arm_{side}", f"elbow_{side}"
    sleeve = blend(elbow, arm, ELBOW - 0.045, ELBOW + 0.045)
    loft(f"sleeve_{side}", [
        ((0.136 * s, 0.004, 1.44), 0.026, 0.034, 1.0), ((0.15 * s, 0.004, 1.42), 0.047, 0.054, 1.0), ((0.16 * s, 0.004, 1.37), 0.056, 0.06, 1.0),
        ((0.167 * s, 0.004, 1.27), 0.053, 0.057, 1.0), ((0.171 * s, 0.004, 1.18), 0.05, 0.054, 1.0), ((0.172 * s, 0.006, ELBOW), 0.051, 0.056, 1.0),
        ((0.174 * s, 0.002, 1.09), 0.049, 0.052, 1.0), ((0.175 * s, 0.0, 1.062), 0.053, 0.055, 1.0), ((0.176 * s, -0.001, 1.044), 0.046, 0.048, 1.0),
        ((0.177 * s, -0.002, 1.026), 0.052, 0.054, 1.0), ((0.178 * s, -0.003, 1.008), 0.044, 0.046, 1.0),
    ], M["jacket"], sleeve, 18)
    loft(f"cuff_{side}", [((0.178 * s, -0.003, 1.012), 0.04, 0.042, 1.0), ((0.179 * s, -0.004, 0.992), 0.041, 0.043, 1.0),
                          ((0.179 * s, -0.004, 0.974), 0.038, 0.04, 1.0), ((0.179 * s, -0.004, 0.968), 0.031, 0.033, 1.0)], M["jacket_trim"], elbow, 18)
    tube(f"piping_{side}", [((0.167 + 0.056 * math.sin(a)) * s, 0.004 - 0.06 * math.cos(a), 1.27 + 0.085 * (a - 0.2)) for a in (0.2, 0.55, 0.9, 1.25, 1.6)],
         0.0026, M["piping"], arm, 6)
    loft(f"forearm_{side}", [((0.179 * s, -0.004, 0.99), 0.03, 0.032, 1.0), ((0.181 * s, -0.005, 0.94), 0.027, 0.028, 1.0),
                             ((0.182 * s, -0.006, 0.895), 0.02, 0.025, 1.0), ((0.182 * s, -0.006, 0.878), 0.0175, 0.024, 1.0)], M["skin"], elbow, 14)
    loft(f"palm_{side}", [((0.182 * s, -0.006, 0.882), 0.015, 0.023, 1.0), ((0.182 * s, -0.009, 0.858), 0.014, 0.033, 0.85), ((0.181 * s, -0.011, 0.83), 0.013, 0.037, 0.8),
                          ((0.181 * s, -0.011, 0.804), 0.0125, 0.038, 0.8)], M["skin"], elbow, 14)
    for finger, y, length, radius in (("index", -0.0295, 0.066, 0.0083), ("middle", -0.0105, 0.074, 0.0086), ("ring", 0.008, 0.068, 0.008), ("pinky", 0.0255, 0.054, 0.0072)):
        base = Vector((0.181 * s, -0.011 + y, 0.808))
        tube(f"{finger}_{side}", [base, base + Vector((-0.004 * s, -0.001, -0.42 * length)), base + Vector((-0.012 * s, -0.003, -0.78 * length)),
                                  base + Vector((-0.022 * s, -0.005, -length))], [radius, radius * 0.95, radius * 0.85, radius * 0.55], M["skin"], elbow, 7)
    tube(f"thumb_{side}", [(0.18 * s, -0.034, 0.856), (0.176 * s, -0.05, 0.83), (0.169 * s, -0.057, 0.802)], [0.0105, 0.009, 0.0055], M["skin"], elbow, 7)
loft("wristband", [((-0.182, -0.006, 0.9), 0.021, 0.026, 1.0), ((-0.182, -0.006, 0.914), 0.022, 0.027, 1.0), ((-0.182, -0.006, 0.928), 0.022, 0.027, 1.0)],
     M["band"], "elbow_r", 14, caps=(False, False), solid=0.003)
box("buckle", (-0.2065, -0.006, 0.914), (0.002, 0.008, 0.007), M["metal"], "elbow_r")

# ---- head: a narrow anime face. Its shading normals point mostly forward, so the face is all in light or all in shade, as in cel animation. ----
HEAD = Vector((0, -0.004, (CROWN + CHIN) / 2))
HALF = (CROWN - CHIN) / 2


def face_point(unit):
    down, up = max(0.0, -unit.z), max(0.0, unit.z)
    x = unit.x * 0.079 * (1 - 0.5 * down ** 1.7)
    y = unit.y * 0.092 * (1 - 0.3 * down ** 1.5)
    if unit.y < 0:
        y = y * (0.93 + 0.07 * up) + 0.016 * down ** 2 * unit.y
    z = unit.z * HALF
    bump = lambda depth, wide, height, tall: depth * math.exp(-((x / wide) ** 2 + ((z - height) / tall) ** 2))
    if unit.y < 0:  # heights are measured from the middle of the head
        y -= bump(0.0095, 0.0085, -0.0535, 0.011)                                      # tip of the nose
        y -= bump(0.0045, 0.0065, -0.03, 0.022)                                        # bridge
        y -= bump(0.0022, 0.016, -0.079, 0.006)                                        # lips
        y -= bump(0.0035, 0.02, -0.106, 0.012)                                         # chin
        y += bump(0.0018, 0.012, -0.022, 0.012) * (1 if abs(x) > 0.02 else 0)          # eye sockets
    return HEAD + Vector((x, y, z))


face = ellipsoid("face", HEAD, None, M["skin"], "head", 88, 46, shape=face_point)
face.data.normals_split_custom_set_from_vertices([tuple(((v.co - HEAD - Vector((0, 0.02, 0))).normalized() * 0.3 + Vector((0, -0.9, 0.3))).normalized()) for v in face.data.vertices])
skull = BVHTree.FromPolygons([tuple(v.co) for v in face.data.vertices], [tuple(p.vertices) for p in face.data.polygons])
for side, s in (("l", 1), ("r", -1)):
    ellipsoid(f"ear_{side}", (0.0775 * s, 0.014, 1.627), (0.008, 0.016, 0.03), M["skin"], "head", 10, 8)


def decal(name, mat, x, z, width, height, mirror=False, nx=8, nz=6, lift=0.0014):
    verts, uvs, faces = [], [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            px, pz = x + width * (i / nx - 0.5), z + height * (j / nz - 0.5)
            hit = skull.ray_cast(Vector((px, -1, pz)), Y)[0]
            assert hit, (name, px, pz)
            verts.append(Vector((px, hit.y - lift, pz)))
            uvs.append((1 - i / nx if mirror else i / nx, j / nz))
    for j in range(nz):
        for i in range(nx):
            a = j * (nx + 1) + i
            faces.append(facing(verts, [a, a + 1, a + nx + 2, a + nx + 1], FRONT))
    return make(name, verts, faces, mat, "head", uvs)


for side, s in (("l", 1), ("r", -1)):
    decal(f"eye_{side}", M["eye"], EYE_X * s, EYE_Z + 0.001, 0.047, 0.03525, mirror=s < 0, nx=10, nz=8)
    decal(f"brow_{side}", M["brow"], (EYE_X + 0.001) * s, EYE_Z + 0.0262, 0.041, 0.01025, mirror=s < 0, nz=2, lift=0.0016)
decal("mouth", M["mouth"], 0, CHIN + 0.039, 0.02, 0.0075, nz=2)
decal("nose", M["nose"], 0.0, CHIN + 0.062, 0.006, 0.009, nx=4, nz=4, lift=0.0009)

# ---- hair: pointed strands over a cap, parted to the right of the centre ----
CAP = Vector((0, 0.012, 1.655)), Vector((0.088, 0.104, 0.108))


def on_cap(lon, lat, r=1.0):
    lon, lat = math.radians(lon), math.radians(lat)
    return CAP[0] + Vector((CAP[1].x * r * math.cos(lat) * math.sin(lon), -CAP[1].y * r * math.cos(lat) * math.cos(lon), CAP[1].z * r * math.sin(lat)))


def hairline(middle):
    lon = abs(math.degrees(math.atan2(middle.x - CAP[0].x, -(middle.y - CAP[0].y))))
    if lon < 72:
        return middle.z > 1.716 - 0.05 * (lon / 72) ** 2
    return middle.z > (1.61 if lon < 112 else 1.53)


ellipsoid("hair_cap", CAP[0], CAP[1], M["hair"], "head", 32, 20, keep=hairline)
strands = 0


def strand(path, width, thick=0.3, steps=13, wave=0.22):
    """A pointed ribbon with a ridge, along a Bezier path of cap coordinates (lon, lat, r)."""
    global strands
    control = [on_cap(*p) for p in path]
    phase = random.uniform(0, 6.28)

    def at(t):
        level = control
        while len(level) > 1:
            level = [a.lerp(b, t) for a, b in zip(level, level[1:])]
        return level[0]
    verts, uvs, faces = [], [], []
    for i in range(steps + 1):
        t = i / steps
        point = at(t)
        along = (at(min(1, t + 0.02)) - at(max(0, t - 0.02))).normalized()
        out = point - CAP[0]
        out = (out - along * out.dot(along)).normalized()
        across = along.cross(out)
        half = width * (0.55 + 0.45 * step(0, 0.3, t)) * (1 - t ** 2.4) + 0.0004
        point = point + across * width * wave * math.sin(t * 6.5 + phase) * step(0.1, 0.5, t)
        for du, dn, u in ((-1, 0, 0.0), (0, 1, 0.5), (1, 0, 1.0), (0, -0.35, 0.5)):
            verts.append(point + across * half * du + out * half * thick * dn)
            uvs.append((u, t))
    for i in range(steps):
        for k in range(4):
            a, b = i * 4 + k, i * 4 + (k + 1) % 4
            quad = [a, b, b + 4, a + 4]
            middle = sum((verts[q] for q in quad), Vector()) / 4
            faces.append(facing(verts, quad, middle - (at((i + 0.5) / steps))))
    strands += 1
    return make(f"strand_{strands}", verts, faces, M["hair"], "head", uvs)


jit = lambda amount: random.uniform(-amount, amount)
PART = -14  # the parting, in degrees from the centre toward the right hand
for lon in range(118, 250, 12):  # back, two layers down to the nape
    strand([(lon + jit(4), 46, 0.99), (lon + jit(6), 10, 1.1), (lon + jit(8), -30, 1.07), (lon + jit(8), -56 + jit(6), 1.13)], 0.034)
    strand([(lon + 6 + jit(4), 68, 0.99), (lon + 6 + jit(6), 40, 1.13), (lon + jit(8), 4, 1.12), (lon + jit(10), -28 + jit(6), 1.18)], 0.036)
for s in (1, -1):  # sides, over the temples and the top of the ears
    for i, lon in enumerate((64, 82, 100)):
        strand([(s * (lon + jit(3)), 56, 0.99), (s * (lon + 4), 28, 1.12), (s * (lon + 2 + jit(4)), -6, 1.1), (s * (lon - 8 + jit(5)), -34 + jit(6), 1.12)], 0.03)
        strand([(s * (lon + 8), 70, 0.99), (s * (lon + 10), 46, 1.15), (s * (lon + 6 + jit(4)), 18, 1.15), (s * (lon + jit(6)), -8 + jit(5), 1.2)], 0.032)
for i in range(13):  # crown: strands fall away from the parting in every direction
    lon = PART + 14 + i * 27.5 + jit(6)
    strand([(PART, 84, 1.0), (lon, 70, 1.13), (lon + jit(8), 48, 1.17), (lon + jit(10), 26 + jit(8), 1.2)], 0.038)
for i in range(11):  # under layer of the crown: shorter, it fills the gaps
    lon = PART + i * 32.7 + jit(8)
    strand([(PART, 80, 1.0), (lon, 62, 1.08), (lon + jit(8), 44, 1.11), (lon + jit(10), 30 + jit(6), 1.12)], 0.03)
# fringe: left of the parting it sweeps to the left, right of it to the right. The tips stop above the brows so the eyes show
# from the high camera of the room. Only the locks over the temples fall lower.
FRINGE = [(PART + 4, 6, 20, 0.028), (PART + 10, 20, 16, 0.032), (PART + 18, 36, 12, 0.034), (PART + 26, 52, 4, 0.034), (PART + 34, 68, -10, 0.032),
          (PART + 6, 12, 8, 0.018), (PART - 4, -22, 18, 0.028), (PART - 10, -36, 13, 0.032), (PART - 18, -50, 8, 0.034), (PART - 26, -66, -8, 0.032),
          (PART - 2, -8, 11, 0.018), (PART + 14, 28, 22, 0.022), (PART - 14, -44, 20, 0.022), (PART + 22, 44, 16, 0.02), (PART - 22, -58, 14, 0.02)]
for root, tip, lat, width in FRINGE:
    strand([(root + jit(2), 72, 1.0), ((root + tip) / 2 + jit(3), 52, 1.12), (tip + jit(3), 32, 1.13), (tip + jit(4), lat + jit(3), 1.09)], width, 0.28, 14)
for i in range(8):  # short locks at the hairline, under the fringe
    lon = -56 + i * 16 + jit(4)
    strand([(lon, 60, 1.0), (lon + jit(4), 46, 1.07), (lon + jit(5), 30 + jit(4), 1.06)], 0.028, 0.25, 9)
for lon, lat in ((40, 70), (-70, 66), (150, 72), (-150, 60), (100, 50), (-110, 46)):  # loose tufts break the outline
    strand([(lon, lat, 1.0), (lon + 14, lat + 6, 1.22), (lon + 34, lat - 2, 1.3)], 0.016, 0.4, 8, 0.0)

# ---- laptop under the right arm: its own node, so the app can hide it ----
frame = Matrix.Translation((-0.246, -0.02, 0.885)) @ Euler((0.3, 0.12, 0.3)).to_matrix().to_4x4()
shell = box("laptop_shell_tmp", (0, 0, 0), (0.009, 0.162, 0.104), M["laptop"], "elbow_r")
PARTS.remove(shell)
laptop_verts = [frame @ v.co for v in shell.data.vertices] + [frame @ Vector((-0.0097, -a, b)) for a, b in ((-0.156, -0.098), (0.156, -0.098), (0.156, 0.098), (-0.156, 0.098))]
laptop_faces = [tuple(p.vertices) for p in shell.data.polygons] + [(8, 9, 10, 11)]
bpy.data.objects.remove(shell)
laptop_mesh = bpy.data.meshes.new("laptop")
laptop_mesh.from_pydata([tuple(v) for v in laptop_verts], [], laptop_faces)
laptop_mesh.materials.append(M["laptop"])
laptop_mesh.materials.append(M["lid"])
laptop_mesh.polygons[6].material_index = 1
layer = laptop_mesh.uv_layers.new(name="UVMap")
for loop, uv in zip(laptop_mesh.polygons[6].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
    layer.data[loop].uv = uv
if (laptop_mesh.polygons[6].normal.dot(frame.to_3x3() @ -X)) < 0:
    laptop_mesh.polygons[6].flip()
laptop = bpy.data.objects.new("laptop", laptop_mesh)
collection.objects.link(laptop)

# ---- a relaxed stance, baked into the bind pose: arms a little away from the body, forearms forward, feet apart ----
RELAX = {"arm_l": Euler((0.07, -0.075, 0)), "arm_r": Euler((0.07, 0.075, 0)), "elbow_l": Euler((-0.3, 0, 0.0)), "elbow_r": Euler((-0.3, 0, 0.0)),
         "leg_l": Euler((0, -0.035, 0)), "leg_r": Euler((0, 0.035, 0))}
STANCE = {}


def relaxed(name):
    if name not in STANCE:
        head, parent = JOINTS[name]
        turn = Matrix.Translation(head) @ RELAX.get(name, Euler()).to_matrix().to_4x4() @ Matrix.Translation(-Vector(head))
        STANCE[name] = (relaxed(parent) @ turn) if parent else turn
    return STANCE[name]


POSED = {name: (relaxed(parent) @ Vector(head) if parent else Vector(head)) for name, (head, parent) in JOINTS.items()}

# ---- rig: bones that point up, one mesh skinned to them ----
rig = bpy.data.objects.new("rig", bpy.data.armatures.new("rig"))
collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name, (_, parent) in JOINTS.items():
    bone = rig.data.edit_bones.new(name)
    bone.head = POSED[name]
    bone.tail = POSED[name] + Vector((0, 0, 0.06))
    bone.roll = 0
    if parent:
        bone.parent = rig.data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
for name in JOINTS:
    turn = rig.data.bones[name].matrix_local.to_3x3()
    assert (turn @ X - X).length < 1e-5 and (turn @ Y - Z).length < 1e-5, (name, turn)

for obj in PARTS:
    for mod in list(obj.modifiers):
        with bpy.context.temp_override(object=obj, active_object=obj, selected_objects=[obj]):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    rule = WEIGHTS[obj.name]
    moved = []
    for vert in obj.data.vertices:
        shares = {rule: 1.0} if isinstance(rule, str) else rule(vert.co)
        total = sum(shares.values())
        for bone, share in shares.items():
            if share > 1e-4:
                (obj.vertex_groups.get(bone) or obj.vertex_groups.new(name=bone)).add([vert.index], share / total, "REPLACE")
        moved.append(sum(((relaxed(bone) @ vert.co) * (share / total) for bone, share in shares.items()), Vector()))
    if obj is not face:  # the head does not move, and the face keeps its own normals
        for vert, co in zip(obj.data.vertices, moved):
            vert.co = co
for vert in laptop_mesh.vertices:
    vert.co = relaxed("elbow_r") @ vert.co
laptop.vertex_groups.new(name="elbow_r").add(list(range(len(laptop_mesh.vertices))), 1.0, "REPLACE")
skinned = [obj for obj in PARTS if obj is not face]
with bpy.context.temp_override(active_object=skinned[0], object=skinned[0], selected_objects=skinned, selected_editable_objects=skinned):
    bpy.ops.object.join()
avatar = skinned[0]
avatar.name = avatar.data.name = "avatar"
face.name = face.data.name = "avatar_face"
for obj in (avatar, face, laptop):
    obj.parent = rig
    obj.modifiers.new("rig", "ARMATURE").object = rig
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", export_yup=True, export_apply=True)

# ---- previews ----
camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
collection.objects.link(camera)
camera.data.type = "ORTHO"
camera.data.ortho_scale = 1.95
target = bpy.data.objects.new("camera_target", None)
target.location = (0, 0, 0.9)
collection.objects.link(target)
track = camera.constraints.new("TRACK_TO")
track.target = target
scene.camera = camera
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 24
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3
collection.objects.link(sun)
scene.world = bpy.data.worlds.new("world")
scene.world.color = (0.3, 0.33, 0.5)
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 640
for path, loc, sun_yaw in ((out_png, (-1.0, -3.0, 1.3), -0.5), (side_png, (-2.6, 1.5, 1.4), -2.5)):
    camera.location = loc
    sun.rotation_euler = (0.9, 0, sun_yaw)
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)

# ---- checks ----
def span(obj, test=lambda v: True):
    points = [v.co for v in obj.data.vertices if test(v)]
    return Vector(map(min, *points)), Vector(map(max, *points))


for obj in (avatar, face, laptop):
    for vert in obj.data.vertices:
        assert abs(sum(g.weight for g in vert.groups) - 1) < 1e-3, (obj.name, vert.index)
skull_top = span(face)[1].z
top = span(avatar)[1].z
group = lambda obj, name: (lambda v, i=obj.vertex_groups[name].index: any(g.group == i and g.weight > 0.5 for g in v.groups))
laptop_inner = span(laptop)[1].x
leg_outer = min(span(avatar, group(avatar, "leg_r"))[0].x, span(avatar, group(avatar, "knee_r"))[0].x)
crotch = JOINTS["leg_l"][0][2] - 0.07
triangles = sum(len(p.vertices) - 2 for obj in (avatar, face, laptop) for p in obj.data.polygons)
assert laptop_inner < leg_outer, (laptop_inner, leg_outer)
assert triangles < 45000, triangles
RULES = {
    "height / head = 7.5": (skull_top / (skull_top - span(face)[0].z), 7.5, 0.15),
    "crotch near mid-height": (crotch / skull_top, 0.485, 0.02),
    "knee at about a quarter": (KNEE / skull_top, 0.27, 0.02),
    "hair stands above the skull": (top - skull_top, 0.045, 0.035),
}
for rule, (got, want, tolerance) in RULES.items():
    assert abs(got - want) <= tolerance, (rule, round(got, 3), want)
print("PROPORTIONS", {rule: round(got, 3) for rule, (got, _, _) in RULES.items()})
print("CHARACTER", {"joints": sorted(JOINTS), "triangles": triangles, "strands": strands, "height": round(skull_top, 3), "with_hair": round(top, 3)})
