# R9-014 Emergence and dive animation design

## Verdict

The surf-gated emergence now in the working tree has the right shape: one
eased scalar, a head-to-tail lag wave, per-station sink below terrain, and a
visibility gate. Three fixes remain before the single commit. Raise the ease
rates toward the surf rates so the head breaches before surf physics takes
over. Clear the spine history on each fresh press so the wave rises along the
current facing. Add breach spray from the existing SprayField so the sand
intersection reads as displaced mass instead of a hard clipping line.

## Evidence

- Gate source: right mouse button sets `input.surf` in
  `src/core/input.js:70`, cleared at `src/core/input.js:74`. The controller
  copies it to `surfActive` and eases `surf` at rate 2.6 entering and 3.4
  leaving in `src/character/controller.js:120` and
  `src/character/controller.js:123`. Surf physics starts once `surf` passes
  0.5 at `src/character/controller.js:128`, which lands 0.27 s after the
  press (ln2 / 2.6). Surf reaches 0.9 at 0.89 s. On release, `surf` halves
  at 0.20 s and reaches 0.1 at 0.68 s.
- Worm gate: `this._emerge` starts at 0 in `src/worm/worm.js:44`, eases
  toward `surfActive` at rate 1.5 in and 2.1 out in
  `src/worm/worm.js:227` to `src/worm/worm.js:229`, and the mesh draws only
  while `_emerge > 0.015` in `src/worm/worm.js:145`. Fully hidden frames
  return early at `src/worm/worm.js:230` to `src/worm/worm.js:234`, so
  history and spine writes stop while the player walks.
- Wave: each station computes `eRaw = clamp(_emerge * 1.35 - t * 0.35)`
  with a smoothstep in `src/worm/worm.js:196` to `src/worm/worm.js:198`,
  where `t` runs head 0 to tail 1 across the 63 m body
  (`src/worm/wormGeometry.js:6`, radius profile at
  `src/worm/wormGeometry.js:10`). Head reaches full rise at `_emerge` 0.74.
  Tail starts rising at `_emerge` 0.26 and reaches eRaw 0.9 at `_emerge`
  0.93. The 0.35 lag gives a clean travelling wave across all 96 stations
  (`src/worm/worm.js:16`).
- Sink depth: surfaced centre height comes from `topAbove` minus radius in
  `src/worm/worm.js:191` to `src/worm/worm.js:195` (head top 1.15 m above
  sand, body top 0.22 m at arc 13, tail top 0.04 m). Buried stations drop a
  further `rad + 2.4` metres in `src/worm/worm.js:198`. Head sink travel is
  about 4.95 m, tail about 2.86 m. The 2.4 m margin covers the 0.16 m
  vertical undulation added after the sink in `src/worm/worm.js:205` plus
  dune slope error. `seedSpine` seeds underground with the same margin in
  `src/worm/worm.js:114`, so spawn and warm-up stay hidden
  (`src/worm/worm.js:289` to `src/worm/worm.js:298`).
- Timing gap at current rates: rate 1.5 puts head half-rise at 0.31 s and
  full rise at 0.90 s, while surf physics already runs from 0.27 s and
  `surf` hits 0.9 at 0.89 s. The rider accelerates on a worm that is still
  climbing. Tail eRaw 0.9 lands at 1.74 s. On release at rate 2.1, the head
  top crosses below sand near `_emerge` 0.53, about 0.30 s after release,
  close to the surf halving at 0.20 s. Dive order runs tail first and head
  last, since the same lag formula reverses. That reads as a withdrawal and
  keeps the head as the final landmark. Keep it.
- Stale history risk: while hidden, `_history` freezes. On the next press
  the head target sits 13 m ahead of the player
  (`src/worm/worm.js:149` to `src/worm/worm.js:155`) and gets unshifted onto
  the frozen trail at `src/worm/worm.js:246`. The only reset guard triggers
  past 400 m at `src/worm/worm.js:244`. A 20 m walk and a turn while hidden
  makes the spine interpolate a straight chord from the old trail, and the
  emergence wave rises along that chord, possibly through the camera.
- Spray reuse: `SprayField.emit(x, y, z, vx, vy, vz, size, life, kind,
  drag)` lives at `src/vfx/particles.js:160`, pool capacity 5120 at
  `src/vfx/particles.js:50`. The surf wake already emits curtain and throw
  grains through it at `src/vfx/surfWake.js:542` to
  `src/vfx/surfWake.js:610` with sizes 0.02 to 0.14 m. The spray field is
  constructed before the worm in `src/main.js:140` and `src/main.js:157`,
  so passing it into the worm constructor costs one argument. The worm
  currently emits nothing, so the breach line stays a clean geometric
  intersection with the dune.

