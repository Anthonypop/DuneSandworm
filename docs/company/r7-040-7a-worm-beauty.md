# r7-040 Step 7a worm beauty pass, plain words

Role: plain-words explainer for Anthony. Design note only. Zero source files edited.
Read first: `SNOWFLOW_NOTES.md`, `PROGRESS.md`, r6 worm note `r6-c-05.md`,
plus original code `src/vfx/surfWake.js`, `src/shaders/lib/wake.wgsl`,
`src/character/build.js`, `src/character/character.js`, `src/shaders/registry.js`,
`src/shaders/char.vertex.wgsl`, `src/shaders/char.fragment.wgsl`, `src/main.js`.

Gate state today: Step 2b palette trim plus Step 3 UI reskin PASSED in Anthony
Chrome. Sand dunes, golden ridges, hooded character, footprint track, clear scene.
Step 4a stillsuit palette is pushing now, commit `c0f3038` per `PROGRESS.md`.

## The whole idea in one picture

Think of three parts, like a train on a track you already walked.

1. Breadcrumbs. Every 0.60 m you travel, the game drops one breadcrumb where
   you have been. The line of breadcrumbs is the worm spine. The tail follows
   your old path, so a turn you made 20 m ago still bends the tail now.
2. Rings. The worm body is a tube made of 59 rings, like hoops on a hose.
   Each ring sits on the breadcrumb line. Big rings near the head, small
   rings at the tail tip. You stand on the ring marked 0. The head reaches
   15 m ahead of you. The tail reaches 48 m behind you.
3. Skin paint. One shader paints the whole tube: brown-grey hide, a paler
   lip at the front, a dark cap where the mouth will later open, and dark
   grooves between segments so it reads as a worm, like rings on a caterpillar.

Beauty pass means part 3 plus the tube showing in the scene with real light
and fog. Teeth, mouth funnel, riding controls, wiggle motion, and shadow
casting each get a later slice. One slice, one commit, one screenshot gate.

Naming note: r6 called the pure maths modules slice 7a and the visible tube
slice 7b. This note keeps that split inside Step 7a: first commit is pure
modules with zero scene change, second commit is the visible beauty pass.
Each commit can be reverted alone.

## Teach-back: original code we copy

### Wake spine, `src/vfx/surfWake.js`

- The wake already solves breadcrumb history. Constants at lines 43 to 57:
  `SPINE_MAX` 96 samples, `SPINE_STEP` 0.30 m, `LIFE` 0.88 s, `BOW_LEAD`
  0.55 m, lattice `COLS` 128 by `ROWS` 18.
- Storage is preallocated `Float32Array` channels, one array per fact:
  x, y, z, right vector, odometer, clock, strength, carve. Zero allocation
  per frame. The worm copies this shape with fewer channels.
- The live head sample rewrites every active frame. After 0.30 m of travel
  the head freezes into history and a fresh live sample seeds from it.
  History records the path taken. History stays fixed once laid.
- `_maybeRestart()` clears the spine after a gap over 0.25 s. Reason in
  plain words: joining old path to new path sweeps a wall across ground
  the player never crossed. The worm version seeds a straight tail instead,
  because a worm always has a body, even standing still.
- `_resolve()` does the thinking on CPU and ships finished numbers to the
  shader in one 96 by 3 float data texture. Shader reads answers. Shader
  never re-decides carve. The worm follows the same split: CPU bends the
  tube, shader only paints.
- `buildLattice()` sets the identity quartet: `alwaysSelectAsActiveMesh`,
  `isPickable = false`, `freezeWorldMatrix()`, `doNotSyncBoundingInfo = true`,
  plus counts in `mesh.metadata`, rendering group 1. Skip any one line and
  the mesh can vanish at some camera angles, because Babylon trusts a
  bounding box that the shader or CPU bend has already moved past.
- `lib/wake.wgsl` has one placement function, `wakePoint`, shared by beauty,
  depth, and prepass. One surface definition means the shadow matches the
  thing casting it. The worm gets the same win a simpler way: CPU writes
  final world positions into the buffer, and every pass reads that buffer.

### Character geometry, `src/character/build.js` and `character.js`

