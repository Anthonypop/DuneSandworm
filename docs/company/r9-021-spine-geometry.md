# R9-021 Spine Geometry: rider on the back, camera clear

## Verdict

The spine maths puts the worm back through the rider legs and gives the rider zero lift, so the tube engulfs him. Raise the back to 1.65 m above the sand at the rider station, lift the rider feet by the same 1.65 m with the existing surf blend, use the true radius profile for centre height, pin sway and vertical undulation to zero around the rider station, and anchor that station under the rider during carves. Head stays 13 m ahead in code today. Camera then rides about 3.6 m above the back at default pitch and keeps 0.9 m or more of clearance at the lowest pitch. Surf gating already exists in code, keep it exactly as the single visibility gate and ship all of this in the one commit Anthony ordered.

## Evidence

- Head placement: `src/worm/worm.js:148-155` `_headTarget()` puts the head at rider position plus facing times 13 m, centre height terrain plus 0.55 m. The brief said 11 m. Code says 13 m, and 13 m is the better value for framing, see below.
- Body path: `src/worm/worm.js:239-258` records head positions into `_history`, and `src/worm/worm.js:157-186` resamples that history by arc length. Arc 13 m therefore lands on the rider only while travelling straight. In a carve the head cuts the corner and arc 13 m sits inside the turn, away from the rider feet.
- Centre height: `src/worm/worm.js:190-193` computes `rad = 2.55 * (1 - arc / 63 * 0.82)`, `topAbove` from 1.15 m at the mouth down to 0.22 m at arc 13 m and 0.04 m by arc 43 m, then `y = groundY + topAbove - rad`.
- Radius mismatch: the true profile in `src/worm/wormGeometry.js:10-13` gives radius 2.55 m at arc 0, about 2.28 m at arc 13, about 2.10 m at arc 21.6, and 2.05 m at arc 24. The linear formula at `worm.js:190` gives 2.12 m, 1.83 m, and 1.75 m at those same stations. The error grows to 0.30 m, and every centimetre of it pushes the rendered top higher than `topAbove` intends, because the vertex shader scales local ring vertices by 1.0 (`src/shaders/lib/worm.wgsl:19-34`, scale from row 1 w, written as 1 at `worm.js:207`).
- Engulfing maths at the rider: centre y equals ground plus 0.22 minus 2.12, so ground minus 1.90 m. Rendered top equals centre plus true radius 2.28 m, so ground plus 0.38 m. Rider feet sit at ground level because `src/character/controller.js:135-138` snaps `position.y` to `groundY` with zero surf lift. The back therefore cuts 0.38 m up the rider shins and the 2.28 m radius tube surrounds him sideways.
- Sway under the feet: `src/worm/worm.js:203-205` adds lateral sway amplitude 0.55 m scaled by `min(arc / 14, 1)`, which is 0.51 m at arc 13, plus vertical undulation amplitude 0.16 m scaled by `min(arc / 18, 1)`, which is 0.12 m at arc 13. The back slides sideways and pumps vertically through the planted feet every cycle.
- Camera station: `src/core/camera.js:54` distance 6.2 m, `camera.js:171` stretches it by 1.38 while surfing, giving 8.56 m behind the pivot, plus shoulder 0.85 m at `camera.js:62` and pivot height 1.62 m at `camera.js:63`. The camera eye therefore sits above arc 13 plus 8.56, roughly arc 21.6, well inside the 2.10 m radius footprint sideways. Its only protection is terrain clearance at `camera.js:184-199`, ground plus 1.35 m plus 0.9 m surf bonus, scaled along the arm. The worm top gets zero representation in that probe, so a low pitch over falling terrain puts the eye inside the tube.
- Spawn slab: visibility already gates on surf. `worm.js:224-235` drives `_emerge` from `ch.surfActive`, hides the mesh at emerge 0.015 or below, and clears history on a fresh press. `worm.js:145` ties `isVisible` to emerge, and `worm.js:292-300` `warmUp()` restores emerge 0 and hides the mesh after pipeline compile. `seedSpine()` at `worm.js:95-114` seeds the head 20 m ahead and 7 m to the side with the centre sunk by radius plus 2.4 m, fully underground. Any overhead slab at spawn comes from a path that skips this gate or runs before it settles. The fix keeps this gate untouched and verifies it in the test below.

## Exact proposed change

One commit, four files, values as written.

