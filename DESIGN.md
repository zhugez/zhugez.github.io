---
colors:
  site-accent: "#738ee8"
  hud-dark: "#282828"
  hud-light: "#f4f4f4"
  hud-text: "#ffffff"
  hud-light-text: "#241f3a"
rounded:
  hud: 20px
components:
  studio-hud:
    backgroundColor: "{colors.hud-dark}"
    textColor: "{colors.hud-text}"
    rounded: "{rounded.hud}"
    height: 44px
  studio-hud-light:
    backgroundColor: "{colors.hud-light}"
    textColor: "{colors.hud-light-text}"
    rounded: "{rounded.hud}"
    height: 44px
---

# Studio 808

## Overview

This design applies only to the playable studio and its explorer. The portfolio around the studio uses its existing design.

The approved 808 reference supplies the room layout. The site controls the day and dusk finishes and the accent color. The room is live geometry, not a screenshot. Keep the sofa opposite the TV, the computer and piano at the back, and the two Adele LPs immediately above the cabinet to the right.

## Colors

A cobalt wall frames the workstation. A wine-red sofa sits on a honey oak floor, with dark walnut cabinets. The left wall is rose plaster; the record wall is warm sand. A warm, angled slot of light crosses the Adele rail and casts the shadows of the LPs. Day mode uses the lighter finish of each material. The acoustic absorbers use the active accent hue. The HUD uses neutral glass and borrows the site accent for focus and small indicators.

## Layout

The entrance moves from the garden to eye level under a timber ceiling. The harbor window spans the lounge and workstation. The site theme changes the skyline, reflections and light on the oak planks. The bridge, buildings and water are drawn locally in `src/components/room-harbor.ts`. The lamp shades and woven rug use canvas textures from `src/components/room-loft.ts`. No screenshot stands in for the room.

Three paper lanterns hang over the coffee table. The patterned rug marks the open aisle to the turntable. The amber light bars beside the records respond to the speakers and hold still when the visitor prefers reduced motion.

The explorer hides the ceiling so it does not block selection. On wide screens, the camera frames the three stations together. Zooming in brings the player to the center. Portrait screens start closer to the player.

## House

**Full house** opens a three-quarter view of the two-storey house. The glass front reveals the studio between timber screens. A red maple shades the koi pond, opposite the stairs. The upper lounge, arcade and tatami tea room open onto a terrace with a pergola and fire pit. In the **Game room**, press **E** or tap the prompt to start, then again after three seconds. Stop within 0.15 seconds of the target to win.

**Ground** and **Upstairs** remove the roof for each floor. Tap open floor or choose a room from **Go to…** to walk there. Routes between floors pass through the foot of the staircase. **Walk** returns to the character. The garden sign still leads to the mainland.

`scripts/blender/courtyard.py` builds the architecture in metres. Export to a temporary GLB, then run `npx -y @gltf-transform/cli@4.5.1 meshopt /tmp/courtyard.glb public/models/courtyard.glb --level high`. Keep the stair endpoints and furniture aligned with `src/components/house-layout.ts`. The skyline, garden water and lighting textures are drawn locally. The studio windows use different crops of the harbor panorama.

## Garden

The house stands on a floating island, like a diorama: a mottled lawn over layers of soil and rock, pines and round trees behind the room, a lily pond and a stepping-stone path at the open front, rocks along the rim, iron lanterns and fireflies. The night sky behind it has stars and a moon. Trees stay behind the room so the camera always sees it over the lawn. The island is visible at the start of the entrance and when walking outside. Day mode turns the sky blue with soft clouds and hides the fireflies and lantern glow.

## Components

Place the ivory **Walk around** button at the lower left of the preview. Use neutral frosted glass on the explorer HUD: navigation and help, seat and vinyl controls, prompts, cards, joystick, and recovery. The whole site shares one glass recipe, the `--glass-*` tokens in `global.css`. In-flow cards and links (`.glass`) are a faint tint over a 16px blur, so the aurora shows through. Floating surfaces (`.glass-strong`: the palette and theme buttons, the theme panel, the music panel, modals) and the studio HUD use the stronger `--glass-strong` fill, which keeps AA over artwork. Each pane is the site's own card, frosted: the `--card` colour at 78% (dusk) or 82% (daylight) over a 20px blur, inside a 1px rim drawn from the `--bd` indigo and brightest on top, with the same 18px radius and drop shadow as the page's music panel. Text uses `--t1` and `--t2`; small labels use JetBrains Mono capitals like the rest of the site. Controls are borderless 10px chips that take `--accent-soft` on hover; selected controls and the play button are `--accent` pills, with `--bg` ink in dusk and white ink in daylight, so they follow the visitor's accent hue. The fill alone gives AA text contrast over a white or black backdrop, so text needs no outline.

