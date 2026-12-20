# R7-041 Step 7b worm shadow pass: line-by-line reader

Employee r7-041, role line-by-line reader. Design only. Zero source edits.
Gate state from PROGRESS.md: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome (sand dunes, golden ridges, hooded character,
footprint track, no black scene). Step 4a stillsuit palette pushing now,
commit c0f3038, gate pending. Step 5 wake and Step 6 spells pushing,
gates pending. Step 7b lands only after Step 7a worm beauty passes its
own gate, per SNOWFLOW_NOTES.md safe diff rules: one system at a time,
own commit, own screenshot gate.
Sources read line by line: SNOWFLOW_NOTES.md, PROGRESS.md,
src/render/shadows.js, src/character/character.js,
src/vfx/surfWake.js, src/shaders/charDepth.vertex.wgsl,
src/shaders/clothDepth.vertex.wgsl, src/shaders/wakeDepth.vertex.wgsl,
src/shaders/wakeDepth.fragment.wgsl,
src/shaders/terrainDepth.fragment.wgsl,
src/shaders/lib/shadowLookup.wgsl, src/shaders/registry.js,
src/main.js boot and loop order, src/terrain/terrain.js height bounds,
docs/company/r4-13-shadows.md, docs/company/r7-032-7a-worm-beauty.md.
Tree check: src/worm does not exist yet. 7b therefore assumes the 7a
shape from r7-032: 63 m tube, 240 length segments, 28 radial segments,
peak radius 2.65 m, spine data texture wormTex, shared lib/worm.wgsl
registered as snowWorm with one wormSkinPoint surface function, beauty
material receiving shadows through snowShadowLookup, worm.update and
worm.warmUp already wired in main.js.

## Verdict

Ship 7b as one small additive diff: one new depth vertex shader, one
registry entry, and caster registration plus depth material factory plus
uniform sync plus warmUp loop inside the worm module. main.js needs zero
edits in 7b, since 7a already constructs the worm after shadows exist
and already awaits worm.warmUp behind the loading screen. Cast into all
3 cascades. Reuse the terrainDepth fragment. The slice stays revertible
by removing the single registerCaster call.

## Teach-back: original shadow cascade registration

### The cascade system, src/render/shadows.js

- Hand-rolled cascaded shadow maps. Babylon CascadedShadowGenerator
  stays unused because terrain, character, wake, and crystals all place
  vertices in vertex shaders from data textures. A generic depth pass
  would rasterise undisplaced lattices and shadow against surfaces
  absent from the beauty frame. The worm has the same property, so the
  worm obeys the same rule: depth pass runs the identical surface
  function, only the projection matrix changes.
- CASCADE_COUNT is 3. RESOLUTION is 2048 per cascade. SPLITS are
  [26, 95, 330] metres. Each cascade is a RenderTargetTexture named
  cascade0, cascade1, cascade2: float type, red format, bilinear,
  clamp wrap, depth buffer on, cleared to 1.0 so unwritten texels
  occlude nothing, refreshed every frame, pushed into
  scene.customRenderTargets in construction order.
- registerCaster(mesh, makeMaterial, cascades) is the whole public
  contract. It clamps the count to CASCADE_COUNT, calls makeMaterial(i)
  once per cascade from the near end, pushes the mesh into
  maps[i].renderList, binds the material through
  setMaterialForRendering, and records the material in _perCascade[i].
  One material instance per cascade exists so each instance holds its
  own light matrix with zero mid-frame uniform juggling.
- update(camera, sunDir) refits every cascade per frame. sunDir points
  toward the sun, lightDir stores the negation. Slices overlap: next
  slice near equals sliceFar times 0.88, matching the 12 percent
  cross-fade band in shadowLookup.wgsl. _fitCascade fits a bounding
  sphere to the frustum slice, quantises radius relatively, snaps the
  centre onto the texel lattice in world space before building the
  view matrix, solves light volume depth from setHeightBounds values
  with the light Y component clamped at -0.0349, adds MARGIN 12 m,
  builds the ortho projection with halfZRange true for WebGPU depth
  0 to 1, then pushes the matrix into every registered depth material
  for that cascade through setMatrix("lightViewProjection", ...).
  That last step is the only matrix write a caster ever needs. Caster
  code never sets lightViewProjection by hand.
