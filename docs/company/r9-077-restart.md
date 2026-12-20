# R9-077 Restart: spice, camera, trail, worm history

## Verdict

R restart is a score reset with two partial helpers attached. It leaves the held surf input live, the wake trail standing, the camera yaw and zoom wherever the player left them, and two worm flags stale. Pressing R while holding right-click makes the worm sink for a fraction of a second and rise again on a fresh spine, so the restart reads as a glitch. One coordinated commit can make R mean one clean thing: score and timer reset, worm underground until a fresh right-click press, wake trail gone, camera reframed behind the rider. Character position, facing, and velocity stay untouched, which keeps cloth, terrain deformation, and the figure pose continuous and keeps the change small.

## Evidence

- `src/game/spice.js:32-36` registers its own keydown listener. KeyR calls `restart()`, then the same handler sets `this.started = true`, so the fresh 120 second timer starts burning on the restart keypress itself. The handler also ignores `e.repeat`, so holding R re-runs restart and re-rolls the target placement for as long as the key is down.
- `src/game/spice.js:47-52` restart clears count, time, done flag, and message, then places the first target 55 m ahead of current facing via `_place(true)` at lines 39-46. `started` keeps its old value. The 1400 ms message timeout armed at line 71 keeps its handle nowhere, so a collect message timer from the old run can blank a message in the new run.
- `src/main.js:171` wires the whole restart to `worm.reset(); rig.reset();`. Wake, post history, and input sit outside the wire. Character spawn happens once at `src/main.js:131-132`; restart performs zero teleport, so every system keyed to world position keeps its state by design or by accident.
- `src/worm/worm.js:285-290` reset clears `_history`, zeroes `_emerge`, clears `_seeded`, and hides the mesh. `_wasSurf` and `_mouth` keep stale values. `_wasSurf` matters: the fresh-press history clear at `src/worm/worm.js:226` keys off it, so a reset during a held surf skips that branch on the next frame. History is already empty in that path, so the visible cost is small, and the flag still lies about the state.
- `src/worm/worm.js:224-228` derives `surfWant` straight from `ch.surfActive`, and `src/character/controller.js:120` copies `input.surf` into `surfActive` every frame. `src/core/input.js:68-75` sets `input.surf` true on right mousedown and false on mouseup. A held button through an R press therefore keeps `surfWant` at 1, `_emerge` climbs back at rate 2.0, and the worm reappears within roughly half a second of the restart.
- `src/core/camera.js:219` reset sets `_first`, zeroes `groundLift`, and zeroes `pivotVel`. Yaw, pitch, distance, distanceTarget, fov, roll, and trauma survive. Constructor values at `src/core/camera.js:51-55` are yaw 2.4, pitch 0.17, distance 6.2, while character facing starts at 0 (`src/character/controller.js:53`), so even a spawn restart leaves the camera looking across the rider instead of behind the rider. The `_first` pivot snap at `src/core/camera.js:134-136` teleports the pivot, and TAA history keeps blending the old frame until it rejects it; `resetHistory()` exists at `src/post/postChain.js:441-444` for exactly this case and restart never calls it.
- `src/vfx/surfWake.js:281-294` keeps drawing the wake spine while count and amplitude allow. Its only restart logic, `_maybeRestart()` at lines 310-314, clears the spine when a new surf starts more than 0.25 s after the last sample. After R, the old trail stands in the sand and keeps shedding plume until it retires on age. The class exposes `setEnabled` at line 256 and zero reset method.
- Terrain deformation grooves and spray particles also survive R. Deformation decay runs on a roughly 400 s timescale per `src/terrain/deformation.js:205`, so old grooves read as world history. Clearing them needs a GPU buffer pass, which belongs outside this commit.

## Exact proposed change

Five files, one commit, values taken from existing constructor and tuning constants.

1. `src/game/spice.js`: guard repeats and stop the timer from self-starting.
   - Keydown handler becomes: `if (e.code === "KeyR") { if (!e.repeat) this.restart(); return; }` followed by the existing `this.started = true;` for other keys.
   - `restart()` sets `this.started = false;` alongside count 0, timeLeft 120, done false.
   - Store the message timer as `this._msgTimer`, clear it in `restart()` and before arming a new one at the collect site, keeping the 1400 ms duration.
2. `src/main.js:171`: widen the wire to one line: `spice.onRestart = () => { input.surf = false; worm.reset(); wake.reset(); rig.reset(character.facing); post.resetHistory(); };` Setting `input.surf = false` latches surf off until the player releases and presses right-click again, because `src/core/input.js:68-71` raises the flag solely on a fresh mousedown. `input`, `wake`, `character`, and `post` are all in scope at that line already.
3. `src/worm/worm.js:285-290`: reset also sets `this._wasSurf = false;` and `this._mouth = 0;`, then calls `this.seedSpine(); this._upload();` so the data texture holds an underground spine at the current position instead of stale stations from the old run. `_upload()` at line 145 keeps the mesh hidden while `_emerge` is 0. `_time` keeps running so undulation phase stays continuous.
4. `src/core/camera.js:219`: `reset(yaw)` sets `this.yaw = yaw; this.pitch = 0.17; this.distance = 6.2; this.distanceTarget = 6.2; this.fov = this.baseFov; this.roll = 0; this.rollTarget = 0; this.trauma = 0;` plus the existing `_first`, `groundLift`, and `pivotVel` lines. Pitch and distance match the constructor values at lines 52-55; yaw comes from character facing so the worm head target 13 m ahead (`src/worm/worm.js:148-155`) lands in frame on the next surf press.
5. `src/vfx/surfWake.js`: add `reset() { this._count = 0; this._active = false; this._plumeOwed = 0; this._driftOwed = 0; this.mesh.isVisible = false; }` beside `setEnabled`. `_odo` and `_clock` keep their values so travel and laid-time comparisons stay monotonic for the next spine.

Deliberately unchanged: character position, facing, velocity, and surf blend. With `input.surf` latched off, `src/character/controller.js:123` eases surf to 0 at rate 3.4 and walk deceleration bleeds speed over roughly 0.65 s from full surf, so the rider glides to a stop with cloth and pose intact.

## Top risk

The camera yaw snap to facing is the one visible teleport in the change. A player who presses R while looking sideways gets an instant reframe, and `post.resetHistory()` trades TAA ghosting for two frames of raw aliasing while history refills (`src/post/postChain.js:436-438`). Both effects land in the same frame as the worm sinking and the HUD resetting, which reads as a deliberate restart cut. The risk to watch in testing is motion discomfort or a one-frame scarf and figure pop from the new viewpoint, since cloth simulation itself keeps running untouched.

## Test

1. Surf for 10 s, keep right-click held, press R once. Within one frame: worm invisible and staying underground while the button stays held, wake trail gone, HUD reads 0 / 12 and 2:00, nav target near 55 m, camera behind the rider at distance 6.2. Wait 3 s with no input; timer still reads 2:00.
2. Release right-click, press it again. Worm emerges head first ahead of the rider, body aligned to facing, fresh wake spine starting at the rider with zero wall sweeping across the old trail.
3. Hold R for 2 s. Target distance and bearing stay fixed after the first press, proving the repeat guard.
4. Collect one spice, press R inside the 1400 ms message window, then collect again. The second message survives its full window.
5. Press R at spawn before any surf. Same clean state, zero console warnings from the worm spine guard, timer frozen until the first pointer or key input.
6. Repeat step 1 at full surf speed near 19.5 m/s. Rider glides out smoothly, scarf settles without a whip, camera holds framing through the stop.
