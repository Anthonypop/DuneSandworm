# R7-056 Step 7c Worm Depth Prepass: performance cost estimate

Role: performance cost estimator. Slice: Step 7c, registering the worm
with the camera-space depth prepass after 7a beauty and 7b shadow land.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/render/depthPass.js,
src/main.js boot and frame order, character, wake and crystal prepass
registration, all six prepass vertex shaders, prepass and wakePrepass
fragment shaders, lib/postCommon.wgsl, post TAA, DoF, shafts and SSR
fragment shaders, README performance table, r7-031 worm beauty contract
(63 m tube, 240 length segments, 28 radial segments, peak radius
2.65 m, under 20k triangles, spine texture wormTex, shared lib/worm.wgsl
include snowWorm). No worm code exists in src yet, so every number below
keys off the r7-031 contract and must be rechecked against the landed
7a geometry counts before the 7c commit.

## Verdict

Ship 7c as one additive commit: one new vertex shader, one registry
entry, one registerPrepass method on the worm module, two uniform
setters in the existing sync path, one warmUp line, one wiring line in
main.js. Estimated steady cost: 0.01 to 0.03 ms per frame at typical
screen coverage, 0.05 to 0.10 ms in the worst close-breach framing,
against a measured 3.22 ms GPU frame and 7.9 ms of headroom to a
90 FPS budget (README, 2560x1440, RTX 5070 Ti). That is under 1
percent typical and under 3 percent worst case. The cost of skipping
7c is larger than the cost of shipping it: TAA ghosting on the largest
moving object in the frame, full-strength DoF blur on sky-backed worm
pixels, and light shafts shining through the body.

## Teach-back: original depth prepass

### The pass itself, src/render/depthPass.js

- DepthPass owns one RenderTargetTexture named scenePrepass, full
  render resolution, RGBA16F, nearest sampling, clamp wrap, depth
  buffer attached, refresh every frame, cleared to
  (DEPTH_FAR 9000, 0, 0, 1). Nearest sampling is deliberate: a bilinear
  tap across a silhouette returns a depth belonging to neither surface
  and halos every edge.
- Channels: r is linear view depth in metres, carried as the
  clip-space w varying, exact for a perspective projection. g is a
  specular mask, 0 matte, 1 mirror ice, read only by SSR. b and a are
  spare. Half float gives 0.05 percent relative precision, five
  millimetres at ten metres, and halves bandwidth on a target written
  once and read a dozen times.
- Babylon DepthRenderer is unusable here because no caster has CPU
  geometry matching its drawn shape. Terrain vertices are clipmap grid
  indices, the character skins from a transform texture, the wake is a
  lattice evaluated from a spine, crystals grow from a curve. Each
  caster therefore registers the vertex program it is actually drawn
  with. The worm is the same case: a loft skinned from wormTex in the
  vertex shader. A generic depth pass would rasterise the unskinned
  local-space tube.
- registerCaster(mesh, material) is the whole contract: push the mesh
  onto rtt.renderList, setMaterialForRendering, record the material
  for warmUp and dispose. The material must declare viewProjection;
  Babylon binds the active camera matrix, which during this target
  render is the jittered projection the beauty pass uses, so depth and
  colour agree to the subpixel.
- Scheduling is construction order. main.js creates ShadowSystem,
  then DepthPass, then terrain, figure, wake, spells, registering
  each caster as it is built, then PostChain. Custom render targets
  render in registration order inside scene.render, after every
  uniform sync in the frame loop. post.update runs before
  scene.render, writes Halton jitter into the projection and freezes
  it, so prepass and beauty share one jittered matrix.
- depthPass.warmUp loops every registered material through whenReady
  with its mesh, behind the loading screen, after each system warmUp.
  Registration before that call is therefore sufficient for compile
  coverage; each system also warms its own prepass material inside its
  own warmUp, belt and braces.

### The casters, character, wake, spells, terrain

- Terrain: makePrepassMaterial, vertex terrainPrepass, shared
  fragment prepass. The vertex shader repeats clipmap placement, fine
  layer and band-limited deformation from the same includes as the
  beauty pass, and writes the ice channel into vMask. This is the
  expensive caster: the clipmap is most of the roughly 353k scene
  triangles.
