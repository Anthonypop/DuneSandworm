# r9-011 Emergence and dive animation design

## Verdict

The gate failure fix direction in the current working tree is right: worm
hidden at spawn, spine sunk under terrain, emergence driven by holding
right-click. The timing values need a retune before the one commit. As
written, the head breaks the surface at about 0.46 s while surf physics
already engages at 0.27 s, the body ridge stays under the sand for roughly
the first second, and the head-to-tail wave is too compressed to read as a
wave. Breach spray is missing entirely. Three value changes plus spray
wiring fix all of it inside `src/worm/worm.js` and one constructor argument
in `src/main.js`.

## Evidence

- Spawn slab cause, original code: `seedSpine()` placed the head 20 m ahead
  and 7 m to the side with spine height `terrain + radius * 0.42`, and
  `_upload()` forced `mesh.isVisible = true` every frame. Current tree:
  seed height sinks by `radius + 2.4` (`src/worm/worm.js:114`), visibility
  gates on `this._emerge > 0.015` (`src/worm/worm.js:145`), and `update()`
  early-returns hidden while `_emerge <= 0.015` with no surf input
  (`src/worm/worm.js:228-233`). `warmUp()` forces `_emerge = 1` for pipeline
  compile, then hides the mesh (`src/worm/worm.js:289-299`).
- Input chain: right mouse button sets `input.surf`
  (`src/core/input.js:70`, cleared on release `:74`, pointer-lock loss
  `:55`, blur `:111`). Controller copies it to `surfActive`
  (`src/character/controller.js:120`) and eases `surf` toward 1 at rate 2.6
  and toward 0 at rate 3.4 (`src/character/controller.js:123`). Surf physics
  engages at `surf > 0.5` (`src/character/controller.js:128`), reached at
  ln(2)/2.6 = 0.27 s after the press. Exit crosses 0.5 at ln(2)/3.4 =
  0.20 s after release.
- Current emergence clock: `_emerge` eases at rate 1.5 in and 2.1 out
  (`src/worm/worm.js:225-227`). Per-station lift is
  `eRaw = clamp(_emerge * 1.35 - t * 0.35)` with smoothstep, sinking each
  station by `(1 - e) * (rad + 2.4)` (`src/worm/worm.js:195-197`). Final
  spine height comes from terrain: head top 1.15 m above sand, body top
  0.22 m, tail top 0.04 m (`src/worm/worm.js:191-194`).
- Timing math on those values: head lift `e` reaches the breach point
  (sink under 1.15 m, `e` about 0.77) at `_emerge` about 0.50, which is
  t = 0.46 s. The rider gains surf thrust at 0.27 s and rides an invisible
  worm for about 0.2 s, with the head still about 2.5 m under the surface
  at thrust start. Mid-body (arc 31 m, top 0.22 m, sink depth about 4.4 m)
  breaches at `e` about 0.95, `_emerge` about 0.77, t about 0.99 s. The
  tail station starts lifting at `_emerge` 0.26, t = 0.20 s, so the whole
  63 m body starts rising within 0.2 s of the head. The wave reads as a
  uniform lift.
- Geometry scale: `WORM_LENGTH = 63`, head radius 2.55 m, peak radius
  2.75 m at arc 1.2 m, tail radius 0.02 m (`src/worm/wormGeometry.js:6-11`).
  The sink margin of 2.4 m past the radius means most of every station's
  travel happens underground and invisible.
- Stale history risk: the hidden early-return at
  `src/worm/worm.js:228-233` freezes `_history`. After walking 30 m with
  the worm hidden, the next press stretches the spine along the old path;
  the only reset guard triggers past 400 m (`src/worm/worm.js:244`).
- Spray pool ready for reuse: `SprayField.emit(x, y, z, vx, vy, vz, size,
  life, kind, drag)` (`src/vfx/particles.js:160`), capacity 5120
  (`src/vfx/particles.js:50`), thrown grains want drag near 1
  (`src/vfx/particles.js:157-158`). The worm constructor takes no spray
  reference (`src/worm/worm.js:27`); `main.js` creates spray before the
  worm (`src/main.js:140`, worm at `src/main.js:157`), so passing it costs
  one argument.
- Shadow and prepass casters register the mesh into render lists
  (`src/render/shadows.js:153-157`, `src/render/depthPass.js:111-112`).
  Whether those passes respect `isVisible` needs one visual check, listed
  under Test.

## Exact proposed change

All values land in `src/worm/worm.js` unless noted. One commit total.

1. Emergence clock, `update()` lines 225-227: rate in 2.2, rate out 2.9.
   Ratio 0.76 matches the surf ease ratio 2.6/3.4 = 0.76, so emergence
   and dive keep the same feel relationship as the surf blend, scaled
   about 15 percent slower so the body has time to roll out.
