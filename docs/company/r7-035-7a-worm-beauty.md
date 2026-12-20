# R7-035 Step 7a worm beauty pass: warmUp and uniform audit

Role: warmUp and uniform auditor. Design note only. Zero source edits.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/main.js,
src/core/gpuUtil.js, src/vfx/surfWake.js, src/shaders/lib/wake.wgsl,
src/shaders/wake.vertex.wgsl, src/character/build.js,
src/character/character.js, src/shaders/registry.js,
src/shaders/char.vertex.wgsl, src/shaders/char.fragment.wgsl,
src/shaders/wake.fragment.wgsl, src/spells/spellLights.js,
docs/company/r5-06-worm-geometry.md, r5x-b04-worm-skin.md,
r6-b-05.md plus the r6 worm warmUp grep trail.
Gate state taken from PROGRESS.md: Step 2b plus Step 3 passed in
Anthony Chrome. Step 4a stillsuit palette pushing. Step 7a designs
against that green base and touches zero palette lines.

## Verdict

Approve Step 7a as one beauty-only slice: one worm module, one tube
mesh, one ShaderMaterial, one spine data texture, one shared WGSL
library, registry entries, four added lines in main.js. Shadow
casting lands in 7b. Depth prepass lands in 7c. Spell light
consumption lands in its own later slice. Each slice carries its own
warmUp extension, commit, and screenshot gate.

Two audit calls shape the slice:

1. Spell uniforms stay out of 7a, following r5-06. r6-b-05 proposed
   shipping them whole in 7a. The uniform contract stays smaller
   without them, and the later addition is a known three-place diff:
   fragment declarations, JS list spread, addConsumers entry. Adding
   the consumer entry ahead of the declarations breaks the contract.
   Adding declarations ahead of the consumer entry leaves setters
   unowned. Both halves land together, later.
2. warmUp takes the camera position as an argument:
   `worm.warmUp(rig.camera.position)`. Copying the wake warmUp
   verbatim pushes cameraPos at the origin, since wake `_camPos`
   starts at zero and only `update` fills it. Compile still succeeds
   and triangles still rasterise, so the flaw hides. View distance,
   fresnel, and aerial terms shade wrong through the three warm
   frames in main. The argument costs one parameter and removes the
   whole class.

## Teach-back: original code patterns

### Boot and warmUp, main.js plus gpuUtil.js

- `registerShaders()` runs at main.js line 84, ahead of every
  material construction. Registry maps include names with the snow
  prefix and whole shaders to `<name>VertexShader` plus
  `<name>PixelShader` keys. A ShaderMaterial built ahead of
  registration resolves to a missing effect and never becomes ready.
- Construction order carries dependencies. Sky and shadows exist
  before wake and figure, because their material factories bind
  `sky.lut` and `shadows.maps[i]` with setTexture at construction.
  The worm constructor has the same two dependencies plus controller
  and terrain, so the worm constructs after wake, beside it.
- `registerPrepass` calls sit at construction time, lines 123 to
  158. Warm-up calls sit later, lines 173 to 192. Registration ahead
  of warmUp is load-bearing: a prepass material created after
  warmUp compiles inside a render frame, exactly the stock material
  failure shape from SNOWFLOW_NOTES.md root cause 3.
- Warm-up order: terrain, figure, spray, wake, spells, sky,
  depthPass, post passes, then three real `scene.render()` frames
  behind the loading screen. The three frames allocate render
  targets and bind every pipeline once. `spells.finishWarmUp()`
  runs after those frames because spell meshes must stand through
  them.
- `whenReady(obj, label, args)` in gpuUtil.js polls `isReady` per
  animation frame, forwards args, rejects on a throw, and rejects
  after 25 seconds with a label naming the material. A WGSL compile
  error surfaces as a named boot failure behind the loading screen.
  Materials receive `[mesh, false]` as args everywhere: character,
  wake, crystals, water, terrain.
