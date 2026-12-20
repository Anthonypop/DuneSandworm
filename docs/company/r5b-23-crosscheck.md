# R5B-23 Cross-check: worm geometry r5-06 vs Tripo held r5-23

Employee 23, reassigned. Scope: read-only cross-check of
`r5-06-worm-geometry.md` against the Tripo hold in `r5-23-tripo.md`, the
current tree (`src/worm/worm.js`, `src/worm/wormGeometry.js`, the four worm
shaders, `src/shaders/registry.js`, `src/render/shadows.js`,
`src/render/depthPass.js`, `src/main.js`, `package.json`, `.gitignore`), and
the held GLB headers in `public/models/`. Only this note was written. No
generations, no Tripo calls, no code edits.

## Verdict

Compatible, and the hold stands. The r5-06 Step 7 plan builds the rideable
worm as one procedural mesh and needs nothing from Tripo. The r5-23 hold
keeps the two GLBs as a possible title hero behind licence, delivery, and
integration gates. Neither note blocks the other, and Step 7 opens none of
the three Tripo doors.

The risk sits in one place: copying the procedural worm pattern onto the
hero statues line for line. The worm pattern assumes world-space positions,
custom attributes, and an identity transform. The GLBs carry local-space
positions, standard attributes only, and need placement scale and rotation.
Sections below separate what transfers cleanly from what needs its own
answer at hero time.

## Agreements verified in the current tree

- Rideable worm stays procedural. `COMPANY.md` lines 10 and 17 say the same,
  and the GLB headers confirm the reason: zero animations and zero skins in
  both files. A statue cannot undulate, breach, or carry the rider station
  logic in `worm.js`.
- Held files unchanged. `public/models/worm.glb` is 479,228 bytes, sha256
  `ba4300378e1dba505000be860971a7858830f0fac9dff3e88d7607e9d52926d1`.
  `public/models/rider.glb` is 692,608 bytes, sha256
  `3d3f4717a1863a815e711be8e719a142e1a7b2ba44559eef089688e61acdea1d`.
  Both match r5-23 exactly.
- Zero render impact today. Search across `src/`, `index.html`,
  `package.json`, and `vite.config.js` for `SceneLoader`, `ImportMesh`,
  glTF references, `@babylonjs/loaders`, `worm.glb`, `rider.glb`, and
  `/models/` returns zero hits. `package.json` lists `@babylonjs/core` and
  `@babylonjs/materials` at `^9.18.0` only. `.gitignore` still excludes
  `public/models/` under the Tripo comment. The black-scene verdict in
  r5-23 holds against the tree as it stands.
- Registry pattern matches both notes. The game registry is 154 lines, the
  pristine registry is 146, and the diff is exactly the worm addition:
  4 `?raw` imports plus 4 `SHADERS` entries (`wormVertexShader`,
  `wormPixelShader`, `wormDepthVertexShader`, `wormPrepassVertexShader`).
  A hero addition mirroring that diff, as r5-23 proposes, fits the pattern
  r5-06 ranks first by blast radius.
- Material contract shape matches. The worm material in `worm.js` declares
  attributes `position, normal, uv, aux, wormData`, the full uniform list
  including `wormTime`, samplers `skyLUT` plus `cascade0..2`, and
  `backFaceCulling = false`. Main sets `renderingGroupId = 1`, calls
  `registerShadowCaster()` and `registerPrepass(depthPass)`, and awaits
  `worm.warmUp()` behind the loading screen. Every r5-06 registration claim
  checks out, including `wormTime` set per frame in the uniform push.
- Spell lights stay out of both. Main registers terrain, body, cloth, wake,
  and spray as spell consumers. The worm fragment declares no spell light
  uniforms, and the hero fragment proposed in r5-23 includes shading, shadow
  lookup, and atmosphere only. Adding either mesh to `addConsumers` without
  the declarations would break the uniform contract, exactly as r5-06 warns.
