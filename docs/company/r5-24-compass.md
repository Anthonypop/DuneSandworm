# R5-24 Compass teach-back

Scope: pristine `src/core/camera.js` plus controller facing in
`~/workspace/snowflow-reference/src/character/controller.js`, read against
broken `src/game/compass.js` in `~/workspace/DuneSandworm-broken` and prior
maps `24-compass.md` and `r2-24-compass.md`. Study note only. No code changed.
The compass file in the current tree is byte-identical to the broken tree copy.

## The one convention everything shares

Camera yaw and character facing use the same angle convention. That single
fact is why the compass math is three lines long.

```
angle a (radians, yaw or facing)
forward on XZ = (sin a, cos a)
right   on XZ = (cos a, -sin a)

a = 0       forward +Z   labelled N
a = +PI / 2 forward +X   labelled E
a = PI      forward -Z   labelled S
a = -PI / 2 forward -X   labelled W
```

Bearings grow clockwise seen from above. Zero points along +Z, and a quarter
turn of growth points along +X. North is +Z by design, chosen in map 24
because facing 0 already points that way. Rotating North to -Z would mean
adding PI to every label bearing and to the marker relative bearing, in one
place each. Nothing else changes.

## Pristine camera heading

`CameraRig` starts at yaw 2.4 rad (about 137 degrees) and pitch 0.17. Mouse
look adds `input.lookX` straight into yaw each frame, with no clamp and no
wrap. Yaw accumulates without bound over a long session, and every consumer
must tolerate that. The compass does, via modulo wrapping described below.

Basis rebuilt every frame and republished as `rig.forward`, `rig.right`,
`rig.up`, so spells aim with the same convention the compass reads:

```
cp    = cos(pitch)
fwd   = (sin(yaw) * cp, -sin(pitch), cos(yaw) * cp)
right = (cos(yaw), 0, -sin(yaw))
up    = normalize(cross(right, fwd))
eye   = pivot - fwd * distance + right * shoulder + up * 0.22
cam.rotation.set(pitch, yaw, roll)
```

Pitch only scales the horizontal part of fwd by `cos(pitch)` and adds the
vertical part. Pitch is clamped to -0.62..1.05, well inside plus/minus PI/2,
so `cos(pitch)` stays positive and the horizontal heading of fwd always
equals yaw exactly. Looking down never rotates the compass heading. That is
the property a heading strip depends on.

For movement the rig publishes the flat pair, pitch removed:

```
getFlatForward: (sin(yaw), 0, cos(yaw))
getFlatRight:   (cos(yaw), 0, -sin(yaw))
```

## Pristine controller facing

`CharacterController.facing` starts at 0, yaw in radians, same convention:

- Walk: wish velocity is camera-relative, built from the flat rig basis.
  Desired facing is `want = Math.atan2(_wish.x, _wish.z)`, then
  `facing = angleDamp(facing, want, 11, h)`. Note the argument order:
  `atan2(x, z)`, swapped against the textbook `atan2(y, x)`, because the
  angle is measured from the +Z axis toward +X. This swap is the whole
  bearing formula. Getting it backwards mirrors East and North.
- Surf: `facing += steer * SURF_TURN * h`, where steer blends A/D input with
  `angleDelta(facing, rig.yaw) * 1.25`. Facing chases camera yaw through the
  shortest arc, so the worm gradually turns toward where the camera looks.
  Facing accumulates without bound here too.
- Thrust and grip use forward `(sin(facing), cos(facing))` and right
  `(cos(facing), -sin(facing))`, identical in form to the camera pair.
- `angleDelta(a, b)` wraps `b - a` into [-PI, PI] by adding or subtracting
  TAU. `angleDamp` eases along that shortest arc. The compass `wrapPi` is
  the same idea written with modulo, and it accepts arbitrarily large input
  because the modulo runs first.

## Bearing math, teach-back

Target bearing, from rider to objective at offset `(dx, dz)`:

