# Studio character sources

`public/models/character.glb` is built by `scripts/blender/character.py` and packed by `scripts/prepare-props.sh`. The design follows the developer reference in `assets/avatar/`: dark hair, an open dark hoodie, a pale tee, jeans, sneakers and developer accessories. Wuthering Waves supplies visual direction only. The build imports no Wuthering Waves model or texture.

## Base model

- Source file: `HairSample_Male.vrm`, the VRoid Studio male hair sample published by pixiv.
- Publisher license page: https://vroid.pixiv.help/hc/en-us/articles/4402614652569
- SHA-256: `7aeca142dabbc26ba0f5b9c998c8f3cb6df341287d67788427ac837223785a3f`. The generator rejects other source bytes.
- Embedded VRM metadata: title `HairSample_Male`, license `CC0`, allowed users `Everyone`, commercial use `Allow`.
- The official help page distinguishes this CC0 sample from samples with other terms. Direct access was challenged during review. The embedded metadata was inspected locally, and a grounded search returned the official CC0 designation.

The exported face, body/clothing and hair derive from this sample. The generator changes geometry, proportions, pose, skin weights, normals and colors. It replaces the original rig with the ten joints used by the studio, plus their root. It exports no animation clips.

The eleven derived source images are `face_brow`, `eye_iris`, `shine_eye`, `eye_white`, `skin_face`, `face_line`, `skin_body`, `hoodie`, `jeans`, `sneakers` and `hair`. Each is read from the sample, then resized, tinted or recolored as specified in the generator.

## Original additions

The generator creates the laptop, geometric/code sticker artwork, pendant, code mark, chain and wristband. `laptop_lid_stickers` is the twelfth embedded image and contains only procedural artwork. The build does not read `laptop-lid.png`.

## Export and validation

Only `face`, `figure`, `hair`, `laptop`, `pendant_chain`, `code_pendant`, `pendant_mark`, `developer_wristband` and the rig may be exported. Images are embedded. The packed model uses WebP, meshopt compression and mesh quantization.

Run `scripts/blender/check_character.py` through Blender on the exported GLB. For the packed model, decode meshopt first for Blender import, without changing scene geometry. The validator checks mesh/bone names, hierarchy, rest axes, weights, poses, tee bounds, pendant clearance and hand-to-laptop contact. The laptop inner face is fitted to skin vertices that follow `elbow_r`, with a 1 mm gap before packing. Blender may create an `Icosphere` bone display helper on import. The validator proves that it is not an exported node before removing it from its scratch scene.

Material review confirmed one image node per facial alpha material. Color and Alpha share that node, with iris Alpha routed through Round for MASK. Blender 5.2 emits a sampler warning because its exporter counts both socket references without deduplicating their shared image node. The exported model has one linear/mipmap repeat sampler. The runtime preserves blending, alpha tests, opacity, depth writes and material sides when converting to toon shading.
