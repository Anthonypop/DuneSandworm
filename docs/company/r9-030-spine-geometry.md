# R9-030 Spine geometry: rider on the back, camera clear

## Verdict

The spine centre height uses a made-up radius that disagrees with the real
mesh profile, so the rendered back sits 0.38 m above the rider feet and
0.44 m above the ground under the camera arm. The head cap reaches only
1.15 m above ground at 13 m ahead, below rider eye height, so the head reads
as a flat slab. Fix: compute centre height from the true profile radius,
raise the head top to 3.0 m, pin the back top at rider feet level at arc 13,
drop it below ground level behind the rider, and zero the sway and bob in
the rider plus camera zone. Surf gating already exists and stays untouched.

## Evidence

- Head target sits 13 m ahead of the rider: `src/worm/worm.js:148-152`
  (`_headTarget`, `fx * 13`). Arc 13 along the spine therefore lands on the
  rider position on a straight run, because history records head positions
  and `_writeSpine` walks arc length back through that history
  (`src/worm/worm.js:157-186`).
- Rider feet sit at terrain height: `src/character/controller.js:135-138`
  sets `position.y` toward `groundY`. Any worm top above ground level at
  arc 13 intersects the legs.
- Centre height formula: `src/worm/worm.js:190-193`. Radius estimate
  `2.55 * (1 - arc / 63 * 0.82)`, then `y = groundY + topAbove - rad`, with
  `topAbove` easing 1.15 to 0.22 over arc 0 to 13, then 0.22 to 0.04.
- True mesh radius comes from `PROFILE` in `src/worm/wormGeometry.js:10-13`,
  applied per vertex at `src/worm/wormGeometry.js:35-40`. The vertex shader
  adds local x and y straight onto the spine centre with world up fixed at
  (0,1,0) in `src/worm/worm.js:208-210` and `src/shaders/lib/worm.wgsl:19-35`,
  so rendered top equals centre y plus true profile radius, exactly.
- Radius mismatch, computed from both formulas (arc, profile, estimate,
  rendered top above ground):
  - arc 0: 2.55 vs 2.55, top 1.15 m. Head cap only 1.15 m tall.
  - arc 1.2: 2.75 vs 2.51, top 1.30 m.
  - arc 13 (rider): 2.28 vs 2.12, top 0.38 m. Back swallows feet and shins.
  - arc 21.6 (camera, see below): 2.10 vs 1.83, top 0.44 m.
  - arc 30: 1.88 vs 1.55, top 0.44 m. A ridge 0.44 m proud of the sand runs
    the whole body length, which matches the overhead slab report when the
    camera pitch drops.
- Undulation adds more intrusion in the rider zone: lateral sway 0.55 m at
  full strength from arc 14 (`src/worm/worm.js:203-204`) shifts the crest
  sideways off the rider path, and vertical bob adds up to plus or minus
  0.16 m (`src/worm/worm.js:205`), lifting the arc 13 top to about 0.50 m at
  bob peak.
- Camera geometry: distance 6.2 m scaled by 1.38 while surfing gives an arm
  of 8.56 m behind the rider, shoulder offset 0.85 m, pivot height 1.62 m
  (`src/core/camera.js:54-63`, `src/core/camera.js:170-173`). The eye sits
  near arc 21.6, laterally inside the 2.10 m body radius. Ground clearance
  logic at `src/core/camera.js:180-200` only knows terrain height, with
  clearance 1.35 m plus 0.9 m while surfing. It has zero knowledge of the
  worm ridge, so ridge height must stay at or below ground level behind the
  rider for the existing clearance to guarantee a clear eye.
- Surf gating already matches the order: emerge eases toward 1 only while
  `surfActive` (`src/worm/worm.js:224-231`), mesh hides at emerge 0.015 or
  below (`src/worm/worm.js:145`, `src/worm/worm.js:231-235`), and warm-up
  restores hidden state after compile (`src/worm/worm.js:291-301`). Spawn
  slab sightings point at placement height, since a hidden mesh cannot draw.

## Exact proposed change

One file pair, values included. No controller change, no camera change.

1. `src/worm/wormGeometry.js:14`: export the existing helper.
   Change `function radiusAt(arc)` to `export function radiusAt(arc)`.