- Black failures stay separate. r5-06 ranks boot stall, camera-covering NaN
  geometry, and prepass poison for the whole-scene black frame. r5-23 adds
  the future case: stock PBR on the statues renders black statues on a
  working scene, because main sets `scene.ambientColor` to black and the
  scene carries no stock lights. Two different failures, two different
  fixes, and debugging should keep them apart.

## Where the worm pattern stops transferring to the hero

1. Attributes. GLB primitive attributes are `POSITION`, `NORMAL`, and
   `TEXCOORD_0` only, verified from both file headers. The worm shader
   requires `aux` (material slot plus baked occlusion) and `wormData`
   (spineT, arc, angle, radius) on top of position, normal, and uv. The hero
   cannot reuse the worm material or vertex shader. It needs the separate
   hero material r5-23 prices, sampling the JPEG base colour texture where
   the worm fragment generates everything procedurally from uv and aux.
2. Transform. Worm positions arrive in world space from the CPU spine bend,
   so `worm.vertex.wgsl`, `wormDepth.vertex.wgsl`, and
   `wormPrepass.vertex.wgsl` apply only `viewProjection` or
   `lightViewProjection`. GLB positions are local, height normalised to
   about 1.0 with base at y 0. Every hero vertex program needs a model
   transform as well, in beauty, depth, and prepass alike, or the shadow
   and prepass draw a statue at the origin while the beauty pass draws it
   on the dune. That is the r5-06 shared-surface rule applied to a mesh
   with a real transform. No shader in the tree declares a model matrix
   uniform today, so the Babylon binding name for it is an open check at
   hero time, with a screenshot gate on the cast shadow.
3. Identity quartet. `alwaysSelectAsActiveMesh`, `isPickable = false`,
   `freezeWorldMatrix`, and `doNotSyncBoundingInfo` are correct for the
   worm because its world matrix is identity forever and its CPU bounding
   box is a lie. The hero has a true bounding box and a placement transform.
   Copying the quartet before placement freezes the wrong matrix and kills
   correct culling. Hero order: place, scale, rotate, then freeze if the
   statue never moves, with bounding info left honest.
4. Normals under scale. Worm normals arrive world-space and ready. Hero
   normals need the model rotation, and non-uniform staging scale would
   need an inverse-transpose normal transform. Uniform scale avoids the
   extra matrix. Staging should pick uniform scale per statue unless the
   hero shader grows the normal matrix on purpose.
5. Back face culling. The worm sets `backFaceCulling = false` on beauty,
   depth, and prepass because the throat and teeth are seen from inside the
   tube. The statues are closed exterior meshes as far as preview checks
   showed. Culling on is the cheaper default for the hero, and whichever
   choice wins, beauty, depth, and prepass must share it so silhouettes
   agree across passes.
6. Proportions. Worm GLB bounds are about 0.333 wide, 1.0 high, 0.988 deep.
   Height and length are near equal in the statue. The procedural worm
   spans 15 m of head lead plus 48 m of tail at a 1.2 m rider station
   radius. No single scale makes the statue match the rideable worm in both
   length and height. Title staging scale is an artistic choice, and
   r5-23 already requires keeping hero and procedural worm out of the same
   frame. This cross-check adds the numeric reason.
7. Second worm mesh. r5-06 puts a second worm mesh explicitly out of
   Step 7, and `wormGeometry.js` still has no importer, so the live builder
   inside `worm.js` is the one builder today. The Tripo worm would be a
   third worm representation. Title-only placement behind its own flag,
   hidden at ride start, keeps that count from becoming drift. The
   `showCharacter` toggle in main drives figure and worm together; the hero
   needs its own visibility control, separate from that toggle.

## Registration wording to tighten before hero work

