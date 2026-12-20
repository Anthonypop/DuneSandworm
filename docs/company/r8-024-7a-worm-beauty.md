# R8 024 Step 7a worm beauty

Role: employee 24, topic 7a-worm-beauty. Design note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-031, r7-035, r7-040 (7a notes),
src/vfx/surfWake.js in full, src/shaders/lib/wake.wgsl, wake.vertex.wgsl,
char.vertex.wgsl, char.fragment.wgsl, src/character/character.js,
src/shaders/registry.js, src/main.js, src/worm/wormGeometry.js.

State today, Dec 20 19:23 HKT: steps 4a, 5, 6 gate PASSED 19:19 to 19:22.
Step 4b scarf pushing, gate pending speed plus carve shots. Worm geometry
file exists in tree, untracked, wired to nothing: src/worm/wormGeometry.js,
63 m tube, RADIAL 28, LENGTH_SEGS 180, mouth funnel, three teeth rows,
slots 0 hide, 1 lip, 2 mouth, 3 teeth, aux stride 2, wormData stride 4
(spineT, arc metres, angle, radius). Size by count: 5,592 verts,
10,370 triangles, one draw. That file is good enough for 7a. Keep it.
Smallest next diff wires it up as a parked beauty subject. Live bend,
riding, breach wait for Step 8. Shadow cast is 7b. Prepass is 7c.

## Teach-back: original mechanism we copy

Wake spine, surfWake.js:
- SPINE_MAX 96, SPINE_STEP 0.30 m, LIFE 0.88 s, lattice 128 by 18.
  Constants derive texture and lattice sizes together. Frozen coupling.
- Spine history in preallocated Float32Array fields, one field per fact.
  Head sample rewrites each frame, freezes after one step of travel,
  fresh head seeds from the frozen sample. Every frame holds a valid spine.
- CPU resolves hard choices once in _resolve, ships finished numbers in
  one 96 by 3 RGBA float RawTexture, nearest, clamp wrap. Shader reads
  answers. Shader holds zero carve logic.
- Mesh is a static lattice. position holds column, row, side. Vertex
  shader places every vertex from the texture. Identity quartet:
  alwaysSelectAsActiveMesh, isPickable false, freezeWorldMatrix,
  doNotSyncBoundingInfo, plus renderingGroupId 1, metadata counts.
- lib/wake.wgsl holds one surface function, wakePoint. Beauty, depth,
  prepass call the same function. Shadow shape equals drawn shape.
- wakeSpine runs Catmull-Rom through four textureLoad reads, clamped
  neighbour indices, count through max(count, 2.0). Linear spine would
  band the highlight at sample pitch once normals get differenced.
- wake.vertex.wgsl normal guard: select up vector when cross length
  falls under 1e-7, divide by max(length, 1e-8). Copy that shape.
- Material factory: ShaderMaterial, WGSL language, exact attributes,
  uniforms, samplers lists, backFaceCulling false, textures bound once
  at construction: data tex, skyLUT, cascade0 to cascade2.
- _pushUniforms values: shadowSoftness 1.5, shadowBias 0.018, sun and
  SH from sky, cascades through bindMatrixArray, fog and ambient from
  settings S. One flaw to leave behind: push runs only while visible.
  Worm pushes every frame, cost is trivial.
- warmUp lays a synthetic spine, uploads texture, forces visible,
  pushes uniforms, awaits whenReady per material with mesh argument.
  Real triangles rasterise behind the loading screen. WGSL compile
  error fails boot with a named label inside the 25 s timeout.
- Loop slot in main.js: figure.sync after shadow refit, then
  wake.update, then spray.update. Worm update goes between figure.sync
  and wake.update, where camera, cascades, terrain hold final values.
- dt in main.js clamps at 100 ms, freezeTime gives dt 0. Root cause 1:
  dt 0 into division made NaN lean, NaN carve, NaN camera roll, black
  canvas, live HUD. Guard commit 4ebf2bc fixed the controller.