- Height bounds start at -60 to 60. Terrain narrows them after the
  heightfield bake through setHeightBounds(minHeight - 4,
  maxHeight + 6). The 12 m margin inside the fitter absorbs berms, the
  character, and anything standing proud of the baked field.
- Frame order in main.js: ShadowSystem constructed first, DepthPass
  second, casters after. Babylon renders custom targets in
  registration order, so construction order is the schedule: cascades,
  prepass, beauty. Per frame, shadows.update runs before spells,
  terrain, figure.sync, wake.update, and scene.render. Cascade render
  targets rasterise inside scene.render, after every uniform sync.
  A depth uniform set during worm.update therefore reaches the cascade
  pass in the same frame. Shadow lag by one frame comes only from a
  sync placed after scene.render, and 7b adds no such sync.

### Character caster, src/character/character.js

- CHAR_CASCADES is 2. Body and cloth each register separately:
  shadows.registerCaster(this.bodyMesh, (c) =>
  this._makeDepthMaterial("charDepth", c, false), CHAR_CASCADES), and
  the cloth twin with "clothDepth" and true. Fur registers zero times:
  its shadow lands inside the hood shadow and 22 alpha shells cost too
  much for a fuzzier edge.
- _makeDepthMaterial(vertex, cascade, isCloth) builds one ShaderMaterial
  per cascade: name vertex plus cascade index, vertex program charDepth
  or clothDepth, fragment terrainDepth shared, attributes trimmed to
  what placement needs (position, boneIdx, boneWt for body; position
  alone for cloth), uniforms ["lightViewProjection"] plus panelParams
  for cloth, samplers ["charTex"], shaderLanguage WGSL, define
  "CHAR_CASCADE " plus cascade forcing a distinct Effect per cascade,
  backFaceCulling false, charTex bound once, panelParams set once,
  material pushed to this._depthMats, then returned.
- charDepth.vertex.wgsl includes snowCharSkin, declares
  lightViewProjection and charTex, calls the identical skinPoint the
  beauty vertex calls, outputs lightViewProjection times world.
  clothDepth.vertex.wgsl mirrors it through sampleCloth. Shape parity
  between shadow and beauty holds by construction through the shared
  include.
- Receiving side: body, cloth, and fur materials declare cascadeMatrices,
  cascadeSplits, cascadeParams, shadowTexel, shadowSoftness,
  shadowBias plus cascade0 to cascade2 samplers bound once from
  shadows.maps. _pushUniforms uploads matrixData through
  bindMatrixArray, splits, paramData, texelSize, softness 1.4, bias
  0.012 every frame, after the cascade refit.
- warmUp awaits whenReady for body, cloth, fur, then loops _depthMats
  with whenReady(m, m.name, [mesh, false]), choosing clothMesh or
  bodyMesh by name prefix. Every pipeline compiles behind the loading
  screen with a named label.

### Wake caster, src/vfx/surfWake.js

- WAKE_CASCADES is 2, same reasoning as the character. Registration is
  one line in the constructor after mesh and material exist:
  shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c),
  WAKE_CASCADES). _depthMats initialises to an empty array first.
- _makeDepthMaterial(cascade) builds name "wakeDepth" plus cascade,
  vertex wakeDepth, fragment wakeDepth, attributes ["position"],
  uniforms lightViewProjection, wakeCount, wakeCols, wakeRows,
  wakeTime, samplers ["wakeTex"], WGSL, define "WAKE_CASCADE " plus
  cascade, backFaceCulling false, wakeTex bound, wakeCols and wakeRows
  set once as constants, material pushed to _depthMats.
- wakeDepth.vertex.wgsl includes snowNoise and snowWake, divides column
  and row by max(cols - 1.0, 1.0) and max(rows - 1.0, 1.0), calls the
  identical wakePoint and wakeScalars, carries vQ, vAlong, vAge, vTime
  varyings, outputs lightViewProjection times world. The wake owns a
  private depth fragment because erosion discards texels in beauty;
  wakeDepth.fragment.wgsl runs the identical wakeEroded test, then
  writes input.position.z into red. Discard parity is the one reason a
  caster needs a private depth fragment. terrainDepth.fragment.wgsl is
  the shared writer for every caster with zero discard: red channel
  receives input.position.z, NDC depth, stored as plain R32F colour so
  PCSS runs a real blocker search.
