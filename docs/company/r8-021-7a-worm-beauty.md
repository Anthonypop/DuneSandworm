# R8-021 Step 7a worm beauty pass

Employee 21, topic 7a-worm-beauty. Design note only. Zero source edits.
Gate state from PROGRESS.md round 8: Steps 4a, 5, 6 passed screenshot
gate Dec 20 19:19 to 19:22 HKT. Step 4b scarf panel pushing, gate
pending speed plus carve shots. Step 7a waits for the 4b gate.
Sources reread: SNOWFLOW_NOTES.md, PROGRESS.md, r7-031, r7-035,
r7-040, src/vfx/surfWake.js, src/shaders/lib/wake.wgsl,
src/shaders/wake.vertex.wgsl, src/character/build.js head,
src/character/character.js lines 1 to 340,
src/shaders/char.fragment.wgsl, src/shaders/registry.js, src/main.js.

## Top call

Ship 7a.1 as a parked beauty tube on a seeded straight spine, offset
to the side of spawn, fully shaded, spell lights held out. Shadow
casting is 7b. Prepass is 7c. Live bend and riding wait for Step 8.
Beauty gets judged on a still subject first. Motion hides shading
faults, so motion comes later.

Two r7 splits get settled here:

1. GPU spine texture wins over CPU bend. Every original system places
   vertices in the vertex shader from a data texture: wake lattice,
   character bones plus cloth, spray billboards. CPU bend with a
   dynamic position buffer is a new path with zero precedent in tree.
   GPU spine also gives 7b and 7c one shared placement function, so
   shadow shape equals drawn shape by construction, wake style.
2. Spell lights stay out of 7a, per r7-035 audit. The contract stays
   small. The later spell slice is a known three place diff: fragment
   declarations plus include, JS list spread, addConsumers entry, all
   in one commit. Half landing either way breaks the contract.

Parked offset also settles a contact question. A tube under the
rider at spawn forces a feet on hide judgement inside the beauty
gate. Offset keeps the beauty gate clean. Step 8 owns contact.

## Teach-back: original mechanism

Wake spine, src/vfx/surfWake.js:

- Constants lines 41 to 73: SPINE_MAX 96, SPINE_STEP 0.30 m,
  LIFE 0.88 s, BOW_LEAD 0.55 m, COLS 128, ROWS 18, WAKE_CASCADES 2.
  Constants derive texture and lattice sizes together.
  SNOWFLOW_NOTES.md freezes that coupling.
- Spine history lives in preallocated Float32Array fields, one field
  per quantity. Allocation per frame stays zero.
- GPU side: one RawTexture RGBA float, 96 by 3, nearest sampling,
  clamp wrap both axes. Static lattice mesh, renderingGroupId 1.
- _makeMaterial lines 161 to 192: ShaderMaterial, WGSL language,
  attributes list, uniforms list, samplers list, textures bound once
  at construction, backFaceCulling false.
- _writeHead: live head rewrites every frame, freezes after one step
  of travel, fresh head seeds from the frozen sample. Every frame
  holds a valid spine.
- _maybeRestart: stale gap over 0.25 s resets count. Old ground
  never gets swept.
- _resolve: CPU walks newest to oldest, writes three texture rows
  per column. Hard choices resolve once on CPU. The shader reads
  numbers and places vertices.
- warmUp: synthetic spine laid, texture uploaded, mesh forced
  visible, uniforms pushed, whenReady awaited per material with mesh
  argument. Real triangles rasterise behind the loading screen.
  Compile error fails loading with a named label.
- buildLattice identity quartet: alwaysSelectAsActiveMesh true,
  isPickable false, freezeWorldMatrix, doNotSyncBoundingInfo true,
  metadata counts. World matrix stays identity. CPU bounds would
  lie, so culling stays off.

Wake shader, lib/wake.wgsl plus wake.vertex.wgsl:

- wakeSpine runs Catmull-Rom through four textureLoad reads with
  clamped neighbour indices. Count goes through max(count, 2.0).
- wakePoint builds the surface from spine, right vector, section
  integral, lump field. One shared include defines the surface for
  beauty, depth, prepass, fragment erosion alike.
- Normals come from differencing wakePoint three times. Degenerate
  guard: select up vector when cross length falls under 1e-7, divide
  by max(length, 1e-8). Edge sign flips keep differences inside the
  patch. Copy that guard shape for the worm.
