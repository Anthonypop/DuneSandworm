# R9-027 Spine geometry: rider on the back, camera clear

## Verdict

The spine maths guarantees the gate failure. The head centre sits below the sand, the back pokes through the rider's feet, and the camera arm has terrain clearance only, with zero worm clearance. Fix placement with one shared radius table, a raised head, a defined back height at the rider station, and a rider lift driven by the same emergence value that raises the worm. The worm stays gated on holding right-click surf, per Anthony's order. One commit carries the whole change.

## Evidence

- Head placement: `src/worm/worm.js:148-155` puts the head target 13 m ahead of the rider. `_writeSpine` then discards that height and recomputes centre height from terrain at `src/worm/worm.js:188-196`: `y = groundY + topAbove - rad`, with `topAbove` starting at 1.15 m at arc 0 and falling to 0.22 m at arc 13.
- Radius mismatch: the `rad` formula at `src/worm/worm.js:190` is `2.55 * (1 - arc/63 * 0.82)`. The real mesh radius comes from `PROFILE` at `src/worm/wormGeometry.js:10-13`, applied at `src/worm/wormGeometry.js:35-36`. The formula under-reads the true radius by 0.16 m at arc 13, 0.30 m at arc 24, and 0.36 m at arc 38. Every station therefore renders higher than `topAbove` promises.
- Rider engulfed: at arc 13, the rider station, intended top is 0.22 m above ground and actual top is 0.38 m above ground. The rider's feet stay pinned to terrain at `src/character/controller.js:135-138` (`position.y` damps to `groundY`, no lift term exists). The back therefore swallows the rider's ankles and shins on every surf frame.
- Head invisible: at arc 0 the centre sits 1.40 m below ground and the top reaches only 1.15 m above ground, with a 2.55 m radius mouth (`src/worm/wormGeometry.js:11`). Most of the mouth funnel and teeth rows (`src/worm/wormGeometry.js:54-73`) stay under the sand. The visible part reads as a low dark ridge ahead of the rider, matching the flat slab report.
- Camera inside the body volume: `src/core/camera.js:170-173` places the eye 6.2 m back, scaled by 1.38 while surfing, so 8.56 m behind the pivot, plus 0.85 m shoulder offset. Straight-line travel puts the eye over arc 21.6, where the true radius is about 2.13 m and actual top is about 0.43 m above ground. The 0.85 m shoulder offset sits well inside the 2.13 m half-width. Ground clearance at `src/core/camera.js:183-199` samples terrain height only, so the arm can pass through the worm on crests, at minimum zoom (2.6 m, `src/core/camera.js:31`), and at low pitch. Near plane is 0.12 m (`src/core/camera.js:41`), so clipping fills the screen.
- Sway fights the rider: `src/worm/worm.js:203-205` adds lateral sway up to 0.55 m and vertical bob up to 0.16 m from arc 14 onward, right under the camera station, with amplitude at the rider station already near full.
- Surf gating already exists and stays: right button sets `input.surf` at `src/core/input.js:70-74`, the controller copies it at `src/character/controller.js:120`, and `src/worm/worm.js:224-234` eases `_emerge` toward it and hides the mesh at `_emerge <= 0.015`. Spawn slab suspicion: shadow and prepass casters register at `src/worm/worm.js:44-46` and in `registerPrepass`, and neither `src/render/shadows.js` nor `src/render/depthPass.js` checks `isVisible` before drawing casters. A hidden beauty mesh can still write shadow and prepass depth at spawn.

## Exact proposed change

Three files, one commit: `src/worm/wormGeometry.js`, `src/worm/worm.js`, `src/character/controller.js`.

