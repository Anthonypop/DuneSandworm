# R6 Orig 05: Step 7 worm body, added module design

Employee orig-05, department original. Design only. Zero source edits.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, prior notes r4-19, r4-23,
r5-06, r5-13, r5x-c01. Original code reread in
~/workspace/snowflow-reference: src/vfx/surfWake.js,
src/shaders/lib/wake.wgsl, src/character/character.js,
src/character/build.js pattern via r5-06, src/main.js,
src/shaders/registry.js, src/character/controller.js dt lines.
Clean tree anchors checked in src/main.js and src/shaders/registry.js.

## Verdict

Approve the r4-23 design with one change in slicing. Ship Step 7 in
three gated slices inside the step: 7a beauty tube plus spine history,
7b shadow casting, 7c prepass. Each slice gets its own commit and its
own player POV screenshot. Prepass goes last. A black frame appearing
at 7c then points at prepass alone, with 7a and 7b already proven.
Mouth funnel detail, teeth, riding feel, spray from the worm, and
breach lift stay out of Step 7. Body tube first, proven on screen.

Gate order warning: PROGRESS.md says Step 2 gate is still pending.
Step 7 code starts only after every earlier step gate passes green.
Design now, code later.

## Teach-back: original patterns the worm copies

### Wake pattern, spine history plus data texture

surfWake.js keeps a spine ring of SPINE_MAX 96 samples, one sample per
SPINE_STEP 0.30 m of travel. Parallel preallocated Float32Array fields
hold position, right vector, odometer, clock, strength, carve. The
head sample rewrites each frame and commits after moving one step.
Old samples retire by age. A restart guard drops the count after a
gap, so a new run never sweeps a wall across old ground.

_resolve decides per-column values on the CPU and uploads one 96 by 3
RGBA float RawTexture, nearest sampling, clamp wrap. Rule from the
code: a fact needing one answer on both sides gets resolved on the
CPU and shipped as a number. The shader reads numbers. The shader
never reinterprets carve.

The mesh is a static lattice. position holds column, row, side. The
buffer carries zero world geometry. lib/wake.wgsl places every vertex
from the texture: Catmull-Rom through spine samples for position,
smoothstep blend for scalars. One shared include feeds beauty, depth,
and prepass vertex shaders, so shadow shape and drawn shape stay one
surface.

Material wiring: ShaderMaterial, shaderLanguage WGSL, explicit
attributes, uniforms, samplers lists, backFaceCulling false,
renderingGroupId 1. Shadow casting registers in the constructor via
shadows.registerCaster with a per-cascade material factory, 2
cascades, defines per cascade. registerPrepass(depth) is a separate
call from main. Identity quartet on the mesh: alwaysSelectAsActiveMesh
true, isPickable false, freezeWorldMatrix, doNotSyncBoundingInfo
true, metadata with triangle and vertex counts. The vertex shader
places vertices, so the CPU bounding box holds no truth.

warmUp lays a synthetic straight spine, uploads the texture, forces
the mesh visible, pushes uniforms, then awaits whenReady for beauty,
depth, and prepass materials with labels. Warm-up frames rasterise
real triangles behind the loading screen. A WGSL compile error fails
loading with a named label.

### Character pattern, static geometry plus transform texture

build.js builds geometry once with one Builder. One vert call pushes
position, uv, aux, and skinning data together, so attribute rows stay
in step. aux holds materialId and baked occlusion. UVs use metres of
surface. Normals come from one area-weighted smooth pass.
finishSkinned uploads static buffers, adds custom attributes with
explicit stride, then sets the same identity quartet as the wake.

character.js owns meshes, materials, pipelines. One data texture
carries bone matrices and cloth nodes. update poses and uploads.
sync pushes uniforms after camera and cascades move. Splitting the
two keeps shadow matrices from the current frame. _pushUniforms
writes cameraPos, sunDir, sunRadiance, shR, cascade matrices,
splits, params, shadowTexel, softness, bias, fog, ambient.
Allocation per frame: zero. Scratch lives at module scope or on this.

warmUp awaits whenReady for body, cloth, fur, every depth material,
and every prepass material. setVisible flips mesh visibility.
dispose frees meshes, materials, texture.

### Main pattern, order is the contract

main.js order: registerShaders first, then sky, shadows, depthPass,
terrain, controller, figure, spray, contact, wake, spells, post.
spells.addConsumers lists every spell-lit material in one place.
Warm-up order: terrain, figure, spray, wake, spells, sky, depthPass,
post, then three real frames. Loop order per frame ends with
figure.sync, wake.update, spray.update, scene.render. Triangle stats
sum metadata.triangles per system. globalThis.SNOWFLOW exposes every
system for console checks.

