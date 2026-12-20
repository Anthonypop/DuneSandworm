# R7-032 Step 7a worm beauty pass: diff author design

Employee r7-032, role diff author. Design only. Zero source edits.
Gate state read from PROGRESS.md: Step 2b palette trim plus Step 3 UI
reskin PASSED in Anthony Chrome. Step 4a stillsuit palette pushing now,
commit c0f3038, gate pending. Step 5 wake recolour pushing, gate pending.
Step 7a starts only after those gates pass, per SNOWFLOW_NOTES.md safe
diff rules: one system at a time, own commit, own screenshot gate.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-05.md, r6-b-05.md,
r6-a-09.md, plus original code in this tree: src/vfx/surfWake.js,
src/character/build.js, src/character/character.js, src/main.js,
src/shaders/registry.js, src/shaders/lib/wake.wgsl,
src/shaders/wake.vertex.wgsl, src/shaders/char.fragment.wgsl,
src/spells/spellLights.js, src/core/gpuUtil.js.
Tree check: src/worm does not exist yet.

## Verdict

Ship Step 7a as the beauty slice only, following r6-b-05 slice order.
7a delivers: static tube geometry, spine history, spine data texture,
one beauty ShaderMaterial, registry entries, main.js wiring, warmUp.
7b adds the shadow caster depth materials. 7c adds the depth prepass.
Teeth detail, breach lift, riding feel, mouth glow tuning wait for
later slices. Spell light uniforms ship inside 7a together with the
addConsumers entry, since the uniform contract stays whole that way.

## Teach-back: original code patterns 7a copies

### Wake spine pattern, src/vfx/surfWake.js

- CPU owns the spine. A ring of SPINE_MAX 96 samples, one committed
  sample every SPINE_STEP 0.30 m of travel, stored in preallocated
  parallel Float32Array fields. Allocation per frame: none.
- The head sample rewrites every frame and freezes after travelling
  one step. The fresh live sample seeds from the frozen sample, so a
  frame with an unwritten head still holds a valid spine.
- Restart guard: _maybeRestart drops the count to zero after a stale
  gap over 0.25 s. A new run never sweeps a wall across old ground.
- CPU resolves hard choices once and ships numbers. The wake resolves
  left and right amplitude plus curl on CPU because outside-of-turn
  comes from carve. The shader reads numbers and places vertices.
- The spine ships as one RGBA float RawTexture, 96 wide by 3 tall,
  nearest sampling, clamp wrap on both axes. Row layout lives in the
  lib header comment in src/shaders/lib/wake.wgsl.
- The mesh is a static lattice. The position attribute holds column,
  row, side. The vertex shader builds real shape from the texture.
- One shared lib, lib/wake.wgsl, defines the surface once. Beauty,
  depth, and prepass vertex shaders call the same wakePoint function.
  Shadow shape and drawn shape stay equal by construction.
- Normals come from differencing the surface function in the vertex
  shader, with the offset sign flipping near edges so a clamp edge
  never yields a zero-length tangent and a NaN normal.
- warmUp lays a synthetic 24 sample straight spine, uploads the
  texture, forces the mesh visible, pushes uniforms, then awaits
  whenReady for beauty, depth, and prepass materials with labels.
  Real triangles rasterise behind the loading screen. A WGSL compile
  error fails loading with a named label and a 25 s timeout message.
- Mesh identity quartet in buildLattice: alwaysSelectAsActiveMesh
  true, isPickable false, freezeWorldMatrix, doNotSyncBoundingInfo
  true, plus renderingGroupId 1 and metadata triangle counts. The
  vertex shader places every vertex, so the CPU bounding box lies
  and culling stays off.
- Material wiring: ShaderMaterial with shaderLanguage WGSL, explicit
  attributes, uniforms, samplers lists, backFaceCulling false, static
  textures bound once at construction, SPELL_LIGHT_UNIFORMS spread
  into the uniforms list. Depth materials run one per cascade with a
  WAKE_CASCADE define. registerPrepass builds one prepass material
  and calls depth.registerCaster.

### Character geometry pattern, src/character/build.js and character.js

- Builder authors geometry from tables. One vert call pushes position,
  normal placeholder, uv, aux, boneIdx, boneWt in step, so attribute
  rows stay aligned by construction. aux holds materialId plus baked
  occlusion. UVs use metres of surface. Normals come from one area
  weighted smooth pass in computeNormals.
- finishSkinned uploads VertexData positions, indices, normals, uvs,
  then custom attributes through setVerticesData with explicit stride:
  aux stride 2, boneIdx stride 4, boneWt stride 4. Same identity
  quartet and metadata as the wake lattice.
