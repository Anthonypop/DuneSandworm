# R9-019 Emergence and dive animation design

## Verdict

Keep the surf gate already in the tree and retime it. The current clock makes
the whole 63 m body heave together, which reads as the flat slab from the gate
failure. Replace the exponential `_emerge` with a reversible linear phase,
widen the head-to-tail delay from 0.20 s to 0.60 s, cut the burial depth, and
fire pooled spray at the moment each station top crosses the sand. The dive
then retraces the same wave in reverse: tail sinks first, head slips under
last, mesh hides 0.88 s after release.

## Evidence

- Gate input: right mouse sets `input.surf` (`src/core/input.js:70`), release
  clears it (`src/core/input.js:74`), pointer unlock and blur clear it too
  (`src/core/input.js:55`, `src/core/input.js:111`). The controller copies it
  to `surfActive` (`src/character/controller.js:120`) and eases `surf` at rate
  2.6 in, 3.4 out (`src/character/controller.js:123`). Surf physics starts at
  `surf > 0.5` (`src/character/controller.js:128`), 0.27 s after the press,
  and drops back 0.20 s after release. `surf` reaches 0.9 at 0.89 s.
- Current clock: `_emerge` eases exponentially at 1.5 in, 2.1 out
  (`src/worm/worm.js:225-226`), slower than the rider pose it should match.
  Visibility follows `_emerge > 0.015` (`src/worm/worm.js:145`). The dive
  tail keeps the mesh, shadow caster, and prepass caster live underground
  for 2.0 s after release, while the head top submerges near 0.36 s.
- Current wave: `eRaw = clamp(_emerge * 1.35 - t * 0.35)` per station
  (`src/worm/worm.js:194`), smoothstepped at line 195, then
  `y -= (1 - e) * (rad + 2.4)` at line 196. The tail starts moving at
  `_emerge = 0.259`, only 0.20 s after the head. Across `WORM_LENGTH = 63`
  (`src/worm/wormGeometry.js:6`) that delay vanishes visually. Every station
  rises inside the same half second. Slab.
- Sink maths: surfaced centre is `groundY + topAbove - rad`
  (`src/worm/worm.js:193`), with `topAbove` 1.15 m at the head tapering to
  0.22 m at arc 13, then 0.04 m (lines 191-192). Subtracting `rad + 2.4`
  buries the head top 3.8 m under the sand and forces 4.95 m of vertical
  travel. The radius approximation `2.55 * (1 - 0.82t)` (line 190) undershoots
  the true profile (`src/worm/wormGeometry.js:10-13`) by up to 0.36 m
  mid-body, and undulation adds 0.16 m (line 205). A 0.65 m burial margin
  covers both errors with room to spare.
- Head placement: the head target sits 13 m ahead of the rider
  (`src/worm/worm.js:151`), mouth facing away, so the rider sees the head
  ridge and ring plates (`src/shaders/worm.fragment.wgsl:54-60`). Breach spray
  is the cue that sells the head from this angle. The camera arm stretches
  38 percent with `surf01` (`src/core/camera.js:171`, fed `character.surf`
  at `src/main.js:241`), so the frame widens while the tail is still rising.
- Stale history: the buried early return (`src/worm/worm.js:229-233`) freezes
  `_history`. Walk 30 m with the worm down, press surf, and the spine
  stretches from the old trail to the new head target. `seedSpine` places the
  head 20 m ahead and 7 m to the side (lines 103-104), a different spot from
  the 13 m head target, and `_writeSpine` overwrites the seeded texture on
  the first live frame anyway. The seed only matters for warm-up
  (lines 289-298).
- Spray pool: one shared `SprayField`, capacity 5120
  (`src/vfx/particles.js:50`), `emit(x,y,z,vx,vy,vz,size,life,kind,drag)`
  (`src/vfx/particles.js:160`). The surf wake throws ballistic grains with
  drag 0.7 to 1.8 (`src/vfx/surfWake.js:560-571`) and can hold near 3500 live
  grains at full speed (`src/vfx/particles.js:39-45`). The worm constructor
  takes no spray argument (`src/worm/worm.js:27`, built at `src/main.js:157`),
  spray exists earlier at `src/main.js:140`, and worm update runs before
  spray update (`src/main.js:264-267`), so worm grains upload the same frame.

## Exact proposed change

All values land in `src/worm/worm.js`, plus one argument at `src/main.js:157`:
`new Sandworm(scene, sky, shadows, character, terrain, spray)`.

