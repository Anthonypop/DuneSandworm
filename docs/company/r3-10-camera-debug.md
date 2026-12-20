# R3-10 Camera and controller debug audit

Scope: `src/core/camera.js`, `src/character/controller.js` and
`src/character/character.js` in DuneSandworm, diffed against
`~/workspace/snowflow-reference`, plus the wiring in `src/main.js`,
`src/terrain/heightfield.js`, `src/shaders/heightBake.fragment.wgsl` and
`src/worm/worm.js` needed to put numbers on the eye. Read only audit, no
code changed. Note that `src/main.js` was edited by another agent during
this audit (a `gameDt` gate appeared at 10:29 UTC); the camera and
controller files were stable at their 10:26 UTC versions.

Symptom under audit: black 3D scene, HUD live, speed reading 94.

## Verdict

The camera and controller geometry does not explain a sustained black
frame. At spawn and at cruise the eye sits roughly 6 to 7 m above the
sand, about 11 m clear of the worm hide at spawn and about 7 m clear at
cruise, looking down 13.8 degrees with the same pitch sign convention as
the reference. The ground lift system is intact, injected before the run
loop, and only has to work on steep slip faces, where it can lag for a
tenth of a second but cannot hold the eye underground. Even if the eye
did go under the terrain, the terrain material culls back faces, so the
view from below would show sky and clear colour through the culled
surface, not a black frame. A full black frame with a live HUD points
at shading, post or exposure, not at where the eye is.

## What 94 on the HUD means

HUD speed is `character.speed * 3.6` (`src/main.js`). 94 km/h is
26.1 m/s, which is the cruise cap `SURF_MAX = 26` in the controller
(26 times 3.6 is 93.6, rounding to 94). So the controller is running,
the worm has accelerated to full cruise, and the frame loop is alive.
On flat ground the thrust taper and drag settle at about 25.3 m/s
(91 km/h) in simulation, so 94 also implies a downhill slope assist
contribution or a held boost on top of cruise. Either way, this is a
mature ride state, seconds after spawn, not a first frame state.

## Diff summary against the reference

### camera.js (268 lines reference, 445 lines DuneSandworm)

Same skeleton, same sign conventions, retuned for worm scale:

| Item | Reference | DuneSandworm |
| --- | --- | --- |
| Initial camera pos | (0, 3, -6) | (0, 8, -16) |
| yaw / pitch at spawn | 2.4 / 0.17 | 2.4 / 0.24 |
| Pitch range | -0.62 to 1.05 | -0.55 to 1.15 |
| Distance range / default | 2.6 to 11, default 6.2 | 6 to 44, default 16 |
| Shoulder offset | 0.85 | 1.5, scaled by zoom |
| Pivot height | 1.62 | 3.2 |
| Up offset in compose | 0.22 fixed | 0.6 scaled by zoom |
| Ground clearance | 1.35 | 2.0 |
| Arm ground probes | 5 | 5, or 10 past 26 m arm |
| Pivot spring | one rate, freq 7.5, critical | XZ freq 6.4 critical, Y freq 4.4, damping 0.82 |
| Lead | speed01 times 0.122 s | 0.05 plus 0.11 times shaped curve, seconds |
| FOV | 1.02, plus 19 percent at speed01 1 | 1.04, plus 26 percent at shaped curve 1 |

Added systems: look smoothing reservoir, shaped speed curve, speed arm
stretch, breach arc shaping from vertical velocity, touchdown dip,
trauma decay that speeds up at high trauma. None of these change the
compose math. The forward vector is built identically in both files:

    fwd = (sin(yaw) cos(pitch), -sin(pitch), cos(yaw) cos(pitch))
    eye = pivot - fwd * armLength + right * shoulder + up * upOffset
    cam.rotation = (pitch, yaw, roll)

Positive pitch puts the eye above the pivot and tilts the view down.
That matches Babylon rotation.x positive pitching down, and it is byte
for byte the reference convention. Pitch sign is not flipped. Mouse
lookY sign in `src/core/input.js` is also unchanged from the reference
(movementY positive adds to pitch, mouse down looks down).

### controller.js (305 lines reference, 518 lines DuneSandworm)

Walk mode deleted, surf mode is now always on, breach arc added.
Relevant to the eye:

- `position` is the rider station at sand level, snapped to a smoothed
  ground line: `position.y = _groundSmoothY + breachHeight - dip`.
  The worm spine centre passes through this point, radius at the rider
  station is 1.2 m, so the back and the rider feet sit 1.2 m above
  `position`. The camera pivot at `position.y + 3.2` is therefore
  2.0 m above the rider feet, roughly head height plus a margin.
  Reference pivot was 1.62 m above the feet. Both sane, DuneSandworm
  sits higher, which is the safe direction.
