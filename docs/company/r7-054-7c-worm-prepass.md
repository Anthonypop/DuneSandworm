# R7 054 Step 7c worm depth prepass: WGSL reserved-word auditor

Role: WGSL reserved-word auditor. Design note only. Zero source edits.
Gate state from PROGRESS.md: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome (sand dunes, golden ridges, hooded character,
footprint track, no black scene). Step 4a stillsuit palette pushing now,
commit c0f3038, gate pending. Step 5 wake and Step 6 spells pushing,
gates pending. Step 7c lands after Step 7a worm beauty and Step 7b worm
shadow each pass a screenshot gate, per SNOWFLOW_NOTES.md safe diff
rules: one system at a time, own commit, own screenshot gate.
Tree check: src/worm does not exist yet. This note assumes the 7a shape
from r7-031 and r7-041: spine data texture wormTex, shared include
lib/worm.wgsl registered as snowWorm, one wormSkinPoint surface
function called by beauty, shadow depth and prepass vertex shaders.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/render/depthPass.js,
src/shaders/prepass.fragment.wgsl, terrainPrepass, charPrepass,
clothPrepass, wakePrepass vertex plus fragment, crystalPrepass,
src/character/character.js registerPrepass and warmUp,
src/vfx/surfWake.js registerPrepass, uniform sync and warmUp,
src/spells/crystals.js and spellSystem.js registerPrepass,
src/terrain/terrain.js makePrepassMaterial and warmUp,
src/shaders/registry.js, src/main.js build, warm-up and loop order,
src/post/postChain.js jitter and focus, src/shaders/post/taa, dof,
shafts and ssr fragment shaders, src/shaders/lib/postCommon.wgsl,
src/core/gpuUtil.js whenReady.

## Verdict

Ship 7c as one small additive diff: one new vertex shader
wormPrepass.vertex.wgsl, two registry lines, one registerPrepass
method plus uniform sync plus warmUp line inside the worm module, and
one registration line in main.js. The fragment stage reuses the shared
prepass fragment. vMask writes 0, matte hide. Every new WGSL
identifier in this plan passes the reserved-word audit below. The
slice stays revertible by removing the single registration line.

## Teach-back: original depth prepass

### The pass owner, src/render/depthPass.js

- DepthPass owns one RenderTargetTexture named scenePrepass, full
  render size, RGBA16F, nearest sampling, clamp wrap, depth buffer
  on, refreshed every frame, pushed into scene.customRenderTargets at
  construction. main.js constructs ShadowSystem first and DepthPass
  second, so custom target order runs cascades, then prepass, then
  beauty. Construction order is the schedule.
- Clear colour is DEPTH_FAR 9000 in red, zero elsewhere. Sky pixels
  read as background to every consumer with zero extra mask.
  postCommon.wgsl mirrors the value as POST_FAR and isBackground
  tests z over half of it.
- Channel contract: r holds linear view depth in metres, the
  clip-space w carried as a varying. g holds the specular mask, 0
  matte, 1 mirror ice. ba stay spare. Half float relative precision
  2^-11 gives roughly 5 mm error at 10 m, far under consumer needs.
- Nearest sampling is deliberate. A bilinear tap across a silhouette
  returns a depth belonging to neither surface and draws a halo of
  wrong occlusion around every edge.
- registerCaster(mesh, material) pushes the mesh into the render
  list, binds the material through setMaterialForRendering, and
  records the material for warmUp and dispose. The material declares
  viewProjection and Babylon binds the active camera matrix. During
  the prepass render that matrix carries the same temporal jitter the
  beauty pass uses, so depth and colour line up to the subpixel.
- DepthPass.warmUp loops every registered material and awaits
  whenReady with the matching render list mesh. main.js awaits
  depthPass.warmUp behind the loading screen, after sky material and
  before post passes. A WGSL compile error rejects with a named
  label inside the 25 s whenReady timeout in gpuUtil.js.
- Babylon DepthRenderer stays unused for a stated reason: terrain,
  character, wake and crystals all place vertices in vertex shaders
  from data textures. A generic depth pass would rasterise
  undisplaced lattices. Each caster registers the vertex program it
  is actually drawn with. The worm has the same property and obeys
  the same rule.