Nested controls are 14px glass chips with their own rim and top highlight, not their own blur. Primary and selected controls use white frosted pills with dark ink and no halo. Use Hanken Grotesk, lighter-weight titles, and muted secondary text with a tight, contrasting text halo against the moving scene. Use solid neutral panes without backdrop filtering or with reduced transparency, and Canvas/CanvasText in forced colors. Pressed controls change fill, never size, so hit targets stay 44px. A held piano key is also underlined. Reduced motion removes non-opacity transitions.

The **Walk around** button is available during assembly and skips directly to play. Reduced motion opens on the assembled room.

## Mainland combat

**Play RPG** opens the existing mainland at the island sign. **Walk around** still resumes the saved visit. The masked training dummy stands beside the trail and grants no XP. Drag to orbit the character. Hold J or the first action button for a three-hit chain. The last hit deals double damage. A held J key and a held attack button work independently; releasing one does not interrupt the other. Use K or **Dodge** just before a strike to earn a one-second counter window. The next J starts with the finisher. A nearby moth’s nameplate shows its remaining HP.

Use the same keys for every kit. The Journal shows the equipped moves; B opens the backpack. A change applies to the next action, not an in-flight spell, and never clears a slot's cooldown. K always dodges.

| Key | Taekwondo | Trường côn | Côn nhị khúc |
| --- | --- | --- | --- |
| J | Pulse kick | Orbit · slower, wider reach | Duet · faster, shorter reach |
| 1 | Gale Front Kick | Comet Path | Twin Echo |
| 2 · heals 1 HP on contact | Bloom Crescent | Grove Ring | Heart Sync |
| 3 | Spiral Roundhouse · 3 beats | Saturn Halo · 1 beat | Beat Ripple · 4 beats |
| R · shielded cast | Starfall Axe Kick | Solar Eclipse | Binary Stars |

The combat clock drives the pose, damage, sound cues and camera. Reduced motion keeps the camera steady and shows the reach of each attack. The Journal lists the moves. SFX toggles combat audio independently of the record player.

**Auto** checks frame pacing during play. It drops one tier after a slow sampling window and requires two good windows to raise quality. After a drop, it waits three windows before considering a raise. It thins distant plants and grass first, then reduces the pixel budget and switches off shadow maps. The 320 px limit is the last fallback, not the starting point for every slow device.

Auto targets 60 frames per second on desktop and 30 on handhelds or the lowest tiers. **Detail** requests the higher rate and native resolution up to 1.5×. **Eco** caps the long edge at 800 pixels and disables shadow maps. Reduced motion keeps the lower rate. Graphics recovery overrides the presets. These are rendering limits, not measured frame rates. Combat uses a fixed 30 Hz clock in all modes. Active combat refreshes shadows more often than movement or idle play. The water shader reflects the sky palette without rendering the scene again. Lower tiers use one ripple and the horizon color. Antialiasing stays fixed until the browser creates a new graphics context. The browser remembers the graphics preset and combat SFX setting independently of adventure progress. Keyboard users can cycle all three presets without leaving the control.

The mantle, masks, moths and swept effects are procedural meshes in `src/components/rpg/`. The original four clips in `public/media/rpg/` mix Earshot’s hit/drop, magic/cast, rise/breath, explosion/huge and note/wind_chime sounds (seed 71) with FFmpeg. The extra clips use step/stone, step/lawn, sword/draw (trimmed for the guardian and counters) and magic/cast (Bloom). The step cue follows the leg phase. Contact sounds pan relative to the camera.

## Profile and studio performance

The profile's aurora, fireflies, cursor and mascot yield their animation frames while the fullscreen studio covers them or the tab is hidden. The cursor also sleeps once its ring catches up to the pointer. These rules do not affect the studio's own rendering or the simulation clock.

The record set uses WebP for its six printed textures without reducing their dimensions. The main room keeps the existing geometry and printed labels, with six repeating floor/fabric maps limited to 768 px. The welcome clip contains only the short part the page plays. Together these three eager assets are 1,394,506 bytes smaller (7.79 MB to 6.39 MB before HTTP compression). Keep the asset budgets and animation scheduling checks in `scripts/check-profile-budget.mjs` current when changing them.

## After Hours portfolio

The landing is the editorial entrance to Studio 808. Keep the outlined Z, ink and lavender surfaces, and warm amber accents drawn from the actual room. Lead with the captured harbor view, then the real interactive room, the archive, the projects, and the maker. The primary **Enter 3D Studio** action enters Walk; **View room photo** and **Browse artworks** are separate, honest paths. Preserve the real readiness gate, all existing Studio controls and the independent RPG route. The hero still is a responsive WebP from the existing room renderer, not a replacement for the WebGL scene.
