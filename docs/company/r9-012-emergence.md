# R9-012 Emergence and dive animation design

## Verdict

The surf gate now in the tree points the right way: hidden at spawn, seeded
underground, visible only while `_emerge` is up. Three values need retuning
before the gate test passes cleanly. The wave delay is too small to read as a
wave, the sink depth makes the head heave roughly 5 m, and breach spray is
missing entirely. Swap the exponential `_emerge` for a linear timer, shrink
the sink offset, and fire pooled spray on each station crossing. One file
plus one constructor argument covers all of it.

## Evidence

- Gate input: right mouse sets `input.surf` (`src/core/input.js:70`), release
  clears it (`src/core/input.js:74`), pointer unlock and blur also clear it
  (`src/core/input.js:55`, `src/core/input.js:111`). The controller copies it
  to `surfActive` (`src/character/controller.js:120`) and eases `surf` at rate
  2.6 in, 3.4 out (`src/character/controller.js:123`). Surf physics starts at
  `surf > 0.5` (`src/character/controller.js:128`), which lands 0.27 s after
  the press and drops back 0.20 s after release. `surf` reaches 0.9 at 0.89 s.
- Current emergence clock: `_emerge` eases exponentially at 1.5 in, 2.1 out
  (`src/worm/worm.js:225-226`). Visibility follows `_emerge > 0.015`
  (`src/worm/worm.js:145`), with an early return while buried and idle
  (`src/worm/worm.js:229-233`). Warm-up forces `_emerge = 1` for pipeline
  compile, then resets to 0 and hides the mesh (`src/worm/worm.js:290-298`).
  Seed spine sits underground (`src/worm/worm.js:114`).
- Current wave: `eRaw = clamp(_emerge * 1.35 - t * 0.35)` per station
  (`src/worm/worm.js:194`), smoothstepped, then
  `y -= (1 - e) * (rad + 2.4)` (`src/worm/worm.js:196`). Station `t` starts
  moving when `_emerge` passes `0.259 * t`, so the tail starts at 0.20 s and
  mid-body at 0.09 s. Head-to-tail delay totals 0.20 s across 63 m
  (`WORM_LENGTH`, `src/worm/wormGeometry.js:6`). The whole body heaves almost
  together. The head top clears the sand at about 0.42 s and finishes rising
  near 0.90 s, which syncs well with `surf` hitting 0.9 at 0.89 s. Keep that
  head timing, stretch the tail delay.
- Sink depth maths: surfaced centre is `groundY + topAbove - rad`
  (`src/worm/worm.js:193`), so surfaced top sits `topAbove` over the sand
  (1.15 m at the head tapering to 0.22 m at arc 13, then 0.04 m). Subtracting
  `rad + 2.4` buries the head top 3.8 m under the sand and forces 4.95 m of
  vertical travel. The radius approximation `2.55 * (1 - 0.82t)`
  (`src/worm/worm.js:190`) undershoots the true profile
  (`src/worm/wormGeometry.js:10-13`) by up to 0.29 m mid-body, so the real
  ridge stands about 0.3 m proud along the body. Undulation adds 0.16 m
  (`src/worm/worm.js:205`). A burial margin of 0.65 m covers both errors.
- Dive tail: exponential decay at 2.1 keeps `_emerge` over the 0.015
  visibility cutoff for 2.0 s after release, while the head top submerges at
  0.36 s. The mesh, shadow caster, and prepass caster stay live underground
  for roughly 1.6 s of that window.
- Stale history: the early return at `src/worm/worm.js:229-233` freezes
  `_history` while buried. Walking 30 m with the worm down, then pressing
  surf, stretches the spine from the old trail to the new head target 13 m
  ahead (`src/worm/worm.js:151`). The body then emerges along a path the
  player already left.
- Spray pool: one shared `SprayField`, capacity 5120
  (`src/vfx/particles.js:50`), `emit(x,y,z,vx,vy,vz,size,life,kind,drag)`
  (`src/vfx/particles.js:160`). The surf wake already throws ballistic grains
  with drag 0.7 to 1.8 (`src/vfx/surfWake.js:560-571`). The worm constructor
  takes no spray argument (`src/worm/worm.js:27`, built at
  `src/main.js:157`), and `spray` exists before the worm at
  `src/main.js:140`. Worm update runs before spray update
  (`src/main.js:264-267`), so grains emitted by the worm upload the same
  frame.

## Exact proposed change

All values land in `src/worm/worm.js`, plus one argument at
`src/main.js:157`.

1. Linear emergence timer. Replace the exponential step at
   `src/worm/worm.js:225-226` with:

   ```js
   const EMERGE_TIME = 2.11; // seconds, press to tail fully up
   const DIVE_TIME = 1.61;   // EMERGE_TIME * 2.6 / 3.4, mirrors surf ease ratio
   this._emerge += (ch.surfActive ? simDt / EMERGE_TIME : -simDt / DIVE_TIME);
   this._emerge = Math.min(Math.max(this._emerge, 0), 1);
   ```

   The 2.6/3.4 ratio from `src/character/controller.js:123` sets the dive
   speed, so emergence and dive keep the same in/out asymmetry as the surf
   blend. A short tap reverses from wherever the timer reached, giving a
   partial breach that sinks again with zero popping.