- `facing` starts at 0 while camera yaw starts at 2.4 rad (137.5
  degrees apart, inherited from the reference where it also mismatched
  a walking character). Steering blends facing toward camera yaw:
  `steerRaw = clamp(moveX * 0.9 + angleDelta(facing, rig.yaw) * 1.15)`.
  In simulation facing reaches 1.82 rad at t = 1 s and 2.38 rad at
  t = 2 s with no input, so the worm swings round to the camera
  heading in about two seconds. Cosmetic at spawn, settled long before
  cruise speed.
- `_groundSmoothY` starts at 0 and is never seeded from the spawn
  height. `main.js` sets `character.position.y = terrain.heightAt(0,0)`
  but the first controller update overwrites it from the smoother. This
  is harmless at the current spawn only because `heightAt(0, 0)` is
  exactly 0: the calm disc in the height bake zeroes dune and rock
  terms inside 35 m, and the macro noise field is exactly zero at the
  origin (all gradient noise octaves vanish at the lattice point). If
  spawn ever moves, the rider and pivot would start offset by the full
  spawn height and converge with rate 26 per second, about 90 percent
  corrected in 88 ms. Worth a one line seed for robustness, not the
  black scene cause.
- Speeds: cruise cap 26, W boost 30.5, Shift 34, both 37.5, brake 11.
  `speed01` normalises against 37.5, so cruise reads 0.693.

### character.js (520 lines both)

Diff is palette only: robe, mantle, lining, trim and fur colours
retinted to stillsuit charcoal, umber and spice orange. No transform,
scale, root offset or visibility change. The figure cannot be swallowing
the camera through any change in this file. Rider lift onto the worm
back is applied in `main.js` through `figure.figure.rootOffsetY`, about
1.2 m in steady state.

## Simulated numbers

Method: the WGSL noise and `terrainMacro` were ported to JS (f64
approximation of the f32 bake) and the controller plus camera update
were integrated at 60 Hz with no input. Inside the 35 m calm disc the
macro field is the whole height, so spawn numbers are exact up to f32
rounding. Past the disc the dune train term is omitted, so cruise
clearances are macro only and the slip face case is bounded separately
below. Heights in metres.

### Spawn, first frame

- `heightAt(0, 0) = 0.00`, slope there 0.29 (gradient 0.12, 0.27).
- Rider station (0, 0, 0), worm back at y = 1.2, pivot (0, 3.2, 0).
- yaw 2.4, pitch 0.24 (13.8 degrees down), arm 16, shoulder 1.5,
  up offset 0.6.
- Forward vector (0.656, -0.238, -0.716). Negative y confirms looking
  down.
- Eye at (-11.70, 6.42, 10.55). Ground under the eye is 0.33, so eye
  clearance is 6.09 m. Eye is 6.42 m above the sand at the rider.
- Arm probe clearances from pivot to eye: 3.20, 3.64, 4.24, 4.80,
  5.44, 6.09. Worst ground lift need is -2.50, so `groundLift` stays
  0. The lift system is idle at spawn because there is nothing to fix.
- Eye to worm hide: the spine runs from head at z = +15 (radius 1.85,
  lift 2.9) to tail at z = -48 (radius 0.08) along facing 0. Closest
  approach of the eye to the hide surface is 10.72 m, at station
  d = +12.1. The eye is nowhere near inside the worm, the rider, or
  the cloak.
- For scale, the reference spawn eye sits 2.89 m above the feet. The
  DuneSandworm eye sits 5.22 m above the rider feet (6.42 minus the
  1.2 back offset). Higher and further back, the safe direction.

### Cruise, speed 94

- speed 26 m/s, speed01 0.693, shaped curve 0.635, arm stretch
  12.7 percent, arm length 18.03 m, FOV 1.212 rad (69.4 degrees),
  lead 3.12 m ahead of the rider.
- Aligned eye relative to rider sand level, before spring lag:
  17.66 m behind, 1.5 m to the side, 6.90 m up.
- Spring lag at steady cruise: pivot trails its target by 7.49 m
  horizontally (freq 6.4 critical spring tracking a 26 m/s ramp, target
  already includes the 3.12 m lead). Effective eye to rider horizontal
  distance is about 22.1 m. Eye height is unaffected by horizontal lag.
- Simulated ride, no input, macro terrain only: facing aligned by
  t = 2 s, speed 25.3 m/s flat equilibrium by t = 7 s, eye clearance
  between 6.1 and 7.9 m for the full 30 s run, `groundLift` never
  engages. Sample rows:

| t (s) | rider xz | facing | speed km/h | eye clearance |
| --- | --- | --- | --- | --- |
| 0 | (0.0, 0.0) | 0.01 | 0.4 | 6.09 |
| 1 | (2.3, 1.4) | 1.82 | 19.8 | 6.11 |
| 2 | (8.8, -3.4) | 2.38 | 39.2 | 6.12 |
| 4 | (30.4, -26.7) | 2.40 | 72.6 | 6.66 |
| 7 | (78.6, -79.4) | 2.40 | 91.0 | 6.54 |
| 10 | (129.9, -135.4) | 2.40 | 91.1 | 6.93 |
| 20 | (300.9, -322.0) | 2.40 | 91.1 | 6.29 |
| 30 | (471.9, -508.7) | 2.40 | 91.1 | 6.41 |

