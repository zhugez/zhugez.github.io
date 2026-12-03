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
blender -b --factory-startup --python scripts/blender/character.py -- "$work/character.glb" | grep '^CHARACTER'
pack "$work/character.glb" public/models/character.glb
blender -b --factory-startup --python scripts/blender/encore.py -- "$work/encore.glb" | grep '^MASCOT'
pack "$work/encore.glb" public/models/encore.glb
blender -b --factory-startup --python scripts/blender/miku-poster.py -- "$work/encore.glb" "$work/encore.png"
python3 - "$work/encore.png" public/media/mascot-3d.webp <<'PY'
import sys
from PIL import Image
Image.open(sys.argv[1]).save(sys.argv[2], quality=90)
PY
