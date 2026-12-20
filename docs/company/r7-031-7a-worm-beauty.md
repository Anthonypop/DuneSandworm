# R7 031 Step 7a worm beauty pass: line-by-line reader design

Role: line-by-line reader. Design note only. Zero source edits.
Sources read in full or in the cited ranges: SNOWFLOW_NOTES.md,
PROGRESS.md, src/vfx/surfWake.js (764 lines), src/shaders/lib/wake.wgsl,
src/shaders/wake.vertex.wgsl, wakeDepth and wakePrepass vertex shaders,
prepass.fragment.wgsl, src/character/build.js lines 1 to 260 and 640 to
756, src/character/character.js lines 1 to 340, char.vertex.wgsl,
char.fragment.wgsl head, lib/shading.wgsl, lib/atmosphere.wgsl,
lib/shadowLookup.wgsl function signatures, src/shaders/registry.js,
src/core/gpuUtil.js, src/main.js build, warm-up and loop sections,
docs/company/r6-a-05.md as the r6 worm consensus note.
Tree check: src/worm does not exist yet. Step 2b plus Step 3 gate passed
in Anthony Chrome. Step 4a commit c0f3038 and Step 5 wake recolour are
pushing with gates pending, per PROGRESS.md.

## Teach-back: wake-spine pattern in original code

- surfWake.js lines 41 to 73: SPINE_MAX 96 samples, SPINE_STEP 0.30 m,
  LIFE 0.88 s, BOW_LEAD 0.55 m, lattice COLS 128 by ROWS 18,
  WAKE_CASCADES 2. Constants derive texture and lattice sizes together.
  SNOWFLOW_NOTES freezes that coupling.
- Constructor lines 92 to 150: spine history lives in preallocated
  Float32Array fields, one field per quantity: x, y, z, right x, right z,
  travel odometer, laid clock, strength, carve. Head index, count,
  odometer and clock are scalars. Allocation per frame stays zero.
- GPU side lines 127 to 150: one RawTexture RGBA float, 96 by 3,
  TEXTURE_NEAREST_SAMPLINGMODE, clamp wrap both axes. Static lattice
  mesh, renderingGroupId 1, isVisible false at birth. Shadow caster
  registration passes a factory, so each cascade owns a depth material.
- _makeMaterial lines 161 to 192: ShaderMaterial, shaderLanguage WGSL,
  attributes list with position only, long uniforms list ending in
  SPELL_LIGHT_UNIFORMS spread, samplers wakeTex, skyLUT, cascade0 to
  cascade2. Textures bind once at construction. backFaceCulling false
  because the sheet shows both faces.
- _makeDepthMaterial and registerPrepass lines 194 to 255: depth and
  prepass materials repeat the same attribute, sampler and lattice
  uniforms. Depth materials carry a per-cascade define. Prepass
  registration hands mesh plus material to depth.registerCaster.
- update lines 270 to 296: clock and odometer advance, active test on
  surf and speed, _maybeRestart on reactivation, _writeHead, _retire,
  _resolve, visibility from count and max amplitude, texture upload and
  uniform push only while visible, plume last.
- _maybeRestart lines 305 to 309: stale gap over 0.25 s resets count to
  zero. A new run starts a fresh spine. Old ground never gets swept.
- _writeHead lines 312 to 356: live head rewrites every frame from
  controller facing and position plus terrain heightAt. Head freezes
  after travelling SPINE_STEP from the previous fixed sample. The fresh
  live sample seeds from the frozen one, so every intermediate frame
  holds a valid spine. CPU resolves strength and carve at lay time.
- _resolve lines 377 to 437: CPU walks newest to oldest, computes
  distance, age, envelope, per-side amplitude and curl, writes three
  texture rows per column. Row 0: x, y, z, distance. Row 1: right x,
  right z, amplitude left, amplitude right. Row 2: curl left, curl
  right, age, zero. Hard choices resolve once on CPU. The shader reads
  numbers and places vertices.
- lib/wake.wgsl lines 83 to 186: wakeScalars blends per-side scalars
  with smoothstep weight, wakeSpine runs Catmull-Rom through four
  textureLoad reads, wakePoint builds the surface from spine, right
  vector, section integral and lump field. One shared include defines
  the surface for beauty, depth, prepass and fragment erosion alike.
  Shadow shape equals drawn shape by construction.
