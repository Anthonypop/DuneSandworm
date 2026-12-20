# R8-031 Step 7b worm shadow

Employee 31, topic 7b-worm-shadow. Note only. Zero source edits.
Gate state: Steps 4a, 5, 6 PASSED Dec 20 19:19-19:22 HKT. Step 4b gate
pending. Step 7b lands after Step 7a beauty passes its own gate.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-041 and r7-045 7b notes,
src/render/shadows.js, src/worm/worm.js, src/worm/wormGeometry.js,
src/shaders/lib/worm.wgsl, src/shaders/worm.vertex.wgsl,
src/shaders/charDepth.vertex.wgsl, src/shaders/wakeDepth.vertex.wgsl,
src/shaders/terrainDepth.fragment.wgsl, src/shaders/registry.js,
src/main.js boot and loop order, character and wake caster lines.

## Top finding

The 7a tree already carries most of 7b. src/worm/worm.js line 45 calls
shadows.registerCaster behind WORM_SHADOW = false. Line 186 syncs depth
uniforms. Line 194 warms up every depth material. The missing piece is
the shader itself. No src/shaders/wormDepth.vertex.wgsl file exists, and
registry.js holds zero wormDepth entry. Flipping the flag alone points
Babylon at a vertex shader name with zero registered source. Boot then
fails at warmUp. Add the shader and registry lines in the same commit
as the flag flip.

## Teach-back: original mechanism

- shadows.js owns 3 cascades, 2048 each, splits 26, 95, 330 metres.
  Each cascade is an R32F target cleared to 1.0, refreshed every frame,
  pushed into scene.customRenderTargets at construction. Construction
  order in main.js sets render order: cascades, prepass, beauty.
- registerCaster(mesh, makeMaterial, cascades) calls the factory once
  per cascade from the near end, adds the mesh to that cascade render
  list, binds the material for rendering, and stores it per cascade.
  One material per cascade holds its own light matrix.
- shadows.update refits each cascade each frame, snaps the centre to
  the texel lattice, solves light depth from height bounds with a 12 m
  margin, and writes lightViewProjection into every depth material.
  Caster code never writes that matrix.
- Character casts into 2 cascades, wake casts into 2. Size drives the
  count. Cascade 2 texels run near 32 cm, so a 2 m figure spans about
  two texels there.
- Depth vertex shaders rerun the beauty placement code through the
  shared include. charDepth calls the same skinPoint. wakeDepth calls
  the same wakePoint. Only the projection matrix changes. Shape parity
  holds by construction.
- terrainDepth fragment writes input.position.z into red. Every solid
  caster shares it. Wake owns a private depth fragment because beauty
  erosion discards texels there. Worm beauty holds zero discard, so
  the shared fragment fits.
- Warm-up rule: every depth material joins a whenReady loop with its
  name as label, mesh visible, real triangles drawn behind the loading
  screen. Main already awaits worm.warmUp, then renders 3 real frames.

## Exact smallest next diff

Three files. One commit. Lands after the 7a gate passes.

### 1. New file src/shaders/wormDepth.vertex.wgsl

```wgsl
#include<snowWorm>

attribute position: vec3f;
attribute wormData: vec4f;

uniform lightViewProjection: mat4x4f;
uniform wormCount: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormSkinPoint(wormTex, uniforms.wormCount,
        vertexInputs.wormData.x, vertexInputs.position);
    vertexOutputs.position =
        uniforms.lightViewProjection * vec4f(world, 1.0);
}
```

This mirrors charDepth shape and calls the identical wormSkinPoint
from lib/worm.wgsl, signature wormSkinPoint(wormTex, wormCount,
spineT, localPos). Attributes stay trimmed to placement inputs,
matching charDepth and wakeDepth practice.

### 2. src/shaders/registry.js, two added lines

After the wormFrag import at line 70:

```js
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
```

After wormPixelShader at line 137:

```js
wormDepthVertexShader: wormDepthVert,
```

snowWorm include already registers at line 88. Zero new include lines.

### 3. src/worm/worm.js, four small edits

Line 15, cascade count 2 to 3:

```js
const WORM_CASCADES = 3;
```

Line 16, flag flip:

```js
export const WORM_SHADOW = true; // Step 7b
```

Lines 70-71, trim the depth contract to match the shader name for
name. wormSkinPoint reads zero normal input and zero time input:

```js
attributes: ["position", "wormData"],
uniforms: ["lightViewProjection", "wormCount"],
```

Line 186, drop the depth wormTime setter, keep the prepass setter:

```js
for (const d of this._depthMats) { d.setFloat("wormCount", STATIONS); }
```

Everything else stays as landed: registerCaster call, backFaceCulling
false, wormTex binding, WORM_CASCADE define per cascade, sync loop,
warmUp loop. Zero edits to main.js, shadows.js, terrain, character,
wake, spells, settings. Sun azimuth 118, elevation 13.0, intensity
4.2, exposure 0.105 stay frozen. Receiver values stay softness 1.5,
bias 0.018, copied from wake, judged at the gate.

### Cascade count: 3