- One `Builder` class collects pos, nrm, uv, aux, bone data, and indices.
  One `vert()` call pushes every attribute for one vertex, so rows stay in
  step. The worm builder copies this, swapping bone data for worm data.
- Tables in, geometry out. Ring sizes live in a table at the top. Builder
  functions stay dumb and easy to check.
- `aux` carries material slot id plus baked occlusion. One fragment shader
  paints every slot. Slots never split a mesh. Worm slots: 0 hide, 1 lip,
  2 mouth cap.
- UVs carry metres of surface, so shader scales stay physical. Worm uv.x is
  metres along the body, which makes segment grooves a fixed real size.
- Normals come from one area-weighted smooth pass, `computeNormals`, over
  the straight tube. The bend loop rotates those normals each frame.
- `finishSkinned()` is the upload contract: `VertexData` for position,
  normal, uv, indices, then `setVerticesData` with explicit stride for
  custom attributes, then identity quartet, then counts in metadata.
- Materials are custom `ShaderMaterial` with `shaderLanguage:
  ShaderLanguage.WGSL`, exact attributes, uniforms, and samplers lists,
  `backFaceCulling = false`, samplers bound once at construction,
  rendering group 1. Depth and prepass get their own small materials.
- `warmUp()` at `character.js` line 493 runs `whenReady` on body, cloth,
  fur, every depth material, and every prepass material, each with its mesh.
  Compile work happens behind the loading screen.

### Boot order, `src/main.js`

- `registerShaders()` runs at line 84, ahead of every material. Registry
  maps whole shaders to `<name>VertexShader` and `<name>PixelShader`, and
  libraries to `#include<...>` fragments.
- Warm-up block lines 171 to 202: terrain, figure, spray, wake, spells,
  sky, depth pass, post, then three real `scene.render()` frames.
- Wake `warmUp()` lays a synthetic 24-sample spine and sets the mesh visible
  first, so warm-up frames draw real triangles. First real update
  overwrites the synthetic spine. Copy this shape for the worm.
- Frame loop: `figure.sync(...)` at line 251, `wake.update(...)` at line
  254. Worm update slots between those two lines. At that point controller,
  camera, shadow cascades, and terrain all hold final frame values.

## Exact module plan

### Commit 1: pure modules, zero scene change

| File | Change |
| --- | --- |
| `src/worm/wormGeometry.js` | New. `buildWormBodyGeometry()` returns positions, normals, uvs, indices, aux, wormData, stationIndex, stations, counts. Pure function, zero scene imports. |
| `src/worm/pathHistory.js` | New. Ring history class: capacity 192, step 0.60 m, seed, advance, sample by distance, reseed on jump over 10 m. Pure, zero scene imports. |
| `tools/check-worm.mjs` | New, outside `src/`. Asserts counts 1,477 verts and 2,832 triangles, every attribute finite, max index 1,476, unit normals within 1e-4, seam pair positions equal, rider ring radius exactly 1.20, history sample at 48 m finite after seed, NaN input triggers reseed. |

Geometry numbers, from r6-c-05, held fixed for this slice:

- 59 rings, station d from +15 m ahead of rider to -48 m behind.
  Spacing 0.75 m ahead, 0.9 m to -18, 1.4 m to -32, 2 m to tail.
- 24 radial segments plus one duplicated seam column, 25 verts per ring,
  seam at right flank. Total 59 x 25 + 2 cap centres = 1,477 verts.
  Triangles 58 x 24 x 2 + 48 cap fans = 2,832.
- Radius keys, straight-line blend between keys: d +15 radius 1.85,
  d +10 radius 1.70, d +5 radius 1.45, d 0 radius 1.20, d -8 radius 1.60,
  d -20 radius 1.45, d -35 radius 0.95, d -48 radius 0.35.
- Head cap centre recessed 0.6 m behind the lip ring, slot 2, baked
  occlusion 0.10. It reads as mouth shadow at ride distance. Tail cap
  centre 0.25 m past last ring, slot 0.
- Attributes per vertex, pushed in one `vert()` call: template `position`
  local offset, `uv` as arc metres and angle fraction, `aux` stride 2 as
  slot id plus baked occlusion, `wormData` stride 4 as arc fraction, arc
  metres, angle, base radius. `stationIndex` stays CPU side.

Spine numbers:

- Ring capacity 192 samples at 0.60 m step, reach about 115 m. Tail needs
  48 m. Extra reach covers chord shortening around hard turns.
- Channels: x, z, odometer only, parallel preallocated arrays. Height
  resolves at sample time from `terrain.heightAt` plus a lift profile, so
  history stores ground path only.
- Live head rewrites each frame at rider position. Head commits after
  0.60 m travel. Fresh head seeds from the committed sample. Odometer
  grows by travelled distance each frame.
- Seed lays a straight line behind facing, full 48 m tail present on frame
  one. Teleport over 10 m in one frame reseeds. Age retirement stays out:
  tail length is fixed body length, and wake-style age collapse belongs
  to thrown snow walls.
- Tail stations sample history by odometer distance behind rider, linear
  blend between the two nearest breadcrumbs, straight extension past the
  oldest sample. Head stations step forward from facing, straight in this
  slice. Carve bend for head stations arrives later.
- Frame per station: tangent from neighbour stations, right from cross of
  up and tangent with last good right as fallback, up from cross of
  tangent and right.
- CPU bend, one loop, zero allocation: world equals spine point plus right
  times local x plus up times local y plus forward times local z. Position
  and normal buffers rewrite each frame and upload before render. Upload
  size is 1,477 verts, small.

### Commit 2: beauty pass in scene

| File | Line area | Change |
| --- | --- | --- |
| `src/shaders/worm.vertex.wgsl` | new file | Vertex stage per WGSL contract below. |
| `src/shaders/worm.fragment.wgsl` | new file | Slot shading for aux.x 0, 1, 2, segment grooves from uv.x, hide noise, sun plus sky ambient plus shadow lookup plus fog, same shared includes as `char.fragment.wgsl`. |
| `src/worm/worm.js` | new file | `WormBody` class: build mesh, identity quartet, group 1, beauty material, spine resolve, CPU bend, uniform push, `warmUp()`, `setVisible(v)`. |
| `src/shaders/registry.js` | imports near line 51, map near line 112 | Add worm vertex and fragment imports plus `wormVertexShader` and `wormPixelShader` entries. |
| `src/main.js` | imports near line 27 | Add `WormBody` import after the `SurfWake` import. |
| `src/main.js` | construction near line 143 | Add worm construction after wake lines: scene, sky, shadows, character, terrain. |
| `src/main.js` | warm-up near line 180 | After `await wake.warmUp();` add `worm.seed(...)`, `worm.update(0, rig.camera.position)`, `await worm.warmUp();`. |
| `src/main.js` | frame loop lines 251 to 254 | Insert `worm.update(dt, rig.camera.position);` between `figure.sync(...)` and `wake.update(...)`. |

Held out of this slice, named so scope holds: mouth funnel, teeth, shadow
casting depth material, prepass material, undulation, breathing, relief
displacement, spell light consumer registration, trench brush writes,
riding lift. Shadow and prepass slices follow with their own gates, per
r6-c-05 slices 7c and 7d.

## WGSL contract, exact

Vertex `worm.vertex.wgsl`:

- Attributes: `position: vec3f` world position from CPU bend, `normal:
  vec3f` world normal from CPU bend, `uv: vec2f`, `aux: vec2f`,
  `wormData: vec4f`.
- Uniforms: `viewProjection: mat4x4f`, `cameraPos: vec3f`.
- Varyings out: `vWorld: vec3f`, `vNormal: vec3f`, `vUV: vec2f`,
  `vAux: vec2f`, `vWorm: vec4f`, `vViewDist: f32`.
- Job: copy attributes to varyings, set clip position from viewProjection.
  All bending already happened on CPU. Vertex stage stays tiny.

Fragment `worm.fragment.wgsl`:

- Includes: `#include<snowNoise>`, `#include<snowShading>`,
  `#include<snowAtmosphere>`, and `#include<snowShadowLookup>` placed
  where `char.fragment.wgsl` places it, after uniform declarations.
- Samplers: `skyLUT`, `cascade0`, `cascade1`, `cascade2`, each declared
  as texture plus sampler pair in Babylon WGSL dialect, same spelling as
  `char.fragment.wgsl` lines 40 to 47.
