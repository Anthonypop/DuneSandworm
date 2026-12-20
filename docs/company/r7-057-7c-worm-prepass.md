# r7-057 Step 7c worm depth prepass: screenshot gate design

Role: screenshot gate designer. Scope: plan and gate only, zero source edits.
State at writing: Step 2b plus Step 3 gate PASSED in Anthony Chrome (sand
dunes, golden ridges, hooded character, footprint track, no black scene).
Step 4a stillsuit palette pushing. No worm code exists in src yet, so every
worm identifier below is a proposed name for the Step 7a/7b slices to adopt
or rename in one place. The prepass contract itself is fully determined by
the original code.

## Teach-back: the original depth prepass

Owner: `src/render/depthPass.js`, class `DepthPass`.

- One render target, `scenePrepass`, RGBA16F, nearest sampling, clamp wrap,
  depth buffer on, cleared to `DEPTH_FAR = 9000` in the red channel. Sky
  pixels therefore read as far away for every consumer with no extra mask.
- Channels: r = linear view depth in metres (clip-space w carried as a
  varying), g = specular mask (0 matte, 1 mirror ice, read only by SSR),
  ba spare.
- Scheduling is registration order: `main.js` constructs `DepthPass` after
  the shadow cascades and before terrain, character, wake, spells, then
  pushes the target into `scene.customRenderTargets`. The prepass renders
  before the beauty pass each frame.
- Babylon `DepthRenderer` is unusable here by design. Terrain vertices are
  clipmap grid indices, the character skins from a transform texture, the
  wake evaluates a lattice from a spine, crystals grow from a curve. Each
  caster registers the exact vertex program it is drawn with, through
  `depthPass.registerCaster(mesh, material)`, which appends the mesh to
  `rtt.renderList`, binds the material for that target, and records the
  material for warm-up.
- `depthPass.warmUp()` runs `whenReady` on every registered material behind
  the loading screen (`main.js` line 185, after sky, before post passes).
  Registration before that call is the whole warm-up story for a new caster.

Registered casters today, in `main.js` order:

1. Terrain: `terrain.makePrepassMaterial()`, vertex `terrainPrepass`,
   fragment shared `prepass`. Same clipmap placement, fine layer and
   deformation includes as the beauty vertex shader. Writes the ice channel
   into vMask.
2. Character: `figure.registerPrepass(depthPass)` registers two casters,
   body (`charPrepass`, attributes position/boneIdx/boneWt, sampler charTex)
   and cloth (`clothPrepass`, position plus panelParams array). Fur is
   absent from the list. Shell fur is a soft alpha shell, and the original
   code keeps it out of depth.
3. Wake: `wake.registerPrepass(depthPass)`, vertex `wakePrepass`, own
   fragment `wakePrepass` because it discards eroded texels with the same
   `wakeEroded` test as the beauty pass. Uniforms wakeCount, wakeCols,
   wakeRows, wakeTime, sampler wakeTex. Per-frame sync lives in the wake
   update path: `prepassMat.setFloat("wakeCount", ...)` and
   `setFloat("wakeTime", ...)` beside the beauty and shadow material syncs.
4. Spells: `spells.registerPrepass(depthPass)` delegates to crystals only
   (`crystalPrepass`, sampler crystalTex, vMask = 1.0, the sole non-zero
   mask writer besides terrain ice). The spell water body stays out, same
   family as spray and fur: translucent volume, no solid depth.

Shared fragment `prepass.fragment.wgsl` is five lines of substance: two
varyings in, `vec4f(vViewZ, vMask, 0.0, 1.0)` out. Every solid caster sets
`vViewZ = clip.w`, `backFaceCulling = false`, WGSL ShaderMaterial, uniforms
list starting with `viewProjection`. Babylon binds the active camera matrix
during the target render, and `PostChain.update` freezes the jittered
projection before `scene.render()`, so prepass and beauty pass share one
jittered matrix and line up to the subpixel.

Consumers in `src/post/postChain.js`: SSR, TAA, light shafts and DoF all
bind `depth.rtt` as `depthTex`.

- TAA reprojects history through depth (no motion vectors). Depth at a worm
  pixel decides where last frame colour is fetched from.
- DoF takes circle of confusion from depth. Focus tracks the character
  (spring arm distance, initial 6.2 m, eased). Near ramp keys to focus
  (0.55x down to 0.16x). Far ramp is absolute: 130 m to 620 m, capped at a
  few pixels, gather weighted by each tap own CoC so background blur stays
  off sharp foreground silhouettes.
- Shafts test occlusion along depth. SSR marches depth only where the mask
  is non-zero.

## Exact plan for Step 7c

