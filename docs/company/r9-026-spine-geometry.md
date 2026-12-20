# R9-026 Spine Geometry: rider on the back, camera clear

## Verdict

The spine places the worm top above the rider feet, so the rider stands inside the body. The fix raises the rider onto a higher back, raises the head crest, and makes the spine height use the real geometry radius. Surf gating already exists in the current code and stays untouched. One coordinated change across `worm.js`, `wormGeometry.js`, and `controller.js` solves placement; camera code needs zero changes once the rider rises, because the pivot follows the rider position.

## Evidence

- Head target sits 13 m ahead of the rider: `src/worm/worm.js:164-165` (`fx * 13`). The rider therefore stands at arc 13 m on the spine. The brief figure of 11 m is stale relative to current code.
- Rider feet snap to terrain height: `src/character/controller.js:156-160` sets `position.y` toward `groundY` with zero ride offset.
- Spine centre height comes from `y = groundY + topAbove - rad` at `src/worm/worm.js:203-210`, with `topAbove` tapering 1.15 m at the head to 0.22 m at arc 13, then 0.04 m at arc 43.
- The spine radius formula `2.55 * (1 - arc / 63 * 0.82)` at `src/worm/worm.js:206` disagrees with the geometry profile in `src/worm/wormGeometry.js:10-13`. Measured disagreement: +0.10 m at arc 6, +0.16 m at arc 13, +0.27 m at arc 21.6, +0.32 m at arc 30. Actual worm top above sand equals `topAbove` plus that disagreement, giving 0.38 m at the rider station and 0.44 m at the camera station. Feet at sand level sit 0.38 m inside the body. That is the engulfing slab in the gate screenshot.
- Lateral sway reaches 0.51 m at the rider station (`src/worm/worm.js:218`, amplitude 0.55 scaled by `arc / 14`), sliding the back sideways under fixed feet. Vertical undulation adds plus or minus 0.12 m at the rider station (`src/worm/worm.js:220`).
- Head crest reaches only 1.15 m above sand (`src/worm/worm.js:207`), with mouth centre 1.40 m under sand. From a camera 3.29 m above the feet (`src/core/camera.js:56,64,175-178`: pivot height 1.62, distance 6.2 scaled by 1.38 while surfing, pitch 0.17), the low crest reads as a flat strip and the mouth stays buried. That matches the missing head at the gate.
- Camera station sits at arc 21.4 m (13 plus 8.56 m arm). Camera height clears the current 0.44 m top at default pitch, and the ground lift at `src/core/camera.js:186-205` samples terrain only, so a crest between rider and camera on a slope can still cross the sight line to the legs. Raising the rider lifts pivot and camera together, which clears the whole arm.
- Surf gating already works: `src/core/input.js:70,74` sets `input.surf` from the right button, `src/character/controller.js:130` copies it to `surfActive`, and `src/worm/worm.js:238-246` hides the mesh at emergence 0.015 or lower. Spawn visibility in the gate build predates this gate or came from `warmUp` at `src/worm/worm.js:292-301` leaking a visible frame; verify in the test below.

## Exact proposed change

1. Export the profile sampler: in `src/worm/wormGeometry.js`, change `function radiusAt` (line 14) to `export function radiusAt`. Import it in `src/worm/worm.js:13` alongside `buildWormMesh, WORM_LENGTH`.
2. Spine height uses the real radius and a rideable back profile. Replace `src/worm/worm.js:206-210` with:
   - `const rad = radiusAt(arc);`
   - `const topAbove = arc < 13 ? 2.30 + (0.85 - 2.30) * (arc / 13) : 0.85 + (0.30 - 0.85) * Math.min((arc - 13) / 30, 1);`
   - Keep `y = groundY + topAbove - rad;` and the emergence sink lines unchanged.
   - Result: head crest 2.30 m above sand, back top 0.85 m at the rider, 0.70 m at the camera station, 0.30 m at arc 43. Mouth centre sits 0.25 m under sand with the rim crest well clear, so the head reads from behind.
3. Rider lift driven by emergence at the rider station. In `src/worm/worm.js` `update`, after the emergence easing at lines 238-241, add:
   - `const eR = Math.min(Math.max(this._emerge * 1.35 - (13 / WORM_LENGTH) * 0.35, 0), 1);`
   - `ch.rideLift = 0.85 * eR * eR * (3 - 2 * eR);`
   - The formula mirrors the per-station emergence easing at `src/worm/worm.js:211-213`, so feet and back rise together. `src/main.js:264` runs worm update after character update, giving a one frame lag against a 0.5 s emergence time constant. Acceptable.
4. Controller consumes the lift. In `src/character/controller.js`, add `this.rideLift = 0;` near line 58, and change line 160 to damp toward `this.groundY + this.rideLift`. Camera pivot, figure, and contact all read `position`, so every consumer rises together.
5. Calm the back under the feet. Change sway scale at `src/worm/worm.js:218` from `Math.min(arc / 14, 1)` to `Math.min(Math.max((arc - 10) / 18, 0), 1)`, giving 0.09 m sway at the rider and full sway from arc 28. Change vertical undulation scale at line 220 from `Math.min(arc / 18, 1)` to `Math.min(Math.max((arc - 16) / 18, 0), 1)`, giving zero bob at the rider station.
6. Camera: zero edits. Pivot height 1.62 above raised feet puts the eye 4.14 m above sand at default pitch, clearing the 0.70 m top at its station by 3.44 m. The existing surf clearance bonus at `src/core/camera.js:197` stays as slope insurance.

## Top risk

`position.y` feeds figure posing, contact stamps, wake, and spice collection. A 0.85 m lift during surf could float footprints and wake lip above the sand or break a ground-distance check somewhere downstream. Mitigation: keep `groundY` as the terrain value everywhere and apply lift only to `position.y`; grep consumers of `position.y` before committing, and confirm wake and contact read `groundY` or terrain height for stamping.

## Test

1. Spawn, hold nothing for 5 s: zero worm visible, screenshot confirms clean sand. This also settles the `warmUp` leak question.
2. Hold right-click 3 s on flat sand, screenshot from default camera: head crest and mouth rim visible ahead, rider feet planted on the back with a visible body width either side, legs fully clear of the surface, camera arm clear of the body.
3. Release right-click: worm sinks, feet return to sand level in step with the back, zero floating gap at any frame in a 60 fps capture.
4. Surf a dune crest and carve hard left and right at full speed: feet stay on the back through sway, sight line to the legs stays open, head stays in frame at pitch extremes -0.62 and 1.05.
5. Zoom to minimum distance 2.6 while surfing: near plane stays outside the body and the scarf.