- Boot failure path: `boot().catch` logs and calls `loading.fail`.
  A rejected worm warmUp therefore reads as a stuck loading screen
  with a named console error. The gate must check loading clears.

### Wake spine pattern, surfWake.js plus lib/wake.wgsl

- Spine ring: SPINE_MAX 96 samples, SPINE_STEP 0.30 m, parallel
  Float32Array fields for position, right vector, odometer, clock,
  strength, carve. Head sample rewrites each frame and commits after
  one step of travel. New head seeds from the sample it follows, so
  an unwritten head still forms a valid spine. Tail retires by age.
  `_maybeRestart` clears stale history after a 0.25 s gap.
- CPU resolves per-column values once. One 96 by 3 RGBA float
  RawTexture, nearest, clamp, carries the result. Row layout lives
  in the lib header comment. The shader reads numbers and holds zero
  carve logic. That split is the template for worm station rows.
- Mesh is a static lattice. The position attribute holds column,
  row, side. The vertex shader places every vertex from the texture.
  Identity quartet: alwaysSelectAsActiveMesh, isPickable false,
  freezeWorldMatrix, doNotSyncBoundingInfo. Plus renderingGroupId 1
  and metadata counts. The CPU bounding box is a lie by design, so
  culling stays off.
- lib/wake.wgsl holds the surface once. Beauty, depth, and prepass
  vertex shaders call the same `wakePoint`. Shadow shape equals
  drawn shape by construction. Normals come from differencing the
  surface, with a degenerate guard: length check, select up vector,
  divide by `max(nl, 1e-8)`. Spine fetch clamps indices and uses
  `max(count, 2.0)`, so count 0 and count 1 still fetch valid texels.
- Material wiring: ShaderMaterial, ShaderLanguage.WGSL, explicit
  attributes, uniforms, samplers lists, backFaceCulling false,
  textures bound once in the factory, SPELL_LIGHT_UNIFORMS spread
  into the beauty list. Depth materials: one per cascade, define
  WAKE_CASCADE n forcing a distinct effect, own
  lightViewProjection each. `registerPrepass` builds one material
  and calls `depth.registerCaster`.
- `_pushUniforms` writes every beauty uniform each frame and mirrors
  wakeCount plus wakeTime into depth and prepass materials. One
  flaw to leave behind: the push runs only inside the visible
  branch of `update`. A hidden wake keeps stale depth uniforms. The
  worm pushes unconditionally every frame; cost is trivial.
- warmUp lays a synthetic straight spine, uploads the texture,
  forces visible, pushes uniforms, awaits whenReady for beauty,
  each depth material, prepass. Real triangles rasterise behind the
  loading screen. The worm version seeds the real spawn spine
  instead of a synthetic one, since the worm stands visible at spawn
  in the gate shot anyway.

### Character geometry pattern, build.js plus character.js

- Builder accumulates pos, nrm, uv, aux, boneIdx, boneWt, idx in
  plain arrays. One vert call pushes every attribute together, so
  attribute rows stay in step by construction. aux holds materialId
  plus baked occlusion. One fragment shader shades every slot.
  UVs carry metres of surface. Normals come from one area-weighted
  smooth pass. Closed rings share the seam vertex.
- `finishSkinned` is the upload contract: VertexData for position,
  normal, uv, indices, then setVerticesData with explicit stride
  for custom attributes, then the identity quartet plus metadata.
- character.js splits `update(dt)` pose work from `sync(cameraPos)`
  uniform push after camera move and cascade refit. Main calls
  `figure.update(0)` plus `figure.sync(...)` ahead of
  `figure.warmUp()`, so buffers and uniforms hold real values before
  compile. The worm folds both halves into `update(dt, cameraPos)`
  plus a warmUp argument, matching wake call shape in the loop.
