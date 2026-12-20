# R7-037 Step 7a worm beauty pass: screenshot gate design

Employee r7-037, role screenshot gate designer. Design only. Zero source edits.
Sources read first: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-05.md, r6-c-05.md,
plus original code in this tree: src/vfx/surfWake.js, src/shaders/lib/wake.wgsl,
src/shaders/wake.vertex.wgsl, src/character/build.js, src/character/character.js,
src/shaders/registry.js, src/main.js.
Gate state at design time: Step 2b palette trim plus Step 3 UI reskin PASSED in
Anthony Chrome, sand dunes, golden ridges, hooded character, footprint track,
no black scene. Step 4a stillsuit palette pushing now, commit c0f3038 per
PROGRESS.md. Step 5 wake trench recolour pushing, gate pending.

## Verdict

Approve Step 7a as a beauty pass only slice: one tube mesh, one custom WGSL
ShaderMaterial, CPU spine history, CPU bend, warmUp behind the loading screen.
Shadow casting, prepass, spell light wiring, mouth funnel, teeth, undulation
and riding lift each wait for a later slice with a separate gate. One visible
change per gate keeps fault attribution clean: a black or broken frame at 7a
convicts the beauty material, the tube geometry, or the spine seed, and the
reviewer never has to guess across four new pipelines at once.

Naming note: r6-c-05 called the pure geometry modules 7a and the beauty pass
7b. r6-a-05 called the static beauty tube Slice A. This note follows the
round 7 task name: 7a equals first visible beauty tube, geometry modules
included in the same commit, since a screenshot gate needs pixels. The pure
module checks from r6-c-05 ride inside 7a as a pre-gate script run.

## Teach-back: original code patterns the worm copies

### Wake spine history, src/vfx/surfWake.js plus src/shaders/lib/wake.wgsl

- Constants at surfWake.js lines 43 to 57: SPINE_MAX 96, SPINE_STEP 0.30 m.
  Capacity, texture width and lattice size all derive from these constants.
  SNOWFLOW_NOTES.md freezes this coupling: wake spine constants derive texture
  and lattice sizes.
- Ring storage at lines 98 to 131: parallel preallocated Float32Array channels
  for position, right vector, travel, laid time, strength and carve, plus a
  96 by 3 RGBA float texture buffer. Zero per frame allocation.
- update(dt, cameraPos) at line 270: the live head sample rewrites each active
  frame, freezes after 0.30 m of travel, and a fresh live sample seeds from
  the frozen one. The spine records the path taken. It never resamples it.
- _maybeRestart() at line 310: a stale gap above 0.25 s clears the count, so a
  new run never sweeps a wall across ground the player never crossed.
- CPU resolves hard choices once and ships numbers. lib/wake.wgsl reads numbers
  and places vertices through wakePoint. The shader never reinterprets carve.
  wakeSpine uses Catmull-Rom and wakeScalars uses a smoothstep blend, so the
  differenced normal stays smooth at sample pitch.
- One shared lib defines the surface for beauty, depth and prepass vertex
  shaders. Shadow shape and drawn shape stay equal by construction.
- warmUp() at line 660: _syntheticSpine() lays a straight 24 sample spine,
  uploads the texture, forces the mesh visible, pushes uniforms, then awaits
  whenReady for beauty, depth and prepass materials with named labels. Real
  triangles rasterise behind the loading screen. A WGSL error fails loading
  with a name, away from play frames.
- buildLattice() at line 710 plus lines 742 to 753: identity quartet on the
  mesh, alwaysSelectAsActiveMesh true, isPickable false, freezeWorldMatrix,
  doNotSyncBoundingInfo true, renderingGroupId 1, counts in mesh.metadata.
  The vertex shader places every vertex in world space, the world matrix stays
  identity, and CPU bounds would lie, so culling stays off.

### Character geometry and materials, build.js plus character.js

- One Builder at build.js line 48 accumulates pos, nrm, uv, aux, boneIdx,
  boneWt and idx. One vert() call pushes every attribute for one vertex, so
  attribute rows stay in step. Tables in, geometry out.
- aux carries material id and baked occlusion. One fragment shader shades
  every slot. Slots never split a mesh. UVs carry metres of surface, so
  shader scales stay physical.
