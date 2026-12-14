"""Compact the room's repeating floor and fabric maps without re-encoding its mesh.

Usage: python3 scripts/compact-room-textures.py source.glb target.glb
Requires Pillow with WebP support. Everything except six image payloads,
alignment and offsets stays byte-for-byte intact.
"""
from io import BytesIO
import json
from pathlib import Path
import struct
import sys

from PIL import Image

PREFIXES = ("Ground048_2K_", "2K-fabric_47_")
LIMIT = 768


def aligned(length):
    return (length + 3) & ~3


def compact(source):
    magic, version, length, json_length, json_type = struct.unpack_from("<4sIIII", source)
    if (magic, version, length, json_type) != (b"glTF", 2, len(source), 0x4E4F534A):
        raise ValueError("Expected a glTF 2.0 binary file")
    bin_length, bin_type = struct.unpack_from("<II", source, 20 + json_length)
    data = source[28 + json_length:]
    if bin_type != 0x004E4942 or len(data) != bin_length:
        raise ValueError("Expected one embedded binary chunk")
    model = json.loads(source[20:20 + json_length])
    buffers = model["buffers"]
    if "uri" in buffers[0] or aligned(buffers[0]["byteLength"]) != bin_length:
        raise ValueError("Expected buffer zero to be the embedded chunk")
    views = model["bufferViews"]
    replacements = {}
    targets = [
        image for image in model["images"] if image.get("name", "").startswith(PREFIXES)
    ]
    if len(targets) != 6:
        raise ValueError("Expected six floor/fabric texture maps")
    for image in targets:
        index = image["bufferView"]
        view = views[index]
        start, size = view.get("byteOffset", 0), view["byteLength"]
        if view["buffer"] != 0 or start % 4 or image["mimeType"] != "image/webp":
            raise ValueError("Expected four-byte aligned WebP payloads in buffer zero")
        with Image.open(BytesIO(data[start:start + size])) as original:
            if max(original.size) <= LIMIT:
                continue
            original.thumbnail((LIMIT, LIMIT), Image.Resampling.LANCZOS)
            out = BytesIO()
            original.save(out, "WEBP", quality=90, method=6)
        payload = out.getvalue()
        end = start + aligned(size)
        if len(payload) < size:
            replacements[index] = (start, end, payload)

    if not replacements:
        return source

    ordered = sorted(replacements.values())
    out_data = bytearray()
    shift_by_end = []
    end_previous = 0
    shift = 0
    for start, end, payload in ordered:
        if start < end_previous or end > len(data):
            raise ValueError("Overlapping or out-of-bounds replaced textures")
        out_data.extend(data[end_previous:start])
        out_data.extend(payload)
        padded = aligned(len(payload))
        out_data.extend(b"\x00" * (padded - len(payload)))
        shift += padded - (end - start)
        shift_by_end.append((end, shift))
        end_previous = end
    out_data.extend(data[end_previous:])

    def relocate(view, replacement=None):
        if view["buffer"] != 0:
            return
        offset, size = view.get("byteOffset", 0), view["byteLength"]
        extents = [
            start < offset + size and offset < end
            for start, end, _ in ordered
        ]
        if any(extents) and not (replacement and replacement[0] == offset and sum(extents) == 1):
            raise ValueError("Another buffer view overlaps a replaced texture")
        shift = next((amount for end, amount in reversed(shift_by_end) if end <= offset), 0)
        new_offset = offset + shift
        if "byteOffset" in view or new_offset:
            view["byteOffset"] = new_offset
        if replacement:
            view["byteLength"] = len(replacement[2])
        elif data[offset:offset + size] != out_data[new_offset:new_offset + size]:
            raise ValueError("Relocation changed a non-texture payload")

    for index, view in enumerate(views):
        ext = view.get("extensions", {}).get("EXT_meshopt_compression")
        if ext:
            relocate(ext)
        relocate(view, replacements.get(index))
    buffers[0]["byteLength"] += shift_by_end[-1][1]
    out_json = json.dumps(model, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    out_json += b" " * (aligned(len(out_json)) - len(out_json))
    return (
        struct.pack("<4sIIII", magic, version, 28 + len(out_json) + len(out_data), len(out_json), json_type)
        + out_json + struct.pack("<II", len(out_data), bin_type) + out_data
    )


if __name__ == "__main__":
    input_path, output_path = map(Path, sys.argv[1:])
    input_bytes = input_path.read_bytes()
    output = compact(input_bytes)
    output_path.write_bytes(output)
    print(f"{input_path.name}: {len(input_bytes):,} -> {len(output):,} bytes")