- character.js builds surface materials with exact attributes,
  uniforms, samplers lists. Lists match WGSL declarations name by
  name. Samplers skyLUT plus cascade0 to cascade2 bind once.
  backFaceCulling false, renderingGroupId 1.
- matAlbedo and matParams ship as array vec4 uniforms, one row per
  material slot, pushed with setArray4. One fragment shader shades
  every slot. The worm copies this slot scheme at size 4.
- Frame split: update(dt) does pose work, sync(cameraPos) pushes
  uniforms after camera move and cascade refit. One slot for both
  jobs leaves shadows one frame stale during fast motion. The worm
  update call sits after figure.sync in main.js for the same reason.
- warmUp awaits whenReady per material with label plus mesh argument:
  whenReady(mat, label, [mesh, false]) from src/core/gpuUtil.js.
- char.fragment.wgsl include order: snowNoise, snowShading,
  snowSpellLights, snowAtmosphere, with snowShadowLookup last in the
  wake and terrain pattern. Lighting order: wrap diffuse, GGX, SH
  ambient plus ground bounce, sky LUT specular, spell lights, aerial
  perspective last. The worm fragment copies this order so the hide
  sits in the same light as sand and stillsuit.

### Boot and loop order, src/main.js

- registerShaders runs at line 84, before any material exists.
  Registry maps libs to snow prefixed include names and whole shaders
  to nameVertexShader plus namePixelShader keys.
- Build anchors today: wake construction line 143, wake.registerPrepass
  line 145, spells.addConsumers lines 154 to 157 ending with
  wake.material, spray.material. Warm-up order: terrain, figure,
  spray, wake line 180, spells, sky, depthPass, post, real frames.
- Loop anchors: figure.sync line 251, wake.update line 254,
  spray.update line 255, scene.render after. dtMs clamps at 100.
  freezeTime yields dt 0 at line 212. SNOWFLOW_NOTES.md records the
  black scene cause: dt 0 fed into division made NaN lean, NaN carve,
  NaN camera roll, NaN view matrix, black canvas, live DOM HUD.
- Scene holds zero stock lights. Every material computes own lighting.

## Exact module plan for 7a

New files, all additive. Zero edits inside existing systems.

1. src/worm/wormGeometry.js: pure tube builder, zero imports, node
   checkable. Local space: mouth rim at z 0, lip forward, body along
   minus Z. Length 63 m, head lead 15 m, tail 48 m, rider arc 15 m.
   Segments 240 along length, radial 28, ring pitch 1.35 m carried
   in uv.x. Radius profile pins rider radius 1.2 m at arc 15 m and
   peak radius 2.65 m forward of the rider, tapering to the tail tip.
   Attributes: position, normal, uv, aux stride 2, wormData stride 4.
   aux.x slots: 0 hide, 1 lip, 2 mouth, 3 teeth. aux.y baked
   occlusion, deepest inside the mouth and between rings.
   wormData: spineT 0..1, arc metres from mouth, angle radians,
   radius metres. Builder mirrors build.js: one vert call pushes all
   rows, normals from one smooth pass, identity quartet on the mesh,
   metadata triangle and vertex counts.
2. src/worm/worm.js: Sandworm class mirroring SurfWake shape.
   Constructor args: scene, sky, shadows, character, terrain.
   Holds history ring, station resolve, spine texture, beauty
   material, uniform push, update(dt, cameraPos), warmUp, setVisible,
   dispose. Zero allocation in update. Preallocated Float32Array
   history fields and one station staging array.
3. src/shaders/lib/worm.wgsl: include name snowWorm. Header comment
   carries the spine texture row layout, wake style. Functions:
   wormStation fetch, wormSpinePoint Catmull-Rom read, wormFrame
   right and up blend, wormSkinPoint tube placement, wormSkinNormal
   through surface differencing with edge sign flip. Constants carry
   WORM_ prefix: WORM_STATIONS 96, WORM_LENGTH 63.0.
4. src/shaders/worm.vertex.wgsl plus worm.fragment.wgsl: beauty pair.
   Vertex reads wormData and aux, places the tube on the spine,
   writes varyings. Fragment shades slots 0 to 3 through matAlbedo
   and matParams rows, ring relief from uv.x phase, dust tint on
   sky-facing hide, shadow receiving through cascade lookup, spell
   lights, aerial perspective last.

