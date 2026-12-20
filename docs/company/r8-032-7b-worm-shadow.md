# R8-032 Step 7b worm shadow

Employee 32, topic 7b-worm-shadow. Note only. Zero source edits.
Gate state: Steps 4a, 5, 6 PASSED Dec 20 19:19 to 19:22 HKT. Step 4b
pushing, gate pending. Worm code sits in the tree already: src/worm/,
lib/worm.wgsl, worm vertex and fragment, main.js wiring. Flags in
src/worm/worm.js line 16 and 17 hold WORM_SHADOW and WORM_PREPASS at
false. Step 7b ships after the 7a beauty gate passes, own commit, own
screenshot gate, per SNOWFLOW_NOTES.md safe diff rules.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-041 to r7-050 heads,
src/render/shadows.js full, src/worm/worm.js full,
src/worm/wormGeometry.js full, src/shaders/lib/worm.wgsl,
worm.vertex.wgsl, charDepth.vertex.wgsl, wakeDepth.vertex.wgsl,
terrainDepth.fragment.wgsl, registry.js, shadowLookup.wgsl head,
character and wake caster lines, main.js boot and loop order.

## Top finding

Flipping WORM_SHADOW to true today breaks boot. The depth factory in
worm.js line 68 asks Babylon for vertex shader wormDepth. That file
does not exist. registry.js holds wormVertexShader and
wormPixelShader only. warmUp would wait on a missing pipeline behind
the loading screen. The 7b diff below adds the missing shader plus
registry lines first, then flips the flag, all in one commit.

## Teach-back: original mechanism

- src/render/shadows.js runs hand-rolled cascaded shadow maps. Three
  cascades, 2048 by 2048 each, splits at 26, 95, 330 metres. Depth
  lands in R32F colour targets cleared to 1.0, so PCSS in
  lib/shadowLookup.wgsl runs a blocker search on raw depth.
- Babylon generic depth stays unused for one reason: terrain,
  character, wake and worm vertices reach world space inside vertex
  shaders, from data textures. A generic pass would rasterise the raw
  lattice. Each depth pass reruns the same placement function as the
  beauty pass. Only the projection matrix changes.
- registerCaster(mesh, makeMaterial, cascades) at shadows.js line 153
  is the whole contract. It calls makeMaterial(i) once per cascade,
  pushes the mesh into maps[i].renderList, binds the material with
  setMaterialForRendering, stores it per cascade. One material per
  cascade holds its own lightViewProjection with zero mid-frame
  uniform juggling. A define such as WAKE_CASCADE 0 forces a distinct
  Effect per cascade. The define stays unused inside the shader text.
- shadows.update(camera, sunDir) refits each cascade every frame:
  frustum slice bounding sphere, relative radius quantise, texel snap
  of the centre in world space, light depth solved from height
  bounds, MARGIN 12 m on top. It then writes lightViewProjection into
  every registered depth material. main.js calls it before per-system
  sync each frame, so receivers carry current matrices.
- Character casts into 2 cascades, CHAR_CASCADES line 38. Wake casts
  into 2, WAKE_CASCADES line 75. Both are small; cascade 2 texels
  cover about 32 cm and a two-metre figure reads as a smudge there.
  Terrain casts into all 3.
- Receivers need zero edits. Terrain, character, wake, water,
  crystals and the worm fragment already sample cascade0, 1, 2
  through sunShadow. Worm receiver values already sit in worm.js
  sync: shadowSoftness 1.5, shadowBias 0.018, copied from wake.
  Terrain receiver holds 1.8 and 0.022.
- Depth fragment reuse: terrainDepth.fragment.wgsl writes
  input.position.z into the R32F target. Character depth uses it.
  Worm depth uses it too. The worm surface has zero alpha discard,
  so it needs zero custom fragment. Wake carries its own fragment
  only because its erosion discards texels.
- Warm-up rule from SNOWFLOW_NOTES.md: every new material gets a
  whenReady gate behind the loading screen. worm.js warmUp already
  loops this._depthMats. main.js already awaits worm.warmUp() after
  wake.warmUp() and before the warm render-target frames. sync()
  already pushes wormCount and wormTime into each depth material.
  Registration, factory, warm-up and sync all exist. Only the shader
  file, registry entry and flag values are missing.

