# R7-044 Step 7b Worm Shadow Pass: WGSL Reserved-Word Audit

Role: WGSL reserved-word auditor. Scope: plan only, zero source edits.
Gate state read from PROGRESS.md: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome. Step 4a stillsuit palette pushing. Step 5 wake and
Step 6 spells pushing behind it.

## Verdict

GO, sequenced after Step 7a. The worm caster is a small, well-precedented
diff: one new depth vertex shader, one registry entry, one registerCaster
call, one depth material factory, one warmUp loop. Every identifier in the
proposed diff clears the WGSL reserved list and the SNOWFLOW_NOTES.md banned
list, provided the naming table in section 3 is followed exactly.

Dependency fact: no worm code exists in src today. A grep for worm across
src returns zero hits. Step 7a must land the worm module first (beauty
material, spine texture, lib/worm.wgsl skinning, registry entries, main.js
construction) and pass its own screenshot gate. Step 7b then adds shadow
casting on top of that green base, as its own commit with its own gate, per
the safe diff rules in SNOWFLOW_NOTES.md.

One deviation from the r4-23 plan, with reasoning in section 5:
WORM_CASCADES = 3. The character and wake cast into 2 cascades. The worm
casts into all 3.

## 1. Teach-back: how the original registers casters

### The shadow system (src/render/shadows.js)

Hand-rolled cascaded shadow maps. Three cascades (CASCADE_COUNT = 3), each a
2048x2048 R32F colour render target, cleared to far depth 1.0, refreshed
every frame, pushed onto scene.customRenderTargets at construction. Cascade
far splits are 26 m, 95 m, 330 m. Depth lives in a plain float colour target
so the receiver side can run a PCSS blocker search with ordinary filtered
fetches. Babylon's CascadedShadowGenerator stays unused because every
caster here displaces vertices in its vertex shader (clipmap terrain,
skinned character, swept wake), so a generic depth pass would rasterise
undisplaced lattices and shadow against surfaces that do not exist.

registerCaster(mesh, makeMaterial, cascades) is the whole registration API:

- It calls makeMaterial(i) once per cascade, so each cascade owns a material
  instance holding its own lightViewProjection matrix. Zero mid-frame
  uniform juggling.
- It pushes the mesh onto maps[i].renderList and binds the material with
  setMaterialForRendering(mesh, mat).
- It records each material in _perCascade[i]. During update(), after
  _fitCascade solves each cascade, the system writes the matrix into every
  registered material via setMatrix("lightViewProjection", ...). A caster
  material therefore must declare a lightViewProjection uniform, and the
  caster code itself never sets it.
- The optional cascades argument limits how far out a caster draws, counted
  from the near end. Default is all 3. The terrain uses the default. Small
  casters pass 2, because cascade 2 covers 330 m at roughly 32 cm per texel
  and a two-metre figure is two texels wide there.
- _fitCascade fits a bounding sphere to each frustum slice, snaps the centre
  onto the texel lattice in world space, solves the light volume depth from
  the terrain height bounds (setHeightBounds) plus a 12 m margin for things
  standing proud of the heightfield, and builds an orthographic light
  projection with halfZRange true for WebGPU [0,1] depth.

Receiver side: terrain, character, wake, water, crystals, spray each bind
cascade0/1/2 textures plus cascadeMatrices, cascadeSplits, cascadeParams,
shadowTexel, shadowSoftness, shadowBias uniforms, and sample through the
shared snowShadowLookup include. The worm beauty material joins that list in
Step 7a. Step 7b changes only the caster side.

### Character registration (src/character/character.js)

CHAR_CASCADES = 2. The constructor registers two casters after building
meshes and surface materials:

- bodyMesh with depth vertex charDepth, cloth flag false.
- clothMesh with depth vertex clothDepth, cloth flag true.
- furMesh stays unregistered. The comment gives the reasoning: its shadow
  lands inside the hood shadow, and an alpha-tested 22-shell depth pass
  costs real money for a fuzzier edge.