## Exact proposed change

All edits land in `src/worm/worm.js` plus one argument in `src/main.js:157`.

1. Ease rates. In `update`, change `const eRate = surfWant > this._emerge
   ? 1.5 : 2.1;` to `? 2.0 : 2.6`. Resulting timing: head half-rise 0.23 s,
   just ahead of surf physics at 0.27 s; head full rise 0.67 s; tail eRaw
   0.9 at 1.32 s; dive head burial 0.24 s after release, matching surf
   halving at 0.20 s. Peak head vertical speed stays near 12.6 m/s, fast
   enough to feel like a breach, slow enough for spray to sell. Full surf
   rates 2.6 and 3.4 would push peak head speed past 16 m/s and read as a
   pop. Keep the 1.35 and 0.35 wave constants unchanged.
2. Fresh-press history reset. Track `this._wasSurf` in the constructor.
   In `update`, before the history block: if `ch.surfActive` is true and
   `_wasSurf` is false and `_emerge < 0.05`, set `this._history.length = 0`.
   The existing empty-history branch at `src/worm/worm.js:240` then seeds a
   straight trail behind the current head target, and the wave rises along
   current facing. Mid-dive re-presses keep the live trail, since `_emerge`
   sits above 0.05 and the body is still partly surfaced.
3. Breach spray. Add `spray` as the sixth constructor parameter, store it,
   and pass the existing field at `src/main.js:157`. In `_writeSpine`,
   accept `simDt` from `update`. Keep an accumulator `this._sprayOwed`.
   While `0.02 < _emerge < 0.98`, add `simDt * 110` to the accumulator.
   Spend whole grains at stations whose eRaw sits in the band 0.25 to 0.75,
   scanning stations in order and skipping every second one, capped at 6
   grains per frame. Grain values, scaled up from the wake curtain at
   `src/vfx/surfWake.js:542`:
   - position: station x and z, groundY + 0.15, lateral offset
     `(Math.random() - 0.5) * rad * 1.2` along the station right vector
   - velocity: right vector times side sign times `1.5 + Math.random() *
     3.0`, vy `2.5 + Math.random() * 3.5`, plus player velocity times 0.25
   - size `0.09 + Math.random() * 0.13`, life `0.7 + Math.random() * 0.6`
   - kind 0 for 75 percent of grains, kind 1 for the rest, drag 1.1
   Budget check: 110 grains per second across a 1.3 s emergence is about
   145 grains, under 3 percent of the 5120 pool. Dive gets the same spray
   through the same band, since eRaw passes back through 0.25 to 0.75.
4. Ground sample after sway. Move the `terrain.heightAt(x, z)` sample in
   `src/worm/worm.js:190` to after the lateral sway at
   `src/worm/worm.js:203` to `src/worm/worm.js:204`, so centre height
   matches the final station position. Tail top sits only 0.04 m above
   sand, so a 0.55 m lateral shift across a dune face currently buries or
   floats the tail by slope error alone.

## Top risk

Shadow and prepass casters registered at `src/worm/worm.js:48` and
`src/worm/worm.js:80` must respect `mesh.isVisible`. If either pass draws
the hidden worm, a worm-shaped shadow or depth slab appears on the dune at
spawn with no visible body, which recreates the gate failure in a subtler
form. The sink margin should hide the geometry itself, since buried
stations sit 2.4 m under the surface, and a depth-only pass would still
write that buried shape into the shadow map where terrain occludes it from
the sun only at steep angles. Verify on the first screenshot pass.

## Test

1. Spawn, touch nothing, screenshot: no worm, no worm shadow, no slab.
2. Hold right click from standstill, screenshot at 0.25 s, 0.7 s, 1.4 s:
   head breaching with spray at the first frame, head full with body wave
   mid-travel at the second, full body riding at the third.
3. Release at speed, screenshot at 0.25 s and 1.0 s: tail sinking first,
   head last, spray along the sinking band, clean sand by 1.0 s.
4. Walk 20 m, turn 180 degrees, hold right click: wave rises along the new
   facing with zero chord through the camera.
5. Tap right click five times fast: emergence reverses mid-wave each time
   with zero pops, zero stuck stations, zero console warnings.
6. Hold right click over a dune crest and through a carve: tail stays
   glued near the surface, head stays clear of the camera at default zoom.
