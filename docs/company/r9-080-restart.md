# R9-080 Restart cleanliness

## Verdict
R currently resets the spice timer in place. It leaves the rider, velocity, surf state, camera orientation, zoom, trauma, wake trail and terrain groove untouched. Holding right-click through R brings the worm straight back within a frame or two. Restart needs one coordinated reset across spice, controller, worm, camera and wake, with the worm gated behind a fresh right-click press after release.

## Evidence
- `src/game/spice.js:47-52` restart calls `onRestart`, zeroes count, sets `timeLeft = 120`, clears `done` and the message, then `_place(true)`. `started` stays true from the keydown handler at line 35, so the new 120 second timer starts burning immediately at line 57.
- `src/game/spice.js:38-45` `_place(true)` puts the target 55 m from the current rider position with up to 0.55 rad spread. Rider position, velocity and facing survive R, so a mid-surf R at 19.5 m/s keeps full speed into the new run.
- `src/main.js:171` wires `spice.onRestart = () => { worm.reset(); rig.reset(); }`. Controller, wake, contact and spray receive no reset call. No `reset` method exists in `src/character/controller.js`, `src/vfx/surfWake.js` or `src/character/snowContact.js`.
- `src/worm/worm.js:285-290` reset clears `_history`, sets `_emerge = 0`, `_seeded = false`, hides the mesh. `_wasSurf`, `_mouth`, `_head` and `_texData` keep stale values.
- `src/worm/worm.js:224-228` reads `surfWant` from `ch.surfActive` every frame and eases `_emerge` toward it at rate 2.0. A right-click held through R therefore re-emerges the worm immediately, crossing the 0.015 visibility threshold at line 145 almost at once. The fresh-press history clear at line 226 also gets skipped because `_wasSurf` stayed true.
- `src/core/camera.js:219` reset sets `_first = true`, `groundLift = 0`, `pivotVel = 0`. Yaw (init 2.4, line 51), pitch (0.17, line 52), distance and distanceTarget (6.2, line 55), roll, fov and trauma (line 82) all keep their pre-R values. The pivot snaps to the rider on the next frame through `_first`, while orientation, zoom and shake carry over.
- `src/vfx/surfWake.js:310-313` `_maybeRestart` clears the wake spine only when the head sample ages past 0.25 s. A teleporting restart with continuous surfing keeps the old spine, so the wake ribbon stretches from the old position to the spawn point.
- Terrain deformation from `snowContact` has no clear path, so footprints and the surf groove persist across R. That persistence reads fine for an in-place timer reset and reads wrong after a spawn teleport near the old groove.

## Exact proposed change
1. `src/game/spice.js` restart: set `this.started = false` before `_place(true)`, and guard the keydown handler so KeyR returns before setting `started = true`. Timer then waits for the next pointer or key input, matching first boot.
2. `src/character/controller.js` add `reset(spawnY)`: `position.set(0, spawnY, 0)`, `velocity`, `prevVelocity` and `acceleration` zeroed, `facing = 0`, `speed = 0`, `speed01 = 0`, `surf = 0`, `surfActive = false`, `lean = 0`, `carve = 0`, `streak01 = 0`, `gaitPhase = 0`, `cast = 0`.
3. `src/worm/worm.js` reset: add `this._wasSurf = false; this._mouth = 0; this._suppress = true;` and in update force `surfWant = 0` while `_suppress` holds, clearing `_suppress` on the first frame with `ch.surfActive === false`. Worm then appears only on a fresh right-click press after R, per Anthony order.
4. `src/core/camera.js` reset: restore `yaw = 2.4` only when the rider teleports to spawn facing 0, plus `pitch = 0.17`, `distance = 6.2`, `distanceTarget = 6.2`, `fov = this.baseFov`, `roll = 0`, `rollTarget = 0`, `trauma = 0`, keeping the existing `_first`, `groundLift` and `pivotVel` lines.
5. `src/vfx/surfWake.js` add `reset()`: `this._count = 0; this._head = 0; this._active = false; this._plumeOwed = 0; this._driftOwed = 0; this.mesh.isVisible = false;`
6. `src/main.js:171` expand the handler: `spice.onRestart = () => { character.reset(terrain.heightAt(0, 0)); worm.reset(); rig.reset(); wake.reset(); };` Order matters: controller first so `_place(true)` measures 55 m from spawn facing 0, giving a target near (0, 55) with spread.

## Top risk
Teleporting the rider while cloth, figure IK and contact state still hold pre-R world positions can snap the scarf and limbs across the map for a few frames, feeding the rigid scarf read from the gate failure. Mitigation inside the same commit: call the figure and cloth re-seed path if one exists, or hold one frame with the figure hidden while cloth particles re-anchor to the spawn pose. Verify cloth behaviour on screen before calling restart clean.

## Test
Hold right-click at full surf speed, press R without releasing: rider stands at spawn at speed 0, worm stays hidden, camera sits at yaw 2.4, pitch 0.17, distance 6.2 with zero shake, HUD reads 0 / 12 and 2:00 frozen. Release right-click, press it again: worm emerges head first ahead of the rider. Check the wake ribbon starts fresh at spawn with no streak back to the pre-R position. Repeat R while walking and while zoomed to distance 11.0; both land on the same clean spawn state.
