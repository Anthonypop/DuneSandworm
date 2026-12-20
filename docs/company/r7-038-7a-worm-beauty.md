# R7-038 Step 7a worm beauty pass: revert planner note

Role: revert planner. Design only. Zero source edits in this note.
Gate state at writing: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome Dec 20 2026 19:01 HKT (sand dunes, golden
ridges, hooded character, footprint track, lit frame). Step 4a
stillsuit palette commit c0f3038 pushing, gate pending. Step 5 wake
recolour pushing, gate pending.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-05 worm body design,
r6-a-09 max shaders prep, plus current tree code read line by line:
src/vfx/surfWake.js, src/shaders/lib/wake.wgsl,
src/shaders/wake.vertex.wgsl, src/character/build.js,
src/character/character.js, src/shaders/char.fragment.wgsl,
src/shaders/registry.js, src/main.js, src/character/controller.js.
Clean tree check: src/worm does not exist yet. Zero worm identifiers
in src today. Step 7a starts from a clean additive slate.

## Teach-back: original code patterns 7a copies

### Wake spine pattern (surfWake.js, lib/wake.wgsl)

- CPU owns the spine. SurfWake keeps a ring of 96 samples
  (SPINE_MAX 96), one sample every 0.30 m of travel (SPINE_STEP),
  in preallocated Float32Array fields. Allocation per frame: none.
- Head sample rewrites each frame and freezes after moving one step.
  A fresh live sample seeds from the frozen one, so a frame with an
  unwritten head still holds a valid spine.
- Restart guard: _maybeRestart drops count to zero after a stale gap
  over 0.25 s. A new run starts a fresh spine. Old ground never gets
  a swept wall across it.
- CPU resolves hard choices once and ships numbers. _resolve decides
  carve side bias on CPU and ships resolved amplitudes. Shader code
  reads numbers and places vertices. Shader code never reinterprets
  carve.
- Spine ships as one RGBA float data texture, 96 by 3, nearest
  sampling, clamp wrap both axes. Row 0: position xyz, distance.
  Row 1: right xz, amplitude left, amplitude right. Row 2: curl
  left, curl right, age, unused.
- Mesh is a static lattice. position attribute holds column, row,
  side and carries zero geometry. Real shape comes from the texture
  in the vertex shader. wake.vertex.wgsl differences wakePoint three
  times for the normal, flips difference sign near edges, and guards
  degenerate normals with select plus max(nl, 1e-8).
- One shared lib, lib/wake.wgsl, defines the surface. Beauty, depth,
  and prepass vertex shaders call the same wakePoint function.
  Shadow shape and drawn shape stay equal by construction.
- Spine position uses Catmull-Rom through samples (wakeSpine).
  Scalars blend with smoothstep weight (wakeScalars) for a C1 field.
- Material wiring: ShaderMaterial, shaderLanguage WGSL, exact
  attributes, uniforms, samplers lists. Samplers wakeTex, skyLUT,
  cascade0 to cascade2 bind at construction. backFaceCulling false.
  renderingGroupId 1. SPELL_LIGHT_UNIFORMS spread into the list.
- _pushUniforms sources every value from sky, shadows, settings:
  sunDir, sunRadiance, shR, cascadeMatrices via bindMatrixArray,
  cascadeSplits, cascadeParams, shadowTexel, shadowSoftness 1.5,
  shadowBias 0.018, fog terms, ambientIntensity, sssStrength.
- warmUp lays a synthetic 24 sample spine, uploads the texture,
  forces mesh visible, pushes uniforms, then awaits whenReady for
  beauty, each depth material, prepass. Real triangles rasterise
  behind the loading screen. A WGSL error fails loading with a
  named label.
- Mesh identity quartet in buildLattice: alwaysSelectAsActiveMesh
  true, isPickable false, freezeWorldMatrix, doNotSyncBoundingInfo
  true. Vertex shader places every vertex. World matrix stays
  identity. CPU bounding box would lie, so culling stays off.

### Character geometry pattern (build.js, character.js)

- build.js authors geometry from tables. One Builder collects pos,
  nrm, uv, aux, boneIdx, boneWt, idx. aux stride 2 holds materialId
  plus baked occlusion. UVs use metres of surface.
- finishSkinned uploads static buffers, then custom attributes with
  setVerticesData (aux stride 2, boneIdx stride 4, boneWt stride 4).
  Same identity quartet as wake. metadata carries triangles and
  vertices for the overlay counter.
