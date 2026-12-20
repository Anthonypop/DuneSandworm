# R7-036 Step 7a Worm Beauty Pass: Performance Cost Estimate

Role: performance cost estimator. Design note only. Zero source edits.
Gate state read from PROGRESS.md: Step 2b palette trim plus Step 3 UI
reskin PASSED in Anthony Chrome (sand dunes, golden ridges, hooded
character, footprint track, no black scene). Step 4a stillsuit palette
pushing now. Step 5 wake recolour pushing. Step 7a follows those gates.

Verdict up front: ship 7a as one GPU swept tube on the wake spine
pattern, shaded with the character material-slot pattern, at 160 columns
by 32 radial segments. Estimated added cost: 4 draw calls, 10,176 beauty
triangles, 8 KB texture upload per frame, under 0.1 ms CPU, and a GPU
vertex load well under the existing wake. Fragment cost during a close
breach is the real budget item, so the fragment contract below caps
noise octaves, shadow taps, and sky samples at character level.

## Teach-back: original code patterns this design copies

### Wake spine pattern (src/vfx/surfWake.js, lib/wake.wgsl)

- The mesh carries zero authored geometry. `position` holds
  (column, row, side) lattice indices. The vertex shader places every
  vertex from a data texture: SPINE_MAX 96 samples, 3 rows, RGBA32F,
  nearest, clamp. Row 0 is (x, y, z, distance). Row 1 is
  (rightX, rightZ, ampL, ampR). Row 2 is (curlL, curlR, age, unused).
- Spine history is a ring. Samples commit every SPINE_STEP 0.30 m of
  travel. The head sample rewrites every frame and freezes on commit.
  A fresh head seeds from the sample it follows, so an unwritten head
  still forms a valid spine. `_maybeRestart` drops stale history after
  a stop, which prevents a swept wall reconnecting across old ground.
- CPU resolves per-sample scalars once per frame in `_resolve` and
  ships resolved numbers. The shader never re-interprets gameplay
  state. Allocation per frame is zero: flat Float32Arrays, one
  `dataTex.update`, one uniform push, only while visible.
- `lib/wake.wgsl` is the single surface definition. Beauty, depth,
  prepass, and fragment erosion all call `wakePoint`. Spine position
  uses Catmull-Rom through 4 textureLoads. Scalars blend with a
  smoothstep weight for C1 continuity. Normals come from differencing
  `wakePoint` three times in wake.vertex.wgsl, with edge-flipped
  offsets and a degenerate guard: length check, fallback up vector,
  `max(nl, 1e-8)` before division.
- Cost shape of the wake, measured from constants: COLS 128, ROWS 18,
  two sides gives 4,608 vertices and 8,636 triangles. Each beauty
  vertex evaluates `wakePoint` 3 times. Each evaluation runs
  `wakeSection`, a 20-step integral with pow, cos, and sin per step,
  plus 3 noise2 calls for the lump field. Beauty alone is roughly
  13,824 point evaluations and 276,480 section steps per frame.
  Depth (2 cascades) and prepass repeat placement at lower cost.
- Warm-up lays a synthetic straight spine, marks the mesh visible,
  pushes uniforms, then awaits `whenReady` for beauty, each depth
  material, and prepass. Pipelines compile behind the loading screen
  with real triangles rasterised.

### Character geometry pattern (src/character/build.js, character.js)

- Geometry authors in tables. A Builder accumulates pos, nrm, uv, aux,
  boneIdx, boneWt, idx. Surfaces are lofted tubes and swept rings.
  SEG is 14 around a limb. Closed rings wrap `(s + 1) % SEG`, so the
  seam shares vertices and stays smooth.
- UVs carry metres of surface. Fabric scales in the fragment shader
  stay physical on every body part. `aux` carries (materialId,
  bakedOcclusion). One fragment shader shades the whole figure across
  slots M_ROBE 0 through M_FUR 6. Cavities carry heavy baked AO.
- `finishSkinned` upload contract: VertexData for positions, indices,
  normals, uvs with static buffers, `setVerticesData` for custom
  attributes, then the identity quartet: alwaysSelectAsActiveMesh,
  isPickable false, freezeWorldMatrix, doNotSyncBoundingInfo. The
  vertex shader places vertices in world space, so CPU bounds lie and
  frustum culling switches off.
- Materials split by vertex program, share fragment stages where
  possible: body char/char, cloth cloth/char, depth charDepth plus
  shared terrainDepth fragment, prepass charPrepass plus shared
  prepass fragment. Each ShaderMaterial declares exact attributes,
  uniforms, samplers, and WGSL language. The lists are the contract
  Babylon builds buffers from.