- Character: registerPrepass builds two ShaderMaterials, charPrepass
  for the body (attributes position, boneIdx, boneWt) and clothPrepass
  for the garments (position only, plus panelParams array uniform).
  Both include snowCharSkin, call the same skinPoint and sampleCloth
  the beauty pass calls, write vViewZ from clip w, vMask 0, shared
  prepass fragment, backFaceCulling false, charTex bound once.
  Fur stays out: a 22-shell alpha-tested pass buying a fractionally
  fuzzier occlusion edge. Precedent for excluding expensive detail
  whose depth contribution is invisible.
- Wake: registerPrepass, vertex wakePrepass, own fragment wakePrepass
  because it discards. Uniforms viewProjection, wakeCount, wakeCols,
  wakeRows, wakeTime; sampler wakeTex; wakeCols and wakeRows set once
  at construction, wakeCount and wakeTime pushed every frame in
  _pushUniforms beside the shadow depth materials. The fragment runs
  the same wakeEroded discard as the beauty pass, so a half-eroded
  wall occludes as powder. Reason given in code: largest moving
  object in frame, TAA needs its depth, and a two-metre wall ought to
  occlude the trench beside it. The worm inherits both reasons at
  larger scale. Wake lattice is 128 by 18 by two sides, roughly 8.6k
  triangles, already paid every frame.
- Spells: SpellSystem.registerPrepass forwards to crystals only.
  crystalPrepass calls crystalPoint from snowCrystal, writes vMask
  1.0, the sole non-zero mask writer besides terrain ice, because ice
  is the only mirror and SSR early-outs on the mask. The water body
  stays out: translucent and refractive, a depth for it would tell
  every consumer the surface behind it is absent. Spray and sky stay
  out for the same family of reasons. Exclusion is a designed
  feature, and the worm earns inclusion by being opaque, solid and
  huge.
- Shared fragment prepass is four lines of substance: write
  vec4f(vViewZ, vMask, 0.0, 1.0). Any caster with nothing to discard
  reuses it. The worm hide, lip, mouth and teeth are opaque with no
  erosion term in the r7-031 plan, so the worm reuses it too and
  needs zero new fragment code.

### Consumers: TAA, DoF, shafts, SSR

- TAA (taa.fragment.wgsl): depth-based reprojection, no motion
  vectors. It reads z, removes jitterNdc, reconstructs view and world
  position, projects through prevViewProj, fetches history with a
  five-tap Catmull-Rom, clips to the neighbourhood. The header
  comment states the trade: static world geometry reprojects through
  camera motion, small fast high-contrast movers get history rejected
  by the clip. Without worm depth, worm pixels reproject through the
  terrain or sky behind the body, so history lands on the wrong
  surface across the whole silhouette and the clip fights a smear
  every frame, worst during a breach. With worm depth, a parked worm
  accumulates cleanly and ring groove detail resolves the way snow
  glints do; a moving worm gets correct parallax for the body and
  clip rejection only at the moving edge.
- DoF (dof.fragment.wgsl): cocOf reads z. Background returns coc 1.0,
  full blur. Far ramp runs 130 m to 620 m absolute. Near ramp keys
  off focusDist, which main.js feeds from rig.distance, the spring
  arm length, roughly six metres. Gather weights each tap by its own
  coc, so blurred background stays off sharp foreground. Without worm
  depth, sky-backed worm pixels take coc 1.0 and the body blurs at
  full strength against the sky while terrain-backed pixels take the
  terrain coc, a visible split across one animal. With worm depth, a
  near breach head picks up near coc honestly, a distant parked worm
  stays sharp until the 130 m ramp, and mouth interior depth keeps
  background taps out of the throat.
- Shafts (shafts.fragment.wgsl): occlusion is isBackground(z) along
  the ray to the sun, z over POST_FAR half means sky. Without worm
  depth the body reads as sky and beams pass through it. With depth
  the worm occludes beams like the wake wall does.
- SSR (ssr.fragment.wgsl): gated on mask g at or over 0.02 plus a
  real depth. Worm vMask 0 keeps SSR at one fetch and a branch on
  worm pixels, zero added reflection cost. Worm depth still serves
  the SSR ray march as occluder geometry when ice sits near the body,
  a free correctness gain.