### Character caster

- Character.registerPrepass builds two ShaderMaterials, charPrepass
  for the body and clothPrepass for the garments, both with the
  shared prepass fragment, shaderLanguage WGSL, backFaceCulling
  false. Body attributes: position, boneIdx, boneWt. Cloth
  attributes: position alone, plus panelParams uniform. Both bind
  charTex once at construction. Uniforms list holds viewProjection,
  cloth adds panelParams.
- charPrepass.vertex.wgsl includes snowCharSkin and calls the
  identical skinPoint the beauty and shadow vertex shaders call.
  clothPrepass runs the identical sampleCloth reconstruction. Shape
  parity holds by construction through the shared include.
- Both write vViewZ from clip.w and vMask 0.0. Fur registers zero
  times: an alpha-tested 22-shell pass would buy a fractionally
  fuzzier hood rim edge at real cost. The exception carries its
  reason in code.
- Character.warmUp awaits body, cloth, fur, every shadow depth
  material, then every prepass material with its mesh argument.
  Prepass pipelines compile twice over, once here and once in
  DepthPass.warmUp. Redundant coverage is the house style.

### Wake caster

- SurfWake.registerPrepass builds one ShaderMaterial named
  wakePrepass with a private fragment stage, attributes position,
  uniforms viewProjection, wakeCount, wakeCols, wakeRows, wakeTime,
  sampler wakeTex, backFaceCulling false. wakeCols and wakeRows set
  once as constants. wakeCount and wakeTime sync per frame in
  _pushUniforms, identical values to beauty and shadow depth.
- wakePrepass.vertex.wgsl includes snowNoise and snowWake, divides
  column and row by max(cols - 1.0, 1.0) and max(rows - 1.0, 1.0),
  calls the identical wakePoint and wakeScalars, and carries vQ,
  vAlong, vAge, vTime, vViewZ varyings. The private fragment runs
  the identical wakeEroded discard the beauty fragment runs, then
  writes vec4f(vViewZ, 0.0, 0.0, 1.0). Discard parity is the one
  reason a caster needs a private prepass fragment.
- Stated reasons the wake belongs in the prepass: largest moving
  object in frame, so the temporal resolve needs its depth to
  reproject anything in front of it, and a two-metre wall ought to
  occlude the trench beside it. The worm argument is the same
  argument at larger scale.
- SurfWake.warmUp lays a synthetic straight spine, uploads the
  texture, forces the mesh visible, pushes uniforms, then awaits
  beauty, shadow depth materials and prepass. Real triangles
  rasterise behind the loading screen.

### Spells caster

- SpellSystem.registerPrepass registers the crystals alone.
  Crystals.registerPrepass builds crystalPrepass vertex plus shared
  prepass fragment, attributes position, uniforms viewProjection,
  sampler crystalTex, backFaceCulling false.
- crystalPrepass.vertex.wgsl includes snowNoise and snowCrystal,
  calls the identical crystalPoint growth curve, writes vViewZ from
  clip.w and vMask 1.0. Crystals are the sole non-zero mask writer.
  Ice is the sole mirror in a field of matte sand, and the
  reflection pass early-outs on the mask.
- The water body registers zero times. Translucent refractive water
  writing depth would tell every screen-space consumer the sand
  behind it is absent. Spray and sky likewise stay out. The rule:
  opaque solid geometry registers, translucent and alpha geometry
  stays out, with fur as the documented cost exception.
- Crystals.warmUp awaits the prepass material with mesh argument
  when prepassMat exists.

### Terrain caster, for scale

- Terrain.makePrepassMaterial mirrors the beauty placement uniforms
  name for name: cameraPos, lodCenter, baseSpacing, gridHalfN,
  worldOrigin, worldSize, heightRes, windAngle, sastrugiAmp,
  deformCenter, deformSize, deformDepthScale. terrainPrepass vertex
  runs byte-identical clipmap placement, fine layer and deformation
  from the same includes, writes vViewZ from clip.w and vMask from
  the ice channel. Per-frame sync in terrain.update pushes the
  identical values into beauty and prepass materials.