- character.js builds ShaderMaterial objects with exact lists.
  Body attributes: position, normal, uv, aux, boneIdx, boneWt.
  Uniforms include matAlbedo, matParams, screenSize, weaveDensity,
  plus the shared sun, cascade, fog, spell light block.
  backFaceCulling false, renderingGroupId 1.
- Shadow casting: shadows.registerCaster with a factory. Factory
  makes one depth material per cascade, fragment terrainDepth,
  define CHAR_CASCADE plus index. Character casts into 2 cascades.
- Prepass: registerPrepass(depthPass) builds a material with shared
  prepass fragment and calls depth.registerCaster. Fur stays out.
- Frame split: update(dt) poses and uploads. sync(cameraPos) pushes
  uniforms after camera move and cascade refit. One slot for both
  jobs leaves shadow one frame stale during fast motion.
- warmUp awaits whenReady for body, cloth, fur, depth, prepass.
- char.fragment.wgsl is the skin template: wrap diffuse, backScatter
  transmission, aniso GGX, Charlie sheen with grazing gate, SH
  ambient plus ground bounce, sky reflection, spell lights, aerial
  perspective last. Includes snowNoise, snowShading, snowSpellLights,
  snowAtmosphere. r6-a-09 verdict: reuse that skeleton for worm skin,
  slots in aux.x, baked occlusion in aux.y, shared shadow lookup.

### Boot pattern (main.js, registry.js)

- registerShaders runs before any material exists. INCLUDES map holds
  shared libs under snow-prefixed names (snowWake, snowCharSkin).
  SHADERS map holds whole shaders under Babylon names
  (wakeVertexShader, wakePixelShader, wakeDepthVertexShader,
  wakePrepassVertexShader).
- Build order: sky, shadows, depthPass, terrain, controller, figure,
  spray, contact, wake (line 143 area), spells, post, overlay.
  wake.registerPrepass at line 145.
- spells.addConsumers lines 154 to 156 lists terrain, bodyMat,
  clothMat, wake.material, spray.material. A material joins the list
  only when its fragment declares spell light uniforms.
- Warm-up order lines 173 to 189: terrain, figure, spray, wake
  (line 180), spells, sky, depthPass, post passes, then three real
  scene.render frames behind the loading screen.
- Loop: dtMs clamps at 100, dt equals dtMs over 1000, or 0 under
  freezeTime. figure.sync runs after shadows.update. wake.update
  runs after figure.sync, before spray.update.
- globalThis.SNOWFLOW at line 288 exposes engine, scene, rig,
  character, figure, contact, spray, wake, spells, overlay, terrain,
  sky, shadows, post, depthPass for console work.
- Controller fields available read-only: position, velocity, facing,
  speed, speed01, surf, lean, carve, streak01. breach01 does not
  exist. Skip it.

## Verdict: 7a scope, beauty only, one revertable commit

Step 7a ships the worm beauty pass alone: static tube geometry,
seeded straight spine texture, one custom WGSL ShaderMaterial,
registry wiring, main.js wiring, warmUp gate. Shadow casting lands
in 7b. Prepass lands in 7c. Live spine history and bend land in 7d.
Mouth glow and breathing land after bend proof.
Reason, revert planner view: beauty is the largest new WGSL surface.
Isolating it means a compile failure, a black frame, or an ugly
silhouette each map to exactly one commit. Later slices each add one
registration line plus worm-local files, so each later revert stays
small and leaves proven slices standing.

## Exact module plan

New files, all additive, zero existing file deletions:

1. src/worm/wormGeometry.js: pure tube builder, zero imports.
   Local space: mouth rim z 0, lip forward, body along minus Z.
   Length 63 m, maxRadius 2.65 m, ringPitch 1.35 m, segments 240,
   radial 28, per r6-a-05. Vertex count near 7k, triangles near 13k.
   Attributes: position (local tube coords), normal (local),
   uv (metres of surface: arc metres, circumference metres),
   aux stride 2 (materialId, baked occlusion),
   wormData stride 4 (spineT 0..1, arc metres from mouth,
   angle radians, local radius metres).
   aux.x material ids: 0 hide, 1 lip, 2 mouth, 3 teeth.
   Builder shape mirrors build.js: collect arrays, finish step
   uploads VertexData, setVerticesData for aux and wormData,
   identity quartet, metadata triangles plus vertices.
