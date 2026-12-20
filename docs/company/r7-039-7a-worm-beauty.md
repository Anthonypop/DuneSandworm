# r7-039 Step 7a worm beauty pass: cross-check against r6 notes

Role: cross-checker. Design note only. Zero source files edited.
Sources read first: `SNOWFLOW_NOTES.md`, `PROGRESS.md`, r6 Step 7 notes
a-05, b-05, c-05, d-05, e-05, f-05, g-05, orig-05, orig-15, orig-25,
plus r5x-c01 for the canonical animal. Original code reread in the clean
tree: `src/vfx/surfWake.js`, `src/character/build.js`,
`src/character/character.js`, `src/shaders/lib/wake.wgsl`,
`src/shaders/wake.vertex.wgsl`, `src/shaders/registry.js`, `src/main.js`.
Clean tree today holds zero worm files under `src/`. Gate state per task
brief: Step 2b plus Step 3 passed in Anthony Chrome, Step 4a pushing.
Step 7a code waits for Step 4a, Step 5, and Step 6 gates to pass green,
in step order, per SNOWFLOW_NOTES safe diff rules.

## Verdict

GO for Step 7a as one beauty-only slice, with the r6 conflicts settled
below before any code lands. One added module, one custom WGSL material,
spine history from the wake pattern, tube template from the character
geometry pattern, CPU bend between them. Shadow casting is slice 7b.
Depth prepass is slice 7c. Mouth funnel, teeth, riding lift, trench
stamps, undulation, and spell light wiring stay out of Step 7a. Each
one lands later with its own commit and screenshot gate.

## Cross-check: where r6 agreed, where r6 split, ruling for each split

Agreed across all ten r6 notes, adopted unchanged:

- Animal size: 63 m long, 15 m ahead of the rider, 48 m behind, head
  lip radius 1.85 m, rider station radius pinned at exactly 1.20 m.
- One module owns history, mesh, material, uniform push, warmUp,
  dispose. Constructor mirrors SurfWake args: scene, sky, shadows,
  controller, terrain.
- Identity quartet on the mesh: `alwaysSelectAsActiveMesh = true`,
  `isPickable = false`, `freezeWorldMatrix()`,
  `doNotSyncBoundingInfo = true`, plus `renderingGroupId = 1` and
  `backFaceCulling = false` on the material.
- Custom `ShaderMaterial` with WGSL language flag. Zero stock material.
- warmUp behind the loading screen with a seeded straight spine, real
  triangles through the pipeline, `whenReady` per material.
- Frame slot after `figure.sync` and before `wake.update`.
- dt guard, finite spine guard, reserved WGSL word ban.

Split 1, slice naming. Notes c-05, f-05, g-05, and r5x-c01 call the
pure builder slice 7a and the beauty slice 7b. Notes b-05, d-05, e-05,
orig-05, orig-15 call the beauty tube slice 7a. The r7 task brief names
the beauty pass Step 7a, so this note follows the brief: 7a is beauty
in scene. The builder node proof from c-05 and f-05 folds into 7a as a
preflight check run before wiring, with its output pasted in the gate
report. Shadow becomes 7b, prepass becomes 7c. Anyone reading r6
c-05, f-05, or g-05 must shift their slice letters by one.

Split 2, placement route. Notes d-05, e-05, orig-05, orig-15, orig-25
sweep a static lattice in the vertex shader from a spine data texture,
wake style. Notes c-05, f-05, g-05 bend a character style template tube
on CPU and upload world positions. Ruling: CPU bend wins for 7a. Three
reasons. First, the task brief says wake-spine plus character-geometry,
and the template route is the literal reading. Second, depth and
prepass in 7b and 7c then read plain `position`, exactly like character
depth materials, so one surface truth serves all three draws with zero
shared include to keep in sync. Third, caps, aux slots, and baked
occlusion come free from the Builder pattern, while the lattice route
needs cap stations and slot plumbing through a texture row. Cost
accepted: 1,477 verts rewritten and uploaded per frame, trivial beside
the wake texture upload. The GPU lattice route stays documented in
d-05 and orig-15 as the fallback if CPU bend ever profiles hot.