Character surface, character.js plus char shaders:
- aux holds material slot plus baked occlusion. One fragment shades
  every slot. UVs carry metres of surface. Closed rings share seam.
- PALETTE values run very dark, very saturated, measured off the render.
  Warm low sun plus AgX eats albedo. Worm hide obeys the same lesson.
  Picker colours give a washed grey tube on screen.
- char.fragment.wgsl order: normal turned toward viewer, slot lookup
  clamp(i32(vAux.x + 0.5), 0, 7), sunShadow with geoN, wrapDiffuse
  0.18, GGX specular, shIrradiance ambient plus ground bounce term,
  sky LUT specular at roughness mip, aerial perspective last.
  Derivative calls sit ahead of slot branches, uniform control flow.
- Registry: registerShaders before any material. Includes map snow
  prefix names. Whole shaders map to nameVertexShader, namePixelShader.
- Scene holds zero stock lights. StandardMaterial shades black and
  compiles late. Custom WGSL ShaderMaterial only. Root cause 3.

Geometry file already in tree, read line by line:
- Body loft arc 0 to 63 m, radius profile 2.55 at rim, 2.75 at 1.2 m,
  2.30 at 12 m, 1.15 at 50 m, 0.02 at tail tip. Lip slot 1 under 1.4 m.
- Mouth funnel rows z 0 to -5.4, radius 2.55 down to 0.05, ao 0.55
  down to 0.04, slot 2. Teeth rows 26, 22, 18 cones, slot 3.
- Body normals are pure radial. Profile slope stays out. Fragment
  normalize fixes length. Direction error stays small at game range.
- uv.x is circumference metres, uv.y is arc metres. Seam column uv.x
  jumps from 2 pi r back to 0. Detail keyed on uv.x would seam.
  Detail keyed on wormData arc plus angle stays clean.
- Key mapping fact: body local z equals minus arc. Mouth wormData arc
  equals max(0, -z * 0.4), teeth arc 0.3 or 0.5. So one formula places
  every part: alongOffset = position.z + wormData.y. Body gives 0.
  Mouth throat gives -5.4 + 2.16 = -3.24 m behind the rim station,
  funnel compressed, still inside the body tube. Teeth tips land
  0.6 to 2.1 m behind rim. Zero geometry edit needed for placement.

## Exact smallest next diff: 7a.1 parked beauty

Land after 4b gate passes. One commit. Own screenshot gate.
New files, four. Edited files, three, added lines plus one word.

New: src/worm/worm.js, Sandworm class, wake shape.
- Constructor(scene, sky, shadows, controller, terrain). Builds mesh
  via buildWormMesh(scene), renderingGroupId 1, beauty material,
  spine texture 96 by 4 RGBA float, nearest, clamp both axes.
- Stations: 96, step 63 / 95 = 0.663 m. Row 0: spine xyz, arc.
  Row 1: right xyz, radiusScale 1. Row 2: up xyz, mouth01 0.
  Row 3: zeros, reserved. Every texel written every resolve.
- Parked seed, straight spine, three-quarter to spawn camera:
  head at (-5, heightAt + radiusAt(0) * 0.70, 20), forward
  normalize(0.28, 0, -0.96), mouth faces spawn, body recedes diagonal,
  tail near (-22.6, heightAt, 80.5). Station y per station:
  terrain.heightAt(x, z) + radiusAt(arc) * 0.70. Belly sinks 30
  percent into sand. Back and flank read clear of the dune line.
- update(dt, cameraPos): guard first (below), wormTime advances by
  safeDt only, parked spine re-resolves only on seed, uniforms push
  every frame unconditional.
- warmUp(cameraPos): seed, resolve, upload, mesh visible, push
  uniforms with real camera position, await whenReady(material,
  "worm body material", [mesh, false]). Camera argument matters:
  wake warmUp pushes cameraPos at origin because _camPos starts zero.
  Compile still succeeds, shading terms run wrong in warm frames.
