# R8-034 Step 7b worm shadow

Employee 34, topic 7b-worm-shadow. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r7-041 to r7-050 7b notes,
src/render/shadows.js, src/worm/worm.js, src/worm/wormGeometry.js,
src/shaders/lib/worm.wgsl, worm.vertex.wgsl, charDepth.vertex.wgsl,
wakeDepth.vertex.wgsl, terrainDepth.fragment.wgsl, registry.js, main.js.

State today: 7a scaffold sits in tree. worm.js already holds
_makeDepthMaterial, depth uniform sync in sync(), depth warmUp loop,
and registerCaster gated by WORM_SHADOW = false. The wormDepth vertex
shader file does not exist yet. registry.js has zero wormDepth entry.
Flipping the flag alone breaks warmUp. Shader plus registry land first
in the same commit as the flip.

## Teach-back: original mechanism

- shadows.js is hand rolled. Terrain, character, wake, crystals place
  vertices in vertex shaders from data textures. A generic depth pass
  would rasterise the flat lattice. Each caster reruns its own surface
  function in the depth pass. Only the projection matrix changes.
- 3 cascades, 2048 each, splits 26, 95, 330 m. Depth stores as R32F
  colour, cleared to 1.0, so PCSS can run a blocker search.
- registerCaster(mesh, makeMaterial, cascades) calls the factory once
  per cascade from the near end, pushes mesh into each renderList,
  binds via setMaterialForRendering, records mats in _perCascade.
  One mat per cascade holds its own light matrix.
- shadows.update(camera, sunDir) refits cascades each frame, texel
  snaps the centre in world space, solves light depth from height
  bounds with MARGIN 12, then writes lightViewProjection into every
  registered depth mat. Caster code never writes that matrix.
- charDepth.vertex.wgsl calls the identical skinPoint as beauty via
  snowCharSkin, outputs lightViewProjection times world. wakeDepth
  calls identical wakePoint plus wakeScalars, and wake owns a private
  depth fragment because beauty erodes with discard. Worm beauty has
  zero discard, so worm reuses terrainDepth fragment, char style.
- Frame order in main.js: shadows.update, then worm.update, then
  scene.render. worm.sync() sets wormCount and wormTime on depth mats
  in the same frame the cascades rasterise. Zero shadow lag.
- Character and wake cast into 2 cascades. Cascade 2 texel is near
  32 cm, a 2 m figure spans near 2 texels there. Worm spans 63 m long
  and 5.5 m wide at peak radius 2.75. At cascade 2 scale the body
  spans near 17 texels across. Size rule flips for the worm: cast 3.
- Receiver side already wired in 7a: worm material binds cascade0 to
  cascade2, sync() pushes matrices, splits, params, texel, softness
  1.5, bias 0.018. Terrain uses 1.8 and 0.022, wake 1.5 and 0.018,
  character 1.4 and 0.012. Hold 7a values for the 7b gate.

## Exact smallest next diff

Three files. One commit, after 7a gate passes.

1. New file src/shaders/wormDepth.vertex.wgsl, whole content:

```wgsl
#include<snowWorm>
attribute position: vec3f;
attribute wormData: vec4f;
uniform lightViewProjection: mat4x4f;
uniform wormCount: f32;
uniform wormTime: f32;
var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;
@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormSkinPoint(wormTex, uniforms.wormCount, vertexInputs.wormData.x, vertexInputs.position);
    vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);
}
```

Same wormSkinPoint call as worm.vertex.wgsl line for world. Depth
skips wormSkinNormal, uv, aux. wormTime stays declared because
worm.js lists it and sync() sets it, same shape as beauty vertex.

2. src/shaders/registry.js, two added lines beside worm entries:

```js
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
wormDepthVertexShader: wormDepthVert,
```

3. src/worm/worm.js, three value edits, zero new logic:

```js
const WORM_CASCADES = 3;          // was 2
export const WORM_SHADOW = true;  // was false
attributes: ["position", "wormData"],  // drop unused "normal" in _makeDepthMaterial
```

Cost: geometry is 5,592 verts, near 10,738 tris. Three cascades add
near 32k tri draws per frame, vertex stage only. Cheap beside terrain
clipmap in 3 cascades. Fallback if gate frame time jumps: WORM_CASCADES
back to 2 in its own commit, far shadow past 95 m goes away, record it.