- Palette lives CPU-side in vec4 arrays uploaded per frame. Samplers
  skyLUT and cascade0..2 bind once at construction. Rendering group 1,
  opaque. Shadow casting into 2 of 3 cascades. Fur casts into none,
  a documented cost call. Prepass registration stays separate from
  shadow registration. `update` poses and uploads; `sync` pushes
  uniforms after camera move and cascade refit. One-frame shadow lag
  is the symptom when the split collapses.
- registry.js registers includes as snow-prefixed fragments and whole
  shaders as nameVertexShader / namePixelShader. `registerShaders()`
  runs before every material construction in main.js. Boot order:
  sky, shadows, depthPass, terrain, figure, spray, wake, spells,
  post, then warmUp calls, then 3 real frames, then the run loop.
- perf.js gives the measurement surface: median, p95, p99 frame ms,
  drawCalls latched per frame, systemMs CPU marks, GPU frame time via
  timestamp queries. Cost gates below read these numbers directly.

### Prior worm notes (r5-06, r5x-c01, r5x-b04)

- Live worm dimensions from the broken build: 63 m long, 15 m ahead
  of rider, 48 m behind, lip radius 1.85 m, rider station radius
  pinned at 1.2 m. The unused builder describes a 42 m animal with
  max radius 2.65 m and no rider station. Keep live dimensions
  canonical. One builder only; two builders drift.
- Four material slots suffice: hide, lip, mouth, teeth. Spell light
  consumer registration stays out until the fragment declares spell
  light uniforms.
- Black-scene mechanisms ranked in r5-06: WGSL compile error stalls
  boot inside awaited warmUp; NaN spine geometry covers the camera;
  prepass poison blacks the post chain. Plain material failure only
  removes the worm.

## Cost model

### Geometry tiers (beauty pass, one tube, seam vertex duplicated)

| Tier | Columns | Radial | Vertices | Triangles | Verdict |
|---|---|---|---|---|---|
| Low | 128 | 24 | 3,200 | 6,096 | Faceting on a 1.85 m lip at ride distance |
| Ship | 160 | 32 | 5,280 | 10,176 | Smooth lip, ring relief readable |
| High | 256 | 40 | 10,496 | 20,400 | Reserve for a later close-up slice |

Reference points: wake beauty is 8,636 triangles. Character body,
cloth, and fur together sit in the same order. Terrain clipmap and
post chain dominate the frame. A 10k triangle tube is noise in the
triangle budget and signal only in fragment coverage.

Column spacing at ship tier: 63 m over 160 columns gives 0.39 m per
column, close to wake SPINE_STEP 0.30 m. Ring grooves every 1.2 m get
roughly 3 columns per groove, enough for vertex relief with fragment
detail carrying the fine scale.

### Vertex cost

Analytic ring placement replaces the wake section integral. One
`wormPoint` evaluation: 4 textureLoads for Catmull-Rom spine, 4 for
frame and scalars, 1 sin/cos pair for the ring angle, radius profile
from a small polynomial, ring groove modulation from 1 sin. Roughly
30 to 50 ALU plus 8 loads.

Per frame at ship tier:

- Beauty: 5,280 vertices times 3 evaluations for differenced normals
  = 15,840 evaluations.
- Depth cascade 0, depth cascade 1, prepass: 5,280 vertices times 1
  evaluation each = 15,840 evaluations. Depth and prepass vertex
  shaders skip normal differencing, following charDepth and
  charPrepass.
- Total: 31,680 evaluations, each far cheaper than one wakePoint
  with its 20-step integral and 3 noise calls. Estimated vertex GPU
  time: under 0.05 ms on discrete hardware, under 0.15 ms on
  integrated. The wake already pays more than this every surfing
  frame and passed its gates.

Relief rule: vertex displacement stays in `wormPoint` inside
lib/worm.wgsl so beauty, depth, and prepass share one surface, the
same guarantee snowWake gives the wake. Relief amplitude cap 0.04 m,
matching the r5-06 accepted mismatch scale. Fragment normal detail
carries finer scale at zero vertex cost.

### Fragment cost (the real budget)

Screen coverage drives cost. A breaching worm at ride distance can
cover 30 to 60 percent of a 1080p frame: 0.6M to 1.2M pixels. At
1440p the same framing reaches 2.2M pixels. Per-pixel contract, capped
at character level:

- 1 sunShadow call (PCSS taps inside snowShadowLookup, same as char
  and wake fragments).
- 1 skyLUT textureSampleLevel for reflection, same as char.
- 2 noise2 octaves maximum for hide mottling and groove darkening.
  Wake fragment uses 2 noised calls plus ign rotation. Char uses 1
  noise2. Worm hide at 2 octaves matches wake.
