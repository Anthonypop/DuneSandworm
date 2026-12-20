# R9-079 Restart cleanliness

## Verdict

R currently resets the spice counter, the worm history, and the camera pivot. Momentum, surf state, camera shake and zoom, wake trail, and the started flag all survive. Worst case: hold right-click, press R, and the worm re-emerges on the next frames from a cleared history while the player still carries full surf speed. Define R as an in-place run reset with a worm hold-off latch: the worm stays underground after R until right-click is released and pressed again. Keep player position and facing, so cloth, spray, and terrain deformation need no teleport handling.

## Evidence

- `src/game/spice.js:47-52` restart clears count, timeLeft (120), done, message, and places a fresh target. `started` stays true, and the key handler at `src/game/spice.js:33-36` sets `started = true` right after calling restart, so the new timer runs immediately. Spawn behaviour differs: `started` begins false at line 6 and waits for first input at lines 32-36.
- `src/game/spice.js:33-36` has no repeat guard, so holding R restarts repeatedly and rerolls the target each repeat. `src/core/input.js:94` shows the guard pattern already used elsewhere.
- `src/game/spice.js:70` schedules a message clear 1400 ms after pickup with no stored handle. Pressing R inside that window lets the old timer clear a fresh message early.
- `src/game/spice.js:38-46` places the restart target 55 m from the current position with spread plus or minus 0.55 rad around current facing. R is an in-place reset by construction.
- `src/main.js:171` wires restart to `worm.reset()` and `rig.reset()` only. Character, wake, spray, and deformation receive no reset call. Spawn position lives at `src/main.js:131-132` and restart never returns there.
- `src/worm/worm.js:285-290` reset clears `_history`, `_emerge`, `_seeded`, and visibility. `_wasSurf`, `_mouth`, and `_head` survive. With right-click held, `src/worm/worm.js:224-228` reads surfWant 1, skips the fresh-press history clear because `_wasSurf` is still true, and ramps `_emerge` at rate 2.0. Visibility returns once `_emerge` passes 0.015 at `src/worm/worm.js:145` and `src/worm/worm.js:231`. The history reseeds as 40 straight points at `src/worm/worm.js:241-244`, so the slab-style straight body is the expected restart look.
- Worm texture staleness is safe: `_seeded = false` forces `seedSpine()` at `src/worm/worm.js:236` before the next `_writeSpine()` and `_upload()`, and the mesh stays invisible until emergence.
- `src/core/camera.js:219` reset sets `_first`, `groundLift = 0`, and zero pivot velocity. Yaw, pitch, distance, distanceTarget, fov, roll, and trauma survive, against spawn values yaw 2.4, pitch 0.17, distance 6.2, fov 1.02 at `src/core/camera.js:51-66`. A zoomed-in, shaking, banked camera stays zoomed-in, shaking, and banked after R, which keeps the clip-inside-worm framing alive across restart.
- `src/vfx/surfWake.js` has no reset method. `_maybeRestart()` at lines 310-314 clears the spine only when the newest sample is older than 0.25 s at surf re-entry. R during active surf keeps `_count`, `_active`, `_plumeOwed`, and `_driftOwed` (fields at lines 114-120), so the old trail continues into the new run. Trail life is 0.88 s at line 55, so the leak is brief and still visible.
- `src/character/controller.js` has no reset method. Velocity, surf blend, lean, carve, and streak survive R, with surf re-read from input every frame at line 120 (`this.surfActive = input.surf`).

## Exact proposed change

One commit, five small edits.

1. `src/game/spice.js` restart and key handler:
   - Store the message timer as `this._msgTimer` at line 70 and clear it in restart.
   - Restart sets `this.started = false`, matching spawn.
   - Key handler: `if (e.code === "KeyR") { if (!e.repeat) this.restart(); return; }` placed before `this.started = true`, so R itself never starts the timer and holding R fires once.
   - Restart message: `this.elMsg.textContent = this.ch.surfActive ? "RELEASE + HOLD RMB" : "";`
2. `src/worm/worm.js` reset plus latch:
   - Add `this._holdOff = false;` beside `_emerge` at line 43.
   - Reset becomes: history length 0, `_emerge = 0`, `_mouth = 0`, `_seeded = false`, `_wasSurf = false`, `_holdOff = !!(this.controller && this.controller.surfActive)`, mesh invisible. Keep `_time` running so undulation phase stays continuous.
   - In update, replace the surfWant line with: `if (!ch.surfActive) this._holdOff = false; const surfWant = ch.surfActive && !this._holdOff ? 1 : 0;`
3. `src/core/camera.js:219` reset expands to known framing while keeping yaw:
   - `reset() { this._first = true; this.groundLift = 0; this.pivotVel.set(0,0,0); this.pitch = 0.17; this.distance = 6.2; this.distanceTarget = 6.2; this.fov = this.baseFov; this.roll = 0; this.rollTarget = 0; this.trauma = 0; }`
   - Yaw stays, so the player keeps their heading view. Distance 6.2 restores spawn clearance from worm and scarf.
4. `src/vfx/surfWake.js` add reset, keep clocks monotonic:
   - `reset() { this._count = 0; this._active = false; this._plumeOwed = 0; this._driftOwed = 0; this.mesh.isVisible = false; }`
   - `_clock` and `_odo` keep running, since `_laid` and `_travel` comparisons at lines 310-314 and 364-370 depend on monotonic values.
5. `src/character/controller.js` add reset, and wire everything in `src/main.js:171`:
   - Controller reset zeroes velocity, prevVelocity, acceleration, speed, speed01, surf, lean, carve, streak01, and sets surfActive false. Position, facing, and gaitPhase stay.
   - `spice.onRestart = () => { character.reset(); worm.reset(); rig.reset(); wake.reset(); };`
   - Order matters little here since spice places its target after onRestart at `src/game/spice.js:48-51`, using unchanged position and facing.
   - Spray, cloth, and terrain deformation stay untouched: position never teleports, particles and grooves decay on their own, and cloth settles around a stopped rider.

## Top risk

The hold-off latch can read as a broken worm: a player holding right-click through R sees speed drop to zero and no worm until they release and press again. The HUD message covers the instruction, and the behaviour matches the surf-gated rule exactly. Secondary risk: zeroing velocity while right-click stays held means surf thrust rebuilds speed and lays a fresh wake before the worm returns. That sequence reads as riding first, worm second, and the test below checks the feel.

## Test

1. Hold right-click, surf 5 s to full speed, press R while still holding. Expect: worm invisible and stays invisible, wake gone, speed 0, timer shows 2:00 and stays frozen, message reads RELEASE + HOLD RMB, camera distance back to spawn framing with no shake.
2. Release right-click, press and hold again. Expect: worm emerges head first from a fresh history, wake lays a new spine with no wall sweeping from the old trail.
3. Press R while idle. Expect: timer holds at 2:00 until WASD or a click, then counts down. First spice sits about 55 m ahead per the nav readout.
4. Hold R for 2 s. Expect: one restart only, nav distance stable, no target reroll.
5. Collect a spice, press R within 1 s, collect the next spice quickly. Expect: the SPICE message survives its full display window.
6. Console check via the exposed handles at `src/main.js:300` SNOWFLOW global: after R with right-click held, `SNOWFLOW.worm._emerge === 0`, `SNOWFLOW.worm._history.length === 0`, `SNOWFLOW.wake._count === 0`, `SNOWFLOW.rig.distance === 6.2`, `SNOWFLOW.rig.trauma === 0`, `SNOWFLOW.character.speed === 0`. Spice has no exposed handle, so HUD values cover that side.
