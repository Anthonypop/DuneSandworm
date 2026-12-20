# R7 047 Step 7b worm shadow pass: screenshot gate design

Role: screenshot gate designer. Design note only. Zero source edits.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/render/shadows.js in
full, src/character/character.js caster and depth factory ranges,
src/vfx/surfWake.js caster, depth factory, uniform push and warmUp
ranges, src/spells/crystals.js caster ranges, src/terrain/terrain.js
caster and warmUp ranges, src/shaders/wakeDepth.vertex.wgsl,
wakeDepth.fragment.wgsl, terrainDepth.fragment.wgsl,
charDepth.vertex.wgsl, src/shaders/registry.js import and map ranges,
docs/company/r7-031-7a-worm-beauty.md.
Tree check: src/worm does not exist yet. Step 7b depends on the Step 7a
beauty tube landing first, with its spine texture, lib/worm.wgsl
include (snowWorm) and wormSkinPoint shared across passes. Gate state
today: Step 2b plus Step 3 passed in Anthony Chrome, Step 4a, 5 and 6
pushing with gates pending.

## Teach-back: original shadow cascade registration

- src/render/shadows.js: hand-rolled cascaded shadow maps. Three
  cascades, RESOLUTION 2048 each, SPLITS 26, 95, 330 metres. Depth
  lands in R32F colour targets cleared to 1.0, so PCSS in
  lib/shadowLookup.wgsl runs a real blocker search on raw depth.
  Babylon CascadedShadowGenerator stays unused because terrain
  vertices only reach their world positions inside the clipmap vertex
  shader. Every caster depth pass therefore runs the same placement
  code as its beauty pass. Shadow shape equals drawn shape by
  construction, and that equality is the whole design.
- registerCaster(mesh, makeMaterial, cascades) at shadows.js line 153:
  the factory runs once per cascade, each material instance joins
  maps[i].renderList through setMaterialForRendering, and _fitCascade
  pushes lightViewProjection into every registered material for that
  cascade each frame. The depth material contract is one uniform
  named lightViewProjection, plus whatever placement uniforms and
  samplers the caster geometry needs. cascades defaults to all three
  and clamps at CASCADE_COUNT.
- Cascade count per caster is a size decision, documented at line 138
  onward. Terrain registers with no count argument and casts into all
  three. Character (CHAR_CASCADES 2), wake (WAKE_CASCADES 2) and
  crystals (CRYSTAL_CASCADES 2) stop at cascade 1. Reason given in
  code: cascade 2 covers 330 m at roughly 32 cm per texel, a two-metre
  figure spans about two texels there, and the extra re-skin buys a
  grey smudge. Fur skips registration entirely, with the reason
  written beside the call in character.js.
- Character registration, character.js lines 168 to 177: bodyMesh and
  clothMesh each register with a factory returning
  _makeDepthMaterial(name, cascade, isCloth). That factory (line 264
  onward) builds a WGSL ShaderMaterial with vertex charDepth or
  clothDepth, fragment terrainDepth reused, attributes matching the
  skinning inputs, uniforms lightViewProjection plus panelParams for
  cloth, sampler charTex bound once, backFaceCulling false, and a
  define CHAR_CASCADE plus index. The define forces a distinct Effect
  per cascade, so each instance holds its own matrix with zero
  mid-frame uniform juggling. charDepth.vertex.wgsl runs the identical
  skinPoint from the shared snowCharSkin include and projects by
  lightViewProjection. Five lines of shader.
- Wake registration, surfWake.js line 149: same factory shape, vertex
  wakeDepth, its own fragment wakeDepth because the beauty pass
  erodes the crest and the depth pass must discard the same texels.
  Uniforms lightViewProjection, wakeCount, wakeCols, wakeRows,
  wakeTime. Define WAKE_CASCADE plus index. The per-frame uniform
  push loops this._depthMats and sets wakeCount and wakeTime beside
  the beauty push, so depth placement reads the same spine state as
  the drawn wake in the same frame.
- Receiver side already exists everywhere it matters. Terrain, wake,
  character, crystals and water beauty materials all bind cascade0 to
  cascade2 and push cascadeMatrices, cascadeSplits, cascadeParams,
  shadowTexel, shadowSoftness, shadowBias from the ShadowSystem each
  frame. Values in tree: terrain softness 1.8 bias 0.022, wake 1.5
  and 0.018, character 1.4 and 0.012, crystals 1.3 and 0.012, water
  1.4 and 0.03. Step 7b adds a caster only. Zero receiver changes.