Split 3, history constants. Proposals ranged over 96 samples at 0.75 m
or 1.0 m, 160 at 0.50 m, 192 at 0.60 m. Ruling: c-05 values, capacity
192, commit step 0.60 m, reach about 115 m. The tail needs 48 m of path
and carve turns shorten chords, so margin matters more than the few
kilobytes a smaller ring saves. Channels: x, z, odometer only, in
preallocated Float32Arrays. Y resolves at station sample time from
`terrain.heightAt` plus the lift profile, so history stores ground path
only and dune height changes under old samples stay correct.

Split 4, teleport threshold. Proposals: 3 m, 4 m, 8 m, 10 m. Ruling:
4 m, orig-15 value, with arithmetic behind it. The controller caps its
step at h = 1/30 s and speed at SURF_MAX 19.5 m/s, so one legitimate
update moves the rider at most 0.65 m. A 4 m jump in one update is
therefore always a teleport, respawn, or corrupt state, with six times
headroom over the fastest legal frame. The 8 m and 10 m values also
work, they simply let a longer bad sweep draw before the reseed fires.

Split 5, centre height. Orig-25 puts the back flush with the sand at
the rider station, top offset 0. D-05 lifts the centre so the back
stands about 1.05 m over the sand at the rider. Ruling: d-05 lift keys
for the beauty pass, because 7a exists to judge the animal on screen
and a flush back hides the body under the rider station. Feet
intersecting the back is expected in 7a. Step 8 riding owns contact and
re-proves back height there. Lift keys by arc from the head ring, in
metres over terrain height: arc 0 gives 0.55, arc 15 gives -0.15,
arc 40 gives -0.55, arc 63 gives -0.35, linear between keys.

Split 6, spell lights. Notes a-05, b-05, orig-05, orig-25 ship spell
light uniforms and the `spells.addConsumers` entry inside 7a. Notes
c-05, d-05, e-05, g-05, orig-15 keep spell lights out of Step 7.
Ruling: out. The consumer entry, the `snowSpellLights` include, and
the `SPELL_LIGHT_UNIFORMS` spread form one lockstep triple, and adding
that triple inside the first worm diff widens the blast radius for zero
beauty gain. A later slice adds all three parts together, one commit,
one gate. In 7a the fragment declares zero spell light uniforms and
`src/main.js` lines 154 to 157 stay untouched.

## Teach-back: original code the worm copies

Wake spine history, `src/vfx/surfWake.js`:

- Ring of SPINE_MAX 96 samples, SPINE_STEP 0.30 m of travel, parallel
  preallocated Float32Array channels, zero allocation per frame.
- The live head sample rewrites every frame. Once the bow travels one
  full step from the last fixed sample, the head freezes in place and a
  fresh live sample seeds from it, so the spine is a true path record
  and every frame holds a valid spine.
- Restart guard: a head sample stale by more than 0.25 s clears the
  count, so a new run never sweeps a wall across old ground. The worm
  adapts this rule: a cleared ring erases the animal, so the worm
  reseeds a straight spine instead of clearing.
- CPU resolves hard choices once per sample and ships plain numbers.
  The shader places vertices from those numbers and never reinterprets
  carve. Worm version: CPU resolves station centres, frames, and
  radius, then bends template verts. The fragment shader only shades.
- warmUp at lines 660 to 673: synthetic spine first, texture upload,
  mesh visible, uniforms pushed, then `whenReady` for beauty, each
  depth material, and prepass. Real triangles compile behind the
  loading screen. A compile error rejects during loading with a label.
- Mesh identity quartet in `buildLattice`: always active, unpickable,
  frozen world matrix, bounding sync off, counts in `mesh.metadata`.

Character geometry and material, `src/character/build.js` and
`src/character/character.js`:

- One Builder class. One `vert()` call pushes position, normal slot,
  uv, aux, and bone data together, so attribute streams can never drift
  out of alignment. Lofted closed tubes through ring tables, SEG 14
  around a limb, seam vertex shared so the seam shades smooth.
- Normals come from one area-weighted smooth pass over positions plus
  indices. Analytic normals stay out. The worm template uses the same
  pass over the straight tube, with seam pair normals welded, then
  rotates normals by the spine frame each frame.
- UVs are metres of surface, so shader scales are physical sizes. Worm
  uv.x is arc over 1.35 m ring pitch, matching the plate rhythm.
