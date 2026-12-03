#!/usr/bin/env bash
# Builds the models that the page loads next to studio-room.glb: the props from the zips in assets/, the decor, the character
# of the studio and the mascot of the hero.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p public/models
gltf() { npx -y @gltf-transform/cli@4.5.1 "$@"; }
pack() {
  gltf resize "$1" "$work/resized.glb" --width 1024 --height 1024
  gltf webp "$work/resized.glb" "$work/textures.glb" --quality 85
  gltf meshopt "$work/textures.glb" "$2" --level high
}
unzip -q -o assets/NJ81-Kana.zip NJ81-Kana.glb -d "$work"
pack "$work/NJ81-Kana.glb" public/models/nj81-kana.glb
unzip -q -o assets/Pegboard-RITA-3D.zip pegboard-assembled.glb -d "$work"
blender -b --python scripts/blender/pegboard.py -- "$work/pegboard-assembled.glb" "$work/pegboard.glb" | grep '^pegboard:'
pack "$work/pegboard.glb" public/models/pegboard.glb
blender -b --factory-startup --python scripts/blender/decor.py -- "$work/decor.glb" | grep '^DECOR'
pack "$work/decor.glb" public/models/studio-decor.glb
# The character of the studio. CHARACTER names a fan model that scripts/blender/wuwa.py converts (assets/, CC BY 4.0: keep
# CHARACTER_CREDIT in src/components/profile-runtime.ts in step), or "avatar" for the model that scripts/blender/avatar.py draws.
character=${CHARACTER:-xiangli}
if [ "$character" = avatar ]; then
  blender -b --factory-startup --python scripts/blender/avatar.py -- "$work/character.glb" "$work/front.png" "$work/side.png" | grep '^CHARACTER'
else
  blender -b --factory-startup --python scripts/blender/wuwa.py -- "$character" "$work/character.glb" | grep '^CHARACTER'
fi
pack "$work/character.glb" public/models/character.glb
blender -b --factory-startup --python scripts/blender/miku.py -- "$work/miku.glb" "$work/miku.png" | grep '^CHARACTER'
pack "$work/miku.glb" public/models/miku.glb