_makeDepthMaterial(vertex, cascade, isCloth) builds a ShaderMaterial with
shaderLanguage WGSL, fragment terrainDepth shared by both, attributes
position plus boneIdx and boneWt for the body or position alone for cloth,
uniforms lightViewProjection plus panelParams for cloth, samplers charTex,
and defines ["CHAR_CASCADE " + cascade] forcing a distinct Effect per
cascade. backFaceCulling is false. The charTex texture binds once at
construction. Panel params upload once. Per frame, nothing: the skeleton
and cloth state reach the depth pass through the same charTex upload the
beauty pass reads, and lightViewProjection arrives from ShadowSystem.

The depth vertex shaders (charDepth.vertex.wgsl, clothDepth.vertex.wgsl)
include snowCharSkin and run the identical skinning path as the beauty
vertex shaders. Only the projection matrix differs. That identity is the
core invariant of the whole system: the surface in the depth map is the
surface being drawn.

warmUp() awaits whenReady for body, cloth, fur surface materials, then loops
_depthMats awaiting each depth material with its mesh, then prepass
materials. A WGSL compile error rejects warmUp behind the loading screen
with the material name in the label.

### Wake registration (src/vfx/surfWake.js)

WAKE_CASCADES = 2, with the comment "Same reasoning as the character." One
mesh, one registerCaster call in the constructor, depth materials collected
in _depthMats.

_makeDepthMaterial(cascade) mirrors the character factory: ShaderMaterial
named wakeDepth plus cascade index, vertex wakeDepth, fragment wakeDepth
(the wake owns its depth fragment because crest erosion discards texels, and
the depth map must hold the eroded crest), attributes position only,
uniforms lightViewProjection, wakeCount, wakeCols, wakeRows, wakeTime,
samplers wakeTex, defines ["WAKE_CASCADE " + cascade], backFaceCulling
false. wakeTex binds once. wakeCols and wakeRows set once at construction.
wakeCount and wakeTime refresh per frame inside _pushUniforms, looping
_depthMats, because the spine state changes every frame and the depth pass
must read the same values as the beauty pass.

wakeDepth.vertex.wgsl includes snowNoise and snowWake and calls the
identical wakePoint function from the shared include. It also carries vQ,
vAlong, vAge, vTime varyings so the fragment erosion discards the same
texels at the same moment. Divisions guard their denominators:
position.x / max(wakeCols - 1.0, 1.0). That guard pattern matters for the
worm, section 6.

warmUp() lays a synthetic straight spine, uploads the data texture, forces
mesh.isVisible = true, pushes uniforms, then awaits whenReady for the beauty
material, every depth material, and the prepass material. The synthetic
spine exists so the warm-up frames in main.js rasterise real triangles
through every pipeline. The first real update overwrites it.

### Shared patterns the worm must copy

1. Caster registration lives in the module constructor, right after mesh and
   beauty material construction. Depth materials accumulate in _depthMats.
2. One material instance per cascade, distinct Effect via a defines entry
   carrying the cascade index.
3. Depth vertex shader includes the same shared lib as the beauty vertex
   shader and calls the same skinning function. Zero duplicated surface
   maths.
4. Fragment stage reuses terrainDepth (writes input.position.z into R32F)
   unless the surface discards texels, wake style. The worm tube discards
   nothing, so terrainDepth applies.
5. backFaceCulling false on every depth material. Open sheets, shells, and
   the worm mouth interior all need both faces in the depth map.
6. Data texture binds once at construction. Static uniforms set once.
   Per-frame uniforms refresh inside the same _pushUniforms that feeds the
   beauty material, looping _depthMats.
7. Mesh flags alwaysSelectAsActiveMesh = true and doNotSyncBoundingInfo =
   true, because GPU-displaced geometry has a lying CPU bounding box.
   Character build.js, wake buildLattice, and crystals all set both.
8. warmUp seeds real geometry state, forces visibility, pushes uniforms,
   awaits whenReady on beauty, depth, and prepass materials with the mesh
   argument. main.js awaits each system warmUp behind the loading screen,
   then renders three real frames so every pipeline binds at least once.
