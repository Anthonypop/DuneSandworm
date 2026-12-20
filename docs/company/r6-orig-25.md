# R6 Orig 25: Step 7 worm body module design

Seat: original, orig-25. Read first: SNOWFLOW_NOTES.md, PROGRESS.md,
r5-13-wake.md, r5-06-worm-geometry.md, r5-07-worm-animation.md,
r5x-c01-worm-body.md. Original code reread in snowflow-reference:
src/vfx/surfWake.js, src/character/character.js, src/character/build.js,
src/shaders/lib/wake.wgsl, src/shaders/lib/charSkin.wgsl,
src/shaders/char.vertex.wgsl, src/shaders/char.fragment.wgsl,
src/shaders/registry.js, src/core/gpuUtil.js, src/main.js.
Clean tree checked: zero worm files exist yet. This note edits zero source.

## Verdict

GO, in four small slices. Body tube only. Mouth, teeth, breathing relief,
rider lift, and trench work stay for later steps. Wake gives the spine
history and GPU placement shape. Character gives the template mesh, aux
slot, custom WGSL material, depth and prepass sharing, and warmUp shape.
One mesh, one beauty material, one spine texture, one shared worm library
for beauty, shadow depth, and prepass.

## Teach-back: wake pattern

- SurfWake owns a ring of path samples. SPINE_MAX is 96, SPINE_STEP is
  0.30 m. The live head sample rewrites each frame. It freezes once travel
  reaches one step, then a fresh live sample seeds from it. History stays
  a true path record.
- Restart guard: a stale head older than 0.25 s clears count. A new run
  sweeps zero wall across the gap from the old run.
- CPU resolve decides per sample facts once: distance, age, amplitude per
  side, curl per side. The shader reads resolved numbers. Carve meaning
  lives in one place.
- Upload is one 96 by 3 RGBA float texture, nearest, clamped. Row 0 holds
  position and distance. Row 1 holds right vector and amplitudes. Row 2
  holds curls and age. Upload runs only while the mesh draws.
- Mesh is a static lattice. position holds column, row, side. Vertex WGSL
  in lib/wake.wgsl places each vertex from the spine texture. Catmull-Rom
  gives a smooth spine. Beauty, depth, and prepass call the same
  wakePoint function, so shadow and occluder match the drawn surface.
- Mesh flags: alwaysSelectAsActiveMesh true, isPickable false,
  freezeWorldMatrix, doNotSyncBoundingInfo, rendering group 1, metadata
  counts. World space placement needs this quartet.
- Material is ShaderMaterial with ShaderLanguage.WGSL. Attribute list,
  uniform list, sampler list, and WGSL declarations match by name.
  Samplers bind once at construction. Uniforms push per frame.
- warmUp lays a synthetic spine, uploads it, sets mesh visible, pushes
  uniforms, then awaits whenReady for beauty, each depth material, and
  prepass. Compile cost lands behind the loading screen. whenReady polls
  isReady and rejects after 25 s with a named label.

## Teach-back: character pattern

- build.js builds a template mesh from tables. One Builder pushes
  position, normal, uv, aux, boneIdx, boneWt together per vertex, so rows
  stay in step. aux holds material slot and baked occlusion. One fragment
  shader shades every slot. UVs use surface metres.
- Custom attributes upload with setVerticesData and explicit stride after
  VertexData applyToMesh. aux stride is 2. boneIdx and boneWt stride is 4.
- Character uploads one data texture per frame: bone matrices plus cloth
  node positions. lib/charSkin.wgsl is the shared vertex transform.
  char.vertex, charDepth.vertex, and charPrepass.vertex all call it.
  Depth reuses terrainDepth fragment. Prepass reuses prepass fragment
  with vMask 0.
- Beauty uniforms mirror wake: camera, sun, SH, cascades, fog, ambient,
  spell lights. Samplers: charTex, skyLUT, cascade0, cascade1, cascade2.
  Spell light uniforms come from SPELL_LIGHT_UNIFORMS, and main lists the
  material in spells.addConsumers.
- Frame split: figure.update poses and uploads. figure.sync pushes
  uniforms after camera move and shadow refit. Worm update slot sits
  after figure.sync and before wake.update, per r5-07. Controller, camera,
  cascades, and terrain are final there. Wake and spray still read fresh
  worm state in the same frame.
- main order: construct systems, register prepass, list spell consumers,
  then warmUp each system behind loading, then three real frames, then
  the run loop. Registry import and registerShaders run before every
  material construction.

## Step 7 design: worm body

### Spine history, wake shape with worm rules

- New class WormBody in src/worm/wormBody.js. Constructor takes scene,
  sky, shadows, controller, terrain. Same shape as SurfWake.
- History ring: HIST_MAX 160 samples, HIST_STEP 0.50 m, reach 79.5 m.
  Each sample holds x, z, odometer, facing. Live head rewrites each
  frame from controller position. Commit rule copies wake: freeze at one
  step of travel, seed fresh head from the frozen sample.