- Uniform push groups by source: camera, sun, SH array, cascade
  matrices through bindMatrixArray zero-copy, splits, params,
  shadow texel, softness, bias, fog and ambient from settings S,
  palette arrays, extras. viewProjection stays Babylon bound, listed
  in the uniforms array, set by hand never.
- Duplicate declaration rule: cameraPos appears in char vertex and
  char fragment, wakeTime in wake vertex and wake fragment. The JS
  uniforms list names each once. One setter feeds both stages.
- Sampler rule: WGSL declares `var wakeTex: texture_2d<f32>` plus
  `var wakeTexSampler: sampler`. The JS samplers list names only
  `wakeTex`. Babylon pairs the companion sampler by suffix.
- Scene holds zero stock lights. Every material computes own
  lighting. StandardMaterial shades black here and compiles late.
  SNOWFLOW_NOTES.md root cause 3 bans the pattern for new systems.

## Exact module plan, Step 7a

New files, all additive:

- `src/worm/wormGeometry.js`: pure builder, zero imports, node
  checkable. Static local tube, 63 m long, head lead 15 m, tail
  48 m, rider arc 15 m, rider radius pinned 1.2 m, ring pitch
  1.35 m in uv.x, 24 radial segments plus seam. Teeth: 48 cones,
  4 sides, per the frozen live dialect in r5x-b04. Attributes:
  position, normal, uv, aux stride 2, wormData stride 4. aux.x
  slots: 0 hide, 1 lip, 2 mouth, 3 teeth. aux.y baked occlusion,
  teeth ramp 0.45 root to 0.95 tip, throat 0.72 down to 0.19.
  wormData: spineT, arc metres, angle radians, radius metres.
  Mouth arc in wormData.y runs negative, 0 to -3.8. One builder
  only. The r5x-b04 two-dialect drift stays dead by having a single
  builder from day one.
- `src/worm/worm.js`: Sandworm class. Spine history ring, station
  resolve, spine texture, beauty material, uniform push, warmUp,
  setVisible, dispose. Zero allocation in update. Constructor seeds
  history, resolves stations, uploads texture, so the texture holds
  finite values from the first moment it exists.
- `src/shaders/lib/worm.wgsl`: include name snowWorm. Station
  fetch with clamped indices, Catmull-Rom spine point, frame blend,
  tube skin point, skin normal through surface differencing with
  the wake degenerate guard. Shared by beauty now, depth in 7b,
  prepass in 7c. Every top-level name carries worm or WORM_ prefix.
- `src/shaders/worm.vertex.wgsl` plus `worm.fragment.wgsl`: beauty
  pair. Fragment includes snowNoise, snowShading, snowAtmosphere,
  then snowShadowLookup after uniform declarations, matching char
  and wake fragment order. Lighting order copies char.fragment:
  wrapped diffuse, GGX specular, SH ambient plus sand bounce, sky
  LUT specular, mouth glow emissive, aerial perspective last.
  Normal turns toward viewer, geometric normal feeds shadow lookup.
  backFaceCulling false covers the throat funnel.

Spine and texture contract:

- History ring sampled every 0.6 m of rider travel, preallocated
  Float32Arrays, capacity 128. Head stations project forward from
  controller facing. Tail follows history and sinks below sand
  toward the tip. Undulation amplitude zero at rider station,
  rising toward tail. Radius scale exactly 1 at rider station.
- Spine texture 96 wide, 4 tall, RGBA float, nearest, clamp,
  RawTexture, wrap clamp both axes. Row 0: spine xyz, arc.
  Row 1: right xyz, radiusScale. Row 2: up xyz, mouth01.
  Row 3: phase, glow01, 0, 0. Layout comment lives in lib header.
- Every texel written every resolve. Zero rows collapse vertices to
  the origin and poison differenced normals. Partial writes are a
  defect, full stop.
- Spine centre sits below controller.position by back offset, so
  feet land on hide with zero figure edits. Riding feel belongs to
  Step 8.

