# R7-052 Step 7c: worm depth prepass, diff author note

Role: diff author. Source files untouched. Gate state at writing: Step 2b
palette trim plus Step 3 UI reskin PASSED in Anthony Chrome. Step 4a stillsuit
palette, Step 5 wake, Step 6 spells pushing. Step 7 worm slices follow, with
7a beauty and 7b shadow ahead of this slice in sequence.

Verdict: 7c is a small, mechanical slice. The original system already solved
every hard part. The worm registers one more caster with the existing
`DepthPass`, reusing the shared `prepass` fragment and a new vertex shader
that calls the same placement code as the beauty pass. `depthPass.js` and
`postChain.js` stay byte-identical.

## Teach-back: the original depth prepass

### The pass itself, `src/render/depthPass.js`

- One `RenderTargetTexture` named `scenePrepass`, full render size, RGBA16F,
  nearest sampling, clamp wrap, own depth buffer, refreshed every frame.
- Channel r holds linear view depth in metres. Channel g holds a specular
  mask for the reflection pass. Channels b and a sit spare.
- Clear colour is `(DEPTH_FAR, 0, 0, 1)` with `DEPTH_FAR = 9000`, beyond the
  far plane, so sky pixels read as "nothing here" to every consumer.
  `lib/postCommon.wgsl` mirrors the value as `POST_FAR`. The two constants
  form a matched pair and stay frozen.
- Nearest sampling is deliberate. A bilinear tap across a silhouette returns
  a depth belonging to neither surface, and every consumer reconstructs
  position from this texture.
- Half float gives 0.05 percent relative error, five millimetres at ten
  metres. Consumers work in fractions of distance, so the error sits below
  their resolution.
- The constructor pushes the target into `scene.customRenderTargets`.
  Babylon renders custom targets in registration order, so creation order in
  `main.js` is the whole scheduling story: shadow cascades first, depth
  prepass second, beauty pass last.
- `registerCaster(mesh, material)` appends the mesh to `rtt.renderList`,
  binds the material through `setMaterialForRendering`, and appends the
  material to `this.materials`. The two arrays stay index-aligned, and
  `warmUp()` relies on that alignment.
- `warmUp()` runs `whenReady` on every registered material with its mesh,
  behind the loading screen. `main.js` calls `depthPass.warmUp()` after
  terrain, figure, spray, wake, spells and sky warm-ups, before post passes.
- Babylon's stock `DepthRenderer` plays no role. CPU geometry in this scene
  is lattice indices; real placement happens in vertex shaders. Each caster
  therefore registers the vertex program it actually draws with. That
  sentence is the entire design, and the worm inherits it unchanged.

### The casters, one pattern repeated five times

Every caster follows the same recipe: a `ShaderMaterial` with
`shaderLanguage: ShaderLanguage.WGSL`, `backFaceCulling = false`, a
`registerPrepass(depth)` method on the owning class, one registration line in
`main.js`, and a `whenReady` entry in the owner's `warmUp()`.

| Caster | Owner call in main.js | Vertex shader | Fragment | Placement source |
|---|---|---|---|---|
| Terrain | `depthPass.registerCaster(terrain.mesh, terrain.makePrepassMaterial())` | `terrainPrepass` | shared `prepass` | clipmap plus heightfield plus deformation includes |
| Character body | `figure.registerPrepass(depthPass)` | `charPrepass` | shared `prepass` | `skinPoint` from `snowCharSkin` include |
| Character cloth | same call, second spec | `clothPrepass` | shared `prepass` | `sampleCloth` from `snowCharSkin` include |
| Wake | `wake.registerPrepass(depthPass)` | `wakePrepass` | own `wakePrepass` | `wakePoint` from `snowWake` include |
| Crystals (spells) | `spells.registerPrepass(depthPass)` | `crystalPrepass` | shared `prepass` | `crystalPoint` from `snowCrystal` include |

Teach-back points that carry into 7c:

1. Placement code lives in a shared include and every pass calls it. Beauty,
   shadow depth and prepass vertex shaders for one system differ only in
   their outputs. `terrainPrepass.vertex.wgsl` states the reason in its
   header: a vertex placed anywhere else makes every screen-space effect
   integrate against a surface that is not the one on screen, and the
   symptom reads as an ambient-occlusion halo following the camera.
2. The shared fragment `prepass.fragment.wgsl` is six lines of substance.
   It writes `vec4f(vViewZ, vMask, 0.0, 1.0)`. Each vertex shader sets
   `vViewZ = clip.w`, because clip-space w equals view-space z under a
   perspective projection. One interpolant, exact value, zero reconstruction
   maths in the fragment stage.
3. `vMask` is 0.0 for terrain, body, cloth and wake. Crystals write 1.0, and
   terrain writes its ice channel scaled by deformation falloff. The mask
   exists so the reflection pass can early-out on matte pixels. Matte is
   the default state of the world.
4. The wake carries its own fragment because its beauty pass erodes texels
   with `discard`. The prepass fragment repeats the identical
   `wakeEroded(...)` test, so a half-powder wall occludes as half-powder.
   Discard behaviour must match between beauty and prepass, always.
5. Exclusions are reasoned, and each reason is recorded at the call site.
   Fur stays out: a 22-shell alpha-tested pass buying a fuzzier hood-rim
   edge inside an already baked cavity. The spell water body stays out: a
   translucent refractive medium writing depth would tell consumers the sand
   behind it is absent. Spray stays out as airborne particles. Opaque,
   solid, screen-significant surfaces go in. The worm body qualifies on
   every count.
6. Dynamic uniforms get pushed to the prepass material at the same sync site
   as the beauty material. The wake pushes `wakeCount` and `wakeTime` to
   beauty, shadow and prepass materials in one block inside `update()`.
   Static uniforms and textures bind once inside `registerPrepass`.
7. Registration order among opaque casters carries no visual meaning. The
   prepass depth buffer resolves occlusion per pixel. Order matters only
   for equal-depth ties, and identical geometry under identical jitter
   produces identical depth, so ties resolve consistently frame to frame.

### Consumers: TAA, DoF, shafts, SSR

`postChain.js` receives the `DepthPass` at construction and binds
`depth.rtt` as `depthTex` into four passes. Chain order: SSR, TAA, shafts,
bloom, DoF, composite, sharpen.

- TAA reads depth to reproject last frame colour into this frame. The chain
  owns projection jitter: `post.update()` writes the subpixel offset into
  projection elements m[8] and m[9], then freezes the projection matrix.
  Prepass and beauty both read `scene.getTransformMatrix()` at render time,
  so both receive the identical jittered matrix and align to the subpixel.
  Any caster registering a material that declares `viewProjection` gets
  this alignment for free. Babylon binds the active camera matrix during
  the target render.
- DoF reads depth for circle of confusion against `focusDist`, eased toward
  the rig distance each frame, with `maxCoc` capped at 0.24 percent of
  render height. Focus starts at 6.2 metres.
- Shafts read depth at quarter resolution for sun occlusion.
- SSR reads depth plus the mask channel, and early-outs where mask is zero.

### Why the worm needs its own caster

Without registration, worm pixels carry the depth of the sand behind the
body, or `DEPTH_FAR` where the body crosses sky. Consequences, per consumer:

- TAA reprojects worm colour using sand depth. The worm is the largest
  moving object in the frame, larger than the wake that earned registration
  on exactly this ground. Result: ghost trails and smeared silhouette edges
  during every breach and turn. Correct depth gives the resolve honest
  disocclusion data, and history rejection replaces smearing. The system
  has no velocity buffer anywhere; depth correctness is the whole mechanism.
- DoF blurs the worm by the distance of the dune behind it. A breaching
  head at focus distance would soften like distant scenery. With
  registration, near segments stay sharp and far segments soften by true
  depth, which also sells the body length.