- Retire by distance only: drop samples past 55 m behind the rider.
  Wake LIFE retire stays out. A worm body persists while standing still.
- Teleport guard: head jump over 3 m in one frame reseeds history as a
  straight line behind facing. Spawn seeds the same straight line, so
  frame one draws a full body.
- Resolve on CPU each frame into a 128 by 3 RGBA float texture, nearest,
  clamped. Columns cover arc s from -15 m ahead of rider to +48.5 m
  behind, step 0.50 m. Row 0: centre x, y, z, radius. Row 1: right x, y,
  z, arc s. Row 2: up x, y, z, top offset. CPU resolve decides radius,
  frame, sink, and sway once. Shader reads resolved numbers.
- Arc s under 0 extrapolates ahead along facing with terrain height.
  Arc s at or over 0 reads history by odometer distance, with linear
  blend between samples. Head steering refinement waits for a later step.
- Radius profile table by arc: head lip 1.85 m at s -15, rider station
  1.20 m at s 0, tail 0.15 m at s 48. Centre height equals ground height
  plus top offset minus radius. Top offset is 1.6 m at head, 0 at rider,
  -0.3 m at tail. Back sits flush with ground at the rider, head rises
  ahead, tail sinks behind. Rider lift stays a Step 8 question.
- Sway: CPU lateral sine by arc and phase, envelope zero at rider,
  growing toward head and tail. Phase advances by speed times dt, with
  dt guarded as listed under Risks. CPU sway means beauty, depth, and
  prepass agree with zero extra shader terms.

### Template mesh, character shape

- Static lattice tube. 67 rings, 24 radial segments plus one seam column,
  25 verts per ring, 1675 verts, 3168 triangles. Counts go in metadata.
- position holds ring index, radial index, zero. uv holds arc over 1.35
  and radial fraction. aux holds slot and baked occlusion. wormData
  stride 4 holds arc s, ring angle, radius scale, cap flag.
- Slots: 0 hide, 1 lip on the first two rings, 2 head cap. Head cap ring
  radius scale near zero, arc pulled 0.6 m behind lip, dark occlusion.
  Tail cap ring radius scale near zero. Teeth and funnel replace the cap
  in a later slice, same slot, same material.
- One builder function pushes every attribute in one vert call, per
  build.js. Tables sit at file top. Identity quartet, rendering group 1,
  backFaceCulling false.
- lib/worm.wgsl holds wormPoint(tex, arc, angle, radiusScale). It reads
  centre, right, up, radius by arc with Catmull-Rom on centre and smooth
  blend on frame and radius, then returns centre plus ring offset.
  Normal equals right times cos angle plus up times sin angle. Beauty,
  depth, and prepass vertex shaders all include snowWorm and call
  wormPoint. One surface definition, three consumers, wake style.
- Fragment shades slots with sun, SH ambient, cascade shadow, sky LUT,
  fog, aerial, and spell lights. Includes: snowNoise, snowShading,
  snowSpellLights, snowAtmosphere, snowShadowLookup. Groove shading keys
  off fract of uv.x. Angle noise keys off wormData angle, seam safe.

### Materials and warmUp gate

- Beauty: ShaderMaterial worm, attributes position, uv, aux, wormData.
  Uniforms: viewProjection, cameraPos, sunDir, sunRadiance, shR,
  cascadeMatrices, cascadeSplits, cascadeParams, shadowTexel,
  shadowSoftness, shadowBias, fogDensity, fogHeightFalloff, fogStart,
  aerialStrength, ambientIntensity, plus SPELL_LIGHT_UNIFORMS. Samplers:
  wormTex, skyLUT, cascade0, cascade1, cascade2. Bind samplers once.
  Push uniforms per frame in update, after shadow refit by frame slot.
- Depth: per cascade material, vertex wormDepth, fragment terrainDepth,
  attributes position, uv, aux, wormData, uniform lightViewProjection,
  sampler wormTex, define WORM_CASCADE plus cascade index. Register with
  shadows.registerCaster(mesh, factory, 2).
- Prepass: vertex wormPrepass, fragment prepass, same attributes,
  uniform viewProjection, sampler wormTex, vMask 0. Register with
  depthPass.registerCaster.
- warmUp seeds straight spine, resolves, uploads texture, sets mesh
  visible, pushes uniforms, then awaits whenReady for beauty, each depth
  material, and prepass, labels worm material, wormDepth0, wormDepth1,
  worm prepass. main awaits worm.warmUp after wake.warmUp, inside the
  compiling pipelines phase. Loading screen holds until every pipeline
  compiles or the named 25 s reject fires.

## Exact proposed small diff

New files, each slice adds only its own:

- Slice 7a: src/worm/wormBody.js, src/shaders/lib/worm.wgsl,
  src/shaders/worm.vertex.wgsl, src/shaders/worm.fragment.wgsl.
  Beauty only, seeded straight spine, history follow live.
- Slice 7b: src/shaders/wormDepth.vertex.wgsl plus caster registration.
- Slice 7c: src/shaders/wormPrepass.vertex.wgsl plus prepass registration.

