# r9-016 Emergence and dive animation design

## Verdict

Keep the surf gate and the per station sink already landing in `src/worm/worm.js`. Retune three things before the single commit: drive emergence from `controller.surf` directly, widen the wave so breach travels head to tail over roughly 0.73 s, and make the dive run head first with its own mapping. Add breach spray through the existing `SprayField.emit`. Current values breach the head late, rise almost as one slab, and sink tail first on release.

## Evidence

- Gate: `src/core/input.js:21` holds `surf` while RMB is held, set at lines 70 and 74, cleared on pointer lock loss at line 55. `src/character/controller.js:120` copies it to `surfActive`, line 123 eases `surf` at rate 2.6 entering and 3.4 leaving, line 128 flips to surf physics at `surf > 0.5`. That flip lands at ln2/2.6 = 0.27 s after press and ln2/3.4 = 0.20 s after release.
- Double easing: `src/worm/worm.js:224-226` eases a second scalar `_emerge` at 1.5 in and 2.1 out, on top of the controller ease. Head top crosses the sand when the smoothstep lift reaches about 0.77, which needs `_emerge` near 0.47, reached at 0.43 s. The rider surfs on air for about 0.16 s before any worm shows. On release the head top stays above sand until about 0.36 s, roughly 0.15 s after walking resumes.
- Slab rise: `src/worm/worm.js:194` uses `eRaw = clamp(_emerge * 1.35 - t * 0.35)`. Tail lift starts at `_emerge` 0.26 (0.20 s) and head lift completes at `_emerge` 0.74 (0.90 s), so most of the 63 m body lifts inside one overlapping band. The shallow body stations poke through early because their `topAbove` is only 0.22 m at `src/worm/worm.js:191-192`, against 1.15 m at the head.
- Excess sink depth: `src/worm/worm.js:196` sinks by `rad + 2.4`, about 4.95 m at the head. Fully sunk head top sits about 3.8 m under the sand. Most of the animation travel happens underground and invisible, then the breach reads sudden.
- Dive order: the same `eRaw` formula runs in reverse on release, so tail stations lose lift first and the head lingers last. A diving worm should plunge head first.
- Radius mismatch: `src/worm/worm.js:190` approximates radius as `2.55 * (1 - 0.82t)`. The real profile at `src/worm/wormGeometry.js:10-13` peaks at 2.75 m at 1.2 m arc and holds 2.05 m at 24 m arc, where the approximation gives 1.76 m. Actual body top rides about 0.15 to 0.35 m higher than `topAbove` intends through the mid body.
- Visibility and shadow: `src/worm/worm.js:145` gates `isVisible` on `_emerge > 0.015`, line 229 early returns while hidden, and lines 290-298 force emergence during warm up then hide again. Shadow and prepass casters at lines 48 and 93 read the same spine texture, so a sunk spine sinks in every pass together. Good structure, keep it.
- Spray pool: `src/vfx/particles.js:50` caps the pool at 5120, line 160 exposes `emit(x, y, z, vx, vy, vz, size, life, kind, drag)`, line 180 shows thrown grains want drag near 1.1. `src/main.js:140` creates spray before the worm at line 157, and line 264 updates the worm before `spray.update` at line 267, so grains emitted during worm update render the same frame.

## Exact proposed change

All values below assume `E = controller.surf`, read fresh each frame in `Sandworm.update`, replacing the `_emerge` ease at `src/worm/worm.js:224-228`. Keep `_emerge` only as the visibility gate, set to `E`.

1. Wave mapping, press direction (`surfActive` true), per station with `t = arc / 63`:
   `raw = clamp((E - 0.18) * 2.6 - t * 1.6, 0, 1)`, lift target `raw * raw * (3 - 2 * raw)`.
   Timing at rate 2.6: head top breaches near 0.20 s, just ahead of the 0.27 s physics flip; head lift completes near 0.32 s; breach reaches 24 m arc near 0.29 s, 38 m near 0.42 s, 50 m near 0.49 s, tail tip near 0.73 s. The wave reads as a travelling breach along the full body.