- wake.vertex.wgsl: position attribute carries column, row, side. Real
  geometry comes from the texture. Normals come from differencing
  wakePoint three times, with edge sign flips and a degenerate guard:
  select up vector when cross length falls under 1e-7, divide by
  max(length, 1e-8). Copy that guard shape for the worm.
- warmUp lines 668 to 714: _syntheticSpine lays 24 straight samples
  under the player, texture uploads, mesh forced visible, uniforms
  pushed, then whenReady awaits beauty, each depth material and
  prepass with mesh argument. Real triangles rasterise behind the
  loading screen. A WGSL compile error fails loading with a named
  label, inside the 25 s whenReady timeout in gpuUtil.js.
- buildLattice lines 719 to 758: VertexData positions plus indices,
  alwaysSelectAsActiveMesh true, isPickable false, freezeWorldMatrix,
  doNotSyncBoundingInfo true, metadata triangle and vertex counts.
  World matrix stays identity forever. CPU bounds would lie, so
  culling stays off.

## Teach-back: character-geometry pattern in original code

- build.js lines 1 to 44: every surface is a lofted tube, swept ring or
  shell from tables. Material slots M_ROBE 0 through M_FUR 6 ride in
  the aux attribute. SEG 14 around a limb reads smooth at game range.
- Builder lines 48 to 93: one collector for pos, nrm, uv, aux, boneIdx,
  boneWt, idx. vert takes position, uv, matId, ao and two bone weights.
  aux holds material id plus baked occlusion. UVs carry metres of
  surface, so shader detail scales stay physical on every part.
- computeNormals lines 96 to 116: area-weighted smooth normals from
  positions plus indices, length guard via logical or 1. Closed rings
  share the seam vertex, so the seam shades smooth.
- loft lines 130 to 192: rings are centre, radii, ao, bone data.
  Section plane derives from neighbour direction, reference axis avoids
  the degenerate frame. Quad strips join ring rows, capRing fans a
  centre vertex along the ring axis. A worm body is this exact loft
  with bigger radii and a radius profile table.
- finishSkinned lines 668 to 691: static Float32Array buffers,
  VertexData applyToMesh, custom attributes via setVerticesData with
  stride, identity mesh flag quartet, metadata counts. The vertex
  shader places every vertex from the data texture.
- character.js lines 41 to 88: PALETTE eight slots, rgb plus roughness,
  PARAMS eight slots. Values run very dark and very saturated on
  purpose: warm low sun plus AgX compression eats albedo, measured off
  the render. Worm hide values must obey the same lesson. Picking
  colours by eye in a picker gives a washed grey tube on screen.
- _makeSurfaceMaterial lines 206 to 259: one ShaderMaterial factory,
  exact attributes, uniforms and samplers lists, skyLUT and cascades
  bound once, backFaceCulling false, renderingGroupId 1. Body and cloth
  share one fragment program, vertex programs differ.
- Depth factory lines 294 to 325: fragment terrainDepth reused, define
  CHAR_CASCADE plus index forces a distinct Effect per cascade.
  CHAR_CASCADES 2. Fur skips shadow and prepass registration on cost
  grounds, a documented exception with reasons stated in code.
- registerPrepass lines 339 to 365: shared prepass fragment, vMask
  contract from prepass.fragment.wgsl: colour holds view depth, mask,
  zero, one. Worm writes mask 0, matte hide.
- main.js anchors: registerShaders before any material, wake build
  after spray and contact, spells.addConsumers lists every spell lit
  material in one call, warm-up order terrain, figure, spray, wake,
  spells, sky, depthPass, post, then three real scene.render frames.
  Loop order: character, figure, contact, rig, post, sky, shadows,
  spells, terrain, figure.sync, wake.update, spray.update, render.
  figure.sync sits after the shadow refit so cascade matrices stay
  current frame. Worm uniform push belongs in that same slot.
- dt in main.js: dtMs clamps at 100, dt equals dtMs over 1000, or 0
  under freezeTime. SNOWFLOW_NOTES root cause 1: dt 0 into division
  made NaN lean, NaN carve, NaN camera roll, black canvas, live HUD.
  NaN guard commit 4ebf2bc fixed the controller. The worm inherits
  the same exposure through its spine history.

## Verdict: Step 7a scope