- `finishSkinned` shows the upload shape: VertexData positions,
  indices, normals, uvs, then `setVerticesData` for custom attributes
  with explicit stride, then the identity quartet and metadata counts.
- Materials: `ShaderMaterial` with explicit attributes, uniforms, and
  samplers lists, WGSL language flag, static textures bound once at
  construction, palette uploaded as vec4 arrays so values stay tunable.
- `update(dt)` solves pose and uploads data. `sync(cameraPos)` pushes
  uniforms after the camera moves and cascades refit. The worm copies
  this split exactly: `worm.update(dt)` bends, `worm.sync(cameraPos)`
  pushes.
- Character warmUp awaits `whenReady` for body, cloth, fur, every depth
  material, and every prepass material. Every pipeline the system owns
  compiles behind the loading screen, zero exceptions.

Boot and frame order, `src/main.js` current anchors:

- Wake constructs at line 143, prepass registers at line 145, spell
  consumers list at lines 154 to 157, warm-up block runs terrain,
  figure, spray, wake at line 180, spells, sky, depthPass, post, then
  three real render frames.
- Frame loop: controller, figure update, contact, rig, post, sky,
  shadows, spells, terrain, `figure.sync` at line 251, `wake.update`
  at line 254, spray, render. The worm slot sits between line 251 and
  line 254, so cascade matrices are fresh and the wake trench still
  draws over the worm tail.
- Registry: includes map near line 79, shaders map near line 112.
  Babylon names are `<name>VertexShader` and `<name>PixelShader`.

## Exact module plan for Step 7a

New files, whole file additions:

1. `src/worm/wormGeometry.js`, pure, zero scene imports. Exports
   `buildWormBodyGeometry()` returning positions, normals, uvs,
   indices, aux, wormData, stationIndex, stations, vertexCount,
   triangleCount. Geometry frozen from r5x-c01 and c-05:
   - 59 stations, d from +15 m ahead of rider to -48 m behind. Spacing
     0.75 m ahead, 0.9 m to -18, 1.4 m to -32, 2 m to the tail.
   - 24 radial segments plus one duplicated seam column, 25 verts per
     ring, seam at the right flank. Circular section for this step.
   - Radius keys, linear between keys, rider ring pinned: d +15 radius
     1.85, d +10 radius 1.70, d +5 radius 1.45, d 0 radius 1.20,
     d -8 radius 1.60, d -20 radius 1.45, d -35 radius 0.95,
     d -48 radius 0.35.
   - Head cap centre recessed 0.6 m behind the lip ring, slot 2, baked
     occlusion 0.10. Tail cap centre 0.25 m past the last ring, slot 0.
   - Slots in aux.x: 0 hide, 1 lip on the first two rings, 2 mouth cap.
     Aux.y carries baked occlusion, groove base 0.80.
   - Attributes per vertex in one vert call: template position local
     offset, uv as arc over 1.35 and j over 24 minus 0.25, aux stride
     2, wormData stride 4 as spineT arc over 63, arc, angle, base
     radius. StationIndex stays CPU side, Uint16.
   - Counts: 59 times 25 plus 2 caps equals 1,477 verts. Triangles:
     58 times 24 times 2 plus 48 cap fan triangles equals 2,832.
2. `src/worm/pathHistory.js`, pure, zero scene imports. Ring history:
   capacity 192, step 0.60 m, channels x, z, odometer. Methods: seed
   straight behind facing with a full 48 m tail, advance with live head
   rewrite and commit on travel distance, sample by odometer distance
   behind rider with linear lerp and straight extension past the
   oldest sample, reseed on jump over 4 m. Age retirement stays out.
   Fixed body length retires samples through ring overwrite.
3. `src/worm/worm.js`, class `WormBody`. Constructor args: scene, sky,
   shadows, controller, terrain. Owns history, station resolve, CPU
   bend, mesh, beauty material, uniform push, warmUp, setVisible,
   dispose. Ahead stations integrate straight forward from facing in
   7a. Carve bend for head stations is a later slice. Frames per
   station: tangent from neighbour stations, right from cross of world
   up and tangent with last good right as fallback under length
   0.0001, up from cross of tangent and right. Bend loop, zero
   allocation: world equals station centre plus right times local x
   plus up times local y plus forward times local z. Position and
   normal buffers are preallocated Float32Arrays, uploaded each frame
   through `updateVerticesData`. Mesh built with
   `vd.applyToMesh(mesh, true)` so position and normal stay updatable,
   aux and wormData uploaded once with `setVerticesData` and explicit
   strides 2 and 4. Identity quartet, rendering group 1, metadata
   counts 1,477 and 2,832.