9. Custom WGSL ShaderMaterial everywhere. Zero stock Babylon materials, zero
   stock lights in the scene. SNOWFLOW_NOTES.md records the stock-material
   pattern as a black-scene risk factor; Step 7b introduces none.

## 2. Exact proposed diff for Step 7b

Assumes Step 7a landed per the r4-23 design: src/worm/worm.js with a
Sandworm class holding this.mesh, this.material, this.wormTex (96-station
spine data texture), src/shaders/lib/worm.wgsl registered as include
snowWorm exporting wormSkinPoint(tex, localPos, wormData), beauty shaders
worm.vertex.wgsl and worm.fragment.wgsl, registry entries, main.js
construction plus await worm.warmUp(). If 7a ships different names, the 7b
diff adapts names one for one and keeps every rule below.

### File 1, new: src/shaders/wormDepth.vertex.wgsl

```wgsl
// Shadow-pass vertex shader for the sandworm.
//
// Runs the identical wormSkinPoint out of the shared include, so the surface
// in the depth map is the surface being drawn. The only difference is which
// matrix it is projected by. Fragment stage reuses terrainDepth: the tube
// discards nothing, so the depth pass needs zero varyings.

#include<snowWorm>

attribute position: vec3f;
attribute wormData: vec4f;

uniform lightViewProjection: mat4x4f;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let wormWorld = wormSkinPoint(wormTex, vertexInputs.position, vertexInputs.wormData);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(wormWorld, 1.0);
}
```

This is charDepth.vertex.wgsl with worm names. Uniform list holds exactly
one entry, lightViewProjection, written by ShadowSystem every frame.
Station count lives as the WORM_STATIONS_F constant inside lib/worm.wgsl,
mirrored by comment against WORM_STATIONS in worm.js, wake WAKE_STEPS style.
Keeping wormStations out of the depth uniform list removes one JS-to-WGSL
contract from the shadow pass. The beauty material may still carry its own
uniforms; the depth pass stays minimal.

### File 2: src/shaders/registry.js, two lines

```js
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
```

placed beside the charDepthVert and clothDepthVert imports, and in SHADERS:

```js
wormDepthVertexShader: wormDepthVert,
```

beside charDepthVertexShader. Zero fragment entry: terrainDepthPixelShader
already registers the shared depth fragment.

### File 3: src/worm/worm.js, three insertions

Module scope, beside the other worm constants:

```js
/** How many cascades the worm casts into. See ShadowSystem.registerCaster.
 *  All three: a 5.3 m diameter body is roughly 16 texels wide even in
 *  cascade 2, and its raking shadow stays legible at 330 m. */
const WORM_CASCADES = 3;
```

Constructor, after beauty material construction and mesh setup, wake style:

```js
/** @type {ShaderMaterial[]} */
this._depthMats = [];
shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES);
```

New method, character factory shape:

```js
_makeDepthMaterial(cascade) {
    const mat = new ShaderMaterial(
        "wormDepth" + cascade, this.scene,
        { vertex: "wormDepth", fragment: "terrainDepth" },
        {
            attributes: ["position", "wormData"],
            uniforms: ["lightViewProjection"],
            samplers: ["wormTex"],
            shaderLanguage: ShaderLanguage.WGSL,
            // Forces a distinct Effect per cascade, so each can hold its own
            // matrix without any mid-frame uniform juggling.
            defines: ["WORM_CASCADE " + cascade],
        }
    );
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.wormTex);
    this._depthMats.push(mat);
    return mat;
}
```

warmUp() gains the depth loop between the beauty await and the prepass
await, exactly as character and wake order it:

```js
for (let i = 0; i < this._depthMats.length; i++) {
    await whenReady(this._depthMats[i], this._depthMats[i].name, [this.mesh, false]);
}
```

warmUp must also seed a straight synthetic spine, upload wormTex, force
this.mesh.isVisible = true, and push uniforms before the awaits, wake style,
so the three warm-up frames in main.js rasterise the worm into all three
cascade targets behind the loading screen.

### Files untouched by 7b

