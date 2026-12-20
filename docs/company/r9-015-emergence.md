# R9-015 Emergence and dive animation design

## Verdict

Keep the landed design shape: one `_emerge` scalar, per-station wave, spine sunk under terrain. Tune three numbers, add breach spray through the existing SprayField, reseed history on each fresh press. Current timing makes the head breach late, at about 0.45 s after the press, while surf physics starts at 0.27 s. Proposed timing puts head breach at about 0.28 s, level with surf start, and sweeps the visible wave head to tail in about 1.3 s.

## Evidence

- Right-click sets `input.surf` on mousedown button 2 and clears it on mouseup: `src/core/input.js:70`, `src/core/input.js:74`. Pointer lock loss and window blur also clear it: `src/core/input.js:55`, `src/core/input.js:111`.
- Controller copies that flag to `surfActive` and eases `surf` at rate 2.6 entering, 3.4 leaving: `src/character/controller.js:120`, `src/character/controller.js:123`. Surf reaches 0.5 at 0.27 s in, 0.9 at 0.89 s in, 0.1 at 0.68 s out. Surf physics step starts once `surf > 0.5`: `src/character/controller.js:128`.
- Worm emergence eases toward `surfActive` at rate 1.5 in, 2.1 out: `src/worm/worm.js:224-228`. Mesh hides at `_emerge <= 0.015` with the button released: `src/worm/worm.js:229-233`, `src/worm/worm.js:145`.
- Wave formula per station: `eRaw = clamp(_emerge * 1.35 - t * 0.35)`, smoothstepped, sink `(1 - e) * (rad + 2.4)`: `src/worm/worm.js:194-196`. Station centre height comes from terrain plus `topAbove` minus radius, head top 1.15 m above sand falling to 0.22 m at arc 13 m and 0.04 m at the tail: `src/worm/worm.js:188-193`.
- Head radius 2.55 m at the rim, peak 2.75 m at arc 1.2 m, length 63 m: `src/worm/wormGeometry.js:6`, `src/worm/wormGeometry.js:10-13`. Head sink travel is `rad + 2.4` = 4.95 m, so the head top clears sand only once smoothstep `e` passes 0.77, which needs `_emerge` 0.49, reached at 0.45 s at rate 1.5. Tail top clears sand near `_emerge` 0.99, about 3 s in. The visible wave effectively dies mid-body.
- Seed spine starts underground: `src/worm/worm.js:114`. Warm-up forces `_emerge = 1` for pipeline compile, then resets to 0 and hides: `src/worm/worm.js:290-298`. Spawn slab is covered by these two.
- Mouth opens from speed alone, even while buried: `src/worm/worm.js:254`.
- SprayField is one pooled system for every airborne grain, capacity 5120, `emit(x, y, z, vx, vy, vz, size, life, kind, drag)`: `src/vfx/particles.js:50`, `src/vfx/particles.js:160`. Surf plume live count runs near 3500 at full speed: `src/vfx/particles.js:39-45`. Thrown population values live at `src/vfx/surfWake.js:560-571`.
- Main creates spray before the worm and updates worm before spray each frame, so breach grains emitted by the worm upload the same frame: `src/main.js:140`, `src/main.js:157`, `src/main.js:263-266`. Worm constructor takes no spray argument yet: `src/worm/worm.js:27`.

## Exact proposed change

All edits land in `src/worm/worm.js` plus one argument at `src/main.js:157`. One commit total, per Anthony order.