2. Wave spread, `_writeSpine()` line 195:
   `eRaw = clamp(this._emerge * 1.9 - t * 0.9, 0, 1)`, smoothstep kept.
   Head reaches full lift at `_emerge` 0.53, t = 0.34 s. Head breaches at
   `_emerge` about 0.35, t = 0.20 s, just ahead of surf thrust at 0.27 s.
   Tail starts lifting at `_emerge` 0.47, t = 0.29 s, and reaches 90
   percent lift near t = 1.05 s. Wave transit head-full to tail-up runs
   about 0.7 s across 63 m, roughly 90 m/s of visible roll-out, fast
   enough to feel alive, slow enough to read head first.
3. Sink depth, line 197: `(1 - e) * (rad + 0.9)`. Head top rests 3.45 m of
   travel from sunk to final, still fully buried at e = 0 with margin
   0.9 m past the radius. Less dead underground travel, earlier visible
   motion per station.
4. Breach overshoot, after line 197:
   `y += Math.sin(e * Math.PI) * 0.55 * Math.max(0, 1 - arc / 34);`
   Each station humps up to 0.55 m extra at mid-lift, head and front body
   only, settling onto the 0.22 m ridge. The body visibly rolls out of
   the sand and gives spray a moment to fire. Undulation lines 203-205
   stay as they are; multiply the vertical undulation term by `e` so a
   sunk station holds still.
5. Fresh history on press: track `this._wasSurf`; on the rising edge of
   `ch.surfActive` in `update()`, set `this._history.length = 0` before
   the history block. The existing empty-history branch
   (`src/worm/worm.js:238-241`) reseeds 40 points straight behind facing,
   so emergence always rolls out along the rider's current heading.
6. Breach spray: constructor gains a `spray` parameter; `src/main.js:157`
   passes the existing `spray`. Add `this._prevE = new Float32Array(STATIONS)`.
   In `_writeSpine()`, where `groundY`, `rx`, `rz` are already computed,
   fire on upward crossing of e = 0.55 and downward crossing of e = 0.45,
   every second station (`i % 2 === 0`):
   - count: 12 grains for arc under 13 m, 6 grains beyond; dive uses half.
   - position: station x/z plus lateral offset `rx * side * rad * 0.8`,
     side alternating per grain, y = groundY + 0.25.
   - velocity: lateral `rx * side * (1.6 + rand * 2.2)`, up
     `3.2 + rand * 3.0`, backward along spine direction times
     `0.8 + rand * 1.4`.
   - size 0.14 to 0.32, life 0.9 to 1.6 s, kind 0.25, drag 1.1.
   Full emergence emits about 48 stations averaging 8 grains, roughly 380
   grains against the 5120 pool shared with wake and footfall spray.
   Use a deterministic hash of station and grain index for rand so replays
   match.
7. Mouth gate: multiply the mouth target at line 254 by head lift
   `this._prevE[0]`, so the mouth opens as the head breaches and closes
   through the dive.

Dive check with these values: release at full emergence, `_emerge` falls
at rate 2.9, head submerges near t = 0.36 s, surf blend crosses 0.5 at
0.20 s, so the rider steps off while the head is still visible sinking.
Tail lift crosses 0.45 near t = 0.55 s. Head-first dive, tail last,
matching a forward dive.

## Top risk

Spray and overshoot fire per station from `_writeSpine()`, which runs only
while `_emerge > 0.015` or surf is held. A very short tap of right-click
under about 0.1 s lifts `_emerge` to roughly 0.2, head eRaw near 0.38,
stations cross 0.55 nowhere, and the worm sinks back silently. That reads
fine. The sharper risk sits in the shadow pass: if the cascade render
lists ignore `isVisible`, the sunk worm still writes depth from 3 m under
the terrain and could print a slab shadow on the sand at spawn, the exact
gate failure in shadow form. Verify first in the test below; the fallback
is gating caster render lists on the same `_emerge` threshold.

## Test

Player POV screenshots at every stage, per Anthony's game-build rule:

1. Spawn, hands off: no worm, no slab shadow, 10 s idle. Walk 30 m, turn
   90 degrees, still nothing.
2. Hold right-click: capture at 0.2 s (head breaching with spray, ahead of
   thrust), 0.4 s (head and front body up, wave mid-body), 1.1 s (full
   body ridge behind rider). Head visible in frame at 0.4 s.
3. Release at full surf: capture at 0.2 s, 0.4 s, 0.8 s. Head sinks first,
   spray on the dive crossing, worm fully gone by 1.2 s, no shadow left.
4. Tap right-click for 0.1 s five times: no pop, no stuck half-emerged
   ridge, no spray burst.
5. Hold right-click, steer a hard carve during emergence: spine follows
   the carve, wave still travels head to tail, camera stays outside the
   body.
6. Console clean of the non-finite spine warning through all of the above.
