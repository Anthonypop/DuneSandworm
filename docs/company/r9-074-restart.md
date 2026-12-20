# R9-074 Restart cleanliness

## Verdict

R currently resets the spice timer in place and hides the worm for a moment. It leaves the rider, surf state, wake trail, cloth, camera framing, and temporal history carrying pre-restart values. A clean restart needs one coordinated reset across those systems, plus a release latch so a held right mouse button cannot re-summon the worm in the same hold. Ship every item below inside the single planned commit.

## Evidence

- `src/game/spice.js:47-52`: `restart()` calls `onRestart`, zeroes `count`, restores `timeLeft = 120`, clears `done` and the message, then places the first target 55 m ahead through `_place(true)` at lines 38-46. The character stays wherever it was.
- `src/main.js:170-171`: the whole restart hook is `worm.reset(); rig.reset();`. Controller, wake, figure cloth, and post history receive no reset call.
- `src/character/controller.js:48-107`: position, velocity, facing, `surf`, `surfActive`, lean, carve, streak, and gait all hold live state. The class defines no reset method. `update()` at lines 119-123 copies `input.surf` into `surfActive` every frame and eases `surf` back toward 1 while the button stays held, so R during a surf keeps speed near the 19.5 m/s cap from line 32 and re-enters surf immediately.
- `src/worm/worm.js:285-290`: `reset()` clears `_history`, sets `_emerge = 0`, sets `_seeded = false`, hides the mesh. It leaves `_wasSurf`, `_mouth`, `_time`, `_head`, and the uploaded spine texture untouched. Lines 224-228 derive emergence from `ch.surfActive` each frame, so a held button ramps `_emerge` back up at rate 2.0 right after restart and `_upload()` at line 145 shows the mesh once `_emerge > 0.015`. Anthony's rule holds during a fresh press; restart during an existing hold breaks the clean-spawn expectation.
- `src/core/camera.js:219`: `reset()` sets `_first = true`, `groundLift = 0`, and zeroes `pivotVel`. The `_first` snap at lines 134-136 correctly prevents a spring sweep across the map. Yaw, pitch, distance, distance target, FOV, roll, trauma, and shake time keep their pre-restart values, so spawn framing after R depends on wherever the player left the camera. Constructor spawn values sit at lines 51-55 and 65-69: yaw 2.4, pitch 0.17, distance 6.2, FOV 1.02, roll 0.
- `src/vfx/surfWake.js:98-121, 284-314`: the wake trail lives in a spine ring with `_count`, `_head`, `_odo`, and `_clock`. No public reset exists. `_maybeRestart()` clears `_count` only when the last sample is older than 0.25 s at the next active frame, so R during continuous surfing keeps the old trail attached to the new run. A teleport without a wake reset stretches one wall across the gap between old and new positions.
- `src/character/character.js:342-346, 376-395`: cloth settles onto the skeleton through `_settleCloth()` with `p.prev.set(p.pos)`, which zeroes verlet velocity. That path runs once through `_needSettle`. Restart never re-arms it, so a teleport leaves scarf particles at the old location and the solver drags them across the map.
- `src/post/postChain.js:441-444`: `resetHistory()` exists for teleports and sets `_historyValid = 0`. Restart never calls it, so TAA reprojects the pre-restart frame into the spawn frame and ghosts for the first frames.
- `src/game/spice.js:32-36`: the R listener lacks an `e.repeat` guard, so holding R restarts repeatedly. The same handler sets `started = true` after `restart()` returns, and `update()` at lines 57-62 starts draining the fresh 120 s immediately.
- `src/game/spice.js:70`: the pickup message timeout holds no generation token, so a timeout queued before restart can clear a message earned after restart.

## Exact proposed change

1. `src/character/controller.js`: add `reset()` restoring spawn state: `position.set(0, terrain.heightAt(0, 0), 0)`, velocity, prevVelocity, and acceleration zeroed, `facing = 0`, `speed = 0`, `speed01 = 0`, `surf = 0`, `surfActive = false`, `lean = 0`, `carve = 0`, `streak01 = 0`, `gaitPhase = 0`, `stepping = true`, `footfall = false`. Add a `_surfLatch` flag set from `input.surf` inside `reset()`; in `update()` line 120, clear the latch once `input.surf` reads false, and compute `surfActive = input.surf && !this._surfLatch`. One release and fresh press restores surfing.
2. `src/worm/worm.js:285-290`: extend `reset()` with `this._wasSurf = false; this._mouth = 0;` and keep `_time` running so shader undulation phase stays continuous. The controller latch already gates re-emergence, and history reseeds aligned to facing through lines 240-242 on the next fresh press.
3. `src/core/camera.js:219`: extend `reset()` to restore spawn framing: `yaw = 2.4`, `pitch = 0.17`, `distance = 6.2`, `distanceTarget = 6.2`, `fov = this.baseFov`, `roll = 0`, `rollTarget = 0`, `trauma = 0`, keeping `_first = true`, `groundLift = 0`, and zeroed `pivotVel`.
4. `src/vfx/surfWake.js`: add `reset()` setting `_count = 0`, `_active = false`, `_plumeOwed = 0`, `_driftOwed = 0`, and `mesh.isVisible = false`. Keep `_odo` and `_clock` monotonic so retire-age maths stays valid for later samples.
5. `src/character/character.js`: add `resetCloth()` setting `this._needSettle = true`, reusing `_settleCloth()` on the next update so scarf particles land on the skeleton at spawn with zero velocity.
6. `src/main.js:171`: widen the hook to `spice.onRestart = () => { character.reset(); worm.reset(); rig.reset(); wake.reset(); figure.resetCloth(); post.resetHistory(); };`. Order matters: the controller teleports first, then worm, camera, trail, cloth, and TAA history clear against the new position. `spice.js` already places the first target after the callback at line 51, so the 55 m target lands ahead of spawn facing.
7. `src/game/spice.js:33-36, 47-52`: guard the handler with `if (e.repeat) return;`, return right after handling KeyR, and set `this.started = false` inside `restart()` so the 120 s clock waits for the next pointer or key input. Add a `this._msgGen` counter incremented in `restart()` and captured by the line 70 timeout, clearing the message only when the generation still matches.

Terrain deformation grooves and spray particles stay as world history; they fade through their own lifetimes and read as previous-run traces in the sand.

## Top risk

The surf latch touches the core control loop. A latch bug locks surfing out entirely until reload, which kills the main verb of the game. Keep the latch logic to the two lines in item 1, and verify release plus fresh press in the test below before merging anything else on top.

## Test

Player POV screenshots at each step. Surf at full speed with the worm up, hold right mouse, press R: rider stands at spawn at speed 0, worm absent, wake trail gone, scarf settled on the body, camera at spawn framing, HUD reads 0 / 12 and 2:00 with the clock paused, first spice marker ahead. Keep holding right mouse for 3 s: worm stays underground and speed stays 0. Release, then hold right mouse again: worm emerges head first and surfing resumes. Repeat R three times in a row and once while holding R down: one restart per press, identical spawn frame each time, zero ghosting in the first second.
