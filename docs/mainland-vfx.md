# Mainland combat artwork

The fight uses crisp silhouettes, brief local flashes, and a marked decision
point instead of moving the camera or flashing the whole screen.

- Taekwondo: compact straight punches, a rising front-kick blade, jade petals
  for Bloom, three separate pink roundhouse slices without a full-body spin and a descending Starfall with an amber
  floor ring. Each contact in a multi-hit move has its own stroke.
- Staff: long violet-gold orbits. Nunchaku: two crossing violet-cyan waves.
- Enemy windup: stationary, bracketed red floor mark with an inward timer.
- Contacts: distinct hits, damage, guard, dodge and enemy fade marks. Confirmed
  hits also keep the existing damage labels and valid combo keys.

The ribbon pass uses 14 strips at most (672 triangles before mobile reduction),
with a quarter-sized lean index. Contacts share one bounded nine-instance draw
(including the held guard), render nothing when empty, and fetch no assets.
Reduced motion keeps readable outlines and damage/guard cues, but drops the
dodge and fade streaks, expanding floor pulse and camera movement.