Precondition: Step 7a/7b lands a worm beauty mesh whose vertex placement
lives in a shared include (proposed `lib/worm.wgsl`, include name
`snowWorm`, function `wormPoint`), mirroring `lib/wake.wgsl` plus
`wakePoint`. Step 7c then adds depth with zero changes to placement maths.

Diff, four files, one commit:

1. New `src/shaders/wormPrepass.vertex.wgsl`, modelled line by line on
   `crystalPrepass.vertex.wgsl` (simplest solid caster) with wake style
   uniforms if the spine is texture driven:

   ```wgsl
   #include<snowNoise>
   #include<snowWorm>

   attribute position: vec3f;   // lattice coords, same encoding as beauty

   uniform viewProjection: mat4x4f;
   uniform wormCount: f32;
   uniform wormTime: f32;

   var wormTex: texture_2d<f32>;
   var wormTexSampler: sampler;

   varying vViewZ: f32;
   varying vMask: f32;

   @vertex
   fn main(input: VertexInputs) -> FragmentInputs {
       let P = wormPoint(wormTex, uniforms.wormCount, vertexInputs.position, uniforms.wormTime);
       let clip = uniforms.viewProjection * vec4f(P, 1.0);
       vertexOutputs.vViewZ = clip.w;
       vertexOutputs.vMask = 0.0;
       vertexOutputs.position = clip;
   }
   ```

   Fragment: reuse shared `prepass`. Upgrade path only if the beauty pass
   discards (mouth membrane, dissolving sand crust): then add
   `wormPrepass.fragment.wgsl` copying `wakePrepass.fragment.wgsl` shape,
   same discard predicate, same varyings. Decide from the 7b beauty shader,
   record the choice in the commit message.

2. `src/shaders/registry.js`: one import plus one SHADERS entry,
   `wormPrepassVertexShader: wormPrepassVert`, placed after the crystal
   prepass line. Add `wormPrepassPixelShader` only on the discard path.

3. Worm module `registerPrepass(depth)`, modelled on
   `crystals.js` registerPrepass and `surfWake.js` registerPrepass:
   ShaderMaterial name `wormPrepass`, vertex `wormPrepass`, fragment
   `prepass`, attributes matching the beauty mesh, uniforms
   `["viewProjection", "wormCount", "wormTime"]`, samplers `["wormTex"]`,
   `shaderLanguage: ShaderLanguage.WGSL`, `backFaceCulling = false`,
   `setTexture("wormTex", this.dataTex)`, store `this.prepassMat`, call
   `depth.registerCaster(this.mesh, mat)`. Every uniform the WGSL declares
   appears in the JS list, and every JS list entry gets a setter. Static
   counts get set once at registration (wakeCols/wakeRows precedent);
   per-frame values get synced in the worm update beside the beauty sync,
   same frame, same values (wakeCount/wakeTime precedent). One-frame lag
   between beauty and prepass uniforms is a gate failure mode, see below.

4. `src/main.js`: one line, `worm.registerPrepass(depthPass);`, after
   `spells.registerPrepass(depthPass);` and before `new PostChain(...)`.
   That placement puts registration ahead of `depthPass.warmUp()` at the
   compiling-pipelines phase with zero warm-up code changes.

Explicit exclusions, following fur, spray and spell water precedent: worm
dust plume, sand spray particles and any translucent breath or shimmer
volume stay out of the prepass. Solid body segments and head go in. vMask
stays 0.0 everywhere on the worm: matte hide, SSR early-out preserved,
zero new reflection cost.

## TAA and DoF interaction, expected behaviour

With 7c registered, worm pixels carry true worm depth:

- TAA reprojection fetches history from the worm surface itself. Camera pan
  and worm travel produce a clean leading edge and a clean trailing edge.
  Neighbourhood clipping still rejects history at the silhouette, which is
  the designed behaviour for fast disocclusion.
- DoF: worm beside the character sits near the focal plane and stays
  sharp. Worm crossing close to camera (inside 0.55x focus) softens on the
  near ramp. Worm on a ridge past 130 m picks up the capped far softening,
  matching the dune it crosses. Tap-weighted gather keeps blurred ridge
  colour off the sharp character and keeps sharp worm colour out of
  blurred background.
- Shafts occlude correctly behind a raised worm body. SSR ignores the worm
  through mask 0.

Failure signatures the gate hunts, each mapping to a skipped piece:

- Registration missing: worm pixels hold terrain depth behind the worm.
  TAA smears a ghost trail behind the moving body, DoF treats a near worm
  as distant background, shafts shine through the body. Beauty pass still
  looks correct in a still frame, which is why the gate needs motion shots.
