# R9-069 Camera guard: worm and scarf clipping

## Verdict

Add a layered guard inside the existing spring arm. Keep the current ground
lift, extend its arm sampling to a worm-top floor, add a surf distance floor,
add an eye keep-out sphere around the pivot, and raise the near plane while
surfing. Three files change in the one commit: `src/core/camera.js`,
`src/worm/worm.js`, and one injection line in `src/main.js`. No shader change,
no material fade, no cloth change.

## Evidence

- The rig has exactly one collision input, the terrain. The header states the
  design plainly at `src/core/camera.js:10-11`, and the lift loop at
  `src/core/camera.js:179-200` samples `groundAt` only. The worm body and the
  scarf never enter the solve, so any geometry crossing the arm wins.
- Arm geometry: pivot height 1.62 m at `src/core/camera.js:63`, shoulder
  offset 0.85 m at line 62, default distance 6.2 m at lines 54-55, zoom floor
  `DIST_MIN = 2.6` at line 31. Surf stretches distance by 1.38 at line 171,
  giving 8.56 m at default zoom and 3.59 m at minimum zoom.
- Pitch range is -0.62 to 1.05 rad at `src/core/camera.js:29-30`. At pitch
  -0.62 and minimum surf distance, the eye sits at feet + 1.62 + 0.22 - 2.08,
  roughly 0.24 m under foot level before lift. The ground lift then hauls it
  to terrain + 2.25 m (clearance 1.35 + 0.9 surf bonus, line 191). The eye
  ends up legal against the terrain while the arm segment behind the rider
  still crosses whatever rises between rider and eye.
- The worm is large enough to cross that segment. Radius profile peaks at
  2.75 m near the mouth and holds 2.30 m at arc 12 m
  (`src/worm/wormGeometry.js:11`). Body top rides 0.22 m over the sand at the
  rider station and 1.15 m at the head (`src/worm/worm.js:191-193`), the head
  target sits 13 m ahead of the rider (lines 151-152), and lateral sway adds
  0.55 m of sideways travel at line 203. In a carve the history trail cuts
  across the straight camera arm, and a station on higher sand can put its top
  over an eye whose clearance was computed against lower sand at the eye xz.
- Emergence is a second crossing path. Stations sink by `(1 - e) * (rad + 2.4)`
  at `src/worm/worm.js:194-196` and rise head-first as `_emerge` eases in at
  rate 2.0 (lines 224-228). A rising station behind the rider passes through
  eye height while the lift is still chasing terrain height at up-rate 26
  (`src/core/camera.js:196-198`).
- Inside the tube the view fills with interior surface because the worm
  material sets `backFaceCulling = false` (`src/worm/worm.js:62`). That is the
  flat slab read. The near plane `cam.minZ = 0.12` at `src/core/camera.js:41`
  lets geometry sit 12 cm from the eye before clipping, so the slab fills the
  whole frame instead of opening a window.
- The scarf hangs 0.10 to 0.30 m behind the chest across 14 rows spanning
  y 1.52 down to 0.58 (`src/character/cloth.js:332-346`), roughly 0.94 m of
  cloth. Apparent wind lays it back toward the camera during a surf run
  (`src/character/cloth.js:416-418`, wind minus character velocity), so
  worst-case reach is about 1.24 m behind the neck. Cloth has body-capsule
  collision only (`src/character/cloth.js:542-575`); the camera eye has no
  keep-out at all. Pivot spring lag at `src/core/camera.js:139` (freq 7.5)
  plus yaw swings can close the nominal gap for a few frames.
- Surf gating already exists and stays untouched: `surfActive` comes from
  input at `src/character/controller.js:120`, the worm eases `_emerge` from it
  at `src/worm/worm.js:224-231`, and visibility flips at `_emerge > 0.015`
  (line 145). The guard only needs to cover the frames where the worm exists.

## Exact proposed change

### 1. Worm-top sampler, `src/worm/worm.js`

Export `radiusAt` from `src/worm/wormGeometry.js` (currently local, line 14)
and import it beside `buildWormMesh, WORM_LENGTH` at `src/worm/worm.js:14`.
Add one method to `Sandworm`:

```js
topAt(x, z) {
  if (this._emerge <= 0.015) return -Infinity;
  let top = -Infinity;
  for (let i = 0; i < STATIONS; i++) {
    const o = i * 4;
    const sx = this._texData[o], sy = this._texData[o + 1], sz = this._texData[o + 2];
    const rad = radiusAt(this._texData[o + 3]);
    const dx = x - sx, dz = z - sz;
    const gate = rad + 0.45;
    if (dx * dx + dz * dz < gate * gate) {
      const cand = sy + rad + 0.45;
      if (cand > top) top = cand;
    }
  }
  return top;
}
```

