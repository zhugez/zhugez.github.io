# Studio 808 link card

The 1200 × 630 JPEG at `public/media/studio-808-share.jpg` uses a capture of
the site's live 3D studio at `35be70a`, taken in its dusk theme from the
entrance. The 1400 × 735 capture is cropped to bring the workstation and
turntable forward, then finished with title text and a local contrast
gradient. The homepage does not render this asset.

## Refresh the image

1. Open the rebuilt studio in a wide viewport, let the geometry and materials
   finish loading, and capture the room without browser chrome or controls.
   Keep the cobalt workstation and LP rail visible, with room near the
   lower-left for the title. Capture at 1200 × 630 pixels or larger.
2. With Python 3, Pillow and the Space Grotesk Regular and Bold TTFs, run:

   ```sh
   python scripts/make-studio-share.py zhugez-studio-808-capture.jpg \
     --fonts-dir /path/to/space-grotesk --trim-left 200 --crop-y 0.52
   ```

   The trim and crop settings are for the original screenshot; omit or
   adjust them for a new composition. `--crop-y 0` biases the crop toward the
   top; `--crop-y 1` biases it toward the bottom. The title should also be
   readable in a 300 px wide preview.
3. If the room or its main objects change, update the image description in
   `src/routes/+page.svelte`. After building, check that the metadata is in
   the prerendered HTML and the JPEG is available in the deployment's
   `media/` directory.
