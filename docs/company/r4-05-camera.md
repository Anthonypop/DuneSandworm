# Employee 5, Camera Rig, Round 4

Scope per COMPANY.md row 5: read `src/core/camera.js` and `src/core/mat4.js` line by line, map the rig, give numbers at spawn and surf, propose the smallest later diff for worm framing. No code change until the step 1 screenshot gate is green. Revert point 25e6800. Caller numbers below come from `src/main.js`, `src/character/controller.js` and `src/core/input.js`, read only to ground the spawn and surf figures.

## Rig map: src/core/camera.js (268 lines)

One class, `CameraRig`, plus three helpers. It owns a Babylon `UniversalCamera` and drives its transform directly every frame. `attachControl` is never called, so Babylon input plays no part. The `canvas` constructor argument is unused. `Matrix` and `Quaternion` are imported and unused. Six module-scope scratch vectors mean the update path allocates nothing.

### Constructor (lines 39 to 96)

- Camera created at (0, 3, -6), `minZ` 0.12, `maxZ` 4200, `fov` 1.02 rad (58.4 degrees vertical), `inertia` 0. The constructor position only shows during warm-up renders behind the loading screen, since `main.js` renders three warm-up frames before the first `rig.update`.
- Look state: `yaw` 2.4 rad, `pitch` 0.17 rad.
- Zoom state: `distance` and `distanceTarget` both 6.2 m.
- Pivot state: smoothed `pivot` and `pivotVel`, both zero, plus `_first` true so the first update snaps the pivot with no spring travel.
- Framing constants: `shoulder` 0.85 m, `pivotHeight` 1.62 m above the feet.
- `baseFov` and current `fov` both 1.02 rad. `roll` and `rollTarget` both 0.
- Published basis `forward`, `right`, `up`, rewritten every frame. Spells aim with these vectors, so this file is the single home of the forward convention.
- Shake state: `trauma` 0, `shakeTime` 0.
- `groundAt` starts null and gets injected in `main.js` line 161 as `terrain.heightAt`. `groundClearance` 1.35 m, `groundLift` 0.

### addTrauma (lines 99 to 101)

Adds to `trauma`, clamped at 1. Callers: surf load in the controller, and spells at 0.09 to 0.28 per cast. This is the existing hook a worm breach can reuse with zero new camera code.

### update(dt, targetPos, targetVel, lean, speed01) (lines 110 to 217)

Called once per frame from `main.js` line 232, after the character update, before post, sky, shadows and spells. `targetPos` is the feet, `targetVel` the character velocity, `lean` and `speed01` come from the controller.

