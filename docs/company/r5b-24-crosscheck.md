# R5B-24 Cross-check: HUD note r5-18, bearing display

Scope: read-only cross-check by Employee 24 (compass) of the bearing display
claims in `r5-18-hud.md`, against the current tree: `src/game/hud.js`,
`src/game/compass.js`, `src/game/objectives.js`, `src/main.js`,
`src/character/controller.js`, `src/core/camera.js`, `index.html`, plus
`r5-24-compass.md`. Only this note was written. No code edited.

## Verdict

r5-18 is accurate on every bearing claim it makes, and its Step 3.4 wiring
line matches the shipped call exactly. The bearing display itself lives
outside the HUD, and r5-18 never says so in plain words. That boundary,
plus three geometry details it omits, are the findings. The centre
collision it flags is real and slightly worse than described: all three
compass rows overlap the timer, and the recommended timer move clears the
distance pill by only about 3 px before safe-area insets enter the picture.

## Boundary: the HUD shows no bearing

`hud.update(state)` reads `speedKmh`, `spice`, `spiceGoal`, `timeLeft`,
`muted`, and an optional ability signal. It takes no facing, no bearing,
and no distance. Every bearing element sits in `src/game/compass.js` under
its own fixed root: heading readout, sliding labels and ticks, spice
marker, distance pill. r5-18 treats the compass as a separate sheet and a
separate sub-step (3.4), which is the right structure. Anyone scoping
Step 3 from r5-18 alone should still hear it plainly: shipping 3.1 to 3.3
gives a HUD with zero bearing display, and the bearing arrives only with
3.4.

## Claims verified against code

| r5-18 claim | Check | Result |
|---|---|---|
| Compass root z 40, pointer-events none, width `min(460px, 74vw)`, top centre | compass.js root inline style | Exact |
| HUD root z 40, compass constructed after HUD at main.js:218-219, so compass paints over the timer | main.js lines 218 and 219, equal z-index, later sibling wins | Exact |
| `hud.update` line 370, `compass.update` line 377, `scene.render()` near line 396 | main.js lines 370, 377, 396 | Exact |
| Compass reads `character.facing` plus objective bearing and distance, zero GPU readback | main.js:377 passes `character.facing`, `objectives.nearestBearing`, `objectives.nearestDistance`; all CPU values written before the render call | Exact |
| Step 3.4 wiring line | Identical to main.js:377, argument order matches `update(facing, targetBearing, targetDistance)` | Exact |
| Behind target gate: hollow edge marker | compass.js pins past 90 degrees to 16 px padding, hollow fill, 0.75 opacity, plus a turn arrow and the distance pill pinned at the same x | True, gate understates it |
| Strip widened to 460 px in round 2, overlap flagged unchecked in the prior compass map | Width confirmed in code; overlap confirmed by geometry below | Exact |

## Bearing convention agreement

r5-18 never states the convention, so this cross-check confirms the three
modules agree before Step 3.4 copies the wiring:

- Controller forward is `(sin(facing), cos(facing))` in XZ, facing 0 along
  +Z (controller.js). `character` in main.js is the CharacterController
  (main.js:167), so `character.facing` is that yaw.
- Objectives computes `nearestBearing = Math.atan2(dx, dz)` in
  `_updateNearest`, the swapped argument order that measures from +Z
  toward +X. Same convention, confirmed in code and in the objectives
  header comment.
- Compass labels put N at 0, E at PI/2, S at PI, W at 3PI/2, and every
  label, tick, and marker uses `rel = wrapPi(bearing - facing)` with
  positive rel to the right of centre.

Recomputed at strip width 460 px (half 230 px, 146.4 px per radian,
2.56 px per degree), facing North:

| Target offset | Bearing | Relative | Marker x | State |
|---|---|---|---|---|
| Ahead, +Z | 0 deg | 0 deg | 230.0 | Centred, solid |
| Right, +X | 90 deg | +90 deg | 444.0 | Edge clamp, still solid, no arrow |
| Left, -X | -90 deg | -90 deg | 16.0 | Edge clamp, still solid, no arrow |
| Astern, -Z | 180 deg | +180 deg | 444.0 | Pinned right, hollow, arrow right |
| Diagonal NE | 45 deg | +45 deg | 345.0 | Right of centre, solid |
| Just east of North, facing just west of North | +5.7 deg | +11.5 deg | 259.3 | Near centre, wrap clean |

Heading readout recomputes clean too: facing 0, PI/2, PI, -PI/2 read
000, 090, 180, 270; facing -0.1 rad reads 354; facing 359.6 degrees
rounds through the modulo to 000. Labels and readout cannot disagree,
since both derive from the same facing through the same wrap.

