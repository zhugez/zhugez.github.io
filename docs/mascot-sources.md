# Encore mascot

The user supplied `assets/encorenew1_1_wuthering_waves.glb` for the site mascot. The studio developer avatar remains separate.

The supplied file reports these values in its embedded asset metadata:

- Title: Encore(new)1_1 wuthering waves
- Author: ilyakardailskiy
- Author page: https://sketchfab.com/ilyakardailskiy
- Source: https://sketchfab.com/3d-models/encorenew1-1-wuthering-waves-7bfa0d20d0bd4422a35d56cef71e9de6
- License: CC-BY-4.0, http://creativecommons.org/licenses/by/4.0/
- SHA-256: ef6cb3590976728dbb6a5d83cb73d7b3b0686529fb40fbeecc2182e6b61a912b

These are the supplied metadata, not an independent verification of rights to the underlying game character.

`scripts/blender/encore.py` preserves the source geometry and materials, scales the model, lowers the arms and adds a simple nine-joint mascot rig. The existing packing pipeline resizes textures to 1024 pixels, converts them to WebP and applies meshopt compression. The result is `public/models/encore.glb`. Blender exports per-mesh inverse-bind matrices, and mesh quantization retains distinct skins where those matrices differ. Each skin references the same nine joints. The asset check validates every skin and its inverse-bind accessor. The runtime retains the original material appearance and uses the existing idle, pointer, greeting and music interactions.

The fallback `public/media/mascot-3d.webp` is a render of the same adapted model. Regenerate both assets with `scripts/prepare-props.sh`. Poster conversion requires Python Pillow. Run `node scripts/check-mascot.mjs` to check the shipped rig and embedded textures.
