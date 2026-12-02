# Strips the desk clamps from the pegboard set: in the room the board hangs on the wall.
# Usage: blender -b --python scripts/blender/pegboard.py -- <in.glb> <out.glb>
import sys
import bpy

source, target = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=source)
clamps = [o for o in bpy.data.objects if o.name.startswith('clamp')]
assert clamps, 'no clamp nodes: the set has changed, check the names'
for o in clamps:
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.export_scene.gltf(filepath=target, export_format='GLB', export_apply=False)
triangles = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
print(f'pegboard: removed {len(clamps)} clamps, {len(bpy.data.objects)} nodes, {triangles} triangles')