- setVisible(v), dispose() covering mesh, material, dataTex.
- Spell lights stay out whole: zero spell uniforms declared, zero
  addConsumers entry. Later slice lands declarations, JS spread,
  consumer entry in one commit. Half a contract breaks bind.

New: src/shaders/lib/worm.wgsl, include name snowWorm.
- wormStation(tex, i): clamped textureLoad, rows 0 to 2.
- wormSpinePoint(tex, count, arc): f = clamp(arc / 63, 0, 1) *
  max(count - 1, 1), Catmull-Rom over row 0 xyz, wakeSpine shape.
- wormFrame(tex, count, arc): blend right and up from two nearest
  stations, length guard each axis, fallback right (1,0,0), up
  (0,1,0), forward = cross(right, up), re-orthogonalise up =
  cross(forward, right).
- wormSkinPoint(tex, count, position, wormData): spine point at
  wormData.y, plus right * position.x, plus up * position.y, plus
  forward * (position.z + wormData.y).
- wormSkinNormal(tex, count, normal, wormData): same frame rotation,
  guard select up under length 1e-7, divide by max(length, 1e-8).
- Every top level name carries worm or WORM_ prefix. Banned words
  stay out: patch, filter, pass, sample, type, match, move, final,
  common. Safe names: dustTone, station, grooveWidth, ringBand.

New: src/shaders/worm.vertex.wgsl.
- Attributes: position, normal, uv, aux, wormData. Uniforms:
  viewProjection, cameraPos, wormCount, wormTime. Sampler wormTex
  plus wormTexSampler companion. Includes snowWorm.
- Varyings: vWorld, vNormal, vUV, vAux, vWorm, vViewDist.

New: src/shaders/worm.fragment.wgsl.
- Includes snowNoise, snowShading, snowAtmosphere, snowShadowLookup
  after uniform declarations, char fragment order.
- Samplers skyLUT, cascade0, cascade1, cascade2, companion each.
- Uniforms: cameraPos, sunDir, sunRadiance, shR, cascadeMatrices,
  cascadeSplits, cascadeParams, shadowTexel, shadowSoftness,
  shadowBias, wormAlbedo array vec4f 4, fogDensity, fogHeightFalloff,
  fogStart, aerialStrength, ambientIntensity, sssStrength, wormTime.
- Slot: clamp(i32(vAux.x + 0.5), 0, 3). Palette uniform values,
  rgb plus roughness, dark per character lesson:
  hide [0.055, 0.038, 0.026, 0.86], lip [0.085, 0.052, 0.034, 0.72],
  mouth [0.030, 0.012, 0.010, 0.95], teeth [0.320, 0.290, 0.240, 0.55].
- Ring grooves, slots 0 and 1 only: phase = fract(vWorm.y / 1.35),
  grooveBand = smoothstep(0.0, 0.10, phase) * smoothstep(0.24, 0.10,
  phase), albedo *= 1.0 - 0.38 * grooveBand. Footprint fade from
  dpdx(vWorm.y) plus dpdy(vWorm.y), computed ahead of slot branch,
  fade 1.0 - smoothstep(0.05, 0.30, footprint). Unfaded grooves
  shimmer at range and fight TAA.
- Hide noise: noise2(vec2f(vWorm.y * 0.9, vWorm.z * 2.2)) two scales,
  albedo *= 0.88 + 0.24 * n. Angle keyed, seam safe.
- Sand dusting: topness = cos(vWorm.z) * 0.5 + 0.5, slots 0 and 1,
  albedo = mix(albedo, vec3f(0.28, 0.19, 0.10), 0.30 *
  smoothstep(0.55, 0.95, topness)). Belly: albedo *= 0.72 + 0.28 *
  topness.
- Lighting copy char order: normal toward viewer, geoN kept,
  sunShadow(world, geoN, vViewDist, ign) when NdotL over -0.4,
  wrapDiffuse(NdotL, 0.18), GGX via distributionGGX plus
  visSmithGGXCorrelated plus fresnelSchlick f0 0.035,
  shIrradiance ambient plus 0.40 ground bounce, sky LUT specular,
  ao from vAux.y. Throat ember slot 2: color += vec3f(0.45, 0.12,
  0.02) * 0.05 * (1.0 - vAux.y). applyAerial last.