- Shafts leak through the body where it crosses the sun line.
- SSR stays unaffected either way while `vMask` is 0.0, which is the correct
  value for matte hide. A wet-sheen reflection treatment belongs to a later
  max-shader step with its own gate.

## Exact proposed diff

Precondition: 7a beauty and 7b shadow green, each with its own commit and
screenshot gate. One hard dependency inside 7a: worm vertex placement lives
in a shared include, `src/shaders/lib/worm.wgsl` registered as `snowWorm`,
exposing one placement function (working name `wormPoint`) that beauty and
shadow vertex shaders both call. If 7a inlines placement inside
`worm.vertex.wgsl`, 7c first extracts it into the include as a pure move,
verified by a beauty screenshot matching the 7a gate frame, then proceeds.
Placement logic itself stays frozen during 7c.

Four files change. `depthPass.js`, `postChain.js`, `prepass.fragment.wgsl`
and every existing caster stay untouched.

### File 1, new: `src/shaders/wormPrepass.vertex.wgsl`

Modelled line for line on `crystalPrepass.vertex.wgsl`, the simplest caster.

```wgsl
// Depth-prepass vertex shader for the sandworm body. Same wormPoint
// placement as the beauty pass and the shadow pass, from the same include,
// so screen-space effects integrate against the surface on screen.

#include<snowWorm>

attribute position: vec3f;
attribute wormData: vec4f;

uniform viewProjection: mat4x4f;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormPoint(wormTex, vertexInputs.position, vertexInputs.wormData);
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
```

Binding rules for the implementer:

- Attribute list mirrors exactly what placement reads. The sketch assumes
  `position` plus `wormData` per the 7a geometry plan. If 7a placement reads
  a different attribute set, copy that set and nothing beyond it. Declaring
  an attribute the mesh lacks breaks pipeline creation. Declaring beauty-only
  attributes such as `normal`, `uv` and `aux` wastes interpolant budget and
  invites drift.
- Uniform list mirrors exactly what placement reads, plus `viewProjection`.
  Two shapes are possible depending on 7a final design. CPU bend writing a
  spine texture each frame gives the crystal shape above: one uniform, one
  sampler. Shader-side spine evaluation gives the wake shape: add
  `wormCount`, `wormCols`, `wormRows`, `wormTime` or their 7a equivalents,
  declared identically in WGSL and in the JS uniform list.
- `vMask = 0.0` unconditionally. Matte hide, SSR early-out preserved.
- No discard. The worm body is opaque and solid. If a later step adds an
  alpha-tested mouth membrane or fin fringe, that step adds a
  `wormPrepass.fragment.wgsl` repeating the beauty discard test, following
  the wake precedent, with its own gate.

### File 2: `src/shaders/registry.js`, two added lines

```js
import wormPrepassVert from "./wormPrepass.vertex.wgsl?raw";
```

beside the other prepass imports, and in the `SHADERS` table beside
`crystalPrepassVertexShader`:

```js
wormPrepassVertexShader: wormPrepassVert,
```

The shared fragment already registers as `prepassPixelShader`. Zero new
fragment registration.

### File 3: `src/worm/worm.js`, `registerPrepass` plus sync plus warmUp

Modelled on `SurfWake.registerPrepass` and `Crystals.registerPrepass`.

```js
/**
 * The camera-space depth prepass material.
 *
 * The worm is the largest moving object in the frame. TAA needs its true
 * depth to reproject the silhouette, DoF needs it to keep a breaching head
 * sharp at focus distance, and the shafts need it to stop sun leaking
 * through the body. Mask stays zero: hide is matte, and the reflection
 * pass keeps its early-out.
 *
 * @param {import("../render/depthPass.js").DepthPass} depth
 */
registerPrepass(depth) {
    const mat = new ShaderMaterial(
        "wormPrepass", this.scene,
        { vertex: "wormPrepass", fragment: "prepass" },
        {
            attributes: ["position", "wormData"],
            uniforms: ["viewProjection"],
            samplers: ["wormTex"],
            shaderLanguage: ShaderLanguage.WGSL,
        }
    );
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.spineTex);
    this.prepassMat = mat;
    depth.registerCaster(this.mesh, mat);
}
```