- Per frame, _pushUniforms sets wakeCount and wakeTime on the beauty
  material, then loops _depthMats setting the identical wakeCount and
  wakeTime values, then the prepass material. One clock, one count,
  every pass. Stale depth uniforms would cast the shadow of an older
  wave shape.
- warmUp lays a synthetic straight spine, uploads the texture, forces
  mesh visible, pushes uniforms, awaits whenReady for beauty, loops
  _depthMats, then prepass. Real triangles rasterise behind the
  loading screen, so compile errors and bind errors surface with a
  label during loading.
- Receiving values for scale: wake softness 1.5, bias 0.018. Terrain
  softness 1.8, bias 0.022. Character softness 1.4, bias 0.012.
  shadowLookup.wgsl handles slope scaling through the receiver-plane
  gradient clamped to 6 and a normal offset of 1.5 cascade texels.
  shadowBias stays a small constant in metres. Extra stacked bias
  detaches contact shadows from casters.

### Cascade count logic in the original code

Terrain casts into 3. Character and wake cast into 2. The stated reason
is size against texel size: cascade 2 covers 330 m at roughly 32 to
40 cm per texel, a two-metre figure spans about two texels there, and
skipping cascade 2 saves a full re-skin plus cloth re-solve per frame.
The count argument fills from the near end. registerCaster offers no
way to cast into cascade 2 alone.

## Exact plan for the worm caster

### Cascade count: 3, with measured fallback to 2

WORM_CASCADES equals 3. Reasoning from the original size rule: the 7a
tube runs 63 m long with peak diameter 5.3 m. At cascade 2 texel size
near 0.35 m, the body spans roughly 15 texels across and hundreds along
its length. A breach arch seen at 100 m plus with zero cast shadow
floats over the dunes. Character logic inverts here: the worm is the
largest caster in the scene after terrain.
Cost estimate from 7a geometry: 241 by 29 lattice vertices is about
7,000 vertices and 13,440 triangles per cascade pass. Three cascades
evaluate wormSkinPoint about 21,000 times per frame, vertex stage
only, fragment stage writing one float over covered texels. Depth
vertex skips normal differencing, so each evaluation is one spine fetch
plus tube placement. Compare terrain clipmap placement across 3
cascades and cloth re-solve across 2: worm depth sits far below both.
Fallback stays open: drop WORM_CASCADES to 2 in its own commit if the
gate frame time or a later profile shows the third pass matters, with
a screenshot recording the far shadow loss. Measure first.

### Height bounds check before push

Compare maximum worm top height against shadows.maxHeight, set by
terrain to heightfield max plus 6, with 12 m more margin inside
_fitCascade. A 7a tube riding the surface tops out near terrain plus
5.3 m, comfortably inside the band. A later breach arch rising past
heightfield max plus roughly 18 m risks clipping at the light volume
near plane, losing the shadow or casting from a cut surface. 7b ships
zero bounds change. The breach slice rechecks the number against its
own arch height and widens through setHeightBounds in that commit if
needed, with a full breach screenshot at the 13 degree sun.

### New file: src/shaders/wormDepth.vertex.wgsl

Mirror charDepth.vertex.wgsl shape, wakeDepth uniform discipline:

```wgsl
#include<snowWorm>

attribute position: vec3f;
attribute wormData: vec4f;

uniform lightViewProjection: mat4x4f;
uniform wormTime: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let wormWorld = wormSkinPoint(wormTex, vertexInputs.position,
        vertexInputs.wormData, uniforms.wormTime);
    vertexOutputs.position =
        uniforms.lightViewProjection * vec4f(wormWorld, 1.0);
}
```

Exact signature follows whatever 7a lands for wormSkinPoint. Attribute
list in JS and WGSL matches the beauty vertex inputs minus normal and
uv, plus aux only if the 7a surface function reads aux. Fragment stays
terrainDepth: 7a beauty uses zero fragment discard, teeth and mouth
are solid geometry slots, so discard parity needs no private fragment.
If a later slice adds alpha discard to beauty, that slice adds
wormDepth.fragment.wgsl copying the wake shape in the same commit.
Depth vertex computes position alone: zero normal differencing, zero
normalize, zero division. Denominators inside lib/worm.wgsl keep the
wake guard shape, max(denominator, 1.0) or a length floor, shared by
beauty and depth through the one include.