- Receive shadow works in 7a through cascades. Cast shadow absence
  is expected, recorded in gate report, judged in 7b.

Edited: src/worm/wormGeometry.js, one word. function radiusAt
becomes export function radiusAt. Seed height reads the same profile
the loft used. Zero value changes.

Edited: src/shaders/registry.js, three imports, three entries.
```js
import wormLib from "./lib/worm.wgsl?raw";
import wormVert from "./worm.vertex.wgsl?raw";
import wormFrag from "./worm.fragment.wgsl?raw";
// INCLUDES: snowWorm: wormLib,
// SHADERS: wormVertexShader: wormVert, wormPixelShader: wormFrag,
```

Edited: src/main.js, four added lines, zero lines changed value.
```js
import { Sandworm } from "./worm/worm.js";   // after SurfWake import
const worm = new Sandworm(scene, sky, shadows, character, terrain);
                                             // after wake.registerPrepass
await worm.warmUp(rig.camera.position);      // after await wake.warmUp();
worm.update(dt, rig.camera.position);        // figure.sync, then this, then wake.update
```
Plus worm in SNOWFLOW export and triangle stats term. Sun azimuth
118, elevation 13.0, intensity 4.2, exposure 0.105 stay frozen.
Zero palette edits in existing files. Zero settings edits.

JS material contract, exact: attributes ["position", "normal", "uv",
"aux", "wormData"], uniforms list equals WGSL declarations plus
viewProjection, samplers ["wormTex", "skyLUT", "cascade0",
"cascade1", "cascade2"], shaderLanguage WGSL, backFaceCulling false.
Setters copy wake _pushUniforms: shadowSoftness 1.5, shadowBias
0.018, wormCount 96, wormAlbedo setArray4 from Float32Array 16.

## Spine NaN guard, mandatory design

One NaN station projects a 63 m tube to NaN clip space. Post can
black the frame. Root cause 1 at worm scale. Five layers, each layer
assumes the layer ahead can fail. Clamp passes NaN through, so finite
check always runs ahead of clamp. Order is the guard.

1. Input, first lines of update:
   safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0.
   Division by dt appears nowhere in the module. Easing uses
   1 - exp(-k * safeDt), safe at zero. freezeTime and title frames
   freeze worm motion, uniforms stay finite.
   Controller position, facing, speed pass Number.isFinite ahead of
   any spine maths. Helper fin(v, fallback). Failure skips history
   write, keeps last good spine, still pushes uniforms.
2. Seed and history laying: seed writes all 96 stations, straight
   line, terrain heights through fin() with last good height
   fallback. Texture holds finite values from birth, zero origin
   spike on frame one. Teleport jump over 10 m reseeds straight.
   Distance gate checks finite ahead of comparison, since NaN
   comparisons return false and would stall laying in silence.
3. Station resolve: tangent length over 1e-6 builds frame from cross
   products, under guard copies previous station frame, first station
   falls back to facing basis right (1,0,0), up (0,1,0).
   radiusScale fin() fallback 1, then clamp 0.2 to 1.6. mouth01
   fin() fallback 0, then clamp 0 to 1.
4. Upload gate: scan all 96 * 4 * 4 = 1,536 floats with
   Number.isFinite ahead of dataTex.update. Failure skips upload,
   GPU keeps last good texture, console.warn once, latched flag.
   Second failure in a row reseeds once and rescans. NaN texel never
   reaches the vertex shader. wormTime grows by safeDt only,
   wormCount stays a resolved integer, palette stays class constants.
5. WGSL side: station index clamp, count through max(count, 2.0),
   denominators through max(value, 1.0) or max(value, 1e-8), axis
   select fallback under 1e-7, normal select up on degenerate length,
   radiusScale clamp 0.05 to 2.0 in shader as second belt.
   Derivative calls in fragment sit in uniform control flow ahead of
   slot branches. Zero normalize on a possibly zero vector.

