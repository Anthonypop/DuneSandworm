# r8-058 Step 8 riding

Scope: one note, zero source edits. Sources read: SNOWFLOW_NOTES.md,
PROGRESS.md, r7-061 to r7-070 riding notes, plus current code line by
line: src/character/controller.js, src/character/figure.js pose and
feet sections, src/core/camera.js, src/core/input.js, src/main.js frame
loop, src/worm/worm.js, src/worm/wormGeometry.js, src/shaders/lib/worm.wgsl.

State per PROGRESS.md: Steps 4a, 5, 6 gate PASSED Dec 20 19:19 to
19:22 HKT. Step 8 riding is pushing, gate pending: worm head tracks
ahead of rider, spine from path history, undulation, mouth opens with
speed, NaN guards on every write.

## Teach-back: original mechanism

Original Snow Flow has zero mount system. Riding reuses snow surf.

- Input: right mouse held sets input.surf (input.js mousedown button 2).
  Pointer unlock and blur clear it. A and D give moveX, W and S give
  moveZ, mouse gives lookX and lookY.
- Controller: surf eases 0 to 1 at rate 2.6 in, 3.4 out. Past 0.5 the
  surf step runs. Steer equals moveX times 0.85 plus angleDelta(facing,
  rig.yaw) times 1.25, clamped -1 to 1. Facing turns at steer times
  SURF_TURN 2.35 rad/s. Thrust SURF_THRUST 11.0 along facing plus slope
  assist from terrain normal times -26. S subtracts 14. Lateral grip
  7.5 bleeds sideways velocity, residual reads as drift. Quadratic drag
  plus hard cap SURF_MAX 19.5. Thrust runs with zero key input, so surf
  held means self-start, coast, brake on S, steer on A, D and mouse.
- Grounding: controller position.y eases to terrain heightAt at rate
  26. Figure rootY equals terrain heightAt at rider XZ minus sink plus
  hipY plus bob (figure.js line 285 area). Figure ignores controller
  position.y. Surf feet target terrain heightAt minus sink (line 451
  area). HIP_HEIGHT is 0.95, surf crouch cuts it by 0.13 plus speed.
- Camera: pivot equals rider position plus pivotHeight 1.62. Distance
  6.2, pitch 0.17, shoulder 0.85. Ground lift keeps the arm above
  terrain only. The rig has zero worm collision.
- Consumers of surf: figure pose, snowContact groove, surfWake plume,
  overlay. Keeping the field name surf keeps every consumer working.

## Current Step 8 worm, geometry audit

worm.js _headTarget puts the head 11 m ahead of rider facing, spine
centre y equals terrain heightAt plus 1.05. History records that head
point, _writeSpine resamples 96 stations over WORM_LENGTH 63 m, adds
lateral sway up to 0.55 m and vertical undulation up to 0.16 m.
wormGeometry radius profile: 2.55 at mouth, 2.45 at arc 6, 2.30 at
arc 12, 2.05 at arc 24, tapering to 0.02 at arc 63.

Maths at the rider, straight surf: spine arc near 11 m, radius near
2.33 m, centre 1.05 m above terrain, tube top near 3.38 m above
terrain. Rider feet sit at terrain minus sink. Rider head sits near
1.7 m. The whole rider stands inside the tube. Sway at arc 11 is near
0.43 m, far inside radius 2.33, so sway gives zero rescue.

Maths at the camera, straight surf: camera sits 6.2 m behind rider,
arc near 17 m, radius near 2.19 m. Camera height equals pivot 1.62
plus pitch rise near 1.05 plus up offset 0.22, near 2.89 m above
terrain, lateral shoulder 0.85 m. Offset from spine axis: vertical
1.84 m, lateral 0.85 m, distance near 2.03 m. Radius there is 2.19 m.
Default camera sits inside the tube wall zone. backFaceCulling is
false on worm materials, so interior faces draw and can fill frame.

Verdict: Step 8 gate shot will likely show rider swallowed and camera
clipping the back. This is proven by values in tree, pending the gate
shot as visual confirm.

## Exact smallest next diff: Step 8b, one literal

File: src/worm/worm.js, _headTarget, return line.

Change: `return [x, y + 1.05, z, fx, fz];`
To: `return [x, y - 1.35, z, fx, fz];`

