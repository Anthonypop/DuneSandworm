# R9-078 Restart cleanliness

## Verdict

R restart is a score reset with two partial system resets attached. The player, the wake trail, the terrain groove, the cloth state, and most camera state survive restart untouched. Holding right click through R brings the worm straight back with a freshly straightened body, which breaks the clean spawn Anthony ordered: worm visible only while holding the surf button, from a fresh press.

## Evidence

- `src/game/spice.js:47-52` restart() resets count, timeLeft, done, message, and target placement. `started` stays true, so the 120 second clock runs from the R press itself. The keydown handler at `spice.js:33-36` also sets `started = true` right after restart. The pickup message timeout at `spice.js:69` keeps no handle, so a timeout armed before R can erase a message shown after R.
- `src/main.js:171` wires the whole restart hook to `worm.reset(); rig.reset();`. Character position, velocity, facing, surf blend, wake, contact, cloth, and spray receive no reset call. Restart therefore happens in place, at full surf speed, wherever the player already is.
- `src/worm/worm.js:285-290` reset() clears `_history`, zeroes `_emerge`, clears `_seeded`, hides the mesh. It leaves `_mouth`, `_time`, `_head`, `_wasSurf`, and the spine texture contents stale. With right click still held, `worm.js:225-228` reads surfWant 1, `_wasSurf` is already true so the fresh press history clear at line 226 stays skipped, `_emerge` ramps back at rate 2.0, and `worm.js:243-245` rebuilds history as 40 straight samples spaced 1.8 m. The worm resurfaces within roughly half a second of R with zero new input.
- `src/core/camera.js:219` reset() sets `_first`, zeroes `groundLift`, zeroes `pivotVel`. Yaw, pitch, distance, distanceTarget, fov, roll, and trauma keep their pre-restart values (constructor defaults at `camera.js:51-82`: yaw 2.4, pitch 0.17, distance 6.2, fov 1.02). The pivot snap at `camera.js:134-136` fires once, then the spring resumes from whatever angle and zoom the player left behind. A camera clipped inside the worm or scarf at R press keeps that same angle after restart.
- Trail state survives whole. `src/vfx/surfWake.js:310-314` clears the wake spine only when a new surf run starts more than 0.25 s after the last laid sample, so R during a run keeps the ribbon and keeps appending to it. `src/character/snowContact.js:55-57` keeps `_prevX/_prevZ` and `_sinceSplat`, and the terrain deformation field has no clear or reset method anywhere under `src/terrain/`, so the carved groove persists across restarts. Cloth Verlet state in `src/character/cloth.js:383-395` (panel pos and prev arrays) also persists, which matters the moment restart gains a teleport: prev minus pos becomes a huge false velocity and the scarf streaks across the map.

## Exact proposed change

One coordinated reset, all values explicit, inside the single commit:

1. `src/main.js:171` becomes one ordered hook: character reset first, then worm, wake, contact, cloth, camera, spice last so `_place(true)` reads final spawn facing.
2. Character: `position.set(0, terrain.heightAt(0, 0), 0)`, `velocity.set(0, 0, 0)`, `facing = 0`, `surf = 0`, `surfActive = false`, `speed = 0`, matching spawn setup at `main.js:130-132` and defaults at `controller.js:48-59`.
3. Worm `reset()` gains `_mouth = 0`, `_head.set(0, 0, 0)`, plus a hold-off latch: `_holdOff = true`. In `update`, while `_holdOff` is true and surfWant is 1, keep `_emerge = 0` and mesh hidden. Clear `_holdOff` on the first frame surfWant reads 0. A fresh right click press after release is then the only route back to a visible worm. Also call `seedSpine()` then `dataTex.update(this._texData)` inside reset so the GPU spine holds the underground seed instead of the last riding pose, protecting shadow and prepass casters registered at `worm.js:47-49` and `worm.js:80-90`.
4. Camera `reset()` gains `yaw = 2.4`, `pitch = 0.17`, `distance = 6.2`, `distanceTarget = 6.2`, `fov = 1.02`, `roll = 0`, `rollTarget = 0`, `trauma = 0`, restoring constructor framing exactly.
5. Wake gains `reset()`: `_count = 0`, `_active = false`, `_plumeOwed = 0`, `_driftOwed = 0`, `mesh.isVisible = false`. Contact gains `reset(x, z)`: `_prevX = x`, `_prevZ = z`, `_sinceSplat = 0`. Deformation field gains `clear()` zeroing its state buffer and marking the region dirty for re-upload. Cloth gains `reset()` copying each panel pos into prev, zeroing Verlet velocity after the teleport.
6. Spice `restart()` gains `started = false`, a stored message timeout handle cleared on restart, and immediate HUD writes for count 0 / 12 and time 2:00 so the HUD never shows stale values for a frame. The keydown handler sets `started = true` only for keys other than KeyR.

## Top risk

The teleport is the dangerous half of this change. Every system holding world-space history (wake spine, contact prev point, cloth prev arrays, worm history, camera pivot) will draw or simulate a streak from the old position to spawn if even one reset is missed or ordered after its update runs. The ordered hook plus same-frame resets for all five history holders is the guard. Verify ordering against the frame loop in `main.js` before committing.

## Test

1. Surf at speed holding right click, press R without releasing: player stands at spawn, worm stays hidden, wake and groove gone, camera at default framing, HUD reads 0 / 12 and 2:00 with the clock stopped.
2. Release right click, press it again: worm emerges head first from underground, body aligned to facing, camera clear of worm and scarf.
3. Press R while walking, while airborne in a carve, and twice in a row: identical clean spawn each time, no scarf streak, no wake wall sweeping across the field.
4. Collect one spice, press R inside the 1.4 s message window, collect again quickly: the second message survives its full display time.
