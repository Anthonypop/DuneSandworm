# R9-067 Camera guard: worm and scarf clipping

## Verdict

Ship a camera-side guard inside `src/core/camera.js`, fed by one injected worm spine sampler. Keep the existing spring arm, shoulder offset, and surf distance multiplier. Add four layers in this order each frame: dynamic surf limits on pitch and zoom, a corrected arm lift that accounts for worm top height, a capsule push-out around the worm spine and the rider, and a final hard clamp after shake. Raise the near plane from 0.12 m to 0.35 m as the last line of defence. The guard runs only while `surf01 > 0.02`, so ordinary on-foot framing stays byte-identical in feel. Worm visibility gating on right-click surf stays with the worm lane; this note covers the eye once the worm exists.

## Evidence

- No obstacle solve exists today. `src/core/camera.js:9-10` states the design plainly: open snow field, ground alone pushes the arm up. The worm arrived after that assumption, and nothing replaced it.
- The only clearance pass samples terrain height along the arm: `src/core/camera.js:179-200`, with `ARM_SAMPLES = 5` at line 27 and `groundClearance = 1.35` at line 91, plus 0.9 m while surfing at line 191. Terrain height knows nothing about a worm body whose top sits above the sand.
- Worm top height is real geometry the eye can enter. `src/worm/worm.js:190-193` sets station centre from `topAbove` (1.15 m at the head easing to 0.22 m at arc 13 m, then 0.04 m) minus radius. `src/worm/wormGeometry.js:10-13` gives radius 2.55 m at the mouth, 2.75 m at arc 1.2 m, 2.30 m at arc 12 m. The head target sits 13 m ahead of the rider (`src/worm/worm.js:150-155`), so the trailing body passes directly under and behind the rider, exactly where the spring arm parks the eye.
- The lift maths under-delivers. Lines 184-195 compute `need` as the worst shortfall along the unlifted segment, then line 199 adds the full lift to `_desired.y` alone. The pivot end stays fixed, so a midpoint sample rises by roughly half the lift. A crest or worm back at mid-arm keeps roughly half its shortfall after the correction.
- The lift also arrives late. Line 196-198 eases `groundLift` upward at rate 26, which closes about 35 percent of the gap per frame at 60 fps. Two to three frames inside the worm read as a black slab flash, matching the gate report. Relax rate 4.5 then holds the lift after the crest passes.
- Shake runs after the clamp. Lines 202-207 add up to 0.16 m of offset on x and y after the ground pass, so shake alone can push a legal eye back inside the worm surface.
- Zoom and pitch limits invite the clip. `DIST_MIN = 2.6` and `PITCH_MIN = -0.62` at `src/core/camera.js:29-31`. At pitch -0.62 the eye drops `sin(0.62) * distance` below the pivot; at the default 6.2 m with the surf multiplier 1.38 from line 171, that drop is about 5.0 m from a pivot only 1.62 m above the feet (line 63). The ground lift then does all the work, with the midpoint flaw above.
- The scarf streams toward the eye. `src/character/cloth.js:323-340` builds a 14-row scarf hanging to y 0.58 m at z -0.28 m behind the neck, with tail pin rates down to 0.18 at line 331. Apparent wind in the solver lays loose cloth flat behind a surf run, so the tail points at a camera parked behind the rider. At minimum zoom the eye sits 2.6 m times 1.38, about 3.6 m from the pivot, and the scarf tail plus pivot spring lag (line 139, frequency 7.5) eat into that gap.
- The near plane turns contact into a slab. `cam.minZ = 0.12` at `src/core/camera.js:41` with `maxZ = 4200` at line 42. A surface 0.13 m from the eye fills the frame, and the 35000 to 1 depth ratio wastes precision everywhere else.

## Exact proposed change

All values land in `src/core/camera.js` unless a line says otherwise. One commit, camera file plus a five-line wiring change in `src/main.js` and a read-only accessor in `src/worm/worm.js`.

1. Near plane: `cam.minZ = 0.35` (line 41). Keep `maxZ = 4200`. Closest legal eye-to-scarf distance under the limits below stays above 2 m, so 0.35 m clips nothing the player should see.
2. Dynamic surf limits, applied where pitch and zoom already clamp (lines 113 and 116-120):
   - `pitchMin = -0.62 + 0.44 * surf01`, giving -0.18 rad at full surf.
   - `distMin = 2.6 + 1.2 * surf01`, giving 3.8 m at full surf, about 5.24 m of arm after the 1.38 multiplier at line 171.
   - Shoulder offset eases from 0.85 to 1.15 with surf01 at line 172, moving the eye off the spine centreline.