- Eye to worm hide at cruise: the eye hangs over tail station about
  d = -22, where radius is about 0.86 and spine centre sits about
  0.4 m under the sand. Eye is 6.9 m up and 1.5 m lateral, so the gap
  to the hide is roughly 7 m. Not inside the worm.

### Worst cases that were checked and cleared

1. Slip face behind the camera. The steepest sustained sand slope is
   the lee slip face at about 0.59 rise over run (31 degrees, from the
   height bake). If the ground rose at 0.59 for the whole 22.1 m from
   rider to eye, the surface at the eye would be 13.0 m above rider
   sand, putting the unlifted eye 6.1 m under the surface and asking
   for 8.1 m of ground lift. The lift rises with rate 26 per second,
   90 percent in 88 ms, about 2.3 m of travel at cruise. Probe spacing
   along the arm is 4.4 m at cruise, so a sharp crest between probes
   can be underread by up to about 1.3 m. Net: a brief partial burial
   of the eye or a crest filling the lower frame for a few frames while
   dropping off a slip face is possible. A sustained black frame is
   not, because the need falls as the rider moves away downhill and
   the lift catches up in a tenth of a second. The same bound at 44 m
   zoom is larger in metres but the probe count doubles to 10, keeping
   the underread near 1.5 m.
2. Pitch extremes. Pitch -0.55 at default zoom puts the unlifted eye
   5.67 m under rider sand level, pitch -0.55 at 6 m zoom puts it
   0.27 m under. In both cases ground lift raises the eye to 2.0 m
   clearance, which also lifts it clear of the tail hide (unlifted it
   would sit 0.99 m from the spine axis against a 1.17 m radius at
   that station, inside the hide, but the lift is applied before the
   position is committed, so the committed eye is outside). The view
   then looks up 31.5 degrees with the rider below frame. That reads
   as sky, not black, and it needs deliberate mouse input to reach.
   Pitch 1.15 puts the eye 17.56 m up looking down 65.9 degrees. The
   worm back, 2.4 m wide at 16 m, fills a small part of a 60 degree
   vertical FOV. Not a black frame either.
3. Vertical spring lag on slopes. Riding up a 0.59 slip face at cruise
   gives vertical velocity about 15.3 m/s. The Y spring (freq 4.4,
   damping 0.82) lags a ramp by 2 times damping over freq times
   velocity, about 5.7 m, so the pivot can sit below the local surface
   at the rider while climbing. The arm probes include the pivot end
   with 0.7 m clearance demand, so this converts into ground lift on
   the eye rather than burial. Downhill the lag is upward, harmless.
4. Backface blackout. Terrain main material has
   `backFaceCulling = true` (`src/terrain/terrain.js` line 119). From
   under the surface the terrain is culled and the sky mesh
   (`backFaceCulling = false`) plus the scene clear colour
   (0.16, 0.10, 0.05) would show. The worm materials have culling off,
   so an eye inside the hide would render interior faces lit by
   outward normals, which would read near black, but the numbers above
   keep the eye 7 to 11 m from the hide in every default state.
5. Near and far planes. minZ 0.12, maxZ 4200, unchanged from the
   reference. Nothing at 16 to 22 m from the eye is clipped.
6. First frames. Warm up renders three frames with the camera at its
   constructor pose (0, 8, -16) rotation zero, then the rig takes over
   with `_first` snapping the pivot to the rider, so there is no swoop
   from origin. `rig.groundAt` is injected before the post chain and
   the run loop, so the lift is live from the first rig update.

## Residual risks worth a fix anyway

- Seed `_groundSmoothY` from spawn height in `main.js` or the
  controller constructor. Harmless today only because spawn height is
  exactly zero.
- Align initial facing with camera yaw (both 2.4) or yaw with facing,
  so the first two seconds do not swing the worm across the frame.
  Cosmetic, inherited mismatch.
- The 7.5 m pivot lag at cruise makes the effective arm 22 m, which
  is what pushes the eye into slip faces behind the rider and makes
  the ground lift work hard on descents. Raising XZ spring freq toward
  the reference 7.5 would cut lag to about 5.6 m. Feel change, needs
  a playtest, not a bug fix.

## Conclusion for the black scene hunt

Camera position, pitch sign, pivot height, ground clearance and worm
radius clearance are all verified with numbers and none of them can
hold the eye underground, inside a dune face, or inside the worm at
spawn or at the 94 km/h cruise state. The controller is demonstrably
running, since 94 is its cruise cap. Look next at the shading and post
path: sun and exposure settings, tonemap, and any material that can
output black across the whole frame while the HUD, which is DOM, stays
live.
