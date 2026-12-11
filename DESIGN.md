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

Use a flat plank floor with an open approach to the record player. The preview looks down into the room from the open front corner, with the roof lifted away like an architectural model. Sixteen stepped fins mark the workstation. The sofa stays light against the darker planks and cabinet fronts. The explorer uses an elevated view and hides the ceiling so it does not block selection.

## Garden

The studio stands on a floating island, like a diorama: a mottled lawn over layers of soil and rock, pines and round trees behind the room, a lily pond and a stepping-stone path at the open front, rocks along the rim, iron lanterns and fireflies. The night sky behind it has stars and a moon. Trees stay behind the room so the camera always sees it over the lawn. The preview camera frames the whole island. Day mode turns the sky blue with soft clouds and hides the fireflies and lantern glow.

## Components

Use neutral frosted glass on the explorer HUD: **Walk around**, navigation and help, seat and vinyl controls, prompts, cards, joystick, and recovery. A 30px blur leaves the scene readable as shapes. Dusk is smoked glass: a 56% charcoal fill over the backdrop at 68% brightness and 150% saturation. Daylight is pearl glass: a 72% near-white fill at 115% brightness. A 1px rim, brightest on the top and left edges, a faint top sheen and soft offset shadows give the 22px panes depth. Controls are borderless chips; selected controls are solid pills (white in dusk, ink in daylight). Text needs no outline, because the fill alone gives AA contrast over a white or black backdrop.

Nested controls are 14px glass chips with their own rim and top highlight, not their own blur. Primary and selected controls use white frosted pills with dark ink and no halo. Use Hanken Grotesk, lighter-weight titles, and muted secondary text with a tight, contrasting text halo against the moving scene. Use solid neutral panes without backdrop filtering or with reduced transparency, and Canvas/CanvasText in forced colors. Pressed controls change fill, never size, so hit targets stay 44px. A held piano key is also underlined. Reduced motion removes non-opacity transitions.

The **Walk around** button is available during assembly and skips directly to play. Reduced motion opens on the assembled room.