Worm length 63 m, peak radius 2.75 m, peak diameter 5.5 m. Cascade 2
texels near 0.32 m give about 17 texels across the body. The shadow
stays legible past 95 m. Sun elevation 13 degrees stretches shadow
length near 4.3 times body height, so the cast band reaches far past
the body. Cost stays small: 5,592 vertices and 10,370 triangles per
cascade, 31,110 triangles across 3 cascades, vertex stage only.
Fallback: WORM_CASCADES back to 2 in its own commit if gate frame
time shows a real jump, with a screenshot of the far shadow loss.

### Height bounds: zero change

Seeded spine centre sits at terrain height plus radius times 0.42.
Body top reaches near terrain plus 3.9 m at peak radius. Terrain sets
maxHeight to heightfield max plus 6, and the fitter adds 12 m margin.
The parked tube sits well inside the light volume. A later breach
arch rechecks apex height against that bound in its own slice.

## Spine NaN guard design

Mandatory, and mostly landed in 7a. Depth reads the same wormTex as
beauty, so one finite spine gives finite vertices in every pass.

- CPU scan before upload: _scanFinite walks all 96 by 4 by 4 staging
  values. _upload reseeds once on a bad value, scans again, then hides
  the mesh and warns once with the bad index. A bad spine never
  reaches dataTex.update.
- Seed inputs checked: facing, position x, position z, terrain height
  each pass Number.isFinite with a safe fallback value.
- dt rule: update skips integration on non-finite or zero dt, still
  syncs. simDt clamps to 0.0001 to 0.1. Zero division by dt anywhere
  in the worm module.
- Controller reads validated before any history write. Teleport guard
  reseeds past 400 m.
- WGSL guards in lib/worm.wgsl: station column clamps 0 to 95,
  spineT clamps 0 to 1, denom uses max(wormCount - 1.0, 1.0), radius
  scale clamps 0.05 to 2.0, local z clamps -6.0 to 0.5, wormSafeAxis
  returns a fallback axis under length 1e-7 and divides by
  max(length, 1e-8).
- wormCount stays the constant STATIONS = 96 in every setter. Depth
  sync runs unconditionally in sync(), visible or hidden, so the
  surfacing frame carries fresh values.
- Keep the scan in release builds. One NaN station punches a matching
  hole in beauty and shadow together, and the scan is the only gate
  before upload.

## Gate screenshot needed

Player POV in Anthony Chrome, console open. All items pass:

1. Boot finishes, title over lit dunes, console zero WGSL errors,
   zero whenReady timeout, zero worm reseed warning.
2. Title wait 10 seconds, click start, first frame lit with worm
   shadow present. This retests the dt guard plus depth warmUp.
3. Spawn frame: head ahead, body trailing, long shadow on sand
   stretching away from the sun, contact line attached under the
   body, character shadow and footprint track still visible. Shadow
   direction matches character shadow direction in the same frame.
4. View along the tail: shadow band stays continuous across the 26 m
   cascade boundary, zero step, zero doubling, zero gap.
5. Sun flank of the tube clean: zero acne stripes along the rings.
   Acne means bias low. Floating contact line means bias high. Tune
   bias in 0.006 steps, one literal per commit, after the gate.
6. Ride 10 seconds, hard carve both ways: shadow tracks the body in
   the same frame, zero lag, zero black frame.
7. Frame time beside the 7a gate value. A visible jump triggers the
   WORM_CASCADES 2 fallback talk with numbers attached.

Far cascade proof past 95 m waits for a riding or breach slice where
the worm sits that far from camera. Spawn geometry keeps the body
inside cascade 1 range.

## Risks

- Flag flip without the shader file: boot stalls at warmUp with a
  wormDepth label. The three files land together, always.
- Uniform contract drift: WGSL declarations, JS uniforms list, and
  setters match name for name. lightViewProjection comes from
  _fitCascade. wormCount comes from sync. wormTex binds at factory
  time. Any future placement uniform joins all three places in one
  diff.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common stay banned as identifiers. New names here:
  world, wormDepth, WORM_CASCADE. All clear. Grep before push.
- WarmUp skip: depth pipelines compile inside ride frames and freeze
  the first breach. The landed warmUp loop plus seeded spine plus
  visible mesh covers this. Keep it whole.
- Stock materials: zero StandardMaterial in the worm module. Custom
  WGSL ShaderMaterial only, matching every existing caster.
- Self-shadow acne on a 5.5 m curved body at a 13 degree sun. Watch
  the terminator first, contact line second. Fix order: bias, then
  softness, then cascade count.
- Hidden worm casting: _upload hides the mesh on a bad spine, and
  wake plus crystal precedent says hidden meshes skip cascade draws.
  Gate item 3 plus a hidden-state check in a later slice prove it on
  screen.
- Mouth interior winding: backFaceCulling false covers the open rim
  and funnel. Closed-solid culling waits for its own screenshot.

## Revert point

Record the 7a gate commit hash in the 7b commit message before push.
One revert of the 7b commit returns to 7a beauty with zero shadow,
since registry gains added lines only and worm.js edits stay local.
Emergency shadow-off without revert: set WORM_SHADOW back to false.
registerCaster then runs zero times, _depthMats stays empty, sync and
warmUp loops become no-ops, beauty keeps receiving shadows. That
single flag isolates caster faults from beauty faults at the gate.

## Recommendation

Ship 7b as the three-file diff above with WORM_CASCADES = 3, gated on
the spawn shadow shot plus the title-wait first-frame shot.