- postCommon.wgsl holds the coordinate agreement and POST_FAR 9000
  matching DEPTH_FAR. 7c touches neither.

## Cost estimate

Assumptions from r7-031: body grid 241 by 28, body triangles
240 x 28 x 2 = 13,440, mouth, lip and teeth bring the total under
20k triangles, roughly 7k to 10k indexed vertices, one mesh, one draw.

Vertex cost. wormSkinPoint reads the spine texture: Catmull-Rom over
four stations plus frame rows, order ten textureLoad calls per vertex
even with generous counting. 10k vertices x 10 loads = 100k loads,
against a terrain prepass vertex stage doing bicubic height sampling
across the clipmap. Vertex cost rounds to under 0.01 ms. Context: the
whole character, skeleton, cloth, fur and spray, measures under
0.02 ms in the README table, and the worm vertex stage is simpler
than cloth reconstruction. Note the worm skinning then runs four
times per frame in total: beauty, two shadow cascades from 7b, and
this prepass. The sum stays small because the vertex count is small.

Fragment and bandwidth cost. The fragment stage writes one vec4 and
nothing else. Cost is coverage times bytes: RGBA16F colour 8 bytes
plus depth 4 bytes per covered pixel at 2560x1440 = 3.69M pixels.

- Parked worm, roughly 5 percent coverage: 184k fragments, 2.2 MB
  written, about 0.01 ms at a conservative 200 GB/s effective rate.
- Close breach framing, roughly 40 percent coverage: 1.47M
  fragments, 17.7 MB, about 0.09 ms at the same conservative rate.
  The RTX 5070 Ti in the README measurement sustains far more than
  200 GB/s, so real cost lands lower; 0.05 ms is the honest planning
  number for this framing.
- Absurd bound, worm covering every pixel: 44 MB, 0.22 ms at
  200 GB/s. Even this stays inside the 7.9 ms headroom many times
  over.
- backFaceCulling false, matching every other caster, rasterises the
  far side of the tube and the mouth interior. Depth testing rejects
  most far-side fragments after rasterisation. Budget coverage at up
  to 2x the silhouette in the worst mouth-facing framing; the 40
  percent line already absorbs that.

Draw and CPU cost. One extra draw call, 15 to 19 becoming 16 to 20.
Per-frame CPU: two setFloat calls in worm sync, wormCount and
wormTime, mirroring wake _pushUniforms. Zero allocation, following
the house rule. viewProjection is bound by Babylon. Registration is
three array pushes at boot.

Memory cost. Zero new render targets. The prepass target, its depth
buffer and every consumer already exist. New VRAM is one shader
module, kilobytes.

One-time cost. Pipeline compile inside warmUp, behind the loading
screen. The crystal warmUp comment records the counterfactual: hiding
the mesh moved pipeline creation to first cast and measured 156 ms.
7c pays compile at boot or pays a hitch at first breach. Boot wins.

Budget guard for later slices: if worm geometry grows past roughly
40k triangles, or a second worm appears, re-run this estimate before
registering. At r7-031 size the prepass is noise; the beauty fragment
stage and the two shadow cascades are where worm cost actually lives.

Options considered and rejected on cost grounds:

- Skip 7c, save roughly 0.02 ms typical. Pays TAA smear, DoF split
  blur and shaft leak on the hero object. Rejected.
- Reduced-segment proxy tube for the prepass. Saves under 0.01 ms of
  vertex work, introduces silhouette mismatch against the beauty
  pass, which TAA and DoF read as halo at every edge. The terrain
  prepass header names this exact failure. Rejected.
- Split teeth and mouth interior into a second mesh excluded from
  the prepass, fur-style. Saves a few thousand triangles, costs an
  extra draw call in beauty and shadow, and leaves the mouth reading
  as background depth, so DoF and shafts treat the throat as sky.
  Fur exclusion worked because the hood already occluded that rim;
  nothing occludes the mouth opening. Rejected.
- Specular mask on wet hide, vMask above 0. Wakes SSR on every worm
  pixel, a ray march per fragment across up to 40 percent of the
  screen, for reflections the hide material never asked for. vMask
  stays 0. Rejected for 7c; revisit only with a measured SSR budget.