- Uniforms, full list, every entry declared in WGSL and set in JS push:
  `cameraPos`, `sunDir`, `sunRadiance`, `shR`, `cascadeMatrices`,
  `cascadeSplits`, `cascadeParams`, `shadowTexel`, `shadowSoftness`,
  `shadowBias`, `fogDensity`, `fogHeightFalloff`, `fogStart`,
  `aerialStrength`, `ambientIntensity`, `sssStrength`, `wormTime`.
- Values copy wake push: `shadowSoftness` 1.5, `shadowBias` 0.018, fog and
  ambient from settings `S`, sun and SH from sky, cascades from shadow
  system via `bindMatrixArray`.
- Slot colours as plain constants in shader: hide warm grey-brown, lip
  paler and pinker, cap near-black brown. Groove darkening from
  `fract(vUV.x / 1.35)`, soft band near groove centre, scaled by aux.y
  baked occlusion. Hide noise from `noise2` at two scales, low strength.
- Spell light uniforms stay undeclared in this slice, so the worm stays
  off the spell consumer list in `main.js`. Adding spell light later
  means declaring the uniforms and adding one consumer line together.

JS material lists must match WGSL character for character, both
directions: attributes `["position", "normal", "uv", "aux", "wormData"]`,
uniforms list as above plus `viewProjection`, samplers
`["skyLUT", "cascade0", "cascade1", "cascade2"]`,
`shaderLanguage: ShaderLanguage.WGSL`, `backFaceCulling = false`.

## NaN spine history guard

Plain words first. NaN means a broken number, like dividing zero by zero.
One NaN in the spine bends every ring after it into nowhere, and the tube
smears across the screen or vanishes. The black scene earlier came from
this family: dt 0 into controller division made lean and carve NaN, camera
roll inherited NaN, every vertex projected to NaN, HUD stayed live over a
black canvas. `SNOWFLOW_NOTES.md` root cause 1. The controller guard landed
in commit `4ebf2bc`. The worm adds its own guard at its own door.

Rules for worm code:

1. Zero division by dt or h anywhere. History advance keys on travel
   distance. Clock adds dt. Station resolve keys on odometer. A dt 0 frame
   rewrites buffers from current state and advances nothing. Warm-up calls
   `worm.update(0, ...)` on purpose, same shape as `figure.update(0)`.
2. Finite check at history entry, every frame, cheap: rider x, rider z,
   facing, travelled distance. Any value failing `Number.isFinite` means
   skip advance, keep last good spine, log once.
3. Finite check on each resolved station point before bend. A bad station
   triggers full reseed from rider position and facing, log once. Reseed
   is always safe because seed lays a straight tail from known values.
4. Tangent length guard: right vector falls back to last good right when
   cross product length drops under 1e-5. Normalise calls always receive
   a length-checked vector. The wake shader comment at `wake.vertex.wgsl`
   names this exact trap: a zero-length tangent gives a NaN normal.
5. Zero damped fields in this slice. Damping passes NaN through forever,
   per `SNOWFLOW_NOTES.md` dt rules. Later undulation phase passes the
   same audit before landing.
6. History arrays start seeded, never zero-filled and sampled. Frame one
   already holds a full straight tail, so sample-by-distance always finds
   bracketing breadcrumbs or the straight extension rule.

## warmUp plan

1. Construction binds samplers once: skyLUT plus cascade0, cascade1,
   cascade2 from shadow system maps, same loop as wake and character.
2. In `main.js` warm-up block, after `await wake.warmUp();`: seed history
   from character position and facing, run `worm.update(0,
   rig.camera.position)` so buffers hold real world positions and uniforms
   hold real values, mesh visible, then `await worm.warmUp();`.
3. `WormBody.warmUp()` runs `whenReady(this.material, "worm material",
   [this.mesh, false])`. Later slices add depth and prepass materials to
   the same loop with their own labels.
4. The three real `scene.render()` frames in main then draw the worm
   behind the loading screen, allocating its pipeline before play.
5. Compile failure rejects after 25 s with the label in the message, per
   `gpuUtil.js` `whenReady`. Loading screen holds. Console names the
   failing material. Failure stays at boot, away from play frames.
6. Registry triple check in review: import line, map entry, and material
   shader name `worm` all present together. A missing entry stalls boot
   in the same shape as a compile error.