- One trap to leave behind: wakePoint normalises the right vector
  from the texture with zero length guard. A zero right vector gives
  NaN there. The worm frame builder guards every normalise.

Character geometry and shading, build.js plus character.js:

- Every surface is a lofted tube, swept ring, or shell from tables.
  Material slots ride in the aux attribute. One fragment shader
  shades every slot. UVs carry metres of surface, so shader detail
  scales stay physical.
- Builder vert pushes every attribute in one call, so rows stay in
  step. computeNormals is area weighted, length guard via logical
  or 1. Closed rings share the seam vertex, seam shades smooth.
- PALETTE values run very dark and very saturated on purpose. Warm
  low sun plus AgX compression eats albedo, measured off the render
  per the character.js comment. Worm hide values obey the same
  lesson. Picker colours give a washed grey tube on screen.
- _makeSurfaceMaterial: one factory, exact attributes, uniforms,
  samplers lists, skyLUT plus cascades bound once, backFaceCulling
  false, renderingGroupId 1.
- char.fragment.wgsl order: wrap diffuse, GGX specular, SH ambient
  plus ground bounce, sky LUT specular, spell light, aerial last.
  Normal turns toward viewer. Geometric normal feeds shadow lookup.
  Derivative calls sit ahead of slot branches, in uniform control
  flow. Detail fades by pixel footprint through dpdx and dpdy.
- Sampler rule: WGSL declares texture plus Sampler companion. JS
  samplers list names the base only. Babylon pairs by suffix.
- Duplicate declaration rule: cameraPos in vertex plus fragment,
  JS list names it once, one setter feeds both stages.

Boot, main.js plus registry.js:

- registerShaders runs ahead of every material. INCLUDES maps snow
  prefixed names. SHADERS maps nameVertexShader plus namePixelShader.
- Construction order carries dependencies. Sky and shadows exist
  before wake and figure because factories bind sky.lut and
  shadows.maps at construction. Worm has the same dependencies.
- Warm-up order: terrain, figure, spray, wake, spells, sky,
  depthPass, post, then three real scene.render frames.
- Loop slot: figure.sync after shadow refit, then wake.update,
  then spray.update. Worm update sits between figure.sync and
  wake.update, where controller, camera, cascades, terrain all hold
  final frame values.
- dt: dtMs clamps at 100, dt equals dtMs over 1000, or 0 under
  freezeTime. SNOWFLOW_NOTES.md root cause 1: dt 0 into division
  made NaN lean, NaN carve, NaN camera roll, black canvas, live HUD.
  NaN guard commit 4ebf2bc fixed the controller. The worm inherits
  the same exposure through spine history.

## Exact smallest next diff: 7a.1 only

New files, all additive:

- src/worm/wormGeometry.js: pure builder, Babylon Mesh plus
  VertexData imports only, mirroring build.js Builder shape.
  Local space: mouth rim at z 0, lip facing plus Z, body along
  minus Z. Length 63 m. Max radius 2.65 m. Ring pitch 1.35 m.
  Radial segments 24, shared seam vertex, build.js style. Length
  segments 180. Radius profile table drives the loft: mouth flare
  2.65 at arc 0, throat inset 1.90 at arc 1.2, head swell 2.40 at
  arc 4, body 2.05 at arc 12, body 1.85 at arc 30, taper 1.10 at
  arc 52, tail point 0.12 at arc 63. Teeth: three staggered rows,
  16 cones per row, 48 total, 4 sides each, inside the rim, angled
  toward the throat, slot 3. Mouth interior: inward loft from rim
  to throat disc at arc 3.8, slot 2, baked ao falling 0.72 to 0.19.
  Lip band: torus style loft ring at the rim, slot 1. Hide: main
  loft, slot 0.
  Attributes: position vec3 local, normal vec3 local, uv vec2 in
  metres, aux vec2 slot plus baked ao, wormData vec4 spineT 0 at
  mouth to 1 at tail, arc metres, angle radians, local radius.
  Groove detail keys on wormData arc plus angle, so the shared seam
  vertex causes zero uv seam artefact.
  Mesh flags: identity quartet, renderingGroupId 1, metadata
  counts. Size stays under 12k triangles. One draw call.
