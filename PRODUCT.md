# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

ZhugeZ portfolio visitors can explore the music studio from the same website.

## Product Purpose

The studio is a playable 3D model, not a video or a gallery image. Visitors can inspect the room and use the equipment in it.

## Capabilities and Constraints

- Keep the portfolio outside the studio unchanged.
- Rebuild the room's visual design rather than adjust the existing colors.
- Keep ZhugeZ’s loading screen until the portfolio and assembled Studio are ready to interact with. Allow early entry or safe fallback on failure; never wait on music or Mainland.
- Keep the assembly animation as a replay and the option to enter without waiting for it.
- Preserve walking, object selection, TV, piano, computer, and vinyl playback.
- Keep a clear route to the record player and wall-mounted records. Place the sofa opposite the TV.
- Support keyboard and touch controls. Show the assembled room when reduced motion is active.
- Review changes in a local preview before any public release.

## Evidence on Hand

`src/components/Profile.svelte` hosts the studio. `src/components/room.ts` drives the interactive scene. The source generator in `scripts/blender/studio_shell.py` and the models in `public/models/` provide the starting assets.

## Direction contract

**THESIS:** Build a room organized like an 808: three distinct stations share one clear aisle. Remove the stepped display plinth and luminous perimeter.

**OWN-WORLD:** Cobalt workstation wall, wine-red sofa, honey oak floor, and a warm slot light on the record rail. Switch finish brightness with the site theme. HUD surfaces use the site tokens. Acoustic absorbers take the site accent. Keep the tone of screens, album covers, and posters intact.

**STORY:** Enter at the open end. Cross the aisle to select an LP, or turn toward the sofa and the workstation. Keep the existing controls and assembly sequence.

**FIRST VIEWPORT:** Use the approved `.impeccable/mocks/decision/rebuild-808.png` as the composition reference. The sofa and TV face each other on the left, piano and computer sit at the back, and the LP rail sits over the cabinet on the right. Keep **Walk around** as a live control. Render the room itself with geometry.

**FORM:** Studio nhịp 808, selected challenger (Drum Machine Step Row), seed:dd60395ae6fd5452.

**FINISH:** unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
