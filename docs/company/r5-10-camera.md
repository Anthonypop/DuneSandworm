# R5-10 Controls and camera teach-back

Scope: pristine `src/core/input.js` and `src/core/camera.js` in
`~/workspace/snowflow-reference`, read against prior map
`10-controls-camera.md`, `r3-10-camera-debug.md`, and the NaN chain in
`r3-08-character-debug.md`. Study note only. No code changed.

## The rig in one picture

```
keys / mouse / wheel
        |
        v
input struct (polled, accumulators cleared at end of frame)
        |
        v
controller: targetPos, targetVel, lean (-1..1), speed01
        |
        v
CameraRig.update(dt, targetPos, targetVel, lean, speed01)
  look -> zoom -> pivot spring -> fov -> bank (roll) -> shake
       -> basis -> eye position -> ground lift -> cam transform
        |
        v
UniversalCamera position / fov / rotation(pitch, yaw, roll)
```

Two files, two jobs. `input.js` records raw state and fires no events
into game code. `camera.js` owns the camera transform outright: no
`attachControl`, `inertia = 0`, and every frame it writes position, fov,
and rotation from its own state. Anything else that writes the camera
transform fights the rig.

## Input: the contract

One mutable struct, polled per frame, no per-frame allocation.

- Movement: `pollInput()` resolves WASD and arrows into `moveX` /
  `moveZ`, clamped to a unit disc so diagonals gain no speed. `moving`
  is `len > 0.001`. Shift sets `sprint`. Axes are camera-relative only
  because the controller rotates them by the rig basis later; the struct
  itself stores raw screen axes.
- Look: pointer lock on canvas click. While locked, mousemove adds
  `movementX * 0.0022` to `lookX` and `movementY * 0.0022` to `lookY`,
  in radians. Mouse down gives positive `lookY`, which adds to pitch,
  which looks down. That sign chain is load-bearing; flip any link and
  the mouse inverts.
- Zoom: wheel while locked, `zoomDelta += deltaY * 0.0016`,
  `preventDefault` with `passive: false`. Context menu is suppressed so
  right mouse button can be `surf` (held).
- Spells: Digit1 to Digit5 set edge flag `spellPressed` on keydown,
  repeats ignored. Spell 2 also sets held flag `spellHeld2`.
- Held state hygiene: pointer unlock and window blur clear every key
  plus `surf` and `spellHeld2`, so the character never runs off while
  unfocused. Mouse, wheel, and right button only act while locked.
  F1 and backquote toggle the overlay locked or not.
- Frame order is the contract: `pollInput()` before update, systems
  read the struct during update, `endFrame()` last. `endFrame` clears
  only the accumulators and edges (`lookX`, `lookY`, `zoomDelta`,
  `spellPressed`). Held flags survive it because they describe keys
  still physically down. Call `endFrame` early and look and zoom input
  vanishes; skip it and last frame's mouse delta applies twice.

Prior map 10 added `breach` / `breachPressed`, `mutePressed`, and
`restartPressed` on the same held versus edge rules. That pattern is
the safe template for any new key in Step 8.

## Camera: state and update order

Constructor state, pristine values: yaw 2.4, pitch 0.17, distance and
distanceTarget 6.2, shoulder 0.85, pivotHeight 1.62, baseFov and fov
1.02 rad (about 58 degrees vertical), roll 0, trauma 0, groundAt null
until terrain injects it, groundClearance 1.35, groundLift 0, `_first`
true. Camera near 0.12, far 4200. Scratch vectors live at module
scope; update allocates nothing.

`update(dt, targetPos, targetVel, lean, speed01)` runs in this order:

1. Look: `yaw += lookX`; pitch clamped to -0.62..1.05 rad.
2. Zoom: distanceTarget moves by `zoomDelta * distanceTarget * 0.35`,
   clamped 2.6..11, so zoom speed scales with distance and feels
   proportional. Distance eases toward target with `expDamp` rate 9.
3. Pivot: target is `targetPos` plus pivotHeight, plus a velocity lead
   of `targetVel * min(1, speed01) * 1.35 * 0.09` on XZ, at most about
   0.12 s of travel. First frame snaps the pivot to target; after that
   a critically damped spring (freq 7.5, damping 1.0) chases it. The
   lag is the point: hard acceleration pulls the camera back and the
   character drifts forward in frame.
4. FOV: target `baseFov * (1 + speed01 * 0.19)`, eased rate 3.2.
5. Bank: roll from lean, detailed below.
6. Shake: trauma decays 1.15 per second, shake amplitude is
   `trauma * trauma`, so it falls off perceptually.
7. Compose: basis, eye position, ground lift, shake offsets, then
   write `cam.position`, `cam.fov`, `cam.rotation` as
   (pitch, yaw, roll) plus small shake terms.

## Load-bearing math

Basis, rebuilt every frame and republished as `rig.forward`,
`rig.right`, `rig.up` so spells aim with the same convention:

```
fwd   = (sin(yaw) cos(pitch), -sin(pitch), cos(yaw) cos(pitch))
right = (cos(yaw), 0, -sin(yaw))
up    = normalize(cross(right, fwd))
eye   = pivot - fwd * distance + right * shoulder + up * 0.22
```

- Sign convention: yaw 0 faces +Z with right at +X. Positive pitch
  makes `fwd.y` negative, so the view tilts down while the eye, placed
  at `pivot - fwd * distance`, rises above the pivot. Babylon
  `rotation.x` positive also pitches down, so `rotation.set(pitch,
  yaw, roll)` agrees with the basis. R3-10 verified this convention is
  identical in the Dune build; pitch sign was never flipped.
- No gimbal risk by construction: pitch is clamped well inside
  plus/minus pi/2, so `cos(pitch)` stays positive and fwd never goes
  vertical. Right ignores pitch entirely and stays horizontal, which
  keeps the cross product for up well defined. Widen the pitch clamp
  toward vertical and this guarantee dies.
- `getFlatForward` and `getFlatRight` drop pitch for movement, so
  looking down never slows or sinks the character. Movement reads yaw
  only; aiming reads the full basis. Keep that split.
- `expDamp(cur, target, rate, dt)` is
  `target + (cur - target) * exp(-rate * dt)`: framerate independent,
  time constant `1 / rate`. Zoom rate 9 settles in about a third of a
  second; FOV rate 3.2 in about a second; roll rate 5 in about 0.6 s.
- `springDamp` is semi-implicit: `k = freq^2`, `c = 2 * damping *
  freq`, velocity integrates before position, and `h` is clamped to
  `1 / 45` so a hitch cannot blow the integrator up. Critical damping
  means no overshoot; the steady lag behind a target moving at speed v
  is about `2 * v / freq`, roughly 0.27 * v metres in the pristine
  rig. That lag, plus the velocity lead pulling the other way, is the
  whole speed feel. Tune them together.
- Ground lift samples the whole arm, 6 probes from pivot to eye
  (`ARM_SAMPLES = 5`), because a crest between player and camera fills
  the view even when the eye itself is legal. Clearance demand ramps
  from 0.35 to 1.0 of groundClearance along the arm so the player's own
  feet do not shove the camera up. Lift rises at rate 26 and relaxes at
  rate 4.5: fast up so the eye never sits in snow, slow down so a
  passing crest causes no jolt. Lift applies to eye Y only, after the
  arm is composed, before shake.
- Shake uses deterministic value noise (`noise1` / `hash1`), position
  amplitude 0.16 / 0.16 / 0.10 m and rotation 0.02 / 0.02 / 0.05 rad at
  full trauma, gated by `shake > 0.0001`.

Trust boundaries, pristine: `lean` and `speed01` arrive unclamped
except the lead term clamping speed01 at 1. FOV trusts speed01 to be
0..1. Roll trusts lean to be -1..1. `targetPos` and `targetVel` are
trusted finite. The rig has no NaN guard anywhere. That trust is
exactly where the black scene entered.

## Roll from lean

One line of cause, one line of smoothing, one line of output:

```
rollTarget = -lean * 0.085
roll = expDamp(roll, rollTarget, 5.0, dt)
cam.rotation.z = roll + shakeTerm
```

- Lean is signed -1..1 from the controller, driven by lateral
  acceleration in a carve. The negative sign banks the horizon into the
  turn. Maximum bank is 0.085 rad, about 4.9 degrees: a seasoning, not
  a tilt. Prior map 10 deepened it to 0.11 for worm scale.
- Rate 5 gives a 0.2 s time constant, so roll trails the carve
  slightly and settles in about 0.6 s. No snap, matching the rig rule
  that nothing snaps.
- Roll is pure output. Nothing reads it back for movement or aiming;
  the published basis ignores roll. So a wrong roll only tilts the
  picture, while a NaN roll destroys the picture entirely, because
  rotation.z feeds the view matrix directly.

## Black-scene verdict: NaN roll

R3-10 cleared the geometry with numbers: at spawn and at the 94 km/h
cruise state the eye sits 6 to 7 m above the sand, 7 to 11 m clear of
the worm hide, pitch sign correct, ground lift idle because nothing
needs fixing, and terrain backface culling means even an underground
eye would show sky and clear colour. A sustained black frame with a
live HUD cannot be eye placement. R3-10 pointed at shading and post.

R3-08 found the actual chain, and it runs through this rig's trust
boundary:

1. The Dune title gate passed `gameDt = 0` into the controller on every
   title frame. The pristine reference has no title gate and passes
   real dt.
2. Controller `h = min(dt, 1 / 30)` became 0, and acceleration computed
   `(0 - 0) / 0`, which is NaN.