- finishSkinned() at build.js line 664 is the upload contract: VertexData for
  position, normal, uv and indices, then setVerticesData for custom attributes
  with explicit stride, then the identity quartet, then counts in metadata.
- character.js builds ShaderMaterial objects with shaderLanguage WGSL plus
  exact attributes, uniforms and samplers lists. Lists must match WGSL
  declarations name by name. Samplers skyLUT and cascade0 to cascade2 bind
  once at construction. backFaceCulling false. renderingGroupId 1.
- Shadow casting registers per cascade with a factory, 2 cascades. Prepass
  registration is a separate call from main. Both arrive in later worm slices.
- Frame split: update(dt) poses and uploads early, sync(cameraPos) pushes
  uniforms after camera move and cascade refit. One slot for both jobs leaves
  shadow uniforms one frame stale during fast motion.
- warmUp() at character.js line 493 awaits whenReady for body, cloth, fur,
  every depth material and every prepass material, each with its mesh.

### Boot order, src/main.js plus src/shaders/registry.js

- registerShaders() runs at main.js line 84, ahead of every material.
  registry.js maps whole shaders to nameVertexShader and namePixelShader
  entries in SHADERS, libraries to include names in INCLUDES, snowWake at
  line 79, wake entries at lines 112 to 130.
- Build order anchors: wake constructed line 143, wake.registerPrepass line
  145, spells.addConsumers lines 154 to 156 listing terrain, bodyMat,
  clothMat, wake.material and spray.material. A material joins that list only
  when its fragment declares spell light uniforms.
- Warm-up order anchors: terrain line 173, figure lines 176 to 177, spray
  lines 178 to 179, wake line 180, spells line 181, depthPass line 185, then
  three real scene.render frames behind the loading screen.
- Frame order anchors: figure.sync line 251, wake.update line 254, spray,
  render. Controller, camera, cascades and terrain hold final frame values at
  the slot between figure.sync and wake.update.
- dt hazard, SNOWFLOW_NOTES.md root cause 1: dt 0 fed into controller division
  made lean and carve NaN, camera roll inherited NaN, the view matrix went
  NaN, every vertex projected to NaN, HUD stayed live over a black canvas.
  The NaN guard commit 4ebf2bc now stops the controller stepping with dt 0.
  Worm code still treats dt 0 as a legal input, since freezeTime and warm-up
  calls hand dt 0 to update functions by design, figure.update(0) included.

## Exact module plan for Step 7a

New files, all additive. Geometry numbers follow r6-c-05, the tighter of the
two r6 worm designs, with the CPU bend choice kept for 7a: depth and prepass
slices later read the same world position buffer, so all passes draw one
surface by construction, and finite value checks run on CPU before upload.

- src/worm/wormGeometry.js: pure tube builder, zero scene imports.
  Export buildWormBodyGeometry(). Stations: 59 rings, d from +15 m ahead of
  the rider to -48 m behind, spacing 0.75 m ahead, 0.9 m to -18, 1.4 m to
  -32, 2 m to tail. Radial: 24 segments plus one duplicated seam column,
  25 verts per ring, seam at the right flank. Radius keys, linear between
  keys, rider ring pinned: d +15 radius 1.85, d +10 radius 1.70, d +5 radius
  1.45, d 0 radius 1.20, d -8 radius 1.60, d -20 radius 1.45, d -35 radius
  0.95, d -48 radius 0.35. Head cap centre recessed 0.6 m behind the lip
  ring, slot 2, baked occlusion 0.10. Tail cap centre 0.25 m past the last
  ring, slot 0. Slots in aux.x: 0 hide, 1 lip on the first two rings, 2 mouth
  cap. aux.y carries baked occlusion, groove base 0.80. Attributes per vertex
  in one vert() style push: template position local offset, uv as arc over
  1.35 and j over 24 minus 0.25, aux stride 2, wormData stride 4 holding
  spineT as arc over 63, arc metres, angle, base radius. CPU side arrays:
  stationIndex per vertex, station table. Counts: 59 times 25 plus 2 caps
  equals 1,477 verts. Triangles: 58 times 24 times 2 plus 48 cap fans equals
  2,832. Normals: area weighted smooth pass over the straight template, seam
  pair normals welded, rotated by the spine frame each frame.