- Shadow and prepass registration differ in shape. Shadow casting goes
  through `shadows.registerCaster(mesh, makeMaterial, cascades)` with one
  material per cascade, each holding its own `lightViewProjection` and a
  cascade define. Prepass goes through `depth.registerCaster(mesh, material)`
  with one material declaring `viewProjection`. r5-23 names `registerCaster`
  for both, which is true and still easy to misread as one call shape. The
  hero module should mirror `Sandworm.registerShadowCaster` and
  `Sandworm.registerPrepass` as two separate methods.
- Cascade count for the hero is a staging decision. The worm casts into
  2 cascades by default in `registerShadowCaster`. A title statue framed
  near spawn sits inside the near cascades, so 2 is a sane start, judged by
  the staging screenshot rather than copied blind.
- Late registration skips the boot warm-up. Main awaits `depthPass.warmUp()`
  and each module warm-up behind the loading screen. A hero loaded lazily
  after boot, per r5-23 condition 4, registers casters after those awaits
  have run. Its beauty, depth, and prepass pipelines then compile on first
  use unless the hero module warms its own materials. Warm-up belongs
  inside the hero load path, off the boot critical path, with load failure
  leaving the title usable. That placement also keeps a hero WGSL error
  from becoming the r5-06 boot stall, where an awaited `whenReady` polls
  25 s and the render loop never starts.

## Stale numbers in r5-06, conclusion unaffected

- Body length. r5-06 calls the worm a 42 m tube in three places, matching
  the comment in `shadows.js`. Current constants give 15 m head lead plus
  48 m tail, a 63 m station span. Two cascades reaching the 105 m split
  cover it with more need, not less, so the slice C call stands.
- Cascade splits. r5-06 quotes character splits 26/95/330 m from the
  pristine pattern. Current `SPLITS` in `shadows.js` is [30, 105, 330].
  Slice C reasoning should quote 30 and 105 for this tree.
- Displacement mismatch. r5-06 puts the depth and prepass mismatch at about
  4 cm typical at the head ring. The worm vertex shader comment puts peak
  displacement at about 8 cm at the head ring and about 4 cm along the
  rider section. Still inside shadow bias and prepass tolerance at ride
  distance, so the accepted mismatch stands with the larger number.

## Sequencing, one line each

1. Step 7 procedural worm proceeds on r5-06 slices A to E. Tripo stays held.
2. Licence note, delivery route, and a rendering scene gate any hero work,
   in the r5-23 order.
3. Hero integration, when gates pass, follows the registry diff pattern and
   the transfer limits above: own material, model transform in all three
   vertex programs, honest bounding, own warm-up, own visibility flag.
4. Any gate fails, the pair stays in `public/models/`, hashed and ready,
   and the procedural title stands.

## Checks run

- Read `r5-06-worm-geometry.md` and `r5-23-tripo.md` in full.
- Re-measured both GLBs: sizes and sha256 hashes match r5-23. Parsed GLB
  JSON headers read-only: glTF 2.0, 1 mesh, 1 node, 1 material, 1 JPEG
  texture each, zero animations, zero skins, attributes `POSITION`,
  `NORMAL`, `TEXCOORD_0`, 22,567 worm triangles and 22,268 rider triangles,
  required extensions `KHR_mesh_quantization` and
  `EXT_meshopt_compression`, position bounds as quoted above.
- Searched `src/`, `index.html`, `package.json`, and `vite.config.js` for
  loader and model references. Zero hits.
- Read worm material, shadow, prepass, and warm-up code in `worm.js`, the
  four worm shaders, `shadows.js` registration and splits, `depthPass.js`
  registration and warm-up, and the main boot order.
- Diffed the game shader registry against the pristine registry. Worm
  addition only, 4 imports plus 4 entries.
- Confirmed `wormGeometry.js` has no importer; references are comments in
  `worm.js` and the worm shaders.
- No GPU compile or screenshot proof: VM has no WebGPU adapter. Gates above
  are written for Anthony desktop Chrome, per standing screenshot rules.