- Lesson for 7c: every uniform that moves a vertex in the beauty
  pass joins the prepass uniforms list with the identical setter
  value. Shading-only uniforms stay out. Placement parity is the
  whole contract.

### Shared fragment, prepass.fragment.wgsl

- Sixteen lines. Varyings vViewZ and vMask in, colour out as
  vec4f(vViewZ, vMask, 0.0, 1.0). Every caster with zero fragment
  discard shares it: terrain, character body, cloth, crystals. The
  wake carries a private fragment for erosion discard parity.
- 7a worm beauty uses zero fragment discard. Teeth, mouth interior
  and lip are solid geometry slots. The worm therefore shares the
  prepass fragment. A later slice adding alpha discard to worm
  beauty adds a private wormPrepass fragment copying the wake shape
  in that same commit, with discard parity judged at that gate.

### TAA and DoF interaction

- postChain.update runs after the rig moves and before scene.render.
  It records the unjittered view-projection for reprojection, then
  adds the Halton jitter into projection elements m[8] and m[9] and
  freezes the projection matrix. Prepass and beauty both read the
  frozen jittered matrix at render time. A worm prepass vertex
  declaring viewProjection inherits the jitter for free. Any worm
  code path recomputing its own projection would break subpixel
  alignment and boil at the silhouette. 7c adds zero matrix code.
- TAA resolve reads depthTex red, subtracts jitterNdc from the ray,
  reconstructs world position from min(z, POST_FAR), projects into
  last frame through prevViewProj, and variance-clips history.
  Reprojection is depth-based with zero motion vectors. Moving
  objects refuse history through the neighbourhood clip. The worm
  is large, slow and high contrast against sand: correct worm depth
  gives history rejection a clean silhouette to clip against, and
  gives sand pixels in front of the body the right world position.
  Missing worm depth would reproject worm pixels at dune depth and
  smear sand history across the hide during camera motion.
- DoF reads depthTex red, computes circle of confusion against
  focusDist, which eases toward rig.distance, roughly 6.2 m at
  rest. Near ramp runs from focus times 0.55 down to focus times
  0.16. Far ramp runs 130 m to 620 m in absolute metres. Gather taps
  weight by each tap own confusion, so blurred background stays off
  sharp foreground. A worm under the rider sits near the focal
  plane and stays sharp. A head rearing toward camera picks up near
  blur. A tail at 60 m stays sharp. Correct worm depth keeps the
  blur boundary on the silhouette. Missing worm depth would blur
  the body at dune distance and bleed sharp dune colour across the
  hide edge.
- Light shafts march depthTex and count background texels toward
  the sun. A breaching worm against the sun must occlude shafts.
  SSR gates on mask g at 0.02 and marches depth for hits. Worm
  vMask 0 keeps reflections off the hide and keeps the march cost
  at zero over worm pixels. A mask error here would mirror the sky
  across the whole body.

## Reserved-word audit

### Why this slice carries the risk

SNOWFLOW_NOTES.md black scene cause 2: a sand shader variable named
patch failed WGSL compile, warmUp rejected, terrain never drew. The
original lib/terrain.wgsl line 219 carries the warning in code:
scour, chosen over patch, since patch is a reserved keyword in WGSL.
WGSL compiles at runtime in Babylon. Build success proves zero. The
audit below runs before commit, and the labelled whenReady await
turns any surviving error into a named loading failure.

### Audit scope

Every identifier the 7c diff introduces or touches, in every
position WGSL treats as an identifier:

- Attribute names, uniform names, sampler names and sampler
  companion names.
- Varying names, struct names, struct field names, function names,
  function parameter names, local variable names, constant names.
- Define names passed through ShaderMaterial defines.
- Include names and shader store keys, audited as hygiene even
  though Babylon resolves them as JS strings.
- JS strings naming shaders and materials, audited for grep clarity.
  A reserved word inside a JS string compiles fine. A reserved word
  as a WGSL identifier fails. Keeping both clean keeps the grep
  signal trustworthy.

### Banned categories

Category 1, project banned list from SNOWFLOW_NOTES.md:
patch, filter, pass, sample, type, match, move, final, common.
varying joins the list outside Babylon dialect declaration position.

