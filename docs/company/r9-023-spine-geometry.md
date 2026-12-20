# r9-023 Spine geometry: head, rider station, camera station

## Verdict

The current working tree fixed the spawn slab: the mesh hides until the
surf button raises `_emerge` (`src/worm/worm.js:145`, `:231`), and the seed
spine sinks under the sand (`src/worm/worm.js:114`). Three placement faults
remain. The head cap rises only 1.15 m over the sand 13 m ahead, so it
merges into the body ridge and reads as no head. The back at the rider
station stands about 0.38 m over the rider feet, so the tube swallows the
shins. The spine height math uses a radius taper that disagrees with the
real geometry profile by up to 0.36 m, so every station sits higher than
the design values claim. One change set fixes all three: share the real
radius profile, raise the head, set the rider station top at 0.55 m, lift
the rider feet onto that top, and still the sway under rider and camera.

## Evidence

- Head placement: `_headTarget()` puts the head 13 m ahead of the rider
  along facing (`src/worm/worm.js:148-155`). History records that head
  path (`src/worm/worm.js:237-255`), and `_writeSpine()` walks arc length
  backward from the head, so the rider stands near arc 13 m and the surf
  camera near arc 21.6 m (camera distance 6.2 m times the 1.38 surf
  pullback, `src/core/camera.js:54`, `:171`).
- Station height: `y = groundY + topAbove - rad` with `topAbove` falling
  1.15 m at the head to 0.22 m at arc 13 m to 0.04 m at arc 43 m
  (`src/worm/worm.js:190-193`). The vertex shader skins the tube around
  that centre with the baked geometry radius
  (`src/shaders/lib/worm.wgsl:19-34`, profile at
  `src/worm/wormGeometry.js:8-11`).
- Radius mismatch: the JS taper `2.55 * (1 - t * 0.82)`
  (`src/worm/worm.js:190`) undershoots the geometry profile along the
  whole body. Actual top over sand equals `topAbove - radJS + radProfile`:
  arc 1.2 m gives 1.30 m (design 1.06 m), arc 13 m gives 0.38 m (design
  0.22 m), arc 21.6 m gives 0.44 m (design 0.17 m), arc 38 m gives
  0.43 m (design 0.07 m). The seed spine carries a third taper,
  `2.6 * (1 - t * 0.75)` (`src/worm/worm.js:113`).
- Rider feet: the controller snaps `position.y` to terrain height every
  frame (`src/character/controller.js:135-138`). Feet sit at sand level
  while the back top at arc 13 m sits 0.38 m higher, plus vertical
  undulation of plus or minus 0.16 m (`src/worm/worm.js:205`). The tube
  engulfs feet and shins through the whole ride.
- Sway under the rider: lateral sway amplitude reaches 0.51 m at arc
  13 m and the full 0.55 m past arc 14 m (`src/worm/worm.js:203-204`),
  sliding the spine sideways off the rider path and under the camera arm.
- Head read: mouth rim radius 2.55 m with top at 1.15 m over sand puts
  the mouth centre 1.40 m under the sand. The up vector stays world up at
  every station (`src/worm/worm.js:213`), so the mouth plane stays
  vertical and faces away from the camera. From the surf camera, about
  3.1 m over sand at default pitch (`src/core/camera.js:63`, `:171`),
  the head is a low cap on a smooth ridge slope with no silhouette break.
- Camera floor: the arm lift already floors the eye at sand plus 2.25 m
  at full surf (`src/core/camera.js:191`). Camera clipping comes from the
  raised, swaying back crossing the arm during carves and emergence,
  while the eye itself stays legal. Lowering and stilling the back
  behind the rider removes that crossing.

## Exact proposed change

1. Share one radius profile. Export `radiusAt` from
   `src/worm/wormGeometry.js:12`, import it in `src/worm/worm.js`, and
   replace the taper at `src/worm/worm.js:190` and the seed taper at
   `:113` with `radiusAt(arc)`. Station tops then match design values
   exactly.