- Zero spell light loop in 7a. Adding SPELL_LIGHT_UNIFORMS later
  costs 4 light evaluations per pixel and needs its own gate.
- Zero discard. Erosion discard in wake forces its own depth and
  prepass fragments. Worm keeps shared terrainDepth and prepass
  fragments, saving 2 pipeline compiles and early-z loss.
- backFaceCulling true. Character and wake set false for open sheets
  and curled walls. A closed tube with a reversed-winding mouth
  funnel renders correctly with culling on, halving worst-case
  overdraw where the far wall overlaps the near wall. Gate screenshot
  must show the throat interior to prove winding. Fallback is false
  with a measured overdraw note in the gate report.

Estimated fragment add during a close breach: 0.3 to 0.8 ms at 1080p
on discrete hardware. Idle or distant worm: under 0.1 ms. Budget
ceiling for the gate: median frame time rise at most 0.5 ms and p99
rise at most 1.0 ms against the Step 5 baseline in the same framing.

### CPU and upload cost

- Spine history: 128 samples, ring buffer, flat Float32Arrays, zero
  allocation per frame, following surfWake.js exactly.
- Per frame CPU: head write, retire check, resolve loop over live
  samples (at most 128 iterations of simple arithmetic), one texture
  upload. Estimated under 0.05 ms. Add `mark("worm", ms)` beside the
  existing system marks so the overlay proves it.
- Upload: 128 by 4 RGBA32F = 8,192 bytes per frame. Wake uploads
  4,608 bytes. Both are trivial against deformation targets at
  2048 RGBA16F ping-pong.
- Static lattice buffer: 5,280 vertices, position only, uploaded
  once. Zero per-frame vertex buffer rewrite. This beats the r5 CPU
  bend plan on upload cost and removes updateVerticesData churn.
- Draw calls: beauty 1, depth 2, prepass 1 = 4 added. Overlay
  drawCalls must rise by exactly 4 with the worm visible.

### Boot cost

Four new pipelines: worm beauty, wormDepth cascade 0, wormDepth
cascade 1, wormPrepass. Shared fragments terrainDepth and prepass
already compile for character and terrain. WGSL compile at boot adds
an estimated 50 to 300 ms behind the loading screen, inside the
existing "compiling pipelines" phase. whenReady rejects after 25 s
with a named label on compile failure, converting a shader typo into
a boot error with the material name attached.

## Exact module plan

New files:

1. `src/worm/worm.js`: class Worm. Owns spine ring, data texture,
   lattice mesh, materials, update, sync, warmUp, registerPrepass,
   setEnabled. Mirrors SurfWake structure and Character material
   factories. Constants: WORM_SPINE_MAX 128, WORM_SPINE_STEP 0.50,
   WORM_COLS 160, WORM_SEG 32, WORM_CASCADES 2. Length check:
   128 samples at 0.50 m covers 64 m, matching the 63 m animal.
2. `src/shaders/lib/worm.wgsl`: include snowWorm. Functions:
   wormSpine (Catmull-Rom), wormFrame, wormRadius, wormPoint.
   Single surface definition for every pass.
3. `src/shaders/worm.vertex.wgsl`: lattice decode, 3 wormPoint
   evaluations, differenced normal with degenerate guard, varyings.
4. `src/shaders/worm.fragment.wgsl`: slot shading for hide, lip,
   mouth. Includes snowNoise, snowShading, snowAtmosphere,
   snowShadowLookup. Spell lights excluded in 7a.
5. `src/shaders/wormDepth.vertex.wgsl`: 1 wormPoint evaluation,
   lightViewProjection output. Pairs with shared terrainDepth
   fragment.
6. `src/shaders/wormPrepass.vertex.wgsl`: 1 wormPoint evaluation,
   clip w as vViewZ, vMask 0. Pairs with shared prepass fragment.

Edited files, minimal lines:

7. `src/shaders/registry.js`: import wormLib, wormVert, wormFrag,
   wormDepthVert, wormPrepassVert. Add snowWorm to INCLUDES. Add
   wormVertexShader, wormPixelShader, wormDepthVertexShader,
   wormPrepassVertexShader to SHADERS.
8. `src/main.js`: construct Worm after wake, before spells.
   registerPrepass(depthPass). onChange showWorm toggle. warmUp
   await after wake.warmUp, before spells.warmUp. Per-frame:
   worm.update(dt) beside wake.update, worm.sync(cameraPos) after
   shadows.update refit, following the figure.sync rule.