Category 2, WGSL keywords, never identifiers:
alias, break, case, const, const_assert, continue, continuing,
default, diagnostic, discard, else, enable, false, fn, for, if, let,
loop, override, requires, return, struct, switch, true, var, while.

Category 3, WGSL reserved words with worm vocabulary exposure:
abstract, active, as, async, await, cast, class, delete, do, enum,
export, extends, fallthrough, finally, from, get, goto, impl,
import, inline, instanceof, interface, layout, macro, module, mut,
namespace, new, package, priv, protected, public, readonly,
register, resource, self, set, shared, sizeof, smooth, static,
super, target, template, this, trait, try, catch, typedef, typeof,
union, use, using, virtual, volatile, where, with, writeonly, yield.

Category 4, WGSL predeclared enumerants, never identifiers:
read, write, read_write, function, private, workgroup, uniform,
storage, perspective, linear, flat, center, centroid, sample,
position, front_facing, frag_depth, vertex_index, instance_index,
sample_index, sample_mask. Three of these, uniform, position and
sample, need care: uniform and position appear in existing shaders
in Babylon dialect positions only, and sample appears in existing
code only inside compound names such as textureSampleLevel and
sampleCloth, whole identifiers distinct from the banned token.

Category 5, Babylon dialect tokens, legal in declaration prefix
position alone, matching existing shader style exactly:
attribute, varying, uniform. Each hit in a new file must sit at
line start as a declaration prefix. Any other position fails audit.

Category 6, builtin type and function names, shadowing banned by
project hygiene:
bool, f32, i32, u32, vec2f, vec3f, vec4f, mat4x4f, array, sampler,
texture_2d, length, distance, normalize, dot, cross, reflect,
refract, mix, clamp, min, max, abs, floor, fract, sin, cos, pow,
exp, log, sqrt, sign, step, smoothstep, select, all, any, dpdx,
dpdy, textureLoad, textureSample, textureSampleLevel,
textureDimensions. smoothstep is a legal builtin call. A local
named smooth is a reserved-word error. The pair is the sharpest
trap in worm easing code.

Category 7, Babylon generated names, redeclaring banned:
input, vertexInputs, vertexOutputs, fragmentOutputs, uniforms,
VertexInputs, FragmentInputs, FragmentOutputs. The main function
signature copies charPrepass exactly:
fn main(input: VertexInputs) -> FragmentInputs.

Category 8, double underscore anywhere in an identifier. WGSL
reserves double-underscore names. JS fields such as _prepassMats
stay in JS. WGSL names carry zero leading underscores and zero
double underscores.

Case rule: WGSL is case sensitive, so Patch and PATCH are distinct
tokens from patch. Project audit bans every case variant anyway.
The grep runs case-insensitive. A reviewer reading PATCH in a
define should never wonder.

Compound rule: a banned token inside a longer camelCase or
snake_case identifier is a distinct whole identifier and compiles.
patchMask, patchTone, prepass, wormPrepass, registerPrepass in JS,
textureSampleLevel and sampleCloth all pass. Project preference
still favours names keeping the grep output at zero lines, so new
worm names avoid banned substrings where a clean synonym exists.

### Worm vocabulary traps, banned name to safe name

- patch, sand patch on hide: dustTone, sandTone. patchTone
  compiles and stays a second choice.
- sample, spine sample: station, wormStation, stationIdx.
- filter, filter width: grooveWidth, easeWidth.
- smooth, smoothing factor: wormEase, eased, easeK. smoothstep
  calls stay legal.
- pass, beauty pass variable: stage, wormStage. prepass and
  wormPrepass compile as whole tokens and stay in use as shader
  names, matching house style.
- type, slot type: slotId, wormSlot.
- match, frame match flag: wormAligned.
- move, movement amount: wormTravel, travelM.
- final, final station: tailEnd, wormTail.
- common, common tone: wormBaseTone.
- active, worm active flag: wormLive.
- static, parked flag: wormParked.
- shared, shared frame: wormFrame, spineFrame.
- register, WGSL helper: wormBind. registerPrepass stays a JS
  method name, matching character, wake and crystals.
- flat, linear, center, perspective: bellySide, spinePos,
  viewDepth, vViewZ.
- private, storage, function, read, write: wormLocal, wormStore,
  wormFn is ugly, use descriptive verb names such as wormSkinPoint.
