# r9-068 camera-guard

## Verdict

Ship a camera guard inside the single planned commit. The rig has terrain lift only, so the worm body and the scarf have zero representation in the arm solve. Add four cheap guards in `src/core/camera.js`, one read-only spine query in `src/worm/worm.js`, and one wiring line in `src/main.js`. Keep the worm surf-gated exactly as Anthony ordered. This note changes zero source files.

## Evidence

- `src/core/camera.js:8-10` states the design premise plainly: open field, zero obstacle collision solve, ground alone pushes the arm up. The worm breaks that premise because it is a moving obstacle directly under and behind the rider.
- `src/core/camera.js:179-201` samples terrain height along the arm and lifts `_desired.y`. Terrain height at the eye says nothing about worm volume at the eye. A crest of worm between pivot and eye passes this test cleanly.
- `src/worm/wormGeometry.js:10-13` gives body radius 2.55 m at the mouth, 2.75 m at 1.2 m arc, 2.30 m at 12 m arc, 2.05 m at 24 m arc. `src/worm/worm.js:191-193` places the body top 0.22 m above ground near the rider, tapering to 0.04 m, with the head top at 1.15 m above ground. The visible top sits low while the tube still occupies a wide cylinder the eye can enter from the side during a yaw sweep.
- `src/core/camera.js:28-32` sets pitch range -0.62 to 1.05 and zoom distance 2.6 to 11.0. `src/core/camera.js:171` stretches distance by a factor of 1.38 at full surf, giving a surf minimum eye distance of 3.59 m from the pivot and 8.56 m at the default 6.2 m zoom. At pitch -0.62 the eye drops 0.58 m per metre of arm, so the ground lift carries the whole load of keeping the eye out of the body.
- `src/core/camera.js:24` sets `ARM_SAMPLES = 5`, so samples sit about 1.7 m apart at default surf distance. `src/core/camera.js:195-199` eases the lift with rise rate 26, which closes roughly 35 percent of a new deficit per frame at 60 fps. A fast yaw swing onto the spine therefore spends several frames with the eye inside the tube before lift catches up.
- `src/core/camera.js:203-210` adds trauma shake after the ground lift, up to 0.16 m vertically. Shake can push a legally lifted eye back into the worm or the sand on the same frame.
- `src/core/camera.js:41` sets near plane `minZ = 0.12`. `src/worm/worm.js:62` sets `backFaceCulling = false`, and the character cloth materials do the same, so an eye inside the tube renders interior walls as a dark slab filling the frame. That matches the gate failure picture.
- Scarf geometry sits close to the body axis: `src/character/cloth.js:332-340` places rows from y 1.520 down to 0.580, z -0.100 to -0.280 behind the chest, half width up to 0.102 m. Eye distance from the pivot stays at or above 2.6 m, so scarf entry needs pivot lag. `src/core/camera.js:140-144` springs the pivot with frequency 7.5, and steady lag at surf top speed 19.5 m/s from `src/character/controller.js:32` reaches about 5.2 m. During a hard stop, a direction reversal, or a 180 degree yaw sweep, the lagging pivot drags the eye through the space the scarf occupies.
- `src/main.js:166` injects `rig.groundAt` from terrain. `src/main.js:241` already passes `character.surf` into `rig.update`, so surf-aware guard values need zero new plumbing through the frame loop.
- `src/worm/worm.js:145` and `src/worm/worm.js:224-228` already gate visibility on `_emerge`, driven by `surfActive`. The guard query should honour the same gate and return a null top while the worm stays hidden.

## Exact proposed change

### 1. Worm top query in `src/worm/worm.js`

Add a public method `topAt(x, z)` returning the highest worm surface height at a ground point, or `-Infinity` when the worm is hidden or the point clears the body:

- Return `-Infinity` when `this._emerge <= 0.015`, matching the visibility gate at line 145.
- Walk stations `i = 0; i < 96; i += 2` reading centre x, y, z and arc from `this._texData` row 0. Station spacing along the 63 m body is about 0.66 m, so stride 2 gives 48 checks per query.
- Radius per station: `rad = 2.55 * (1 - Math.min(arc / 63, 1) * 0.82) + 0.30`. The 0.30 m pad covers the gap between the spine formula at `worm.js:190` and the geometry profile peak of 2.75 m at `wormGeometry.js:11`, plus sway amplitude 0.55 m already baked into stored centres at `worm.js:200-202`.
- When horizontal distance `d` to a station centre is below `rad`, candidate top equals `centreY + Math.sqrt(rad * rad - d * d)`. Return the maximum candidate.