Edited files, added lines only:

File 1, `src/shaders/registry.js`, three anchor points:

```js
import wormLib from "./lib/worm.wgsl?raw";
import wormVert from "./worm.vertex.wgsl?raw";
import wormFrag from "./worm.fragment.wgsl?raw";
// INCLUDES gains: snowWorm: wormLib,
// SHADERS gains: wormVertexShader: wormVert, wormPixelShader: wormFrag,
```

File 2, `src/main.js`, four anchor points:

```js
import { Sandworm } from "./worm/worm.js";        // beside SurfWake import
const worm = new Sandworm(scene, sky, shadows, character, terrain);
                                                  // after wake.registerPrepass line
await worm.warmUp(rig.camera.position);           // after await wake.warmUp();
worm.update(dt, rig.camera.position);             // between figure.sync and wake.update
```

Plus triangle stats term `worm.mesh.metadata.triangles` and SNOWFLOW
export gains worm. Zero existing lines change value. Zero palette
lines change. Sun azimuth 118, elevation 13.0, intensity 4.2,
exposure 0.105 stay frozen per SNOWFLOW_NOTES.md.

Slice 7b adds wormDepth vertex, registry depth entry,
`shadows.registerCaster(mesh, factory, 2)` in the worm constructor
path, depth whenReady lines in warmUp. Slice 7c adds wormPrepass
vertex, registry prepass entry, `worm.registerPrepass(depthPass)`
in main beside the wake line, prepass whenReady line. Registration
lines always land ahead of the warmUp line in main.

## WGSL contract, beauty material

Attributes, JS list equals WGSL declarations equals uploaded
buffers, name and stride:

| Attribute | WGSL type | Source |
|---|---|---|
| position | vec3f | local tube, VertexData |
| normal | vec3f | smooth pass, VertexData |
| uv | vec2f | metres of surface, VertexData |
| aux | vec2f | slot, occlusion, stride 2 |
| wormData | vec4f | spineT, arc, angle, radius, stride 4 |

Uniforms, three places each: WGSL declaration, JS list entry,
setter. Stage column shows declaration site. List names each once.

| Uniform | Type | Stage | Setter and source |
|---|---|---|---|
| viewProjection | mat4x4f | vertex | Babylon bound, hand-set never |
| cameraPos | vec3f | vertex plus fragment | setVector3, update argument, warmUp argument |
| wormCount | f32 | vertex | setFloat, resolved station count, 96 after seed |
| wormTime | f32 | vertex plus fragment | setFloat, safeDt accumulator |
| wormTint | vec3f | fragment | setColor3, class field, pushed per frame |
| wormMouthGlow | f32 | fragment | setFloat, class field, 0 at rest in 7a |
| sunDir | vec3f | fragment | setVector3, sky.sunDir |
| sunRadiance | vec3f | fragment | setColor3, sky.sunRadiance |
| shR | array vec4f 9 | fragment | setArray4, sky.sh |
| cascadeMatrices | array mat4x4f 3 | fragment | bindMatrixArray, shadows.matrixData |
| cascadeSplits | vec4f | fragment | setVector4, shadows.splits scratch |
| cascadeParams | array vec4f 3 | fragment | setArray4, shadows.paramData |
| shadowTexel | f32 | fragment | setFloat, shadows.texelSize |
| shadowSoftness | f32 | fragment | setFloat, 1.5 wake value |
| shadowBias | f32 | fragment | setFloat, 0.018 wake value |
| fogDensity | f32 | fragment | setFloat, S.fogDensity |
| fogHeightFalloff | f32 | fragment | setFloat, S.fogHeightFalloff |
| fogStart | f32 | fragment | setFloat, S.fogStart |
| aerialStrength | f32 | fragment | setFloat, S.aerialStrength |
| ambientIntensity | f32 | fragment | setFloat, S.ambientIntensity |
| sssStrength | f32 | fragment | setFloat, S.sssStrength |