## Exact smallest next diff

Three files. Zero edits to main.js, shadows.js, receivers, settings.

### 1. New file src/shaders/wormDepth.vertex.wgsl

Mirror charDepth.vertex.wgsl shape. Same wormSkinPoint call as
worm.vertex.wgsl line 20, light matrix in place of viewProjection:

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
    let clip = uniforms.lightViewProjection * vec4f(world, 1.0);
    let bad = any(world != world) || any(clip != clip);
    vertexOutputs.position = select(clip, vec4f(0.0, 0.0, 2.0, 1.0), bad);
}
```

The bad branch parks the vertex past the far plane, z 2.0 with w 1.0,
so the rasteriser clips it. Spine NaN then casts zero shadow pixels.
Identifier check against the banned list in SNOWFLOW_NOTES.md: world,
clip, bad, wormData, wormTex all clear. Zero reserved words.

### 2. src/shaders/registry.js, two lines

After the wormFrag import at line 70:

```js
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
```

After wormPixelShader at line 137:

```js
wormDepthVertexShader: wormDepthVert,
```

Babylon resolves vertex name wormDepth to wormDepthVertexShader.
Fragment name terrainDepth already resolves. snowWorm include
already registered at line 88.

### 3. src/worm/worm.js, five value edits

- Line 15: WORM_CASCADES 2 becomes 3. Reason below.
- Line 16: WORM_SHADOW false becomes true.
- Line 71: attributes ["position", "normal", "wormData"] becomes
  ["position", "wormData"]. The depth shader declares zero normal.
  Original rule: JS list matches shader declarations exactly.
- Line 72: uniforms ["lightViewProjection", "wormCount", "wormTime"]
  becomes ["lightViewProjection", "wormCount"]. wormSkinPoint reads
  zero time value today.
- Line 188: depth sync loop sets wormCount only. Drop the wormTime
  setFloat for depth materials. Prepass line stays untouched for 7c.

Keep defines ["WORM_CASCADE " + cascade], backFaceCulling false,
wormTex binding, fragment terrainDepth. All match wake pattern.

### Cascade count: 3, with numbers

Worm length 63 m, peak radius 2.75 m, geometry 180 length segments
by 28 radial, about 10.5k triangles with mouth and teeth. Seed puts
the head 20 m ahead and 7 m to the side, body trailing 63 m. Tail
and far breach views land past the 95 m split with ease. Radius
2.75 m spans about 8 cascade 2 texels, so the far shadow stays
legible. Cost: 3 depth draws, about 31k triangles total, zero new
targets. Terrain already redraws a far larger clipmap into all 3.
r7-041, r7-044, r7-045, r7-046 all reached 3 as well. The prepared
value 2 copies the character pattern past its size logic.

Height check: terrain.js line 205 sets bounds minHeight minus 4,
maxHeight plus 6. Fitter adds MARGIN 12. Parked worm centre sits at
terrain height plus radius times 0.42, top near 3.85 m above ground.
Well inside the light volume. A future breach arc rechecks this.

## Spine NaN guard design, mandatory

Existing guard in worm.js, audited line by line:

1. update() line 163: non-finite dt or dt at or below 0 skips
   integration, still syncs. simDt clamps to 0.0001 to 0.1. This
   closes the black-scene dt 0 path from SNOWFLOW_NOTES.md.
2. seedSpine(): facing, position x and z each pass Number.isFinite
   with safe fallbacks. heightAt result passes Number.isFinite with
   character y, then 0, as fallbacks. Right and up rows hold
   constants. Radius scale row holds 1.
3. update() line 171: controller position, facing, speed all finite
   before any history write. Teleport past 400 m reseeds.
4. _scanFinite() walks all 1536 floats of the 96 by 4 texture.
   _upload() reseeds once on a bad value, rescans, and on a second
   failure hides the mesh, warns once, skips the texture update.
   Only finite data reaches the GPU through this path.
5. WGSL side: wormStation clamps column 0 to 95. wormSkinPoint
   clamps spineT 0 to 1, denom floor 1.0, scale clamp 0.05 to 2.0,
   zLocal clamp minus 6.0 to 0.5. wormSafeAxis falls back under
   length 1e-7.

Holes the 7b diff closes:

- wormSafeAxis with NaN input: length returns NaN, NaN under 1e-7
  reads false, division returns NaN. clamp with NaN input also
  passes NaN through. The CPU scan guards the texture today. The
  depth shader bad branch above adds a second wall for the shadow
  path, so one missed CPU path still casts zero shadow. Beauty
  keeps relying on the CPU scan. Fixing wormSafeAxis itself belongs
  to a 7a guard slice, since beauty and prepass share the include.
- First-upload failure: texture starts as zeros. Zero spine is
  finite, collapses near origin at scale floor 0.05, and the clip
  guard stays silent. _upload hides the mesh, yet render-target
  respect for isVisible stands unproven in our notes. Wake relies
  on isVisible the same way, line 294. Add one guard in the
  _upload failure branch: write a buried finite spine, centre y
  minus 1000, right (1,0,0) scale 1, up (0,1,0), then
  dataTex.update, then hide the mesh. A buried worm casts zero
  shadow under every visibility rule. Six lines, failure path only.
- cameraPos enters sync unchecked. Depth path reads zero camera
  value, so 7b stays safe. Flag for 7a: finite check in update()
  before copyFrom.

Guard test before push: force one NaN into _texData in a local run,
confirm reseed fires, confirm zero shadow streak in the gate shot,
confirm console warn prints once. Remove the forced value after.

## Gate screenshot needed

Parent session in Anthony Chrome, player point of view, live link:

1. Spawn view, worm beside character: long shadow on sand, attached
   at the body base, pointing away from the sun. Sun azimuth 118,
   elevation 13.0, both frozen.
2. Camera turn left and right: shadow edge holds still, zero crawl,
   zero speckle acne on the worm shaded side, clean terminator.
3. Walk 30 m plus, look back: shadow still present. Cascade 1 proof.
4. Walk 120 m plus, look back: worm and shadow still read. Cascade
   2 proof, the reason WORM_CASCADES holds 3.
5. Character standing inside the worm shadow band: character darkens.
   Receiver proof with zero receiver edits.
6. Regression frame: title, stillsuit, sash, trench track, character
   shadow match the 4a, 5, 6 gate. Boot clears the loading screen.
   Console clean. HUD alone proves nothing; canvas decides.

Any failure reverts the 7b commit whole. Fix forward after the green
frame returns.

## Risks

- Missing shader or registry typo: warmUp stalls or rejects behind
  the loading screen. Build plus boot shot catches it. This exact
  failure waits today if the flag flips alone.
- Uniform or attribute list drift between JS and WGSL: compile
  warnings or silent zero values. The diff trims both lists to the
  shader declarations.
- Acne on the curved flank at grazing sun, or contact gap from the
  normal offset in shadowLookup. Bias values copy wake, a proven
  curved surface. Gate shot 2 judges. Tune shadowBias in sync only,
  one value per retry, after a revert.
- Mouth funnel and teeth cast too, since depth draws the full mesh.
  Same surface as beauty, so the shadow stays honest.
- Cascade 2 cost on weak GPUs: about 10.5k extra triangles. Small
  beside the terrain clipmap redraw. Note frame time at the gate.
- Parked worm reads static. Shadow slice adds zero motion. Riding
  and breach steps own motion later.

## Revert point

Last green before 7b: the 7a gate commit, hash recorded in
PROGRESS.md at 7b push time. Today live green holds Steps 4a, 5, 6,
with 4b gate pending and 7a ungated, so 7b waits its turn. Fast
revert inside the diff: WORM_SHADOW back to false restores 7a
exactly, shader file inert. Full revert: drop the 7b commit, three
files, zero other system touched.

## Recommendation

Ship 7b as the three-file diff above, WORM_CASCADES 3, depth clip
guard plus buried-spine failure guard included, after the 7a gate.