One edge worth knowing: behind is strict, `abs(rel) > PI/2`. A target at
exactly 90 degrees sits clamped at the edge looking solid with no arrow.
One degree further and it turns hollow with the arrow. The visual jump is
small because the position barely moves.

## Geometry recomputed

Desktop, safe-area inset zero:

- Compass heading: root top 10 px, heading font 11 px at line-height 1,
  so 10 to 21 px. r5-18 says 10 to 21. Exact.
- Compass strip: padding-top 20 px plus strip height 48 px, so 30 to
  78 px. r5-18 says 30 to 78. Exact.
- Distance pill: top 74 px inside the root, so 84 px on screen, height
  about 17 px with padding and border, so 84 to about 101 px. r5-18 says
  near 84. Exact for the top edge.
- HUD timer: top 18 px, min-width 118 px plus 28 px padding and borders,
  so at least 148 px wide, centred. Height works out near 77 px from
  padding, label, 34 px value at line-height 1.08, and rule, so 18 to
  about 95 px. r5-18 says roughly 76 px tall from 18 px. Exact enough.

Overlap, stated fully: the heading row clips the timer top edge by about
3 px, the strip covers the timer body from 30 to 78 px, and the distance
pill covers 84 to 95 px of the timer bottom. Horizontally the 148 px
timer sits fully inside the 460 px compass width. The strip background is
translucent at 0.58 alpha in the middle band, so the timer ghosts through
exactly as r5-18 says, and the heading text and pill digits paint over it
at full strength.

## Gaps and corrections

1. **Safe-area inset omitted.** The compass root top is
   `calc(10px + env(safe-area-inset-top, 0px))` and index.html sets
   `viewport-fit=cover`, so the inset is real on notched phones. The HUD
   has no safe-area handling anywhere. On such a phone the whole compass
   shifts down by the inset while the timer stays at 18 px, deepening the
   overlap. The r5-18 fix, timer `top: 104px`, clears the pill bottom
   (about 101 px) by roughly 3 px at inset zero, and fails again once the
   inset pushes the pill past 104 px. A durable fix carries the inset on
   the timer side too, for example `top: calc(104px +
   env(safe-area-inset-top, 0px))`, or moves the compass instead.
2. **Mobile geometry omitted.** At viewport width 720 px and under, the
   HUD timer moves to top 10 px with a 24 px value, height near 67 px, so
   10 to about 77 px. The compass has no media query and keeps its desktop
   rows, width `74vw`. The strip then covers nearly the whole timer, and
   the pill at 84 px clears below it. The collision verdict holds on
   mobile; the numbers in r5-18 are desktop only.
3. **Spawn heading mismatch not mentioned.** Camera yaw starts at 2.4 rad
   (camera.js:79, about 138 degrees) while facing starts at 0, so a fresh
   compass reads N 000 while the view looks between SE and S. r5-24 flags
   this; r5-18 is silent. Step 3.4 screenshots will show it on the first
   frame unless spawn headings get seeded together.
4. **Bearing display is live on the title screen.** r5-18 correctly notes
   nothing calls `setVisible(false)` before the first click. The bearing
   consequence: `compass.update` runs every frame from loop start, and
   `objectives.update` runs with dt 0 before start, which still scatters
   the first blooms and fills `nearestBearing`. So the title screen shows
   a live strip, heading N 000, marker near centre toward the first bloom.
   The Step 3.4 gate should check title state explicitly, matching the
   show-on-start gating r5-18 already recommends.
5. **No null bearing ever arrives.** Objectives initialises
   `nearestBearing` to 0 and `nearestDistance` to Infinity, and
   `_updateNearest` always finds one of the five blooms, in every state
   including won and timeup. The compass null handling therefore never
   fires from this wiring. In the current loop order this is safe, since
   objectives updates at main.js:359 before compass at 377, so the first
   compass frame already holds a real bearing. In a rebuild that wires
   compass before the first objectives update, the marker would show due
   North with no distance pill, a false reading. Keep the loop order, or
   pass null until the first objectives update has run.

## Recommendation

Accept r5-18 as written for the HUD sheet and the Step 3 sequence. Before
3.4 ships, decide the centre collision with the safe-area term included,
seed spawn facing and camera yaw to one heading, and add two gate frames
to the r5-18 list: title screen with no strip visible, and a notched-phone
width shot showing heading, strip, pill, and timer with zero overlap.
Syntax check on hud.js and compass.js passes clean. Visual proof still
needs player POV screenshots on a GPU machine, same as r5-18 states.