### Worm mapping onto these patterns

The worm is a swept tube on a spine. It takes the wake route for
placement and the character route for geometry:

- Static tube geometry from one Builder, character style. Attributes:
  position, normal, uv, aux stride 2, wormData stride 4. aux slots:
  0 hide, 1 lip, 2 mouth, 3 teeth. wormData holds spineT, arc metres
  from mouth, angle radians, radius metres.
- Spine history on the CPU, wake style. History ring behind the
  rider, sampled every 0.6 m of travel, preallocated. Head stations
  integrate forward from controller facing, bent by carve and lean.
  CPU resolves 96 stations and uploads one 96 by 4 RGBA float texture
  per frame. Rows: spine position plus arc, right vector plus radius
  scale, up vector plus mouth01, reserved zeros.
- Skinning in one shared include, lib/worm.wgsl, include name
  snowWorm. Beauty, depth, and prepass vertex shaders call the same
  wormSkinPoint and wormSkinNormal functions.
- Rider station anchor: spine centre sits below controller.position
  by the back-top offset, so feet land on the hide with zero figure
  changes. Undulation amplitude and radius pulse reach zero at the
  rider station. The standing platform holds still.
- Length frozen at 63 m: 15 m head lead, 48 m tail. Rider arc 15 m.
  Ring pitch 1.35 m in uv.x. Teleport over 10 m reseeds history
  straight behind facing. Spawn and warm-up share the seed path.

## Exact proposed diff

New files, all additive, slice 7a:

| File | Role |
| --- | --- |
| src/worm/wormGeometry.js | Pure builder, zero imports, node checkable |
| src/worm/worm.js | Sandworm class: spine, texture, materials, uniforms |
| src/shaders/lib/worm.wgsl | Spine fetch, frame, tube skinning |
| src/shaders/worm.vertex.wgsl | Beauty vertex |
| src/shaders/worm.fragment.wgsl | Hide, lip, mouth, teeth shading |
| src/shaders/wormDepth.vertex.wgsl | Slice 7b, fragment reuses terrainDepth |
| src/shaders/wormPrepass.vertex.wgsl | Slice 7c, fragment reuses prepass |

Edited files: two. src/shaders/registry.js and src/main.js.
Zero lines deleted. Zero settings changes. Zero controller, figure,
wake, terrain, post changes. Line numbers below come from the clean
tree today. Anchor text governs at Step 7 start, since earlier steps
may shift lines.

registry.js, imports area near wakeLib import, old value:

```js
import wakeLib from "./lib/wake.wgsl?raw";
```

New value:

```js
import wakeLib from "./lib/wake.wgsl?raw";
import wormLib from "./lib/worm.wgsl?raw";
```

registry.js, shader imports near wakePrepassVert import, old value:

```js
import wakePrepassVert from "./wakePrepass.vertex.wgsl?raw";
```

New value, slice 7a lines first, 7b and 7c lines in their slices:

```js
import wakePrepassVert from "./wakePrepass.vertex.wgsl?raw";
import wormVert from "./worm.vertex.wgsl?raw";
import wormFrag from "./worm.fragment.wgsl?raw";
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
import wormPrepassVert from "./wormPrepass.vertex.wgsl?raw";
```

registry.js, INCLUDES map, old value:

```js
    snowWake: wakeLib,
```

New value:

```js
    snowWake: wakeLib,
    snowWorm: wormLib,
```

registry.js, SHADERS map, old value:

```js
    wakePrepassVertexShader: wakePrepassVert,
```

New value, again split by slice:

```js
    wakePrepassVertexShader: wakePrepassVert,
    wormVertexShader: wormVert,
    wormPixelShader: wormFrag,
    wormDepthVertexShader: wormDepthVert,
    wormPrepassVertexShader: wormPrepassVert,
```

main.js line 27 area, old value:

```js
import { SurfWake } from "./vfx/surfWake.js";
```

New value:

```js
import { SurfWake } from "./vfx/surfWake.js";
import { Sandworm } from "./worm/worm.js";
```

main.js lines 143 to 145 area, old value:

```js
    const wake = new SurfWake(scene, sky, shadows, character, spray, terrain);
    onChange("showWake", (v) => wake.setEnabled(v));
    wake.registerPrepass(depthPass);
```

