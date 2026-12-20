# R9-071 Restart cleanliness

## Verdict

R restart is an in-place reset with three dirty edges. The worm hides correctly. The player keeps full surf speed, the camera keeps zoom, pitch, FOV and shake, and the timer starts counting before the player moves. Trail state survives untouched. Fix all of it inside the single ordered commit, keeping the in-place design and keeping position and facing.

## Evidence

- Wiring: `src/main.js:171` sets `spice.onRestart = () => { worm.reset(); rig.reset(); }`. Character, wake, spray, contact deform, cloth and post history receive no reset call.
- Spice: `src/game/spice.js:47-52` restart zeroes count, sets `timeLeft = 120`, clears `done` and the message, then places spice 55 m ahead via `_place(true)` at line 40. `started` keeps its old value. Worse, the key handler at lines 33-36 runs `restart()` and then sets `this.started = true`, so the fresh 120 s clock drains while the player stands still.
- Spice message timer: `src/game/spice.js:66` arms a bare `setTimeout` of 1400 ms with no stored handle. A collect just before R lets that timer fire inside the new run and clear a fresh message.
- Controller: `src/character/controller.js` has no reset method. Velocity, `surf`, `lean`, `carve`, `streak01` and `gaitPhase` all carry across R. Pressing R at the 19.5 m/s surf cap from line 27 restarts the run at full speed.
- Worm: `src/worm/worm.js:285-290` reset clears `_history`, zeroes `_emerge`, clears `_seeded` and hides the mesh. `_mouth`, `_wasSurf`, `_head` and `_texData` keep stale values. Visibility gating itself is sound: `_upload` at line 143 ties `isVisible` to `_emerge > 0.015`, and update lines 231-235 hide the mesh and return early while surf stays released. Anthony order holds after R, since a released right button keeps `_emerge` at 0. A held right button during R re-ramps `_emerge` at rate 2.0 from line 225, and history reseeds as a straight line behind facing at lines 242-244, which can disagree with a drifting velocity vector.
- Camera: `src/core/camera.js:215` reset sets `_first`, zeroes `groundLift` and `pivotVel`. Yaw, pitch, `distance`, `distanceTarget`, `fov`, `roll` and `trauma` survive. A zoomed-out 11.0 m arm from line 27, a pitched-down view and active shake all carry into the new run. The pivot itself snaps cleanly on the next update via `_first` at lines 126-129.
- Trail: `src/vfx/surfWake.js` exposes no reset. Its only freshness guard is `_maybeRestart` at lines 310-314, clearing `_count` after a 0.25 s gap in laid samples. R pressed mid-surf keeps the old wake spine, plume debt in `_plumeOwed` and `_driftOwed` from lines 121-122, plus live spray particles. Snow contact deform stamps and cloth verlet `pos`/`prev` in `src/character/cloth.js:68-69` also persist. TAA history reset exists at `src/post/postChain.js:442-444` and stays uncalled, which is correct while the player keeps position.

## Exact proposed change

1. `src/game/spice.js`: store the message timer as `this._msgTimer`, clear it in `restart()`, set `this.started = false` in `restart()`, and guard the key handler so KeyR returns before `started = true`. Refresh count, time and speed HUD text inside `restart()` so frame one already reads 0 / 12, 2:00, 0.
2. `src/character/controller.js`: add `reset()` zeroing `velocity`, `prevVelocity`, `acceleration`, `speed`, `speed01`, `surf`, `surfActive`, `lean`, `carve`, `streak01`, `gaitPhase`, `footfall` and `_prevSpeed`. Position, facing and `groundY` stay.
3. `src/worm/worm.js`: extend `reset()` with `this._mouth = 0; this._wasSurf = false;` and call `seedSpine()` plus `_upload()` while `_emerge` equals 0, so the texture holds a clean underground spine and `isVisible` stays false. Keep `_time` running for sway phase continuity.
4. `src/core/camera.js`: extend `reset()` with `pitch = 0.17`, `distance = 6.2`, `distanceTarget = 6.2`, `fov = 1.02`, `roll = 0`, `rollTarget = 0`, `trauma = 0`. Keep yaw, preserving the player view direction across R.
5. `src/vfx/surfWake.js`: add `reset()` setting `_count = 0`, `_active = false`, `_plumeOwed = 0`, `_driftOwed = 0`.
6. `src/main.js:171`: widen the hook to `spice.onRestart = () => { character.reset(); worm.reset(); rig.reset(); wake.reset(); };`

Held right button across R then behaves cleanly: speed starts at 0, surf blend rebuilds from 0, worm emerges from underground along facing, wake starts a fresh spine.

## Top risk

Scope creep toward a spawn teleport. Moving the player to origin would additionally demand cloth reseeding, deform buffer clearing, spray clearing and `post.resetHistory()`, and each missed system becomes a visible streak or a scarf snap. The in-place reset above avoids that whole class. Secondary risk: zeroing velocity while the right button stays held feels like a stall for roughly half a second while thrust rebuilds, so playtest that exact case before shipping.

## Test

1. Surf at full speed, hold right button, press R. Expect speed HUD 0, worm gone, then worm emerging ahead from underground as speed rebuilds, camera at 6.2 m, wake spine starting fresh behind the player.
2. Press R standing still, wait 5 s without input. Expect TIME still reads 2:00 and spice nav points 55 m ahead.
3. Collect a spice, press R within 1 s, collect again quickly. Expect the second SPICE message survives its full display window.
4. Zoom fully out, pitch down, carve hard for shake, press R. Expect framing back to pitch 0.17, distance 6.2 m, zero shake, yaw unchanged.
5. Release right button, press R, wait 3 s. Expect zero worm pixels and zero worm shadow in frame the whole time.