2. src/worm/worm.js: Sandworm class, shape mirrors SurfWake.
   Constructor args: scene, sky, shadows, controller, terrain.
   Owns spine arrays, data texture, mesh, beauty material,
   setEnabled(v), update(dt, cameraPos), warmUp(), dispose().
   7a spine: seeded straight behind controller facing at warmUp,
   head ahead of spawn, body trailing under and behind the rider
   start point. update pushes uniforms and runs guards. Live
   history stays dormant until 7d behind the same guard code.
3. src/shaders/lib/worm.wgsl: include name snowWorm. Functions
   wormStation, wormSpinePoint, wormSkinPoint, wormSkinNormal.
   Catmull-Rom spine read plus smoothstep scalar blend, wake style.
   Every top level name carries worm or WORM_ prefix.
4. src/shaders/worm.vertex.wgsl: beauty vertex. Reads wormData,
   places vertex from spine texture via snowWorm, differences
   wormSkinPoint for the normal with edge sign flip plus degenerate
   guard copied from wake.vertex.wgsl.
5. src/shaders/worm.fragment.wgsl: beauty fragment. Includes
   snowNoise, snowShading, snowSpellLights, snowAtmosphere.
   Char fragment skeleton with worm slots. Plate banding from arc
   metres and ringPitch, hide, lip, mouth, teeth albedo slots,
   wrap diffuse, sheen rim, SH ambient, cascade shadow lookup,
   spell lights, aerial perspective last.

Deferred files, named now so 7a names stay stable:
src/shaders/wormDepth.vertex.wgsl (7b, fragment terrainDepth),
src/shaders/wormPrepass.vertex.wgsl (7c, fragment prepass).

### Spine texture contract

96 stations, fixed arc spacing over 63 m, station 0 at head.
Texture 96 by 4 RGBA float, nearest sampling, clamp wrap.
Row 0: spine xyz, arcFromMouth metres.
Row 1: right xyz, radiusScale.
Row 2: up xyz, mouth01.
Row 3: zeros in 7a, reserved for later growth.
CPU resolves station frames and radiusScale. Shader reads numbers
and places vertices. Radius scale equals 1 at rider station and
undulation amplitude equals zero at rider station in later slices,
so the standing platform holds still.

## WGSL contract, exact lists

Beauty material, JS side in worm.js _makeMaterial:

- attributes: position, normal, uv, aux, wormData
- uniforms: viewProjection, cameraPos, wormCount, wormTime,
  sunDir, sunRadiance, shR, cascadeMatrices, cascadeSplits,
  cascadeParams, shadowTexel, shadowSoftness, shadowBias,
  fogDensity, fogHeightFalloff, fogStart, aerialStrength,
  ambientIntensity, sssStrength, plus SPELL_LIGHT_UNIFORMS spread
- samplers: wormTex, skyLUT, cascade0, cascade1, cascade2
- shaderLanguage WGSL, backFaceCulling false, renderingGroupId 1
- Sampler binds at construction: wormTex to data texture, skyLUT
  to sky.lut, cascade i to shadows.maps[i], wake style.

WGSL side declarations mirror the JS lists name by name:
attribute position vec3f, normal vec3f, uv vec2f, aux vec2f,
wormData vec4f. Uniform types copy wake and char declarations:
viewProjection mat4x4f, cameraPos vec3f, wormCount f32,
wormTime f32, sunDir vec3f, sunRadiance vec3f, shR array vec4f 9,
cascadeMatrices array mat4x4f 3, cascadeSplits vec4f,
cascadeParams array vec4f 3, shadow terms f32, fog terms f32,
ambientIntensity f32, sssStrength f32. Sampler pairs wormTex plus
wormTexSampler, skyLUT plus skyLUTSampler, cascade0..2 plus
matching Sampler names, Babylon dialect style from wake.vertex.wgsl
and char.fragment.wgsl.
Varyings: vWorld vec3f, vNormal vec3f, vUV vec2f, vAux vec2f,
vArc f32, vViewDist f32.
Spell lights rule: fragment include snowSpellLights, JS list spread
SPELL_LIGHT_UNIFORMS, and main.js addConsumers entry land in the
same commit. All three parts land together or none land.
Three-place grep before commit: WGSL declaration, JS list entry,
setter in _pushUniforms. A declared uniform with zero setter risks
bind failure. A missing uniform arrives as 0 and shades wrong in
silence.
Reserved WGSL words banned as identifiers: patch, filter, pass,
sample, type, match, move, final, common, varying outside Babylon
dialect. Worm vocabulary traps: sand patch, spine sample, filter
pass. Safe names: patchTone, station, smoothSweep. Grep new WGSL
against the banned list pre-commit. Build success proves nothing.
WGSL compiles at runtime in Babylon.

