# R9-073 Restart: spice reset, camera, trail, worm history

## Verdict

R currently resets the score, the worm, and part of the camera. The player, the wake trail, the terrain groove, spray, cloth, and camera shake all carry over. Pressing R mid-surf with right-click held brings the worm straight back at full speed, because surf state survives the reset. Fix inside the ONE commit with an in-place run reset: zero the controller motion, clear the wake spine, finish the camera reset, and latch surf off until right-click is released. Keep the player position. A teleport to spawn would drag cloth, TAA history, wake, and deformation into the change and risks a worse scarf artifact than the gate failure.

## Evidence

Spice (`src/game/spice.js`):
- KeyR calls `restart()` at line 34. The same handler sets `this.started = true` at line 35, after the restart call, so clearing `started` inside `restart()` alone would be overwritten in the same event.
- `restart()` lines 47-52: fires `onRestart`, sets count 0, timeLeft 120, done false, clears the message, and calls `_place(true)`. `_place` lines 41-45 puts the target 55 m ahead of the current position and facing, with random spread up to 0.55 rad. HUD numbers refresh next frame in `update()` lines 83-87, so the HUD itself is clean.
- `started` is never reset (set true at lines 32 and 35), so the 120 s timer starts ticking immediately after R. That reads as intended for a timed run. Keep it, and say so in the HUD copy if Anthony wants a ready state.
- The collect message timer at line 73 (`setTimeout` 1400 ms) survives restart. It checks `!this.done`, and restart sets done false, so a stale timer can erase a fresh "SPICE n / 12" message early if the player collects within 1.4 s of pressing R. Cosmetic, one-line guard.

Wiring (`src/main.js` line 171): `spice.onRestart = () => { worm.reset(); rig.reset(); };` That is the whole restart. Character, wake, spray, spells, post, and terrain deformation receive nothing.

Player (`src/character/controller.js`): the class has no reset method. Position, velocity, facing, surf blend, lean, carve, and gait all persist. `update()` line 120 re-reads `input.surf` every frame, and `input.js` lines 68-75 keep `input.surf` true while right-click stays held. So R during a held surf keeps speed up to 19.5 m/s (SURF_MAX line 31), keeps `surf` near 1, and the worm re-emerges on the next frames. Anthony's rule says the worm appears while holding the surf button, so the behaviour matches the letter of the rule and still reads as a failed restart: fresh timer, old run.

Worm (`src/worm/worm.js` lines 285-290): `reset()` clears `_history`, sets `_emerge = 0`, `_seeded = false`, and hides the mesh. This part is clean. Leftovers: `_wasSurf`, `_mouth`, `_time`, `_head`, and the stale spine in `_texData`. Each one is benign today. History reseeds as 40 points behind the head target at lines 254-257, `_writeSpine()` rewrites every station before `_upload()` shows the mesh, and visibility gates on `_emerge > 0.015` at line 155. `_wasSurf` staying true skips the fresh-press history clear at line 237, and the history is already empty, so the outcome matches. Set `_wasSurf = false` and `_mouth = 0` anyway for a deterministic state. Shadow and prepass casters register the same mesh (lines 44-46 and 83-92), so `isVisible = false` covers all three passes. Verify that assumption in the test below, since a stale above-ground spine in `_texData` would cast a slab shadow if any pass ignored visibility.

Camera (`src/core/camera.js` line 219): `reset()` sets `_first = true`, `groundLift = 0`, and zeroes `pivotVel`. The `_first` snap at lines 146-148 puts the pivot on the player next frame, which is exactly right. Survivors: yaw, pitch, distance, distanceTarget, fov, roll, trauma, shakeTime. Trauma keeps shaking the frame after R (decay 1.15/s at line 163, shake applied lines 204-209), roll keeps banking (line 159), and fov stays wide while it eases back at rate 3.2 (line 155). The surf pullback factor at line 185 follows `character.surf`, so the arm stays 1.38x long while surf survives. Yaw and pitch surviving is good: the player keeps their view direction across R.

