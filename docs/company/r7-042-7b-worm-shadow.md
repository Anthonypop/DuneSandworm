# R7-042 Step 7b Worm Shadow Pass: diff author note

Scope: worm as shadow caster only. Receiver side already exists in terrain,
character, wake and crystal fragment shaders through `snowShadowLookup`.
Worm beauty material from Step 7a carries the same receiver block per
r4-23. Step 7b adds depth draws into the cascades. Zero receiver changes.
Zero changes to `src/render/shadows.js`.

## Teach-back: original cascade registration

System: `src/render/shadows.js`, hand-rolled cascaded shadow maps.
Babylon `CascadedShadowGenerator` stays unused because terrain vertices
are grid indices displaced in the vertex shader, so the depth pass must
run the same displacement code as the beauty pass. Three cascades,
2048x2048 R32F colour targets, splits at 26 m, 95 m, 330 m view distance.
Depth stored as plain colour so PCSS blocker search can read raw values.
`update(camera, sunDir)` refits each cascade every frame: bounding sphere
of the frustum slice, texel snapping in world space, depth range solved
from terrain height bounds, then `lightViewProjection` pushed into every
registered depth material for that cascade.

Registration API, shadows.js line 153:

```js
registerCaster(mesh, makeMaterial, cascades)
```

It calls `makeMaterial(i)` once per cascade, pushes the mesh into
`maps[i].renderList`, binds the material with `setMaterialForRendering`,
and stores it in `_perCascade[i]` for the per-frame matrix push. One
material instance per cascade, so each holds its own matrix with zero
mid-frame uniform juggling. The `cascades` argument limits draw count
from the near end. Terrain takes all three. Every other caster takes two.

Character pattern, `src/character/character.js` lines 37-38, 168-176,
263-285: `CHAR_CASCADES = 2`. Body and cloth register separately, each
with a factory returning `_makeDepthMaterial(vertex, cascade, isCloth)`.
Depth material is a WGSL `ShaderMaterial`, vertex `charDepth` or
`clothDepth`, fragment `terrainDepth` shared, attributes matching the
beauty vertex, uniforms `["lightViewProjection"]` plus `panelParams`
for cloth, samplers `["charTex"]`, defines `["CHAR_CASCADE " + cascade]`
forcing a distinct Effect per cascade, `backFaceCulling = false`.
Fur stays unregistered: its shadow lands inside the hood shadow and a
22-shell alpha-tested depth pass costs real time for a fuzzier edge.
Depth vertex shaders include the same skinning lib as beauty
(`snowCharSkin`), so depth surface equals drawn surface exactly.

Wake pattern, `src/vfx/surfWake.js` lines 71-75, 149, 206-230:
`WAKE_CASCADES = 2`, lattice 128x18, one mesh, factory
`(c) => this._makeDepthMaterial(c)`. Depth vertex `wakeDepth` includes
`snowNoise` plus `snowWake` and runs the identical `wakePoint` as
beauty. Wake carries its own depth fragment because the crest erodes
with a discard, and the depth map must hold the eroded shape. Uniform
list mirrors the vertex declarations: `lightViewProjection`,
`wakeCount`, `wakeCols`, `wakeRows`, `wakeTime`. Defines
`WAKE_CASCADE n`, `backFaceCulling = false`, sampler `wakeTex`.
Crystal repeats the shape with `CRYSTAL_CASCADES = 2` and fragment
`terrainDepth` reused, since crystal has zero discard.

Why two cascades for character and wake: cascade 2 covers 330 m at
roughly 32 cm per texel per the shadows.js comment. A two-metre figure
spans about two texels there, shadow reads as grey smudge, and skipping
saves a full re-skin per frame. That reasoning is size-based. It stops
applying at worm scale, see verdict below.

Warm-up pattern: each owner keeps `this._depthMats = []`, pushes every
depth material at construction, then `warmUp()` awaits
`whenReady(mat, mat.name, [mesh, false])` per depth material behind the
loading screen. Wake additionally seeds a synthetic spine, uploads the
data texture and forces `mesh.isVisible = true` before `whenReady`, so
warm-up frames rasterise real triangles. Main awaits each system
`warmUp()` in sequence, then renders three real frames. A WGSL compile
failure surfaces as a labelled loading failure. SNOWFLOW_NOTES safe
diff rules require this gate for every new material.

Height bounds: terrain `build()` calls
`shadows.setHeightBounds(minHeight - 4, maxHeight + 6)`. The cascade
fitter solves light depth from those bounds plus `MARGIN = 12` in
light-space metres. At sun elevation 13 degrees, light depth shifts
4.33 m per metre of height, so 12 m of margin equals roughly 2.7 m of
height headroom past `maxHeight + 6`. Worm top during a breach sits at
local terrain height plus spine lift plus 2.65 m radius. Global
`maxHeight` usually sits far above local ground, giving ample room.
Breach on the highest crest in the heightfield is the one geometry
where the top of the worm could clip out of the light volume and lose
the top slice of its shadow. Gate shot decides. Fix held in reserve:
raise the `+ 6` in terrain.js `build()` to `+ 14`, one numeric literal,
own commit, only if the gate shows clipping. Widening bounds stretches
PCSS depth range for every cascade, so it stays out of 7b by default.