- warmUp pattern: wake warmUp lays a synthetic spine, uploads the
  texture, forces the mesh visible, pushes uniforms, then awaits
  whenReady for the beauty material, each depth material by name, and
  the prepass, each with the mesh argument. Terrain warmUp does the
  same loop over its depth materials. A WGSL compile error rejects
  behind the loading screen with the material name in the label,
  inside the 25 s whenReady timeout. SNOWFLOW_NOTES root cause 3 is
  the failure this pattern prevents.
- Light volume fit: _fitCascade solves depth range from
  minHeight/maxHeight set by setHeightBounds (terrain build passes
  heightfield bounds minus 4, plus 6) with MARGIN 12 metres absorbing
  anything standing proud of the baked heightfield. Sun azimuth 118,
  elevation 13.0, frozen. At 13 degrees cot is 4.33, so a 5.3 m tall
  worm body throws its top shadow roughly 23 m across the sand. The
  shadow is a major scene element, sized like a dune shadow.

## Verdict: worm caster plan

Register the worm mesh as a caster into all three cascades,
WORM_CASCADES 3. The size logic in shadows.js points the other way
for this caster: at cascade 2 texel size near 32 cm, a 5.3 m diameter
body spans roughly 16 texels across and 63 m of length stays legible
at 200 m plus. A two-cascade worm loses its tail shadow past the
95 m split and reads as a floating tube at exactly the distances
where the player first spots it. Terrain already proves the
three-cascade cost shape on a far larger mesh.

Cost estimate: 7a geometry budget stays under 20k triangles. Three
depth draws add under 60k triangles per frame of vertex work through
wormSkinPoint (four textureLoad reads plus frame maths per vertex,
wakePoint class cost) and trivial fragment work writing one float.
Rasterised area in cascade 0 can cover a large share of the 2048
target when the body crosses near the camera, and the fragment is a
single store, so fill cost stays small. Expected frame cost sits well
under 0.2 ms on the gate machine class. The gate measures it rather
than trusting the estimate, shot 8 below.

Depth vertex shader mirrors charDepth: include snowWorm, call
wormSkinPoint, project by lightViewProjection, reuse fragment
terrainDepth. The worm beauty pass keeps ring groove detail in the
fragment stage per the 7a plan, so geometry matches across passes
and the depth fragment needs zero discard logic. Any future beauty
vertex displacement (breathing, mouth flare) must enter wormSkinPoint
in the shared include, or the shadow shape drifts from the drawn
shape. That rule goes in the shader header comment at diff time.

Uniform contract for the depth material: lightViewProjection plus
wormCount, sampler wormTex. wormTime stays out while placement is
time independent; adding it later means JS list, WGSL declaration and
setter move together in one diff. Attributes: position, normal,
wormData, matching the 7a beauty attribute list minus uv and aux,
which placement never reads.

## Exact proposed diff

Precondition: Step 7a beauty commit landed and gate passed. One
commit, own push, own screenshot gate. Files: one new shader, two
edited files, zero deletions, zero settings or palette changes.

New file src/shaders/wormDepth.vertex.wgsl:

```wgsl
// Shadow-pass vertex shader for the sandworm.
// Runs the identical wormSkinPoint out of the shared include, so the
// surface in the depth map is the surface being drawn. Placement
// changes belong in lib/worm.wgsl, where beauty and depth share them.

#include<snowWorm>

attribute position: vec3f;
attribute normal: vec3f;
attribute wormData: vec4f;

uniform lightViewProjection: mat4x4f;
uniform wormCount: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormSkinPoint(wormTex, uniforms.wormCount,
        vertexInputs.position, vertexInputs.wormData);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);
}
```

Signature note: wormSkinPoint argument list follows whatever 7a
actually lands. The diff author copies the beauty vertex call site
verbatim and swaps only the projection matrix, charDepth style.

src/shaders/registry.js, import after the crystalDepthVert line:

```js
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
```

src/shaders/registry.js, SHADERS map after the 7a worm entries:

```js
wormDepthVertexShader: wormDepthVert,
```