4. `src/shaders/worm.vertex.wgsl` and `src/shaders/worm.fragment.wgsl`,
   contract below. Zero new shader include files in 7a. The CPU bend
   route needs no lib/worm.wgsl.
5. `tools/check-worm.mjs`, node preflight, unimported by the game.
   Asserts counts 1,477 and 2,832, max index 1,476, every attribute
   finite, normals unit length within 1e-4, seam pair positions equal,
   rider station radius exactly 1.2, uv.x at the tail equals 63 over
   1.35, history sample at 48 m behind rider finite after seed, reseed
   fires on a 5 m jump and stays quiet on a 0.6 m step.

Edited files, exact anchors in the current clean tree:

- `src/shaders/registry.js` after line 52, wakeFrag import. Old: wake
  vertex and fragment imports only. New: add wormVert and wormFrag
  imports from `./worm.vertex.wgsl?raw` and `./worm.fragment.wgsl?raw`.
- `src/shaders/registry.js` after line 113, wakePixelShader entry.
  New entries: `wormVertexShader: wormVert, wormPixelShader: wormFrag,`.
  Includes map stays untouched in 7a.
- `src/main.js` after line 27, SurfWake import. New line:
  `import { WormBody } from "./worm/worm.js";`
- `src/main.js` after line 145, wake.registerPrepass. New line:
  `const worm = new WormBody(scene, sky, shadows, character, terrain);`
- `src/main.js` after line 180, await wake.warmUp. New lines:
  `worm.seedStraight(); worm.update(0);`
  `worm.sync(rig.camera.position); await worm.warmUp();`
  This mirrors figure lines 175 to 177 plus the wake synthetic spine.
- `src/main.js` between line 251 figure.sync and line 254 wake.update.
  New lines: `worm.update(dt); worm.sync(rig.camera.position);`
- `src/main.js` line 289, SNOWFLOW export object. Add worm beside wake
  for console checks during the gate.

Zero edits to controller, figure, terrain, wake, spells, settings,
index.html. Sun azimuth 118, elevation 13.0, intensity 4.2, exposure
0.105 stay frozen. Palette steps stay frozen.

## WGSL contract, beauty material

Material maker copies character `_makeSurfaceMaterial` shape:
`ShaderMaterial` name wormBody, vertex worm, fragment worm,
`shaderLanguage: ShaderLanguage.WGSL`, `backFaceCulling = false`.

Attributes, JS list equals WGSL declarations:
`position`, `normal`, `uv`, `aux`, `wormData`.

Samplers, bound once at construction:
`skyLUT`, `cascade0`, `cascade1`, `cascade2`. Paired sampler names in
WGSL follow the char fragment convention: skyLUTSampler,
cascade0Sampler, cascade1Sampler, cascade2Sampler.

Uniforms, JS list equals WGSL declarations equals setter calls in
`sync`, one engine exception named below:
viewProjection, cameraPos, sunDir, sunRadiance, shR, cascadeMatrices,
cascadeSplits, cascadeParams, shadowTexel, shadowSoftness, shadowBias,
fogDensity, fogHeightFalloff, fogStart, aerialStrength,
ambientIntensity, sssStrength, wormTime, wormPalette.

- viewProjection is engine bound, same as wake and character lists. It
  sits in the JS uniforms list with zero manual setter. Every other
  uniform gets exactly one setter in sync. cascadeMatrices binds
  through `bindMatrixArray`. shR and wormPalette upload through
  setArray4. wormPalette is array of vec4f, length 4, rgb albedo plus
  roughness per slot, character matAlbedo style: slot 0 hide, slot 1
  lip, slot 2 mouth cap, slot 3 spare for teeth later.
- Values copy the wake push: shadowSoftness 1.5, shadowBias 0.018, fog
  and ambient from settings S, sun and SH from sky, cascades from the
  shadow system. The worm receives cascade shadow in 7a. Casting waits
  for 7b, so a missing cast shadow in 7a shots is expected, and the
  gate judges receive shading only.
