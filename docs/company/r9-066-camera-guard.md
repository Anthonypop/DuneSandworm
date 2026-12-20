# R9-066 Camera guard: worm and scarf clipping

## Verdict

Ship a three layer guard in the single planned commit: surf aware arm floor and pitch floor, analytic worm capsule cast that shortens the arm, character separation floor for the scarf. Raise near plane 0.12 to 0.28 as the last line. Ground lift alone cannot solve this gate failure, because the worm is a 5.5 m diameter tube crossing the arm and the lift only knows terrain height.

## Evidence

- `src/core/camera.js:9-10` states the design plainly: open field, zero obstacle collision solve, ground pushes the arm up. The worm arrived after that assumption.
- `src/core/camera.js:28-29`: `DIST_MIN = 2.6`, `DIST_MAX = 11.0`. `src/core/camera.js:41`: `cam.minZ = 0.12`, `maxZ = 4200`. `src/core/camera.js:65,69-70`: default distance 6.2, shoulder 0.85, pivot height 1.62.
- `src/core/camera.js:185-188`: desired eye equals pivot minus forward times `distance * (1 + 0.38 * surf01)`, plus shoulder and 0.22 up. Zoomed fully in while surfing, arm length is 2.6 * 1.38 = 3.59 m. Default surf arm is 6.2 * 1.38 = 8.56 m.
- `src/core/camera.js:25-26`: pitch range -0.62 to 1.05. Pitch -0.62 drops the eye sin(0.62) * 8.56 = 4.97 m below the pivot before ground lift, so the lift does all the rescue work during surf.
- `src/core/camera.js:193-213`: ground guard samples 6 points along the arm (`ARM_SAMPLES = 5`, line 23), clearance 1.35 m plus 0.9 m at full surf, eased 0.35 to 1.0 along the arm, lift rises at expDamp rate 26 and relaxes at 4.5. Samples sit 8.56 / 5 = 1.71 m apart at default surf distance, and every sample reads terrain height only, wired at `src/main.js:166` as `terrain.heightAt`.
- `src/core/camera.js:215-220`: trauma shake adds up to 0.16 m in x and y after the ground guard ran. Shake can spend clearance the guard just bought.
- `src/worm/wormGeometry.js:10-13`: radius profile peaks at 2.75 m at arc 1.2 m, 2.55 m at the mouth rim, 2.30 m at arc 12 m. Tube diameter near the head is 5.5 m, wider than the zoomed in surf arm of 3.59 m.
- `src/worm/worm.js:154-161`: head target sits 13 m ahead of the rider, so the body trails through and behind the rider, exactly where the spring arm lives. `src/worm/worm.js:195-204`: spine centre height puts the top 1.15 m above ground at the head easing to 0.22 m at arc 13 m, radius formula `2.55 * (1 - 0.82 * arc / 63)`, emergence sinks each station by `(1 - e) * (rad + 2.4)`.
- `src/worm/worm.js:224-235`: emergence is surf gated, mesh hidden at emerge 0.015 or less while surf is off. The guard must honour the same gate so a hidden worm exerts zero push, per Anthony order that the worm appears only while holding right click surf.
- `src/worm/worm.js:90`: worm material has `backFaceCulling = false`. An eye inside the tube sees interior backfaces filling the screen, which matches the flat black slab symptom.
- `src/character/cloth.js:325,332-340`: scarf panel rows run y 1.520 down to 0.580, z -0.100 to -0.300 behind the neck, half width up to 0.102. Scarf extent from the body axis stays under 0.31 m, so scarf clipping needs eye separation under roughly 0.43 m including the 0.12 near plane. Normal minimum eye to pivot distance is about 2.74 m, so scarf entry happens only when pivot spring lag (`src/core/camera.js:152`, freq 7.5), ground lift, and shake collapse separation during hard surf turns. A separation floor fixes that case with zero effect on normal framing.
- `src/main.js:241` runs `rig.update` before `src/main.js:264` runs `worm.update`, so guard capsules read last frame spine. At `SURF_MAX = 19.5` m/s (`src/character/controller.js:32`) one frame at 60 fps moves the spine 0.33 m. Guard margin 0.45 m covers that staleness plus the 0.16 m vertical sway at `src/worm/worm.js:211`.
- `src/render/shadows.js:178-184` reads `camera.minZ` for cascade fitting, so a near plane change flows through automatically.

## Exact proposed change

### 1. Surf aware floors in `src/core/camera.js`