- src/worm/pathHistory.js: pure ring history, zero scene imports. Capacity
  192 samples, step 0.60 m, reach about 115 m against a 48 m tail need.
  Channels x, z, odometer in parallel preallocated arrays. API: seed(x, z,
  facingX, facingZ), advance(x, z), sampleBehind(distance, out), reseed on a
  jump above 10 m in one frame. Y resolves at station sample time from
  terrain.heightAt plus a lift profile, so history stores the ground path.
- src/worm/worm.js: WormBody class, shape mirrors SurfWake. Constructor
  takes scene, sky, shadows, character, terrain. Builds the mesh with the
  identity quartet, renderingGroupId 1, isPickable false, counts in
  mesh.metadata. Dynamic position and normal buffers, updatable true.
  Methods: seed(), update(dt, cameraPos), warmUp(), setVisible(v), dispose().
  update resolves stations, bends verts on CPU in one zero allocation loop,
  uploads position and normal buffers, pushes uniforms. Station resolve:
  tail stations sample history by odometer distance behind the rider with a
  linear lerp between bracketing samples and straight extension past the
  oldest sample. Ahead stations integrate forward from facing, straight in
  7a. Frames per station: tangent from neighbour stations, right from cross
  of up and tangent with last good right as fallback when length nears zero,
  up from cross of tangent and right. Rider ring radius scale stays exactly
  1 and undulation stays zero in 7a, so the standing platform holds still.
- src/shaders/worm.vertex.wgsl and src/shaders/worm.fragment.wgsl: beauty
  pass only. Fragment shades slots 0, 1 and 2, ring grooves from uv.x,
  hide colour in the sand family with a darker value than terrain so the
  tube reads against dunes, lip slot lighter, mouth cap near black. Includes
  snowNoise, snowShading, snowAtmosphere and snowShadowLookup, the same set
  char.fragment uses, so sun, sky bounce and aerial inscatter match the
  scene. Zero spell light uniforms in 7a, so addConsumers stays untouched.

Held out of 7a, named so scope holds: wormDepth and wormPrepass shaders,
shadow registerCaster call, registerPrepass call, spell light consumer entry,
lib/worm.wgsl GPU spine texture, mouth funnel, teeth, oval section, carve
bend for head stations, undulation, breathing, relief displacement, riding
lift, trench brush writes, settings entries, HUD changes.

## WGSL contract for Step 7a

One material, one vertex shader, one fragment shader. JS lists, WGSL
declarations and uniform setters agree name by name, checked in both
directions at review. A declared uniform with no setter risks a bind failure.
A JS list entry with no WGSL declaration risks the same.

Vertex shader worm.vertex.wgsl:
- attributes: position vec3f, normal vec3f, uv vec2f, aux vec2f,
  wormData vec4f.
- uniforms: viewProjection mat4x4f, cameraPos vec3f.
- varyings: vWorld vec3f, vNormal vec3f, vUV vec2f, vAux vec2f,
  vWorm vec4f, vViewDist f32.
- position attribute already holds world space after the CPU bend, so the
  vertex shader passes position through and writes clip position from
  viewProjection. Normal passes through with a length guard:
  select up when length falls under 1e-7, wake.vertex.wgsl style.

Fragment shader worm.fragment.wgsl:
- uniforms: cameraPos vec3f, sunDir vec3f, sunRadiance vec3f, shR vec4f
  array form matching char.fragment, cascadeMatrices, cascadeSplits,
  cascadeParams, shadowTexel f32, shadowSoftness f32, shadowBias f32,
  fogDensity f32, fogHeightFalloff f32, fogStart f32, aerialStrength f32,
  ambientIntensity f32, sssStrength f32, wormTime f32. Exact types copy
  char.fragment declarations character for character at build time.
- samplers: skyLUT, cascade0, cascade1, cascade2, bound once at construction,
  character pattern.
- Values copy the wake and character push: shadowSoftness 1.5, shadowBias
  0.018, fog and ambient from settings S, sun and SH from sky, cascades from
  the shadow system through bindMatrixArray. Sun azimuth 118, elevation 13.0,
  intensity 4.2 and exposure 0.105 stay frozen per SNOWFLOW_NOTES.md.
