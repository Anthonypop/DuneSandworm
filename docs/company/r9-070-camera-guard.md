# R9-070 Camera guard: worm and scarf clipping

## Verdict

Ship a worm-aware extension of the existing ground clamp, plus a surf distance floor and a larger near plane. The spring arm already solves terrain occlusion with a proven lift. Feeding worm top height into that same lift closes the worm clip with roughly 30 lines across three files. Arm shortening stays out of this commit: shortening needs segment-to-cylinder entry math and a recovery ease, and it risks the camera collapsing toward the scarf during turns.

## Evidence

- `src/core/camera.js:8-10` states the design plainly: open field, no obstacle collision solve, ground alone pushes the arm up. The worm arrived after that assumption.
- `src/core/camera.js:179-200` is the only occlusion guard. It samples `groundAt(x, z)` at `ARM_SAMPLES = 5` points along the arm (`camera.js:27`, `camera.js:184-191`) and lifts `_desired.y` by an eased `groundLift`. Terrain height knows nothing about the worm body, so a spine crossing the arm produces zero lift.
- `src/main.js:166` injects only `rig.groundAt`. No worm sampler reaches the rig.
- Worm bulk: radius profile peaks at 2.75 m at arc 1.2 and holds 2.30 m at arc 12 (`src/worm/wormGeometry.js:10-13`). Head top reaches 1.15 m above sand, easing to 0.22 m at arc 13 (`src/worm/worm.js:190-193`). The rider pivot sits 1.62 m above feet (`camera.js:63`), and the head target rides 13 m ahead of the rider (`worm.js:148-155`), so the thick head section sits exactly where an orbited camera arm sweeps during a look-back or a hard carve, when spine history lags across the arm line.
- Camera reach while surfing: distance 6.2 m default (`camera.js:54`) scaled by 1.38 at full surf (`camera.js:171`) gives 8.56 m, well past the body section trailing the rider. Pitch floor -0.62 (`camera.js:29`) drops the desired eye roughly 5 m below pivot height at that reach, and the terrain lift then parks the eye at terrain plus 2.25 m clearance (`camera.js:91`, `camera.js:191`). Beside the head, worm top at 1.15 m plus lateral radius 2.55 m means the eye can sit inside the cylinder wall while fully legal against terrain.
- Interior render makes the clip read as a black slab: `mat.backFaceCulling = false` (`worm.js:62`) draws the inside of the tube, so an eye inside the body sees dark interior surface filling the frame.
- Scarf: bind pose hangs 0.10 to 0.30 m behind the neck, y 0.58 to 1.52, half width up to 0.102 m (`src/character/cloth.js:323-356`). Apparent wind at surf speed streams it backward toward the camera (`cloth.js:415-418` wind build, quadratic drag in the integrator at `cloth.js:449-465`). Minimum zoom distance is 2.6 m (`camera.js:31`, clamped at `camera.js:116-120`), effective 3.59 m while surfing after the 1.38 scale. Pivot spring lag during deceleration and carve entry eats part of that margin, and near plane 0.12 m (`camera.js:41`) lets scarf cloth cross into a full-frame smear before clipping away.
- Sample spacing: 5 samples over an 8.56 m arm gives 1.71 m spacing. Worm diameter near the head is about 5 m, so samples catch the body. A glancing pass along the flank can still slip between samples.

## Exact proposed change

1. `src/worm/worm.js`: add a public sampler `topAt(x, z)` on `Sandworm`. Return `-Infinity` when `this._emerge <= 0.015` (matching the visibility gate at `worm.js:145` and `worm.js:232`), honouring the order that the worm exists only while the surf button is held. Otherwise loop the 96 stations in `this._texData` row 0, compute horizontal distance `d` to each station centre, take radius from the geometry profile values (`wormGeometry.js:10-13`) plus a 0.15 m margin, and where `d < radius` compute top as `centreY + sqrt(radius*radius - d*d)`. Return the maximum top found, else `-Infinity`. Cost: 96 iterations per call.
2. `src/core/camera.js`: add `this.wormTopAt = null` beside `groundAt` (`camera.js:89`). In the arm loop, replace the `gh` line (`camera.js:191`) so the surface height is `Math.max(this.groundAt(x, z), this.wormTopAt ? this.wormTopAt(x, z) : -Infinity)`, keeping the existing clearance term `(this.groundClearance + 0.9 * surf01) * (0.35 + 0.65 * t)` unchanged. The eased lift rates stay as tuned: rise 26, relax 4.5 (`camera.js:195-197`).
3. `src/core/camera.js:27`: raise `ARM_SAMPLES` from 5 to 9. Spacing at full surf reach drops to about 0.95 m, catching flank passes. Added cost is four extra terrain lookups and four extra 96-station scans per frame, trivial beside the cloth solver.
4. `src/main.js:166`: inject `rig.wormTopAt = (x, z) => worm.topAt(x, z)` beside the existing `groundAt` injection, using whatever local name holds the `Sandworm` instance there.
5. Scarf margin, `src/core/camera.js:116-120`: make the zoom floor surf aware. Clamp `distanceTarget` between `DIST_MIN + 1.4 * surf01` and `DIST_MAX`, so the floor rises from 2.6 m walking to 4.0 m surfing, effective 5.52 m after the 1.38 arm scale. Streamed scarf reach stays under about 1.0 m from the neck, leaving over 4 m of margin.
6. Near plane, `src/core/camera.js:41`: raise `cam.minZ` from 0.12 to 0.22. Cloth and body parts sit metres from the eye at every legal zoom, so 0.22 clips nothing legitimate, and depth precision improves against `maxZ = 4200` (`camera.js:42`).

Values held fixed on purpose: shoulder offset 0.85 (`camera.js:62`), pivot height 1.62 (`camera.js:63`), ground clearance 1.35 plus 0.9 surf bonus (`camera.js:91`, `camera.js:191`), pitch limits (`camera.js:29-30`). Framing stays identical in open sand.

## Top risk

Lift-only protection raises the whole eye when the arm crosses the head, up to roughly head top 1.15 m plus clearance about 1.5 m at mid-arm, so a look-back during a carve can produce a visible camera rise and a slow 4.5-rate settle afterward. The rise reads as the rig climbing over the worm, which suits the fantasy, yet a repeated crossing during S-turns could pump the camera vertically. Mitigation inside the same commit if the test shows pumping: cap the worm contribution to clearance at 0.55 m over worm top by using `wormTop + 0.55 * (0.35 + 0.65 * t)` as a separate term inside the `Math.max`, keeping terrain clearance untouched.

## Test

1. Spawn, touch nothing: worm invisible, camera framing unchanged from current build. Screenshot for the gate record.
2. Hold right-click surf, ride straight 10 s at default zoom: head visible ahead, body trailing under and behind the rider, zero black frames.
3. While surfing, orbit yaw a full 360 degrees slowly at pitch -0.62, then at pitch 0.17, then pitch 1.05: eye climbs over the body each crossing, interior black slab never appears.
4. Zoom fully in while surfing and carve hard left and right in S-turns for 20 s: scarf streams clear of the near plane, no cloth smear across the frame, distance floor holds at 4.0 m target.
5. Release surf mid-carve: worm sinks, `topAt` returns `-Infinity` once emergence falls under 0.015, camera settles to terrain-only behaviour with no residual lift.
6. Walk mode regression: zoom floor back at 2.6 m, dune crest crossing still lifts smoothly, framing matches the pre-change build in open sand.