- Arm length floor: `armLen = Math.max(this.distance * (1 + 0.38 * surf), 3.4 + 2.2 * surf)` where `surf` is clamped surf01. Walk floor 3.4 m, full surf floor 5.6 m. Default framing stays untouched at 6.2 m walk and 8.56 m surf. Zoom in during surf stops at 5.6 m, outside the 2.75 m peak worm radius plus 0.45 m margin plus shoulder geometry.
- Pitch floor: clamp pitch against `-0.62 + 0.52 * surf`, giving -0.62 walk and -0.10 full surf. At pitch -0.10 and arm 8.56 m the eye sits 0.85 m below pivot height, roughly 0.99 m above rider feet before lift, clearing the 0.22 m body top under the rider by 0.77 m.
- Near plane: `cam.minZ = 0.28`. Depth ratio improves from 35000 to 15000. Guard margins keep geometry at 0.45 m or farther, so 0.28 only clips during a guard failure, turning a screen filling slab into a brief see through.

### 2. Worm capsule cast

- Add `Sandworm.guardCapsules(out)` in `src/worm/worm.js`: writes preallocated Float32Array rows `[ax, ay, az, bx, by, bz, radius]` for every 3rd station of 96 (`STATIONS`, `src/worm/worm.js:14`), giving 32 capsules, radius from the existing formula at `src/worm/worm.js:197` plus 0.45 m margin. Return count 0 when emerge is 0.015 or less. Zero allocation per frame.
- Wire in `src/main.js` beside line 166: `rig.wormGuard = (out) => worm.guardCapsules(out);` mirroring the existing `groundAt` injection pattern at `src/core/camera.js:88-93`.
- In `CameraRig.update`, after ground lift and shake, cast segment pivot to desired eye against the 32 capsules. On earliest entry at distance `hit`, allowed arm equals `Math.max(hit - 0.05, 1.25)` and desired eye rescales along the pivot to eye vector, which also shrinks shoulder offset and centres the rider as the arm pulls in.
- Smoothing state `this.guardScale`, init 1, reset in `reset()` beside `groundLift`. Target scale equals allowed divided by full arm length. Pull in applies same frame with zero easing, release eases at expDamp rate 3.5. Fast in, slow out matches the ground lift asymmetry at `src/core/camera.js:208-210`.
- Origin inside a capsule fallback: push desired eye up to capsule centre y plus radius plus 0.45 at the eye xz. This covers the rider standing over the head section during emergence.
- Move shake before the guard solve, then apply one final hard floor after everything: `desired.y = Math.max(desired.y, groundAt(desired.x, desired.z) + 0.60 + 0.40 * surf)`. Hard floor 0.60 m walk, 1.00 m surf, under the eased clearance targets of 1.35 and 2.25, so it fires only on true penetration.

### 3. Character and scarf separation floor

- Anchor equals targetPos plus 1.35 m up, near scarf top row y 1.520 and pivot 1.62. If eye to anchor distance is under 1.25 m, push the eye out along the anchor to eye direction to exactly 1.25 m. Scarf extent 0.31 m plus near plane 0.28 plus 0.66 m margin equals 1.25 m. Normal minimum separation near 2.74 m means this layer stays silent outside spring lag collapses.

## Top risk

Arm pull in during tight surf turns can pump framing if the body curve sweeps across the cast segment repeatedly, reading as camera breathing. Mitigations already in the design: instant pull in with 3.5 rate release, 0.45 m margin absorbing spine sway of 0.55 m lateral at `src/worm/worm.js:209` scaled by arc, and the 5.6 m surf floor keeping most turns clear of the tube entirely. Watch for pumping in the test below before tuning rates further.

## Test

1. Spawn, hold no buttons for 10 s: worm invisible, camera framing identical to current build, guard scale stays 1.
2. Hold right click surf, zoom fully in, pitch fully up, orbit 360 degrees slowly: eye never enters the tube, zero black slab frames, arm holds at or beyond 5.6 m, pitch stops at -0.10.
3. Surf at full speed, hard alternating carves for 30 s with camera behind, then camera swung to front quarter looking back at the head: head and mouth stay visible, arm pull in events release smoothly with zero pumping, scarf never crosses the near plane.
4. Release right click mid carve: worm sinks, guard count drops to 0 at emerge 0.015, camera returns to walk floors 3.4 m and pitch -0.62 with zero snap.
5. Crest crossing at speed with shake trauma triggered: final hard floor keeps eye at least 1.00 m over terrain during surf, zero snow interior frames.