## warmUp plan

worm.warmUp mirrors SurfWake.warmUp exactly:
seed straight spine from controller position plus facing, upload
data texture, force mesh visible, push uniforms, then
await whenReady(this.material, "worm material", [this.mesh, false]).
7b adds depth materials to the same await list. 7c adds prepass.
Main.js call site: after await wake.warmUp() line 180, before
spells.warmUp. Compile error then fails loading with the worm label
behind the loading screen, ahead of any player frame.

## NaN spine history guard, exact rules

Root cause memory: dt 0 into division made NaN lean, NaN carve,
NaN camera roll, black canvas, live HUD. Worm spine is a larger
NaN amplifier: one NaN station sweeps NaN clip positions across a
63 m tube. Guard layers, all inside worm.js:

1. dt guard, first line of update: dtSafe equals clamp of dt into
   0 to 0.1. Clock advances by dtSafe only. Integration steps run
   only when dtSafe over 0. Division uses dtSafe with a floor of
   0.0001, or division gets skipped for that frame. Raw dt never
   reaches a divisor or a damp call. Title gate frames and
   freezeTime frames push uniforms and hold the spine still.
2. Input finite check: controller position, velocity, facing, lean,
   carve each pass Number.isFinite before any spine write. A failed
   check holds the last good spine, skips upload, keeps uniforms
   pushing. Frame stays lit on last good geometry.
3. Seed guard: seedSpine validates anchor plus facing finite, then
   writes all 96 stations straight behind facing with finite frames.
   Spawn, warmUp, and teleport reseed share this one path.
4. Teleport guard: rider jump over 10 m from last anchor reseeds
   history straight behind facing. History never sweeps across the
   jump gap. Wake _maybeRestart stale rule carries over in 7d:
   gap over 0.25 s drops history count and reseeds.
5. Upload gate: before dataTex.update, scan station xyz plus frame
   vectors for finite values. Dev builds assert and log the station
   index. Release builds skip the upload and keep last good texture
   on GPU. NaN values never reach the texture.
6. Shader side guard: wormSkinNormal copies wake degenerate guard,
   select up vector when length near zero, divide by max(nl, 1e-8).
   Spine parameter clamps into 0..1 before textureLoad indexing.
   Station index clamps into 0..95.

## Exact proposed diff for 7a

Existing files touched: two. Lines deleted: zero. Settings changes:
zero. Controller, figure, terrain, sky, post: untouched.

File 1 src/shaders/registry.js, import area near wakeLib import.
Added lines:

```js
import wormLib from "./lib/worm.wgsl?raw";
import wormVert from "./worm.vertex.wgsl?raw";
import wormFrag from "./worm.fragment.wgsl?raw";
```

File 1 registry.js INCLUDES map, after snowWake entry.
Added line: `snowWorm: wormLib,`

File 1 registry.js SHADERS map, after wake entries.
Added lines:

```js
wormVertexShader: wormVert,
wormPixelShader: wormFrag,
```

File 2 src/main.js import area near SurfWake import.
Added line: `import { Sandworm } from "./worm/worm.js";`

File 2 main.js after wake build block, near line 145.
Added line:

```js
const worm = new Sandworm(scene, sky, shadows, character, terrain);
```

File 2 main.js addConsumers lines 154 to 156.
Old value: `wake.material, spray.material`
New value: `wake.material, spray.material, worm.material`

File 2 main.js after line 180 await wake.warmUp().
Added line: `await worm.warmUp();`

File 2 main.js loop after figure.sync, before wake.update.
Added line: `worm.update(dt, rig.camera.position);`

File 2 main.js globalThis.SNOWFLOW line 288 object.
Added token: `worm,` in the exposed list. Console kill switch:
SNOWFLOW.worm.setEnabled(false) hides the mesh in one call.

New files added: the five files in the module plan.
Commit message carries the revert target hash, recorded in
PROGRESS.md in the same push.

## Slice ladder after 7a, each own commit, own gate

- 7b shadow casting: registerCaster in worm constructor, 2 cascades,
  wormDepth vertex, fragment terrainDepth, define WORM_CASCADE plus
  index, bias start 0.018, softness 1.5, warmUp await grows.