New value at 7a. The registerPrepass line for the worm joins at 7c:

```js
    const wake = new SurfWake(scene, sky, shadows, character, spray, terrain);
    onChange("showWake", (v) => wake.setEnabled(v));
    wake.registerPrepass(depthPass);
    const worm = new Sandworm(scene, sky, shadows, character, terrain);
    worm.registerPrepass(depthPass);
```

main.js lines 154 to 156 area, old value:

```js
    spells.addConsumers(
        terrain.material, figure.bodyMat, figure.clothMat,
        wake.material, spray.material
    );
```

New value. Legal only because the worm fragment declares the spell
light uniforms and includes snowSpellLights:

```js
    spells.addConsumers(
        terrain.material, figure.bodyMat, figure.clothMat,
        wake.material, spray.material, worm.material
    );
```

main.js line 180 area, old value:

```js
    await wake.warmUp();
```

New value:

```js
    await wake.warmUp();
    await worm.warmUp();
```

main.js lines 251 to 255 area, old value:

```js
        figure.sync(rig.camera.position);
        wake.update(dt, rig.camera.position);
        spray.update(dt, rig.camera.position);
```

New value. Slot reasoning: after figure.sync, so cascade uniforms
carry current frame matrices. Before wake.update and spray.update,
so later spray work can read worm readouts in the same frame:

```js
        figure.sync(rig.camera.position);
        worm.update(dt, rig.camera.position);
        wake.update(dt, rig.camera.position);
        spray.update(dt, rig.camera.position);
```

main.js triangle stats near line 274, old term:

```js
            (wake.mesh.isVisible ? wake.mesh.metadata.triangles : 0) +
```

New value:

```js
            (wake.mesh.isVisible ? wake.mesh.metadata.triangles : 0) +
            (worm.mesh.isVisible ? worm.mesh.metadata.triangles : 0) +
```

main.js SNOWFLOW export near line 288 gains one field: worm.

Uniform contract, beauty material, JS list order frozen:

```js
uniforms: [
    "viewProjection", "cameraPos",
    "wormStations", "wormMouthGlow", "wormTint",
    "sunDir", "sunRadiance", "shR",
    "cascadeMatrices", "cascadeSplits", "cascadeParams",
    "shadowTexel", "shadowSoftness", "shadowBias",
    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
    "ambientIntensity",
    ...SPELL_LIGHT_UNIFORMS,
]
samplers: ["wormTex", "skyLUT", "cascade0", "cascade1", "cascade2"]
attributes: ["position", "normal", "uv", "aux", "wormData"]
```

Every uniform in the list gets a WGSL declaration and a JS setter.
Every WGSL declaration gets a list entry. Samplers bind once in the
constructor. Depth and prepass materials declare position and
wormData attributes, wormTex sampler, and only the uniforms their
vertex shaders read. Shadow values start at wake values: softness
1.5, bias 0.018. WORM_CASCADES 2. Prepass vMask 0.0, hide is matte.

## Risks

### NaN dt

Root cause one from SNOWFLOW_NOTES.md: dt 0 fed into the controller,
acceleration divided by h equals 0, lean and carve went NaN, camera
roll went NaN, whole frame black, HUD stayed live. controller.js
line 115 caps h at 1/30 and line 142 divides by h. Zero dt stays
lethal upstream.

Worm rules:

- worm.update guards first line: dt must pass Number.isFinite and
  dt greater than 0 before any integration, phase advance, or damp.
  Bad dt skips integration for that frame. Uniform push still runs
  with last good values, so the tube holds its pose.
- Zero division by dt anywhere in worm code. Speed comes from
  controller fields. Phase advance multiplies dt by speed.
- Inputs lean, carve, speed01, surf, facing get finite checks with
  fallback 0. Position gets a finite check with fallback to last
  good seed. One NaN input must die at the worm border.
- Normalize calls get a length guard. A zero right vector falls back
  to facing-derived right. NaN in the spine texture poisons beauty,
  shadow, and prepass together, since all three read wormTex.
- Warm-up seed path takes zero dt. Seed math is pure placement from
  spawn position and facing.
- Title gate and freezeTime paths stay outside worm control. The
  guard above covers dt 0 arriving from any gate.

### Reserved WGSL words

Root cause two: a variable named patch broke terrain compile and
warmUp rejected. patch, filter, pass, sample sit on the reserved
list, with type, match, move, final, common. Worm vocabulary walks
straight into these traps: a sand patch, a spine sample, a filter
step, a shadow pass.

