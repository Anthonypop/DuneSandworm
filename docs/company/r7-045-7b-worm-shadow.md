# r7-045 Step 7b worm shadow pass: warmUp and uniform auditor

Role: warmUp and uniform auditor. Slice: Step 7b worm shadow pass.
Status: plan only. Zero source files edited by this note.
Gate state at writing: Step 2b palette trim plus Step 3 UI reskin PASSED in
Anthony Chrome (sand dunes, golden ridges, hooded character, footprint track,
no black scene). Step 4a stillsuit palette pushing. Step 5 wake commit
eb53fd1, Step 6 spells pushing, per PROGRESS.md.
Worm scale assumptions come from r7-031 7a beauty note: 63 m length,
maxRadius 2.65 m, 240 length segments, 28 radial segments, roughly 13k to
20k triangles, spine history in a data texture, one draw call. If 7a lands
with different names or sizes, remap names in the diff below and recheck the
cascade count maths. The audit rules stay identical.

## Verdict

GO, with all 3 cascades. Character and wake cast into 2 cascades for size
reasons that reverse at worm scale. The diff is small: one depth vertex
shader, two registry lines, one registration call, one warmUp loop, per-frame
setters for the dynamic depth uniforms. Receiver side needs zero change.
Terrain, character, wake, water, crystals and spray already sample the three
cascade maps through snowShadowLookup, so the worm shadow lands on sand the
frame the caster registers.

## Teach-back: original shadow cascade registration

### ShadowSystem, src/render/shadows.js

- CASCADE_COUNT = 3, RESOLUTION = 2048, SPLITS = [26, 95, 330] metres.
- Constructor builds three RenderTargetTexture maps named cascade0 to
  cascade2: float type, red format, bilinear, clamp wrap, depth buffer on,
  cleared to 1.0, refreshed every frame, empty renderList. Each map joins
  scene.customRenderTargets, so construction order in main.js is the render
  schedule: cascades first, depth prepass second, beauty last.
- registerCaster(mesh, makeMaterial, cascades) lines 153 to 163: clamps the
  count to CASCADE_COUNT, calls makeMaterial(i) once per cascade, pushes the
  mesh into maps[i].renderList, binds the material with
  setMaterialForRendering, stores the material in this.materials and in
  this._perCascade[i]. One material instance per cascade holds its own
  lightViewProjection matrix, so no mid-frame uniform swapping happens.
  Casters always fill from the near end. Casting into cascade 2 alone is
  impossible through this API.
- update(camera, sunDir) refits every cascade each frame and pushes
  setMatrix("lightViewProjection", matrices[c]) into every registered depth
  material of that cascade. A caster registered after construction receives
  matrices automatically from the next update. Warm-up in main.js calls
  shadows.update once before pipeline compiles, so depth materials hold a
  valid matrix behind the loading screen.
- _fitCascade solves the light volume depth from minHeight and maxHeight.
  Terrain narrows the defaults through setHeightBounds(minHeight - 4,
  maxHeight + 6) after the heightfield bake. MARGIN = 12 m absorbs berms
  and anything standing proud of the field. Near plane sits 6 m from the
  light eye, so slack past the solved bound is roughly 6 m of light-space
  depth, about 1.3 m of extra height at a 13 degree sun. Worm apex height
  against heightfield maxHeight + 6 is a measured check in the risk list.
- Depth storage is plain R32F colour. terrainDepth.fragment.wgsl writes
  input.position.z into the red channel. PCSS blocker search reads raw
  depths through ordinary filtered fetches.

### Character registration, src/character/character.js

- CHAR_CASCADES = 2, line 38. Constructor lines 168 to 173 register bodyMesh
  with charDepth and clothMesh with clothDepth, each through a factory
  closure (c) => this._makeDepthMaterial(name, c, isCloth). Fur stays
  unregistered: its shadow lands inside the hood shadow and 22 alpha shells
  cost real fill.