Deferred to later slices, named here so 7a leaves room: wormDepth
vertex shader and registerCaster call in 7b, wormPrepass vertex
shader and registerPrepass line in 7c. The lib surface function stays
shared, so 7b and 7c vertex shaders call wormSkinPoint unchanged.

### Spine history design

- History ring behind the rider, one committed sample every 0.6 m of
  travel, preallocated parallel Float32Array fields: x, y, z, rightX,
  rightZ, travel odometer, laid clock, carve. Head sample rewrites
  each frame, freezes after one step, fresh live sample seeds from
  the frozen sample. Wake pattern, doubled step for a 63 m body.
- Station resolve runs on CPU each frame into 96 stations at fixed
  arc spacing. Head stations integrate forward from controller
  facing, bent by carve and lean. Tail stations follow history and
  sink below sand toward the tip. CPU ships resolved numbers:
  position, right, up, radiusScale, mouth01, phase, glow01.
- Rider station anchors the spine. Spine centre sits below
  controller.position by the rider radius 1.2 m, so feet land on
  hide with zero figure edits. Undulation amplitude equals zero at
  the rider station and rises toward head and tail. radiusScale
  equals exactly 1 at the rider station. Standing platform holds.
- Relief and breathing fade to zero near rider arc 15 m weighted by
  topness, so hide stays clear of the boots.
- Reads only existing controller fields: position, velocity, facing,
  speed, speed01, surf, lean, carve. Verified present in
  src/character/controller.js. breach01 stays out of 7a.
- Spine texture: 96 wide, 4 tall, RGBA float RawTexture, nearest,
  clamp wrap both axes. Row 0: spine xyz, arcFromMouth. Row 1: right
  xyz, radiusScale. Row 2: up xyz, mouth01. Row 3: phase, glow01,
  0, 0. One upload per frame through dataTex.update.

## WGSL contract for 7a

Three places agree name by name in the same commit: WGSL declarations,
JS attributes plus uniforms plus samplers lists, JS setters in
_pushUniforms and construction. viewProjection stays Babylon bound:
listed in uniforms, declared in WGSL, set by hand never.

Vertex attributes, exact list:
["position", "normal", "uv", "aux", "wormData"]
WGSL: position vec3f, normal vec3f, uv vec2f, aux vec2f,
wormData vec4f.

Samplers, exact list:
["wormTex", "skyLUT", "cascade0", "cascade1", "cascade2"]
Each sampler declares its Sampler pair in WGSL, char.fragment style:
wormTex plus wormTexSampler, and so on. Static binding at
construction: wormTex to the spine texture, skyLUT to sky.lut,
cascade0..2 to shadows.maps entries.

Uniforms, exact list, wake plus character union trimmed to use:
viewProjection, cameraPos, wormTime, wormTint,
sunDir, sunRadiance, shR,
cascadeMatrices, cascadeSplits, cascadeParams,
shadowTexel, shadowSoftness, shadowBias,
matAlbedo, matParams,
fogDensity, fogHeightFalloff, fogStart, aerialStrength,
ambientIntensity, sssStrength,
plus SPELL_LIGHT_UNIFORMS spread: spellLightPos, spellLightCol,
spellLightCount.

WGSL types: viewProjection mat4x4f, cameraPos vec3f, wormTime f32,
wormTint vec3f, sunDir vec3f, sunRadiance vec3f, shR array vec4f 9,
cascadeMatrices array mat4x4f 3, cascadeSplits vec4f,
cascadeParams array vec4f 3, shadowTexel f32, shadowSoftness f32,
shadowBias f32, matAlbedo array vec4f 4, matParams array vec4f 4,
fog and ambient and sss terms f32, spellLightPos array vec4f 4,
spellLightCol array vec4f 4, spellLightCount f32.

Setters in _pushUniforms, every frame, wake values as start point:
cameraPos setVector3, wormTime setFloat from the worm clock,
wormTint setColor3, sunDir setVector3, sunRadiance setColor3,
shR setArray4, cascadeMatrices bindMatrixArray, cascadeSplits
setVector4, cascadeParams setArray4, shadowTexel setFloat from
shadows.texelSize, shadowSoftness 1.5, shadowBias 0.018,
matAlbedo and matParams setArray4 from preallocated Float32Arrays,
fog terms and ambientIntensity and sssStrength setFloat from
settings S. Spell light uniforms arrive through addConsumers
binding, same as wake and character materials.

Varyings vertex to fragment: vWorld vec3f, vNormal vec3f,
vGeoNormal vec3f, vUV vec2f, vAux vec2f, vArc f32, vViewDist f32.
Fragment turns the shading normal toward the viewer, char style.
vGeoNormal feeds the shadow lookup.