1. Look (112 to 113): `yaw += input.lookX` with no clamp, so yaw wraps freely. `pitch` clamps to -0.62 to 1.05 rad (-35.5 to 60.2 degrees). Input scale is 0.0022 rad per mouse pixel on both axes, pointer lock only.
2. Zoom (116 to 122): `distanceTarget += input.zoomDelta * distanceTarget * 0.35`, clamped to 2.6 to 11.0 m. Proportional zoom, so one 100-unit wheel notch (zoomDelta 0.16) moves the target by 5.6 percent of current distance. Scroll down increases distance. `distance` eases toward the target with `expDamp` rate 9, time constant 0.11 s, 90 percent there in 0.26 s.
3. Pivot (125 to 139): target pivot is feet plus `pivotHeight`, plus a velocity lead on X and Z only: `lead = min(1, speed01) * 1.35`, offset `targetVel * lead * 0.09`. First frame copies the target. Later frames run `springDamp` at frequency 7.5, damping 1.0 (critical). Hard acceleration stretches the arm because the pivot lags, and the character drifts forward in frame. That lag is the core feel of the rig.
4. FOV (142 to 143): target `baseFov * (1 + speed01 * 0.19)`, eased at rate 3.2, time constant 0.31 s. Note `speed01` gets no upper clamp inside the rig for FOV, the controller clamps it to 0..1 before passing it in.
5. Bank (146 to 147): `rollTarget = -lean * 0.085` rad, eased at rate 5.0.
6. Shake (150 to 152): `trauma` decays at 1.15 per second, `shake = trauma * trauma`, so small trauma reads as almost nothing and full trauma reads at full amplitude.
7. Basis (155 to 166): `forward = (sin yaw * cos pitch, -sin pitch, cos yaw * cos pitch)`, `right = (cos yaw, 0, -sin yaw)`, `up = cross(right, forward)` normalised. All three get published to `this.forward`, `this.right`, `this.up`. Sign warning, verified by hand: at yaw 0 and pitch 0, forward is (0, 0, 1), right is (1, 0, 0), and cross(right, forward) is (0, -1, 0). The published `up` points down in world space. Babylon is left-handed, and this cross order gives screen-down. Everything downstream (the 0.22 offset below, spell ribbon aim) already lives with this convention, so step 1 keeps it exactly. Any later framing diff must tune signs against a screenshot, never against the variable name.
8. Desired eye (168 to 171): `pivot - forward * distance + right * shoulder + up * 0.22`. Given the sign above, the 0.22 term lowers the eye by about 0.22 m and puts the pivot about 2 degrees above screen centre. The shoulder term shifts the eye 0.85 m to camera-right, putting the character about 7.8 degrees left of centre at default distance. Classic over-the-shoulder framing.
9. Ground lift (179 to 201): six probes along the arm from pivot to eye (`ARM_SAMPLES` 5, loop `i <= 5`). Each probe demands terrain height plus clearance scaled by arm position, 0.4725 m at the pivot rising to 1.35 m at the eye. The worst probe wins. `groundLift` eases toward that need at rate 26 when rising (time constant 0.04 s) and rate 4.5 when relaxing (0.22 s), then adds to eye Y only. There is no obstacle collision beyond this ground rule, and no shortening of the arm. The eye lifts, the distance stays.
10. Shake offset (203 to 208): value-noise offsets scaled by `shake`, amplitude 0.16 m on X and Y, 0.10 m on Z, noise time scaled by 26.
11. Write-out (210 to 216): camera position copies the desired eye, `cam.fov` copies the eased FOV, rotation Euler set to (pitch, yaw, roll) plus shake rotation noise, 0.02 rad on pitch and yaw, 0.05 rad on roll, all scaled by `shake`.

### getFlatForward and getFlatRight (lines 220 to 228)

Yaw-only basis on the XZ plane, written into a caller vector. The controller uses these for camera-relative walk movement and surf steering reference, so camera yaw steers the character.

### Helpers (lines 232 to 268)

- `expDamp(cur, target, rate, dt)`: framerate-independent exponential approach, exported and reused by the controller for surf blend, lean and ground snap.
- `springDamp`: semi-implicit damped spring, stiffness `freq * freq` (56.25), damping coefficient `2 * damping * freq` (15). Step clamped to 1/45 s, so below 45 fps the pivot spring runs in slow motion relative to real time while every `expDamp` keeps real time. `main.js` clamps frame dt at 100 ms before any of this.
- `noise1` and `hash1`: deterministic smooth 1D value noise for shake, no allocation.

## Rig map: src/core/mat4.js (111 lines)

Flat-array 4x4 rigid-transform maths for the character skeleton. The camera rig never imports it. Its only caller is `src/character/figure.js`, which keeps bone, inverse-bind and skinning matrices in three contiguous `Float32Array`s and uploads the skinning array to the GPU verbatim. Layout is column-major matching Babylon and WGSL: elements 0 to 2 are the X axis, 4 to 6 the Y axis, 8 to 10 the Z axis, 12 to 14 the translation. Every function takes array plus offset and allocates nothing. Nothing here scales, ever, and two functions depend on that.

- `setFrame` (23 to 28): writes three axes and an origin into 16 floats, w row fixed at 0, 0, 0, 1. Internal only, called by `setFrameFromDir`.
- `setFrameFromDir` (38 to 67): builds a frame where `dir` becomes local +Y (bone axis runs joint to child), `ref` gets re-orthogonalised into X via cross(Y, ref), then Z completes the basis via cross(X, Y). Fallback when `ref` is near-parallel to the bone: cross with world +X. Edge case worth a later look, flagged with no fix proposed now: a bone pointing along world X with a parallel `ref` makes the fallback cross product zero as well, and the `|| 1` guard then leaves a zero X axis, a degenerate frame. The header comment claims this cannot happen unless `ref` was zero, and the X-aligned bone is the counterexample.
- `mul` (69 to 78): `out = a * b` for rigid transforms, column by column. Aliasing `out` with either input is forbidden by contract. Used per bone per frame for skinning products.
- `invertRigid` (84 to 98): transpose rotation, negate rotated translation. Correct only because the rig never scales. Used once per bone at bind time.
- `xformPoint` (100 to 105): point transform with translation. Used by the figure for a head-height probe.
- `xformDir` (107 to 111): direction transform, translation ignored. No caller anywhere in `src` today. Dead code in the original, kept in the 1:1 copy.