- Fragment includes: snowNoise, snowShading, snowAtmosphere,
  snowShadowLookup, same set as char fragment minus snowSpellLights.
  Include order follows char fragment, shadow lookup last.
- Varyings: vWorld vec3f, vNormal vec3f, vUV vec2f, vAux vec2f,
  vWorm vec4f, vViewDist f32. Vertex passes world position straight
  through, since CPU bend already wrote world space and the world
  matrix is frozen identity. Normal turns toward the viewer in the
  fragment, character style, since backFaceCulling is off and the head
  cap interior must read dark through the lip ring.
- Groove shading keys off uv.x phase at 1.35 m pitch. Slot branch reads
  aux.x. Baked occlusion multiplies from aux.y.
- Identifier audit before build: grep both WGSL files for the banned
  list below, whole word, zero hits allowed. Planned names pass:
  wormTime, wormPalette, wormData, slotId, grooveAmt, hideCol,
  ringPhase, headDist.

## warmUp, exact sequence

`worm.warmUp()` runs inside the compiling pipelines phase, after
`await wake.warmUp()` at main line 180 and before spells warmUp and the
three warm render frames:

1. `worm.seedStraight()` lays the full straight spine behind facing at
   spawn, tail present from frame one. This seed is the real history,
   so the first real update continues from it. Zero synthetic cleanup
   step exists, which removes the wake synthetic spine caveat f-05
   flagged.
2. `worm.update(0)` resolves stations and bends the tube at dt 0 on
   purpose. This exercises the dt guard behind the loading screen,
   same shape as `figure.update(0)` at main line 175.
3. Mesh visible true, `worm.sync(rig.camera.position)` pushes every
   uniform, then `await whenReady(material, "worm beauty material",
   [mesh, false])`.
4. A compile error rejects here, loading stalls with the label in
   console, and the player never meets a first frame compile. Slice 7b
   adds each depth material to this same warmUp. Slice 7c adds the
   prepass material. Each slice extends warmUp in the diff that adds
   its material, zero exceptions.

## NaN spine history guard, exact rules

Root cause one in SNOWFLOW_NOTES: dt 0 into a division made NaN lean,
NaN carve, NaN camera roll, black canvas, live HUD. The worm adds a
second poison path: one NaN history sample smears a 63 m tube across
the camera, and alwaysSelectAsActiveMesh means culling never saves the
frame. Guard rules, all in `worm.update` and `pathHistory`:

- First line: `const safeDt = Number.isFinite(dt) && dt > 0 ?
  Math.min(dt, 0.05) : 0;` Clock adds safeDt. History advance keys on
  travel distance from position delta. Zero division by dt or h
  anywhere in worm code. A dt 0 frame rewrites buffers from current
  state, pushes uniforms through sync, advances nothing.
- Entry finite check before any history write: controller position x,
  position z, and facing must all pass Number.isFinite. On failure the
  mesh hides for that frame, history keeps the last good spine, zero
  writes happen. One bad sample can never enter the ring.
- Delta check: jump length over 4 m in one update reseeds the straight
  spine behind facing and hides the mesh for that frame. Teleports and
  respawns never sweep the tube across the map.
- Station finite assert before upload: every resolved station centre
  and frame vector gets a finite check in the resolve loop. On failure
  the previous buffers stay on the GPU, the mesh hides, and one console
  warning logs with the station index. Upload happens only after the
  full station set passes.
- Frame fallback: right vector length under 0.0001 reuses the last good
  right. Tangent length clamps with a max against 1e-5 before any
  normalise. Shader side, normal length guards with a select to up
  vector, wake vertex style.
- Warm-up runs update(0) deliberately, and the screenshot gate includes
  a freezeTime shot, so the dt 0 path gets proven twice before merge.

## Risks

- NaN spine history: top risk, covered by the guard block above. The
  failure shape is a camera covering tube or a black frame with live
  HUD, identical to the Step 2 era black scene. Any NaN warning in
  console at the gate stops the merge.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common, varying outside Babylon dialect. Banned as
  identifiers in both new WGSL files. The terrain lib already warns
  about this trap and the patch incident in SNOWFLOW_NOTES is the
  proof. Natural worm names walk straight into it: hide patch, spine
  sample, filter pass. Rename on sight: patchTone, station, smoothSweep.
  Grep gate runs before build, one hit blocks merge.