3. Arm samples: `ARM_SAMPLES` 5 to 12 (line 27). Sample spacing at full surf arm length drops from about 1.7 m to about 0.7 m, finer than the worm radius.
4. Corrected lift: for each sample with `t > 0.15`, required endpoint lift is `(gh - y) / t`; take the maximum, capped at 3.5 m. Samples at `t <= 0.15` keep the current direct shortfall so the pivot neighbourhood never shoves the eye. Rise rate 26 to 40, relax rate stays 4.5 (lines 196-198). Add a snap: when `need > groundLift + 0.3`, set `groundLift = need` in the same frame. A visible pop beats a frame inside the worm, and the snap triggers only on a genuine breach.
5. Worm top in the height pass: inject `rig.wormTopAt = (x, z) => worm.topAt(x, z)` beside the existing `groundAt` wiring at `src/main.js:166`. `worm.topAt` reads the spine stations already written into `_texData` by `_writeSpine` (`src/worm/worm.js:206-211`) plus the radius profile from `src/worm/wormGeometry.js:10-13`, returns centre y plus radius for stations within 3.2 m horizontally, else negative infinity. In the sample loop, `gh = max(terrainGh, wormTopAt(x, z) + 0.55)`. The 0.55 m margin covers the vertical undulation of 0.16 m at `src/worm/worm.js:205` plus sway.
6. Capsule push-out, new pass after shake (after line 207, before line 210 writes `cam.position`):
   - For every second spine station (48 checks, stride 2 over 96 stations), find the closest point on the segment between consecutive sampled stations to `_desired`. When distance falls below `radius + 0.55`, push `_desired` out along the radial direction to exactly `radius + 0.55`. Two iterations settle corners where two segments compete.
   - Rider capsule: segment from `targetPos + (0, 0.4, 0)` to `targetPos + (0, 1.7, 0)`, radius 0.85 m. This sphere of exclusion covers the scarf root and its streamed tail origin; combined with the 3.8 m surf zoom floor, the tail (about 0.95 m of cloth) can never reach the eye.
   - Smooth the push: store `this.guardPush` as a Vector3, ease toward the computed push at rate 30 when growing and rate 6 when shrinking, mirroring the lift asymmetry. The snap rule from step 4 applies here too: penetration deeper than 0.3 m applies in full immediately.
7. Final hard clamps, last writes before `cam.position.copyFrom(_desired)`:
   - Eye height floor: `_desired.y = max(_desired.y, groundAt(_desired.x, _desired.z) + 0.6)`.
   - Eye-to-pivot floor: when the eye sits closer than 1.6 m to `this.pivot`, scale the offset out to 1.6 m. This guarantees the near plane at 0.35 m plus scarf length stays clear of the rider.
8. Gate the whole guard (steps 2, 5, 6) on `surf01 > 0.02`. `surf01` already arrives as the sixth argument from `src/main.js:241`. On foot, behaviour matches the current build exactly.

Cost: 13 height samples with a station scan each, plus 48 segment checks, per frame while surfing. Trivial against the existing cloth and terrain budgets, zero allocation using module scratch vectors beside lines 19-24.

## Top risk

Push-out fighting the spring arm. The pivot chases the rider through `springDamp` at line 139 while the guard shoves the eye sideways or upward; on a hard carve the trailing worm body sweeps across the arm, and alternating push directions frame to frame could read as judder worse than the clip. Mitigations are built into the values above: eased push with fast growth and slow shrink, 0.55 m margin so contact starts early and gently, and the pitch floor keeping the eye high where the worm top is lowest relative to the arm. If judder still shows in testing, the fallback knob is margin 0.55 to 0.8 with shrink rate 6 to 3, trading a slightly wider arc for calm. A secondary risk is the near plane at 0.35 m clipping a dune crest the eye skims at minimum zoom on foot; the 0.6 m height floor plus 1.35 m arm clearance keep crests outside 0.35 m in practice.

## Test

1. Spawn check: load, touch nothing for 10 seconds. No worm visible, no slab, framing unchanged from the current build. This confirms the surf gate and the guard gate together.
2. Surf straight: hold right-click for 10 seconds at default zoom, pitch swept slowly from full down to full up. Eye stays above the worm back through the whole sweep; head visible ahead at 13 m; no black frames.
3. Minimum zoom surf: scroll fully in while surfing, then pitch fully up. Arm holds at about 5.24 m, eye clears the scarf tail, scarf streams below the eye line.
4. Carve test: surf in hard S-turns for 20 seconds so the trailing body sweeps under the arm. Watch for judder at push-out contact and for any frame inside the body. Record with the screenshot POV method Anthony ordered for game builds.
5. Crest test: surf over a dune crest at minimum zoom with pitch up. The snap rule should lift the eye in one frame with no terrain or worm interior frames.
6. Release test: let go of right-click mid-surf. Worm sinks, guard relaxes over about half a second, zoom floor and pitch floor return to on-foot values without a visible jump.
7. Regression: on foot, walk, jump, and zoom to both limits against a dune face. Framing and ground behaviour match the pre-change build, confirming the `surf01 > 0.02` gate.
