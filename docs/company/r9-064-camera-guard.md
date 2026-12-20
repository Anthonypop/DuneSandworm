# R9-064 Camera guard: worm and scarf clipping

## Verdict

The rig guards against terrain only. The worm is a second, taller surface
sitting on that terrain, and the arm has zero knowledge of it. Add a
worm-top sampler beside the existing ground sampler, raise the minimum
arm length and near plane, soften the upward pitch while surfing, and
make the lift hard on the rising side. Four small edits, one commit.
All values below are exact.

## Evidence

- `src/core/camera.js:9-11` states the design plainly: open field, zero
  obstacle collision solve, ground alone pushes the arm up. That held
  for snow. The worm breaks the assumption.
- `src/core/camera.js:184-199` is the whole guard: 6 probes
  (`ARM_SAMPLES = 5`, line 27) along the arm against `groundAt`, wired
  to terrain height alone at `src/main.js:166`. Sample spacing at full
  surf zoom reaches 15.2 / 5 = 3.0 m, wider than the worm radius, so a
  crest of worm fits between two probes untouched.
- Worm bulk: radius 2.55 m at the mouth, 2.75 m at arc 1.2, still
  2.30 m at arc 12 (`src/worm/wormGeometry.js:11`). Head sits 13 m
  ahead of the rider (`src/worm/worm.js:151`), head top 1.15 m above
  sand, body top 0.22 m above sand under the rider
  (`src/worm/worm.js:191-193`). Orbiting the camera sideways sweeps the
  arm across the head segment, where worm top stands 1.15 m proud of
  the height the guard is checking.
- `PITCH_MIN = -0.62` (`src/core/camera.js:29`) drops the eye
  sin(0.62) = 0.58 m per metre of arm. At default surf length
  6.2 x 1.38 = 8.56 m (line 171) the eye wants to sit 4.97 m below the
  pivot, and pivot height is 1.62 m (line 63). The ground lift then
  carries the whole correction, eased at rate 26 rising (lines
  196-198), so the first frames of a fast pitch-up or crest crossing
  render from inside the body.
- `DIST_MIN = 2.6` (line 31) plus shoulder 0.85 (line 62) puts the eye
  2.6 m behind the pivot at minimum zoom. The scarf hangs at z -0.28 to
  -0.30 behind the neck, y 1.52 down to 0.58 (`src/character/cloth.js:332-345`),
  and apparent wind lays it back toward the eye at surf speed. Pivot
  spring lag (freq 7.5, line 139) plus shake amplitude 0.16 m
  (lines 204-206) eats the remaining gap in a hard carve.
- `cam.minZ = 0.12` (line 41) lets geometry fill the frame almost to
  the eye before the near plane cuts it. Combined with
  `mat.backFaceCulling = false` (`src/worm/worm.js:62`), an eye inside
  the tube renders the far inner wall as a flat dark slab. That slab
  is the gate screenshot. Culling stays as is, since the mouth interior
  needs both faces. The guard keeps the eye out instead.

## Exact proposed change

`src/core/camera.js`:

1. Line 27: `ARM_SAMPLES = 5` becomes `ARM_SAMPLES = 10`. Probe spacing
   at full surf zoom drops to 1.5 m, inside the worm radius.
2. Line 31: `DIST_MIN = 2.6` becomes `DIST_MIN = 3.6`. Surfing, the
   1.38 multiplier at line 171 makes the floor 4.97 m. Scarf reach
   behind the neck is about 1.0 m streamed flat, leaving roughly 3.7 m
   of clear air. Walking floor 3.6 m clears the hanging scarf by 3.3 m.
3. Line 41: `cam.minZ = 0.12` becomes `cam.minZ = 0.30`. Near plane
   cuts stray cloth and flank earlier, and depth precision improves
   against `maxZ = 4200` on line 42.
4. Line 113: pitch floor eases with surf. Compute
   `const s01 = Math.min(Math.max(surf01, 0), 1);` at the top of
   `update`, then clamp pitch to `PITCH_MIN + 0.34 * s01` as the floor.
   Walking keeps -0.62. Full surf gives -0.28, halving the eye drop the
   lift has to repay.
5. Lines 184-199: second sampler in the same probe loop. Add a
   `this.wormTopAt = null` field beside `groundAt` (line 90). Inside
   the loop, after the `gh` line, add:
   `if (this.wormTopAt) { const wh = this.wormTopAt(x, z); if (wh > -1e8) { const d2 = wh + 0.55 * (0.35 + 0.65 * t) - y; if (d2 > need) need = d2; } }`
   Clearance over worm skin is 0.55 m at the eye, easing to 0.19 m at
   the pivot end, mirroring the ground factor on line 191.
6. Lines 196-198: hard floor on the rising side. After the `expDamp`
   call, add `if (need > this.groundLift) this.groundLift = need - 0.05;`
   Falling keeps rate 4.5, so crests still relax smoothly. Rising
   frames inside the body drop to zero.

`src/worm/worm.js`: add a `topAt(x, z)` method. Return `-1e9` while
`this._emerge <= 0.015`, matching the visibility gate at line 145, so
the worm stays absent at spawn and appears only while right-click surf
is held. Otherwise loop the 96 stations in `this._texData`, take centre
(x, y, z) and arc, radius `2.55 * (1 - Math.min(arc / WORM_LENGTH, 1) * 0.82)`
matching line 190, horizontal distance `d` from the probe point, skip
stations with `d >= radius`, and return the highest
`cy + Math.sqrt(radius * radius - d * d)`. The square root gives the
true cap height at the flank, so a grazing arm lifts only as much as
the skin demands.

`src/main.js`: beside line 166, add
`rig.wormTopAt = (x, z) => worm.topAt(x, z);` using the existing worm
instance name at that site.

Cost: 11 probes x 96 stations = 1056 distance checks per frame,
allocation free, same style as the existing loop.

## Top risk

Vertical pop while orbiting across the head. The hard rising floor
trades a smooth sink for an instant lift of up to roughly 1 m when the
arm crosses the head segment at low pitch. The cap-height formula and
the 0.55 m clearance keep the lift honest, and the slow fall hides the
exit. Watch this specific move in testing. If the pop reads harsh,
soften step 6 to `need - 0.18` and accept a shallower graze.

## Test

1. Spawn, hands off right-click: no worm visible, camera unchanged.
2. Hold right-click to surf, scroll to minimum zoom, pitch fully up,
   orbit a full 360 degrees at walk-off speed, then at full surf
   speed. Screenshot at 8 compass points. Pass: scarf strip whole in
   every frame, zero black slab frames, head visible ahead at arc 13.
3. Hard carve left and right at minimum zoom, pitch up. Pass: eye stays
   outside scarf and flank through the pivot lag.
4. Crest crossing at default zoom 6.2, pitch -0.28 surfing. Pass: lift
   engages before the eye reaches skin, relaxes over about a second
   after the crest.
5. Release right-click mid-orbit: worm sinks, guard returns to terrain
   only, no residual lift.