- src/worm/worm.js: Sandworm class, SurfWake shape. Constructor
  takes scene, sky, shadows, controller, terrain. Spine texture
  96 by 4 RGBA float, nearest, clamp wrap. Station 0 at the mouth.
  Row 0: spine xyz, arc metres. Row 1: right xyz, radiusScale.
  Row 2: up xyz, mouth01, value 0 in 7a. Row 3: zeros, reserved.
  Methods: seedSpine, update, warmUp, setVisible, dispose.
  Parked seed: head 12 m ahead of spawn along facing, offset 7 m
  along right vector, body straight behind facing for 63 m, spine
  height terrain.heightAt plus radius times 0.55, so the belly sits
  sunk in sand and the back stands clear. radiusScale 1 at every
  station. update runs the guard path every frame and pushes
  uniforms. Spine stays parked in 7a.1, guard still gets exercised
  from day one.
- src/shaders/lib/worm.wgsl: include name snowWorm. Functions
  wormStation, wormSpinePoint Catmull-Rom over row 0 with clamped
  indices, wormFrame with length guards plus fallback axes,
  wormSkinPoint, wormSkinNormal. Beauty calls wormSkinPoint now.
  Depth in 7b and prepass in 7c call the same function. Ring groove
  detail lives in fragment as normal plus albedo modulation keyed
  on arc metres. Geometry shape stays identical across passes.
  Beauty only displacement would split drawn shape from shadow
  shape, so displacement stays out.
- src/shaders/worm.vertex.wgsl plus worm.fragment.wgsl: beauty
  pair. Fragment includes snowNoise, snowShading, snowAtmosphere,
  then snowShadowLookup after uniform declarations, char fragment
  order. Terms: wrap diffuse, GGX specular at slot roughness,
  shIrradiance ambient times ambientIntensity, sunShadow PCSS
  receive, sky LUT specular, aerial last. Ring plates: groove
  darkening plus normal tilt from fract(arc / 1.35), footprint faded
  through dpdx and dpdy, plate edge highlight sun side, sand dusting
  rising with up facing normal, darker belly from local angle,
  throat darkening from baked ao. Derivative calls ahead of slot
  branches. backFaceCulling false covers the throat funnel.
  Palette as wormAlbedo array of 4 vec4 slots, rgb plus roughness,
  dark per character lesson:
  hide [0.055, 0.038, 0.026, 0.86], lip [0.085, 0.052, 0.034, 0.72],
  mouth [0.030, 0.012, 0.010, 0.95], teeth [0.320, 0.290, 0.240, 0.55].
  Gate shot tunes numbers only, palette step rule.

WGSL contract, exact. Attributes JS list equals WGSL declarations:
position, normal, uv, aux, wormData.
Uniforms JS list: viewProjection, cameraPos, wormCount, wormTime,
sunDir, sunRadiance, shR, cascadeMatrices, cascadeSplits,
cascadeParams, shadowTexel, shadowSoftness, shadowBias, wormAlbedo,
fogDensity, fogHeightFalloff, fogStart, aerialStrength,
ambientIntensity, sssStrength. Zero spell uniforms in 7a.1.
Values: shadowSoftness 1.5, shadowBias 0.018, copied from wake
_pushUniforms. Fog plus ambient from settings S. Sun plus SH from
sky. Cascades through bindMatrixArray. viewProjection Babylon
bound, hand set never. Every other uniform gets a setter in update
and in warmUp. Push runs unconditionally every frame. Wake push
runs inside the visible branch and leaves stale depth uniforms when
hidden. Leave that flaw behind.
Samplers JS list: wormTex, skyLUT, cascade0, cascade1, cascade2.
WGSL declares each texture plus Sampler companion.
Varyings: vWorld vec3f, vNormal vec3f, vUV vec2f, vAux vec2f,
vWorm vec4f, vViewDist f32. Vertex writes all six. Fragment reads
all six.

Existing files touched: two. Zero lines deleted. Zero settings,
sun, exposure, palette changes outside wormAlbedo.

src/shaders/registry.js, imports after wakeLib import line:

```js
import wormLib from "./lib/worm.wgsl?raw";
import wormVert from "./worm.vertex.wgsl?raw";
import wormFrag from "./worm.fragment.wgsl?raw";
```

