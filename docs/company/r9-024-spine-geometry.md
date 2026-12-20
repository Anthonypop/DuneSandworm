# R9-024 Spine geometry: rider on the back, camera clear

## Verdict

The spine maths uses a fake radius that shrinks faster than the mesh radius.
Every station from the rider to the tail therefore sits higher than its
intended crest. The crest pokes 0.36 to 0.44 m above the sand along the whole
body, straight through the rider feet, and the camera eye starts each frame
at crest height. Fix: use the real mesh radius for centre height, raise the
crest under the rider to 0.85 m, lift the rider onto that crest, anchor the
spine under the feet, and give the surf camera more distance, shoulder and
clearance. The worm stays gated on the right-click surf button exactly as
shipped. One commit, six files listed below.

## Evidence

Head placement: `src/worm/worm.js:148-156` puts the head target 13 m ahead of
the rider along facing. The brief figure of 11 m is stale. History of that
target becomes the spine (`worm.js:237-256`), so on a straight run the rider
sits at arc 13 m, and in a turn the trail cuts the corner away from the feet.

Radius mismatch, the core bug:

- Mesh radius profile: `src/worm/wormGeometry.js:10-13`. Radius at arc 13 is
  2.279 m, at arc 21.6 is 2.100 m, at arc 43 is 1.442 m.
- Spine centre height: `src/worm/worm.js:190-193` uses
  `rad = 2.55 * (1 - arc/63 * 0.82)` and `y = groundY + topAbove - rad`.
  That formula gives 2.119 m at arc 13, 1.833 m at arc 21.6, 1.123 m at
  arc 43. Each value is smaller than the mesh radius at the same arc.
- Shader placement adds the full local radius on top of the centre:
  `src/shaders/lib/worm.wgsl:27-34`, scale 1 from `worm.js` row 1, up axis
  (0,1,0). Actual crest equals centre plus mesh radius.

Resulting crest height above local sand, fully emerged, flat ground:

| arc m | intended topAbove | actual crest |
|---|---|---|
| 0 | 1.15 | 1.15 |
| 1.2 | 1.06 | 1.30 |
| 13 (rider) | 0.22 | 0.38 |
| 21.6 (camera) | 0.17 | 0.44 |
| 30 | 0.12 | 0.44 |
| 43 | 0.04 | 0.36 |

Rider feet sit at sand level: `src/character/controller.js:138` eases
`position.y` to `groundY`, `src/character/figure.js:283-285` builds the root
from terrain height, and `figure.js:451` plants surf feet at terrain height
minus sink. A 0.38 m crest at the feet station swallows boots and shins.
Lateral sway of plus or minus 0.51 m at arc 13 (`worm.js:203`) and vertical
bob of plus or minus 0.12 m (`worm.js:205`) move the crest around and through
the stance on top of that.

Camera: surf distance is 6.2 times 1.38 equals 8.56 m
(`src/core/camera.js:171`), placing the eye near arc 21.6. Eye height before
the terrain lift is pivot 1.62 minus sin(0.17) times 8.56 plus 0.22, about
0.39 m above the rider sand level. Crest at that station is 0.44 m. The eye
starts inside the crest band and only the terrain clearance lift
(`camera.js:179-198`, target sand plus 2.25 m at the eye) pulls it clear.
That lift knows terrain only. It has zero knowledge of the worm.

Surf gate already correct: `controller.js:120` reads `input.surf`,
`worm.js:224-235` eases `_emerge` toward it and hides the mesh at 0.015.
Keep this behaviour untouched.

## Exact proposed change

### 1. `src/worm/wormGeometry.js`

Export the profile lookup as `wormRadiusAt(arc)` (rename `radiusAt`, update
its one internal caller at line 40). Single source of radius truth.

### 2. `src/worm/worm.js`

- Import `wormRadiusAt`. Add constants: `HEAD_DIST = 13`,
  `RIDER_ARC = 13`, `RIDER_CREST = 0.85`.
- Replace lines 190-193 with true-radius centre height and a crest profile
  in metres above local sand, smoothstep-interpolated between knots:
  arc 0: 1.60, arc 6: 1.15, arc 13: 0.85, arc 22: 0.45, arc 34: 0.18,
  arc 50: 0.05, arc 63: -0.30.
  `const rad = wormRadiusAt(arc); y = groundY + crestAt(arc) - rad;`
  Emergence sink line stays: `y -= (1 - e) * (rad + 2.4);`
  Crest then equals the knot value exactly, by construction.