2. Wave formula. Replace `src/worm/worm.js:194` with a 38 m/s front and a
   0.45 s rise per station:

   ```js
   const eRaw = Math.min(Math.max((this._emerge * EMERGE_TIME - arc / 38) / 0.45, 0), 1);
   ```

   Head finishes rising at 0.45 s, mid-body (arc 31.5) runs 0.83 s to 1.28 s,
   tail (arc 63) runs 1.66 s to 2.11 s. Head top clears the sand near 0.29 s,
   right as surf physics engages at 0.27 s. On release the head sinks first
   and finishes at 0.34 s, close behind the surf blend crossing 0.5 at
   0.20 s, and the tail finishes at 1.61 s with visibility ending the same
   frame.

3. Sink offset. Replace `(rad + 2.4)` at `src/worm/worm.js:196` with
   `(topAbove + 0.65)`. Head travel drops from 4.95 m to 1.80 m (4.0 m/s over
   the 0.45 s rise), body travel drops to 0.87 m, and the buried top rests
   0.65 m under the sand, clearing the 0.29 m radius error plus 0.16 m
   undulation with margin to spare. Apply the same offset in `seedSpine`
   (`src/worm/worm.js:114`): `y += radius * 0.42 - 1.80` keeps the seed
   safely buried at spawn.

4. Breach spray. Pass `spray` into the constructor
   (`new Sandworm(scene, sky, shadows, character, terrain, spray)` at
   `src/main.js:157`, stored as `this.spray`). Keep a
   `Float32Array(STATIONS)` of previous `e` values. In `_writeSpine`, when a
   station crosses `e = 0.5` upward, emit 6 grains; crossing downward, emit
   2. Grains spawn at both flanks: `x ± rx * rad * 0.8`, `y = groundY + 0.2`,
   `z ± rz * rad * 0.8`, using the station right vector already computed at
   `src/worm/worm.js:202`. Velocity: outward `side * (1.5 + rand * 2.0)`,
   up `2.5 + rand * 3.0`, plus 0.2 of controller velocity. Size
   `0.05 + rand * 0.06`, life `0.8 + rand * 0.8`, kind 1 for 30 percent of
   grains and 0 otherwise, drag `0.9 + rand * 0.7`. Totals: 576 grains per
   full breach, 192 per dive, spread across 2.11 s. The pool holds 5120 and
   the surf plume peaks near 3500, so the breach fits inside the headroom.
   Dive grains halve the upward speed: `1.2 + rand * 1.4`.

5. Fresh history on each press. In the buried early return
   (`src/worm/worm.js:229-233`), clear `_history` once when `_emerge`
   reaches 0, so the next press reseeds the straight trail behind the head
   (`src/worm/worm.js:238-240`) at the current position. The existing
   `reset()` at `src/worm/worm.js:283-288` already does exactly this; call
   it on the frame `_emerge` hits 0 with surf inactive, guarded so it fires
   once per dive.

6. Mouth follows the head. Multiply the mouth target at
   `src/worm/worm.js:254` by head emergence `e` at station 0, so the mouth
   opens as the head breaches and closes as it sinks:
   `(0.25 + speed01 * 0.75) * this._headE`, where `_headE` is stored during
   `_writeSpine` at `i === 0`.

## Top risk

Emergence timing can be perfect and the gate can still fail on geometry. The
spine passes under the rider with the ridge about 0.3 m proud of the sand and
the head top 1.15 m up, 13 m ahead. Unless the rider lift places the feet on
the spine top in the same commit, the surfacing body reads as a slab sliding
under and around the character, and the camera can still clip the head during
the 0.45 s rise. Land emergence, rider lift, and camera clearance together,
then judge the wave.

## Test

1. Load, stand still 5 s: zero worm pixels, zero worm shadow, screenshot from
   spawn view and from a high orbit.
2. Hold right mouse, capture frames at 0.3 s, 0.9 s, 1.4 s, 2.2 s: head clear
   of the sand in frame one, front visibly travelling head to tail across
   frames two and three, full body up with spray settling in frame four.
3. Release at full emergence: head under by 0.4 s, whole worm gone and
   `mesh.isVisible` false by 1.7 s, no underground shadow lingering.
4. Tap right mouse for 0.2 s three times: partial head breach each time,
   smooth reversal, spray burst each crossing, zero pops.
5. Walk 40 m with the worm down, then hold surf: body emerges trailing the
   current heading, with zero spine segments reaching back toward the old
   position.
6. Hold surf 10 s at full speed through a carve: spray live count stays
   under 4600, frame time holds, breach grains read as sand thrown off the
   flanks.
