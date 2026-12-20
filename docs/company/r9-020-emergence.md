# r9-020 Emergence and dive animation design

## Verdict

The surf gate already exists in the working tree and the sink maths bury the
tube fully. Keep that skeleton. Three changes finish the read: widen the
head to tail wave so the breach travels, match the spine radius to the
geometry profile so stations breach at the moment the curve says, and feed
breach spray through the existing SprayField. One stale history case needs a
reseed guard. All values below slot into the single planned commit.

## Evidence

- Gate chain: right mouse sets `input.surf` (src/core/input.js:70, cleared
  73-75, 55, 111), controller copies it to `surfActive`
  (src/character/controller.js:120), worm reads it at src/worm/worm.js:224.
  Spawn state is hidden: `isVisible = false` and `_emerge = 0`
  (worm.js:39, 43), and warmUp restores both after pipeline compile
  (worm.js:290-298, called src/main.js:189). The spawn slab stays dead as
  long as warmUp keeps that reset.
- Sink depth: centre height is `groundY + topAbove - rad` minus
  `(1 - e) * (rad + 2.4)` (worm.js:193-196). At e = 0 the head tube top sits
  at ground + 1.15 - 2.55 - 2.4 = 3.8 m under the sand. The tail top sits
  2.8 m under. Full burial holds at every station, and the shadow and
  prepass depth materials read the same spine texture (worm.js:78, 91), so
  the buried worm casts nothing and writes no prepass depth.
- Wave today: `eRaw = clamp(_emerge * 1.35 - t * 0.35)` with smoothstep
  (worm.js:194-195), `_emerge` eased at rate 1.5 in, 2.1 out (worm.js:225-226).
  Head half risen at 0.31 s, tail half risen at 0.66 s. The wave crosses
  63 m (src/worm/wormGeometry.js:6) in 0.35 s, near 180 m/s. On screen the
  whole body inflates together and the travelling breach barely registers.
- Surf timing reference: blend eases at 2.6 in, 3.4 out
  (controller.js:123, expDamp src/core/camera.js:236-238). Surf crosses 0.5
  at 0.27 s, which starts surf physics (controller.js:128). Head half risen
  at 0.31 s lands right on that moment. Emergence rate 1.5 in is correctly
  slower than surf in 2.6: the board commits first, the head breaches as
  thrust builds. Dive rate 2.1 against surf out 3.4 leaves the worm visible
  roughly twice as long as the surf pose, and the current wave formula sinks
  the tail first on release, head lingering last.
- Radius mismatch: spine radius uses `2.55 * (1 - t * 0.82)` (worm.js:190)
  while the mesh profile (wormGeometry.js:10-13) runs fatter mid body. At
  arc 24 m the mesh radius is 2.05 against spine 1.75, so the real tube top
  rides 0.30 m higher than `topAbove` intends, and each mid station breaches
  early relative to its e value. At arc 50 m the gap is 1.15 against 0.90.
- Spray reuse path: `SprayField.emit` takes world pos, velocity, size, life,
  kind, drag (src/vfx/particles.js:160), capacity 5120 (particles.js:50).
  main builds spray before the worm (src/main.js:140, 157) and updates worm
  before spray each frame (main.js:264, 267), so grains emitted during worm
  update render the same frame. The worm currently emits nothing.
- Stale history: history survives a full dive (worm.js:229-233 returns
  early, history untouched). If the player walks 100 m and holds surf again,
  the new head point unshifts onto the old path (worm.js:245-247) and the
  spine resamples along that stale line, surfacing the tail far behind along
  ground the player left. The 400 m guard (worm.js:244) catches teleports
  only.

## Exact proposed change

1. Wave curve, worm.js:194. Replace with
   `const eRaw = Math.min(Math.max((this._emerge - t * 0.45) / 0.55, 0), 1);`
   Head starts at press, half risen 0.21 s, full 0.53 s. Mid body half risen
   0.46 s. Tail starts 0.40 s, half risen 0.86 s, effectively full by 2.0 s
   (eRaw 0.91, smoothstep 0.98, residual sink 6 cm). Breach travel reads at
   roughly 95 m/s head to tail. On release the same curve runs backward:
   tail submerges first, head last, which matches a worm settling under the
   rider while the board runs out.