## Verdict

`WORM_CASCADES = 3`. Worm body from r4-23: 63 m spine, maxRadius
2.65 m, diameter 5.3 m, roughly 8.3k vertices, 14.9k triangles.
At cascade 2 texel size near 32 cm, the body spans roughly 16 texels
across. Its shadow stays fully legible at 95-330 m, exactly the range
where a breaching worm must read from the player camera. Two cascades
would cut the shadow at the 95 m split while the body still fills the
frame, a visible pop during approach. Cost of the third cascade: one
extra draw of 14.9k triangles, vertex skinning with spine texture
fetches, fragment writes one float. Terrain clipmap already draws into
all three cascades, so the target and clear cost exist regardless.
Total worm shadow cost at three cascades: roughly 44.7k triangles per
frame, vertex bound, small beside terrain and post.

This overrides the r4-23 starting value of 2, which flagged the bump
as a one-constant change decided from the gate shot. Size maths above
settles it before the gate, and the gate then verifies.

## Exact proposed diff

Assumes Step 7a lands `src/worm/worm.js`, `src/shaders/lib/worm.wgsl`
include `snowWorm`, beauty vertex `worm`, spine texture `wormTex`,
attributes `position` plus `wormData`, uniform `wormStations`, with
caster registration left to 7b. If 7a ships registration at 2 cascades
already, the whole 7b diff shrinks to the single constant change
`WORM_CASCADES = 2` to `3` plus the gate shots below.

### 1. New file `src/shaders/wormDepth.vertex.wgsl`

```wgsl
// Shadow-pass vertex shader for the sandworm.
//
// Runs the identical wormSkinPoint out of the shared include, so the
// surface in the depth map is the surface being drawn. Fragment stage
// reuses terrainDepth: the hide is opaque and solid, zero discard, so
// the wake erosion fragment has no counterpart here.

#include<snowWorm>

attribute position: vec3f;
attribute wormData: vec4f;   // spineT, arc metres, angle radians, radius metres

uniform lightViewProjection: mat4x4f;
uniform wormStations: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormSkinPoint(wormTex, vertexInputs.position, vertexInputs.wormData);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);
}
```

Match the exact `wormSkinPoint` signature 7a ships in `lib/worm.wgsl`.
If 7a skinning reads `wormStations` from the lib constant alone, drop
the uniform from shader, JS list and setter together. Uniform names
and layouts must match JS lists exactly, per SNOWFLOW_NOTES frozen
values. Zero varyings, matching `terrainDepth.fragment.wgsl`.

### 2. `src/shaders/registry.js`, two lines

```js
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
```

```js
wormDepthVertexShader: wormDepthVert,
```

Placed beside the wake depth entries. Import order follows the
existing grouping.

### 3. `src/worm/worm.js`, registration block

Constant beside the other worm constants, wake style:

```js
/**
 * How many cascades the worm casts into. Three, where character and
 * wake take two: at 5.3 m across the body spans roughly 16 texels in
 * cascade 2 and its shadow stays legible to the 330 m split.
 */
const WORM_CASCADES = 3;
```

Constructor, after mesh and beauty material exist, mirroring wake
lines 148-149:

```js
/** @type {ShaderMaterial[]} */
this._depthMats = [];
shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES);
```

Factory, mirroring wake `_makeDepthMaterial` and character
`_makeDepthMaterial`:

```js
_makeDepthMaterial(cascade) {
    const mat = new ShaderMaterial(
        "wormDepth" + cascade, this.scene,
        { vertex: "wormDepth", fragment: "terrainDepth" },
        {
            attributes: ["position", "wormData"],
            uniforms: ["lightViewProjection", "wormStations"],
            samplers: ["wormTex"],
            shaderLanguage: ShaderLanguage.WGSL,
            // Forces a distinct Effect per cascade, so each holds its own
            // matrix without any mid-frame uniform juggling.
            defines: ["WORM_CASCADE " + cascade],
        }
    );
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.spineTex);
    mat.setFloat("wormStations", WORM_STATIONS);
    this._depthMats.push(mat);
    return mat;
}
```

Use the exact spine texture field name and station constant 7a ships.
`backFaceCulling = false` matches every existing caster: the mouth
interior and lip underside must write depth from grazing sun angles.

### 4. `src/worm/worm.js`, warmUp depth loop

Inside worm `warmUp()`, after the beauty `whenReady`, wake order:

```js
for (let i = 0; i < this._depthMats.length; i++) {
    await whenReady(this._depthMats[i], this._depthMats[i].name, [this.mesh, false]);
}
```