- Uniform sync lag or stale spine texture: depth silhouette offset from
  colour silhouette by a few pixels. Reads as a halo fringe on one side and
  a sharp bite on the other, worst during fast travel.
- Placement drift between beauty include and prepass include: same halo,
  constant size, present even at rest. Cure is one shared `wormPoint`.
- Discard mismatch on the erosion path: depth occludes where beauty shows
  holes, TAA and DoF draw a solid ghost rim around dissolved edges.

## Screenshot gate criteria (Anthony Chrome, player POV)

Capture set, same session, in order. Baseline first: one frame of the
current green build (dunes, character, footprint track) before the 7c push,
same spawn view, for side-by-side regression comparison.

1. Boot frame: loading completes, SANDWORM title, scene visible. Proves
   warmUp accepted the new pipeline. A stuck boot bar or black canvas
   fails the gate on the spot.
2. Rest frame: worm surfaced in side profile against a dune, character in
   foreground, footprint track visible. Pass: worm silhouette edge clean
   at full zoom, zero fringe halo, character and track unchanged from
   baseline.
3. Motion burst: three frames grabbed during a camera pan with the worm
   travelling across frame, roughly 0.3 s apart. Pass: zero ghost trail
   behind the body, zero double edge on the head, dune detail behind the
   worm recovers within one frame of the burst.
4. Occlusion frame: worm body passing between camera and character, plus
   character overlapping worm in the same shot if staging allows. Pass:
   both silhouettes crisp, zero blur bleed across either edge, zero light
   shaft streak through the body.
5. Near frame: worm segment close to camera at frame edge, character
   centred. Pass: near segment softly defocused, character sharp, edge
   between them free of smeared colour.
6. Far frame: worm on a ridge well past 130 m. Pass: worm softening
   matches the ridge softening, worm reads as part of the landscape,
   zero crisp decal look.
7. Regression frame: wake or trench visible plus one spell cast
   (Spice Shards crystals ideal, they exercise the mask path). Pass:
   wake erosion edge clean, crystal reflections present, terrain and
   character depth behaviour unchanged from baseline.

Gate verdict rule: all seven pass in one session. Any single failure
reverts 7c alone and the worm keeps flying on beauty depth behaviour from
7b while the cause gets fixed. Screenshot evidence decides; build success
and HUD presence count for zero.

## Risks

- NaN: spine maths dividing by segment length or by dt feeds NaN into
  `wormPoint`, and NaN depth poisons TAA history across frames (clamp and
  damp pass NaN through forever, per SNOWFLOW_NOTES dt rules). Guard every
  division with a max floor, keep the dt 0 guard from commit 4ebf2bc in
  force for worm integration, and treat a black or smeared frame after
  title idle as NaN until proven otherwise.
- Reserved WGSL words banned as identifiers: patch, filter, pass, sample,
  type, match, move, final, common, varying outside Babylon dialect. The
  patch incident already cost one black scene. Proposed names wormPoint,
  wormTex, wormCount, wormTime, vViewZ, vMask are clear of the list. Grep
  the new shader against the list before push.
- warmUp: registration after `depthPass.warmUp()` compiles the pipeline
  inside a render frame, first worm surfacing hitches or throws. The
  main.js placement above prevents it. Extra trap from spells precedent:
  a pooled or hidden worm mesh still needs its pipeline bound during the
  warm-up frames, so keep the mesh standing through those frames the way
  `WaterBody.warmUp` does, then hide it in a finishWarmUp step if 7b
  pools geometry.
- Stock materials: Babylon StandardMaterial has zero place here. Scene has
  zero stock lights and no whenReady coverage for stock pipelines. Custom
  WGSL ShaderMaterial only, matching every existing caster.
- Uniform wiring: WGSL declaration, JS uniforms list and setter form one
  triple. Missing setter leaves a zero uniform, worm depth collapses to a
  degenerate silhouette while beauty renders fine. Diff review checks the
  triple name by name.
- Half float depth precision: 0.05 percent relative error, fifteen
  centimetres at three hundred metres. Far worm DoF and TAA tolerate it
  easily. Zero action needed, recorded so nobody upgrades the format.

## Revert point

7c is one commit touching registry, worm module, main.js one line, and one
new shader file. Revert that commit to return to the 7b green state: worm
visible, depth from terrain behind it, TAA ghosting accepted as the known
7b limitation. Registration line removal alone also disables the caster
cleanly for a hotfix, since DepthPass tolerates any caster count. Last
fully green gate before worm work remains Step 2b plus Step 3, with Step
4a, 5 and 6 gates pending parent screenshots in sequence.