Step 7a ships the worm beauty pass as a parked, fully shaded tube on a
seeded straight spine, beside the spawn, visible in the first player
frame. Live bend, riding, breach and mouth animation wait for later
slices with their own gates. Beauty quality gets judged alone, on a
still subject, before motion hides shading faults.

Three sub-slices, one commit and one screenshot gate each, in order:

- 7a.1 Beauty tube: geometry, spine texture, beauty material, warmUp,
  main.js wiring, spell light consumer entry. No shadow casting yet.
  Gate judges silhouette, rings, mouth, teeth, palette against sand.
- 7a.2 Shadow: registerCaster factory, wormDepth vertex shader,
  2 cascades, bias 0.018, softness 1.5 as starting values copied from
  wake _pushUniforms. Gate judges cast shadow shape against body.
- 7a.3 Prepass: registerPrepass, wormPrepass vertex shader, shared
  prepass fragment, vMask 0. Gate judges TAA stability and occlusion
  against trench and character. A black frame here isolates prepass
  as the fault, with 7a.1 and 7a.2 already proven.

## Exact module plan

New files, all additive. Zero existing behaviour changes in 7a.1 beyond
the wiring lines listed under exact next diff.

- src/worm/wormGeometry.js: pure builder, zero imports beyond Babylon
  Mesh and VertexData, mirroring build.js Builder and finishSkinned.
  Local space: mouth rim at z 0, lip facing plus Z, body along minus Z,
  length 63 m, maxRadius 2.65 m, ringPitch 1.35 m, radial segments 28,
  length segments 240. Radius profile table drives the loft: mouth
  flare, throat inset, head swell, long body taper, tail point.
  Teeth: three staggered rows of small lofted cones inside the rim,
  angled toward the throat, material slot 3. Mouth interior: inward
  loft from rim to throat disc, material slot 2, baked ao falling
  toward the throat. Lip ring: torus-like loft band, material slot 1.
  Hide: main loft, material slot 0.
  Attributes: position vec3 local, normal vec3 local, uv vec2 in
  metres (u around circumference, v arc metres from mouth), aux vec2
  (materialId, baked ao), wormData vec4 (spineT 0 at mouth to 1 at
  tail, arc metres from mouth, angle radians, local radius metres).
  Mesh flags: alwaysSelectAsActiveMesh true, isPickable false,
  freezeWorldMatrix, doNotSyncBoundingInfo true, metadata counts.
  Estimated size: 241 by 28 body grid plus mouth and teeth stays under
  20k triangles. One draw call.
- src/worm/worm.js: Sandworm class mirroring SurfWake shape.
  Constructor takes scene, sky, shadows, controller, terrain.
  Spine history ring: 96 stations, preallocated Float32Array fields
  for x, y, z, right x, right z, travel, laid clock. Station 0 sits at
  the head. Texture 96 by 4 RGBA float, nearest, clamp wrap.
  Row 0: spine xyz, arcFromMouth metres.
  Row 1: right xyz, radiusScale.
  Row 2: up xyz, mouth01 (0 closed rest pose in 7a, reserved).
  Row 3: zeros in 7a, reserved for later growth.
  Beauty material factory, depth factory and prepass registration
  follow wake and character factories line for line.
  Methods: seedSpine, update, sync, warmUp, dispose.
  update owns history writes with the NaN guard below. sync pushes
  uniforms after the shadow refit, figure.sync style. In 7a.1 the
  spine stays seeded straight and parked; update still runs the guard
  path every frame so the guard gets exercised from day one.
- src/shaders/lib/worm.wgsl: include name snowWorm. Functions:
  wormStation reads one texture column, wormSpinePoint runs
  Catmull-Rom over row 0 xyz with clamped neighbour indices,
  wormFrame builds right and up with length guards and fallback axes,
  wormSkinPoint maps local position through station frame plus
  radiusScale, wormSkinNormal rotates local normal through the frame.
  Beauty, depth and prepass vertex shaders all call wormSkinPoint.
  Ring groove detail lives in the fragment shader as normal and albedo
  modulation keyed on arc metres, so geometry shape stays identical
  across beauty, depth and prepass. Displacement in the beauty pass
  alone would split drawn shape from shadow shape.