Fragment includes, exact order: snowNoise, snowShading,
snowSpellLights, snowAtmosphere, snowShadowLookup last.
Vertex includes: snowNoise, snowWorm.
Registry include name snowWorm maps to lib/worm.wgsl. Shader keys:
wormVertexShader, wormPixelShader. Material construction:
new ShaderMaterial("sandworm", scene, { vertex: "worm",
fragment: "worm" }, { attributes, uniforms, samplers,
shaderLanguage: ShaderLanguage.WGSL }). backFaceCulling false,
renderingGroupId 1, mesh.isVisible false until first update or
warmUp forces it.

## NaN spine history guard, exact rules

Root cause memory: dt 0 division poisoned lean, carve, camera roll,
view matrix. Clamp and damp pass NaN through forever. The worm spine
feeds 13k triangles, so one NaN station blacks a huge screen area.
Guard stack, all inside worm.js, first lines of update:

1. safeDt rule: safeDt equals dt when Number.isFinite(dt) and dt
   above 0, capped at 0.05, else 0. Integration, phase advance,
   easing read safeDt only. Division by dt appears nowhere in the
   module. Easing uses 1 minus exp(-k times safeDt), safe at 0.
   History laying keys off distance travelled, safe at rest.
2. Input finite checks: controller position, velocity, facing,
   speed, lean, carve each pass Number.isFinite before entering
   spine maths. Failed lean or carve defaults to 0. Failed position
   or facing skips the frame resolve and reuses the last uploaded
   spine. terrain.heightAt results get the same finite check, with
   last good height as fallback.
3. Seed path: spawn, warmUp, teleport, stale restart share one
   _seedSpine routine. It lays history straight behind facing at
   0.6 m steps, fills all 96 stations, zeroes phase and glow.
   Teleport rule: rider jump over 10 m from the last head sample
   reseeds. Stale rule: gap over 0.25 s between active frames
   reseeds, wake _maybeRestart style. A reseed clears the ring
   count first, so old samples never join the new spine.
4. Pre-upload assert: station resolve writes into staging, then a
   finite scan covers every staging value before dataTex.update.
   A failed scan reseeds straight, rescans, uploads the seed, and
   logs one console warning with the station index. NaN reaches
   the GPU zero times by construction.
5. Uniform push and texture upload run every frame regardless of
   safeDt, so warmUp state stays valid through title wait and
   freezeTime frames. wormTime advances by safeDt only.
6. Frame basis safety: right and up vectors renormalise on CPU with
   a length floor. A near-zero length falls back to facing-derived
   right and world up. The shader receives unit vectors always.

## warmUp plan

worm.warmUp mirrors SurfWake.warmUp step for step:

1. _seedSpine straight behind controller facing at spawn.
2. Resolve stations, run the finite scan, dataTex.update.
3. mesh.isVisible true, _pushUniforms with current camera position.
4. await whenReady(this.material, "worm material", [this.mesh, false]).
5. Main awaits worm.warmUp after wake.warmUp line 180 and before
   spells.warmUp, so spell consumer binding sees a compiled material
   and real tube triangles rasterise behind the loading screen.
6. 7b extends warmUp with one whenReady per depth material. 7c adds
   the prepass whenReady. Each slice extends the same method.

## Exact proposed diff for 7a

New files: the four files in the module plan. Edited files: two.
Added lines only. Zero deletions. Zero settings changes. Zero sun,
exposure, palette changes.

File 1: src/shaders/registry.js.
Old value: wake imports end at wakePrepassFrag import. INCLUDES ends
at snowRidge. SHADERS wake entries end at wakeDepthPixelShader.
New value, added lines after the wake import block:

```js
import wormLib from "./lib/worm.wgsl?raw";
import wormVert from "./worm.vertex.wgsl?raw";
import wormFrag from "./worm.fragment.wgsl?raw";
```

Added line inside INCLUDES after snowWake entry:
`snowWorm: wormLib,`
Added lines inside SHADERS after wakeDepthPixelShader entry:

```js
wormVertexShader: wormVert,
wormPixelShader: wormFrag,
```

File 2: src/main.js, five anchor points, added lines only.
Anchor A, import beside line 27 SurfWake import. Old value:
`import { SurfWake } from "./vfx/surfWake.js";`
New value: same line plus added line:
`import { Sandworm } from "./worm/worm.js";`
Anchor B, after line 145 wake.registerPrepass(depthPass). Added:

```js
const worm = new Sandworm(scene, sky, shadows, character, terrain);
```