Values: 0.45 m clearance over the tube skin, same 0.45 m horizontal gate
margin. Cost is 96 station checks per arm sample, 12 samples per frame, about
1152 distance checks per frame. Trivial.

### 2. Injection, `src/main.js`

Beside the existing ground injection at line 166 (`worm` already exists from
line 157):

```js
rig.wormTopAt = (x, z) => worm.topAt(x, z);
```

### 3. Arm floor, distance floor, keep-out, near plane, `src/core/camera.js`

- Constructor, beside `groundAt` at line 89: `this.wormTopAt = null;`
- `ARM_SAMPLES` 5 to 11 at line 27. At 8.56 m surf distance the sample
  spacing drops to about 0.71 m, well under the 4.6 m tube diameter, so a
  crossing station always registers.
- In `update`, compute `const s = Math.min(Math.max(surf01, 0), 1);` once at
  the top and reuse it at lines 171 and 191.
- Pitch floor while surfing, line 113: clamp pitch to
  `[-0.62 + 0.30 * s, 1.05]`. Full surf pitch floor is -0.32 rad, which caps
  eye drop at minimum distance to about 1.45 m under the pivot.
- Distance floor, line 171: replace the arm length term with
  `Math.max(this.distance * (1 + 0.38 * s), 2.6 + 2.0 * s)`. Full surf floor
  is 4.6 m from the pivot, clear of the 1.24 m scarf reach with 3.3 m spare.
  Walk framing keeps the current 2.6 m floor.
- Lift loop, lines 184-195: per sample, take
  `const gh = Math.max(terrainTerm, this.wormTopAt ? this.wormTopAt(x, z) : -Infinity);`
  The worm term carries no `(0.35 + 0.65 * t)` easing, since the tube under
  the rider is exactly where the arm starts.
- Lift response, lines 196-198: up-rate 26 to 40, down-rate stays 4.5. After
  the damp, add a hard floor so emergence can never leave the eye inside:
  `if (need - this.groundLift > 0.30) this.groundLift = need - 0.30;`
- Eye keep-out sphere, after the shake block at lines 203-207 and before
  `cam.position.copyFrom(_desired)` at line 210: if the eye is within 2.2 m
  of `this.pivot`, push it out along the eye-minus-pivot direction to 2.2 m,
  falling back to `-_fwd` when the delta is near zero. Scarf reach 1.24 m and
  near plane 0.40 m sum to 1.64 m, so 2.2 m guarantees the scarf stays out of
  the near slab during pivot overshoot and yaw swings.
- Near plane, beside `cam.fov = this.fov` at line 211:
  `cam.minZ = 0.12 + 0.28 * s;` Full surf near plane is 0.40 m. Depth ratio
  against `maxZ = 4200` improves while surfing, and any residual graze opens
  a window instead of filling the frame with interior skin.

## Top risk

Lift popping during carves. The worm floor plus the 0.30 m hard floor can
raise the eye quickly when the trail crosses the arm on a crest, and the
down-rate of 4.5 then settles it slowly. Worst case reads as a gentle crane
move; a bad tune reads as a jolt every S-turn. Mitigation values are already
in the design: 0.45 m clearance is the smallest margin that clears the
radius-profile mismatch between `radiusAt` and the spine formula at
`src/worm/worm.js:190`, and the hard floor only engages past a 0.30 m deficit.
If screenshots show popping, first knob is clearance 0.45 to 0.30, second is
hard-floor deficit 0.30 to 0.45. Touch neither before seeing frames.

## Test

Player POV screenshots at every stage, per standing game rule.

1. Spawn, no input, 5 s: no worm visible, no slab overhead. Screenshot.
2. Hold right-click surf, default zoom, straight run 10 s: head visible ahead,
   body under rider, eye clear of the tube. Screenshot at 2 s and 8 s.
3. Surf at minimum zoom, pitch pushed fully up, then fully down: eye stays
   over the body, scarf streams clear of the lens. Screenshot both extremes.
4. Surf S-carves for 20 s at speed, yaw sweeping 360 degrees once: no interior
   skin frames, no scarf fill, lift motion reads smooth. Screenshot mid-carve
   each direction.
5. Release surf at speed: worm sinks behind the rider, no clip during the
   sink, camera settles to walk framing. Screenshot at release + 1 s.
6. Walk mode minimum zoom, yaw orbit around the character: scarf never fills
   the frame, framing matches current walk feel. Screenshot.
7. Pass bar: zero frames with interior worm surface or scarf cloth covering
   more than a quarter of the frame across steps 2 to 5.