3. `Scalar.Clamp` and `expDamp` both pass NaN through, and once a
   damped value is NaN it stays NaN for every later frame. Lean and
   carve were NaN from the first title frame and never recovered after
   the click.
4. Main passed `character.lean` into `rig.update`. Roll target and roll
   went NaN, `cam.rotation.z` went NaN, the view matrix went NaN, and
   every vertex in every system projected to NaN clip space. Result:
   black or clear-colour frame, DOM HUD live, speed reading cruise
   because the controller itself kept running.
5. Debug toggles and safe mode could not help because the camera
   itself was broken. Shot mode masked the bug because it sets started
   true from frame one, so dt was never 0. The same NaN poisoned figure
   roll, cloth targets, and wake amplitude as side symptoms.

Verdict: the pristine rig is geometrically sound and its math is the
right base for Step 8. The failure was a Dune-side trigger (dt 0 into
an unguarded division) meeting a latent rig weakness (unclamped,
unguarded lean input whose NaN lands in rotation.z). Fix the root in
the controller, and harden the rig boundary so one bad input can never
black out the frame again. Camera-side hardening alone is insufficient:
figure, cloth, and wake read the same poisoned lean and carve.

Confirmation test from R3-08: normal load, no shot param, read
`character.lean`, `rig.roll`, and `rig.camera.rotation.z` in console.
All finite means fixed; NaN before any click means the chain is live.

## Scale note: map 10 numbers versus R3 numbers

Map 10 was the first worm retune: arm 14 m, zoom 5..28, pivotHeight
3.2, shoulder 1.5, pitch 0.24, bank 0.11, clearance 2.0, stronger FOV
kick and speed stretch. By R3-10 the build had drifted further: arm 16
m default, zoom 6..44, split XZ and Y pivot springs, shaped speed
curve, breach arc shaping. Treat map 10 as intent and R3-10 as the
later measured state. In Step 8, pick one set deliberately and retune
arm, pivotHeight, shoulder, up offset, clearance, and shake amplitude
as one set, since they all scale with worm size. `targetPos` meaning
must stay fixed too: pristine treats it as feet; the Dune controller
reports rider station at sand level with the back 1.2 m up, so
pivotHeight 3.2 lands 2.0 m above the feet. Change what targetPos
means and pivotHeight must change with it.

## Safe rules for Step 8

1. Preserve frame order: `pollInput`, controller update, `rig.update`,
   render, `endFrame` last. Edges clear in `endFrame`; held flags clear
   on keyup, blur, and pointer unlock.
2. Never feed the controller dt 0 unless its update is proven
   idempotent at dt 0. Gate the title screen by skipping the update or
   gating speed and input while passing real dt. Guard every division
   by dt or h at the root.
3. Sanitize at the rig boundary as belt and braces: lean clamped to
   -1..1 with a finite check falling back to 0, speed01 clamped 0..1,
   dt finite and non-negative. Same for look, zoom, targetPos, and
   targetVel in dev builds, with an assert or console warning so the
   upstream bug stays visible instead of being silently absorbed.
4. Keep the basis formulas and sign conventions byte-equivalent:
   fwd, right, up as above, eye as pivot minus fwd times arm plus
   shoulder and up offsets, rotation (pitch, yaw, roll). Pitch clamp
   stays well inside plus/minus pi/2.
5. Keep `_first` pivot snap and inject `groundAt` before the first rig
   update, so frame one has no swoop from origin and ground lift is
   live immediately. Seed any ground smoothing from spawn height;
   R3-10 and R3-08 both flagged the unseeded smoother as harmless only
   because spawn height happened to be exactly 0.
6. Keep whole-arm ground probes with the clearance ramp and the
   asymmetric lift rates (fast rise, slow relax). Probe count scales
   with arm length so spacing stays near 4 m.
7. The rig owns the camera. No `attachControl`, no external writes to
   camera position or rotation. Publish forward, right, up once per
   frame as the single aiming convention; movement uses the flat
   getters.
8. Scratch vectors at module scope, zero allocation in update, same as
   pristine. New tuning state goes on the rig as named fields, the way
   map 10 added `speedStretch`, and user zoom in `distance` stays
   untouched by speed effects so readouts keep their meaning.
9. Retune scale values as one set and verify eye clearance with
   numbers at spawn, cruise, pitch extremes, and slip face behind the
   camera, the four cases R3-10 checked. Higher and further back is
   the safe direction; inside the hide reads near black because worm
   materials render interior faces.
10. Acceptance tests before calling Step 8 done: title screen with no
    click shows the scene and finite lean, roll, rotation.z; click to
    start keeps it visible; shot mode still works; mouse signs correct
    (down looks down, right turns right); zoom hits both clamps;
    carve left and right banks the horizon the correct way and
    settles; crest behind camera lifts without jolt; a long hitch
    frame does not fling the pivot; NaN injected into lean or speed01
    for one frame recovers instead of poisoning the session; player
    POV screenshots viewed at each stage.