### Edited file 1: src/shaders/registry.js, added lines only

After the wake depth imports:

```js
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
```

Inside SHADERS after wakeDepthPixelShader entry, beside the 7a worm
entries:

```js
wormDepthVertexShader: wormDepthVert,
```

Zero new include entries. snowWorm arrives with 7a.

### Edited file 2: src/worm/worm.js, added lines only

Constant beside the module constants:

```js
const WORM_CASCADES = 3;
```

Constructor, after mesh and beauty material exist, wake shape:

```js
this._depthMats = [];
shadows.registerCaster(
    this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES
);
```

Factory method, character plus wake shape merged:

```js
_makeDepthMaterial(cascade) {
    const mat = new ShaderMaterial(
        "wormDepth" + cascade, this.scene,
        { vertex: "wormDepth", fragment: "terrainDepth" },
        {
            attributes: ["position", "wormData"],
            uniforms: ["lightViewProjection", "wormTime"],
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

backFaceCulling false matches every existing caster and covers the
open mouth rim plus tail tip winding. Closed-solid culling is a later
optimisation with its own screenshot, since a winding surprise would
erase the shadow while beauty stays lit.
Uniform sync inside _pushUniforms, after the beauty setters, wake loop
shape:

```js
for (let i = 0; i < this._depthMats.length; i++) {
    this._depthMats[i].setFloat("wormTime", this._clock);
}
```

wormTime reads the identical clock field beauty receives. Any phase
uniform 7a adds to beauty joins this loop in the same diff that adds
it, name for name. lightViewProjection stays owned by _fitCascade.
warmUp extension, after the beauty whenReady line, character loop
shape:

```js
for (let i = 0; i < this._depthMats.length; i++) {
    await whenReady(this._depthMats[i], this._depthMats[i].name,
        [this.mesh, false]);
}
```

7a warmUp already seeds the spine, uploads wormTex, forces the mesh
visible, and pushes uniforms before the beauty await, so depth
materials compile against real tube triangles behind the loading
screen. dispose gains one loop disposing _depthMats entries, matching
ShadowSystem.dispose ownership of registered materials.

### Files with zero edits in 7b

main.js, src/render/shadows.js, terrain, character, wake, spells,
settings. Sun azimuth 118, elevation 13.0, intensity 4.2, exposure
0.105 stay frozen. Receiver tuning on the worm beauty material stays
at 7a values, softness 1.5 and bias 0.018 starting point, judged from
the 7b gate screenshot. Tuning changes, if needed, land as a separate
constants-only commit after the gate.

## Risks

- NaN guard: SNOWFLOW_NOTES.md root cause 1. dt 0 division poisoned
  lean, carve, camera roll, and the view matrix; clamp and damp pass
  NaN through forever. 7b adds zero dt handling and zero division.
  Protection comes from 7a: safeDt rule, finite input checks, seeded
  spine, pre-upload finite scan over every staging value before
  dataTex.update. Depth pass reads the identical wormTex, so a finite
  spine gives finite depth vertices by construction. One NaN station
  would punch a matching hole in beauty and shadow together, which is
  exactly why the 7a scan stays in release builds. wormTime advances
  by safeDt only and freezes cleanly at title wait and freezeTime.
  Gate retests title wait 10 seconds, then click, first frame lit.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common banned as identifiers; varying appears only in Babylon
  dialect form as existing shaders use it. Worm vocabulary traps:
  sand patch becomes patchTone, spine sample becomes station, filter
  pass becomes smoothStage. New identifiers in 7b: wormWorld,
  WORM_CASCADE, wormDepth. All clear. Grep the new WGSL against the
  banned list pre-commit. Build success proves zero here, since WGSL
  compiles at runtime; the patch incident failed warmUp the same way,
  and the labelled whenReady loop turns that failure into a named
  loading error.
- warmUp: skipping the depth loop compiles wormDepth0 to wormDepth2
  inside the first ride frame, repeating black scene cause 3 shape.
  The loop plus seeded spine plus forced visible mesh stays whole.
  Main already awaits worm.warmUp after wake.warmUp and before
  spells.warmUp, then renders 3 real frames behind the loading screen,
  so every cascade target binds the worm depth pipeline before play.
- Stock materials: zero StandardMaterial anywhere in the worm module.
  Scene holds zero stock lights. Custom WGSL ShaderMaterial only,
  character and wake style, explicit attributes, uniforms, samplers
  lists matching WGSL declarations name by name. A declared uniform
  with a missing setter, or a JS list entry with a missing WGSL
  declaration, risks compile or bind failure at warmUp. The contract
  above is the checklist: lightViewProjection set by _fitCascade,
  wormTime set in _pushUniforms loop, wormTex bound at construction.
- Self-shadow acne and contact detachment: a 5.3 m diameter curved
  body at 13 degree sun self-shadows hard. Receiver-plane gradient and
  1.5 texel normal offset in shadowLookup.wgsl carry slope handling.
  Watch the terminator for acne stripes first, contact line under the
  body second. Fix order: bias constant in small steps, softness next,
  cascade count last. Each fix is a constants-only commit with its own
  screenshot.
- Buried and hidden states: wake and crystal meshes start invisible
  and still register as casters. Verify on screen that a hidden worm
  and a fully buried tail cast zero stray shadow. Underground segments
  sit below terrain depth in light view where terrain covers them, so
  terrain wins the depth test along shared rays; crest edges are the
  leak candidate. If visibility alone fails to gate the custom
  targets, gate through setEnabled or spine collapse below terrain,
  and record which mechanism the screenshot proved.
- Cascade boundary continuity: tail reaches 48 m behind the rider,
  crossing the cascade 0 to 1 boundary at 26 m view distance and the
  22.88 to 26 m cross-fade band. A shadow step, doubling, or gap along
  the tail shadow marks a registration or uniform sync error, since
  terrain and character shadows already cross that band cleanly.
- Shadow direction sanity: sun azimuth 118, elevation 13.0. Shadow
  stretches away from the sun at roughly 4.3 times caster height.
  A shadow falling toward the sun, mirrored across the body axis, or
  sliding while the camera turns marks a matrix or Y flip error.
  7b touches zero lookup code, so any such symptom points at the new
  depth vertex or a stale wormTime, in that order.

## Screenshot gate criteria, 7b

Player POV in Anthony Chrome, console open. All items pass:

1. Loading finishes, title shows SANDWORM over lit dunes. Console
   shows zero WGSL errors, zero whenReady rejection, zero NaN
   warnings, zero worm reseed warnings.
2. Title wait 10 seconds, then click start. First ride frame fully
   lit, worm shadow present from frame one. This retests the dt 0
   guard plus depth warmUp together.
3. Spawn frame before input: worm head ahead, body under feet, long
   cast shadow stretching away from the sun across sand, contact line
   attached under the body with zero floating gap, hooded character
   shadow and footprint track still visible.
4. Side view along the body: head, arch, and tail shadow read as one
   continuous band crossing the 26 m cascade boundary with zero step,
   doubling, or gap. Terminator on the hide stays clean, zero acne
   stripes.
5. Ride straight 10 seconds, then hard carve both ways: shadow bends
   with the spine in the same frame, zero lag behind the body, zero
   smear, zero black frame, lean and carve readouts finite.
6. Stop and idle 5 seconds: breathing moves the shadow edge gently,
   frame stable, HUD live.
7. Buried tail and hidden worm states: zero stray shadow on sand,
   zero prepass wall. Wake shadow and spell casting still work after
   a short surf plus one spell cast.
8. Frame time readout beside the 7a gate value: three depth passes
   add roughly 21,000 vertex evaluations; any visible frame time jump
   triggers the WORM_CASCADES 2 fallback commit discussion with
   numbers attached.

Fail rule: any black frame, missing shadow, detached contact line,
acne flood, stray buried shadow, or console compile error stops the
slice. Revert 7b, keep 7a and prior green steps, report console error
text verbatim.

## Revert point

7b lands as its own commit after the 7a gate passes. Record the pre-7b
green commit hash, the 7a gate commit, in the 7b commit message before
pushing. Revert target: that recorded hash. One git revert of the 7b
commit restores the 7a game, since registry gains added lines only,
worm.js gains added lines only, and wormDepth.vertex.wgsl sits
unreferenced after revert. Emergency shadow-off without revert: set
WORM_CASCADES to 0, registerCaster loops zero times, _depthMats stays
empty, warmUp loop and sync loop become no-ops, beauty keeps receiving
shadows. That one-constant change isolates caster faults from beauty
faults during gate debugging.