Rules:

- Every top-level WGSL name carries a worm or WORM_ prefix:
  wormSkinPoint, wormStation, WORM_LENGTH, wormTex, wormStations,
  wormMouthGlow, wormTint, vWorm. Prefixed names clear the reserved
  list and clear collisions with include helpers in one move.
- Banned as identifiers, grep before commit: patch, filter, pass,
  sample, type, match, move, final, common. Rename on sight:
  patchTone, station, smoothStepWorm, shadowStage.
- Babylon dialect names stay exact and never get reused for worm
  variables: attribute, uniform, varying, vertexInputs,
  vertexOutputs, fragmentOutputs, uniforms, input.
- Build success proves zero here. WGSL bundles as strings and
  compiles at runtime. Compile proof is warmUp plus screenshot.

### Stock materials

Root cause three: StandardMaterial props in a scene with zero stock
lights and zero whenReady gate, first compiling inside render
frames. Worm rule is absolute: ShaderMaterial with WGSL language for
beauty, depth, and prepass. Zero StandardMaterial. Zero stock
lights. Lighting comes from the shared includes: snowNoise,
snowShading, snowSpellLights, snowAtmosphere, snowShadowLookup last
in the fragment, wake and character order.

### warmUp gate

- worm.warmUp seeds a straight spine at spawn, resolves stations,
  uploads wormTex, forces mesh visible, pushes uniforms, then awaits
  whenReady with labels: sandworm material, wormDepth0, wormDepth1,
  worm prepass. Labels name the failing pipeline in console.
- main awaits worm.warmUp after wake.warmUp, behind the loading
  screen, before the three real warm-up frames.
- Slice discipline: 7a warms beauty alone. 7b adds depth materials
  to warmUp in the same commit as shadow registration. 7c adds
  prepass the same way. A material registered for rendering without
  a warmUp entry fails review.
- First real update overwrites the synthetic spine. Worm stays
  visible from spawn by design, so the gate screenshot needs zero
  special input. setVisible exists for console checks and rollback.

### Smaller risks

- Attribute, uniform, sampler lists drifting from WGSL declarations.
  Mitigation: one contract table in worm.js header, grep check
  before commit, warmUp labels at boot.
- Identity quartet skipped: Babylon culls a world-space tube by a
  stale local box, worm vanishes at some camera angles. Copy the
  quartet verbatim from buildLattice.
- Head framing: mouth near 15 m ahead may hide behind the rider
  silhouette at default camera. Gate screenshot decides. Camera
  changes belong to a later step.
- Tail shadow past cascade 1 goes missing at 2 cascades. One
  constant flips it later, decided from the gate shot.
- Spine texture layout growth: row 3 ships as zeros, so later fields
  join without a shader contract change.

## Screenshot gate criteria

Player POV in Anthony Chrome, each slice, console open:

7a beauty:
- Loading finishes. Console clean, zero WGSL errors, zero NaN
  warnings.
- Spawn frame: worm head ahead of rider, body under feet, tail
  tapering into sand behind. Terrain, sky, character all render.
- Ride straight, then hard carve: tube bends with history, rider
  station holds still, head stays ahead, tail follows the path.
- Stop: tube holds pose, zero jitter, zero black frame.
- Title screen shot included. The black scene lived there.

7b shadow:
- Cast shadow on dunes beside and behind the tube.
- Contact shadow at rider station attached, zero acne stripes on
  hide at bias 0.018. Bias tuning, if needed, lands as its own
  constants commit after the gate.

7c prepass:
- Post on: TAA, bloom, shafts, DoF all render. Frame matches 7b
  shot apart from post quality. Zero black areas, zero halos at the
  tube silhouette.
- Any black frame here reverts 7c alone. 7a and 7b stand.

All slices: build success alone never passes. HUD alone never
passes. Screenshot decides.

## Revert point

Record the last screenshot-green commit hash in the Step 7 commit
message before writing code. Today that chain reads: Step 1 green at
25e6800, Step 2 pushed at 538e17a with gate pending. Step 7 revert
target is the green commit standing at Step 7 start, after Steps 2
to 6 pass their gates.

Revert mechanics: each slice is one commit. Reverting a slice commit
restores the prior green game exactly, since edits touch registry.js
and main.js additively and new files go unimported. Fast field
rollback without a revert: remove the worm.update line in main, or
run SNOWFLOW.worm.setVisible(false) in console. Any gate failure
reverts first and debugs second, per SNOWFLOW_NOTES.md safe diff
rules.