- _makeDepthMaterial lines 267 to 286: ShaderMaterial, vertex charDepth or
  clothDepth, fragment terrainDepth shared, attributes trimmed to placement
  inputs only (position, boneIdx, boneWt for body; position for cloth),
  uniforms ["lightViewProjection"] plus "panelParams" for cloth, samplers
  ["charTex"], shaderLanguage WGSL, defines ["CHAR_CASCADE " + cascade] to
  force a distinct Effect per cascade. backFaceCulling = false. Static
  values set at creation: charTex texture, panelParams array.
- charDepth.vertex.wgsl and clothDepth.vertex.wgsl run the identical
  skinPoint and sampleCloth code from the snowCharSkin include. Only the
  projection matrix differs from beauty. That identity is the core rule:
  depth surface equals drawn surface, bit for bit.
- Receiving side lives in _makeSurfaceMaterial and _makeFurMaterial:
  uniforms cascadeMatrices, cascadeSplits, cascadeParams, shadowTexel,
  shadowSoftness, shadowBias; samplers cascade0, cascade1, cascade2 bound
  once at creation from shadows.maps[i]. _pushUniforms uploads every frame:
  bindMatrixArray for cascadeMatrices, setVector4 cascadeSplits, setArray4
  cascadeParams, shadowTexel from shadows.texelSize, shadowSoftness 1.4,
  shadowBias 0.012. sync() runs after shadows.update in main.js, so the
  figure carries this frame cascade matrices.
- warmUp lines 493 to 513: whenReady for body, cloth and fur beauty
  materials, then every _depthMats entry, then every _prepassMats entry,
  each with [mesh, false] args, picking clothMesh or bodyMesh by name
  prefix. Depth pipelines compile behind the loading screen.

### Wake registration, src/vfx/surfWake.js

- WAKE_CASCADES = 2, line 73, same reasoning as the character. Constructor
  line 149: shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c),
  WAKE_CASCADES). Mesh starts isVisible = false.
- _makeDepthMaterial lines 196 to 218: vertex wakeDepth, fragment wakeDepth
  (own fragment, because erosion discards must match beauty), attributes
  ["position"], uniforms ["lightViewProjection", "wakeCount", "wakeCols",
  "wakeRows", "wakeTime"], samplers ["wakeTex"], defines
  ["WAKE_CASCADE " + cascade], backFaceCulling = false. Static wakeCols and
  wakeRows set at creation. Dynamic wakeCount and wakeTime pushed per frame
  in _pushUniforms lines 647 to 650, into depth mats and prepass mat alike.
- wakeDepth.vertex.wgsl calls the identical wakePoint from the snowWake
  include. wakeDepth.fragment.wgsl discards eroded texels through the same
  wakeEroded test, then writes position.z. Solid-wall shadow from a powder
  crest is the failure this prevents.
- warmUp lines 660 to 674: _syntheticSpine lays 24 straight samples, uploads
  the texture, sets mesh.isVisible = true, pushes uniforms, then whenReady
  for beauty, every depth mat, and the prepass mat. Real triangles rasterise
  during the three warm-up scene.render() frames in main.js.

### Crystals and water: the pipeline lesson

- crystals.js warmUp lines 316 to 333 and waterBody.js warmUp lines 336 to
  364 plant synthetic geometry and leave the mesh visible through the
  warm-up frames. finishWarmUp retires the synthetic geometry after those
  frames, called from main.js line 201. Comments record the measured cost
  of hiding early: 156 ms freeze on first crystal cast, roughly 250 ms on
  first water cast. isReady compiles shader modules. The WebGPU render
  pipeline builds only when a triangle actually draws, keyed on blend state,
  depth state, cull mode and target formats. Depth materials follow the
  same law: a hidden worm during warm-up frames leaves three depth
  pipelines unbuilt, and the first breach pays the compile in frame time.

### whenReady, src/core/gpuUtil.js

- whenReady(obj, label, args) polls obj.isReady(...args) on
  requestAnimationFrame, resolves on true, rejects after 25 s with a label
  naming the material. A WGSL compile error surfaces as a material that
  never becomes ready, so boot stalls at the loading screen with the label
  in the console. Every new material joins a warmUp loop with a clear
  label, or its compile error surfaces mid-game as a freeze or a missing
  mesh.

### Registry, src/shaders/registry.js