Guard ships in 7a.1 with the parked spine, exercised every frame,
ahead of live bend raising the stakes in Step 8.

## Gate screenshot needed

Player POV, Anthony Chrome, console open, live link, after 4b gate.
Build output and HUD count for zero. Screenshot decides.

1. Loading clears. Console zero WGSL errors, zero whenReady
   rejection, zero NaN guard warnings.
2. Spawn frame, zero input: dunes, golden ridges, sky, hooded
   character, worm head ahead left, mouth three-quarter toward
   camera, body receding diagonal, tail tapering into sand. Lit
   frame, zero black region. Short W press, footprint track visible.
3. Head close shot, walk to 6 m: lip band distinct from hide, mouth
   dark with throat depth, teeth pale rows readable, ember faint.
4. Side shot mid body: ring grooves separate plates every 1.35 m,
   dusting on top, belly darker, seam invisible, silhouette reads
   segmented worm. Plain tube read fails. Grey plastic read fails.
   Blue-grey teal cast fails.
5. Title wait 10 s, click, W 5 s: frame stays lit, worm stable,
   zero smear, zero black frame. Re-tests dt 0 guard at fault site.
6. Orbit full circle: body drawn at every angle, grooves hold
   without shimmer crawl at rest, cast shadow absence recorded as
   expected for 7b.

Fail rule: black frame, missing worm, console compile error, loading
stall, NaN warning in normal play. Stop, revert 7a commit, report
console text verbatim.

## Risks

- NaN spine: top risk, five layer guard above. Residual: controller
  or heightAt non-finite for many frames reads as frozen worm over
  live scene. That shape beats black scene and names its cause.
- Reserved WGSL words: patch incident is precedent, root cause 2.
  Grep new WGSL against banned list ahead of commit. Build success
  proves zero, Babylon compiles WGSL at runtime in Chrome.
- Uniform drift: declaration, JS list, setter move together. Review
  diffs the three sets, samplers with Sampler suffix stripped.
  viewProjection is the one Babylon bound name in this slice.
- warmUp gap: count ShaderMaterial constructions in worm.js, count
  whenReady calls, counts match at 1 and 1 in 7a. Registration lines
  land ahead of warmUp line in main, always.
- Culling: identity quartet plus renderingGroupId 1 from birth.
  Local bounds describe a tube at origin. Drawn tube sits on spine.
  Missing flags give angle dependent vanishing.
- Parked placement: head offset numbers are a first guess. Dune crest
  could cut the flank or bury the mouth line. Gate shot tunes three
  numbers only: head x, head z, forward angle. Numeric commit after.
- Mouth compression: funnel depth 3.24 m against authored 5.4 m.
  Throat could read shallow in close shot. Fix later in geometry
  arc values, own slice, gate evidence first.
- Radial normals: profile slope ignored, lip and tail shading a
  touch flat. Accept in 7a, judge in side shot.
- Tail past cascade range: 63 m body crosses cascade splits.
  Receive shading samples all three cascades. Tail shadow receive
  could step at a split. Judge in spawn shot, tune bias numeric only.
- Scope creep: teeth and funnel already exist, temptation is riding
  plus cast plus prepass in one commit. Hold slices apart. Each
  slice own gate isolates its fault class.

## Revert point

Green base: steps 4a c0f3038, 5 eb53fd1, 6 5040c4a, gate PASSED
Dec 20 19:19 to 19:22 HKT. Step 4b pushing, gate pending. 7a.1 lands
as one commit on the green head after 4b gate, hash recorded in
PROGRESS.md at push. Revert is that single commit. Fast kill switch
ahead of revert: worm.setVisible(false) via SNOWFLOW export, or drop
the worm.update plus worm.warmUp lines in main.js. Registry entries
alone draw nothing. Geometry file stays parked in tree either way.

Top recommendation: ship 7a.1 parked beauty exactly as scoped,
guard included, judge palette and grooves on still subject, then 7b
shadow cast, then 7c prepass.
