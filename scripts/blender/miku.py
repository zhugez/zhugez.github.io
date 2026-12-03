"""Build the chibi mascot of the hero: a small girl with teal twin tails.

Usage: blender -b --factory-startup --python scripts/blender/miku.py -- <out.glb> <preview.png>

Pivot empties (character, body, head, leg_l/r, arm_l/r, tail_l/r) sit at the joints; the web app (src/components/mascot3d.ts)
turns them and swaps the materials for toon shading. Materials named unlit_* stay unlit: the painted eyes, mouth and blush.
The head follows what anime game models do: painted eyes, a fringe of pointed locks with a ring of light, and one smooth
tail of hair on each side. Coordinates are in the units of the body; the head pivot then scales the head by 1.3.
"""
import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from painting import both, curve, ellipse, hair, paint, rgb, sstep, stroke

out_glb, out_png = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
collection = scene.collection
world_of = {}
FACE = Vector((0.0, 0.0, 0.555)), Vector((0.15, 0.138, 0.136))
CAP = Vector((0.0, 0.028, 0.585)), Vector((0.162, 0.152, 0.15))
HAIR_TOP, HAIR_FALL = 0.745, 0.36   # the hair texture runs down the head: v = 0 at HAIR_TOP and v = 1 at HAIR_TOP - HAIR_FALL


