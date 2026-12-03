"""A small painter for the textures that the model scripts draw. A shape is a signed distance on a canvas in millimetres
(x to the right, y up, the origin in the middle), so every edge is antialiased and a layer can ask for a soft edge."""
import os
import tempfile

import bpy
import numpy as np

_folder = tempfile.mkdtemp()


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
    """A stroke along y = height(x), from x0 to x1."""
    parts = []
    for i in range(steps):
        a, b = x0 + (x1 - x0) * i / steps, x0 + (x1 - x0) * (i + 1) / steps
        parts.append(stroke(a, height(a), b, height(b), r0 + (r1 - r0) * i / steps, r0 + (r1 - r0) * (i + 1) / steps))
    return lambda x, y: np.minimum.reduce([part(x, y) for part in parts])


def both(*shapes):
    return lambda x, y: np.maximum.reduce([shape(x, y) for shape in shapes])


def rgb(hex_color):
    return np.array([int(hex_color[i:i + 2], 16) / 255 for i in (0, 2, 4)])


def image(name, rows, alpha=True):
    """Make a Blender image from RGBA rows. Row 0 is the bottom of the picture, where v = 0."""
    height, width = rows.shape[:2]
    picture = bpy.data.images.new(name, width, height, alpha=alpha)
    picture.pixels.foreach_set(rows.astype(np.float32).ravel())
    picture.filepath_raw = os.path.join(_folder, name + ".png")
    picture.file_format = "PNG"
    picture.save()
    return picture


def paint(name, width, height, width_mm, layers):
    """Paint layers in order. A layer is (shape, fill, opacity) or (shape, fill, opacity, edge): fill is a hex colour or a
    function of (x, y) that returns colours, and edge is the width of a soft edge in mm."""
    px = width_mm / width
    xs = (np.arange(width) + 0.5) * px - width_mm / 2
    ys = (height / 2 - (np.arange(height) + 0.5)) * px
    gx, gy = np.meshgrid(xs, ys)
    color = np.zeros((height, width, 3))
    alpha = np.zeros((height, width))
    for layer in layers:
        shape, fill, opacity = layer[:3]
        soft = layer[3] if len(layer) > 3 else px
        cover = np.clip(0.5 - shape(gx, gy) / soft, 0, 1)
        cover = cover * cover * (3 - 2 * cover) * opacity
        tint = fill(gx, gy) if callable(fill) else np.broadcast_to(rgb(fill), color.shape)
        total = cover + alpha * (1 - cover)
        color = (tint * cover[..., None] + color * (alpha * (1 - cover))[..., None]) / np.maximum(total, 1e-6)[..., None]
        alpha = total
    color[alpha <= 0] = color[alpha > 0].mean(axis=0)  # no dark fringe where the texture is filtered
    return image(name, np.dstack([color, alpha])[::-1])


def hair(name, base, light, ring=0.22, glow=0.6):
    """Hair as cel animation draws it. u runs across a lock; v runs down the head: a dark crown, a broken ring of light
    at v = ring, lighter tips. The meshes map v to the height of each vertex, so the ring is level around the head."""
    width, height = 64, 256
    column = np.random.default_rng(5).normal(0, 1, width)
    column = np.convolve(np.r_[column, column], np.ones(3) / 3, "same")[:width]
    v = (np.arange(height) + 0.5) / height
    grid_v, grid_c = np.meshgrid(v, column, indexing="ij")
    band = np.exp(-(((grid_v - ring - 0.03 * grid_c) / 0.04) ** 2))
    value = 0.8 + 0.12 * grid_c - 0.2 * (1 - sstep(0.0, ring * 0.64, grid_v)) + 0.55 * sstep(0.6, 1.0, grid_v)
    color = np.clip(rgb(base)[None, None, :] * value[..., None] + rgb(light)[None, None, :] * (glow * band)[..., None], 0, 1)
    return image(name, np.dstack([color, np.ones((height, width))]), alpha=False)