Trail: `SurfWake` has no reset method. Spine state `_head`, `_count`, `_odo`, `_clock`, `_active` lives at `src/vfx/surfWake.js` lines 114-120 and keeps drawing while `_count >= 2` and amplitude passes at line 294. `_maybeRestart()` lines 310-314 clears the spine only when surf reactivates after a gap over 0.25 s. R mid-surf keeps one continuous wake wall across the restart boundary. The terrain groove has no clear path either: `src/terrain/deformation.js` zeroes its targets only in `warmUp()` from line 256, and the decay runs on a roughly 400 s scale (comment line 205). Spray particles likewise persist. A visible old groove after R is acceptable as world wear. A live wake wall still attached to the player is the part that reads broken.

Cloth (`src/character/cloth.js`): verlet state `pos` and `prev` (lines 69 and 101, integrated lines 469-473) has no reset. With an in-place restart, continuity is correct and the scarf keeps its current motion. With a teleport, the scarf would stretch across the map for several frames, feeding the rigid-strip gate complaint. Same logic for TAA: `PostChain.resetHistory()` exists at `src/post/postChain.js` lines 442-444, its comment names teleport as the use case, and nothing calls it on restart. In-place restart keeps history valid.

## Exact proposed change

All inside the ONE commit, five small edits:

1. `src/character/controller.js`: add `reset()` and a surf latch.
   - `velocity`, `prevVelocity`, `acceleration` set to (0,0,0); `speed = 0`, `speed01 = 0`, `surf = 0`, `surfActive = false`, `lean = 0`, `carve = 0`, `streak01 = 0`, `gaitPhase = 0`, `footfall = false`.
   - Keep `position` and `facing`.
   - Add `this._surfLatch = true` in reset. In `update()` line 120 area: if `_surfLatch` and `input.surf` is false, clear the latch; `surfActive = input.surf && !this._surfLatch`. Right-click must release and press again before the worm returns. Pointer lock loss and window blur already force `input.surf = false` (`input.js` lines 52-57 and 109-113), so the latch always clears.
2. `src/vfx/surfWake.js`: add `reset()`: `_count = 0`, `_active = false`, `_plumeOwed = 0`, `_driftOwed = 0`, `mesh.isVisible = false`. Keep `_odo` and `_clock` running so laid-sample ages stay monotonic.
3. `src/core/camera.js` line 219: extend reset to `trauma = 0`, `roll = 0`, `rollTarget = 0`, `fov = this.baseFov` (1.02), `distance = this.distanceTarget`. Keep yaw, pitch, and distanceTarget so the player's view and zoom survive.
4. `src/worm/worm.js` lines 285-290: add `_wasSurf = false` and `_mouth = 0`.
5. `src/main.js` line 171: `spice.onRestart = () => { character.reset(); worm.reset(); wake.reset(); rig.reset(); };`
6. Optional cosmetic, `src/game/spice.js` line 73: store the timeout id and clear it in `restart()`, or stamp messages with a run counter and let the timer check it.

Expected result: R stops the player in place, worm gone until a fresh right-click press, wake wall gone, camera steady at normal fov with the player's yaw, pitch, and zoom kept, score 0/12, timer 2:00 already counting, target 55 m ahead of facing.

## Top risk

Scope creep toward a spawn teleport. The moment position jumps, cloth verlet state, TAA history, wake spine, deformation window centre, and spray all need matching resets, and any missed one shows as a stretched scarf, a smeared frame, or a wall swept across the field. That is five systems to get right in one commit with one screenshot gate. The in-place reset touches motion state only and leaves every spatial history valid. If Anthony later wants spawn restart, land it as its own change with cloth reseed plus `post.resetHistory()` plus wake and deformation clears, tested separately.

Second risk, smaller: the surf latch could feel like a dead button if a player holds right-click through R and expects instant surf. The release-and-press requirement matches the fresh-run reading of R, and the worm rule stays intact.

## Test

Player POV screenshots, per Anthony's game-build rule:
1. Surf at speed with worm up and wake wall behind, hold right-click, press R. Screenshot at R+0.2 s: worm absent, wake absent, speed reads 0, timer 2:00, count 0/12, camera unshaken. Keep holding right-click for 2 s: worm stays absent.
2. Release right-click, press again: worm emerges head first ahead of the player, wake starts as a fresh spine at the player.
3. Press R while standing still after a run: old groove may remain in the sand, no wake wall, no worm shadow slab on the ground, scarf hangs with normal drape.
4. Collect a spice, press R within 1 s, collect the new target fast: the SPICE message survives its full display time.
5. Console check during the sequence: no `[worm] non-finite spine value` warning, and `SNOWFLOW.worm._history.length` reads 0 right after R.