1. `src/worm/wormGeometry.js`: export the profile lookup. Change line 14 to `export function radiusAt(arc) {`. No profile values change. Length stays 63 m at line 6.
2. `src/worm/worm.js`:
   - Import `radiusAt` alongside `buildWormMesh, WORM_LENGTH` at line 14.
   - Export `export const RIDE_LIFT = 1.65;` and `export const RIDE_ARC = 13;` near line 17.
   - Replace lines 190-193 with true radius and a raised back profile:
     `const rad = radiusAt(Math.min(arc, WORM_LENGTH));`
     `const topAbove = arc < 13 ? 2.90 + (1.65 - 2.90) * (arc / 13) : 1.65 + (0.55 - 1.65) * Math.min((arc - 13) / 30, 1);`
     `y = groundY + topAbove - rad;`
     Mouth top then sits 2.90 m above sand with centre at ground plus 0.35 m, back at the rider sits 1.65 m above sand, and the back at the camera station arc 21.6 sits 1.33 m above sand, sinking to 0.55 m by arc 43.
   - Anchor the ride zone under the rider after the history resample and before sway. Insert after line 186:
     `const rideW = Math.exp(-((arc - 13) * (arc - 13)) / 18) * 0.85;`
     `x += (this.controller.position.x - x) * rideW;`
     `z += (this.controller.position.z - z) * rideW;`
     Sigma is 3 m, weight peaks at 0.85 on arc 13 and falls under 0.12 by arc 7 and arc 19, so carves keep the back under the feet while the head and tail keep following history.
   - Pin motion at the ride zone. Multiply both sway terms at lines 203-205 by `const ridePin = Math.min(Math.max((Math.abs(arc - 13) - 3) / 7, 0), 1);` so sway and vertical undulation equal zero from arc 10 to arc 16 and reach full amplitude by arc 20 and arc 6.
   - Keep `_headTarget()` at 13 m ahead. Camera to head distance becomes 8.56 plus 13, about 21.6 m, mouth top 2.90 m above sand against rider head height near 3.35 m above sand once lifted, so the head reads in frame ahead and below eye level.
3. `src/character/controller.js`: import nothing new, hardcode the shared value with a comment pointing at `RIDE_LIFT`. Change line 138 to:
   `this.position.y = expDamp(this.position.y, this.groundY + this.surf * 1.65, 26, h);`
   `this.surf` already eases 0 to 1 at line 123 with rate 2.6 in and 3.4 out, close to the worm emerge rates 2.0 in and 2.6 out at `worm.js:225`, so feet rise with the back and settle back to the sand on release. Feet land exactly on the 1.65 m back at arc 13.
4. `src/core/camera.js`: raise the surf clearance bonus at line 191 from `0.9` to `1.9`, giving eye clearance ground plus 3.25 m at the arm end while surfing. The pivot already follows the lifted rider through `targetPos` at lines 124-126, so default pitch puts the eye near ground plus 4.9 m, about 3.6 m above the back at arc 21.6. Lowest pitch keeps the eye at 3.25 m against a 1.33 m back, 1.92 m clear. Shoulder offset 0.85 m stays, it frames the head beside the rider.

Visibility rule stays as coded: worm appears only while right-click surf is held, through `surfActive` at `controller.js:120` into `_emerge` at `worm.js:224-235`.

## Top risk

The rider lift and the worm emergence run on two separate eased values, `surf` in the controller and `_emerge` in the worm, with different rates. During the first half second of a press the feet can rise faster than the back, giving a brief hover, and on release the feet can sink into a still raised back. The rates chosen above keep the gap small, and the emergence wave at `worm.js:194-196` reaches the rider station early since its delay term is only `t * 0.35` with t near 0.21 at arc 13. If the hover reads on screen, drive both from `_emerge` by passing it into the controller, in the same commit, rather than retuning rates blind.

## Test

Player POV screenshots at every stage, per Anthony game rule. One, spawn and idle 5 seconds with no input: no worm visible anywhere, no slab overhead. Two, hold right-click surf on flat sand for 3 seconds: head and mouth visible ahead in frame, rider feet planted on the back with zero tube clipping through the legs, camera clear of the body. Three, hold surf through a hard carve left and right: back stays under the feet, head swings ahead, camera stays outside the tube at default pitch and at lowest pitch. Four, release right-click: worm sinks and disappears, rider settles to the sand, no pop. Five, press surf again immediately: body realigns to facing with zero leftover history kink. Pass means all five frames read clean on Anthony screen.