src/render/shadows.js, src/main.js (construction and warmUp await arrived in
7a), every receiver shader, every palette value, sun azimuth 118, elevation
13.0, intensity 4.2, exposure 0.105. One system, one commit, one gate.

## 3. Reserved-word audit of every new identifier

History first. SNOWFLOW_NOTES.md root cause 2: a sand shader variable named
patch broke terrain material compile, warmUp rejected, scene went black.
patch sits on the WGSL reserved word list. The original code warns about
this exact trap at src/shaders/lib/terrain.wgsl line 219: scour, chosen
because the reserved word was the natural name. WGSL bundles as strings and
compiles at runtime in Babylon, so a green build proves zero about shader
validity. The warmUp whenReady labels plus the Chrome screenshot gate are
the compile proof.

Banned identifier list for this diff, union of SNOWFLOW_NOTES.md and the
WGSL reserved words with worm-vocabulary traps first: patch, sample, filter,
pass, cast, type, match, move, final, common, partition, active, class,
union, enum, template, this, super, self, ref, ptr, handle, target,
resource, namespace, module, import, export, extern, static, inline,
virtual, interface, extends, implements, public, private, protected,
abstract, async, await, yield, try, catch, throw, new, delete, in, out,
inout, precise, restrict, coherent, volatile, readonly, writeonly, centroid,
flat, smooth, invariant, precision, highp, mediump, lowp. Babylon dialect
names stay reserved for their dialect role: attribute, uniform, varying,
vertexInputs, vertexOutputs, fragmentOutputs, uniforms, VertexInputs,
FragmentInputs, FragmentOutputs, and the input parameter of fn main. WGSL
type and builtin names stay out of variable names: vec3f, vec4f, mat4x4f,
array, texture_2d, sampler, f32, i32, u32, bool, cross, normalize, clamp,
mix, smoothstep, fract, floor, textureLoad, select.

Audit of the proposed diff, identifier by identifier:

| Identifier | Kind | Verdict |
|---|---|---|
| wormDepth | shader name, registry key wormDepthVertexShader | Clear. Prefixed, zero collision with charDepth, clothDepth, wakeDepth, crystalDepth, terrainDepth. |
| wormDepth0, wormDepth1, wormDepth2 | material names | Clear. Cascade suffix matches wakeDepth0 style. |
| WORM_CASCADE | defines entry | Clear. Matches CHAR_CASCADE, WAKE_CASCADE, CRYSTAL pattern. |
| WORM_CASCADES | JS constant | Clear. Matches CHAR_CASCADES, WAKE_CASCADES. |
| wormTex | sampler uniform, JS samplers list entry | Clear. Prefixed. JS string and WGSL declaration must match character for character. |
| wormTexSampler | WGSL sampler pair | Clear. House pairing: charTex plus charTexSampler, wakeTex plus wakeTexSampler. Babylon derives the pair from the samplers list entry. |
| wormData | vertex attribute | Clear. Prefixed. JS attributes list entry must match. |
| wormSkinPoint | lib function, called from depth vertex | Clear. Prefixed, defined once in lib/worm.wgsl, shared with beauty and prepass. |
| snowWorm | include name | Clear. Matches snowWake, snowCharSkin, snowTerrain. |
| wormWorld | local in depth vertex main | Clear. Prefixed local, zero shadowing of include helpers. |
| lightViewProjection | uniform | Clear. Existing contract name, written by ShadowSystem._fitCascade. Spelling is load-bearing. |
| position | attribute | Clear. Existing house attribute name. |
| main, input | entry point | Clear. Copied from charDepth and wakeDepth verbatim. |

Zero new varyings. Zero new fragment shader. Zero new uniforms beyond the
existing lightViewProjection contract. That minimalism is deliberate: every
new name is a compile risk and a JS-to-WGSL mismatch risk, so the diff adds
the smallest set that casts the shadow.