- set, get, ref, from, where, with, use, new, delete, export,
  import, module, package, target, template, this, self, super,
  virtual, volatile, inline, macro, layout, interface, namespace,
  enum, union, cast, sizeof, typeof, trait, impl, mut, async,
  await, class, extends, instanceof: worm-prefixed descriptive
  names, for example wormTargetPos, wormClassId becomes wormKindId.
- length, distance, normalize as locals: wormLength, wormDist,
  wormDir. Builtin calls length(), distance(), normalize() stay
  legal and expected inside lib/worm.wgsl frame maths.
- Struct fields: spinePos, spineRight, spineUp, radiusScale,
  mouth01 pass. Fields named center, type, sample or pass fail.
- Defines: WORM_PREPASS and WORM_STATION_COUNT pass.
  SAMPLE_COUNT and PATCH_COUNT fail review on sight.
- Attributes: position, normal, uv, aux, wormData pass. An
  attribute named sample, type, patch, filter, move, final, common,
  active, static, shared, smooth, flat, linear or center fails.

### Approved identifier list for 7c

Each name checked against categories 1 to 8. All clear:

- Shader and material names: wormPrepass, wormPrepassVert as the JS
  import binding, wormPrepassVertexShader as the store key, prepass
  as the shared fragment name, snowWorm as the include name.
- Attributes: position, wormData.
- Uniforms: viewProjection, wormCount, wormTime. wormMouth joins
  the list only if mouth opening moves vertices in the beauty pass.
- Samplers: wormTex, wormTexSampler. The companion suffix pattern
  copies wakeTex plus wakeTexSampler exactly.
- Varyings: vViewZ, vMask, copied from prepass.fragment.wgsl.
- Locals: wormWorld, wormClip.
- Function and types: main, input, VertexInputs, FragmentInputs,
  vertexInputs, vertexOutputs, uniforms, vec4f, f32, mat4x4f,
  texture_2d, sampler. Each matches existing prepass shaders.
- JS names: registerPrepass, prepassMat, _prepassMats pattern from
  character, Sandworm, worm. JS reserved words differ from WGSL
  reserved words. JS names still avoid patch, sample and filter as
  bare identifiers so cross-language grep stays readable.

### Audit commands, run pre-commit

Strip comments first, since comments legitimately discuss banned
words, terrain.wgsl line 219 being the precedent. WGSL carries zero
string literals, so comment stripping is sound here.

```sh
sed 's://.*::' src/shaders/wormPrepass.vertex.wgsl \
    src/shaders/lib/worm.wgsl | grep -nwiE \
  '\b(patch|filter|pass|sample|type|match|move|final|common|smooth|active|static|shared|register|flat|linear|perspective|center|centroid|private|storage|function|read|write|set|get|ref|from|where|with|use|using|new|delete|export|import|module|package|protected|public|readonly|writeonly|resource|target|template|this|self|super|virtual|volatile|inline|macro|layout|interface|namespace|enum|union|cast|sizeof|typeof|trait|impl|mut|async|await|class|extends|instanceof|do|try|catch|finally|throw|goto|fallthrough|alias|break|case|const_assert|continuing|default|diagnostic|discard|enable|requires|struct|switch|override)\b|__'
```

Expected output: zero lines. One deliberate omission: prepass
contains the substring pass and word-boundary matching keeps
wormPrepass clean. A hit on a compound name means the name needs a
rename for grep hygiene even where WGSL would compile it.

Dialect position check:

```sh
grep -nE '\b(attribute|varying|uniform)\b' \
    src/shaders/wormPrepass.vertex.wgsl
```

Expected output: declaration lines alone, each token at line start
followed by an approved identifier. The same check on existing
prepass shaders returns declaration lines alone. I ran the banned
word grep over prepass.fragment, charPrepass, clothPrepass,
wakePrepass vertex plus fragment, crystalPrepass and
terrainPrepass: zero banned identifier hits, dialect tokens in
declaration position alone. The existing casters are the reference
implementation of this audit.

Builtin shadow check:

```sh
sed 's://.*::' src/shaders/wormPrepass.vertex.wgsl | grep -nwE \
  '(let|var|const|fn) (length|distance|normalize|dot|cross|mix|clamp|select|step|sign|fract|floor|sample|filter|patch|pass|type|move|final|common|smooth|active|static|shared|center|flat|linear)\b'
```

Expected output: zero lines.

## Exact plan and diff

Precondition: 7a beauty gate passed and 7b shadow gate passed.
wormSkinPoint signature follows whatever 7a lands. The code below
uses the r7-041 signature plus wormCount from the r7-031 contract.
If 7a lands a different parameter list, copy the beauty call
argument for argument and keep every identifier from the approved
list. Placement uniform parity decides the uniforms list: every
uniform wormSkinPoint reads in beauty joins prepass with the
identical setter value.

### New file: src/shaders/wormPrepass.vertex.wgsl

Mirror charPrepass shape, wakePrepass uniform discipline:

```wgsl
// Depth-prepass vertex shader for the sandworm. Same wormSkinPoint
// as the beauty pass and the shadow pass, from the same include.
// vMask 0: matte hide, reflection pass stays off the body.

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
    let wormWorld = wormSkinPoint(wormTex, vertexInputs.position,
        vertexInputs.wormData, uniforms.wormCount, uniforms.wormTime);
    let wormClip = uniforms.viewProjection * vec4f(wormWorld, 1.0);
    vertexOutputs.vViewZ = wormClip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = wormClip;
}
```

Notes on the shader:

- Attributes trim to placement inputs alone: position plus
  wormData. Normal and uv stay out, matching charDepth trimming
  bone data to placement needs. Aux joins only if wormSkinPoint
  reads aux in beauty.
- Zero division, zero normalize, zero new maths in this file.
  Denominators live inside lib/worm.wgsl with wake guard shape,
  max(denominator, 1.0) and length floors, shared by beauty, shadow
  and prepass through the one include.
- vViewZ comes from wormClip.w, identical construction to every
  existing caster. Zero depth reconstruction, zero clamp added
  here. A clamp in prepass alone would split prepass depth from
  beauty depth. Finite guarantees belong at the spine source.
- If mouth opening moves jaw vertices through a wormMouth uniform
  in beauty, wormMouth joins the uniforms list, the WGSL
  declarations and the sync setters in this same diff. Geometry
  parity covers every placement input, mouth included.

### Edited file 1: src/shaders/registry.js, added lines only

Import beside the other prepass imports:

```js
import wormPrepassVert from "./wormPrepass.vertex.wgsl?raw";
```

SHADERS entry after crystalPrepassVertexShader:

```js
wormPrepassVertexShader: wormPrepassVert,
```

Zero new include entries. snowWorm arrives with 7a. Zero fragment
entry. The shared prepass fragment already sits in the store.

### Edited file 2: src/worm/worm.js, added lines only

Method mirroring Crystals.registerPrepass, wake uniform list:

```js
registerPrepass(depth) {
    const mat = new ShaderMaterial(
        "wormPrepass", this.scene,
        { vertex: "wormPrepass", fragment: "prepass" },
        {
            attributes: ["position", "wormData"],
            uniforms: ["viewProjection", "wormCount", "wormTime"],
            samplers: ["wormTex"],
            shaderLanguage: ShaderLanguage.WGSL,
        }
    );
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.dataTex);
    this.prepassMat = mat;
    depth.registerCaster(this.mesh, mat);
}
```

backFaceCulling false matches every existing caster and covers the
open mouth rim, the mouth interior visible through the rim, and
tail tip winding. The depth buffer in the prepass target resolves
the nearest surface along each camera ray, so buried segments lose
to terrain depth where terrain sits nearer the camera.

Uniform sync inside the existing per-frame push, wake loop shape,
identical values to beauty and shadow depth:

```js
if (this.prepassMat) {
    this.prepassMat.setFloat("wormCount", this._count);
    this.prepassMat.setFloat("wormTime", this._clock);
}
```

viewProjection stays owned by Babylon camera binding. Worm code
sets zero matrix uniforms for prepass. wormCount and wormTime read
the identical fields beauty receives. Stale prepass uniforms would
write depth for an older spine shape and tear TAA history at the
silhouette.

warmUp extension after the beauty and shadow depth awaits,
crystals shape:

```js
if (this.prepassMat) {
    await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
}
```

7a warmUp already seeds the spine, uploads wormTex, forces the mesh
visible and pushes uniforms before the beauty await, so the prepass
material compiles against real tube triangles behind the loading
screen. DepthPass.warmUp then compiles the registered material a
second time through the render list. dispose gains prepassMat
disposal beside the other materials, matching DepthPass.dispose
ownership of registered materials. Guard every prepassMat touch
with an existence check, wake and crystals style, so the emergency
registration removal below stays a one-line change.

### Edited file 3: src/main.js, one added line

After the worm construction line from 7a:

```js
worm.registerPrepass(depthPass);
```

Registration order in the render list runs terrain, character body,
cloth, wake, crystals, worm. Order carries zero correctness weight
for opaque casters, since the target depth buffer resolves nearest
surface per pixel. Registration before the warm-up phase carries
full weight: DepthPass.warmUp iterates the render list, and main.js
awaits it behind the loading screen. A registration placed after
that await would compile wormPrepass inside a render frame.

### Files with zero edits in 7c

src/render/depthPass.js, src/post/postChain.js, every post shader,
terrain, character, wake, spells, settings. Sun azimuth 118,
elevation 13.0, intensity 4.2, exposure 0.105 stay frozen. TAA and
DoF settings stay frozen. The worm enters the existing depth
contract exactly as character, wake and crystals already do.

## Risks

- Reserved WGSL word: top risk for this slice, patch incident as
  precedent. Mitigation stack: approved identifier list, three
  audit greps pre-commit with zero-line expectation, labelled
  whenReady await turning a survivor into a named loading failure,
  screenshot gate with console open. Build success counts for zero.
  Babylon compiles WGSL at runtime.
- NaN: SNOWFLOW_NOTES.md root cause 1. dt 0 division poisoned lean,
  carve, camera roll and the view matrix. Clamp and damp pass NaN
  through forever. 7c adds zero dt handling and zero division.
  Protection comes from 7a: safeDt rule, finite input checks,
  seeded spine, pre-upload finite scan before dataTex.update.
  Prepass reads the identical wormTex through the identical
  wormSkinPoint, so a finite spine gives finite vViewZ by
  construction. Failure mode at worm scale: one NaN station writes
  NaN vViewZ across a large screen area, TAA reconstruction and DoF
  confusion maths inherit NaN, and the post chain can black a frame
  beauty rendered fine. That isolation property is exactly why 7c
  lands as its own slice after beauty and shadow gates pass.
- warmUp: skipping the worm warmUp line plus late registration
  compiles wormPrepass inside the first ride frame, repeating black
  scene cause 3 shape with a custom material. Registration in
  main.js construction order plus the worm warmUp await plus
  DepthPass.warmUp loop plus three real boot frames bind the
  pipeline four times over before play. Keep the whole stack.
- Stock materials: zero StandardMaterial anywhere in the worm
  module. Scene holds zero stock lights, ambient colour black. A
  stock material compiles first inside render frames and shades
  black or throws. Custom WGSL ShaderMaterial alone, character,
  wake and crystals style, explicit attributes, uniforms and
  samplers lists matching WGSL declarations name for name. A
  declared uniform with a missing setter, or a JS list entry with a
  missing WGSL declaration, risks compile or bind failure at
  warmUp. Checklist for this diff: viewProjection bound by Babylon,
  wormCount and wormTime set in sync, wormTex bound at
  construction, wormTexSampler declared as companion.
- Uniform parity drift: a placement uniform added to beauty in a
  later slice, mouth opening being the known candidate, must join
  shadow depth and prepass in that same diff. Symptom of drift:
  TAA boiling on the moving jaw edge and a DoF boundary floating
  off the silhouette while beauty looks correct. Review rule: any
  diff touching wormSkinPoint inputs greps wormDepth and
  wormPrepass in the same review.
- Hidden and buried states: wake and crystal meshes start invisible
  and still register as casters. Verify on screen that a hidden
  worm writes zero prepass depth and a buried tail loses to terrain
  depth along shared camera rays. Crest edges are the leak
  candidate. If visibility alone fails to gate the custom target,
  gate through setEnabled or spine collapse below terrain, and
  record which mechanism the screenshot proved.