## Exact proposed diff

Dependency: 7a lands lib/worm.wgsl with include name snowWorm and a
wormSkinPoint function, plus src/worm/worm.js with mesh, dataTex,
sync and warmUp. If the landed wormSkinPoint signature differs from
the sketch below, adapt the one call site and nothing else. 7b lands
first so a black frame in 7c isolates the prepass.

1. New file src/shaders/wormPrepass.vertex.wgsl, modelled on
   charPrepass and crystalPrepass:

```wgsl
// Depth-prepass vertex shader for the worm. Same wormSkinPoint as the
// beauty pass and the shadow pass, from the same include, so the depth
// the post chain reads is the surface on screen.

#include<snowWorm>

attribute position: vec3f;
attribute wormData: vec4f;

uniform viewProjection: mat4x4f;
uniform wormCount: f32;
uniform wormTime: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormSkinPoint(
        wormTex, vertexInputs.position, vertexInputs.wormData,
        uniforms.wormCount, uniforms.wormTime
    );
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
```

   Attribute list drops normal, which r7-031 included in the prepass
   contract. Skinning position needs position and wormData; normal
   rotation belongs to the beauty pass. Dropping it saves a 12-byte
   vertex fetch per vertex and one attribute binding. If 7a defines
   wormSkinPoint taking normal as well, keep the r7-031 list instead
   and accept the trivial fetch.

2. src/shaders/registry.js: one import, wormPrepassVert from
   ./wormPrepass.vertex.wgsl?raw, and one SHADERS entry,
   wormPrepassVertexShader: wormPrepassVert, beside
   crystalPrepassVertexShader. Fragment reuses prepassPixelShader.

3. src/worm/worm.js: registerPrepass(depth) mirroring
   crystals.registerPrepass line for line. ShaderMaterial named
   wormPrepass, vertex wormPrepass, fragment prepass, attributes
   [position, wormData], uniforms [viewProjection, wormCount,
   wormTime], samplers [wormTex], WGSL language, backFaceCulling
   false, wormTex bound to this.dataTex once, wormCount and wormTime
   seeded with current values, stored as this.prepassMat, then
   depth.registerCaster(this.mesh, mat).

4. src/worm/worm.js sync path: beside the 7b shadow depth material
   setters, add the wake-shaped pair, guarded by if (this.prepassMat):
   setFloat wormCount from the live station count, setFloat wormTime
   from the worm clock. Same values, same frame, as beauty and shadow
   receive. A stale wormTime here would skin the prepass tube to a
   different pose than the beauty tube whenever the spine animates.

5. src/worm/worm.js warmUp: after the beauty and depth whenReady
   calls, add whenReady(this.prepassMat, "worm prepass",
   [this.mesh, false]) under the same guard, mesh visible and spine
   seeded with real geometry, wake and crystal style. depthPass
   .warmUp in main.js then covers it a second time through the
   registered materials list, exactly as it does for wake and
   crystals.

6. src/main.js: one line, worm.registerPrepass(depthPass), placed
   immediately after worm construction and before PostChain creation,
   mirroring figure, wake and spells registration order. Render list
   order becomes terrain, character, wake, crystals, worm. Worm last
   is fine on cost grounds: terrain prepass fragment work is trivial,
   so early-z savings from registering the worm first would measure
   in microseconds, and construction order keeps the diff reviewable.

Zero changes to depthPass.js, postChain.js, any post shader,
postCommon.wgsl, settings, or boot DOM. Zero new uniforms beyond the
two the beauty pass already carries. Zero stock materials.

## Risks

- NaN. Root cause 1 in SNOWFLOW_NOTES: dt 0 into a division poisoned
  camera roll and blacked the scene while the HUD stayed live. The
  prepass adds a second consumer of worm spine data, so a NaN station
  now writes NaN depth as well as NaN colour, and TAA history can
  carry NaN forward across frames; the taa shader header warns one
  NaN in history propagates for the session. Defence stays where
  r7-031 put it: dt guard, finite checks before history writes,
  pre-upload texData scan, WGSL length guards dividing by
  max(length, 1e-8) and max(wormCount minus 1, 1). 7c adds zero new
  divisions and zero new dt reads. Gate must include the title and
  click frames, the exact path that hid the original bug from shot
  mode.
