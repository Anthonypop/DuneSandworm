# R5B-11 Cross-check: camera note r5-10, root cause rank 1

Employee 11 (movement and controller) cross-checking employee 10 note
`r5-10-camera.md`. Read-only check against the current Dune tree,
the pristine reference in `~/workspace/snowflow-reference`, and the
prior audits `r3-08-character-debug.md` and `r3-10-camera-debug.md`.
No code changed. This note is the only write.

## Verdict

Agree with r5-10. Rank 1 root cause stands: title gate feeds dt 0
into the controller, acceleration divides by h 0, lean and carve go
NaN on the first title frame, NaN reaches camera roll, and
`cam.rotation.z` NaN poisons the view matrix for the whole session.
Every link re-verified in the current tree at the line numbers
below. The bug is still present in the tree as checked, so the fix
in r5-10 safe rules 2 and 3 remains the required Step 8 work.

## Evidence chain, re-checked line by line

1. Title gate. `src/main.js:292` sets `started = !!SHOT`, click
   flips it at line 293. `src/main.js:322` sets
   `gameDt = started ? dt : 0` and line 323 calls
   `character.update(gameDt, rig)`. Normal load therefore runs the
   controller at dt 0 on every title frame. Pristine
   `snowflow-reference/src/main.js:222` passes real dt and has no
   title gate. Shot mode sets started true from frame one, which
   matches r5-10 on why QA shot runs masked the bug.
2. Division by zero. `src/character/controller.js:165` sets
   `h = Math.min(dt, 1 / 30)`, so h is 0 on title frames. Velocity
   is unchanged at h 0, and lines 210 to 211 compute acceleration
   as `(velocity - prevVelocity) / h`, giving `(0 - 0) / 0`, which
   is NaN. Line 204 guards `velocity.y` with `h > 0`. The
   acceleration lines carry no such guard. Pristine controller has
   the same unguarded division at lines 142 to 143, and pristine
   main never feeds it dt 0, so the latent weakness arrived with
   the copy and the trigger is Dune-side. This matches r5-10
   wording exactly.
3. NaN survives every helper. `latAcc` at controller line 218 and
   `leanWant` at lines 220 to 225 inherit NaN. Babylon
   `Scalar.Clamp` passes NaN through. `dampAsym` at controller
   lines 501 to 505 delegates to `expDamp` in
   `src/core/camera.js:391`, defined as
   `target + (cur - target) * Math.exp(-rate * dt)`. A NaN target
   gives NaN output, and a NaN current value stays NaN against any
   finite target. So `this.lean` and `this.carve` at controller
   lines 227 to 228 are NaN from the first title frame and stay
   NaN after the click. Lean and carve both start finite at 0,
   controller lines 137 and 139, so title dt 0 is the entry point.
4. Camera inherits it. `src/main.js:338` passes `character.lean`
   into `rig.update`. `src/core/camera.js:280` sets
   `rollTarget = -lean * (0.07 + 0.06 * curve)` and lines 281 to
   284 damp `this.roll` toward it. Roll goes NaN. Lines 369 to 373
   write roll into `cam.rotation.z`. A NaN rotation component
   makes the view matrix NaN, every vertex projects to NaN clip
   space, and the frame reads black or clear colour while the DOM
   HUD stays live. Safe mode and system toggles act on materials
   and visibility, so they cannot repair a broken camera transform.
5. Controller keeps running. Speed and speed01 at controller
   lines 207 to 208 read velocity only, so they stay finite.
   `SURF_MAX` is 26 at controller line 41 and HUD speed is
   `character.speed * 3.6` at `src/main.js:371`, giving the 94
   km/h cruise reading from the symptom report. Finite speed
   beside a black frame fits this chain and argues against a
   stalled loop.
6. Side symptoms confirmed. Figure roll reads `ch.lean` at
   `src/character/figure.js:282` and head yaw at line 345. Wake
   stores `ch.carve` at `src/vfx/surfWake.js:341`. Camera-only
   hardening leaves figure, cloth, and wake poisoned, so r5-10 is
   right that the root fix belongs in the controller with rig
   boundary checks as a second layer.

## Reproduction in isolation

Ran the exact clamp, expDamp, and dampAsym formulas in node with
the Dune rates. Results:

- Title frame, h 0: acceleration NaN, leanWant NaN, lean NaN,
  carve NaN.
- Then 600 frames at 60 Hz against a finite leanWant of 0.2:
  lean NaN, carve NaN, camera roll NaN. No recovery.
- Control run with real dt from the start: lean settles at 0.2.
- `clamp(NaN, -1, 1)` is NaN, `expDamp(0, NaN, 5, 0)` is NaN,
  `expDamp(NaN, 0, 5, 1/60)` is NaN.

This reproduces the r3-08 isolation result with current rates.

## Pristine numbers in r5-10, spot-checked

Verified against `snowflow-reference/src/core/camera.js`: yaw 2.4,
pitch 0.17, distance 6.2, shoulder 0.85, pivotHeight 1.62,
baseFov 1.02, groundClearance 1.35, minZ 0.12, maxZ 4200,
inertia 0, no attachControl, ARM_SAMPLES 5, zoom ease rate 9,
FOV rate 3.2, roll `-lean * 0.085` at rate 5.0, basis and eye
formulas as quoted, rotation written as pitch, yaw, roll. All
match r5-10. The geometry clearance case in r3-10 (eye 6 to 7 m
above sand, 7 to 11 m clear of the hide, backface culling showing
sky from below) still rules out eye placement as a sustained
black frame cause, so rank 1 has no geometry rival.

## Corrections and additions to r5-10

1. Current Dune roll differs from both pristine and map 10.
   Pristine: `-lean * 0.085`, rate 5. Map 10: bank 0.11. Current
   tree, `src/core/camera.js:280` to 284: speed-scaled gain
   `0.07 + 0.06 * curve`, so 0.07 at rest rising to 0.13 at full
   shaped speed, with asymmetric rates 6.0 rolling in and 3.5
   rolling out. Maximum bank is about 7.4 degrees at full speed.
   Step 8 should treat these current values as the measured state,
   same as r5-10 already advises for arm and pivot numbers. The
   NaN path is identical under any of the three tunings.
2. A second dt 0 path exists. `src/main.js:300` sets
   `dt = S.freezeTime ? 0 : dtMs / 1000`, and freezeTime is a
   settings toggle at `src/core/settings.js:240`. With freeze on,
   gameDt is 0 even after the click, so the same NaN chain fires
   mid-session. Any fix must make the controller safe at dt 0
   itself. Gating only the title screen leaves freezeTime armed.
   This strengthens r5-10 safe rule 2: guard the division at the
   root, and keep the rig boundary finite checks.
3. Rig update receives real dt on title frames
   (`src/main.js:338` passes `dt`), so roll damps toward the NaN
   target immediately, before any click. The confirmation test in
   r5-10 holds: lean, roll, and rotation.z read NaN on the title
   screen with no click, and finite values under shot mode.

## Fix order endorsed

1. Guard acceleration division in the controller, matching the
   existing `velocity.y` guard pattern at line 204, or early
   return at dt 0 after proving the rest of update is idempotent
   there. Division guard is the smaller change.
2. Sanitize lean and speed01 at the rig boundary with finite
   checks and clamps, plus a dev warning so upstream bugs stay
   visible.
3. Acceptance test from r5-10 rule 10, with one addition: toggle
   freezeTime on and off mid-ride and confirm lean, roll, and
   rotation.z stay finite and the scene stays visible.