1. Linear phase timer, ratio matched to the surf ease. Replace lines 224-228:

   ```js
   const EMERGE_TIME = 1.15; // seconds, press to tail fully up
   const DIVE_TIME = 0.88;   // 1.15 * 2.6 / 3.4, mirrors controller.js:123
   this._emerge += ch.surfActive ? simDt / EMERGE_TIME : -simDt / DIVE_TIME;
   this._emerge = Math.min(Math.max(this._emerge, 0), 1);
   ```

   Change the visibility cutoff at line 145 and the early return at line 229
   from `0.015` to `0`. The phase reaches exactly 0, so the mesh hides on a
   known frame. Warm-up (lines 290-298) keeps working unchanged.

2. Wider wave, shallower sink. Replace lines 194-196:

   ```js
   const eRaw = Math.min(Math.max((this._emerge - t * 0.52) / 0.48, 0), 1);
   const e = eRaw * eRaw * (3 - 2 * eRaw);
   y -= (1 - e) * (rad + 0.65);
   ```

   Resulting timeline from the press: head top breaches the sand at 0.35 s
   (just after surf physics engages at 0.27 s), head fully up at 0.55 s,
   rider station at arc 13 fully up at 0.68 s, tail starts at 0.60 s, tail
   fully up at 1.15 s. Head-to-tail delay is 0.60 s across 63 m, a visible
   travelling wave. Head vertical travel drops from 4.95 m to 3.20 m.
   Release reverses the phase: tail sinks first, head top submerges at
   0.61 s, mesh hides at 0.88 s. Re-pressing mid-dive retraces the wave from
   the current phase with zero popping, since every station height is a pure
   function of `_emerge` and `t`.

3. Fresh trail on each summon. Track the previous `surfActive`. On a rising
   edge while `_emerge < 0.02`, clear `_history` before the head target is
   computed, so lines 238-240 reseed a straight trail behind the current
   facing. Mid-dive re-press keeps the live trail.

4. Breach spray on station crossing. Store `this._prevE = new Float32Array(STATIONS)`
   in the constructor. In `_writeSpine`, after computing `e`, compare against
   the breach level for that station, `eBreach = 1 - topAbove / (rad + 0.65)`
   (head 0.64, arc 13 near 0.92, tail 0.96). Emit on every second station
   when `e` crosses `eBreach` upward, and at 40 percent count on the downward
   crossing during the dive. Per emitter:
   `count = Math.round(6 + 26 * (rad / 2.55) * (rad / 2.55))`, so 32 grains
   at the head, near 12 mid-body, 6 at the tail, roughly 650 grains per full
   emergence. Spawn at the station `x, z`, at `groundY + 0.15`, offset
   laterally by `rx, rz` times a random sign and `rad * (0.55 + 0.4 * Math.random())`.
   Velocity: lateral `sign * (1.2 + 2.0 * Math.random())` along `rx, rz`,
   up `2.2 + 2.4 * Math.random()` scaled by `rad / 2.55`, plus 0.3 times rider
   velocity. Size `0.05 + 0.06 * Math.random()`, life `0.7 + 0.6 * Math.random()`,
   kind 1 for 20 percent of grains, drag `1.0 + 0.6 * Math.random()`. Dive
   crossings use up velocity `0.8 + 1.0 * Math.random()` and the same lateral
   spread. Update `_prevE[i] = e` every frame, including buried frames, so a
   summon after a long walk fires one clean wave.

## Top risk

Spray pool starvation. The wake plume alone can hold near 3500 of the 5120
slots at full surf speed, and emergence overlaps the exact moment the plume
spins up. The every-second-station cap holds the breach near 650 grains, and
`emit` drops grains silently when the pool is full
(`src/vfx/particles.js:165-170`), so the failure mode is a thinner breach
cloud. Watch `spray.liveCount` in the overlay during the first summon at
speed; if it pins at 5120, halve the per-emitter count before touching the
wake budget.

## Test

Player POV screenshots at each stage, per Anthony game rule. Spawn: no worm
visible, no slab overhead, camera clear of the scarf. Hold right click:
frame at 0.35 s shows head ridge breaching 13 m ahead with spray, frame at
0.68 s shows the body ridge under the rider feet with the tail still buried,
frame at 1.15 s shows the full wave settled and the head readable. Release:
tail gone first, head under by 0.61 s, zero worm pixels and zero worm shadow
at 0.88 s. Walk 30 m, press again: emergence follows the new facing with no
stretched spine. Tap right click in short bursts: wave retraces smoothly,
spray fires once per crossing, pool count stays under capacity.
