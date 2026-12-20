# R9-072 Restart cleanliness

## Verdict
FAIL. R resets the spice counter, timer, worm visibility, and camera pivot. R leaves the rider position, velocity, surf blend, camera orientation, wake trail, terrain groove, spray, and cloth particles carrying pre-restart state. A restart during a fast surf therefore continues the same run with a fresh timer. A future teleport added on top of the current reset would stretch cloth and could join the old wake spine to the new spawn.

## Evidence
- `src/game/spice.js:32-36`: any keydown sets `started = true`, including the R keydown itself. The handler ignores `e.repeat`, so holding R fires repeated restarts and repeatedly rerolls the first spice bearing.
- `src/game/spice.js:47-52`: `restart()` calls `onRestart`, sets `count = 0`, `timeLeft = 120`, `done = false`, clears the message, and places spice 55 m ahead. `started` keeps its old value, so the 120 s clock drains immediately after R even while the player reads the HUD.
- `src/game/spice.js:71`: the pickup message timeout id goes unstored. A timeout from the old run can clear a message belonging to the new run inside the 1400 ms window.
- `src/main.js:171`: the whole restart wiring is `spice.onRestart = () => { worm.reset(); rig.reset(); }`. Wake, contact, spray, figure cloth, spells, and character receive zero reset calls.
- `src/character/controller.js:44-105`: position, velocity, facing, `surf`, `surfActive`, lean, carve, gait phase, and speed all live on the controller. The class exposes zero `reset()` method. At SURF_MAX 19.5 m/s (`controller.js:32`), R preserves full momentum.
- `src/worm/worm.js:285-290`: `reset()` clears `_history`, sets `_emerge = 0`, clears `_seeded`, and hides the mesh. `_wasSurf`, `_mouth`, `_time`, `_head`, and the stale `_texData` spine keep old values. Visibility gating at `worm.js:145` and `worm.js:231-235` keeps the stale spine off screen while emerge stays at or under 0.015, so the stale texture stays invisible in practice.
- `src/worm/worm.js:224-228`: emerge follows `ch.surfActive` with rise rate 2.0 and fall rate 2.6. Holding right-click through R re-emerges the worm within roughly 0.5 s, matching the surf-only order. Releasing right-click keeps the worm hidden. This part already satisfies the order.
- `src/core/camera.js:219`: `reset()` sets `_first = true`, `groundLift = 0`, and zeroes `pivotVel`. Yaw, pitch, distance, distanceTarget, fov, roll, and trauma persist. Spawn values sit at `camera.js:51-55` and `camera.js:66-82`: yaw 2.4, pitch 0.17, distance 6.2, fov 1.02, trauma 0. R at pitch 1.05 with trauma 1.0 keeps the steep shaking frame.
- `src/vfx/surfWake.js:114-120`: wake state is `_head`, `_count`, `_odo`, `_clock`, `_active`, `_plumeOwed`, `_driftOwed`. Zero reset method exists. `surfWake.js:311-313` clears `_count` only when the next surf activation arrives more than 0.25 s after the last laid sample. Pressing R and surfing inside 0.25 s continues the old spine. Samples retire by LIFE at `surfWake.js:365-368`, so the old trail stays visible for seconds after R.
- `src/terrain/deformation.js:189-256`: the deformation field decays over roughly 400 s and exposes zero clear path. The carved groove from the old run persists across R.
- `src/character/cloth.js:401-430` and `cloth.js:456-495`: cloth particles store world-space `pos` and `prev`, integrated by verlet velocity `pos - prev`. Zero cloth reset exists. Any spawn teleport without a cloth translation or reseed drags the scarf across the map as a rigid strip, matching the gate symptom.

## Exact proposed change
One commit, five small edits:

1. `src/game/spice.js`: store the message timeout as `this._msgTimer`, clear it in `restart()`, set `this.started = false` in `restart()`, and guard the key handler with `if (e.repeat) return;` before the KeyR check. Order inside `restart()`: clear timer, call `onRestart`, then zero count, set `timeLeft = 120`, `done = false`, `started = false`, clear message, `_place(true)`. Placing spice after `onRestart` matters once `onRestart` teleports the rider, because `_place` reads `ch.position` and `ch.facing` at `spice.js:39-45`.
2. `src/character/controller.js`: add `reset(x, y, z)` setting position to spawn, velocity and prevVelocity and acceleration to 0, `facing = 0`, `speed = 0`, `speed01 = 0`, `surf = 0`, `surfActive = false`, `lean = 0`, `carve = 0`, `streak01 = 0`, `gaitPhase = 0`, `footfall = false`, `groundY = y`.
3. `src/core/camera.js:219`: extend `reset()` to yaw 0, pitch 0.17, distance 6.2, distanceTarget 6.2, fov 1.02, roll 0, rollTarget 0, trauma 0, plus the existing `_first = true`, `groundLift = 0`, `pivotVel` zero. Yaw 0 puts camera forward along +Z, matching rider facing 0 and the spice placed ahead, with the camera 6.2 m behind the rider. Spawn yaw 2.4 frames the rider from the side and feeds the camera-inside-worm complaint.
4. `src/worm/worm.js:285-290`: add `this._wasSurf = false; this._mouth = 0;` to `reset()`. Keep `_time` running, since sway phase continuity costs nothing. Keep `_texData` stale, since the emerge gate hides it until `_writeSpine` rewrites every station.
5. `src/vfx/surfWake.js`: add `reset()` setting `_count = 0`, `_active = false`, `_plumeOwed = 0`, `_driftOwed = 0`, `mesh.isVisible = false`. Keep `_clock` and `_odo` running so laid timestamps stay monotonic.
6. `src/main.js:171`: wire `spice.onRestart = () => { character.reset(0, terrain.heightAt(0, 0), 0); worm.reset(); wake.reset(); rig.reset(); figure.translateCloth(dx, dy, dz); }` where dx, dy, dz equal spawn minus the rider position captured before `character.reset`. `translateCloth` adds the delta to every panel `pos` and `prev` array, preserving scarf shape and verlet velocity. Terrain groove and spray keep decaying naturally, since both read as world history and fade on their own clocks.

## Top risk
Teleporting the rider while any world-space history survives creates a visible artifact joining old and new locations. Cloth `pos`/`prev`, wake spine samples, worm `_history`, and spell ribbons all carry world coordinates. The proposal covers cloth, wake, and worm. Spell ribbons and crystals stay unreset, so R during an active cast leaves spell geometry at the old location for its remaining lifetime. Mitigation inside the same commit: also call the spell system clear path if one exists, else accept the short-lived residue and record it as a known gap.

## Test
1. Surf at full speed holding right-click, press R, release right-click. Expect rider at spawn, speed HUD 0, worm hidden, camera behind rider at 6.2 m, timer frozen at 2:00 until the next input, spice nav near 55 m ahead.
2. Hold R for 2 s. Expect exactly one restart, stable spice bearing, timer still 2:00.
3. Surf, press R, immediately hold right-click. Expect worm emergence from the sand ahead of the rider within roughly 0.5 s, wake spine starting at spawn with zero wall sweeping from the old location, scarf hanging at the neck with zero stretch across the map.
4. Collect one spice, press R inside 1.4 s, collect the next spice fast. Expect the new pickup message to survive its full display window.
5. Zoom fully out, pitch fully down, press R. Expect distance 6.2, pitch 0.17, level horizon, zero shake.
