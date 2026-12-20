# R9-061 Camera guard: worm and scarf clipping

## Verdict

Add a worm capsule lift plus a surf distance floor inside `src/core/camera.js`, fed by one extra `facing` argument from `src/main.js:241`. The current rig guards terrain height only, and three measured gaps let the eye reach the scarf stream and the worm crest: pivot spring lag at surf speed, eased ground lift during pitch flicks, and arm samples spaced wider than the head crest. All values below fit the single planned commit alongside the surf-gated worm visibility already present at `src/worm/worm.js:224-228` and `src/worm/worm.js:145`.

## Evidence

- Terrain is the sole obstacle in the rig. The header at `src/core/camera.js:9-10` states the open-field assumption, and the only collision pass is the ground lift at `src/core/camera.js:178-200`, sampling `ARM_SAMPLES = 5` intervals (`src/core/camera.js:27`), so six probes span the arm.
- Default surf eye distance is 6.2 x 1.38 = 8.56 m behind the pivot (`src/core/camera.js:54`, `src/core/camera.js:171`), giving probe spacing near 1.71 m. Minimum zoom gives 2.6 x 1.38 = 3.59 m (`src/core/camera.js:31`, `src/core/camera.js:171`).
- Pivot lag eats most of that minimum. The critically damped spring at frequency 7.5 (`src/core/camera.js:139`) carries steady-state lag 2v/7.5, which equals 5.20 m at `SURF_MAX = 19.5` (`src/character/controller.js:32`). Travel lead returns v x 1.35 x 0.09 = 2.37 m (`src/core/camera.js:130-133`). Net pivot position sits 2.83 m behind the rider at top speed, so a minimum-zoom eye sits roughly 0.76 m behind the rider, offset 0.85 m at the shoulder (`src/core/camera.js:62`).
- The scarf occupies exactly that space at speed. Its bind rows run from y 1.520, z -0.100 down to y 0.580, z -0.280 (`src/character/cloth.js:332-339`), a 0.94 m tail behind the neck, and apparent wind streams it backward toward the eye during a surf run (`src/character/cloth.js:411-418`). Eye to scarf separation near 1.1 m leaves the near plane at 0.12 m (`src/core/camera.js:41`) with almost no margin during carve swing, hence cloth filling the frame.
- The worm body passes under the rider and under the eye. Head target sits 13 m ahead of facing (`src/worm/worm.js:148-153`), body top holds 0.22 m above ground from arc 13 m rearward and rises to 1.15 m at the mouth (`src/worm/worm.js:190-193`), with radius 2.55 to 2.75 m near the head (`src/worm/wormGeometry.js:10-12`).
- Pitch flicks drop the eye into that crest. `PITCH_MIN = -0.62` (`src/core/camera.js:29`) lowers a minimum-zoom surf eye to about 0.29 m under ground level before lift, counting pivot height 1.62 m (`src/core/camera.js:63`). Ground lift rises through `expDamp` at rate 26 (`src/core/camera.js:196-198`), closing roughly 35 percent of the gap per 60 fps frame, so several frames render inside the body during a fast look-up.
- Clearance near the pivot stays under the head crest. Surf clearance at the eye totals 1.35 + 0.9 = 2.25 m, scaled by 0.35 at the pivot end (`src/core/camera.js:91`, `src/core/camera.js:191`), giving 0.79 m at t 0 and 1.08 m at t 0.2. Swinging the camera ahead of the rider puts the inner arm over the 1.15 m head crest with legal eye height and a crossed arm segment.
- Shake lands after every guard. Trauma offsets up to 0.16 m apply at `src/core/camera.js:201-207`, after the ground lift, and the result writes straight to `cam.position` at `src/core/camera.js:210`. A grazing eye can re-enter the crest on shake alone.
- Frame order limits guard data. `rig.update` runs at `src/main.js:241` and `worm.update` at `src/main.js:264`, so worm spine data reaches the camera one frame stale. Facing and position from the controller stay current, and the head anchor derives from those two values alone (`src/worm/worm.js:148-153`).