- Reserved WGSL words. Banned identifiers from SNOWFLOW_NOTES: patch,
  filter, pass, sample, type, match, move, final, common, varying
  outside Babylon dialect. The sketch uses world, clip, wormCount,
  wormTime, wormData, vViewZ, vMask, all clear of the list and all
  precedented in existing prepass shaders. Watch lib/worm.wgsl from
  7a for a variable named sample or pass inside wormSkinPoint; a
  compile failure there surfaces in 7a first, and 7c inherits the
  fix. warmUp rejection on a reserved word fails boot loudly behind
  the loading screen, which is the safe failure shape.
- warmUp. Every new material gets a whenReady gate, house rule.
  Skipping it moves pipeline creation to the first rendered worm
  frame; crystal precedent measured 156 ms. The double coverage in
  the diff, worm warmUp plus depthPass.warmUp, matches wake and
  crystal practice. Spine must hold seeded real geometry during
  warmUp frames, since isReady alone builds the shader module while
  the WebGPU pipeline needs a real triangle, per the crystal warmUp
  comment.
- Stock materials. None. Custom ShaderMaterial with WGSL, same as
  every caster. The objectives and props StandardMaterial failure
  mode from the black scene audit stays closed.
- Uniform contract drift. JS uniforms list, WGSL declarations and
  setters must agree name by name: viewProjection, wormCount,
  wormTime, sampler wormTex with its wormTexSampler companion. A
  setter missing from the list fails silently in Babylon and skins
  the prepass tube with a stale count. Reviewer checks the three
  lists against each other before the gate screenshot.
- Visibility sync. If a later slice hides the worm mesh, prepass
  registration follows mesh visibility in the render list, the same
  mechanism wake setEnabled relies on. Verify at gate time with the
  worm hidden if a toggle exists by then; a hidden beauty worm still
  writing depth would occlude shafts and blur terrain behind an
  invisible body.
- vMask discipline. Any value at or over 0.02 wakes SSR ray marching
  on worm pixels. The literal stays 0.0 in this slice.
- Jitter agreement. Registration order and the frozen projection in
  post.update already guarantee prepass and beauty share the jittered
  matrix. 7c must add zero camera or projection touches.

## Screenshot gate criteria

Player POV in Anthony Chrome, build success and HUD count for
nothing. All frames after click, W movement included, title frames
checked for black canvas.

1. Parked worm wide shot: dunes, golden ridges, hooded character,
   footprint track and worm all present, no black scene, boot
   completes through the loading screen with zero console WGSL
   errors.
2. Worm against sky silhouette: clean edge, zero halo fringe, zero
   full-strength blur on the sky-backed section of the body. This
   frame proves DoF reads worm depth.
3. Close mouth framing: throat interior stays dark and sharp at its
   own depth, teeth edges clean, background dune blur stops at the
   lip. Proves mouth interior depth and gather weighting.
4. Character standing in front of the worm, then camera pan across
   the body: character stays sharp, worm edge shows zero ghost trail
   or smear during and after the pan. Proves TAA reprojection.
5. Wake trench beside the worm with sun shafts visible: beams stop
   at the body, trench occlusion unchanged from the Step 5 gate.
   Proves shafts read worm depth.
6. Perf readout from the overlay at a fixed viewpoint, before and
   after the 7c commit: GPU frame delta at or under 0.10 ms, draw
   calls up by exactly one, triangles up by the worm count once.
   A delta over 0.15 ms at parked coverage sends the slice back for
   a coverage recount before any tuning.

## Revert point

One commit, additive files plus three wiring touches. Revert is
git revert of the 7c commit, returning to the 7b shadow gate state
with beauty and shadow proven and prepass absent. Record the 7b
commit hash in the 7c commit message at land time: PROGRESS.md hashes
for recent steps are absent from this checkout log, which shows a
single Init commit plus a dirty tree, so the hash must come from the
pushing machine. A black frame at the 7c gate with 7a and 7b green
isolates the prepass as the fault; revert first, diagnose from the
console error second, redo smaller third.
