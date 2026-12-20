# R8-049 Step 7c: worm depth prepass

State at read time: PROGRESS.md says 7a commit 62bbbad and 7b commit
4a49a5f pushed, 7c pushing, gate pending. The tree already holds the
7c draft. This note audits that draft against the original Snow Flow
prepass and names the one small hardening line still worth adding.

## Teach-back: original mechanism

- `src/render/depthPass.js` owns one RGBA16F target, cleared to
  `DEPTH_FAR = 9000`, nearest sampling, clamp wrap. Channel r holds
  linear view depth in metres. Channel g holds a specular mask.
  Channels b and a stay spare.
- `registerCaster(mesh, material)` is the whole contract. It pushes
  the mesh to `rtt.renderList`, binds the material through
  `setMaterialForRendering`, and stores the material for warm-up.
- `warmUp()` awaits `whenReady` for each stored material, paired
  with `renderList[i]`. Registration before `depthPass.warmUp()` in
  `main.js` earns compile cover behind the loading screen.
- `src/shaders/prepass.fragment.wgsl` is shared by every caster with
  zero discard logic. It writes `vec4f(vViewZ, vMask, 0.0, 1.0)`.
  The wake keeps a private fragment stage because erosion discards
  texels there. The worm discards nothing, so the shared fragment
  stage is the right pick.
- Each caster vertex shader repeats its beauty placement exactly.
  Char calls `skinPoint`, cloth calls `sampleCloth`, crystal calls
  `crystalPoint`, wake calls `wakePoint`, terrain repeats clipmap
  placement plus fine layer plus deformation. Then `clip.w` becomes
  `vViewZ`, since clip w equals view z under perspective.
- `vMask` values: char 0.0, cloth 0.0, wake 0.0, crystal 1.0,
  terrain writes its ice channel. SSR in `post/ssr.fragment.wgsl`
  runs only where `g.g >= 0.02`. Crystal stays the sole mirror.
  Worm hide is matte, so `vMask = 0.0` keeps SSR off the hide.
- Consumers: TAA reprojects through depth, DoF takes circle of
  confusion from depth, shafts test occlusion along depth, SSR
  marches depth behind the mask gate. A worm missing from this map
  reads as sky at 9000 m. Post effects then smear, blur, and light
  through the body. 7c fixes that class of bug.
- `main.js` order matters. `DepthPass` is created after shadows and
  before terrain. Casters register during construction. Warm-up runs
  per system, then `depthPass.warmUp()`, then post passes, then
  three real frames. The current tree follows this order with
  `worm.registerPrepass(depthPass)` at line 156 and
  `await worm.warmUp()` at line 184, ahead of `depthPass.warmUp()`
  at line 189.

## Audit of the 7c draft in tree

- `src/shaders/wormPrepass.vertex.wgsl` mirrors char and crystal
  shape: include `snowWorm`, attributes `position`, `normal`,
  `wormData`, uniforms `viewProjection`, `wormCount`, `wormTime`,
  sampler `wormTex`, varyings `vViewZ` and `vMask`. It calls the
  same `wormSkinPoint` with the same inputs as beauty
  `worm.vertex.wgsl` and shadow `wormDepth.vertex.wgsl`. Placement
  parity holds across all three passes.
- `src/worm/worm.js` `registerPrepass(depth)` builds material
  `wormPrepass` with vertex `wormPrepass` and fragment `prepass`,
  `backFaceCulling = false` matching beauty, texture bound once,
  then `depth.registerCaster(this.mesh, mat)`.
- `sync()` sets `wormCount = 96` and `wormTime` on the prepass
  material every frame, including the bad-dt early return path.
- `warmUp()` seeds the spine, uploads, syncs, then awaits
  `whenReady` on beauty, depth, and prepass materials.
  `depthPass.warmUp()` covers the prepass material a second time.
  Double cover matches the house pattern.
- `src/shaders/registry.js` carries `wormPrepassVert` import plus
  `wormPrepassVertexShader` entry, beside the other prepass lines.
- Zero changes to `depthPass.js`, `postChain.js`, or post shaders.
  Correct scope for one slice.

## Exact smallest next diff

Ship the draft as the 7c commit, plus one guard line in
`src/shaders/lib/worm.wgsl`, function `wormSafeAxis`:

```wgsl
if (!(l >= 1e-7)) { return fallback; }
```

This replaces `if (l < 1e-7) { return fallback; }`. Same threshold,
same fallback values: right `(1,0,0)`, up `(0,1,0)`, fwd `(0,0,1)`.
The new test also catches NaN length, since every NaN comparison
returns false and the negation returns true. The old test lets a
NaN axis through into division. One line, shared by beauty, shadow,
and prepass, so all three passes gain the same guard at once.