INCLUDES after snowWake entry: `snowWorm: wormLib,`
SHADERS after wake entries:

```js
wormVertexShader: wormVert,
wormPixelShader: wormFrag,
```

src/main.js, import after SurfWake import line:

```js
import { Sandworm } from "./worm/worm.js";
```

Construction after wake.registerPrepass(depthPass) line:

```js
const worm = new Sandworm(scene, sky, shadows, character, terrain);
```

Warm-up after await wake.warmUp() line:

```js
await worm.warmUp(rig.camera.position);
```

warmUp takes camera position as argument, per r7-035. Wake warmUp
pushes cameraPos from a zero vector and shades warm frames wrong.
The argument costs one parameter and removes the class.
Loop between figure.sync line and wake.update line:

```js
worm.update(dt, rig.camera.position);
```

Plus worm.mesh.metadata.triangles term in stats, plus worm in
SNOWFLOW export. Zero addConsumers change. Zero registerPrepass
line in 7a.1. Those land in 7c and the spell slice.

warmUp sequence: seedSpine at spawn, resolve stations, finite scan,
dataTex.update, mesh visible true, push uniforms with camera
argument, await whenReady material, label worm body material, args
mesh plus false. Constructor already seeds and uploads, so the
texture holds finite values from the first moment it exists.

## Spine NaN guard, mandatory design

Five layers. Each layer assumes the layer ahead can fail. Clamp and
damp pass NaN through forever per SNOWFLOW_NOTES.md, so finite check
always runs ahead of clamp. Order is the guard.

1. Input sanitation, first lines of update:
   safeDt equals dt when finite and positive, capped at 0.05, else 0.
   wormTime grows by safeDt only. Division by dt appears nowhere in
   the module. Easing uses 1 minus exp(-k times safeDt), safe at 0.
   Controller position, facing, speed pass Number.isFinite ahead of
   any spine maths. Helper fin(v, fallback) returns fallback on NaN
   and infinity. One failure skips the history write, keeps the last
   good texture, still pushes uniforms. Worm freezes one frame.
   Frame survives.
2. History and seed: seed writes every one of 96 stations from a
   computed straight line with terrain heights. Count equals 96 at
   seed time. Texture never holds uninitialised zeros at the origin,
   so frame one draws the parked worm instead of a collapsed spike
   at world origin. Teleport jump over 10 m reseeds straight behind
   facing, wake _maybeRestart style. Spawn, warmUp, respawn share
   the one seedSpine path. Distance gate checks finite ahead of
   comparison, since NaN comparisons return false and would stall
   laying with zero error signal. Terrain heightAt result passes
   fin with last good height as fallback.
3. Station resolve: tangent length over 1e-6 builds right and up
   from cross products. Under the guard, previous station frame
   copies forward. First station falls back to facing basis, right
   (1, 0, 0), up (0, 1, 0). radiusScale passes fin fallback 1, then
   clamps 0.2 to 1.6. mouth01 passes fin fallback 0, then clamps
   0 to 1. Every texel written every resolve. Partial writes are a
   defect: zero rows collapse vertices to the origin and poison
   differenced normals.
4. Texture upload gate: scan all 1536 floats of texData with
   Number.isFinite ahead of dataTex.update. Cost is noise against a
   frame. Failure skips upload, keeps last good texture on GPU,
   console.warn once with latched flag and offending index. Second
   failure in a row hides the mesh for that frame. NaN never reaches
   the GPU texture. A NaN station projects a 63 m tube to NaN clip
   space and can black the frame through post, root cause 1
   geometry at worm scale.
5. WGSL side: station fetch clamps indices, count through
   max(count, 2.0), denominators through max(value, 1.0) or
   max(value, 1e-8), wake lib shapes. Frame axes divide by
   max(length, 1e-8), select fallback axis under 1e-7. Normal
   differencing keeps the wake select guard, up vector under 1e-7,
   divide by max(nl, 1e-8). Radius scale clamps 0.05 to 2.0 in
   shader as a second wall. Shader holds zero dt, zero division by
   a uniform that can reach zero, zero unguarded normalize. The
   wakePoint right vector normalize is the named counterexample.

## Gate screenshots needed

Player POV in Anthony Chrome, console open, real frames. Build
output and HUD state count for zero. Screenshot decides.