Samplers, bound once in the factory, companion sampler declared in
WGSL with Sampler suffix, base name only in JS list:

| Sampler | Stage | Binding |
|---|---|---|
| wormTex | vertex | spine RawTexture |
| skyLUT | fragment | sky.lut |
| cascade0, cascade1, cascade2 | fragment | shadows.maps[i] |

Varyings: vWorld vec3f, vNormal vec3f, vUV vec2f, vAux vec2f,
vWorm vec4f, vViewDist f32. Vertex writes all six. Fragment reads
all six. Shadow receive works in 7a through cascade samplers.
Shadow cast waits for 7b, so the 7a gate judges receive shading
only and records cast shadow absence as expected.

Later slices, contract fixed now so diffs stay mechanical:

- 7b depth material per cascade: vertex wormDepth, fragment
  terrainDepth shared. Attributes position, wormData. Uniforms
  lightViewProjection Babylon bound, wormCount, wormTime. Sampler
  wormTex. Define WORM_CASCADE n. backFaceCulling false.
  _pushUniforms mirrors wormCount plus wormTime into each depth
  material every frame, unconditionally.
- 7c prepass material: vertex wormPrepass, fragment prepass shared.
  Attributes position, wormData. Uniforms viewProjection,
  wormCount, wormTime. Sampler wormTex. Varyings vViewZ from clip
  w, vMask 0.0.
- Spell slice: fragment gains spellLightPos, spellLightCol,
  spellLightCount declarations plus snowSpellLights include, JS
  list gains SPELL_LIGHT_UNIFORMS spread, main addConsumers gains
  worm.material. Setters belong to SpellLights.apply. All three
  places land in one commit.

## warmUp sequence, exact

```js
async warmUp(cameraPos) {
    this._seedHistory();          // straight spine at spawn, finite checked
    this._resolveStations();      // every texel written, finite scan inside
    this.dataTex.update(this._texData);
    this.mesh.isVisible = true;
    this._pushUniforms(cameraPos);
    await whenReady(this.material, "worm body material", [this.mesh, false]);
    // 7b: loop depth materials, whenReady each with own name label
    // 7c: whenReady prepass material, label "worm prepass"
}
```

Audit points on the sequence:

- Seed plus resolve plus upload ahead of whenReady means the three
  warm frames in main rasterise the real tube at spawn. A pipeline
  compiling against zero triangles hides shape errors until first
  ride. Wake synthetic spine exists for the same reason.
- _pushUniforms ahead of whenReady means every uniform holds a real
  value at first bind. Unset uniforms default to zero in Babylon,
  which compiles fine and shades wrong: sunRadiance zero reads as a
  black worm in the warm frames and could pass a lazy glance as a
  shadow. Push first, compile second.
- Label text matters. The 25 second rejection names the label in
  console. "worm body material" matches character label style and
  separates worm failure from wake and figure failure at a glance.
- Main awaits worm.warmUp after wake.warmUp, ahead of
  spells.warmUp, inside the compiling pipelines phase. Loading
  screen stays up through compile. First loop frame then overwrites
  spine state through update, same handover as wake.
- Mesh starts visible after constructor seed. Constructor runs
  behind the loading screen and main renders zero frames between
  construction and warmUp, so an early visible flag draws nothing
  early. setVisible(false) remains the emergency hide.
- Dispose covers mesh, material, dataTex in 7a, plus depth and
  prepass materials as slices add them. Wake dispose is the shape.

## NaN spine history guard

SNOWFLOW_NOTES.md load-bearing rule: clamp and damp pass NaN
through forever, dt 0 fed into division poisoned camera roll and
blacked the scene. The worm guard has five layers. Each layer
assumes the layer ahead of it can fail.

Layer 1, input sanitation in update, first lines:

```js
const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
```