Trap names the implementer must refuse during 7b and any follow-up tuning,
each one a natural word for worm code: patch for a sand patch on the hide
(use patchTone or scour), sample for a spine station (use station), filter
for a smoothing step (use smoothPass, and note smooth alone is also
reserved), cast for a casting flag (use castsShadow), pass for a render pass
variable (use depthStage), flat for plate shading (use plateFlat), active
for a live flag (use wormLive), handle and target and resource for texture
handles (use wormTex). Prefix rule from r4-23 holds for every top-level
name: worm or WORM_ prefix clears the reserved list and clears collisions
with include-expanded helpers (noise2, hash21, ign, PI, wrapDiffuse,
sunShadow, applyAerial) in one move.

Pre-commit check for the implementation round, run against the new shader
and any lib/worm.wgsl edits:

```sh
grep -nE '\b(patch|sample|filter|pass|cast|type|match|move|final|common|partition|active|class|union|enum|template|this|super|self|ref|ptr|handle|target|resource|namespace|module|static|inline|virtual|interface|abstract|async|await|yield|precise|restrict|coherent|volatile|readonly|writeonly|centroid|flat|smooth|invariant|precision)\b' src/shaders/wormDepth.vertex.wgsl src/shaders/lib/worm.wgsl
```

Expected output: comment lines only, zero declarations. Any declaration hit
gets renamed before commit, zero exceptions, zero debate at gate time.

## 4. Cost

Geometry from the r4-23 starting values: 63 m spine, maxRadius 2.65 m,
segments 240, radial 28, roughly 14.9k triangles including lip and teeth.
Vertex count near 7k. Per frame at WORM_CASCADES = 3:

- 3 extra draw calls, one per cascade render target.
- Roughly 44.7k triangles rasterised into depth targets, roughly 21k vertex
  shader invocations, each running wormSkinPoint with its station texture
  fetches through textureLoad.
- Fragment cost: covered texels only, one R32F write each, terrainDepth
  fragment. Cascade 0 footprint is the largest; the worm body near the
  player covers a meaningful slice of a 2048 target, and the write is a
  single float with zero texture reads.
- Zero new render targets, zero new textures, zero per-frame CPU allocation.
  The spine texture upload already happens for the beauty pass in 7a.
- Receiver cost unchanged. Terrain, character, and wake already sample all
  three cascades with PCSS. The worm shadow appears inside lookups that
  already run.

Context: the terrain casts its full clipmap into all three cascades every
frame, the character re-skins body plus cloth into two, the wake re-sweeps
into two. One more 15k-triangle tube across three cascades sits well inside
that envelope. The third cascade adds one draw and roughly 14.9k triangles
over the r4-23 two-cascade sketch. Frame time check belongs in the gate:
overlay GPU row compared against the 7a gate shot, same viewpoint.

## 5. Why three cascades for the worm

The two-cascade limit for character and wake rests on size. A two-metre
figure at cascade 2 texel scale, roughly 32 cm per texel, spans about two
texels and its shadow dissolves into the dune. The wake wall, 2.4 m peak
height and short lived, reads the same way at that range.

The worm breaks that premise. Diameter 5.3 m spans roughly 16 texels in
cascade 2. Length 63 m spans roughly 200 texels. Sun elevation 13 degrees
throws a shadow roughly 4.33 times the height of the casting surface, so a
breaching head and arched back throw a long raking shadow across open sand.
Receiver cascade selection runs on view distance with splits at 26 m and
95 m. With WORM_CASCADES = 2, terrain farther than 95 m from camera samples
cascade 2, finds zero worm depth there, and the worm shadow ends at an
invisible 95 m ring around the camera while the body still stands in frame.
That artefact is exactly the kind a screenshot gate catches late and a
player reads as cheap. Casting into all three removes the ring. The cost
delta is one depth draw, section 4. If the gate shot shows the far shadow
reading as noise, dropping to 2 is a one-constant change, decided from
evidence at the gate.

Height bounds watch item: _fitCascade solves light volume depth from
terrain height bounds plus a 12 m margin. A breach apex rising past
maxHeight plus margin clips out of the light volume and loses its shadow
head. Terrain maxHeight is the global heightfield maximum, so a worm near
the player usually stays under it. The gate breach shot in section 7 checks
the head shadow specifically. Fix, if needed, is one line after terrain
build in main.js raising shadows.maxHeight to cover the breach apex, in its
own commit with its own gate.