Out of 7a scope: teeth mesh, riding, mouth glow animation, spell
light consumers, spray interaction, audio. Each gets its own slice
and gate. Teeth estimate for planning: 48 four-sided cones merged
into a second lattice adds 192 triangles and 4 draw calls if given
depth and prepass, or 1 draw call beauty-only. Beauty-only teeth
with cast shadow off is the cheap route for 7b.

## WGSL contract

Spine texture: 128 by 4, RGBA32F, nearest, clamp. One column per
sample, column 0 is the head.

- Row 0: (x, y, z, arcFromHead metres)
- Row 1: (rightX, rightY, rightZ, radiusScale)
- Row 2: (mouthOpen 0..1, breachLift metres, groovePhase, speed01)
- Row 3: (tintR, tintG, tintB, glow) reserved for 7b, written as
  (1, 1, 1, 0) in 7a so the layout freezes now.

Lattice attributes: position only, (column, radialIndex, slotSeed).
Slot derives in shader from radial band and arc: mouth funnel rows
map to slot 2, lip band slot 1, body slot 0. Teeth slot 3 reserved.
UV in metres computed in vertex shader: u = arc, v = angle times
radius. Baked AO computed from groove phase and funnel depth in
vertex shader, passed as varying, following the aux occlusion idea
without a second attribute buffer.

Beauty material lists, exact:

- attributes: ["position"]
- uniforms: viewProjection, cameraPos, wormCount, wormCols,
  wormSeg, wormTime, sunDir, sunRadiance, shR, cascadeMatrices,
  cascadeSplits, cascadeParams, shadowTexel, shadowSoftness,
  shadowBias, fogDensity, fogHeightFalloff, fogStart,
  aerialStrength, ambientIntensity, wormTint, wormMouthGlow
- samplers: wormTex, skyLUT, cascade0, cascade1, cascade2

Depth material lists, exact:

- attributes: ["position"]
- uniforms: lightViewProjection, wormCount, wormCols, wormSeg,
  wormTime
- samplers: ["wormTex"]
- defines: ["WORM_CASCADE " + cascade], forcing a distinct effect
  per cascade, copying WAKE_CASCADE.

Prepass material lists, exact:

- attributes: ["position"]
- uniforms: viewProjection, wormCount, wormCols, wormSeg, wormTime
- samplers: ["wormTex"]

Varyings beauty: vWorld, vNormal, vArc, vAngle, vSlot, vAO,
vViewDist. Every uniform in a list gets a setter in sync or a
one-time set at construction (wormCols, wormSeg). Every sampler
binds once at construction with setTexture. viewProjection and
lightViewProjection come from Babylon and the shadow system,
following character and wake practice.

Identifier discipline: every new name carries the worm prefix.
Reserved WGSL words banned as identifiers per SNOWFLOW_NOTES.md:
patch, filter, pass, sample, type, match, move, final, common,
varying outside Babylon dialect. The word sample appears in comments
only. Check with grep before the gate build.

## NaN spine history guard

Root cause memory: dt 0 division produced NaN camera roll and a black
scene with live HUD. Clamp and damp pass NaN through forever. The
worm spine is history, so one NaN sample poisons 64 m of tube until
it retires. Guard at write time, in this order:

1. dt guard at update entry: `if (!(dt > 0) || dt > 0.1) dt = 0` for
   clock advance, and skip head commit when dt equals 0. Head
   position may still refresh from current state. Division by dt
   appears nowhere in the module. Speed derives from distance over
   WORM_SPINE_STEP, a constant.
2. Finite check on every head write: position, right vector, radius
   scale, mouthOpen pass Number.isFinite. A failed check keeps the
   last good head values and increments a debug counter. The bad
   frame draws the previous spine.
3. Right vector normalisation guard: length squared under 1e-6
   reuses the previous sample right vector. Division uses
   max(length, 1e-6).
4. Radius scale clamp 0.2 to 2.0. MouthOpen clamp 0 to 1. Arc values
   monotonic by construction from ring order.
5. Reseed rule: spawn, teleport, or restart fills every history slot
   from the seed frame before first draw. Partial history with
   zeroed tail samples collapses the tail to origin and stretches
   triangles across the map. Wake seeds the new head from its
   predecessor; worm reseeds the whole ring on restart.
6. Count floor: mesh visible only when count is at least 2 and head
   finite flag is true, copying wake visibility logic.
7. Shader side guards: wormSpine clamps u to 0..1, count floor
   max(count, 2.0) as wakeScalars does. Normal differencing copies
   the wake degenerate guard verbatim: edge-flipped offsets, length
   check, up vector fallback.
8. Warm-up synthetic spine uses terrain.heightAt at spawn with
   finite fallback to character y when heightAt returns non-finite.