2. Replace the `topAbove` formula (`src/worm/worm.js:191-192`) with a
   table lerp, arc metres to top over sand in metres: 0 to 2.75, 3 to
   2.35, 7 to 1.35, 13 to 0.55, 22 to 0.38, 34 to 0.22, 63 to 0.06.
   Head centre lands 0.20 m over sand, rim top 2.75 m over sand, clear
   of the rider head height near 1.7 m, with a visible silhouette break
   ahead. Rider station top is 0.55 m. Camera station top is 0.38 m.
3. Lift the rider onto the back. In `_writeSpine()`, capture the
   emergence factor `e` at arc 13 m (`src/worm/worm.js:194-196`) and set
   `this.controller.rideLift = Math.max(0, 0.55 - (1 - e) * (radiusAt(13)
   + 2.4))`, zeroed in `reset()` and while hidden. In
   `src/character/controller.js:138`, snap toward
   `this.groundY + (this.rideLift || 0)`. Feet track the back top through
   emergence, ride, and dive. The camera pivot reads `position.y`
   (`src/core/camera.js:125-126`), so the eye rises the same 0.55 m and
   keeps about 2.9 m of clearance over the camera station top.
4. Still the spine under rider and camera. Scale lateral sway
   (`src/worm/worm.js:203`) by a smoothstep from arc 16 m to arc 30 m,
   and scale vertical undulation (`:205`) by a smoothstep from arc 24 m
   to arc 36 m. Tail sway keeps full amplitude past arc 30 m. The back
   stays centred under the feet and clear of the camera arm.
5. Pitch the head up. For arc under 10 m, tilt the row 2 up vector
   (`src/worm/worm.js:213`) backward by `p = 0.38 * (1 - arc / 10)`
   radians: `up = (-dirx * sin(p), cos(p), -dirz * sin(p))` using the
   forward direction already computed at `:200-202`. The mouth face
   tips toward the sky and toward the trailing camera, so rim and teeth
   read from behind. Verify the sign against `fwd = cross(right, up)`
   in `src/shaders/lib/worm.wgsl:30` in the test below; flip the sign
   if the mouth tips down.

Surf gating stays as built: right button sets `input.surf`
(`src/core/input.js:70`), the controller copies it to `surfActive`
(`src/character/controller.js:120`), and `_emerge` follows it
(`src/worm/worm.js:224-231`). All five items land in the one commit.

## Top risk

`rideLift` couples the worm into locomotion. Figure feet, wake, spray,
and contact all read `position.y`, so a wrong lift floats the whole
rider package or sinks it into the back, and the one frame lag between
`worm.update` and the controller step (`src/main.js:242`, `:264`) can
show as a small foot skate at emergence breach. Slope adds a second
error source: station height samples terrain at the spine point while
`groundY` samples at the rider, and those points differ by history lag
on a dune face. The sway stilling in item 4 shrinks that offset; the
screenshot test on a slope is the check that catches the rest.

## Test

1. Spawn, no input: screenshot shows sand, rider, scarf, zero worm.
2. Hold right-click standing still: head rim and teeth visible ahead
   with top near 2.75 m over sand, feet planted on the back at 0.55 m,
   shins clear, camera view unobstructed.
3. Surf straight, then carve left and right at speed: body stays
   centred under the feet, tail sway visible past arc 30 m, head keeps
   its silhouette through the turn.
4. Zoom to minimum distance and pitch fully up, then fully down, while
   surfing: no frame with the eye or the near plane inside the tube.
5. Release right-click on a dune slope: rider settles back to sand
   level as the back dives, feet tracking the sinking top with no pop.
6. Numeric probe: log station tops at arc 0, 13, and 22 m at full
   emergence; expect 2.75, 0.55, and 0.38 m over local sand within
   0.02 m.