- warmUp omission: a material missing from warmUp compiles inside a
  render frame and risks a freeze or a silent absent worm. The 7a diff
  adds exactly one material and exactly one whenReady call in the same
  commit. Review checks the pair together.
- Stock materials: zero StandardMaterial, zero stock lights. The scene
  carries zero stock lights, so a stock material shades black or
  compiles late, root cause three in SNOWFLOW_NOTES. Any stock material
  in the diff fails review on sight.
- Uniform contract drift: JS list, WGSL declarations, and setters must
  agree name by name. A declared uniform with zero setter risks stale
  or zero values shading the whole animal wrong. Grep across worm.js
  and both WGSL files before build. Spell light names stay out until
  the lockstep slice adds declarations, include, and consumer entry
  together.
- Identity quartet skipped: stale bounds cull the tube at some camera
  angles. Angle dependent vanishing at the gate points here first.
- Seam and normal quality: duplicated seam column needs welded normals
  or a shading stripe runs down the right flank. Node preflight checks
  seam pair positions. The side gate shot checks the stripe.
- Head fold on sharp turns: radius 1.85 m against a turn radius under
  4 m self-intersects. Accept in 7a, judge on the carve gate shot, fix
  with head steering limits in a later slice if the fold reads badly.
- Ground clip: lift keys put the belly under sand on crests and the
  back proud at the rider. Reads as burrowing. Judge on gate shots
  before adding per station terrain clamping.
- Shadow and prepass absence in 7a: the body receives cascade shadow
  and casts none, and TAA reprojection lacks worm depth. Both are
  slice scope, named here so gate shots get judged against the right
  expectation. A black frame in 7a convicts the beauty slice alone,
  since prepass stays untouched.

## Screenshot gate criteria, Anthony Chrome player POV

Preflight, before screenshots: node check script output pasted in the
report with counts 1,477 and 2,832, reserved word grep clean, uniform
grep clean, build clean. Build success alone never passes the gate.

Shots, in order:

1. Title and loading backdrop: loading completes, sand dunes, golden
   ridges, hooded character, worm tube visible, zero black scene.
   Console shows zero WGSL errors, zero whenReady rejection, zero NaN
   warnings. This re-tests the exact frame shape that hid the black
   scene.
2. Spawn rear three quarter: full tube reads, head ring about 15 m
   ahead with dark cap, body under and beside the rider, tail tapering
   into sand behind, ring grooves visible at 1.35 m pitch, stillsuit
   character and footprint track unchanged from the Step 2b plus Step 3
   gate.
3. Ride straight at cruise for 10 seconds: spine bends smooth, tail
   follows ridden history with zero straight line through the path,
   rider station holds under the feet, wake trench and spray still
   draw over the tail, frame rate holds with zero hitch at tube entry.
4. Hard carve turn: body follows the turn, head fold judged, seam
   stripe absent on the flank, shadow receive shading tracks the sun
   side, lean and carve finite in the overlay.
5. Stop and freeze shot: rider halted 3 s, then freezeTime on. Tube
   holds shape, zero collapse, zero smear across screen, scene stays
   lit. This proves the dt 0 guard at the gate that caused the black
   scene.
6. Console close-out: SNOWFLOW.worm readable, history count and station
   values finite, metadata counts match 1,477 and 2,832.

Fail shape: any black frame, NaN warning, missing tube at spawn, or
console WGSL error stops the merge. Revert the 7a commit, keep earlier
steps, diagnose from the failing shot.

## Revert point

Record the green commit hash in the 7a commit message before work
starts. Today that chain runs through Step 4a commit c0f3038 with Step 5
pushing, and the recorded hash at 7a start will be the Step 6 gate
commit. Step 7a lands as its own commit after Step 4a, Step 5, and
Step 6 gates pass. Revert equals git revert of the 7a commit alone:
new worm files, two registry additions, five main.js insertions, zero
edits to earlier systems, so the green base scene returns untouched.
Fast kill inside a gate session: remove the worm.update and worm.sync
lines from main, or call SNOWFLOW.worm.setVisible(false) from console.
Slices 7b and 7c each revert alone the same way, with 7a standing
proven underneath.