Zero edits: main.js, shadows.js, lib/worm.wgsl, worm fragment, sun
azimuth 118, elevation 13.0, intensity 4.2, exposure 0.105. Height
bounds need zero change: seed centre sits terrain plus 1.09 max, top
near terrain plus 3.84, inside maxHeight plus 6 plus MARGIN 12.

## Spine NaN guards, mandatory, already in tree, keep all

1. update(dt): non-finite or dt at or below 0 skips integration,
   still syncs. simDt clamps to 0.0001 to 0.1. _time only grows by
   simDt. Title wait and freezeTime hold _time still.
2. seedSpine(): facing, position x, position z, heightAt each get a
   Number.isFinite check with a finite fallback before any write.
3. update(): controller position, facing, speed all finite-checked
   before history use. Teleport past 400 m reseeds the spine.
4. _scanFinite() walks all 96 by 4 by 4 staging floats. _upload()
   reseeds once on a bad value, scans again, then hides the mesh and
   warns once. dataTex.update runs only after a clean scan. This CPU
   scan is the real guard. WGSL clamp on a NaN input gives no promise.
5. lib/worm.wgsl floors: denom max(wormCount - 1, 1), spineT clamp
   0 to 1, station clamp 0 to 95, wormSafeAxis length floor 1e-7 with
   axis fallbacks, scale clamp 0.05 to 2.0, zLocal clamp -6 to 0.5.
6. Depth reads the identical wormTex through the identical
   wormSkinPoint. Finite spine gives finite depth verts by construction.
   Keep the scan in release builds. Zero new dt or division in 7b.

## Gate screenshots needed

Player POV, Anthony Chrome, console open:

1. Title over lit dunes, zero WGSL errors, zero whenReady rejection.
   Wait 10 s on title, click, first frame lit with worm shadow present.
2. Spawn frame: head ahead right, long shadow stretching away from sun
   at near 4.3 times body height, contact line tight under body,
   character shadow and track still visible.
3. Side view along body: head to tail shadow reads as one band across
   the 26 m cascade edge, zero step, gap, or doubling. Terminator on
   hide clean, zero acne stripes.
4. Ride 10 s, hard carve both ways: shadow bends with spine same frame,
   zero lag, zero black frame. Then stop 5 s, edge holds still.
5. Far shot with worm past 95 m: shadow still present. This shot proves
   cascade 3. Frame time readout beside 7a value in same shot set.

Fail on: black frame, missing or detached shadow, acne flood, console
compile error, stray shadow while mesh hidden. Report console text exact.

## Risks

- Flag flip without shader: warmUp rejects on wormDepth0. Land shader,
  registry, flip in one commit. Never split the flip earlier.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers. New names wormDepth,
  WORM_CASCADE, world all clear. Build pass proves zero here, WGSL
  compiles at runtime, warmUp label catches it behind loading screen.
- backFaceCulling false already set in _makeDepthMaterial. Keep it.
  Mouth funnel and teeth winding stay covered. Culling is a later slice.
- Self-shadow acne on a 5.5 m curved body at 13 degree sun. Fix order
  if gate shows stripes: bias 0.018 in small steps, softness next,
  cascade count last. Each fix its own constants-only commit.
- Hidden mesh in cascade renderList: _upload hides mesh on bad spine.
  Gate shot 1 plus console warn check proves zero stray shadow. If a
  stray shadow appears, gate via setEnabled in a follow-up slice.
- Buried tail segments later: terrain depth wins shared light rays,
  crest edges are the leak spot. Recheck at breach slice, height
  bounds too, arch top may pass maxHeight plus 18.

## Revert point

Record the 7a gate commit hash in the 7b commit message. One git
revert of 7b restores 7a: registry lines leave, worm.js values revert,
wormDepth.vertex.wgsl sits unreferenced. Emergency shadow off without
revert: WORM_SHADOW back to false. registerCaster never runs,
_depthMats stays empty, sync and warmUp loops go no-op, beauty keeps
receiving shadows. That split isolates caster faults from beauty faults.

Top recommendation: ship the 3-file diff above with WORM_CASCADES = 3,
gate on spawn plus side plus far shots before any bias tuning.