- wormTime advances by dt addition only. Phase terms stay out of 7a, so the
  clock alone is safe at dt 0.

Material wiring in worm.js:
- ShaderMaterial name worm, vertexShader worm, fragmentShader worm,
  shaderLanguage WGSL, attributes list position, normal, uv, aux, wormData,
  uniforms and samplers lists exactly as above.
- backFaceCulling false, so the recessed mouth cap and any inside view of
  the lip ring still rasterise. renderingGroupId 1 on the mesh.

Registry wiring in src/shaders/registry.js:
- Imports near line 51 wake imports: wormVert from ./worm.vertex.wgsl?raw,
  wormFrag from ./worm.fragment.wgsl?raw.
- SHADERS entries near line 112 wake entries: wormVertexShader wormVert,
  wormPixelShader wormFrag.
- INCLUDES stays untouched in 7a. No lib file, no include name to collide.

## NaN spine history guard

Design rule: worm code contains zero division by dt, zero damp calls, zero
damped fields. History advance keys on travel distance. Station resolve keys
on odometer. The clock adds dt. A dt 0 frame rewrites buffers from current
state, pushes uniforms, advances nothing. Warm-up calls worm.update(0, ...)
on purpose, same shape as figure.update(0) in main.js.

Guards at history entry, checked before any sample commits:
- Input finite check: controller position x and z, facing x and z, and the
  per frame position delta each pass Number.isFinite. A failed check skips
  advance for that frame, keeps the last good history, logs once per run.
  NaN never enters the ring, since a NaN sample poisons every station that
  lerps across it and clamp plus damp style helpers pass NaN through forever.
- Facing length check: facing length under 1e-6 keeps the last good facing.
  Normalising a near zero vector is the classic NaN seed.
- Jump check: delta length above 10 m in one frame reseeds history straight
  behind facing, spawn and warm-up seed path shared. Teleport, respawn and
  shot mode entry all land here.
- Station finite check in development builds: every resolved station point
  passes Number.isFinite before the bend loop. Failure reseeds history and
  logs once. Cost stays tiny against a NaN tube with culling disabled
  smearing triangles across the camera.
- Frame fallback in the bend loop: tangent length near zero reuses last good
  right vector, normal length near zero falls back to up, matching the
  wake.vertex.wgsl degenerate guard.
- History retirement: age retirement stays out. Tail length is fixed body
  length. Wake age retirement belongs to collapsing walls. The restart guard
  here is the jump reseed plus the finite entry checks.

## warmUp plan

- main.js warm-up block, after line 180 await wake.warmUp(), added lines:
  worm.seed() from controller spawn position and facing, then
  worm.update(0, rig.camera.position), then await worm.warmUp().
- WormBody.warmUp(): seed history straight behind facing for the full 48 m
  tail, run one update(0, cameraPos) so buffers hold real world positions,
  force mesh visible, push uniforms, then await whenReady(this.material,
  "worm beauty material", [this.mesh, false]). Wake synthetic spine shape,
  adapted to a seeded full length body.
- whenReady rejects after 25 s with the label in the message, gpuUtil.js
  pattern. A WGSL compile error or a missing registry entry stalls at the
  loading screen with a named label. The player never meets the error on a
  play frame, and the gate screenshot of a stuck loading screen plus console
  text convicts 7a wiring directly.
- Later slices extend the same warmUp with depth and prepass whenReady calls.
  7a warms the beauty pipeline only, matching the one pipeline it ships.

## Exact proposed diff for Step 7a

Existing files touched: two. Lines deleted: zero. Settings changes: zero.
Palette literals in existing shaders: zero. Sun and exposure: frozen.