1. Loading clears. Console zero WGSL errors, zero whenReady
   rejection, zero NaN warnings.
2. Spawn frame before input: sand dunes, golden ridges, sky, hooded
   character, parked worm head ahead and to the side in one lit
   frame. No black region. Short W press still leaves footprint
   track. Steps 4a, 5, 6 pass state holds with worm code in tree.
3. Beauty read at spawn distance: ring plates separate along body,
   lip band distinct from hide, mouth interior dark with throat
   depth, teeth pale against mouth, belly darker than back, sand
   dusting on up facing hide. Plain tube read fails the gate.
4. Palette against sand: hide darker than lit sand, warmer than
   shadowed dune faces. Grey plastic read fails. Blue grey teal
   cast fails.
5. Title wait 10 seconds, click, W for 5 seconds: frame stays lit,
   worm stays parked and stable, zero smear, zero black frame.
   Re-tests the dt 0 guard at the original fault site.
6. Orbit camera full circle: body drawn at every angle, seam line
   invisible, grooves hold with zero shimmer crawl at rest.
7. Cast shadow absence recorded as expected in 7a.1. 7b gate judges
   cast shadow plus contact. 7c gate judges TAA stability plus
   occlusion.

Fail rule: black frame, missing worm, console compile error,
loading stall, NaN warning in normal play. Stop, revert 7a.1 whole,
report console text verbatim in PROGRESS.md.

## Risks

- NaN spine history: top risk, five layers above. Residual symptom
  shape is a frozen worm over a live scene. That beats a black
  scene and names its own cause.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common, varying outside Babylon dialect. Worm traps:
  sand patch, spine sample, beauty pass as identifier. Safe names:
  dustTone, station, wormBeauty, grooveWidth. Every top level WGSL
  name carries worm or WORM_ prefix. Grep new WGSL against the
  banned list ahead of commit. Build success proves zero here,
  Babylon compiles WGSL at runtime. The patch incident is precedent.
- Stock materials: zero StandardMaterial in src/worm. Scene holds
  zero stock lights. Custom WGSL ShaderMaterial only.
- Uniform drift: declaration, JS list entry, setter move together.
  Review check: extract uniform names from worm WGSL, extract JS
  list, diff the sets, confirm a setter or Babylon bound status per
  name. Samplers get the same diff with Sampler suffix stripped.
  Count check: ShaderMaterial constructions in worm.js equals
  whenReady calls in warmUp. 7a.1 counts read 1 and 1.
- Culling: identity quartet from birth. Local bounds describe a
  tube at the origin. Drawn tube sits where the spine puts it.
  Missing flags give a worm vanishing at some camera angles.
- Palette washout: hide picked too light reads grey plastic against
  golden sand under AgX. Starting values stay dark. Gate tunes
  numbers only.
- Groove aliasing: groove frequency from arc metres needs footprint
  fading. Unfaded grooves shimmer at range and fight TAA.
- Mouth framing: parked offset decides first impression. Head 12 m
  ahead, 7 m side, mouth angled three quarter toward camera through
  facing seed. Gate shot decides final offset numbers, constants
  only diff.
- Tail past cascade range: receive shading samples all three
  cascades in 7a.1, so tail shading holds. Cast range is a 7b call
  from the 7b gate shot, 2 cascades wake style as start.
- Scope creep: teeth plus throat land in 7a.1 because beauty read
  needs them. Mouth animation, undulation, breathing, relief,
  trench brush, riding lift stay out, named here so scope holds.

## Revert point

7a.1 lands as own commit after the Step 4b gate passes. Revert
target: last green screenshot commit ahead of 7a.1, hash recorded in
PROGRESS.md at integration time. Proven green today: Steps 4a, 5, 6
gate passed Dec 20 19:19 to 19:22 HKT, commits c0f3038, eb53fd1,
5040c4a per PROGRESS.md. Any break: revert the 7a.1 commit only,
earlier steps stand. Emergency hide ahead of revert:
worm.setVisible(false) through SNOWFLOW export, or removal of the
worm.update plus worm.warmUp lines in main.js, restores prior game
behaviour while files stay in tree. Registry entries alone draw
nothing. 7b and 7c each land as own commit with own gate after
7a.1 passes, reverting alone on break.
