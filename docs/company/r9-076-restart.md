# R9-076 Restart cleanliness

## Verdict
R currently resets the spice timer in place and hides the worm. Character position, velocity, surf state, cloth verlet state, terrain trail, wake and spray all carry across. Camera keeps yaw, pitch, zoom, FOV, roll and trauma. The result reads as a timer reset, and a held surf button re-emerges the worm under the rider on the next frames. For the Anthony order, worm appears only while holding right-click surf, restart must also force a clean hidden state until a fresh press.

## Evidence
- `src/game/spice.js:47-52` restart calls `onRestart`, zeroes count, sets `timeLeft = 120`, clears message, calls `_place(true)`. `_place` at lines 39-46 anchors the target 55 m from the current character position and facing. Character spawn stays untouched.
- `src/game/spice.js:32-36` every keydown sets `started = true`, including KeyR itself, and restart leaves `started` true. The fresh 120 s clock starts draining in the same key press.
- `src/game/spice.js:71` a pending 1400 ms message timeout survives restart. It can erase a message earned inside the first 1.4 s after R.
- `src/main.js:171` wires `spice.onRestart = () => { worm.reset(); rig.reset(); }`. Character, figure cloth, snow contact, wake, spray and terrain deformation receive no reset call.
- `src/worm/worm.js:285-290` reset clears `_history`, sets `_emerge = 0`, `_seeded = false`, hides mesh. It leaves `_wasSurf`, `_mouth`, `_time`, `_head` and the full `_texData` spine texture holding pre-restart values. It uploads nothing and calls no `sync()`.
- `src/worm/worm.js:224-228` surf desire reads live `ch.surfActive`. Holding right-click through R keeps `surfWant = 1`, so `_emerge` climbs again at rate 2.0 from the next update. `_wasSurf` stays true, so the fresh-press history clear at line 226 never fires. Empty history still reseeds straight behind facing at lines 242-245, which saves alignment, while emergence replays under a rider already at speed.
- `src/worm/worm.js:231-235` early return hides the mesh and syncs only when emerge is low and surf is inactive. During a held-surf restart the worm returns through the normal emerge path, visible once `_emerge > 0.015` at line 145.
- `src/core/camera.js:219` reset sets `_first = true`, `groundLift = 0`, `pivotVel = 0`. Constructor spawn values at lines 51-82 include yaw 2.4, pitch 0.17, distance 6.2, distanceTarget 6.2, fov 1.02, roll 0, trauma 0. All of those survive R. Pivot snaps to the character on the next update through lines 134-136, while zoomed distance, wide speed FOV, bank roll and shake trauma ease out over following frames.
- `src/character/controller.js:48-59` position, velocity, facing, speed and surf blend live on the controller, and lines 120-123 refresh `surfActive` from input each step. Restart touches none of it, so speed and surf carry straight through.
- `src/character/cloth.js:68-70` panels hold `pos`, `prev` and `target` arrays, and lines 469-473 derive verlet velocity from `pos - prev`. A future teleport without reseeding `prev = pos` flings the scarf. Today the scarf simply keeps its motion across R.
- `src/character/snowContact.js:62-75` contact keeps `_prevX` and `_prevZ` for trail splats into the deformation field. Restart leaves both plus the field contents intact, so the old trail persists, which matches an in-place timer reset and clashes with any spawn teleport added later.

## Exact proposed change
Keep R as an in-place run reset for this commit. Add state hygiene in three places, with a fresh-press gate for the worm.

1. `src/game/spice.js` restart: store the message timeout id on `this._msgTimer`, clear it in restart, set `this.started = false`, and move the keydown `started = true` assignment ahead of the KeyR branch only for other keys, so R alone leaves the clock parked at 2:00 until the next input. Keep count 0, timeLeft 120, `_place(true)` at 55 m.
2. `src/worm/worm.js` reset: add `this._wasSurf = false; this._mouth = 0; this._head.set(0, 0, 0); this._texData.fill(0); this.dataTex.update(this._texData); this.sync();`. Add a latch `this._needFreshPress = true` in reset, cleared in update only on a frame where `ch.surfActive` is false. While the latch is set, force `surfWant = 0`. Holding right-click through R then keeps the worm hidden, and release plus a fresh press restores normal emergence. Initialise `_needFreshPress = false` and `_wasSurf = false` in the constructor near line 42.
3. `src/core/camera.js` reset: expand to spawn values, `yaw = 2.4; pitch = 0.17; distance = 6.2; distanceTarget = 6.2; fov = 1.02; roll = 0; rollTarget = 0; trauma = 0;` alongside the current `_first`, `groundLift` and `pivotVel` lines. Leave `shakeTime` running, since trauma 0 already zeroes shake amplitude.
4. Leave character, cloth, trail, wake and spray untouched in this commit. Their continuity stays coherent because R keeps the rider in place. Any later spawn teleport must land together with controller zeroing, cloth `prev.set(pos)`, contact `_prevX/_prevZ` reseeding and a deformation clear, in that same commit.

## Top risk
The fresh-press latch can feel like a dead surf button if a player holds right-click through R and expects the worm back. HUD copy already says R restart, so add one line to the restart message, text `RELEASE AND HOLD TO SURF`, shown until the latch clears. Second risk sits in the zeroed spine texture: a depth or prepass caster reading stale data would draw a collapsed tube at origin for one frame, and uploading zeros plus hiding the mesh in the same reset call covers that path.

## Test
1. Ride at speed holding right-click, press R, keep holding for 3 s. Expect HUD 0 / 12, clock parked at 2:00, worm fully hidden, camera at distance 6.2 with FOV 1.02 and zero shake.
2. Release right-click, press and hold again. Expect emergence from under the sand, head 13 m ahead per `_headTarget`, body aligned to facing, clock draining.
3. Collect one spice, press R inside 1 s, collect again quickly. Expect the new count message to survive a full 1400 ms.
4. Zoom to distance 11, bank hard, press R. Expect instant spawn framing with yaw 2.4 and pitch 0.17, pivot on the character, scarf motion continuous with zero fling.
5. Screenshot spawn, held-R frame and fresh-press emergence frame for the gate record.
