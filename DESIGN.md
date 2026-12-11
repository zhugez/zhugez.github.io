---
colors:
  site-accent: "#738ee8"
  hud-dark: "#0a0f1f"
  hud-light: "#f4f3fc"
  hud-text: "#e8ebf5"
  hud-light-text: "#241f3a"
rounded:
  hud: 16px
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

A cobalt wall frames the workstation. A wine-red sofa sits on a honey oak floor, with dark walnut cabinets. The left wall is rose plaster; the record wall is warm sand. A warm, angled slot of light crosses the Adele rail and casts the shadows of the LPs. Day mode uses the lighter finish of each material. The acoustic absorbers use the active accent hue. The HUD uses the site tokens.

## Layout

Use a flat plank floor with an open approach to the record player. The preview looks down into the room from the open front corner, with the roof lifted away like an architectural model. Sixteen stepped fins mark the workstation. The sofa stays light against the darker planks and cabinet fronts. The explorer uses an elevated view and hides the ceiling so it does not block selection.

## Garden

The studio stands on a floating island, like a diorama: a mottled lawn over layers of soil and rock, pines and round trees behind the room, a lily pond and a stepping-stone path at the open front, rocks along the rim, iron lanterns and fireflies. The night sky behind it has stars and a moon. Trees stay behind the room so the camera always sees it over the lawn. The preview camera frames the whole island. Day mode turns the sky blue with soft clouds and hides the fireflies and lantern glow.

## Components

Use liquid glass on every explorer HUD surface, from **Walk around** and the top controls to the seat and vinyl HUDs, prompts, cards, joystick, and recovery dialog. The room stays visible through a 14px backdrop blur at 155% saturation. The site’s `--panel` tint is 64% opaque at dusk and 74% in daylight; backdrop brightness and a soft text halo preserve contrast. A thin lit rim, a soft top reflection, a faint accent glow, and layered shadows give the glass depth. Nested buttons and piano keys pick up the same tint without adding a second blur. Use solid themed surfaces without backdrop filtering or with reduced transparency, and Canvas/CanvasText in forced colors. Pressed controls change fill, never size, so hit targets stay 44px. A held piano key is also underlined. Reduced motion removes non-opacity transitions.

The **Walk around** button is available during assembly and skips directly to play. Reduced motion opens on the assembled room.