## warmUp plan

Worm.warmUp mirrors SurfWake.warmUp line for line:

1. Lay synthetic straight spine: 32 samples behind spawn, radius
   scale 1, mouthOpen 0.4, breachLift 0. Upload texture.
2. mesh.isVisible = true. Push uniforms via sync with camera at rig
   position.
3. Await whenReady beauty ("worm material"), then each depth
   material by name, then prepass ("worm prepass"), each with
   [mesh, false].
4. Main awaits worm.warmUp after wake.warmUp and before
   spells.warmUp, inside the "compiling pipelines" phase. The 3 real
   frames after warm-up rasterise the worm through every render
   target before the run loop starts.
5. First real update overwrites the synthetic spine through the
   reseed rule. No synthetic geometry survives into gameplay.

## Risks

- NaN spine history: highest blast radius. One bad sample stretches
  or blacks the frame and persists for the full history length.
  Mitigation is the guard stack above plus the finite assert in the
  first update during development.
- Reserved WGSL words: patch already broke terrain compile once.
  Worm prefix on every identifier, grep check pre-gate.
- warmUp omission: a material compiling inside a render frame
  freezes play and can present as a black scene. All 4 pipelines
  warm up behind the loading screen. Stock materials banned: custom
  WGSL ShaderMaterial only, zero StandardMaterial, scene has zero
  stock lights.
- Prepass poison: NaN or near-zero vViewZ over a large screen area
  blacks TAA, shafts, DoF, and SSR while beauty stays fine. Shared
  prepass fragment plus guarded spine keeps vViewZ honest. Slice
  order isolates it: beauty first, depth second, prepass third,
  screenshot after each.
- Fragment overdraw with culling off: close breach could double
  fragment cost. Culling on with reversed funnel winding is the
  plan; gate screenshot proves throat visibility.
- Shadow acne on curved hide: bias starts at wake value 0.018,
  softness 1.5. Tune bias before touching geometry.
- One-frame shadow lag: sync after cascade refit, same rule as
  figure.sync.
- Spell light list: adding worm material to spells.addConsumers
  before the fragment declares spell uniforms breaks the uniform
  contract. Excluded from 7a explicitly.
- Uniform list drift: a declared uniform missing from the JS list,
  or a list entry the WGSL never declares, fails compile or bind.
  Lists above are the contract; diff review checks them line by line.

## Screenshot gate criteria (Anthony Chrome, player POV)

Baseline first: capture Step 5 build framing and overlay numbers
(median ms, p99 ms, drawCalls, GPU ms) before the worm diff lands.

Gate shots, all required:

1. Boot completes past loading screen with zero console errors.
   Title screen shows dunes and character, matching Step 2b plus
   Step 3 gate framing. No black scene.
2. Worm parked straight beside spawn, full body in frame: lit hide,
   ring grooves readable, lip and mouth funnel visible, throat
   interior dark with baked AO gradient, cast shadow on sand.
3. Close breach framing, worm covering at least a third of frame:
   hide mottling at metre scale, groove darkening, no faceting on
   the lip silhouette, no shadow acne stripes.
4. Carve past the worm with wake active: wake, character, worm, and
   footprint track all present, shadow contact holds, no one-frame
   shadow detachment.
5. Overlay shot in framing 3: drawCalls equals baseline plus 4,
   median frame rise at most 0.5 ms, p99 rise at most 1.0 ms,
   worm CPU mark under 0.1 ms.

Fail conditions: black canvas with live HUD, missing throat interior
with culling on, stretched triangles to origin, boot stall at
compiling pipelines, console WGSL errors, drawCalls rise above 4.

## Revert point

Last green: Step 2b plus Step 3 gate PASSED, commits cbfb94a and
86ed9a8 in PROGRESS.md, with Step 4a commit c0f3038 pushing and
Step 5 wake recolour behind it. Step 7a lands as one commit touching
only the 8 files listed in the module plan. Revert is a single
commit revert to the Step 5 gate state. No palette values, sun,
exposure, deformation format, or boot DOM ids change in 7a, so
revert restores the exact gated scene.

## Exact next diff

Slice 7a-1, beauty only: add src/worm/worm.js with spine ring,
guards, lattice, beauty material; add lib/worm.wgsl, worm.vertex,
worm.fragment; registry entries for snowWorm, wormVertexShader,
wormPixelShader; main construction, sync, warmUp with beauty
whenReady only. Park worm straight beside spawn. Screenshot gate
shots 1 and 2, minus cast shadow. Depth, prepass, and motion follow
as 7a-2 and 7a-3 after the beauty slice passes.