## Exact proposed change

All edits land in `src/core/camera.js` plus one argument at `src/main.js:241`, inside the single planned commit.

1. Pass facing through: `rig.update(dt, character.position, _vel, character.lean, character.speed01, character.surf, character.facing)` at `src/main.js:241`; extend the signature at `src/core/camera.js:110` with `facing = 0`.
2. Surf distance floor at `src/core/camera.js:171`: effective distance equals `Math.max(this.distance * (1 + 0.38 * surf), 2.6 + 2.6 * surf)`, giving a 5.2 m floor at full surf while preserving the stored zoom preference. Minimum-zoom eye separation behind the rider grows from 0.76 m to about 2.4 m before the lead change below.
3. Travel lead factor 0.09 to 0.12 at `src/core/camera.js:132-133`. Lead at top speed becomes 3.16 m, net pivot lag drops to 2.04 m, and the floored eye sits about 3.16 m behind the rider, clear of the 0.94 m scarf stream with over 2 m spare.
4. Pitch floor blends with surf at `src/core/camera.js:113`: clamp against `-0.62 + 0.27 * surf01`, reaching -0.35 at full surf. Eye drop at the 5.2 m floor shrinks to 1.78 m, leaving the lifts a short remainder to cover.
5. Arm probes rise from 5 to 12 at `src/core/camera.js:27`, spacing near 0.66 m at default surf distance, finer than the head radius.
6. Worm capsule lift, new block after the ground lift at `src/core/camera.js:200`. For each arm probe, compute arc as `13 - dot(probe - targetPos, facingDir)` with `facingDir = (sin(facing), 0, cos(facing))`, radius as `2.55 * (1 - arc / 63 * 0.82)` matching `src/worm/worm.js:190`, and crest height from the `topAbove` profile at `src/worm/worm.js:191-192`. When arc falls inside -2 to 40 and lateral distance from the facing axis stays under radius + 0.45, required probe height equals `groundAt(x, z) + topAbove + 0.45`. Track the worst shortfall, scale by `surf01`, ease a `wormLift` value at rate 40 rising and 4.5 falling, and add it to `_desired.y`. The 0.45 m margin covers the 0.55 m lateral sway at `src/worm/worm.js:203` partially, with the lateral gate absorbing the rest.
7. Eye to pivot separation floor of 1.15 m, applied after the lifts: when `|_desired - this.pivot|` falls under 1.15, push `_desired` out along that vector to 1.15. This catches spring swing crossings toward the scarf during direction reversals.
8. Near plane blends with surf each frame beside `cam.fov` at `src/core/camera.js:211`: `cam.minZ = 0.12 + 0.23 * surf01`, reaching 0.35 m at full surf. Residual grazes clip away cleanly, and the depth ratio against `maxZ = 4200` (`src/core/camera.js:42`) improves threefold.
9. Move the shake block (`src/core/camera.js:201-207`) ahead of the ground and worm lifts, so both lifts evaluate the final eye position including trauma offset.

## Top risk

The straight facing axis approximates a curved history spine. In a hard carve the body bends away from the axis by metres at arc 20 m and beyond, so the capsule can lift the camera over empty sand on the outside of a turn and miss the body on the inside. The 0.45 m margin, the lateral gate, and the slow 4.5 fall rate soften the first failure; the distance floor and pitch floor carry the second. If carve testing shows visible pumping, the follow-up is feeding three spine points from the worm into the rig, still inside the same guard block.

## Test

Player-view screenshots plus a temporary console probe logging eye height minus crest height and eye to rider horizontal distance each frame, across this matrix: spawn with no right-click held and worm hidden; hold right-click at minimum zoom to top speed in a straight line; full look-up flick at minimum zoom; yaw 180 degrees so the arm crosses the head; hard carve left and right at top speed; release right-click and watch the sink. Pass criteria: probe values stay positive with eye to rider distance over 2.0 m during surf, zero frames show black slab interior or scarf filling the frame, and camera rise during carves stays smooth with no visible pumping.
