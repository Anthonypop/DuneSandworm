# R9-063 Camera guard: worm and scarf clipping

## Verdict

Add one obstacle heightfield guard inside the existing ground clamp in
`src/core/camera.js`, plus a hard minimum eye-to-character distance. Keep the
spring arm, shoulder offset, and surf distance multiplier as they are. The
guard lifts the eye over the worm using the same eased lift that already
handles dunes, so framing stays smooth and no arm-shortening pop appears.

## Evidence

- `src/core/camera.js:8-10` states the design assumption plainly: open field,
  no obstacle collision solve, ground clamp only. The worm breaks that
  assumption because it is a moving obstacle up to 5.5 m wide.
- `src/core/camera.js:27` sets `ARM_SAMPLES = 5`. At max zoom with surf
  multiplier the arm reaches 11.0 x 1.38 = 15.2 m (`camera.js:32,171`), so
  samples sit about 3.0 m apart. A worm head 5.1 m across can sit between
  two samples and never register.
- `src/core/camera.js:179-199` clamps against `groundAt` terrain height
  only. Terrain height excludes the worm body, whose top runs 0.22 m above
  sand along the body and 1.15 m above sand at the head
  (`src/worm/worm.js:190-193`), with radius 2.55 to 2.75 m at the head
  (`src/worm/wormGeometry.js:11`).
- `src/core/camera.js:191` scales clearance by `(0.35 + 0.65 * t)` along the
  arm, so clearance near the pivot is only 0.35 x 2.25 = 0.79 m while
  surfing. The head top at 1.15 m clears that line when the player orbits
  the camera across the head or the body swings across the arm in a turn.
- `src/worm/worm.js:62` sets `backFaceCulling = false` on the worm material,
  and `src/character/character.js:228` does the same for the character.
  An eye inside either mesh renders interior walls filling the screen,
  which matches the flat black slab report. The mouth funnel
  (`wormGeometry.js:55`) needs double-sided rendering, so culling stays.
- `src/core/camera.js:31,54` sets `DIST_MIN = 2.6` and default distance 6.2.
  Surfing multiplies distance by 1.38 (`camera.js:171`), giving 3.59 m at
  minimum zoom. The scarf hangs 0.28 to 0.30 m behind the chest
  (`src/character/cloth.js:333-342`) and apparent wind lays it further back
  at surf speed (`cloth.js:411-416`, wind minus character velocity),
  reaching roughly 1.0 m behind the chest. Eye distance alone looks safe.
- The scarf entry path is pivot lag. `camera.js:138-145` springs the pivot
  toward the character at frequency 7.5, and the eye is composed from the
  lagged pivot (`camera.js:169-173`). When the character surfs toward the
  camera after a turn, the lagged pivot sits behind the character, so the
  real eye-to-scarf gap shrinks well under the nominal arm length. Nothing
  in `update` measures eye-to-character distance, so no floor stops entry.
- `src/core/camera.js:41` sets `cam.minZ = 0.12`. A surface crossing that
  plane fills the frame edge to edge, turning a brief graze into a slab.
- Surf timing adds a window: the worm emerges on `surfActive`
  (`src/worm/worm.js:224-228`, controller `src/character/controller.js:120`)
  while the camera receives the eased `character.surf` blend
  (`controller.js:123`, wired at `src/main.js:241`). Early in the press the
  worm is already rising while camera distance and clearance still sit near
  walking values. The obstacle guard must therefore run independent of
  `surf01`.
- Anthony's order holds in current code and stays untouched: worm hidden at
  spawn (`worm.js:39`), visible only past emerge 0.015 (`worm.js:145,231-232`),
  surf-gated by right-click through `input.surf` (`controller.js:120`).

## Exact proposed change

One commit, three files touched: `src/core/camera.js`, `src/worm/worm.js`,
`src/main.js`. Plus one export line in `src/worm/wormGeometry.js`.

1. Export the radius profile lookup from `wormGeometry.js`:
   `export function radiusAt(arc)` (currently private at line 14).

2. Add `topAt(x, z)` to `Sandworm` in `worm.js`. Return `-Infinity` while
   `this._emerge <= 0.015`. Otherwise stride stations by 2 (48 checks),
   read centre and arc from `_texData` row 0, take `r = radiusAt(arc)`,
   and for horizontal distance `d < r` return the max of
   `centreY + sqrt(r*r - d*d)`. Emerge sinking is already baked into
   centreY by `_writeSpine` (`worm.js:194-196`), so the guard tracks the
   rising body frame by frame with no extra state.