Anchor C, lines 154 to 157 addConsumers. Old value ends:
`wake.material, spray.material`
New value: `wake.material, spray.material, worm.material`
Anchor D, after line 180 await wake.warmUp(). Added line:
`await worm.warmUp();`
Anchor E, between figure.sync line 251 and wake.update line 254.
Added line: `worm.update(dt, rig.camera.position);`
Plus two bookkeeping lines in the same commit: triangle stats term
gains worm.mesh.metadata.triangles, SNOWFLOW export object gains
worm. Both follow the wake precedent at lines 274 and 289.

## Risks

- NaN spine history: covered by the guard stack above. Top risk for
  the slice. Title wait plus freezeTime hand dt 0 to update every
  frame, exactly the black scene trigger. The finite scan before
  upload is the last line of defence and stays in release builds,
  cost 96 times 16 checks per frame.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common, varying outside Babylon dialect. Worm
  vocabulary traps: sand patch becomes patchTone, spine sample
  becomes station, filter pass becomes smoothStage. Every top level
  WGSL name carries worm or WORM_ prefix. Grep new WGSL against the
  banned list pre-commit. Build success proves zero here, WGSL
  compiles at runtime in Babylon. The patch incident in
  SNOWFLOW_NOTES.md failed warmUp the same way.
- warmUp omission: skipping the synthetic seed compiles a pipeline
  with zero triangles through it and hides shape plus bind errors
  until the first ride frame. The seed, forced visible, uniform
  push, labelled whenReady sequence stays whole.
- Stock materials: zero StandardMaterial in the worm module. Scene
  holds zero stock lights, stock material first compile lands inside
  render frames and repeats black scene cause 3. Custom WGSL
  ShaderMaterial only, wake and character style.
- Uniform contract drift: a declared uniform with a missing setter,
  or a JS list entry with a missing WGSL declaration, risks compile
  or bind failure at warmUp. The contract table above is the
  checklist. Spell trio lands whole: WGSL include, JS spread,
  addConsumers entry, same commit.
- Culling: identity quartet copied whole. Skipping it culls a world
  space tube by stale local bounds. Worm vanishes at some camera
  angles while the rest of the frame stays lit.
- Rider contact: relief or breathing lifting hide through boots at
  arc 15 m. Fade rule in the spine design covers it. Gate shot
  decides.
- Head framing: mouth near 15 m ahead, camera arm 6.2 m default.
  Head clearance reads only in the gate screenshot.
- Albedo separation: hide slot values sit far above stillsuit values
  and near dune values. wormTint is the fast global knob, slot rows
  in matAlbedo are the real fix. Constants only follow-up diff.
- Shadow absence in 7a: body receives shadow, casts none until 7b.
  Gate criteria below expect that state, so a missing cast shadow
  passes 7a and fails 7b.

## Screenshot gate criteria, 7a

Player POV in Anthony Chrome, console open. All items pass:

1. Loading finishes, title shows SANDWORM over lit dunes. Console
   shows zero WGSL errors, zero whenReady rejection, zero NaN
   warnings, zero worm reseed warnings.
2. Title wait 10 seconds, then click start. First ride frame fully
   lit. This re-tests the dt 0 guard at the gate that caused the
   black scene.
3. Spawn frame before input: sand dunes, golden ridges, hooded
   character, worm head ahead, body under feet, tail tapering into
   sand behind. Frame fully lit, footprint track still visible.
4. Rear three quarter plus side view: tube reads as one continuous
   body, ring relief visible on hide, lip and mouth slots distinct,
   hide separates from dune colour.
5. Ride straight 10 seconds: spine bends smooth, tail follows
   history, rider station holds still under feet, boots stay on
   hide through a breathing cycle.
6. Hard carve both ways: head bends with carve, tail clips dune
   crests as burrowing, zero screen smear, zero black frame, lean
   and carve readouts finite.
7. Stop and idle 5 seconds: breathing only, frame stable, HUD live.
8. Cast a spell while riding: spell light reaches the hide near the
   rider with smooth falloff.

Fail rule: any black frame, missing worm, NaN readout, console
compile error stops the slice. Revert 7a, keep prior green steps,
report console error text verbatim.

## Revert point

7a lands as its own commit after Step 4a and Step 5 gates pass.
Record the pre-7a green commit hash in the 7a commit message before
pushing. Revert target: that recorded hash, one git revert of the
7a commit restores the prior game since edited files gain lines only
and new files sit unreferenced after revert. Emergency hide without
revert: worm.setVisible(false), or removal of the single worm.update
line at anchor E, restores prior behaviour while files stay in tree.