2. `src/worm/worm.js:12`: extend the import to
   `import { buildWormMesh, WORM_LENGTH, radiusAt } from "./wormGeometry.js";`
3. `src/worm/worm.js:190-193`: replace the radius estimate and `topAbove`
   easing with true radius plus a piecewise top profile. Top values are
   metres above local ground:
   - arc 0: 3.00 (head top, centre at ground plus 0.45, mouth rim centre
     above ground, lower rim buried)
   - arc 3: 2.85
   - arc 8: 1.15 (neck ramp the rider looks down)
   - arc 13: 0.03 (crest kisses rider feet, feet stay planted on the back)
   - arc 22: -0.06 (camera zone, ridge below ground level)
   - arc 43: -0.10
   - arc 63: -0.05
   Linear interpolation between anchors. Code shape:

   ```js
   const TOP = [[0,3.0],[3,2.85],[8,1.15],[13,0.03],[22,-0.06],[43,-0.10],[63,-0.05]];
   // inside _writeSpine, replacing lines 190-193:
   const rad = radiusAt(arc);
   let topAbove = TOP[TOP.length - 1][1];
   for (let k = 1; k < TOP.length; k++) {
     if (arc <= TOP[k][0]) {
       const [a0, t0] = TOP[k - 1], [a1, t1] = TOP[k];
       topAbove = t0 + (t1 - t0) * ((arc - a0) / (a1 - a0));
       break;
     }
   }
   y = groundY + topAbove - rad;
   ```

   `TOP` lives at module scope near `STATIONS` (`src/worm/worm.js:14`).
   Emergence sink at `src/worm/worm.js:194-196` stays as is; it subtracts
   `rad + 2.4`, and true `rad` keeps the buried state fully under sand.
4. `src/worm/worm.js:203-205`: gate undulation out of the rider plus camera
   zone. Multiply sway and bob by a window that is 0 for arc 9 to 24, ramps
   0 to 1 over arc 24 to 34, and ramps 0 to 1 over arc 9 down to 4 for the
   head segment:

   ```js
   const win = arc < 9 ? Math.min(Math.max((9 - arc) / 5, 0), 1)
     : arc > 24 ? Math.min((arc - 24) / 10, 1) : 0;
   const sway = Math.sin(arc * 0.32 - this._time * 2.6) * 0.55 * Math.min(arc / 14, 1) * win;
   // bob line gains the same * win factor
   ```

   Crest then tracks the rider path exactly where feet and camera sit, and
   the tail keeps its travelling sine.

Resulting geometry: head top 3.0 m at 13 m ahead, clearly above the 1.62 m
pivot and inside frame; back crest 0.03 m above ground at the feet; ridge
behind the rider at or below ground level, so the existing 2.25 m surfing
ground clearance keeps the eye at least 2.25 m above the back. Body width at
arc 13 stays 4.56 m across, so the rider reads as standing on a broad back
with sand-level crest and visible flanks.

## Top risk

Neck ramp slope between arc 8 and arc 13 drops 1.12 m over 5 m while the
spine follows head history through turns. On a hard carve the history path
curves, arc 13 station can drift off the rider XZ, and the crest under the
feet can dip or rise with terrain sampled at the station instead of at the
rider. Feet could float or sink by the terrain height difference across that
drift, worst on dune crests. Mitigation if the test shows it: sample
`groundY` for arc 11 to 15 stations at the rider position, blended by
distance from arc 13.

## Test

1. Spawn, hands off surf: no worm visible from any pitch, full 360 yaw.
2. Hold right-click surf on flat ground, straight run 5 s: head and mouth
   visible ahead, top of head above horizon line of the rider head; feet
   contact the crest with zero shin burial in a side screenshot; camera at
   pitch extremes (-0.62 and 1.05) shows zero worm surface crossing the eye.
3. Carve left and right at speed for 10 s: crest stays under feet, no
   lateral crest slide across the legs, tail sway still visible behind.
4. Release surf: worm sinks head to tail and mesh hides; re-press: fresh
   emergence aligned to facing, no slab at spawn height.
5. Numeric check in console: log spine centre y plus `radiusAt(arc)` minus
   terrain height at arc 0, 13, 22; expect 3.00, 0.03, -0.06 within 0.02.