- 7c prepass: registerPrepass method plus one main.js line after
  worm construction, wormPrepass vertex, shared prepass fragment.
  Lands alone: NaN or near zero vViewZ over large screen area can
  black the post chain while beauty stays fine.
- 7d live spine history: ring commit every 0.6 m, head integration
  from facing bent by carve plus lean, tail follows history and
  sinks below sand, guards from this note already in place.
- 7e mouth glow plus breathing, after bend proof at gate.

## Risks

- NaN spine: covered by six guard layers above. Residual risk sits
  in terrain.heightAt returning NaN off play area. Seed plus upload
  gate catch it before GPU upload.
- Reserved WGSL words: banned list plus worm prefix rule plus grep.
  Original terrain material died on a variable named patch. Worm
  vocabulary invites the same trap three times over.
- warmUp skip: a material outside whenReady compiles inside render
  frames and hides errors until first ride frame. 7a beauty joins
  warmUp in the same commit as the material. Later slices grow the
  await list in their own commits.
- Stock materials: zero StandardMaterial in worm module. Scene has
  zero stock lights. Custom WGSL ShaderMaterial only, character and
  wake style. Stock first compile inside render frames repeats
  black scene cause 3 from SNOWFLOW_NOTES.md.
- Uniform contract drift: three-place grep each slice. Spell light
  trio lands together.
- Culling: identity quartet on mesh. Skip it and Babylon culls a
  world space tube by stale local bounds. Worm vanishes at some
  camera angles while shadow stays.
- Head framing: mouth near 15 m ahead, raised with speed in 7d.
  Camera distance 6.2 m default. Gate screenshot decides clearance.
- Cost: worm skin estimate 3 to 8 percent frame share at 1080p ultra
  when worm fills frame, PCSS taps plus spell loop plus coverage,
  per r6-a-09. Measure on Anthony Chrome with stats.gpuMs.
- Palette stacking: warm sand, warm sky, warm hide push red together.
  Hide albedo starts desaturated grey-brown. Judge from gate shot.

## Screenshot gate criteria, player POV in Anthony Chrome

Console open. All items pass before 7b starts:

1. Loading finishes. Console shows zero WGSL errors, zero whenReady
   rejection, zero NaN warnings. Boot phase text completes.
2. Spawn frame before input: sand dunes, golden ridges, sky, hooded
   character, worm head ahead, body trailing, plate banding reads
   at distance, hide shadow side holds detail. Frame fully lit.
3. Click plus W downhill 10 seconds: character advances, footprint
   track visible, camera follows, worm stays placed, zero black
   frame, zero screen smear.
4. Title wait 10 seconds, then start: first ride frame lit. This
   re-tests the dt 0 guard at the gate that caused the black scene.
5. Idle 5 seconds at spawn: frame stable, HUD live, rim light soft
   on silhouette, mouth slot reads darker than hide.
6. Console kill switch check: SNOWFLOW.worm.setEnabled(false) hides
   worm, frame stays lit, setEnabled(true) restores it. Revert
   ladder level 1 proven live before anyone needs it.

## Revert point and revert ladder

Proven green today: Step 2b commit cbfb94a plus Step 3 commit
86ed9a8 plus Step 3b commit d9bf293, gate PASSED Dec 20 2026
19:01 HKT. Step 4a commit c0f3038 and Step 5 wake recolour sit
ahead of 7a in the queue with gates pending. 7a lands only after
the last pre-worm gate passes. That last green hash gets written
into PROGRESS.md and into the 7a commit message before push.
Local tree note: git log shows Init 5450397 plus uncommitted step
files, so confirm the pushed hash at land time, r6-a-09 style.

Revert ladder, smallest first:

- Level 1, live hide: SNOWFLOW.worm.setEnabled(false) in console.
  Zero code change. Frame proves worm ownership of any fault.
- Level 2, wiring revert: revert main.js plus registry.js hunks
  only. Worm files stay on disk orphaned and inert. Scene returns
  to pre-worm behaviour in one small commit.
- Level 3, full revert: git revert the 7a commit. Additive files
  leave with it. Earlier steps stand untouched, since 7a deleted
  zero lines and changed zero settings.
- Later slices revert one at a time, newest first. A black frame at
  7c maps to prepass. A missing shadow at 7b maps to depth factory.
  Beauty proven at 7a never gets reverted for a later slice fault.
- Any break report carries console error text verbatim, gate frame
  description, and the level reached on the ladder.