- Includes register into ShaderStore.IncludesShadersStoreWGSL under snow
  prefixed names. Whole shaders register into ShadersStoreWGSL as
  nameVertexShader and namePixelShader. registerShaders runs once, before
  any material construction. A depth shader missing from the registry
  fails at material creation. A shared placement include missing from the
  registry fails compile inside whenReady and stalls boot for 25 s.

## Cascade count decision for the worm

Character logic: a 2 m figure in cascade 2 spans about two texels at roughly
32 cm per texel, a grey smudge, and skipping saves a full re-skin plus cloth
re-solve per frame. Wake logic matches: a 2.4 m wall, near the player,
short lived.

Worm maths reverses every term:

- Diameter 5.3 m spans roughly 16 texels in cascade 2. The shadow stays
  legible at 100 m plus.
- Length 63 m crosses cascade boundaries during a single breach. Casting
  into 2 cascades leaves the far body section shadowless while the near
  section casts, a visible seam at the 83.6 to 95 m cross-fade band.
- Sun elevation 13 degrees stretches a 10 m arch apex shadow to roughly
  43 m, a 20 m apex to roughly 86 m. The shadow reaches ground far from the
  body, deep into cascade 1 and 2 territory.
- Cost of the third cascade: one extra draw of roughly 13k to 20k triangles
  with spine evaluation per vertex, fragment work trivial, map already
  allocated and cleared every frame. Total shadow cost for the worm: three
  draws, roughly 40k to 60k triangles of vertex work per frame. Terrain
  clipmap shadow draws dwarf this.

Decision: WORM_CASCADES = 3, passed explicitly at registration. Writing the
constant with a comment keeps the choice auditable against CHAR_CASCADES
and WAKE_CASCADES.

## Uniform audit: exact contract for 7b

Two material families. Keep their uniform sets separate and complete.

### Depth materials (three instances, one per cascade)

WGSL declarations in wormDepth.vertex.wgsl, JS uniforms list, and setters
must match name for name:

| Uniform / sampler | Type | Setter | When |
|---|---|---|---|
| lightViewProjection | mat4x4f | ShadowSystem._fitCascade setMatrix | every shadows.update |
| wormCount (or 7a name) | f32 | worm sync, setFloat | every frame |
| wormTime (only if placement reads time) | f32 | worm sync, setFloat | every frame |
| static shape constants from 7a placement | f32 each | creation, setFloat | once |
| wormTex sampler | texture_2d f32 | creation, setTexture | once |

Rules from the audit:

- Depth vertex declares placement uniforms only. Receiver uniforms
  (cascadeMatrices, cascadeSplits, cascadeParams, shadowTexel,
  shadowSoftness, shadowBias, sunDir, sunRadiance, shR, fog set) stay out
  of the depth shader and out of its JS list. A declared uniform missing
  from the JS list, or listed with zero setter, breaks the match rule in
  SNOWFLOW_NOTES.md and risks a compile stall or a silent zero.
- Attributes list carries placement inputs only: position plus wormData
  (spineT, arc, angle, radius per r7-031). Normal, uv and aux stay out,
  matching the character depth trim. Geometry buffers for excluded
  attributes still exist on the mesh; the depth material simply ignores
  them.
- defines: ["WORM_CASCADE " + cascade], forcing a distinct Effect per
  cascade, identical pattern to CHAR_CASCADE, WAKE_CASCADE, SNOW_CASCADE.
- backFaceCulling = false. The mouth is an open ring and the interior
  surface draws in beauty, so depth draws both faces too. Fill cost stays
  small at worm triangle counts.
- Fragment: reuse terrainDepth. The tube is opaque with zero discard, so
  the shared depth writer suffices. The day teeth or mouth membranes gain
  alpha discard in beauty, 7b gains a wormDepth fragment with the identical
  discard test, following the wake precedent.
- Dynamic setters run unconditionally in worm sync, visible or hidden.
  Wake pushes depth uniforms inside _pushUniforms every update. Crystals
  push only while visible and rely on invisibility to skip the RTT draw.
  Unconditional push costs two setFloat calls per depth mat and removes a
  whole stale-uniform failure class on the frame the worm surfaces.

### Beauty material receiving side (verify against 7a, fix inside 7b if missing)

