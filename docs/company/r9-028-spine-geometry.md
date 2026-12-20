# r9-028 spine-geometry

## Verdict

The spine maths buries the head and raises the back through the rider. The rider also stays at sand height, so a raised back can only engulf the legs. Fix: head 11 m ahead, a deck station at arc 11 m with its top 1.63 m above local sand, rider feet lifted 1.55 m while surfing, and a falling top line behind the rider so the camera arm passes over a sunken back. Surf gating already exists and stays: right mouse sets `input.surf` (`src/core/input.js:70-74`), the controller copies it to `surfActive` (`src/character/controller.js:120`), and the worm fades `_emerge` from that flag and hides below 0.015 (`src/worm/worm.js:224-235`, `src/worm/worm.js:145`).

## Evidence

1. Head burial. `_headTarget` puts the head 13 m ahead of facing (`src/worm/worm.js:148-155`). `_writeSpine` sets the head top 1.15 m above sand (`src/worm/worm.js:191-193`). Mouth radius is 2.55 m (`src/worm/wormGeometry.js:10-12`), so the head centre sits at sand minus 1.40 m and only a 1.15 m cap of a 5.10 m diameter mouth clears the sand. The mouth opening reads as buried, which matches the missing head at the gate.
2. Radius mismatch at the rider. The geometry profile gives radius 2.26 m at arc 13 m, the rider station (`src/worm/wormGeometry.js:10-12`). `_writeSpine` approximates radius as `2.55 * (1 - arc / 63 * 0.82)`, giving 2.11 m at arc 13 m (`src/worm/worm.js:190`). With `topAbove` 0.22 m at that station (`src/worm/worm.js:191-192`), the real top lands at sand plus 0.37 m. Rider feet sit at `groundY` with zero lift (`src/character/controller.js:135-138`), so the back swallows the boots and shins.
3. Camera station height. Surf distance is `6.2 * 1.38 = 8.56 m` behind a pivot 1.62 m above the feet (`src/core/camera.js:54-63`, `src/core/camera.js:124-126`, `src/core/camera.js:170-173`). That places the camera over arc 21.4 m, where the same radius mismatch puts the real top at sand plus 0.43 m. Ground clearance samples terrain height only (`src/core/camera.js:179-199`), so the arm has zero knowledge of the worm surface crossing its segment.
4. Spine wander at the deck. Lateral sway reaches 0.43 m at arc 13 m and vertical undulation adds plus or minus 0.10 m (`src/worm/worm.js:203-205`). The deck centre drifts sideways under the rider every cycle.
5. Spawn heading split. Camera yaw starts at 2.4 rad (`src/core/camera.js:51`) and character facing starts at 0 (`src/character/controller.js:53`). A fresh surf press seeds history straight behind the head along facing (`src/worm/worm.js:226`, `src/worm/worm.js:240-242`), so the body line crosses the camera arm at roughly 137 degrees. The radius 2.3 m tube crossing the arm reads as the overhead slab, and the head sits outside the view direction.
6. Skinning is sound. `wormSkinPoint` places local x on right, local y on up, and mouth depth on forward (`src/shaders/lib/worm.wgsl:27-34`). Right and up come from the spine rows (`src/worm/worm.js:208-211`). Placement values need the change; the shader frame needs none.

## Exact proposed change

One commit, three files: `src/worm/wormGeometry.js`, `src/worm/worm.js`, `src/character/controller.js`.

1. Export `radiusAt` from `src/worm/wormGeometry.js:14` and call it in `_writeSpine` and `seedSpine`. Delete the linear radius approximation at `src/worm/worm.js:190` and the seed approximation at `src/worm/worm.js:113`.
2. Head distance 13 m to 11 m in `_headTarget` (`src/worm/worm.js:151-152`). Rider station becomes arc 11 m, radius 2.33 m.
3. Replace the `topAbove` formula (`src/worm/worm.js:191-192`) with piecewise linear anchors, arc metres to top height above local sand: `[0, 3.85], [3, 3.35], [7, 2.35], [11, 1.63], [15, 1.15], [20, 0.45], [28, 0.05], [40, -0.35], [63, -0.35]`. Head centre then sits 1.30 m above sand with the lower mouth buried, deck top sits 1.63 m above sand, and the back behind the camera station (arc 19.4 m at full surf distance) sits near 0.53 m above sand. Keep the emergence sink at `src/worm/worm.js:194-196` so stations rise head first.
4. Rider lift in the controller: add `ride01`, eased toward `surfActive ? 1 : 0` at rate 2.0, matching the worm emergence rate at `src/worm/worm.js:225`. Change the snap target at `src/character/controller.js:138` to `this.groundY + 1.55 * this.ride01`. Feet rest 0.08 m inside the deck top, which reads as contact. Camera pivot follows automatically through `targetPos` (`src/core/camera.js:125-126`), reaching sand plus 3.17 m, with 2.6 m of clearance over the back at the camera station.
5. Shared emergence: worm `_emerge` reads `ch.ride01` in place of its own integration (`src/worm/worm.js:224-230`), so deck rise and feet rise stay locked frame by frame. Visibility threshold 0.015 stays.
6. Sway window: multiply sway and vertical undulation (`src/worm/worm.js:203-205`) by a smoothstep from arc 16 m to arc 24 m. Deck and camera approach stay centred; the tail keeps its travelling wave.
7. Heading alignment: on the rising edge of `surfActive` in the controller, set `this.facing = rig.yaw` before the surf step. History seeding at `src/worm/worm.js:240-242` then lays the body through the rider with the head inside the view.

## Top risk

Lifting `position.y` feeds every consumer of character height: figure pose, contact stamps, spray, wake, and spell aim all read the same vector (`src/main.js:231-264`). Footprints or spray spawning 1.55 m in the air during surf is the likeliest regression. Mitigation inside the same commit: contact and spray read `groundY` for spawn height while `ride01` exceeds 0.5, and stepping already stops during surf (`src/character/controller.js:260`).

## Test

1. Spawn, hands off: screenshot shows sand and rider only, zero worm pixels.
2. Hold right mouse 2 s on flat sand, screenshot from the default rig: mouth opening visible 11 m ahead, head top near 3.85 m above sand, boots on the back with the deck top 0.08 m over the sole line.
3. Numeric probe in the same frame: station arc 11 top minus rider feet equals 0.08 m within 0.02 m; minimum clearance between the camera arm segment and the spine top line exceeds 0.5 m.
4. Orbit pitch to both clamps (`src/core/camera.js:29-30`) and zoom to 2.6 m and 11.0 m (`src/core/camera.js:31-32`) while surfing: zero frames with worm surface crossing the near plane.
5. Carve a 90 degree turn at speed and release right mouse: body follows the rider path through the turn, then sinks and hides within 1 s, rider settles back to sand height.
