# r9-062 Camera guard: worm and scarf clipping

## Verdict

Ship a three part guard inside `src/core/camera.js`, fed by one injected
worm-top sampler from `src/worm/worm.js`. The current rig guards terrain
only. The worm spine and the scarf stream sit outside every check, so the
eye can enter both during surf, zoom-in, low pitch, and camera orbit.
Anthony's surf gate already exists in code (see evidence), so this guard
only needs to cover the held right-click surf window. All values below fit
the single planned commit. No source files were edited for this note.

## Evidence

- Terrain is the sole obstacle model. `src/core/camera.js:7-9` states the
  open-field assumption, and the only collision pass is the ground lift at
  `src/core/camera.js:181-200`, sampling `ARM_SAMPLES = 5` points
  (`src/core/camera.js:27`) along the arm against `groundAt`.
- Zoom floor is close. `DIST_MIN = 2.6` (`src/core/camera.js:31`), default
  distance 6.2 (`src/core/camera.js:54-55`), shoulder offset 0.85
  (`src/core/camera.js:62`), pivot height 1.62 (`src/core/camera.js:63`).
  Surf stretches the arm by `1 + 0.38 * surf01`
  (`src/core/camera.js:171`), so minimum surf arm length is 3.59 m and the
  default surf arm is 8.56 m.
- Low pitch drops the eye hard. `PITCH_MIN = -0.62`
  (`src/core/camera.js:29`). At pitch -0.62 the eye sits
  `sin(0.62) * arm` below the pivot: 4.97 m below at the default surf arm.
  The ground lift then rescues height by raising Y alone
  (`src/core/camera.js:196-199`), with eased response
  `expDamp(..., need > groundLift ? 26 : 4.5, dt)`. The ease leaves one to
  two frames of penetration on a fast pitch or crest crossing, and the
  lift direction leaves the eye at full arm length over the worm spine
  behind the rider.
- Shake runs after the lift. `src/core/camera.js:202-207` adds up to
  0.16 m of positional shake after `_desired.y += this.groundLift`, and
  `cam.position.copyFrom(_desired)` at `src/core/camera.js:210` applies
  no final clamp. Shake alone can push a legally placed eye 0.16 m into
  the worm top or the sand.
- The worm is big enough to swallow the eye. Radius profile peaks at
  2.75 m at arc 1.2 and holds 2.30 m at arc 12
  (`src/worm/wormGeometry.js:11`), length 63 m
  (`src/worm/wormGeometry.js:6`). Head target sits 13 m ahead of the rider
  (`src/worm/worm.js` `_headTarget`), head top rides 1.15 m above sand
  easing to 0.22 m at arc 13 (`src/worm/worm.js` `_writeSpine`), lateral
  sway reaches 0.55 m. Orbiting the camera sideways or forward puts the
  arm endpoint over spine sections whose top clears the terrain clearance
  the lift was tuned for: surf clearance at the eye is
  `1.35 + 0.9 = 2.25 m` (`src/core/camera.js:91` and `:191`), scaled by
  `(0.35 + 0.65 * t)` along the arm, so mid-arm samples only demand
  1.46 m. A head section at 1.15 m top plus sway and emerge motion eats
  most of that margin before shake and lift lag spend the rest.
- Inside reads as a black slab. The worm material sets
  `backFaceCulling = false` (`src/worm/worm.js` `_makeMaterial`), so an
  eye inside the tube renders interior walls across the whole frame.
  Near plane `cam.minZ = 0.12` (`src/core/camera.js:41`) keeps those
  walls in frame from 12 cm outward.
- The scarf streams into the eye line. Scarf bind rows run from
  y 1.520, z -0.100 down to y 0.580, z -0.280 with half width near 0.10
  (`src/character/cloth.js:332-340`), pin rates fall to 0.18 at the tip
  (`src/character/cloth.js:331`), and apparent wind uses quadratic drag
  (`src/character/cloth.js` `_step`), so at surf speed the strip lays out
  horizontally behind the neck, straight toward a low, close camera.
  Minimum zoom plus low pitch places the eye inside that stream, and no
  fade or offset protects it.