- Phase, glow easing, undulation read safeDt only. Division by dt
  appears nowhere in the module. Easing uses 1 minus exp(-k times
  safeDt), safe at zero. freezeTime dt 0 freezes worm motion and
  keeps every uniform finite.
- Controller position, velocity, facing, lean, carve pass a finite
  check before entering spine maths. Helper `fin(v, fallback)`
  returns fallback on NaN and infinity. Lean and carve default 0.
  Position defaults to last good position. Facing defaults to last
  good facing.
- On non-finite controller position: skip history write, keep last
  good texture, still push uniforms with last good wormTime. The
  worm freezes for a frame. The frame survives.

Layer 2, history laying:

- Distance gate uses explicit finite check ahead of comparison.
  NaN comparisons return false, so a NaN step distance silently
  stalls laying and leaves a frozen tail with zero error signal.
  Check finite, then compare against 0.6 m step.
- Teleport jump over 10 m reseeds history straight behind facing.
  Spawn, warmUp, and teleport share one seed path.
- Seed writes every ring slot. A partially seeded ring holds zeros
  at the origin, and station resolve would sweep the tail through
  the origin on frame one.
- Terrain heightAt results pass fin() with last good height as
  fallback. Heightfield sampling at a wild coordinate stays a
  shading question, never a NaN source.

Layer 3, station resolve:

- Tangent length guard: length above 1e-6 builds right and up from
  cross products. Below the guard, previous station frame copies
  forward. First station falls back to facing basis.
- radiusScale clamps 0.2 to 1.6 after fin() with fallback 1.
  mouth01 and glow01 clamp 0 to 1 after fin() with fallback 0.
  Clamp alone passes NaN, so fin() always runs first. Order is the
  guard.
- Undulation phase derives from arc plus wormTime, both finite by
  construction. Amplitude envelope zero at rider arc by formula.

Layer 4, texture upload gate:

- Scan all 1536 floats of _texData with Number.isFinite ahead of
  dataTex.update. Cost is noise against a frame. On any failure:
  skip upload, keep last good texture on GPU, console.warn once
  with a latched flag. The drawn worm holds last good shape while
  CPU state recovers. A NaN texel reaching the vertex shader can
  smear triangles across the screen, per r5-06 camera-covering
  geometry analysis. This scan is the last CPU checkpoint.
- Uniform values get the same treatment cheaply: wormTime
  accumulator only grows by safeDt, wormCount is a resolved integer,
  tint and glow are class fields written through clamped setters.

Layer 5, WGSL side:

- Station fetch clamps indices, count through max(count, 2.0),
  denominators through max(value, 1.0) or max(value, 1e-8) following
  wake lib shapes. Normal differencing keeps the wake select guard.
- Derivative calls in fragment sit in uniform control flow, ahead
  of slot branches, per r5x-b04. Divergent derivatives corrupt
  silently.
- Shader holds zero dt, zero division by a uniform that can reach
  zero, zero normalize on a possibly zero vector without the guard.

## Risks

- NaN history: covered by the five layers above. Residual risk sits
  in terrain heightAt and controller state arriving non-finite for
  many frames. Symptom reads as a frozen worm over a live scene.
  That failure shape beats a black scene and names its own cause.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common, varying outside Babylon dialect. The sand
  shader patch incident in SNOWFLOW_NOTES.md root cause 2 is the
  precedent. Worm vocabulary traps: sand patch becomes patchTone,
  spine sample becomes station, ring band becomes ringBand, cast
  flag becomes castsShadow, mouth type becomes mouthSlot. Grep new
  WGSL against the banned list ahead of commit. Build success
  proves zero here, WGSL compiles at runtime in Chrome.
- warmUp omission or misorder: any worm material missing from
  warmUp compiles inside a render frame or fails silently as a
  missing mesh. Any registerPrepass line landing after the warmUp
  line in main creates the same hole. Audit check at review: count
  ShaderMaterial constructions in worm.js, count whenReady calls in
  warmUp, counts match. 7a counts read 1 and 1.