1. Emergence rates, `src/worm/worm.js:225`: in 1.5 to 2.0, out 2.1 to 2.8. Both stay under the surf ease rates 2.6 and 3.4, ratio about 0.8, so the character commits first and the worm answers a beat later. Dive head submerges about 0.31 s after release, ahead of surf blend reaching 0.1 at 0.68 s.
2. Wave spread, `src/worm/worm.js:194`: `eRaw = clamp(_emerge * 1.55 - t * 0.55)`. Head full at `_emerge` 0.645, about 0.52 s. Head top breaches at `_emerge` 0.426, about 0.28 s, matching surf crossing 0.5 at 0.27 s. Mid-body at arc 13 m breaches about 0.45 s. Tail top breaches about 1.55 s. Wave front reads near 50 m/s over the 63 m body.
3. Visibility gate, `src/worm/worm.js:145` and `src/worm/worm.js:229`: threshold 0.015 to 0.30. At `_emerge` 0.30 the head top sits 1.62 m under sand, so hiding and reappearing stay invisible. This also stops shadow and prepass casters drawing a buried worm for over a second of every dive. Warm-up path at `src/worm/worm.js:290` keeps working since it sets `_emerge = 1`.
4. History reseed on fresh press. Track `_wasSurf`. When `surfActive` rises and `_emerge < 0.20`, clear `_history` before the head target step at `src/worm/worm.js:235`. Existing code then seeds 40 points behind facing: `src/worm/worm.js:238-240`. While hidden, update returns early at `src/worm/worm.js:229-233` and history freezes, so a player who walks 30 m and presses surf drags a spine across the gap. Reseed removes that stretch.
5. Mouth gating, `src/worm/worm.js:254`: multiply the mouth target by head emergence, approximated as `clamp(_emerge * 1.55)`. Jaw stays shut underground and opens as the head breaches.
6. Breach spray reuse. Pass `spray` as sixth constructor argument from `src/main.js:157`, store it, pass `simDt` into `_writeSpine`. Keep a `Float32Array(96)` of previous station `e`. For stations where `i % 3 === 0` and `e` sits in 0.25 to 0.85, emit with probability `simDt * 38 * sin(pi * e)` per station, scaled 0.35 while diving. Skip emission once `spray.liveCount` passes 4200, protecting the surf plume budget inside the 5120 pool. Grain values, scaled up from the wake throw population at `src/vfx/surfWake.js:560-571`: position on a ring of radius `rad * 0.8` around the station at `groundY + 0.15`, outward velocity 1.2 to 3.8 m/s, up velocity 2.2 to 5.2 m/s rising and 0.8 to 2.2 m/s diving, size 0.05 to 0.11 m powder with 20 percent clods at 0.02 to 0.042 m, life 0.8 to 1.6 s, kind matching clod choice, drag 0.7 clod and 1.0 to 1.8 powder. Expected total near 425 grains per breach.

Dive direction note: the wave formula reversed means the tail sinks first and the head last. With out rate 2.8 the head is under in about 0.31 s, so the mouth lingering briefly reads as the worm following the rider down. Keep this behaviour.

## Top risk

Stale history stretch on re-press after walking away, item 4 above. It produces a diagonal body dragged through terrain during emergence, the exact class of visual failure from the gate. Second risk: spray probability emission at low frame rates clumps, since `simDt` caps at 0.1 in `src/worm/worm.js:218`. Probability per station caps at 0.38 per frame at that cap, so clumping stays bounded.

## Test

1. Spawn, hold nothing for 5 s. Screenshot shows sand and character only, zero worm pixels, zero worm shadow.
2. Hold right-click, capture frames at 0.3 s, 0.6 s, 1.2 s, 2.0 s. Head breaches by 0.3 s with spray ring visible, mid-body up by 0.6 s, tail crest visible by 2.0 s.
3. Release at full surf. Head under within about 0.35 s, mesh hidden by about 0.6 s, spray settles within 1.6 s.
4. Release, walk 30 m sideways, press again. Worm emerges along the new facing with a clean trailing body, zero diagonal stretch across the old trail.
5. Tap right-click five times at 0.2 s intervals. Emergence reverses smoothly each time, zero pops, spray count stays sane, frame time unchanged.
6. Console check through all steps: zero `[worm] non-finite spine value` warnings from `src/worm/worm.js:141`.