```js
const targetBearing = Math.atan2(dx, dz);   // same swap as controller want
const targetDistance = Math.hypot(dx, dz);
compass.update(controller.facing, targetBearing, targetDistance);
```

Worked cases, facing North (0): target due +Z gives `atan2(0, +d)` = 0,
centred. Target due +X gives `atan2(+d, 0)` = +PI/2, East, right edge.
Target due -X gives -PI/2, West, left edge. Target due -Z gives PI, dead
astern. A target to the rider right always yields a positive relative
bearing and sits right of centre. Objectives already computes exactly this:
`nearestBearing = Math.atan2(dx, dz)` in broken `objectives.js`, and main
passes `compass.update(character.facing, objectives.nearestBearing,
objectives.nearestDistance)`. The wiring in the broken tree is correct.

Inside `update(facing, targetBearing, targetDistance)`:

```
rel       = wrapPi(targetBearing - facing)      // -PI..PI, + is right
half      = width / 2
pxPerRad  = half / (PI / 2)                     // strip shows +-90 degrees
x         = clamp(half + rel * pxPerRad, 16, width - 16)
behind    = abs(rel) > PI / 2
headingDeg = round(((facing mod TAU) + TAU) mod TAU * 180 / PI) mod 360
```

- Every label and tick uses the same `rel = wrapPi(bearing - facing)` and
  the same x formula. Labels sit at multiples of PI/4 (N 0, NE PI/4, E PI/2,
  through NW 7PI/4). Minor ticks sit every PI/12 (15 degrees, 24 of them),
  taller on the 45 degree points. W is stored as 3PI/2 and still lands
  correctly against a facing of -PI/2, because wrapPi collapses the
  difference. Turning right grows facing, so every rel shrinks and the strip
  slides left under the fixed centre caret. That direction feels right in
  play: headings pass right to left as you turn toward them.
- Wrap across North is free. Facing just west of North (-0.1) with a target
  just east of North (+0.1) gives rel +0.2, near centre, never a jump to the
  far edge. The heading readout shows `N 354°` style values through the
  double modulo, and the nearest point comes from `round(deg / 45) mod 8`.
- Ticks hide beyond `HALF_FOV + 0.04` rad and fade over the last 0.26 rad.
  Labels swell up to 22 percent within 0.3 rad of centre.
- Behind targets (`abs(rel)` past 90 degrees) pin to the nearest edge at
  16 px padding, turn hollow, dim to 0.75 opacity, and gain an arrow whose
  side is the sign of rel. The rider reads turn direction from the pin side.
  Exactly astern, rel is PI or -PI depending on wrap direction, so the pin
  side can flip frame to frame at the exact antipode. In practice facing
  noise settles it, and either turn direction is equally short there.
- Marker scale, halo, and pulse read proximity (`1 - distance / 320`,
  clamped) and alignment (`1 - abs(rel) / 0.14`, clamped, zero when behind).
  Distance text is metres, switching to one-decimal km at 1000 m.
- Null handling: non-finite targetBearing hides marker and label. Null
  distance keeps the marker and hides only the label. Non-finite facing
  skips the frame entirely, leaving the last good strip on screen.

## Facing versus camera yaw: the open design choice

The compass centres on `character.facing`, the worm nose. It does not centre
on `rig.yaw`, where the player is looking. In surf the two converge because
steer pulls facing toward rig.yaw, with lag. During free look they diverge
on purpose: orbit the camera sideways and the strip still reports where the
worm will travel, and the spice marker still says which way to steer. That
matches map 24 intent and the steering job. The cost: a bloom centred on
screen can sit off-centre on the strip while the camera is orbited. Step 9
should confirm this choice in play, with screenshots, before anyone rewires
the strip to rig.yaw. Swapping the input is one argument in main; the module
itself does not care which yaw it receives, since both share the convention.

One spawn mismatch to check at the same time: pristine camera yaw starts at
2.4 rad while facing starts at 0, so a fresh compass reads N 000 while the
view looks toward about 137 degrees, between SE and S. If the Dune spawn
keeps both defaults, seed one from the other at boot so the first frame
agrees with itself.