- src/shaders/worm.vertex.wgsl plus worm.fragment.wgsl: beauty pass.
  Fragment includes snowNoise, snowShading, snowSpellLights,
  snowAtmosphere, snowShadowLookup, snowWorm. Shading terms: wrap
  diffuse for hide, GGX specular at slot roughness, shIrradiance
  ambient times ambientIntensity, sunShadow PCSS, spellLightingSurface,
  applyAerial last. Ring plates: groove darkening and normal tilt from
  fract(arc / ringPitch), plate edge highlight on the sun side, sand
  dusting rising with up-facing normal, darker belly from local angle,
  throat glow term scaled by mouth01 plus a low constant ember in 7a
  so the mouth reads as a dark opening with depth.
  Palette starting values, dark and saturated per character lesson,
  uploaded as wormAlbedo array of 4 vec4 slots (rgb, roughness):
  hide [0.055, 0.038, 0.026, 0.86], lip [0.085, 0.052, 0.034, 0.72],
  mouth [0.030, 0.012, 0.010, 0.95], teeth [0.320, 0.290, 0.240, 0.55].
  Gate screenshot tunes these numbers. Numeric-only tuning commits
  follow the palette step rule.
- src/shaders/wormDepth.vertex.wgsl (7a.2): fragment reuses
  terrainDepth, define WORM_CASCADE plus index.
- src/shaders/wormPrepass.vertex.wgsl (7a.3): fragment reuses prepass,
  vViewZ from clip w, vMask 0.

## WGSL contract, exact

Beauty material, JS lists and WGSL declarations agree name by name.
Every declared uniform gets a setter in sync or warmUp. Every setter
name appears in the JS uniforms list. Samplers bind once at
construction. Spell light trio lands whole or stays out whole:
SPELL_LIGHT_UNIFORMS spread in JS, snowSpellLights include plus
spellLightPos, spellLightCol, spellLightCount declarations in WGSL,
worm.material entry in spells.addConsumers, all in 7a.1 together.

Attributes, JS list and vertex declarations:
position vec3f, normal vec3f, uv vec2f, aux vec2f, wormData vec4f.

Uniforms, JS list:
viewProjection, cameraPos, wormCount, wormTime, wormMouth,
sunDir, sunRadiance, shR,
cascadeMatrices, cascadeSplits, cascadeParams,
shadowTexel, shadowSoftness, shadowBias,
wormAlbedo,
fogDensity, fogHeightFalloff, fogStart, aerialStrength,
ambientIntensity, sssStrength,
plus SPELL_LIGHT_UNIFORMS spread.

WGSL types: viewProjection mat4x4f, cameraPos vec3f, wormCount f32,
wormTime f32, wormMouth f32, sunDir vec3f, sunRadiance vec3f,
shR array vec4f 9, cascadeMatrices array mat4x4f 3,
cascadeSplits vec4f, cascadeParams array vec4f 3,
shadowTexel f32, shadowSoftness f32, shadowBias f32,
wormAlbedo array vec4f 4, fog and ambient terms f32,
spellLightPos array vec4f 4, spellLightCol array vec4f 4,
spellLightCount f32.

Samplers: wormTex, skyLUT, cascade0, cascade1, cascade2.
Each sampler declaration pairs with its Sampler companion declaration,
wake.fragment.wgsl style: wormTex plus wormTexSampler, and so on.

Varyings vertex to fragment: vWorld vec3f, vNormal vec3f, vUV vec2f,
vAux vec2f, vWorm vec4f (spineT, arc, angle, radius), vViewDist f32.
Fragment declares the identical set. Babylon dialect varying syntax
matches char and wake shaders exactly.

Depth material contract (7a.2): attributes position, normal, wormData.
Uniforms lightViewProjection, wormCount, wormTime. Sampler wormTex.
Fragment terrainDepth, no extra varyings beyond its contract.
Prepass material contract (7a.3): attributes position, normal,
wormData. Uniforms viewProjection, wormCount, wormTime.
Sampler wormTex. Varyings vViewZ f32, vMask f32.

Registry entries: INCLUDES gains snowWorm, SHADERS gains
wormVertexShader, wormPixelShader, wormDepthVertexShader,
wormPrepassVertexShader. Material shader names worm, wormDepth,
wormPrepass resolve through those keys, wake naming style.

## NaN spine history guard, exact

Guard sits at the top of update and inside seedSpine. Rules:

1. dt check first: if dt fails Number.isFinite or dt equals 0 or dt
   runs negative, skip history integration, still run sync uniform
   push, return. Freeze frames and title frames stay harmless.