- Uniform drift: declaration without list entry, list entry without
  declaration, setter without either. Review check: extract uniform
  names from worm WGSL files, extract JS list, diff the sets,
  confirm each name has a setter call or Babylon-bound status.
  viewProjection and lightViewProjection are the only Babylon-bound
  names. Samplers get the same set diff with Sampler suffix stripped.
- Stock materials: banned in this module. ShaderMaterial with WGSL
  language flag only, matching wake and character wiring. Scene
  holds zero stock lights, so a StandardMaterial worm shades black
  and compiles late. Both failure shapes already burned the project.
- Identity flags: skipping alwaysSelectAsActiveMesh or bounding
  sync culls a world-space tube by stale local bounds. Worm
  vanishes at some camera angles while shadow stays. Copy the wake
  quartet whole, renderingGroupId 1, metadata counts.
- Rider contact: relief and breathing fade to zero near rider arc
  15 m, weighted by topness, else hide rises through boots.
  Radius scale pinned 1 at rider station protects the platform.
- Cascade span: 63 m body crosses cascade splits 26, 95, 330 m.
  Receive shading samples all three cascades in 7a. Cast starts at
  2 cascades in 7b with wake softness and bias values. Tune from
  gate screenshot in a constants-only diff.
- Consumer list: worm.material stays out of spells.addConsumers in
  7a. The fragment declares zero spell uniforms, so consumer entry
  would push setters against undeclared names. Entry arrives with
  the spell slice, same commit as declarations.
- Palette scope creep: 7a adds zero numeric edits to existing
  files. Worm colours live in worm fragment constants plus wormTint.
  Step 4a stillsuit lines and Step 2b terrain lines stay untouched,
  so a gate failure attributes cleanly to worm code.

## Screenshot gate criteria, Step 7a

Player POV in Anthony Chrome, console open, post chain on. Title
shot included, since the black scene lived at title.

1. Loading screen clears with zero stall. Console shows zero WGSL
   compile errors, zero whenReady rejections, zero NaN warnings.
2. Title frame: SANDWORM title, sand dunes, golden ridges, hooded
   character, footprint track after W. Step 2b plus Step 3 pass
   state holds with worm code in tree. Regression check first.
3. Spawn frame: worm head ahead of rider, body under feet, tail
   tapering into sand. Feet contact hide with zero float, zero
   sink through boots.
4. Rear three-quarter plus side view: ring plates read, lip and
   mouth slots read, teeth read at head, throat occlusion darkens
   inward, dorsal to belly gradient holds, receive shading tracks
   sun direction.
5. Ride straight, then hard carve: tube bends with history, rider
   stays planted, tail follows the carve path, lean and carve
   readouts finite, wormTime advancing.
6. Stand still 10 seconds: worm holds shape, breathing subtle,
   zero jitter, zero origin spikes, zero screen smear.
7. Cast shadow absence recorded as expected in 7a. 7b gate judges
   cast shadow, contact shadow, acne. 7c gate judges TAA stability
   at silhouette and post behaviour.

Fail rule: any black frame, missing worm, NaN readout, console
compile error, loading stall stops the slice. Revert 7a whole.
Prior steps stand.

## Revert point

Last green base: Step 2b palette trim commit cbfb94a plus Step 3 UI
reskin commit 86ed9a8, gate passed in Anthony Chrome per
PROGRESS.md round 7 entry. Step 4a commit c0f3038 pushes ahead of
7a and gets its own gate. Step 7a lands as one commit on top of the
then-current green head, hash recorded in PROGRESS.md at push time.
Revert is that single commit. Emergency hide ahead of revert:
worm.setVisible(false) through SNOWFLOW export, or removal of the
worm.update plus worm.warmUp lines in main.js, restores prior game
behaviour while files stay in tree. Registry entries alone draw
nothing.