Plus two small additions in the same file:

- Warm-up, inside `WormBody.warmUp()`, following the wake pattern exactly.
  `depthPass.warmUp()` in main also covers every registered material, and
  the character already double-covers its prepass materials the same way.
  Redundant `whenReady` on a compiled material resolves immediately.

```js
if (this.prepassMat) {
    await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
}
```

- Uniform sync, only if 7a placement carries dynamic uniforms. Push them to
  `this.prepassMat` inside the same block that pushes them to the beauty
  and shadow materials, guarded by `if (this.prepassMat)`, before
  `scene.render()`. Static bindings stay in `registerPrepass`. The spine
  texture object identity must match across beauty, shadow and prepass
  materials; if 7a ping-pongs spine textures, the swap site updates all
  three materials in one place.

### File 4: `src/main.js`, one added line

Immediately after worm construction in the 7a block, which sits after the
wake block and ahead of `new PostChain(...)`:

```js
worm.registerPrepass(depthPass);
```

Placement constraints, all load-bearing:

- After `new DepthPass(scene)` and after worm mesh creation. Registration
  appends to `renderList` and `materials` together, preserving the index
  alignment `depthPass.warmUp()` depends on.
- Ahead of the warm-up phase, so `depthPass.warmUp()` compiles the pipeline
  behind the loading screen. Registration after warm-up means first compile
  inside a render frame, the exact failure pattern from the black-scene
  audit.
- Ahead of `new PostChain(scene, rig.camera, depthPass, sky)` by
  convention, matching every existing caster. The chain binds the target
  texture object, so late registration would still function, and convention
  still wins because reviewers check pattern conformance at a glance.

### Behaviour notes the diff relies on

- Buried segments need zero special handling. Terrain casters write nearer
  depth where sand covers the body, and the prepass depth buffer keeps the
  nearer value. The belly contact line resolves by identical geometry under
  identical jitter in both passes.
- `mesh.isVisible = false` removes the worm from the prepass render list
  rendering as well, matching beauty behaviour. Any future hide-the-worm
  toggle gets consistent depth for free.
- Cost is one extra draw of the body mesh, roughly 2,800 triangles per the
  7a geometry plan, into a target already allocated. No new render target,
  no new texture, no resolution change.
- Rendering group assignment stays as 7a set it. The prepass ignores
  rendering groups; `renderList` membership decides.

## Risks

Ranked by damage, with the guard for each. Source: SNOWFLOW_NOTES.md black
scene audit plus safe diff rules.

1. Placement drift between beauty and prepass. Symptom: TAA halo hugging
   the silhouette, DoF edge bleeding, shafts rimming the body. Guard: one
   shared `snowWorm` include, one placement function, three callers. Review
   check: `wormPrepass.vertex.wgsl` contains zero placement arithmetic of
   its own.
2. NaN through the spine. An unseeded or zero-length spine segment feeding
   a division inside placement yields NaN world positions, and NaN depth
   poisons TAA history across the silhouette region. Guards: seed the spine
   before warm-up frames, finite-check spine entries at write time per the
   7a path-history plan, clamp every division denominator inside
   `wormPoint` with `max(..., 1e-4)` style floors matching wake code, and
   keep the dt-zero guard from commit 4ebf2bc as the only dt path. Depth
   values themselves need zero clamping; `clip.w` from finite world
   positions is finite.
3. Reserved WGSL words. Banned identifiers per SNOWFLOW_NOTES.md: `patch`,
   `filter`, `pass`, `sample`, `type`, `match`, `move`, `final`, `common`.
   The proposed names `wormPrepass`, `wormPoint`, `wormData`, `wormTex`,
   `vViewZ`, `vMask` are all clear. `varying` appears only in Babylon
   dialect declarations, copied from `crystalPrepass.vertex.wgsl`.
   A reserved word fails compile and `warmUp` rejects behind the loading
   screen, which is the safe failure mode, and the gate still catches it.