| File | Line area | Old value | New value |
| --- | --- | --- | --- |
| src/worm/wormGeometry.js | new file | absent | buildWormBodyGeometry per module plan, counts 1,477 verts and 2,832 triangles |
| src/worm/pathHistory.js | new file | absent | Ring history, capacity 192, step 0.60, seed, advance, sampleBehind, jump reseed above 10 m, finite entry checks |
| src/worm/worm.js | new file | absent | WormBody class, beauty material, CPU bend, uniform push, seed, update, warmUp, setVisible, dispose |
| src/shaders/worm.vertex.wgsl | new file | absent | Contract above, attributes position, normal, uv, aux, wormData |
| src/shaders/worm.fragment.wgsl | new file | absent | Slot shading 0, 1, 2, includes snowNoise, snowShading, snowAtmosphere, snowShadowLookup |
| src/shaders/registry.js | imports near line 51 | wake imports only | Add wormVert and wormFrag imports |
| src/shaders/registry.js | SHADERS near line 112 | wake entries only | Add wormVertexShader and wormPixelShader entries |
| src/main.js | imports near line 27 | SurfWake import only | Add WormBody import from ./worm/worm.js |
| src/main.js | construction after line 145 | wake.registerPrepass(depthPass) ends wake block | Add const worm equals new WormBody(scene, sky, shadows, character, terrain) |
| src/main.js | warm-up after line 180 | await wake.warmUp() | Add worm.seed(), worm.update(0, rig.camera.position), await worm.warmUp() |
| src/main.js | frame loop lines 251 to 254 | figure.sync then wake.update | Insert worm.update(dt, rig.camera.position) between those lines |
| node check script outside src/ | new file, run by hand | absent | Asserts counts, finite attributes, max index 1,476, unit normals within 1e-4, seam pairs equal, rider radius exactly 1.2, history sample at 48 m finite after seed, NaN input rejected by advance |

Frame loop slot reasoning: worm.update sits after figure.sync, so cascade
matrices hold final frame values for the uniform push, and ahead of
wake.update, so wake and spray keep their proven order. addConsumers lines
154 to 156 stay untouched, since the worm fragment declares zero spell light
uniforms in 7a. registerPrepass stays uncalled for the worm in 7a.

Pre-gate checks before the screenshot session:
1. Node check script output pasted in the gate report, all asserts green.
2. Grep new WGSL against the reserved word list, zero hits as identifiers.
3. Grep src/worm for StandardMaterial, zero hits.
4. Grep worm code for division by dt and damp calls, zero hits.
5. Uniform contract table checked both directions, JS list against WGSL
   declarations against setters.
6. Build passes. Build success alone proves nothing about WGSL, since Babylon
   compiles WGSL at runtime. The screenshot decides.

## Risks

- NaN spine: covered by the guard section. Residual risk sits in terrain
  heightAt returning a non-finite value at extreme coordinates, so the
  station finite check covers resolved Y as well as history x and z.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common, varying outside Babylon dialect, per SNOWFLOW_NOTES.md root
  cause 2, a variable named patch broke terrain compile and warmUp rejected.
  Worm vocabulary traps: sand patch, spine sample, filter pass, ring type.
  Safe names fixed in this design: ringT, arcM, slotId, hideCol, lipCol,
  capCol, station, smoothSweep. Prefix top level WGSL names with worm or
  WORM_. Near names still need the runtime compile check at warmUp.
- Stock materials: zero StandardMaterial in the worm module. The scene holds
  zero stock lights, and a stock material first compiling inside render
  frames repeats black scene cause 3. Custom WGSL ShaderMaterial only.
- warmUp skip: a beauty pipeline outside warmUp hides its compile error until
  the first ride frame and adds a compile hitch there. The warmUp plan keeps
  the error at the loading screen with a label.
- Uniform contract drift: the wormTime style incident from r5-06. The
  both-directions check in pre-gate step 5 owns this risk.
- Culling: identity quartet skipped means Babylon culls a world space tube by
  stale local bounds. The worm vanishes at some camera angles. Review checks
  all four lines plus renderingGroupId 1 before the gate.
- Dynamic buffers: position and normal upload each frame departs from the
  original static buffer pattern. Upload size is 1,477 verts, small. Gate 7a
  proves the path on a real GPU. Reserve fallback: GPU spine texture on the
  wake lattice pattern, r6-a-05 shape.
- Neck kink: head stations follow facing, tail stations follow history. A
  fast carve change can kink at the rider ring. Gate shots 4 and 5 judge it.
- Corner cutting: commit keys on chord distance, odometer keys on travel, so
  a station at distance s sits slightly far around a bend. Step 0.60 m keeps
  the error small. Gate shot 4 judges tail tracking.