Keep the unused `normal` attribute declaration. Geometry supplies
normals, the shadow shader declares the same attribute, and removal
buys nothing while risking a pipeline attribute mismatch.

## Spine NaN guard design

Layers, in order of strength:

1. CPU scan before upload. `_scanFinite()` walks all 96 x 4 x 4
   spine floats. `_upload()` reseeds once on a bad value, then
   hides the mesh and warns once if still bad. Bad data never
   reaches the texture. The texture keeps its last finite upload.
2. Seed inputs checked. `seedSpine()` reads facing and position
   only when finite, falls back to facing `(0,1)` and position
   `(0,0)`, and replaces a non-finite terrain height with the
   character height or 0. Radius `2.6 * (1 - t * 0.75)` stays
   finite for t in 0 to 1.
3. dt guard. `update()` skips integration on non-finite or
   non-positive dt and still syncs uniforms. Sim dt clamps to
   0.0001 to 0.1. This matches the SNOWFLOW_NOTES dt rule from the
   black-scene root cause.
4. Teleport guard. A jump past 400 m reseeds the spine instead of
   stretching history across the map.
5. GPU guards in `wormSkinPoint`. Denominator
   `max(wormCount - 1.0, 1.0)`, spine t clamped 0 to 1, column
   clamped 0 to 95, scale clamped 0.05 to 2.0, local z clamped
   -6.0 to 0.5, axis length floor 1e-7 with fallback axes. Add the
   NaN-catching axis test from the diff section above.
6. Warm-up seeds before first frame. `warmUp()` calls
   `seedSpine()` and `_upload()` before any `whenReady`, so the
   three warm-up frames in `main.js` rasterise finite triangles.
   Even a zeroed texture stays finite: centre at origin, fallback
   axes, scale clamped to 0.05.

Residual hole, named plainly: a NaN centre in the texture would
still project to NaN clip. Layer 1 closes that path on CPU, since
upload refuses bad data. GPU centre repair would teleport the worm
to origin inside post effects, a worse failure than a hidden mesh.
Leave centre repair out.

## Gate screenshot needed

Anthony Chrome, player POV, live link, after 7c push:

1. Boot completes, title shows, click plus W moves the character.
   Zero black scene, zero console WGSL errors.
2. Spawn view with worm head and body against dune and sky. Edge
   stays clean while the camera moves: zero halo, zero smear
   trail, zero double edge from TAA.
3. Carve past the body and look back along it. Shadow from 7b
   still lands on sand, body still occludes terrain behind it.
4. Close pass beside the head. DoF blur treats the worm at its
   real distance, matching the 7b frame at the same spot.
5. Cast Shards near the worm. Hide shows zero mirror reflection,
   proving `vMask = 0.0`. Crystal ice still reflects.
6. Beauty frame matches the 7b gate frame. 7c changes post edges
   only. Any colour or shape shift means placement drift.

## Risks

- NaN depth pixel poisons TAA history and DoF gather around it.
  Guard layers above cover CPU, dt, and GPU axis paths.
- Reserved WGSL words: `wormPrepass`, `wormSkinPoint`, `wormTex`,
  `wormCount`, `wormTime`, `vViewZ`, `vMask` all clear the banned
  list in SNOWFLOW_NOTES. A reserved word would fail compile and
  hang boot at warm-up, loud and safe.
- Mask slip above 0.02 invites SSR marching on the hide. Value is
  hard-coded 0.0 in the vertex shader. Gate shot 5 proves it.
- `wormTime` is declared and set, yet unused in placement today.
  Harmless now. Step 8 riding must update beauty, shadow, and
  prepass placement together when time starts moving the spine.
- Double registration would drift the `materials[i]` pairing in
  `depthPass.warmUp()`. `registerPrepass` runs once in `main.js`.
  Keep it that way.

## Revert point

Last green before 7c: Step 7b commit 4a49a5f. Full revert is
`git revert` of the single 7c commit, covering
`wormPrepass.vertex.wgsl`, registry lines, `registerPrepass`, sync
lines, and the `main.js` registration line. Soft kill switch for a
fast test: set `WORM_PREPASS = false` in `src/worm/worm.js`.
`registerPrepass` returns early, sync and warm-up already guard a
null prepass material, and 7a beauty plus 7b shadow keep running.

Top recommendation: ship the draft with the one-line NaN axis
guard, then gate on edge cleanliness plus the Shards mask shot.