1. Single radius source. Export `radiusAt` from `src/worm/wormGeometry.js` (currently private at line 14) and import it in `src/worm/worm.js`. Delete the `rad` formula at `src/worm/worm.js:190`. Spine centre maths and mesh loft then read the same table.
2. Head ahead 11 m. Change the 13 m offsets in `_headTarget` (`src/worm/worm.js:151-152`) to 11 m. Rider station becomes arc 11, true radius 2.32 m.
3. Back height profile. Replace `topAbove` (`src/worm/worm.js:191-192`) with a piecewise linear table, metres of worm top above local ground at full emergence:
   - arc 0: 2.35 (head centre 0.20 m below ground, mouth rim and teeth clear of the sand)
   - arc 1.2: 2.55
   - arc 6: 1.55
   - arc 11: 1.10 (rider station)
   - arc 18: 0.95
   - arc 26: 0.55
   - arc 40: 0.18
   - arc 63: -0.10 (tail tip under the sand)
   Centre height per station: `y = groundY - radiusAt(arc) + topAbove(arc) * e - 0.35 * (1 - e)`, where `e` is the existing smoothed emergence wave from `src/worm/worm.js:194-196`. At `e = 0` the top sits 0.35 m under the sand everywhere, fully hidden. At `e = 1` the top matches the table exactly.
4. Rider lift from the same emergence. In `_writeSpine`, compute the rider station top: `topRider = 1.10 * eRider - 0.35 * (1 - eRider)` with `eRider` evaluated at arc 11, then write `this.controller.rideLiftY = Math.max(0, topRider)`. In `src/character/controller.js`, initialise `this.rideLiftY = 0` in the constructor and change line 138 to damp toward `this.groundY + (this.rideLiftY || 0)`. Feet then track the back surface during emergence, full ride, and sink on release. Full ride lift is 1.10 m. Camera pivot follows rider position (`src/core/camera.js:125-126`), so the whole rig rises with the back.
5. Calm the riding zone. Scale sway by `smoothstep(arc, 18, 30)` with amplitude 0.35 m, and scale vertical bob by `smoothstep(arc, 26, 40)` with amplitude 0.08 m, replacing the `Math.min(arc/14, 1)` and `Math.min(arc/18, 1)` ramps at `src/worm/worm.js:203-205`. The back under the rider and camera stays still; motion lives in the tail.
6. Caster guard. Skip worm shadow and prepass caster draws while `_emerge <= 0.015`, matching the beauty mesh gate at `src/worm/worm.js:231-234`. This closes the spawn slab path through casters.

Camera clearance check with these values, straight travel, default pitch 0.17: eye sits 8.56 m behind the rider over arc 19.6, worm top there is about 0.87 m above ground, eye height is about 1.10 (lift) + 1.62 (pivot) + 1.45 (pitch rise) + 0.22 = 4.39 m above ground. Clearance is about 3.5 m. At minimum zoom the eye sits over arc 14.6, top about 1.03 m, eye height about 3.55 m. At minimum pitch the terrain clearance floor (`groundClearance 1.35 + 0.9` surf bonus, `src/core/camera.js:91` and `src/core/camera.js:191`) holds the eye at least 2.25 m above ground, still 1.38 m above the worm top at the eye station.

## Top risk

Terrain slope between head, rider, and camera stations. `topAbove` is relative to local ground at each station, so crossing a sharp crest can tilt the back line and drop the rider station top relative to the rider's own ground sample, opening a visible gap or intersection at the feet for a few frames. The lift term reads the worm's own station maths, which limits the error to the ground height difference between the rider position and the arc 11 station. Mitigation if screenshots show it: sample `rideLiftY` from ground height at the rider position plus the table value, and accept the back surface sitting slightly off the table on crests.

## Test

1. Spawn, touch nothing, screenshot: no worm, no slab, no shadow blob. Hold right-click: worm emerges head first, head and mouth readable 11 m ahead, rider rises 1.10 m and stands on the back with feet on the surface. Release: worm sinks, rider settles to the sand, mesh hides.
2. Surf straight 10 s at default zoom and pitch, screenshot every 2 s: camera clear of the body in every frame, back visible below the rider, tail sway behind arc 18 only.
3. Surf with minimum zoom, then minimum pitch, then maximum pitch: no frame filled by worm interior, no near-plane clipping.
4. Carve hard left and right across a crest: feet stay planted on the back, gap or intersection at the feet stays under about 0.1 m in screenshots.
5. Numeric check in console during full ride: `controller.rideLiftY` reads 1.10, and spine station arc 11 top (centre y plus `radiusAt(11)`) equals ground height plus 1.10 within 0.02 m.