- Head framing: mouth near 15 m ahead, camera distance 6.2 m default. The
  head can crowd the frame top at cruise pitch. Gate shot 3 decides.
- Head cap read: the recessed cap reads as a dark disc in close side view.
  Accepted for 7a, named in the gate report, replaced by the funnel slice.
- No cast shadow in 7a: the tube receives cascade shadow and terrain shadow
  falls across it, while the tube casts nothing until the shadow slice. The
  gate report names this as expected, so a missing cast shadow never reads
  as a 7a failure, and a present one would mean scope leaked.
- Dirty local tree: this checkout shows one Init commit and many modified
  files, while PROGRESS.md cites pushed commits cbfb94a, 86ed9a8 and c0f3038.
  The CEO records the exact green commit hash in the gate report before 7a
  lands, so the revert target is a hash, never a memory.

## Screenshot gate criteria

Player POV in Anthony Chrome, real play framing, console open beside the
canvas. Build success and HUD state count for zero. Screenshots decide, per
SNOWFLOW_NOTES.md safe diff rules. Capture protocol: same spawn, same window
size as the Step 2b plus Step 3 gate shot, one screenshot per numbered item,
file names step7a-01 through step7a-08, console text copied verbatim into
the gate report. Any single fail stops the slice. Later slices wait.

1. Loading exit, zero input: loading finishes, first play frame fully lit,
   sand dunes and golden ridges match the Step 2b plus Step 3 gate shot,
   hooded character centre frame, worm head ahead of the rider, body under
   the feet, tail tapering behind. Black canvas fails. Stuck loading screen
   fails, with the whenReady label quoted from console.
2. Console at spawn: zero WGSL compile errors, zero whenReady rejection,
   zero NaN guard log lines, zero Babylon warnings naming worm. Any line
   naming worm fails the gate until explained in the report.
3. Straight ride, W held 10 seconds at cruise: tube follows the path, tail
   tracks the centre line, rings read as segments, lip slot lighter than
   hide, mouth cap dark, seam line invisible along the flank, footprint
   track still visible beside the body, head clear of the frame top.
4. Hard carve left, then hard carve right: tail bends through history, neck
   at the rider ring holds smooth with no visible kink, head stays ahead,
   camera roll finite, zero screen smear, zero black frame, zero triangle
   spikes across the camera.
5. Stop, idle 5 seconds, turn, ride again: tube holds shape at standstill,
   restart lays a fresh history with zero wall sweeping across the field and
   zero knot at the stop point. This shot re-tests the restart guard.
6. Title wait retest: reload, wait 10 seconds on the title screen, then
   start. First ride frame lit, worm present, console clean. This re-tests
   the dt 0 path at the exact gate that caused the black scene.
7. Close flank check: ride slowly past a dune crest so the tube crosses the
   shadow boundary. Hide shading steps with terrain shadow, ring grooves
   stay readable in sun, shadowed side keeps warm bounce colour with no
   blue-grey teal cast beyond the Step 2 watch items, no acne stripes.
8. Expected absence check: no cast shadow from the tube on the sand, no
   mouth glow, no undulation. Report confirms each absence as scoped, so
   the shadow slice gate later has a clean before picture.

Pass bar: all eight items pass in one session on the pushed build. A watch
item list may carry cosmetic notes, hint text style, while any black frame,
NaN line, WGSL error, kink, seam split or vanishing tube is a hard fail.

## Revert point

- Proven green today: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8,
  screenshot gate PASSED in Anthony Chrome per PROGRESS.md. Step 4a commit
  c0f3038 and Step 5 wake recolour push ahead of Step 7, each with a gate.
- Step 7a lands as one commit after the Step 4a and Step 5 gates pass. The
  gate report records the exact parent hash before landing. Revert target
  for a failed 7a is that parent hash, one revert, earlier steps untouched.
- Fast kill switch inside 7a: worm.setVisible(false) plus removal of the
  single worm.update line in main.js restores green base behaviour while the
  geometry code stays parked for diagnosis.
- Fail action: stop at 7a, revert the 7a commit only, report screenshot plus
  console text verbatim, keep shadow and prepass slices unstarted.