## 6. NaN guard

SNOWFLOW_NOTES.md root cause 1: dt 0 fed a division, lean and carve went
NaN, camera roll inherited NaN, view matrix went NaN, every vertex
projected to NaN, HUD stayed live over a black canvas. Commit 4ebf2bc
clamped the controller dt. The worm spine is a fresh NaN source feeding
three passes at once (beauty, depth, prepass) through one texture, and
riding in Step 8 later couples the spine toward the camera. Guards, layered:

1. CPU sanitize before upload. Every station component written into the
   spine texture passes a Number.isFinite check in worm.js. A non-finite
   component falls back to the previous good station value, or to the
   synthetic straight spine at spawn. The texture therefore holds finite
   values by construction, and every pass reading it stays finite.
2. dt discipline. Worm update receives the same clamped dt as every other
   system and divides by nothing time-shaped without a floor:
   Math.max(dt, 1e-4) wherever a rate needs dt in the denominator. Freeze
   time dt 0 must leave the spine exactly as it was.
3. Shader denominator guards in lib/worm.wgsl, wake style. Station frame
   construction normalizes cross products; a vertical tangent or coincident
   stations make that cross product near zero. Every normalize divides by
   max(length(v), 0.0001) or selects a fallback axis when length falls under
   the floor. Arc parameter u clamps to 0..1. Radius scale clamps to a
   positive floor, 0.05, before any division by it in normal skinning.
   Station index maths clamps inside 0..WORM_STATIONS-1 before textureLoad.
4. Depth vertex adds zero new arithmetic. wormDepth.vertex.wgsl calls the
   shared wormSkinPoint and multiplies by lightViewProjection. Zero
   divisions, zero new uniforms, zero time input. A shadow pass that
   computes nothing new can poison nothing new.
5. Visibility sync. When the worm hides (buried, disabled, toggled off),
   mesh.isVisible = false removes it from beauty and cascade render lists
   together. Wake and crystals rely on the same behaviour. A hidden worm
   casting a visible shadow is the failure this prevents, and the gate
   checks it if 7a ships a showWorm toggle.

A NaN vertex in a cascade target would clip its triangles and punch a hole
in the shadow. A NaN spine reaching the beauty pass erases the worm. A NaN
reaching the camera in Step 8 blacks the scene. Guard 1 is the load-bearing
one; guards 3 and 4 keep a single bad station from spreading.

## 7. warmUp and stock material rules

- Every new material gets a whenReady await behind the loading screen.
  7b adds three depth materials; the warmUp loop in section 2 covers all
  three with name labels wormDepth0, wormDepth1, wormDepth2. A reserved
  word slip or uniform mismatch rejects warmUp with that label after the
  25 s timeout in gpuUtil.whenReady, console showing the WGSL error. Boot
  stalls on the loading screen with a named culprit. That failure mode is
  loud and attributable, the opposite of the black scene.
- warmUp seeds the synthetic spine and forces visibility first, so the
  three warm-up frames in main.js rasterise real worm triangles into all
  three cascade targets. isReady alone builds the shader module; the WebGPU
  render pipeline builds when a triangle goes through it. Crystals measured
  a 156 ms first-cast freeze from skipping that step. The worm skips
  nothing.
- Zero stock materials. Depth materials are ShaderMaterial with
  shaderLanguage WGSL, fragment terrainDepth, exactly like character and
  wake. StandardMaterial stays out of the scene; the scene carries zero
  stock lights and stock materials compile late inside render frames.
- Uniform contract discipline: JS uniforms list, WGSL declaration, and
  setter must agree. 7b has one uniform, lightViewProjection, declared in
  WGSL, listed in JS, set by ShadowSystem. Sampler contract: JS samplers
  ["wormTex"], WGSL wormTex plus wormTexSampler, bound once via
  setTexture. Attribute contract: JS attributes ["position", "wormData"],
  WGSL attribute declarations with matching types vec3f and vec4f, geometry
  buffers uploaded in 7a with matching strides.