Cost: 10 arm samples times 48 stations equals 480 distance checks per frame, trivial beside the cloth solver.

### 2. Arm solve upgrade in `src/core/camera.js`

- `ARM_SAMPLES` 5 becomes 9. Sample spacing at default surf distance drops to about 0.95 m, under half the body diameter, so the spine cannot hide between samples.
- Add `this.wormTopAt = null` beside `groundAt` at line 89. In the sample loop at lines 184-193, compute `const wt = this.wormTopAt ? this.wormTopAt(x, z) : -Infinity;` and take `gh = Math.max(terrainTerm, wt + 0.55 * (0.35 + 0.65 * t))`. Eye clearance over the worm top reaches 0.55 m, easing to 0.19 m near the pivot so the rider framing stays calm.
- Rise rate in the lift easing at line 196 goes 26 to 40. Fall rate stays 4.5, preserving the slow settle the comment at lines 175-178 describes.

### 3. Hard clamps after shake in `src/core/camera.js`

Insert between the shake block ending at line 210 and the assignment at line 212, so shake can never undo the lift:

- Ground floor: `_desired.y = Math.max(_desired.y, this.groundAt(_desired.x, _desired.z) + 0.45 + 0.55 * surf01c)` where `surf01c` is surf01 clamped to 0..1, reusing the clamp pattern at line 171. Guard the call with `if (this.groundAt)`.
- Worm floor: `if (this.wormTopAt) _desired.y = Math.max(_desired.y, this.wormTopAt(_desired.x, _desired.z) + 0.35);`
- Character capsule pushout for the scarf: measure horizontal offset from `targetPos` to `_desired`. When the offset length falls below 0.65 m and `_desired.y` sits below `targetPos.y + 1.75`, push `_desired` horizontally out to 0.65 m along the offset direction, falling back to the negative forward vector when the offset length is under 0.001. Radius 0.65 m covers scarf reach 0.28 m plus half width 0.10 m plus near plane 0.12 m plus margin. This kills scarf entry during pivot lag, stops, and yaw sweeps.

### 4. Surf-aware floors in `src/core/camera.js`

- Effective arm length at line 171 becomes `Math.max(this.distance * (1 + 0.38 * surf01c), 2.6 + 2.6 * surf01c)`. Full surf floor equals 5.2 m, which clears body radius 2.75 m plus shoulder offset 0.85 m plus near plane with room to spare. Zoom intent returns in full when surf ends because the floor follows the eased `character.surf` value.
- Pitch floor at line 113 becomes `PITCH_MIN + 0.47 * surf01c`, giving -0.15 at full surf. Eye height at default surf distance then sits about 0.56 m above the feet before lift, above the 0.22 m body top near the rider. Looking up from under the worm stops being reachable while riding.
- Near plane stays 0.12. Raising it would cut a larger hole in close geometry and shrink depth precision headroom against `maxZ = 4200`. The capsule pushout and worm floor remove the entry itself, so the near plane keeps its current job of clean close framing.

### 5. Wiring in `src/main.js`

One line after line 166: `rig.wormTopAt = (x, z) => worm.topAt(x, z);`

## Top risk

Vertical-only correction can read as a camera pop when the yaw sweep crosses the spine at low pitch, because lift arrives as pure height gain while the view direction holds still. The eased lift with rise rate 40 plus the 0.55 m eye clearance should keep the motion smooth, and the hard floor only engages inside 0.35 m of the surface. Watch the first surf turn at minimum zoom closely during the gate test. If pop shows, soften by raising eye clearance to 0.75 m before touching any other value.

## Test

1. Spawn with zero input. Screenshot: rider and sand visible, worm absent, scarf hanging clear of the frame centre.
2. Hold right-click surf, zoom fully in, pitch fully down toward looking up. Ride 10 seconds straight. Screenshot: whole head visible ahead, eye outside the body, zero interior wall pixels.
3. While surfing at minimum zoom, sweep yaw 360 degrees slowly, then 180 degrees fast. Record or screenshot at 90 degree steps: eye rides over the spine, frame never fills with dark interior.
4. Surf at top speed, release right-click, and immediately reverse direction on foot. Screenshot during the stop: scarf stays outside the near plane, zero cloth interior visible.
5. Repeat step 3 on a steep dune face with hard carves to trigger trauma shake. Eye stays above sand and worm on every frame.
6. Release surf and confirm zoom returns to the 2.6 m minimum and pitch reaches -0.62 again, proving the surf floors release cleanly.