src/worm/worm.js, constant near the top, beside the spine constants:

```js
/** How many cascades the worm casts into. See ShadowSystem.registerCaster.
 *  All three: a 5.3 m diameter body spans roughly 16 texels even in
 *  cascade 2, where the character spans two. */
const WORM_CASCADES = 3;
```

src/worm/worm.js, constructor after mesh and beauty material setup,
wake line 149 shape:

```js
this._depthMats = [];
shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES);
```

src/worm/worm.js, factory method, character _makeDepthMaterial shape:

```js
_makeDepthMaterial(cascade) {
    const mat = new ShaderMaterial(
        "wormDepth" + cascade, this.scene,
        { vertex: "wormDepth", fragment: "terrainDepth" },
        {
            attributes: ["position", "normal", "wormData"],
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

src/worm/worm.js, uniform push: inside sync, beside the beauty push,
wake _pushUniforms depth loop shape:

```js
for (let i = 0; i < this._depthMats.length; i++) {
    this._depthMats[i].setFloat("wormCount", this._count);
}
```

src/worm/worm.js, warmUp: after the beauty whenReady line, wake
warmUp loop shape. The seeded parked spine from 7a warmUp already
rasterises real triangles, so zero synthetic spine work is needed:

```js
for (let i = 0; i < this._depthMats.length; i++) {
    await whenReady(this._depthMats[i], this._depthMats[i].name, [this.mesh, false]);
}
```

ShadowSystem needs zero changes. main.js needs zero changes. The
constructor already receives shadows per the 7a plan.

## Risks

- NaN spine history, shadow edition: the depth pass runs the same
  wormSkinPoint, so a NaN station writes NaN depth into the R32F
  cascade targets. PCSS blocker search then reads NaN across its
  whole penumbra footprint on the terrain receiver, which can smear
  black or white over a large sand area even on frames where the
  beauty tube itself looks broken in an obvious way. Worse, a NaN
  depth texel persists only while the spine stays poisoned, and the
  7a eight-rule guard (dt check, clamped sim dt, finite validation
  before history writes, facing basis fallback, teleport reseed,
  pre-upload finite scan of all 1536 texData values, WGSL length
  guards, seeded straight spine) is the load-bearing defence for
  beauty and shadow alike. Step 7b adds zero new dt paths and zero
  new divisions. Gate shot 6 re-tests the dt 0 title wait with the
  caster live.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common, varying outside Babylon dialect. Worm shadow
  vocabulary traps: shadow pass as an identifier, spine sample, sand
  patch under the belly. The proposed shader declares only
  lightViewProjection, wormCount, wormTex, wormTexSampler, world.
  Grep the new file against the banned list before commit. Babylon
  compiles WGSL at runtime, so build success proves nothing and
  warmUp is the compile gate. The patch incident in SNOWFLOW_NOTES
  root cause 2 is the precedent.
- warmUp omission: depth materials created in the constructor compile
  on first cascade render unless warmUp awaits them. First cascade
  render happens inside the first real frame, which is root cause 3
  pattern with custom materials. The warmUp loop in the diff is
  mandatory, and gate shot 1 checks the loading screen completes
  with zero console WGSL errors. A compile failure must stop loading
  with wormDepth0, wormDepth1 or wormDepth2 named in the label.
- Stock materials: zero StandardMaterial anywhere in this diff. The
  scene holds zero stock lights. Custom WGSL ShaderMaterial only,
  character and wake style.
- Self-shadow acne on the hide: the worm receives its own shadow
  through the beauty material cascade lookup. Receiver values come
  from the 7a sync push; starting point softness 1.5, bias 0.018
  copied from wake, terrain at 1.8 and 0.022 as the outer bound.
  Ring grooves are fragment normal detail, so acne would show as
  stripes following groove phase on the sun side. Tuning after the
  gate is numeric only, one constant per commit, palette step rule.
  Peter-panning (shadow detached from the belly contact line) is the
  opposite failure and means bias ran too high.
- Height bounds margin: MARGIN 12 in _fitCascade absorbs casters
  standing proud of the heightfield bounds. Parked worm top sits
  5.3 m over local sand, comfortably inside. A later breach arc
  lifting the head more than roughly 12 m over the heightfield max
  height clips out of the light volume and the head shadow vanishes
  while the body shadow stays. Flag for the breach slice: revisit
  setHeightBounds or MARGIN there, with its own gate. Step 7b scope
  stays parked body only.
- Cascade transition seams: splits at 26 and 95 m with slice overlap
  factor 0.88 and cross-fade in the lookup. A 63 m body crosses both
  splits in a single frame at spawn framing, so a seam shows as a
  step in shadow darkness or edge width along the body shadow.
  Gate shot 5 walks the camera across both splits watching the
  shadow, character shadow as the reference for normal behaviour.
- Visibility coupling: hiding the worm mesh for a later burrow state
  must also remove its shadow. Whether Babylon renderList rendering
  honours isVisible for these targets gets verified empirically at
  the gate (shot 7) rather than assumed from docs. If the shadow
  survives a hidden mesh, the fix is a setVisible method toggling
  renderList membership, in its own diff.
- Culling flags: identity flag quartet from 7a (alwaysSelectAsActiveMesh,
  isPickable false, freezeWorldMatrix, doNotSyncBoundingInfo) must
  already be on the mesh. Missing flags give a body vanishing at some
  camera angles while its shadow stays, or the reverse. Gate shot 4
  orbits a full circle checking body and shadow together.

## Screenshot gate criteria

Player POV in Anthony Chrome, console open, real frames, sun frozen
at azimuth 118 elevation 13. Build output and HUD state count for
nothing. Every shot passes. Any failure reverts the 7b commit only
and reports console text verbatim in PROGRESS.md.

1. Boot: loading completes, console shows zero WGSL errors, zero
   whenReady rejection, zero NaN warnings. Spawn frame lit: sand
   dunes, golden ridges, hooded character, parked worm, worm shadow
   on sand in the same frame. No black region anywhere.
2. Shadow direction and length: shadow falls away from the sun
   bearing, length consistent with a 5.3 m body at 13 degree sun,
   roughly four body diameters of throw from the top of the back.
   Shadow shape follows body curve, head end wider than tail end,
   mouth rim shadow readable where the head lifts clear of sand.
3. Contact: darkening touches the belly line along the full body
   length with zero bright gap between hide and shadow, and zero
   shadow bleeding up the sun side of the hide. Sun side ring grooves
   show shading detail with zero acne stripes. Shadow edge softness
   sits between character shadow and dune shadow softness in the
   same frame.
4. Orbit: full circle around the worm at roughly 20 m. Body and
   shadow stay drawn at every angle, shadow stays attached through
   the turn, zero edge crawl or shimmer at rest, TAA settles clean.
5. Cascade crossings: walk W away from the worm past 26 m, then past
   95 m, watching the body shadow the whole way. Shadow darkness and
   edge width change gradually with zero visible step line across
   the shadow at either split. At 120 m plus the full body shadow
   still reads on the sand, tail included. This shot is the
   three-cascade verdict: a missing tail shadow here fails the gate
   and sends WORM_CASCADES back for review.
6. Regression and dt guard: title screen wait 10 seconds, click, W
   for 5 seconds. Frame stays lit, footprint track forms, wake and
   character shadows behave as in the Step 2b plus Step 3 gate shot,
   worm shadow stable while parked. Zero black frame, zero smear.
7. Visibility coupling: hide the worm from the console (mesh
   isVisible false, or the 7a setVisible if one landed), one frame,
   screenshot. Shadow gone with the body. Restore visibility, shadow
   returns in the next frame. Result recorded either way; a
   surviving shadow opens the renderList fix diff before any burrow
   slice.
8. Cost: frame time readout or browser performance overlay at spawn
   framing, worm shadow in view, compared against the 7a gate frame
   at the same framing. Added cost under 0.5 ms per frame passes.
   Anything over opens a profiling note before Step 7c work starts.

## Revert point

Step 7b lands as its own commit after the Step 7a beauty gate passes.
Revert target: the Step 7a beauty commit, named at integration time.
Proven green today: Step 2b commit cbfb94a plus Step 3 commit
86ed9a8, gate passed in Anthony Chrome, with Step 4a c0f3038, Step 5
eb53fd1 and Step 6 pushing. Any 7b gate failure reverts the single
7b commit, keeps the beauty tube, and records the failing shot number
plus console text in PROGRESS.md.