- Uniforms list includes cascadeMatrices, cascadeSplits, cascadeParams,
  shadowTexel, shadowSoftness, shadowBias, sunDir. Samplers include
  cascade0, cascade1, cascade2, bound at creation from shadows.maps[i].
- Fragment includes snowShading first, then snowShadowLookup, and calls
  sunShadow(world, geoN, viewDist, noiseRot) with the geometric normal of
  the drawn tube surface.
- Sync uploads after shadows.update in main.js frame order: bindMatrixArray
  cascadeMatrices from shadows.matrixData, cascadeSplits vec4,
  cascadeParams array4, shadowTexel from shadows.texelSize.
- Starting tuning: shadowSoftness 1.4, shadowBias 0.012, copied from the
  character. The tube is a smooth curved surface, so self-shadow acne shows
  as stripes along the sun-facing flank if bias runs low, and contact
  detachment at the sand line shows if bias runs high. Tune bias in 0.006
  steps at the screenshot gate, one numeric literal per iteration, palette
  step discipline.

## Exact proposed diff

Assumes 7a landed src/worm/worm.js (or the 7a chosen path), lib/worm.wgsl
registered as snowWorm with a wormPoint placement function shared by beauty
vertex, and worm beauty warmUp already present. Adapt file paths and uniform
names to landed 7a names. Structure stays fixed.

1. New file src/shaders/wormDepth.vertex.wgsl:

```wgsl
// Shadow-pass vertex shader for the sandworm.
// Runs the identical wormPoint placement from the shared include, so the
// surface in the depth map is the surface being drawn. Only the projection
// matrix differs from the beauty pass.

#include<snowWorm>

attribute position: vec3f;
attribute wormData: vec4f;

uniform lightViewProjection: mat4x4f;
uniform wormCount: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormPoint(wormTex, uniforms.wormCount,
        vertexInputs.position, vertexInputs.wormData);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);
}
```

Match the wormPoint signature to 7a exactly. Add wormTime to declarations,
JS list and setters only if 7a placement reads time. Identifier check:
wormPoint, wormData, wormTex, wormCount all clear the reserved list.

2. src/shaders/registry.js, two lines:

```js
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
// inside SHADERS:
wormDepthVertexShader: wormDepthVert,
```

Plus the snowWorm include line if 7a has yet to register it.

3. Worm class constructor, after mesh and beauty material creation:

```js
/** How many cascades the worm casts into. See ShadowSystem.registerCaster.
 * Three, unlike the character and wake: a 63 m body crosses cascade
 * boundaries mid-breach and its 13 degree sun shadow runs tens of metres. */
const WORM_CASCADES = 3;

// in constructor:
/** @type {ShaderMaterial[]} */
this._depthMats = [];
shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES);
```

Constructor signature gains the shadows parameter, mirroring Character and
SurfWake. main.js passes the existing shadows instance. Construction order
in main.js stays after ShadowSystem and DepthPass creation, so cascade RTT
registration order holds.

4. Worm class _makeDepthMaterial method:

```js
_makeDepthMaterial(cascade) {
    const mat = new ShaderMaterial(
        "wormDepth" + cascade, this.scene,
        { vertex: "wormDepth", fragment: "terrainDepth" },
        {
            attributes: ["position", "wormData"],
            uniforms: ["lightViewProjection", "wormCount"],
            samplers: ["wormTex"],
            shaderLanguage: ShaderLanguage.WGSL,
            defines: ["WORM_CASCADE " + cascade],
        }
    );
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.dataTex);
    this._depthMats.push(mat);
    return mat;
}
```

5. Worm sync, dynamic depth setters, unconditional:

```js
for (let i = 0; i < this._depthMats.length; i++) {
    this._depthMats[i].setFloat("wormCount", this._count);
}
```

Add wormTime here if placement reads time. Beauty receiver uploads
(cascadeMatrices and friends) join the same sync, after shadows.update.

6. Worm warmUp extension. Seed the parked spine, upload the texture, set
mesh visible, push uniforms, then await every pipeline:

```js
async warmUp() {
    this.seedSpine(/* spawn position and facing */);
    this.dataTex.update(this._texData);
    this.mesh.isVisible = true;
    this.sync(/* camera pos */);
    await whenReady(this.material, "worm material", [this.mesh, false]);
    for (let i = 0; i < this._depthMats.length; i++) {
        await whenReady(this._depthMats[i], this._depthMats[i].name, [this.mesh, false]);
    }
    if (this.prepassMat) {
        await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
    }
}
```

7. main.js wiring: construct worm with shadows argument, await
worm.warmUp() inside the compiling pipelines phase alongside figure, wake
and spells warm-ups, keep the worm mesh visible through the three warm-up
scene.render() frames, then worm.finishWarmUp() beside spells.finishWarmUp()
if the parked worm hides for game start. finishWarmUp hides the mesh and
clears or parks the spine per 7a design. Frame loop calls worm update and
sync after shadows.update, mirroring figure.sync placement.

Zero changes to: shadows.js, shadowLookup.wgsl, terrain, character, wake,
spells, settings, sun values, exposure. One system, one commit, one gate.

## Risks

### NaN

- Spine NaN reaches the depth pass through wormTex. A NaN vertex position
  clips its triangles, so the shadow loses segments silently while beauty
  loses the same segments. A NaN written into cascade depth would poison
  PCSS blocker search across the filter footprint. Rasterisation discards
  NaN-position triangles before fragment writes in practice, and the guard
  belongs upstream regardless: CPU finite check on every spine field before
  texture upload, previous valid spine kept on failure, per r7-031 guard
  rules. WGSL side: divide by max(length, 1e-8), fallback axis under 1e-7
  cross length, wormCount clamped, radiusScale clamped 0.05 to 2.0.
- dt: worm update never divides by dt and never steps with dt 0. The
  controller NaN guard commit 4ebf2bc covers the player. Worm undulation
  phase advances by clamped dt addition only. Uniform values wormCount and
  wormTime stay finite by construction; assert in sync during development.
- Uninitialised spine texture at warmUp: seedSpine runs before first
  upload and before whenReady, following wake _syntheticSpine. Zero-filled
  texture collapses the tube to the origin and still compiles pipelines,
  and a collapsed tube at origin could cast a shadow blob in warm-up frames
  only. Seeded straight spine removes the question.

### Reserved WGSL words

Banned identifiers per SNOWFLOW_NOTES.md: patch, filter, pass, sample, type,
match, move, final, common, varying outside Babylon dialect. Audit every
new name in 7b: wormDepth, wormPoint, wormData, wormTex, wormCount,
WORM_CASCADES, WORM_CASCADE, lightViewProjection. All clear. Watch natural
worm vocabulary during implementation: segment patch, spine sample, mouth
pass all read naturally and all break compile. The failure mode is a 25 s
whenReady stall at boot, caught at the gate, expensive in Anthony time.
Grep the diff for banned words as whole identifiers before push.

### warmUp

- Missing depth mat in the warmUp loop: first breach compiles three depth
  pipelines inside render frames. Measured analogues: 156 ms and 250 ms
  freezes. Loop over _depthMats, never hand-list cascade indices.
- Mesh hidden during the three warm-up frames: shader modules compile,
  render pipelines stay unbuilt, same freeze on first breach. Keep visible,
  retire through finishWarmUp after the frames.
- whenReady label quality: "wormDepth0" style names from mat.name pinpoint
  the failing cascade in the console. Keep the name construction exact.
- Registration timing: registerCaster in the constructor, before warmUp,
  so shadows.update during warm-up pushes lightViewProjection into worm
  depth mats and the warm-up frames rasterise real depth.

### Stock materials

Zero StandardMaterial, zero stock lights, scene ambient stays black.
ShaderMaterial with ShaderLanguage.WGSL only, identical to every existing
caster. A stock material here would compile outside warmUp with zero lights
to shade it, the exact failure class from the black scene audit.

### Height bounds and light volume clipping