2. Rates, worm.js:225. Keep emerge in at 1.5. Raise dive to 2.6:
   `const eRate = surfWant > this._emerge ? 1.5 : 2.6;`
   Head half sunk 0.50 s after release, tail fully under 0.31 s, mesh hidden
   near 1.6 s. Surf out 3.4 still leads, worm follows inside half a second,
   no floating slab after the pose ends.
3. Radius truth: export `radiusAt` from wormGeometry.js:14 and call
   `const rad = radiusAt(arc);` at worm.js:190. Breach timing then matches
   the curve at every station and `topAbove` means what it says.
4. Breach spray. Pass `spray` into the Sandworm constructor
   (main.js:157 becomes `new Sandworm(scene, sky, shadows, character, terrain, spray)`).
   In `_writeSpine`, after computing e per station, collect stations where
   `e > 0.12 && e < 0.88` and the station is rising
   (`this._emerge > this._prevEmerge`). Emit from an accumulator:
   `this._sprayOwed += simDt * 700 * breachFraction`, capped at 28 grains per
   frame, each grain at a random collected station, lateral offset
   `(Math.random() - 0.5) * 2 * rad` along the station right vector, y at
   `groundY + 0.1`. Grain values copy the surf wake throw stream
   (src/vfx/surfWake.js:560-574): vy `1.6 + Math.random() * 3.4`, lateral
   speed `1.2 + Math.random() * 2.6` outward, size `0.045 + Math.random() * 0.055`,
   life `0.9 + Math.random() * 1.3`, kind 1 with probability 0.18 (size then
   `0.020 + Math.random() * 0.022`, life `0.7 + Math.random() * 0.5`),
   drag `1.0 + Math.random() * 0.8`, clod drag 0.7. Total breach budget near
   600 grains over the 0.9 s wave, well inside capacity 5120 alongside wake
   spray. Dive spray: same collector while sinking, rate 350, vy halved,
   gives the settling splash. Store `_prevEmerge` at the end of update.
5. Reseed guard, worm.js update near line 224. Track `_prevSurf`; on the
   rising edge with `this._emerge < 0.02`, clear `this._history.length = 0`
   so the straight seed behind the head (worm.js:238-240, 40 points at
   1.8 m, covering 72 m against the 63 m body) rebuilds at the current
   position and facing. Mid dive re-press keeps history and resumes the
   curve from the current `_emerge`, zero pop.

## Top risk

Spray colour. SprayField grains shade as snow through the spray fragment
shader, and the terrain palette now reads as sand. Breach grains may render
pale against the dune and read as foam. Check one screenshot before tuning
counts; if pale, the fix is a sand tint uniform in the spray material, owned
by the spray palette topic, and this note only flags it. Secondary risk:
28 grains per frame plus wake emission at full surf speed could approach
pool capacity on low end hardware; emit drops silently when full
(particles.js:166-170), so failure mode is thinner spray, never a hitch.

## Test

1. Spawn, touch nothing, screenshot: no worm, no shadow blob, 10 s wait.
2. Hold right click from standstill, screenshots at 0.2, 0.5, 0.9, 2.0 s:
   head breach first ahead of the rider (head target 13 m forward,
   worm.js:151), wave visibly travelling to the tail, spray along the
   breach line, body top under rider feet by 2.0 s.
3. Release at full surf: tail under first, head gone inside 1.6 s, no slab.
4. Release, wait 1 s, re-press mid dive: worm rises from its sunk depth at
   the same place, no teleport, no history stretch.
5. Dive fully, walk 100 m, turn 90 degrees, hold surf: worm seeds along the
   new facing, tail behind the rider.
6. Watch `spray.liveCount` in the overlay during breach plus full surf:
   peak stays under 4000.
