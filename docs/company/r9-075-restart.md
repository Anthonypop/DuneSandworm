# r9-075 restart cleanliness

## Verdict

R is a partial in-place reset. Spice, worm visibility, and one camera flag reset. Momentum, surf state, wake trail, temporal history, camera shake, and held-button state carry over. Worst case: hold right-click at speed, press R, and the worm re-emerges on the next frames from a freshly seeded straight history while the timer restarts at full speed. Fix inside the current in-place semantics. Keep the player position where it stands.

## Evidence

- Wiring covers two systems only: `spice.onRestart = () => { worm.reset(); rig.reset(); }` at `src/main.js:171`. Controller, wake, contact, cloth, spray, spells, deformation, and post chain receive nothing.
- Spice reset is narrow: `src/game/spice.js:47-52` zeroes count, sets `timeLeft = 120`, clears `done` and the message, and places a target 55 m ahead via `_place(true)` at `src/game/spice.js:41`. `started` stays true, and the key handler sets `this.started = true` right after `restart()` at `src/game/spice.js:33-36`, so the new timer runs immediately.
- Held R repeats: the handler at `src/game/spice.js:33-36` has no `e.repeat` guard, unlike `src/core/input.js:94`. Holding R re-rolls the target and re-zeroes the timer every repeat event.
- Stale message timer: collection schedules a 1400 ms clear at `src/game/spice.js:70` guarded only by `done`. Press R inside that window, collect again, and the old timeout clears the new message early.
- Controller state survives whole: position, velocity, facing, `surf`, `lean`, `carve`, and `streak01` live at `src/character/controller.js:48-83`, and `surfActive` re-reads `input.surf` every frame at `src/character/controller.js:120`. R at 19.5 m/s restarts the clock at 19.5 m/s with the surf blend at 1.
- Worm reset leaves the latch open: `src/worm/worm.js:285-290` clears `_history`, `_emerge`, `_seeded`, and visibility. `_wasSurf`, `_mouth`, `_time`, `_head`, and `_texData` keep their values. With right-click held, `surfWant` is 1 at `src/worm/worm.js:224`, `_emerge` climbs at rate 2.0 per `src/worm/worm.js:225-228`, visibility flips at `_emerge > 0.015` per `src/worm/worm.js:145`, and empty history reseeds 40 points in a straight line behind facing at `src/worm/worm.js:240-242`. Restart during a held surf reads as a flicker plus a straight body, and the head target sits 13 m ahead of the rider per `src/worm/worm.js:148-155`, close to the camera arm.
- Camera reset snaps and keeps the shake: `src/core/camera.js:219` sets `_first = true`, `groundLift = 0`, and zero pivot velocity. `_first` snaps the pivot onto the character plus velocity lead at `src/core/camera.js:134-140`, discarding spring lag in one frame. Zeroing `groundLift` drops the arm toward the dune, and recovery eases at rate 26 per `src/core/camera.js:196-199`, roughly 35 percent of the needed lift in the first 1/60 s frame, so the eye can dip into sand, scarf, or worm for a frame or two. Yaw, pitch, distance, `fov`, `roll`, `trauma`, and `shakeTime` from `src/core/camera.js:51-93` all persist, so speed FOV and carve shake survive the restart.
- Wake trail survives: spine state sits at `src/vfx/surfWake.js:114-120` with `LIFE = 0.88` at `src/vfx/surfWake.js:55`, and nothing clears it on R. `_maybeRestart` at `src/vfx/surfWake.js:310-314` clears the spine only when the head sample is older than 0.25 s, so a quick re-surf reconnects to the pre-restart wall.
- Contact trail survives: `_sinceSplat`, `_prevX`, and `_prevZ` at `src/character/snowContact.js:60-63` keep tracking, and the deformation buffer keeps every groove and footprint. Spatially this stays consistent because the player never moves. A fresh-field expectation would call it dirty.
- Temporal history survives: `resetHistory()` exists at `src/post/postChain.js:441-444` with zero callers in `src/`. The pivot snap plus retained yaw reprojects two frames of TAA history from the pre-restart view, visible as ghosting on the figure and scarf edge.
- Cloth stays valid under in-place semantics: panels hold world-space `pos` and `prev` at `src/character/cloth.js:68-70`, settled once via `_needSettle` at `src/character/character.js:344-347` and `_settleCloth` at `src/character/character.js:376-389`. The rider keeps the same spot, so the scarf needs no work today. Any future teleport must re-arm that settle in the same commit.

## Exact proposed change

One commit, five small edits, in-place semantics preserved:

1. `src/game/spice.js:33-36`: add `if (e.repeat) return;` as the first handler line, and set `started` only for non-R keys. In `restart()` at line 47, add `this.started = false;`, store the collection timeout as `this._msgTimer`, and `clearTimeout(this._msgTimer)` inside `restart()`.
2. `src/character/controller.js`: add `reset()` zeroing `velocity`, `prevVelocity`, `acceleration`, `speed`, `speed01`, `surf`, `lean`, `carve`, `streak01`, and `footfall`. Position and facing stay.
3. `src/worm/worm.js:285-290`: extend `reset()` with `this._mouth = 0; this._wasSurf = false; this._holdOff = !!(this.controller && this.controller.surfActive);`. In `update()` after line 224, add: if `_holdOff` and `surfWant` is 0, clear `_holdOff`; while `_holdOff` holds, force the emerge target to 0. The worm then waits for a release plus a fresh press, matching the surf-only rule.
4. `src/core/camera.js:219`: replace the body with `this.trauma = 0; this.roll = 0; this.rollTarget = 0; this.fov = this.baseFov; this.pivotVel.set(0, 0, 0);`. Drop the `_first` snap and the `groundLift` zeroing, since the pivot target never moved. Yaw, pitch, and distance stay as player preference.
5. `src/vfx/surfWake.js`: add `reset()` setting `_count = 0`, `_active = false`, `_plumeOwed = 0`, `_driftOwed = 0`, and `mesh.isVisible = false`. Wire `src/main.js:171` as `spice.onRestart = () => { character.reset(); worm.reset(); rig.reset(); wake.reset(); post.resetHistory(); };`, moving the assignment below `post` creation at `src/main.js:168` or keeping order since `post` already exists at line 171.

## Top risk

Scope creep into a spawn teleport. Moving the rider to origin in the same commit invalidates cloth world positions, contact `_prevX/_prevZ`, the deformation centre, spray particles, and the wake spine in one stroke, and each one streaks or ghosts across the map unless reset together. The in-place fix above carries none of that. A teleport version needs its own gate pass with screenshots.

## Test

1. Surf past 15 m/s holding right-click, press R once. Expect HUD `0 / 12`, `2:00` holding still until the next input, speed reading 0, worm invisible for a full 2 s with the button still held, wake wall gone on the first frame.
2. Release right-click, press again. Expect one clean emergence, head ahead of the rider, body trailing behind facing.
3. Hold R for 2 s. Expect exactly one restart, target marker steady after the first press.
4. Collect a spice, press R within 1 s, collect the next spice. Expect the `SPICE 1 / 12` message to live its full 1400 ms.
5. Screenshot frames 1 to 3 after R at speed. Expect zero TAA ghost on the scarf edge and zero camera dip into the dune.