Measure before the gate: heightfield.maxHeight plus 6 against maximum worm
apex height in world Y during a full breach near spawn. Apex inside the
bound plus roughly 1.3 m slack: zero change. Apex beyond: shadow truncates
at the light near plane, visible as a shadow with a sliced top edge. Fix
options in order: raise the bound through a second setHeightBounds call
after terrain build with the worm apex included, accepting a deeper light
volume and larger cascadeParams depth range for every receiver; or cap
breach apex height in worm animation. Bound change touches every receiver
penumbra scale, so it earns its own screenshot comparison inside the 7b
gate. Decide from the measured number, record the number in the commit
message.

### Self-shadow acne and contact detachment

Curved tube, grazing sun, PCSS with receiver-plane gradient. Acne stripes
on the sun flank mean bias low. Shadow floating off the sand contact line
means bias high. Start 0.012, tune at gate. Terrain bias 0.022 and wake
0.018 bound the sane range.

### Phantom shadow while submerged or hidden

isVisible false removes the mesh from RTT draws, following wake and crystal
behaviour. Verify at gate: worm fully submerged or hidden casts zero
shadow. A parked spine with visible mesh during gameplay casts a real
shadow of a parked worm, so finishWarmUp state and game-start state must
agree.

### Cost

Three depth draws, roughly 40k to 60k triangles vertex work, trivial
fragment, zero new render targets, zero new textures beyond 7a spine
texture. Frame cost sits far under terrain cascade draws. Overlay cpu rows
plus engine GPU time at gate confirm no regression beyond noise.

## Screenshot gate criteria

Player POV in Anthony Chrome, build and HUD alone prove nothing. All items
required for PASS:

1. Boot completes past loading screen, title and scene render, no black
   scene, console free of whenReady timeout labels.
2. Worm breached or arched beside the player, sun side visible: long shadow
   on sand, attached at the body base, direction matching character shadow
   direction in the same frame.
3. Tube sun flank clean: zero acne stripes, zero banding steps along rings.
4. Sand contact line: shadow meets the body at the surface, zero floating
   gap, zero dark halo ring.
5. Cascade boundary: worm body or its shadow crossing roughly 26 m and
   roughly 95 m view distance shows zero seam, pop or shadow loss on the
   far section.
6. Distant worm past 100 m still casts a legible shadow on the dunes.
7. Character contact shadow and footprint track unchanged from Step 2b plus
   Step 3 gate frame. Golden ridges and sand palette unchanged.
8. Worm submerged or hidden: zero phantom shadow on sand.
9. First breach after boot runs smooth, zero visible freeze frame. Warm-up
   pipeline proof.
10. Mouth shadow reads solid, matching the drawn mouth silhouette.

FAIL on any item: revert, fix one variable, re-gate. Bias tuning iterations
change one numeric literal each.

## Revert point

Single commit for 7b on top of the 7a beauty commit. Revert that one commit
to return to 7a state: worm beauty intact, shadow absent, every other
system untouched, since receivers and ShadowSystem carry zero 7b changes.
Last fully green screenshot gate before worm work: Step 2b plus Step 3,
commits cbfb94a and 86ed9a8 per PROGRESS.md. Emergency revert target if 7a
also breaks: eb53fd1 Step 5 wake state plus Step 6 spells state as gated.
Local tree carries uncommitted work from several steps at writing time, so
the integrator confirms the exact parent hash at commit time and records it
in PROGRESS.md.

## Auditor checklist for the integrator

- [ ] WORM_CASCADES = 3 with reasoning comment.
- [ ] Depth WGSL uniforms, JS uniforms list, setters match name for name.
- [ ] Depth attributes trimmed to placement inputs.
- [ ] defines WORM_CASCADE per cascade, backFaceCulling false.
- [ ] Registry lines for wormDepthVertexShader and snowWorm include.
- [ ] warmUp loops _depthMats with mat.name labels, mesh visible through
      warm-up frames, finishWarmUp after frames.
- [ ] Sync pushes dynamic depth uniforms unconditionally, after
      shadows.update.
- [ ] Beauty receiver set complete: cascade uniforms, samplers, lookup
      include order, softness 1.4, bias 0.012 start.
- [ ] Banned identifier grep clean. Zero stock materials.
- [ ] Apex height measured against heightfield.maxHeight + 6, number
      recorded.
- [ ] NaN guards present CPU and WGSL, dt guard respected.