Edited files, exact anchors in current clean tree:

| File and line area | Old value | New value |
|---|---|---|
| src/shaders/registry.js line 22 area | import wakeLib line only | add wormLib import from ./lib/worm.wgsl?raw after it |
| src/shaders/registry.js INCLUDES, line 84 area | snowRidge: ridgeLib, | add snowWorm: wormLib, before closing brace |
| src/shaders/registry.js imports, line 54 area | wakeDepthFrag import line | add wormVert, wormFrag imports; 7b adds wormDepthVert; 7c adds wormPrepassVert |
| src/shaders/registry.js SHADERS, line 115 area | wakeDepthPixelShader: wakeDepthFrag, | add wormVertexShader: wormVert, wormPixelShader: wormFrag,; 7b adds wormDepthVertexShader; 7c adds wormPrepassVertexShader near line 130 |
| src/main.js line 27 area | import { SurfWake } line | add import { WormBody } from ./worm/wormBody.js after it |
| src/main.js lines 143 to 145 | wake construction, onChange, wake.registerPrepass | add worm construction after wake lines; 7c adds worm.registerPrepass(depthPass) |
| src/main.js lines 154 to 157 | addConsumers list ends spray.material | add worm.material to the same list |
| src/main.js line 180 area | await wake.warmUp(); | add await worm.warmUp(); on the next line |
| src/main.js lines 251 to 254 | figure.sync then wake.update | insert worm.update(dt, rig.camera.position); between them |
| src/main.js line 289 | global list with wake, spells | add worm beside wake for console checks |

Zero edits to settings, controller, camera, terrain, sky, post, spells.
Sun, exposure, and palette values stay frozen.

## Risks

- NaN dt: main feeds dt 0 under freezeTime, and warmUp calls update with
  dt 0 by design. Worm code divides by zero places: phase advance is
  speed times dt, history commit keys off travel distance, resolve keys
  off odometer. Each stays finite at dt 0. Guard anyway at update top:
  h equals dt finite and over 0, else 0. Sway phase and clock advance by
  h. Buffer rewrite and uniform push still run, so a frozen frame draws
  the current body. Controller acceleration division stays outside this
  step, with its own guard owed before title gating changes. Finite
  check on controller position and facing before history write: a bad
  sample skips the write and keeps the last good spine. NaN in the spine
  texture smears a 63 m tube across the frame, so this check is load
  bearing.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers in every new WGSL file.
  Names chosen here: wormPoint, ringOffset, spineCol, grooveAmt, hideCol.
  Grep new WGSL for the banned list before build. The patch incident in
  SNOWFLOW_NOTES is the proof this gate matters.
- Stock materials: zero StandardMaterial, zero stock lights. Custom
  ShaderMaterial with WGSL only, per safe diff rules. Scene has zero
  stock lights, so a stock material shades black or compiles late.
- warmUp: every new material joins warmUp in the same slice that adds
  it. A material missing from warmUp compiles inside a render frame and
  risks a freeze or a silent absent worm. Synthetic spine must hold real
  triangles through warmUp, wake style, so pipelines bind for real.
  Uniform list, sampler list, attribute list, and WGSL declarations get
  a name by name diff check before build. One missing name risks a
  never-ready effect and a 25 s boot stall.
- Frame flips: right and up resolve on CPU from tangent with world up
  reference. Sharp carve plus steep slope can roll the tube. Screenshot
  gate checks a hard carve. Roll damping waits unless the shot shows it.
- Head extrapolation cuts corners in a carve, since ahead arc follows
  facing in a straight line. Accept for Step 7, judge from screenshots.
- Identity quartet missing equals angle dependent vanishing. Check flags
  in code review before the gate shot.

## Screenshot gate criteria

Player POV in Anthony Chrome, each slice, console open:

- 7a: loading completes, title view shows sand, sky, character, and worm
  head ahead with body trailing behind rider. Rear three quarter and
  side views show lip, hide rings, dark head cap, tail sinking into
  sand. Ride straight 10 s, body follows path. Hard carve, body bends
  with history, zero straight line through the turn. Console clean,
  lean and carve finite. Freeze time on and off mid ride, scene holds
  and recovers.
- 7b: cast shadow on sand beside head and body, shadow shape matches
  tube, zero acne stripes at bias from character value 0.012 first try.
- 7c: post on, frame stays lit, TAA holds edges while moving, zero
  black frame, zero halo ring around body.
- Any slice fails on black frame, missing worm, console WGSL error, or
  NaN readout. Stop, revert that slice, keep earlier slices.

## Revert point

Record the green commit hash before Slice 7a starts. Each slice lands as
its own commit with its own gate. Revert equals git revert of the failed
slice commit. Fast hide for diagnosis: SNOWFLOW.worm.mesh.isVisible
false in console, scene returns to the pre-worm view with zero rebuild.
Step 2 commit 538e17a stays the last pushed green named in PROGRESS.md
until later steps record newer green hashes.