- Surf gating already matches Anthony's order. Right button sets
  `input.surf` (`src/core/input.js:70`, cleared at `:74`), the controller
  copies it to `surfActive` (`src/character/controller.js` `update`), and
  the worm eases `_emerge` toward surf state, hiding the mesh at
  `_emerge <= 0.015` (`src/worm/worm.js` `update`). The guard therefore
  keys off the existing `surf01` argument at
  `src/core/camera.js:110` and stays dormant while walking.

## Exact proposed change

All edits land in `src/core/camera.js` plus one sampler export in
`src/worm/worm.js`, inside the single commit.

1. Surf arm floor. Replace the arm length term at
   `src/core/camera.js:171` with a floored value:
   `armLen = Math.max(this.distance * (1 + 0.38 * s), 2.6 + 3.4 * s)`
   where `s` is clamped `surf01`. Surf minimum arm becomes 6.0 m, default
   surf arm stays 8.56 m, walking zoom keeps the 2.6 m floor. This keeps
   the eye clear of the scarf stream length and the robe train at min zoom.
2. Surf pitch floor. Clamp pitch at `src/core/camera.js:113` against
   `-0.62 + 0.34 * s`, giving -0.28 while surfing. Eye drop at default
   surf arm falls from 4.97 m to 2.37 m below pivot, inside what the
   ground lift can hold without a long vertical rescue.
3. Worm-top sampler. Add `wormTopAt(x, z)` on the Sandworm class reading
   the existing spine texture data: iterate stations with arc under 34 m,
   and where horizontal distance to a station is under `radius + 0.45`,
   return the highest `stationY + radius`. Radius reuses the
   `_writeSpine` formula `2.55 * (1 - min(arc / 63, 1) * 0.82)`. Inject it
   beside `groundAt` as `rig.wormTopAt`. In the arm sampling loop
   (`src/core/camera.js:184-194`), raise `ARM_SAMPLES` from 5 to 9 and set
   each sample requirement to
   `gh = Math.max(terrainReq, wormTop + 0.55)` whenever `s > 0.02` and a
   station covers the sample. Cost ceiling: 10 samples times roughly 52
   stations, about 520 distance checks per frame, zero allocation.
4. Hard final clamp. After shake (`src/core/camera.js:202-207`), apply
   `_desired.y = Math.max(_desired.y, eyeFloor)` where `eyeFloor` is the
   t = 1 requirement from step 3, full clearance, computed before shake.
   The eased lift keeps its smooth feel along the arm, and the eye itself
   gains a same-frame floor that shake and lift lag cannot cross.
5. Surf near plane. Set `cam.minZ = 0.12 + 0.23 * s` each frame beside
   `cam.fov` at `src/core/camera.js:211`, reaching 0.35 while surfing.
   Scarf cloth crossing within 0.35 m of the eye clips away cleanly
   during surf, and walking closeups keep the 0.12 plane. Depth range
   against `maxZ = 4200` (`src/core/camera.js:42`) improves as a side
   benefit.
6. Shoulder widening while surfing. Offset at `src/core/camera.js:172`
   becomes `this.shoulder + 0.35 * s`, reaching 1.20 m. The eye moves off
   the scarf centreline during carves, when apparent wind swings the
   strip sideways.

## Top risk

The worm-top lift can fight the ground lift on steep dune faces: the
spine follows terrain at its own position, the arm samples terrain at
theirs, and the max of both requirements can ratchet the eye upward
during a fast orbit, reading as a slow crane move. The 0.55 m margin and
the existing slow relax rate 4.5 (`src/core/camera.js:197`) bound the
effect, and step 4 confines the hard floor to the eye point. Watch for
this first in testing; if the crane read appears, cut the worm margin to
0.40 m before touching any other value.

## Test

Player POV screenshots plus a logged assertion, per house game rules.
Hold right-click to surf, then run four poses: minimum zoom with pitch
held at the floor, full 360 degree orbit at default zoom, hard carve
left and right at top speed, and surf release mid-orbit. Capture a frame
per pose and check three things: no interior worm wall fills the frame,
no scarf strip crosses the centre of frame, and the rider stays framed
with head and shoulders clear. Add a temporary debug log asserting
`cam.position.y >= wormTopAt(cam.x, cam.z) + 0.4` on every surf frame;
zero violations across a two minute surf run passes the guard. Confirm
walking zoom, pitch range, and near plane feel unchanged with surf
released.