## 8. Screenshot gate criteria

Player POV in Anthony Chrome, build success and HUD state count for zero.
All criteria in one session, shots saved with the gate record:

1. Boot completes past the loading screen. Zero stall at compiling
   pipelines. Console free of WGSL errors and free of whenReady timeout
   labels naming wormDepth materials.
2. Desert scene intact: sand dunes, golden ridges, hooded character,
   footprint track, SANDWORM title flow unchanged. Zero black scene.
3. Worm body visible in frame with a cast shadow on the sand, shadow
   direction consistent with sun azimuth 118 and elevation 13: long,
   raking, thrown away from the sun side, matching the character shadow
   direction in the same shot.
4. Shadow attaches at the body contact line. Zero floating shadow detached
   from the tube, zero shadow lagging a frame behind during movement, zero
   acne striping on the worm hide or the sand around it.
5. Self-shadowing reads on the tube: the sun-side flank lit, the far flank
   and mouth interior in shade, consistent with the ground shadow.
6. Breach or raised-head shot: head shadow present and complete, zero
   clipped shadow head. This checks the height bounds margin, section 5.
7. Distance shot with worm shadow ground farther than 95 m from camera:
   shadow still present, zero invisible ring where the shadow stops.
   This checks WORM_CASCADES = 3.
8. Movement shot after W travel: character shadow, wake shadow, and
   footprint track unchanged from the Step 2b plus Step 3 gate. Worm shadow
   tracks the body through a turn.
9. Overlay frame time recorded at the gate viewpoint and compared against
   the Step 7a gate shot. Cost expectation from section 4: three depth
   draws, no visible frame time step.
10. If a showWorm toggle exists: worm hidden, shadow gone in the same
    frame. Worm shown again, shadow returns.

Any failure reverts to the Step 7a commit and the failure shot plus console
text go into the gate record before a second attempt.

## 9. Revert point

Revert point is the Step 7a commit: worm beauty green, screenshot gate
passed, shadow casting absent. Step 7b lands as one commit touching exactly
three files (new wormDepth.vertex.wgsl, registry.js, worm.js). Reverting
that single commit restores the 7a state completely, because zero shared
files change: shadows.js, main.js, receiver shaders, and lib/worm.wgsl all
stay untouched by 7b. Emergency in-place disable without a revert:
WORM_CASCADES = 0 makes registerCaster loop zero times, so zero depth
materials construct and zero cascade entries register. That one-constant
state still needs its own gate shot before anyone calls it green.

## 10. Risks summary

- Reserved WGSL word in a new identifier. Mitigated by the section 3 table,
  the prefix rule, and the pre-commit grep. Residual risk concentrates in
  lib/worm.wgsl edits during tuning, where natural words like patch, sample,
  filter, and smooth tempt. Grep runs on every worm shader commit.
- NaN spine poisoning beauty, depth, and prepass through one texture.
  Mitigated by CPU finite check before upload, dt floor, shader denominator
  guards, zero new arithmetic in the depth vertex.
- warmUp omission leaving first-frame compile inside gameplay. Mitigated by
  the depth loop plus synthetic spine seeding plus forced visibility.
- Stock material creep. Mitigated by ShaderMaterial WGSL only, copied from
  character and wake factories.
- Shadow ring at 95 m from two-cascade casting. Mitigated by
  WORM_CASCADES = 3, checked at gate criterion 7.
- Breach apex clipping out of the light volume. Checked at gate criterion
  6, one-line height bounds fix held in reserve.
- Uniform, sampler, or attribute contract mismatch between JS lists and
  WGSL declarations. Mitigated by the single-uniform depth design and
  character-for-character name copying from charDepth.
- Bounding box culling erasing the GPU-displaced tube from cascade render
  lists. Mitigated by alwaysSelectAsActiveMesh and doNotSyncBoundingInfo
  from 7a, verified by shadow presence in every gate shot.