2. Sim dt clamps into 0.0001 to 0.1 for any division or damp. Raw dt
   never enters a denominator. Heading turn rate, station spacing and
   mouth easing all read the clamped value.
3. Controller reads validate before any history write: position x, y,
   z, facing, speed each pass Number.isFinite. One failure skips the
   write and keeps the previous valid spine on screen.
4. Facing basis guard: right vector from cos and sin of facing, length
   check over 1e-6, fallback right (1, 0, 0) and up (0, 1, 0) on
   failure. Terrain heightAt result validates finite, fallback to
   controller position y, then to last valid station y.
5. Teleport guard: head jump over 10 m from the previous head reseeds
   the spine straight behind facing, wake _maybeRestart style. Spawn,
   warmUp and respawn share the one seedSpine path.
6. Pre-upload scan: every texData value passes Number.isFinite before
   dataTex.update. Scan cost is 96 by 4 equals 1536 checks per upload,
   trivial. Failure reseeds once and rescans. Second failure hides
   the mesh for that frame and logs one console warning with the
   offending index. NaN never reaches the GPU texture. A NaN station
   would project a 63 m tube to NaN clip space and could black the
   frame through post, root cause 1 geometry at worm scale.
7. WGSL side guards mirror wake.vertex: frame axis lengths divide by
   max(length, 1e-8), select fallback axis under 1e-7, spine index
   maths divides by max(wormCount minus 1, 1), radiusScale clamps into
   0.05 to 2.0, normal select up vector on degenerate cross length.
8. History seeding: every station seeds from a computed straight line
   with terrain heights, count set to 96 at seed time. The texture
   never holds uninitialised zeros at the origin, so frame one draws
   the parked worm instead of a collapsed spike at world origin.

## warmUp, exact

- worm.warmUp runs seedSpine at spawn facing, uploads texture, forces
  mesh visible, pushes uniforms through sync with camera position,
  then awaits whenReady for beauty material with label worm material
  and mesh argument.
- 7a.2 adds whenReady per depth material, label from material name.
  7a.3 adds whenReady for prepass, label worm prepass.
- main.js calls await worm.warmUp() directly after await wake.warmUp()
  and before spells warm-up, inside the compiling pipelines phase.
  The three real scene.render frames later in boot then bind the worm
  pipelines once more with the parked spine in view range.
- A WGSL error rejects warmUp with the label inside 25 s and loading
  stops with the fault named. First ride frame never discovers a
  compile error. Skipping warmUp repeats black scene cause 3 pattern
  with custom materials.

## Risks

- NaN spine history: covered by the eight guard rules. Highest impact
  risk in 7a. One unguarded division by dt poisons the ring, the
  texture, every vertex, then post. Guard lands in 7a.1 with the
  parked spine, before live bend raises the stakes.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common, varying outside Babylon dialect. Worm vocabulary
  traps: sand patch, spine sample, beauty pass as an identifier,
  filter width. Safe names: dustTone, station, wormBeauty, grooveWidth.
  Every top level WGSL name carries a worm or WORM_ prefix. Grep new
  WGSL against the banned list before commit. Build success proves
  nothing, Babylon compiles WGSL at runtime. The patch incident in
  SNOWFLOW_NOTES is the precedent.
- Stock materials: zero StandardMaterial in src/worm. Scene holds zero
  stock lights. A stock material compiles first inside render frames
  and shades black or throws. Custom WGSL ShaderMaterial only,
  character and wake style.
- Uniform contract drift: JS list, WGSL declarations, setters and
  addConsumers entry move together. A declared uniform with no setter
  risks bind failure at first render. Review diffs check the four
  places as one unit.
- Culling: identity flag quartet on the worm mesh from birth. Local
  bounds describe a tube at the origin. The drawn tube sits wherever
  the spine puts it. Missing flags give a worm vanishing at some
  camera angles while its shadow stays.
- Prepass poison: NaN or near zero vViewZ across a large screen area
  can black the post chain while beauty stays fine. Slice 7a.3 lands
  alone for exactly this isolation.
- Palette washout: hide albedo picked too light reads as grey plastic
  against golden sand under AgX. Starting values stay dark, gate shot
  tunes numbers only.
- Mouth framing: parked head placement decides the first impression.
  Head 15 m ahead of spawn, raised clear of the dune crest line,
  mouth angled three-quarter toward camera so teeth and throat read
  in the spawn frame. Gate shot decides final offset numbers.