## Black-scene verdict: compass is innocent

The compass cannot black out the scene, for structural reasons:

- Pure DOM. It creates divs and a style node, appends to body, fixed at top
  centre, z-index 40, `pointer-events: none`. No canvas, no WebGL, no
  Babylon import, no writes to camera, scene, or any render state. The
  worst visual fault available to it is a strip in the wrong place.
- Guarded inputs. Constructor paints `update(0, null, null)`. Update returns
  early on missing root, non-finite facing, or zero measured width. Target
  bearing and distance pass `Number.isFinite` checks before use. A NaN
  facing freezes the strip at its last good state. It throws nothing.
- The known black-scene chain (title gate dt 0, NaN lean, NaN roll,
  NaN `cam.rotation.z`, NaN view matrix) never touches facing. Walk facing
  comes from `atan2` of wish velocity, surf facing from steer and
  `angleDelta(facing, rig.yaw)`, and rig.yaw only ever accumulates finite
  mouse deltas. So during the black frame the compass kept sliding
  correctly over a dead picture. A live compass plus a black scene is
  positive evidence the fault sits downstream in camera or render, which is
  exactly where R3-08 and R5-10 found it. Keep the compass visible during
  debugging for that reason; it is a free liveness probe for the frame loop
  and for facing sanity.
- Residual risks are cosmetic only, carried from maps 24 and r2-24:
  legibility over bright noon sand (ink wash at 0.58 alpha plus layered
  shadows is the current guard, still unverified on screen), heading readout
  clearing the HUD message line, and the distance pill touching the strip
  edge on narrow phones. Round 2 glow was verified by fake DOM harness only;
  headless screenshots produced no PNG, so the look itself remains
  unverified.

## Step 9 plan

Goal: compass back in the rebuilt game, math unchanged, verified on screen.

1. Port `src/game/compass.js` as-is. It is already identical in both trees,
   API frozen: `new Compass(parent?)`, `update(facing, targetBearing,
   targetDistance)`, `setVisible(visible)`, `destroy()`, `root`. No edits
   needed for the port. Any styling change waits until after the ride gate
   screenshot.
2. Wire in main after objectives update, once per frame:
   `compass.update(character.facing, objectives.nearestBearing,
   objectives.nearestDistance)`. Construct once after boot. Call
   `setVisible(false)` while title or boot screens are up, true on start.
   Confirm objectives publishes a null or NaN bearing when no bloom is
   active, since its field initialises to 0 and a stale 0 would pin a false
   marker due North.
3. Seed spawn agreement: set initial facing and rig.yaw to the same heading,
   or accept and document the offset. Verify the heading readout against
   the visible horizon direction in the first screenshot.
4. Decide facing versus rig.yaw with evidence: ride straight, orbit camera
   90 degrees, screenshot. Marker behaviour under orbit is the deciding
   frame. Default stays facing unless the screenshot reads as wrong.
5. Logic checks, rerun the round 1 and round 2 fake DOM cases against the
   ported file: N centred and E at right edge facing 0, S hidden, east
   target pinned right with distance label, ahead target centred, behind
   left and right pinning with hollow fill and arrow side, wrap across
   North near centre, heading `N 354°`, km formatting, null target and null
   distance hiding, `setVisible` both ways, `destroy` detaching, NaN facing
   freezing without throwing. `node --check` clean.
6. Screen checks with player POV screenshots, viewed before calling it
   done: spawn heading agreement, turn right and confirm labels slide left,
   steer onto the marker and confirm alignment flare near centre, target
   astern pinning with arrow, bright noon sand legibility, HUD overlap at
   desktop and narrow phone widths, resize keeping the marker centred.
7. Acceptance: strip tracks facing with no lag beyond the frame, marker
   reaches centre exactly when the worm nose points at the bloom, behind
   pinning reads at a glance, title screen shows no strip, and a forced NaN
   facing in console freezes the strip while the scene keeps rendering.