One numeric literal. Zero new identifiers, zero logic change, zero
uniform change, zero material change. seedSpine stays untouched, so
warmUp parked pose and first-frame upload stay identical.

Resulting maths: spine centre 1.35 m below terrain at head point.
Tube top at rider arc 11: -1.35 plus 2.33 equals 0.98 m above
terrain. Rider hip in surf crouch sits near 0.77 m, chest and head
clear the back, legs sit in the back groove like a saddle. Mouth rim
radius 2.55 gives mouth top near 1.20 m above sand: half-buried
swimming head, teeth rows partly under sand. Camera offset from axis
at arc 17: vertical near 4.24 m, fully clear of radius 2.19 m. Wake
trench and contact groove already stamp at terrain level, hiding the
sand seam where the tube crosses ground.

Trade accepted for 8b: rider reads waist-deep on the back. Full
standing-on-back needs rider lift plus camera lift together, a bigger
slice with its own gate. Exact values for that later slice, held for
CEO order: figure.js rootY plus 3.25 times surf, surf foot sy plus
3.25 times surf, camera pivotHeight plus 3.25 times surf passed
through main.js rig.update. Arms and cloth follow rootY through chest
and joint anchors, so they need zero edits. Ship 8b first, gate it,
then decide.

## NaN guards

Spine guard, mandatory, already in tree and kept by 8b:

- update rejects non-finite dt and dt at or under 0, clamps simDt to
  0.0001 to 0.1. Controller position, facing and speed get finite
  checks before any history write. Head target gets finite checks.
- _headTarget falls back to rider y when heightAt returns non-finite.
  The -1.35 literal is finite, so 8b adds zero new NaN surface.
- History teleport guard: head jump past 400 m clears history and
  reseeds. Duplicate points stay safe: segLen floor 1e-6, lt clamped
  0 to 1, direction length floor 1e-6 in extension and sway paths.
- _upload scans all 96 by 4 floats with Number.isFinite before
  dataTex.update. Bad value triggers reseed plus rescan. Still bad
  hides the mesh and warns once. A NaN spine can never reach GPU.
- WGSL side: wormSafeAxis floors length at 1e-7 with axis fallbacks,
  station column clamped 0 to 95, radius scale clamped 0.05 to 2.0.
  Beauty, depth and prepass share wormSkinPoint, so all three passes
  agree on placement.

Known hole outside 8b scope: controller h clamp passes NaN dt through,
since Math.max(NaN, x) returns NaN. main.js dt comes from
performance.now diff capped at 100 ms, freezeTime gives 0, h floor
1/240 covers the division. Fix belongs to its own guard commit.

## Gate screenshot needed

Player POV in Anthony Chrome, four shots:

1. Spawn idle, zero input: head ahead, mouth half-buried, rider torso
   clear of back, zero black scene, zero interior tube fill.
2. RMB surf straight 3 seconds: rider chest and head above back,
   trench seam hidden at sand line, mouth open wider with speed.
3. Hard carve A then D at speed: body follows path history, rider
   stays over spine centre, camera stays clear of tube wall.
4. Release RMB, walk 3 seconds: surf eases out, rider back on sand
   pose, worm still tracks ahead, zero pop in spine.

Pass bar: rider visible in every shot, camera outside tube, shadow
and prepass agree with beauty pass, no NaN black frame.

## Risks

- Legs buried to hip in 8b read. Mitigation is the later lift slice
  with values above. Gate shot decides if 8b read is enough for now.
- Hard carve: head target rotates around rider at 11 m radius with
  facing, history cuts the corner, rider can drift off spine centre
  and sink toward tube side. Carve shot 3 checks this.
- Slope: head y samples terrain 11 m ahead, rider terrain can differ
  on steep faces, back height under rider shifts by that delta.
  Slope assist keeps speed honest, visual shift stays a watch item.
- Idle walk: worm tracks ahead even with surf at 0, body crosses
  rider XZ at spawn. 8b keeps torso clear there too.
- History cap 220 points at 0.45 m spacing covers 99 m of path, past
  63 m body length. Tail extension past history end stays straight,
  visible only after sharp turns from standstill.

## Revert point

8b reverts by restoring the single literal 1.05 in _headTarget, or by
reverting the 8b commit whole. Last named commit before Step 8 in
PROGRESS.md is 71655e6, Step 7c worm prepass. Step 8 gate result
decides whether 8b stacks on Step 8 or replaces its head height
before push.
