# R8-043 Step 7c: worm depth prepass

Employee 43, topic 7c-worm-prepass. Read only. Zero source files edited.
State found in tree Dec 20 19:25 HKT: 7c code already landed beside 7a
and 7b. `WORM_PREPASS = true` in `src/worm/worm.js`. PROGRESS.md last
line still says 7b pushing, gate pending. So 7c needs a gate decision
plus a correctness audit. This note gives both.

## Teach-back: original mechanism

`src/render/depthPass.js` owns one custom render target, `scenePrepass`.
Full render size. RGBA16F. Nearest sampling. Clear colour
`(9000, 0, 0, 1)`, with `DEPTH_FAR = 9000` past the far plane, so sky
pixels read as empty to every consumer. It joins
`scene.customRenderTargets` at construction in `main.js`, after shadow
cascades and before terrain, so registration order sets the schedule.

Channel r holds linear view depth in metres. Channel g holds a specular
mask, 0 matte and 1 mirror ice. Channels b and a stay spare. Consumers:
TAA reprojection, light shaft occlusion, depth of field circle of
confusion, SSR ray march. Half float error near 0.05 percent of distance
suits every consumer.

Babylon `DepthRenderer` stays unused. CPU geometry disagrees with drawn
geometry across the whole scene: clipmap grid indices, texture skinned
character, spine evaluated wake lattice, growth curve crystals. Each
caster registers the vertex program it truly draws with.
`registerCaster(mesh, material)` does three pushes: render list,
material binding, warm-up list. `warmUp()` runs `whenReady` per
material with its mesh paired by index. The material must declare
`viewProjection`. Babylon binds the jittered camera matrix during the
target render, so depth lines up with beauty colour at subpixel level.

`src/shaders/prepass.fragment.wgsl` is the shared fragment stage. Two
varyings in, `vViewZ` and `vMask`. One write out:
`vec4f(vViewZ, vMask, 0.0, 1.0)`. The wake alone carries a private
fragment stage, since erosion discards texels there. Every solid caster
shares the plain file.

Original caster pattern, from `charPrepass.vertex.wgsl` and
`crystalPrepass.vertex.wgsl`: include the shared placement library,
declare attributes and `viewProjection`, rebuild the world point with
the same function the beauty pass calls, set `vViewZ = clip.w`, set
`vMask`, set `position = clip`. Clip w equals view space z under a
perspective projection, so the varying is exact and costs one
interpolant. Character writes `vMask = 0.0`. Crystal writes `1.0`, the
sole mirror surface. `character.js` `registerPrepass(depth)` builds one
ShaderMaterial per mesh with fragment `prepass`, WGSL language,
`backFaceCulling = false`, texture bound once, then
`depth.registerCaster(mesh, mat)`.

## Audit: worm 7c already in tree, line by line

`src/shaders/wormPrepass.vertex.wgsl`, 17 lines. Includes `snowWorm`.
Attributes `position`, `normal`, `wormData`. Uniforms `viewProjection`,
`wormCount`, `wormTime`. Sampler `wormTex`. Body calls
`wormSkinPoint(wormTex, wormCount, wormData.x, position)`, the same
call in `worm.vertex.wgsl` beauty and `wormDepth.vertex.wgsl` shadow.
Then `vViewZ = clip.w`, `vMask = 0.0`, `position = clip`. Exact match
with the character pattern. Matte mask correct: worm skin is opaque
and rough, SSR gains zero from it.

`src/shaders/registry.js` lines 72 and 141: import plus
`wormPrepassVertexShader` entry, beside the other prepass entries.

`src/worm/worm.js` `registerPrepass(depth)`: early return on the flag,
ShaderMaterial named `wormPrepass`, vertex `wormPrepass`, fragment
`prepass`, attributes `position, normal, wormData`, uniforms
`viewProjection, wormCount, wormTime`, sampler `wormTex`, WGSL,
`backFaceCulling = false`, texture bound, `depth.registerCaster`.
`sync()` sets `wormCount` 96 and `wormTime` on the prepass material
every frame, same values as beauty and depth. `warmUp()` seeds the
spine, uploads, syncs, then `whenReady` on beauty, depth, prepass.

`src/main.js` line 156: `worm.registerPrepass(depthPass)` runs before
`depthPass.warmUp()` near line 188 and before the warm render frames.
Compile coverage doubles up through worm warmUp and depthPass warmUp.
Harmless. Order is safe.

Culling parity holds. Beauty, depth, prepass all set
`backFaceCulling = false`. Mouth funnel and teeth live in the same
mesh, so prepass depth through the mouth opening matches the surface
the beauty pass draws. A culled prepass would write rim depth over the
throat and TAA would smear there. Current setting avoids that.

Verdict: code is correct and complete. Zero new shader logic needed.

## Smallest next diff proposal

Sequencing is the one open call. Tree ships 7a beauty, 7b shadow, 7c
prepass in one bundle while PROGRESS.md records 7b gate pending. Two
clean options, CEO picks one:

Option A, recommended. Keep `WORM_PREPASS = true`. Gate 7b and 7c in
one screenshot set, listed below. Record both slices passed or failed
together in PROGRESS.md. Zero code change. Fastest path to Step 8.