- Anchor the spine under the feet after the history sample, before sway:
  `const w = Math.exp(-(((arc - 13) / 4) ** 2));`
  `x += (ch.position.x - x) * w; z += (ch.position.z - z) * w;`
  Weight is 1.0 at the rider, 0.57 at arc 10 and 16, 0.006 at arc 22.
  Corner cutting in turns stops mattering at the stance.
- Sway and bob envelope, zero at the rider, full 9 m away:
  `const env = Math.min(Math.abs(arc - 13) / 9, 1);`
  Multiply the line 203 sway and line 205 bob by `env`.
- Rider lift, computed in `update` after `_emerge` eases. Emergence factor
  at the rider station uses the existing wave:
  `eRaw = clamp(this._emerge * 1.35 - (13/63) * 0.35, 0, 1)`, smoothstep it
  to `eRider`, then
  `crestNow = 0.85 - (1 - eRider) * (wormRadiusAt(13) + 2.4)` and
  `ch.rideLift = clamp(crestNow + 0.08, 0, 0.93)`.
  The plus 0.08 cancels figure sink so the sole lands 0.02 m into the hide.
  Lift stays 0 until the crest breaks the sand, then the rising back carries
  the rider up. Release reverses the same path.
- `seedSpine` line 113-115: use `wormRadiusAt(arc)` and
  `y = groundY - rad - 2.4` so the warm-up seed sits fully buried.

### 3. `src/character/controller.js`

Add `this.rideLift = 0;` in the constructor. Line 138 becomes
`this.position.y = expDamp(this.position.y, this.groundY + this.rideLift, 26, h);`
Camera pivot and every position reader rise with the rider.

### 4. `src/character/figure.js`

Line 285: `const rootY = groundY + (ch.rideLift || 0) - this.sink + this.hipY + this.bob;`
Line 451: `const sy = this.terrain.heightAt(sx, sz) + (ch.rideLift || 0) - this.sink;`
Visual feet land on the crest. Cloth follows the joints it already reads.

### 5. `src/core/camera.js`

- Line 171 surf distance factor 0.38 to 0.55. Surf distance 9.61 m, eye near
  arc 22.6 where crest is 0.45 m.
- Line 191 surf clearance bonus 0.9 to 1.15. Eye lift target becomes sand
  plus 2.50 m.
- Line 62 shoulder 0.85 to 1.15, easing only during surf:
  `this.shoulder = 0.85 + 0.30 * surf01` applied where the offset is used.
  Eye sits further off the spine axis, away from the sway band.
Check on flat ground, default pitch 0.17, fully emerged: pivot height
0.93 plus 1.62 equals 2.55 m, eye height before lift 2.55 minus
sin(0.17) times 9.61 plus 0.22 equals 1.14 m. Crest at the eye station is
0.45 m. Clearance is 0.69 m before the lift, about 2.05 m after it. The
sight line from eye to pivot stays above the 0.85 m rider crest the whole
way. Head top at 1.60 m, 22.6 m from the eye, mouth diameter 5.1 m: clearly
in frame ahead of the rider.

### 6. `src/main.js`

Move `worm.update(dt, rig.camera.position)` from line 264 to just after
`character.update(dt, rig)` at line 231. Figure, cloth and camera then read
the same-frame `rideLift`. Camera position passed in is one frame old, which
only feeds a shading uniform.

## Top risk

`rideLift` leaks into systems that assume feet on sand: snow contact stamps,
spray origin, wake height and spice pickup distance all read rider position
or plant height. Expect floating footprint stamps or spray born 0.93 m high
during surf. Mitigation inside the same commit: gate contact stamping and
spray ground origin on `rideLift < 0.05`, or subtract `rideLift` where a
sand-level origin is required. Check each reader before merging.

## Test

1. Numeric: small script imports `wormRadiusAt`, asserts crest equals knot
   values at arc 0, 13, 22, 43 within 0.01 m using centre equals
   crest minus radius. Assert `rideLift` is 0 at `_emerge` 0 and 0.93 at 1.
2. Player POV screenshots, real browser: spawn with no button held, worm
   invisible. Hold right-click 2 s straight: head and mouth visible ahead,
   boots on the crest, sand visible below the body sides.
3. Hold right-click through a hard 90 degree carve at speed: spine stays
   under the boots, zero crest through the shins, zero camera clip.
4. Pitch extremes and zoom minimum and maximum while surfing: eye stays
   clear of the body, rider stays framed.
5. Release right-click at speed: rider lowers to the sand as the body sinks,
   feet touch sand as the crest passes below them, worm fully hidden after.