- Tail past cascade range: 63 m body with 2 cascades can lose tail
  shadow past the cascade 1 split. One constant flips count to 3.
  Decide from the 7a.2 gate shot.
- Ring groove aliasing: groove frequency from arc metres needs
  footprint fading, wake fragment grain style with dpdx and dpdy.
  Unfaded grooves shimmer at range and fight TAA.

## Screenshot gate criteria

Player POV in Anthony Chrome, console open, real frames. Build output
and HUD state count for nothing. All items pass per sub-slice.

7a.1 beauty gate:
1. Loading completes. Console shows zero WGSL errors, zero whenReady
   rejection, zero NaN warnings.
2. Spawn frame before input: sand dunes, golden ridges, sky, hooded
   character and parked worm head ahead in one lit frame. No black
   region. Footprint track still visible after a short W press.
3. Worm read at spawn distance: ring plates separate along the body,
   lip band distinct from hide, mouth interior dark with throat depth,
   teeth pale against mouth, belly darker than back, sand dusting on
   up-facing hide. Silhouette reads as a segmented worm, plain tube
   read fails the gate.
4. Palette against sand: hide sits darker than lit sand and warmer
   than shadowed dune faces. Grey plastic read fails. Blue-grey teal
   cast fails.
5. Title screen wait 10 seconds, then click and W for 5 seconds:
   frame stays lit, worm stays parked and stable, zero smear, zero
   black frame. This re-tests the dt 0 guard at the original fault
   site.
6. Orbit camera full circle around the worm: body stays drawn at
   every angle, seam line invisible, grooves hold without shimmer
   crawl at rest.

7a.2 shadow gate: cast shadow follows body shape on sand, contact
darkening under belly, shadow edge softness matches character shadow,
zero stripe artefacts along ring grooves.
7a.3 prepass gate: TAA holds still at rest with zero boiling on ring
edges, trench and character occlude correctly against the body, frame
fully lit through post.

## Exact next diff

7a.1 only. New files: src/worm/wormGeometry.js, src/worm/worm.js,
src/shaders/lib/worm.wgsl, src/shaders/worm.vertex.wgsl,
src/shaders/worm.fragment.wgsl. Existing files touched: two.
Zero lines deleted. Zero settings changes. Zero sun, exposure or
palette changes outside wormAlbedo values.

src/shaders/registry.js, imports near wakeLib import, added lines:

```js
import wormLib from "./lib/worm.wgsl?raw";
import wormVert from "./worm.vertex.wgsl?raw";
import wormFrag from "./worm.fragment.wgsl?raw";
```

src/shaders/registry.js, INCLUDES map after snowWake entry, added line:

```js
snowWorm: wormLib,
```

src/shaders/registry.js, SHADERS map after wake entries, added lines:

```js
wormVertexShader: wormVert,
wormPixelShader: wormFrag,
```

src/main.js, import after SurfWake import line, added line:

```js
import { Sandworm } from "./worm/worm.js";
```

src/main.js, after wake.registerPrepass(depthPass) line, added lines:

```js
const worm = new Sandworm(scene, sky, shadows, character, terrain);
```

src/main.js, addConsumers call, wake.material line gains worm entry:

```js
wake.material, spray.material, worm.material
```

src/main.js, after await wake.warmUp() line, added line:

```js
await worm.warmUp();
```

src/main.js, loop after figure.sync line and before wake.update line,
added lines:

```js
worm.update(dt, rig.camera.position);
```

Later sub-slices touch worm files plus one registration line each:
7a.2 adds shadows.registerCaster inside the Sandworm constructor plus
registry lines for wormDepth, 7a.3 adds worm.registerPrepass(depthPass)
after the constructor line in main.js plus registry lines for
wormPrepass.

## Revert point

Step 7a lands as own commits after Step 4a and Step 5 gates pass.
Revert target: last green screenshot commit before 7a.1, named at
integration time. Proven green today: Step 2b commit cbfb94a plus
Step 3 commit 86ed9a8, gate passed in Anthony Chrome. Step 4a commit
c0f3038 and Step 5 wake recolour await their gates. Any sub-slice
break: revert that sub-slice commit only, keep earlier sub-slices,
report console error text verbatim in PROGRESS.md.