Relevance to Employee 5: mat4 is skeleton plumbing, and worm framing needs none of it. If the worm body (Employee 23) reuses the figure pattern, `setFrameFromDir` is the segment-frame builder it will likely borrow, edge case included.

## Numbers at spawn

Spawn facts: character at (0, terrain height at origin, 0) per `main.js` lines 130 to 131, velocity zero, lean 0, speed01 0, trauma 0, no input yet. First `rig.update` snaps the pivot, so there is zero spring lag in frame one. Eye figures below are relative to the feet and assume the ground-lift probes find no crest above the arm. A crest can only add lift, never subtract.

| Quantity | Value |
|---|---|
| Yaw / pitch | 2.4 rad (137.5 deg) / 0.17 rad (9.7 deg, looking down) |
| Distance / shoulder / pivot height | 6.2 m / 0.85 m right / 1.62 m above feet |
| FOV | 1.02 rad, 58.4 deg vertical, roll 0 |
| Forward | (0.666, -0.169, -0.727) |
| Right | (-0.737, 0, -0.675) |
| Published up | (-0.114, -0.986, 0.125), pointing down as flagged above |
| Eye offset from pivot | (-4.78, +0.83, +3.96) m, magnitude 6.26 m |
| Eye offset from feet | (-4.78, +2.45, +3.96) m |
| Character screen position | about 7.8 deg left of centre, pivot about 2 deg above centre |
| Visible height at pivot depth | about 6.9 m (2 * 6.2 * tan(29.2 deg)) |
| Near / far | 0.12 m / 4200 m, sky scale derives from maxZ in sky.js |

Reading of the spawn shot: eye 2.45 m above the feet and 6.2 m back along a 137.5 degree yaw, so the character stands left of centre with open field ahead-right. Pitch 9.7 degrees down keeps the horizon high in frame.

## Numbers at surf

Surf facts from the controller: `SURF_MAX` 19.5 m/s, `speed01 = clamp(speed / 19.5, 0, 1)`, surf blend eases in at rate 2.6 and out at 3.4, lean target `clamp(latAcc / 26, -1, 1) * (0.35 + 0.65 * surf)`. The rig itself has no surf mode. Speed, lean and trauma carry the whole surf feel, and distance stays wherever the player zoomed it.

Steady-state pivot lag for the critically damped spring tracking constant velocity v is `2v / 7.5 = 0.267v` metres behind the lead target. The lead pushes the target ahead by `v * speed01 * 0.1215`. Net trail is lag minus lead, along the direction of travel.

| Speed | speed01 | FOV | Lead ahead | Spring lag | Net pivot trail |
|---|---|---|---|---|---|
| Walk 2.5 m/s | 0.128 | 1.045 rad, 59.9 deg | 0.04 m | 0.67 m | 0.63 m |
| Run 5.4 m/s | 0.277 | 1.074 rad, 61.5 deg | 0.18 m | 1.44 m | 1.26 m |
| Surf 7 m/s | 0.359 | 1.090 rad, 62.4 deg | 0.31 m | 1.87 m | 1.56 m |
| Surf 12 m/s | 0.615 | 1.139 rad, 65.3 deg | 0.90 m | 3.20 m | 2.30 m |
| Surf max 19.5 m/s | 1.000 | 1.214 rad, 69.5 deg | 2.37 m | 5.20 m | 2.83 m |

Other surf numbers:

- FOV widening caps at +19 percent, reached only at full 19.5 m/s, eased with a 0.31 s time constant, so a two-second carve to top speed shows most of the widening.
- Bank roll caps at 0.085 rad (4.9 deg) at full lean while surfing. Walking lean caps at 0.35 of that, 1.7 deg. Roll eases at rate 5.0.
- At surf max with default zoom, net trail 2.83 m means the smoothed pivot sits 2.83 m behind the character pivot, so the eye-to-character gap along travel shrinks from 6.2 m toward about 3.4 m before shoulder and pitch geometry. The character grows in frame at speed. That is the intended stretch feel, and it matters for worm framing below.
- Surf load trauma: controller adds `(load - 0.25) * 1.35 * h` per frame when load passes 0.25, decaying at 1.15/s in the rig. Sustained hard carving holds a low shake floor, amplitude scaled by trauma squared.
- Ground lift does the dune work: probes every 1.24 m of arm at default distance, clearance 0.47 to 1.35 m, fast rise and slow relax. Cresting a dune at speed lifts the eye, then settles over about half a second.
- Zoom range 2.6 to 11.0 m stays live during surf. At 2.6 m and surf max, net trail 2.83 m exceeds the arm length along travel, so the pivot can pass the eye plane in a straight line run. Player choice, original behaviour, kept.

## Smallest later diff for worm framing

Timing: after step 3e worm body and step 3f riding exist and each has a green screenshot. Nothing in this section touches step 1 or step 2. One diff, one commit, screenshot gate, revert to last green.

Problem statement: the rider stands on a worm back several metres above the sand, and the worm body is wide. Default framing (6.2 m arm, pivot 1.62 m above feet, shoulder 0.85 m) will crop the body and let the worm fill the lower frame. The ground-lift probes sample terrain height only, so the worm body can still occlude the arm. Distance is the occlusion fix. Pitch and yaw stay under player control, forcing either one would fight pointer-lock look.

Proposal, one eased scalar reusing existing constants, roughly eight changed lines in `camera.js` plus one argument at the `main.js` call site:

1. Add `this.frameBoost = 0` in the constructor.
2. `update` gains a `riding01` argument (the eased riding blend from Employee 24, 0 on foot, 1 mounted). Ease `frameBoost` toward it with `expDamp` rate 2.6, matching the surf blend rate so mount and dismount read as one transition.
3. Apply the boost only at compose time, leaving player zoom state untouched:
   - effective distance `distance + frameBoost * 4.3`, taking default zoom from 6.2 m to 10.5 m, inside the existing `DIST_MAX` 11.0. A player zoomed fully out reaches 15.3 m while mounted, which is fine and still theirs to control.
   - effective pivot height `pivotHeight + frameBoost * 2.4`, lifting the aim point to about 4.0 m above the rider feet, roughly worm-back height. Tune the 2.4 against the Employee 23 worm radius from the step 3e screenshot. The constant is a starting guess, stated as one.
   - effective shoulder `shoulder * (1 - 0.6 * frameBoost)`, easing 0.85 m toward 0.34 m so the worm centres under the rider instead of sitting left of frame.
4. FOV, roll, lead, spring, ground lift and shake stay exactly as they are. Speed FOV already gives 69.5 degrees at surf max, and visible height at 10.5 m depth grows from 8.6 m to about 14.6 m, which is the framing headroom the worm needs. Worm breach shake calls the existing `addTrauma`, suggested 0.25 to 0.4, in line with spell values.

Held back on purpose, each needing its own screenshot evidence before it earns a line:

- Spring frequency raise while mounted (7.5 toward 9) if riding speed passes `SURF_MAX` and net trail grows past about 3.5 m, since lag scales at 0.267 m per m/s with no cap. At 26 m/s the trail would reach about 4.6 m and the rider would loom. Judge from the step 3f shot first.
- A pitch floor while mounted, only if shots show the worm body swallowing the lower frame at level pitch.
- Ground clearance raise, only if the lifted eye still clips dune crests at mounted height. The pivot lift already raises the whole arm, so this is likely unnecessary.

Gate for the diff: parent screenshot in Anthony Chrome, mounted at speed, worm body and rider both in frame with field visible ahead, then a dismount shot proving framing returns to the spawn numbers above with no snap. Rollback is deleting the boost terms, since `frameBoost` at 0 reproduces the original rig exactly.