2. Wave mapping, release direction (`surfActive` false):
   `raw = clamp((0.85 - E) * 3.4 - t * 1.6, 0, 1)`, lift target `1 - raw * raw * (3 - 2 * raw)`.
   Timing at rate 3.4: head top submerges near 0.09 s, ahead of the 0.20 s walk flip; 24 m arc submerges near 0.23 s; 50 m near 0.44 s; tail near 0.61 s; fully sunk near 0.73 s. Head leads the dive, tail follows.
3. Reversal smoothing: store per station lift in a `Float32Array(96)`. Each frame move stored lift toward its target with a rate cap of 4.0 per second: `lift += clamp(target - lift, -4 * dt, 4 * dt)`. Re-pressing mid dive then bends the wave around over about 0.25 s with zero positional pop, since the two mappings disagree station by station at the switch instant.
4. Sink depth: replace `(1 - e) * (rad + 2.4)` at `src/worm/worm.js:196` with `(1 - lift) * (topAbove + 0.7)`. Head travel becomes 1.85 m, mid body 0.92 m, tail 0.74 m. Fully sunk top sits 0.7 m under local sand everywhere, which covers the 0.16 m vertical undulation added after the sink at line 205 and slope error from the 0.55 m lateral sway at lines 203-204 shifting the station after `heightAt` sampling at line 188.
5. Real radius: export `radiusAt` from `src/worm/wormGeometry.js:14` and use it at `src/worm/worm.js:190` in place of the linear approximation, so `topAbove` means actual clearance over the sand.
6. Breach spray: pass `spray` into the `Sandworm` constructor from `src/main.js:157`. Track each station previous top clearance, defined as `topAbove - (1 - lift) * (topAbove + 0.7)`. When clearance crosses 0 upward, emit `round(6 + 10 * radiusAt(arc) / 2.75)` grains in a ring of radius `0.85 * radiusAt(arc)` around the station at `groundY + 0.1`: radial speed 2 to 5 m/s, vertical speed 3 to 6.5 m/s, size 0.18 to 0.42 m, life 0.7 to 1.1 s, kind 1 for every third grain and 0 otherwise, drag 1.2. Total emergence emission lands near 1050 grains spread over 0.73 s, inside the 5120 pool alongside the surf plume. On downward crossing emit half that count with vertical speed 1.5 to 3.5 m/s, a settling splash as each station submerges.
7. Seed: keep the underground seed at `src/worm/worm.js:113-114` and the warm up force at lines 290-298 exactly as they stand. Spawn shows clean sand with zero worm and zero worm shadow.

## Top risk

Slope plus sway poking a dorsal fin through the sand while the worm should read hidden. `heightAt` samples at the pre sway position (`src/worm/worm.js:188`), then sway moves the station up to 0.55 m sideways (lines 203-204) and undulation adds up to 0.16 m vertically (line 205). On a steep dune face the sand under the shifted station can sit well below the sampled height. The 0.7 m sink margin in item 4 covers ordinary slopes; a very steep face could still expose the mid body top during the hidden phase and during the early wave. Mitigation if screenshots show a fin: sample `heightAt` after applying sway, which costs the same 96 calls per frame and removes the slope term entirely.

## Test

Screenshot sequence from a fixed camera, player POV, at spawn and on a steep dune face:

1. Spawn, no input, 2 s: zero worm pixels, zero worm shadow.
2. Hold RMB, capture at 0.1, 0.2, 0.35, 0.55, 0.8, 1.2 s: head breaches first near 0.2 s with spray ring, breach front travels toward the tail, full body riding by 1.2 s, rider feet meet the body top as surf physics engages at 0.27 s.
3. Release RMB at full surf, capture at 0.1, 0.25, 0.5, 0.8 s: head plunges first, submergence front travels to the tail, clean sand by 0.8 s.
4. Tap RMB three times at 0.3 s intervals, then hold: zero positional pop at each reversal, wave bends smoothly.
5. Hold RMB while steering across a steep face for 5 s: body top stays glued near the intended clearance, spray count stays inside pool headroom with the surf plume running.