3. In `camera.js` constructor, beside `groundAt` (line 89):
   `this.obstacleAt = null;` and `this.obstacleMargin = 0.55;`
   In `main.js` beside line 166:
   `rig.obstacleAt = (x, z) => worm.topAt(x, z);`

4. In the sample loop (`camera.js:184-194`), fold the obstacle into the
   same `need` computation:
   `const ot = this.obstacleAt ? this.obstacleAt(x, z) : -Infinity;`
   `const gh = Math.max(terrainGh, ot + this.obstacleMargin);`
   The existing lift easing (rise rate 26, relax rate 4.5, lines 196-199)
   then carries the eye over the worm with the same feel as a dune crest.
   Margin 0.55 covers shake amplitude 0.16 (`camera.js:202-204`, applied
   after the clamp) plus the new near plane 0.25, with 0.14 to spare.

5. Raise `ARM_SAMPLES` from 5 to 16 (`camera.js:27`). Sample spacing at
   full surf arm drops from 3.0 m to about 0.95 m, finer than the worm
   radius, so the head always registers. Cost is 17 heightfield probes and
   about 800 station checks per frame, trivial beside the cloth solver.

6. Add the character floor after the ground clamp and before shake
   (after `camera.js:199`): measure `_desired` against `targetPos` plus
   1.0 m height (chest level). If the gap is under 2.2 m, push `_desired`
   away from that point along the connecting direction until the gap
   equals 2.2 m. Scarf reach about 1.0 m, shake 0.16 m, near plane 0.25 m
   sum to 1.41 m, so 2.2 m keeps 0.79 m of clear air. This floor also
   covers robe and mantle during pivot lag.

7. Raise `DIST_MIN` from 2.6 to 3.4 (`camera.js:31`) and `cam.minZ` from
   0.12 to 0.25 (`camera.js:41`). Default distance 6.2 and surf framing
   stay identical. Near/far ratio becomes 4200 / 0.25 = 16800, well inside
   24-bit depth precision, and depth fighting risk drops versus 0.12.
   Closest legitimate geometry (character at 3.4 m, ground clearance
   1.35 m) stays far outside 0.25 m.

8. Cap total lift: clamp `need` to at most 3.2 m before easing, so a head
   passing directly under the pivot raises the eye smoothly instead of
   launching it. Head top 1.15 m plus margin 0.55 needs at most about
   1.7 m of lift from a low eye, so the cap only binds in freak geometry.

## Top risk

Lift-only guarding can raise the eye high during a tight orbit around the
head, changing pitch feel for a second. The 3.2 m cap and the slow relax
rate 4.5 bound the effect, and the alternative arm-shortening guard pops
the character larger in frame, which reads worse. Secondary risk: `topAt`
striding by 2 stations spaces checks about 1.3 m apart along the spine
(63 m over 48 checks), so a sample point near the body edge can read a
slightly low top. Margin 0.55 absorbs that error since the sqrt profile
falls off slowly near the crown.

## Test

Player POV screenshots at every stage, per Anthony's game-build rule.

1. Spawn, no input: no worm visible, camera at default framing, screenshot.
2. Hold right-click surf in a straight line 10 s: worm emerges, head
   visible ahead, camera behind and above body, no slab frames. Screenshot
   at emerge start, mid-rise, and full surf.
3. While surfing, orbit yaw 360 degrees slowly at minimum zoom (scroll in
   fully, distance floor 3.4 m): eye passes over head and body, lift
   visible, zero frames with interior walls. Screenshot at head crossing.
4. Surf toward the camera: carve a 180 degree turn at speed so the
   character runs at the lagged pivot. Scarf stays in frame as cloth,
   never fills the screen. Screenshot at closest approach.
5. Release right-click: worm sinks, guard relaxes, camera settles to
   walking clearance with no jolt. Screenshot 2 s after release.
6. Pitch fully up (looking up, pitch -0.62) while surfing over a dune
   crest: ground clamp and obstacle clamp together keep the eye clear of
   sand and body. Screenshot at crest.