Precondition from the wake pattern: spine seeded straight, texture
uploaded, `mesh.isVisible = true`, uniforms pushed, all before the
first `whenReady`. Main already awaits system warm-ups before the
three warm frames; 7a adds `await worm.warmUp()` there, 7b adds zero
main.js lines. Verify that await exists in the 7a diff before pushing
7b. A missing await compiles depth pipelines inside render frames,
the exact failure SNOWFLOW_NOTES root cause 3 records.

### 5. Hidden worm casts zero shadow

Wake relies on `mesh.isVisible = false` plus degenerate spine when
inactive. Worm needs the same guarantee tested, since a buried or
unspawned worm casting a 63 m shadow reads as a rendering bug from
any camera. Two acceptable mechanisms, pick per 7a structure:
`isVisible` gating if Babylon RTT renderList honours it for this mesh,
verified by gate shot 4 below; otherwise collapse spine stations to a
point under terrain on hide, wake degenerate-spine style. Zero new
flags in shadows.js either way.

## Risks

NaN: depth vertex runs the same skinning as beauty, so a NaN spine
poisons both together and the beauty gate catches it first. Specific
7b exposure: uninitialised spine texture at warm-up. Zero-filled
stations give zero-length tangents; a normalize on that vector yields
NaN positions, and NaN depth written into an R32F cascade corrupts
PCSS blocker comparisons across the whole map. Guard stack: seed spine
before upload in warmUp (wake pattern), length guard inside
`wormSkinPoint` frame construction with a fallback forward vector,
teleport reseed from r4-23, and the standing dt rule from SNOWFLOW_NOTES:
dt clamped, zero division by dt or speed anywhere in worm update.
NaN guard commit 4ebf2bc already covers the controller; worm update
must honour the same clamp when 7a lands.

Reserved WGSL words: banned identifier list from SNOWFLOW_NOTES is
patch, filter, pass, sample, type, match, move, final, common.
Tempting worm names on that list: `sample` for a spine station,
`filter` for smoothing. Proposed identifiers stay clear: `wormDepth`,
`WORM_CASCADE`, `wormSkinPoint`, `wormTex`, `wormStations`,
`wormData`. The `patch` incident killed terrain compile and warmUp
rejected; same failure here surfaces at loading with the material
label, which is the safe place for it.

warmUp: three depth materials, one per cascade, each awaited by name.
Defines `WORM_CASCADE n` force distinct Effects, so cascade 2 pipeline
compiles behind the loading screen even though its shader text equals
cascade 0. Skipping the loop for any index defers compile to the first
frame that cascade renders, a hitch plus a possible black frame.

Stock materials: zero. `ShaderMaterial` WGSL only, fragment reused
from `terrainDepth`. Scene carries zero stock lights, so any
`StandardMaterial` here repeats root cause 3 from SNOWFLOW_NOTES.

Acne and peter-panning: receiver bias values already tuned per system,
terrain bias in snow material, character 0.012, wake per its push
block. Worm self-shadow acne on the hide depends on the 7a beauty
`shadowBias` choice, r4-23 proposes 0.018. 7b changes zero bias
values. Gate shot 2 checks hide acne; a bias tweak, if needed, is a
separate numeric-only commit after 7b.

Shadow detachment at contact: PCSS softness plus normal offset in
`snowShadowLookup` already handle the grazing sun for terrain and
wake. Worm belly contact line is the check in gate shot 1.

Cost regression: three extra draws, 44.7k triangles, one spine texture
bound three times. Frame time watch item only; overlay CPU rows plus
GPU row in the gate session confirm no visible step.

## Screenshot gate criteria, Anthony Chrome, player POV

Shot 1, breach side-lit: worm arched clear of the sand, sun raking
across. Long shadow on the dune face, attached at the belly contact
line, edge softening with distance, shape matching the arch.
Shot 2, close pass: camera near the head and flank. Hide self-shadow
clean, zero acne striping on plates, mouth interior in shade, teeth
shadow present inside the mouth rim.
Shot 3, far read: worm at 120-200 m, inside cascade 2 range. Body
shadow still visible on sand, zero cut line at the 95 m split as the
camera dollies through it.
Shot 4, hidden state: worm buried or unspawned, camera over its last
position. Zero worm-shaped shadow on the sand.
Shot 5, regression frame: character standing, wake active after a
carve, dunes golden. Character contact shadow, wake wall shadow and
dune shadows unchanged from the Step 2b plus Step 3 gate frame.
Boot completes through loading with zero hang, zero black scene, HUD
live over rendered sand in every shot.

## Revert point

Last green before 7b: the Step 7a gate commit, hash recorded in
PROGRESS.md at push time. Local tree currently sits on Init 5450397
with Step 4a onward pushed from the parent side, so the recorded hash
in PROGRESS.md is the authority. Revert 7b alone on any gate failure;
7a beauty worm stays. One system, own commit, own push, own gate, per
SNOWFLOW_NOTES safe diff rules.