Option B. Isolate slices. One line in `src/worm/worm.js` line 17:
`export const WORM_PREPASS = false;` Gate 7b alone, then flip back to
`true` as the whole 7c commit and gate again. Costs one extra push and
one extra gate round.

Either way, `depthPass.js`, `postChain.js`, TAA, DoF stay untouched.

## Spine NaN guard design, as landed plus gaps

CPU side carries the real guard. WGSL `clamp` and `mix` pass NaN
through with undefined results, so shader clamps alone can never save a
poisoned spine. Current layers in `src/worm/worm.js`:

1. dt guard. `update(dt, cameraPos)`: non-finite or zero dt skips
   integration and still syncs uniforms. Sim dt clamps to
   0.0001 to 0.1. Mirrors the Step 2 NaN lesson in SNOWFLOW_NOTES.md.
2. Input validation. Controller position, facing, speed all pass
   `Number.isFinite` before any history write. Invalid frame parks the
   worm and syncs only.
3. Seed sanitising. `seedSpine()` falls back to facing 0, position 0,
   and controller height when terrain height returns non-finite.
4. Full scan before upload. `_scanFinite()` walks all 1536 floats in
   the 96 by 4 spine texture. One bad value triggers one reseed plus
   rescan. Still bad: mesh hides, one console warn, upload skipped.
   Hidden mesh leaves beauty, shadow, and prepass together, since the
   render target respects `isVisible`. A poisoned spine can never
   reach the prepass target, so TAA and DoF keep clean depth.
5. Teleport guard. Head distance past 400 m reseeds beside the player.

Shader side guards range and degenerate axes in `lib/worm.wgsl`:
column clamp 0 to 95, denominator `max(wormCount - 1.0, 1.0)`,
`wormSafeAxis` length floor 1e-7 with axis fallbacks, radius scale
clamp 0.05 to 2.0, local z clamp -6.0 to 0.5. These stop zero length
normalisation. They assume finite texture input, which layer 4
guarantees.

Two small gaps worth a later hardening line, neither blocks the gate:

- `_head` takes seed values before the scan. A NaN head makes the
  teleport comparison false forever. Fix when convenient: after a
  failed scan, also reset `_head` to controller position or zero.
- `wormTime` sits declared and set in depth and prepass shaders while
  `wormSkinPoint` ignores time today. Invariant for Step 8 and beyond:
  any time undulation enters `wormSkinPoint` itself, so beauty, shadow,
  prepass move together. A beauty only offset would split depth from
  colour and ghost at every edge.

## Gate screenshot needed

Player POV in Anthony Chrome on the live link, after click:

1. Spawn view. Parked 63 m worm beside spawn, head ahead and to the
   side. Body, mouth, teeth, ring grooves visible. Character and
   trench in frame. Zero black canvas, boot bar completes.
2. Pan sequence, three frames near one second apart, camera sweeping
   across the worm. Edges stay crisp. Zero ghost trail, zero double
   edge on the head. This frame set proves TAA reads worm depth.
3. Sun side frame. Shafts stop at the body. Zero beam through the
   silhouette. Shadow falls on sand from the same body.
4. Close pass near the head, mouth interior in view. Throat depth
   reads solid, zero smear inside the funnel, character stays sharp.
5. Far frame, worm past roughly 130 m if reachable, else longest view
   available. Worm softens with far ridges at the same rate. Zero
   pasted decal look. This proves DoF reads worm depth.
6. Cast Surge and Blow near the worm. Amber light wraps the body,
   depth behaviour unchanged, zero halo ring at the sand line.

Pass means all six hold plus frame feel matches the 4a, 5, 6 gate.

## Risks

- Bundle risk. 7a, 7b, 7c land together, so a gate failure needs
  bisection by flag: `WORM_SHADOW` and `WORM_PREPASS` toggles in
  `worm.js` lines 16 and 17 isolate each slice in one line each.
- Warm-up risk stays low. Prepass material compiles behind the loading
  screen through two paths. A compile failure would stall boot, which
  frame 1 catches at once.
- Reserved WGSL words: none used. Identifiers are `world`, `clip`,
  `vViewZ`, `vMask`, all proven in original casters.
- Cost: one extra draw of a 28 by 180 loft plus mouth and teeth into a
  full size target. Small beside terrain and wake. Watch frame feel in
  frame 6 only.
- Half float depth at long range: error near 15 cm at 300 m, same
  budget every original caster accepts.

## Revert point

Fast disable, one line: `WORM_PREPASS = false` in `src/worm/worm.js`.
Worm leaves the prepass, beauty and shadow keep running, exact 7b
behaviour returns. Full revert: remove `wormPrepass.vertex.wgsl`, the
two registry lines, `registerPrepass` plus its sync and warmUp lines in
`worm.js`, and the `main.js` line 156 call. `depthPass.js` and
`postChain.js` never changed, so downstream needs zero unwinding.
Last green before worm work: Step 6 commit 5040c4a, gate passed
Dec 20 19:19 to 19:22 HKT, with 4b scarf commit eda2679 after it.
