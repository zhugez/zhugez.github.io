---
colors:
  graphite: "#29241f"
  linen: "#bda68c"
  fired-orange: "#a44d28"
  veneer: "#68442f"
  hud-dark: "#2a211d"
  hud-light: "#f6ebe1"
  hud-text: "#fff4e7"
  hud-light-text: "#221913"
  hud-accent: "#ffbb87"
rounded:
  hud: 12px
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

The approved reference is `.impeccable/mocks/decision/rebuild-808.png`. The room is live geometry, not a screenshot. Keep the sofa opposite the TV, the computer and piano at the back, and the two Adele LPs immediately above the cabinet to the right.

## Colors

Cream acoustic panels reflect warm light. Fired-orange absorbers mark the workstation and record wall. Graphite edges and smoked veneer frame those surfaces. The floor has no luminous perimeter.

## Layout

Use a flat plank floor with an open approach to the record player. The preview looks in from the entrance. The explorer uses an elevated view and hides the ceiling so it does not block selection.

## Components

Use liquid glass on the entry button, the explorer action bar, and the current activity HUD. When the vinyl HUD is visible, the seat HUD stays solid. A light edge and one soft highlight mark the glass. The tint keeps text legible over moving geometry. Without backdrop filtering, under reduced transparency, and in forced colors, keep a solid control surface.

The **Walk around** button is available during assembly and skips directly to play. Reduced motion opens on the assembled room.