- Contact line depth fight: belly resting on sand puts worm depth
  and terrain depth within half-float precision of each other along
  the contact line. Nearest sampling plus TAA variance clipping
  should hold the edge. Watch for a shimmering halo line under the
  body at rest. Fix order: raise the parked spine a few centimetres
  in the seed, then revisit. Zero bias constants exist in the
  prepass contract and 7c adds zero.
- Mask error: vMask above 0.02 over the body switches SSR on across
  the hide. vMask writes the literal 0.0 in the vertex shader,
  character style. Gate includes a crystal cast beside the worm:
  reflections on crystal and glazed sand, zero reflection sheen on
  hide.
- Cost: one extra vertex evaluation of the tube per frame, roughly
  7,000 vertices at 7a geometry, fragment writing four half floats
  over covered pixels. Terrain clipmap prepass already dwarfs this.
  Frame time readout at the gate confirms with numbers.

## Screenshot gate criteria, 7c

Player POV in Anthony Chrome, console open, real frames. Build
output and HUD state count for nothing. All items pass:

1. Loading finishes, title shows SANDWORM over lit dunes. Console
   shows zero WGSL errors, zero whenReady rejection, zero NaN
   warnings. A reserved-word failure surfaces here as a named
   worm prepass loading error. Report console text verbatim.
2. Title wait 10 seconds, then click start. First ride frame fully
   lit, worm depth correct from frame one. This retests the dt 0
   guard plus prepass warmUp together.
3. Spawn frame before input: worm head ahead, body under feet,
   hooded character, footprint track after a short W press, golden
   ridges, zero black region. Character standing in front of the
   body occludes hide cleanly. Dune crest in front of the tail
   occludes tail cleanly.
4. Debug depth view shot, settings debugView depth: worm silhouette
   solid against far sky value, character silhouette darker in
   front of body, buried tail section absent where dune covers it,
   mouth interior depth reading deeper than lip rim.
5. Rest stability: stop, idle 5 seconds, camera still. Ring edges
   and silhouette hold steady with zero boiling, zero crawling
   halo, zero contact line shimmer under the belly. TAA history is
   integrating against worm depth correctly.
6. Camera orbit full circle around the head, then ride straight
   10 seconds and hard carve both ways: silhouette stays glued to
   beauty shape, zero sand smear across hide, zero ghost trail
   behind the body, lean and carve readouts finite.
7. DoF check: head rearing near camera softens slightly at the
   near edge, body under rider stays sharp, distant tail stays
   sharp, blur boundary follows the silhouette with zero sharp
   dune bleed across hide and zero blurred halo over sand.
8. Sun and spell check: worm between camera and sun occludes light
   shafts along the body outline. One crystal cast beside the worm
   shows reflections on crystal alone, hide stays matte. One water
   spell in front of the body stays translucent over hide. Wake
   trench beside the body occludes and reads correctly.
9. Hidden and buried states: hidden worm leaves zero depth wall in
   debug depth view and zero TAA smear where the body stood.
   Buried tail writes zero depth over the covering dune.
10. Frame time readout beside the 7b gate value. Any visible jump
    gets numbers attached before discussion.

Fail rule: any black frame, console compile error, TAA smear or
boiling on the silhouette, DoF boundary off the body, reflection
sheen on hide, stray depth from a hidden worm, or shaft leak
through the body stops the slice. Revert 7c, keep 7a and 7b green,
report console error text verbatim.

## Revert point

7c lands as its own commit after the 7b gate passes. Record the
pre-7c green commit hash, the 7b gate commit, in the 7c commit
message before pushing. Revert target: that recorded hash. One git
revert of the 7c commit restores the 7b game, since registry and
worm.js and main.js gain added lines alone and
wormPrepass.vertex.wgsl sits unreferenced after revert. Emergency
prepass-off without revert: delete or comment the single
worm.registerPrepass(depthPass) line in main.js. prepassMat stays
undefined, sync and warmUp guards skip it, beauty and shadow keep
running, TAA and DoF fall back to dune depth over the body. That
one-line change isolates prepass faults from beauty and shadow
faults during gate debugging.