## Risks

- NaN spine: covered by guard above. Top risk for this slice, because a
  bent tube with culling off can smear dark triangles across the camera.
- Reserved WGSL words: banned identifiers from `SNOWFLOW_NOTES.md` are
  patch, filter, pass, sample, type, match, move, final, common, and
  varying outside Babylon dialect. Root cause 2 was a variable named patch
  in the sand shader; terrain material failed compile and warmUp rejected.
  Screen every new worm identifier before first build. Plain names only:
  ringT, arcM, slotId, hideCol, lipCol, capCol, grooveBand. Near names
  like wormSample still need a compile check.
- Stock materials: root cause 3. Scene has zero stock lights and ambient
  black. A Babylon `StandardMaterial` compiles inside render frames with
  no whenReady gate. Worm uses custom `ShaderMaterial` only. Review grep
  for `StandardMaterial` in `src/worm/` must return zero hits.
- warmUp gaps: any worm pipeline missing from warmUp compiles on first
  play frame, giving a hitch or a black frame. Beauty material joins now;
  depth and prepass join in their slices, same commit as their material.
- Dynamic buffers: original systems place vertices in shader from data
  textures. CPU upload of 1,477 verts per frame is a new path here. Gate
  proves it on real GPU. Fallback held in reserve: GPU spine texture
  following the wake lattice pattern.
- Neck kink: head stations follow facing, tail stations follow history.
  Fast carve change can kink at the rider ring. Gate includes hard carve
  shots both directions.
- Corner cutting: commit keys on chord distance, odometer keys on travel.
  A station at distance s sits slightly far around a bend. Step 0.60 m
  keeps error small. Screenshot judges tail tracking.
- Head cap reads as a dark disc in close side view. Accepted for this
  slice, named in gate report, replaced by the funnel slice.
- Identity quartet skipped gives camera-angle vanishing. Review checks
  all four lines plus rendering group 1 before gate.

## Screenshot gate criteria

Player POV in Anthony Chrome, real play framing, console open. Build
success and HUD state count for zero. Screenshot decides.

1. Spawn frame, zero input: full tube visible, head ahead, tail tapering
   behind, dark head cap, sand and sky lit, hooded character visible on
   or beside the rider ring. Black canvas fails.
2. First play frame after loading: scene lit, warmUp finished behind the
   loading screen, console clean.
3. Straight ride at cruise: tube follows path, tail tracks centre line,
   segment grooves read along the body, lip paler than hide, seam line
   along flank stays closed.
4. Hard carve left and hard carve right: tail bends through breadcrumb
   history, neck at rider ring holds smooth, head stays ahead, camera
   roll finite.
5. Stop, turn, ride again: tail holds shape at standstill, zero wall
   sweeping across the field after restart, zero knot at the stop point.
6. Console: zero WGSL compile errors, zero whenReady timeout, zero NaN
   guard logs during normal play.

Fail action: stop at the failing commit, revert that commit only, report
screenshot plus console text. Later slices wait.

## Revert point

- Green base today: Step 2b plus Step 3 gate PASSED, Step 4a commit
  `c0f3038` pushing with gate pending. Worm work lands after the Step 4a
  gate, and after Step 5 and Step 6 gates per `PROGRESS.md` order.
- Commit 1 pure modules are additive and unimported until commit 2 wires
  them, so commit 1 revert touches zero scene code.
- Commit 2 revert target is the commit ahead of it. Fast kill switch
  inside commit 2: `worm.setVisible(false)` plus removal of the single
  `worm.update` line in `main.js` restores green behaviour while geometry
  code stays parked.

## Exact next diff

Commit 1 only. Add `src/worm/wormGeometry.js` with `buildWormBodyGeometry()`
at the ring, radius, slot, and count numbers above. Add
`src/worm/pathHistory.js` with capacity 192, step 0.60 m, seed, advance,
sample by distance, reseed on jump over 10 m, and the finite guard at
entry. Add `tools/check-worm.mjs` with the asserts listed in the module
plan, run it, paste output in the report. Zero edits to `main.js`,
registry, shaders, or any existing file. Commit 2 beauty wiring waits for
commit 1 check output plus Step 4a gate.