4. Warm-up omission. Registering after the warm-up phase, or skipping the
   `whenReady` entry while also registering late, compiles the pipeline
   inside a render frame: hitch at best, black scene at worst per audit
   cause 3. Guard: registration line sits with construction, ahead of
   `depthPass.warmUp()`, plus the owner-side `whenReady` entry.
5. Stock materials. Zero `StandardMaterial` anywhere in this diff. Custom
   `ShaderMaterial` with WGSL only, matching every existing caster. The
   scene has zero stock lights and stock materials compile unwarmed.
6. Uniform and sampler mismatch. Every WGSL uniform needs a JS list entry
   and a setter or Babylon binding; every sampler `wormTex` needs its
   `wormTexSampler` pair declaration and a `setTexture("wormTex", ...)`
   call. `viewProjection` is the one uniform Babylon binds itself. Review
   check: diff the WGSL declaration block against the JS lists name by name.
7. Mask accidentally non-zero. Copying `crystalPrepass` and keeping
   `vMask = 1.0` sends SSR marching across the whole worm body: cost plus
   false reflections on matte hide. Guard: explicit `0.0` with the comment
   in the JS doc block stating why.
8. Double registration. Calling `registerPrepass` twice appends duplicate
   entries and breaks nothing visually while doubling cost and confusing
   `warmUp` index alignment assumptions during future edits. Guard: one
   call site in main.js, zero calls inside the constructor.
9. Texture identity drift under ping-pong. If 7a swaps spine textures per
   frame and the swap updates beauty only, prepass depth lags one frame
   behind the silhouette. Symptom: one-frame halo during fast breaches.
   Guard: single swap site updating beauty, shadow and prepass materials
   together, called out in code review.

## Screenshot gate criteria

Player POV in Anthony Chrome, TAA and DoF at shipped defaults. Build success
and HUD presence count for zero. All five frames required, same session,
after click plus W movement so the scene is live:

1. Breach frame: worm head and forebody arched beside the character, dune
   and sky behind. Pass: silhouette edges crisp, zero ghost trail, zero
   bright or dark halo rim, character and footprint track unchanged from
   the Step 2b plus Step 3 gate frame.
2. Motion frame: worm travelling across frame at speed, screenshot mid-move.
   Pass: leading and trailing edges clean, sand texture behind the body
   free of smear, wake trench still reading correctly where it crosses
   behind the body.
3. Depth frame: body receding from near camera toward a distant dune, head
   near focus distance. Pass: near segments sharp, far segments softening
   gradually, distant dune blur matching pre-7c behaviour, sky clean.
4. Sun frame: body crossing the sun line with shafts visible. Pass: shaft
   occlusion respects the body outline, zero light leak through the torso,
   zero rectangular or banded artefacts.
5. Regression frame: worm fully buried or off-screen, character surfing
   downhill with track, spell cast if Step 6 gate has passed. Pass: frame
   matches the last green gate, boot completed with zero console compile
   errors, zero black scene at any point in the session.

Fail handling: any halo, ghost, leak or black frame stops the step. First
diagnostic is placement drift (risk 1), second is spine NaN (risk 2), third
is uniform sync lag (risk 9). Fix forward only with a named cause; otherwise
revert per below and re-plan.

## Revert point

7c lands as one commit touching the four files above. Revert is
`git revert` of that single commit, restoring the 7b green state exactly.
`depthPass.js` and `postChain.js` carry zero changes in this slice, so
revert risk to terrain, character, wake and crystal casters is nil.
Emergency disable without full revert: delete the one
`worm.registerPrepass(depthPass);` line in main.js. The orphaned material
compiles never, draws never, and the worm returns to sand-depth behaviour
while the team diagnoses. Full revert remains the recorded path for the
step log.