def srgb(hex_color):
    return tuple((int(hex_color[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4))


def material(name, hex_color="ffffff", rough=0.8, image=None, alpha=False):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    color = (*srgb(hex_color), 1)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Roughness"].default_value = rough
    mat.diffuse_color = color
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


def eye_image():
    """The left eye: the outer corner is at +x. The right eye mirrors it."""
    reach = 29.0
    span = lambda x: np.clip(1 - (x / reach) ** 2, 0, 1)
    top = lambda x: 37 * span(x) ** 0.42 + 0.1 * x - 5
    bottom = lambda x: -39 * span(x) ** 0.75 + 0.04 * x - 2
    opening = lambda x, y: np.maximum.reduce([y - top(x), bottom(x) - y, np.abs(x) - reach])
    iris = ellipse(0, -5, 23, 33)
    at = lambda x: float(top(np.array(float(x))))

    def white(x, y):
        shade = sstep(-2.0, 12.0, y - top(x) + 14.0)[..., None]
        return rgb("ffffff") * (1 - shade) + rgb("b7c6e6") * shade

    def iris_fill(x, y):
        low = sstep(-36.0, 22.0, -y)[..., None]
        base = rgb("123a6b") * (1 - low) + rgb("3fd9d0") * low
        rim = sstep(-3.0, 0.0, iris(x, y))[..., None]
        return base * (1 - rim) + rgb("0c2148") * rim

    fade = lambda x: sstep(reach + 2.5, reach - 8, np.abs(x))   # the lash thins to nothing at both corners
    lash_top = lambda x: top(x) + (5.0 + 4.0 * sstep(4, 29, x) + 1.0 * sstep(10, 29, -x)) * fade(x)
    lash = lambda x, y: np.maximum.reduce([y - lash_top(x), top(x) - 2.0 * fade(x) - y, np.abs(x) - (reach + 2.5)])
    return paint("eye", 256, 320, 84.0, [
        (opening, white, 1.0),
        (both(opening, iris), iris_fill, 1.0),
        (both(opening, ellipse(0, -24, 15, 9)), "b6fff0", 0.55, 4),
        (both(opening, ellipse(0, -3, 9.5, 15)), "0b1c3f", 1.0),
        (both(opening, iris, lambda x, y: 14 - y), "0b1c3f", 0.45, 6),   # the lid darkens the top of the iris
        (both(opening, ellipse(-9, 13, 8.5, 10.5)), "ffffff", 1.0),
        (both(opening, ellipse(10, -23, 4.2, 4.2)), "ffffff", 0.95),
        (curve(bottom, 6, 27, 0.5, 1.1), "1b2a55", 0.85),
        (curve(lambda x: top(x) + 13 - 0.004 * x * x, -19, 23, 0.7, 0.8), "e79d94", 0.7),
        (lash, "151c40", 1.0),
        (stroke(25, at(25) + 5, 39, at(29) + 13, 4.2, 0.3), "151c40", 1.0),
        (stroke(18, at(18) + 8, 26, at(18) + 17, 2.2, 0.2), "151c40", 1.0),
        (stroke(-28, at(-28) + 1, -33, at(-28) - 4, 1.2, 0.2), "151c40", 0.9),
    ])


def mouth_image():
    return paint("mouth", 128, 64, 40.0, [(curve(lambda x: 1.6 - 3.2 * abs(math.sin(x * math.pi / 9)), -9, 9, 0.85, 0.85, 24), "8e3b4a", 0.95)])


def blush_image():
    return paint("blush", 128, 72, 60.0, [(ellipse(0, 0, 22, 11), "ff9a9a", 0.6, 9)] +
                 [(stroke(x - 2, -5, x + 2, 5, 0.9, 0.9), "f2788c", 0.55) for x in (-7, 0, 7)])


M = {
    "skin": material("skin", "ffe1d2"),
    "hair": material("hair", image=hair("hair", "2fb8b2", "d6fff8", glow=0.55)),
    "hair_shade": material("hair_shade", "1f9a9c"),
    "ribbon": material("ribbon", "7d97ec"),
    "top": material("top", "eef0fb"),
    "navy": material("navy", "2e3766"),
    "sock": material("sock", "222849"),
    "shoe": material("shoe", "3a3f63"),
    "eye": material("unlit_eye", image=eye_image(), alpha=True),
    "mouth": material("unlit_mouth", image=mouth_image(), alpha=True),
    "blush": material("unlit_blush", image=blush_image(), alpha=True),
}


def pivot(name, loc, parent=None):
    obj = bpy.data.objects.new(name, None)
    collection.objects.link(obj)
    world_of[name] = Vector(loc)
    if parent:
        obj.parent = bpy.data.objects[parent]
        obj.location = world_of[name] - world_of[parent]
    else:
        obj.location = loc
    return obj


def finish(obj, name, loc, mat, parent, rot=(0, 0, 0)):
    bpy.ops.object.shade_smooth()
    obj.name = name
    obj.data.name = name
    obj.data.materials.append(mat)
    obj.parent = bpy.data.objects[parent]
    obj.location = Vector(loc) - world_of[parent]
    obj.rotation_euler = rot
    return obj


def sphere(name, loc, scale, mat, parent, rot=(0, 0, 0), detail=(18, 10)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=detail[0], ring_count=detail[1], radius=1)
    obj = bpy.context.active_object
    obj.scale = scale
    return finish(obj, name, loc, mat, parent, rot)


def cone(name, loc, bottom, top, depth, mat, parent, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=bottom, radius2=top, depth=depth)
    return finish(bpy.context.active_object, name, loc, mat, parent, rot)


def ring(name, loc, major, minor, mat, parent):
    bpy.ops.mesh.primitive_torus_add(major_segments=32, minor_segments=8, major_radius=major, minor_radius=minor)
    return finish(bpy.context.active_object, name, loc, mat, parent)


def mesh(name, verts, faces, mat, parent, uvs=None):
    """A mesh from points in the coordinates of the model."""
    data = bpy.data.meshes.new(name)
    data.from_pydata([tuple(Vector(v) - world_of[parent]) for v in verts], [], faces)
    data.update()
    if uvs:
        layer = data.uv_layers.new(name="UVMap")
        for poly in data.polygons:
            for loop, vert in zip(poly.loop_indices, poly.vertices):
                layer.data[loop].uv = uvs[vert]
    data.polygons.foreach_set("use_smooth", [True] * len(data.polygons))
    data.materials.append(mat)
    obj = bpy.data.objects.new(name, data)
    obj.parent = bpy.data.objects[parent]
    collection.objects.link(obj)
    return obj


def facing(verts, face, hint):
    a, b, c = (Vector(verts[i]) for i in face[:3])
    return face if (b - a).cross(c - a).dot(hint) >= 0 else face[::-1]


def hair_v(z):
    return min(0.99, max(0.01, (HAIR_TOP - z) / HAIR_FALL))


def ellipsoid(name, centre, radii, mat, parent, segments=28, rings=16, textured=True):
    verts, uvs, faces, index = [], [], [], {}
    for i in range(rings + 1):
        lat = math.pi * (i / rings - 0.5)
        for k in range(segments):
            lon = 2 * math.pi * k / segments
            index[i, k] = len(verts)
            verts.append(centre + Vector((radii.x * math.cos(lat) * math.sin(lon), -radii.y * math.cos(lat) * math.cos(lon), radii.z * math.sin(lat))))
            uvs.append((abs(math.degrees(lon if lon <= math.pi else lon - 2 * math.pi)) / 40, hair_v(verts[-1].z)))
    for i in range(rings):
        for k in range(segments):
            j = (k + 1) % segments
            quad = [index[i, k], index[i, j], index[i + 1, j], index[i + 1, k]]
            faces.append(facing(verts, quad, sum((verts[q] for q in quad), Vector()) / 4 - centre))
    return mesh(name, verts, faces, mat, parent, uvs if textured else None)


def on_cap(lon, lat, r=1.0):
    """lon in degrees from the front toward the left hand, lat up from the middle of the cap, r = 1 on the cap."""
    lon, lat = math.radians(lon), math.radians(lat)
    return CAP[0] + Vector((CAP[1].x * r * math.cos(lat) * math.sin(lon), -CAP[1].y * r * math.cos(lat) * math.cos(lon), CAP[1].z * r * math.sin(lat)))


def bezier(control, t):
    level = control
    while len(level) > 1:
        level = [a.lerp(b, t) for a, b in zip(level, level[1:])]
    return level[0]


def strand(name, path, width, thick=0.5, steps=10, shift=0.0):
    """A pointed lock with a round back, along a Bezier path of cap coordinates (lon, lat, r). width is half of its width."""
    control = [on_cap(*p) for p in path]
    verts, uvs, faces = [], [], []
    for i in range(steps + 1):
        t = i / steps
        point = bezier(control, t)
        along = (bezier(control, min(1, t + 0.02)) - bezier(control, max(0, t - 0.02))).normalized()
        out = point - CAP[0]
        out = (out - along * out.dot(along)).normalized()
        across = along.cross(out)
        half = width * (0.5 + 0.5 * min(1, t / 0.25)) * (1 - t ** 2.2) + 0.0005
        for du, dn, u in ((-1, 0, 0.0), (-0.38, 0.9, 0.3), (0.38, 0.9, 0.7), (1, 0, 1.0), (0, -0.3, 0.5)):
            vert = point + across * half * du + out * half * thick * dn
            verts.append(vert)
            uvs.append((shift + 0.22 * u, hair_v(vert.z)))
    for i in range(steps):
        for k in range(5):
            a, b = i * 5 + k, i * 5 + (k + 1) % 5
            quad = [a, b, b + 5, a + 5]
            faces.append(facing(verts, quad, sum((verts[q] for q in quad), Vector()) / 4 - bezier(control, (i + 0.5) / steps)))
    return mesh(name, verts, faces, M["hair"], "head", uvs)


def tail_of_hair(name, control, parent, steps=18, sides=10):
    """One smooth tail: it swells below the tie and ends in a point."""
    verts, uvs, faces = [], [], []
    for i in range(steps + 1):
        t = i / steps
        point = bezier(control, t)
        along = (bezier(control, min(1, t + 0.02)) - bezier(control, max(0, t - 0.02))).normalized()
        side = along.cross(Vector((0, 1, 0))).normalized()
        depth = along.cross(side)
        radius = 0.052 * min(1, t / 0.16) ** 0.6 * (1 - t ** 3) ** 0.9 + 0.002
        for k in range(sides):
            angle = 2 * math.pi * k / sides
            verts.append(point + side * radius * math.cos(angle) + depth * radius * 0.82 * math.sin(angle))
            uvs.append((k / sides * 0.9, 0.32 + 0.66 * t))
    for i in range(steps):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            quad = [a, b, b + sides, a + sides]
            faces.append(facing(verts, quad, sum((verts[q] for q in quad), Vector()) / 4 - bezier(control, (i + 0.5) / steps)))
    return mesh(name, verts, faces, M["hair"], parent, uvs)


def decal(name, mat, x, z, width, height, mirror=False, nx=8, nz=8, lift=0.002):
    """A painted patch that lies on the face."""
    (cx, cy, cz), (a, b, c) = FACE
    verts, uvs, faces = [], [], []
    for j in range(nz + 1):
        for i in range(nx + 1):
            px, pz = x + width * (i / nx - 0.5), z + height * (j / nz - 0.5)
            u, w = (px - cx) / a, (pz - cz) / c
            py = cy - b * max(0.0, 1 - u * u - w * w) ** 0.5
            normal = Vector(((px - cx) / a ** 2, (py - cy) / b ** 2, (pz - cz) / c ** 2)).normalized()
            verts.append(Vector((px, py, pz)) + normal * lift)
            uvs.append((1 - i / nx if mirror else i / nx, j / nz))
    for j in range(nz):
        for i in range(nx):
            a0 = j * (nx + 1) + i
            faces.append(facing(verts, [a0, a0 + 1, a0 + nx + 2, a0 + nx + 1], Vector((0, -1, 0))))
    return mesh(name, verts, faces, mat, "head", uvs)


pivot("character", (0, 0, 0))
for side, x in (("l", 1), ("r", -1)):
    leg = f"leg_{side}"
    pivot(leg, (0.045 * x, 0, 0.2), "character")
    cone(f"{leg}_skin", (0.045 * x, 0, 0.175), 0.028, 0.03, 0.05, M["skin"], leg)
    cone(f"{leg}_sock", (0.045 * x, 0, 0.095), 0.026, 0.03, 0.12, M["sock"], leg)
    sphere(f"{leg}_shoe", (0.045 * x, -0.012, 0.03), (0.04, 0.06, 0.032), M["shoe"], leg)

pivot("body", (0, 0, 0.2), "character")
cone("skirt", (0, 0, 0.25), 0.125, 0.068, 0.11, M["navy"], "body")
ring("skirt_hem", (0, 0, 0.198), 0.121, 0.007, M["top"], "body")
sphere("torso", (0, 0, 0.345), (0.07, 0.062, 0.075), M["top"], "body", detail=(28, 16))
cone("collar", (0, 0.004, 0.392), 0.084, 0.034, 0.028, M["navy"], "body")
for side, x in (("l", 1), ("r", -1)):
    sphere(f"bow_{side}", (0.018 * x, -0.067, 0.37), (0.022, 0.01, 0.014), M["ribbon"], "body", (0, 0.35 * x, 0))
sphere("bow_knot", (0, -0.072, 0.37), (0.009, 0.008, 0.01), M["ribbon"], "body")
cone("neck", (0, 0, 0.415), 0.024, 0.022, 0.03, M["skin"], "body")

for side, x in (("l", 1), ("r", -1)):
    arm = f"arm_{side}"
    pivot(arm, (0.08 * x, 0, 0.385), "body")
    sphere(f"{arm}_puff", (0.084 * x, 0, 0.372), (0.032, 0.032, 0.034), M["top"], arm)
    cone(f"{arm}_skin", (0.09 * x, 0, 0.31), 0.019, 0.022, 0.1, M["skin"], arm, (0, 0.08 * x, 0))
    sphere(f"{arm}_hand", (0.095 * x, 0, 0.255), (0.024, 0.024, 0.026), M["skin"], arm)

pivot("head", (0, 0, 0.43), "body").scale = (1.3, 1.3, 1.3)
face = ellipsoid("face", FACE[0], FACE[1], M["skin"], "head", 40, 24, textured=False)
# The shading normals of the face point mostly forward, so the face is all in light or all in shade, as in cel animation.
middle = FACE[0] - world_of["head"]
face.data.normals_split_custom_set_from_vertices([tuple(((v.co - middle).normalized() * 0.35 + Vector((0, -0.9, 0.3))).normalized()) for v in face.data.vertices])
ellipsoid("hair_cap", CAP[0], CAP[1], M["hair"], "head", 36, 20)
ellipsoid("hair_back", Vector((0, 0.07, 0.53)), Vector((0.15, 0.1, 0.13)), M["hair_shade"], "head", 24, 14, textured=False)
# fringe: seven locks that end over the eyes, the middle one between them; shorter locks behind close the gaps
for i, (lon, lat, width) in enumerate(((-58, 4, 0.04), (-40, 8, 0.042), (-21, 5, 0.04), (0, -9, 0.03), (21, 5, 0.04), (40, 8, 0.042), (58, 4, 0.04))):
    strand(f"bang_{i}", [(lon * 0.55, 66, 1.0), (lon * 0.8, 44, 1.14), (lon, 22, 1.13), (lon * 1.04, lat, 1.1)], width, 0.5, 10, i * 0.13)
for i, lon in enumerate((-49, -30, -10, 10, 30, 49)):
    strand(f"bang_under_{i}", [(lon * 0.6, 62, 1.0), (lon * 0.9, 42, 1.07), (lon, 20, 1.08)], 0.045, 0.4, 8, 0.5 + i * 0.11)
strand("ahoge", [(8, 80, 1.0), (24, 86, 1.2), (110, 82, 1.33), (150, 72, 1.36)], 0.013, 0.7, 8, 0.4)
for side, x in (("l", 1), ("r", -1)):
    strand(f"side_lock_{side}", [(x * 62, 50, 1.0), (x * 70, 20, 1.14), (x * 68, -20, 1.1), (x * 62, -52, 1.14)], 0.036, 0.55, 12, 0.2)
    strand(f"temple_lock_{side}", [(x * 78, 58, 1.0), (x * 86, 30, 1.12), (x * 84, 0, 1.1), (x * 80, -24, 1.16)], 0.036, 0.5, 10, 0.7)
    decal(f"blush_{side}", M["blush"], 0.097 * x, 0.494, 0.06, 0.03375, mirror=x < 0, nx=6, nz=4, lift=0.0015)
    decal(f"eye_{side}", M["eye"], 0.056 * x, 0.533, 0.084, 0.105, mirror=x < 0, nx=10, nz=10, lift=0.003)
    tail = f"tail_{side}"
    pivot(tail, (0.15 * x, 0.03, 0.63), "head")
    sphere(f"{tail}_ribbon", (0.158 * x, 0.03, 0.635), (0.022, 0.036, 0.03), M["ribbon"], tail)
    tail_of_hair(f"{tail}_hair", [Vector((0.156 * x, 0.03, 0.632)), Vector((0.21 * x, 0.05, 0.6)), Vector((0.245 * x, 0.085, 0.42)),
                                  Vector((0.232 * x, 0.1, 0.27)), Vector((0.2 * x, 0.085, 0.165))], tail)
decal("mouth", M["mouth"], 0.0, 0.479, 0.04, 0.02, nx=6, nz=3, lift=0.0015)

# one mesh for each material under a pivot keeps the draw calls low
for holder in [obj for obj in scene.objects if obj.type == "EMPTY"]:
    for mat in {child.data.materials[0] for child in holder.children if child.type == "MESH"}:
        same = [child for child in holder.children if child.type == "MESH" and child.data.materials[0] == mat]
        if len(same) > 1:
            with bpy.context.temp_override(active_object=same[0], object=same[0], selected_objects=same, selected_editable_objects=same):
                bpy.ops.object.join()
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=out_glb, export_format="GLB", export_yup=True, export_apply=True)

camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
collection.objects.link(camera)
camera.data.type = "ORTHO"
camera.data.ortho_scale = 1.0
camera.location = (0.9, -1.25, 0.75)
target = pivot("camera_target", (0, 0, 0.42))
track = camera.constraints.new("TRACK_TO")
track.target = target
scene.camera = camera
scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 24
sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
sun.data.energy = 3
sun.rotation_euler = (0.8, 0.2, 0.6)
collection.objects.link(sun)
scene.world = bpy.data.worlds.new("world")
scene.world.color = (0.22, 0.25, 0.42)
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = 512
scene.render.filepath = out_png
bpy.ops.render.render(write_still=True)

depsgraph = bpy.context.evaluated_depsgraph_get()
triangles, meshes, top = 0, 0, 0.0
for obj in scene.objects:
    if obj.type == "MESH":
        data = obj.evaluated_get(depsgraph).to_mesh()
        data.calc_loop_triangles()
        triangles += len(data.loop_triangles)
        meshes += 1
        top = max(top, max((obj.matrix_world @ v.co).z for v in data.vertices))
assert top < 0.9, top   # the camera of the web app shows the model up to 0.89
print("CHARACTER", {"pivots": sorted(n for n in world_of if n != "camera_target"), "meshes": meshes, "triangles": triangles, "top": round(top, 3)})
