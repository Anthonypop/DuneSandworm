# R4-01 Main Orchestration: src/main.js boot half

Employee 1, round 4 SANDWORM. Roster source: COMPANY.md round 4 table, row 1.
Owned diff: none until green. This report maps boot order and warm-up only.
Gate: step 1 screenshot in Anthony Chrome showing the snow scene rendering
and the character moving. Revert point: 25e6800.
Status at writing: screenshot gate still waiting on parent Chrome. No code
edits made for this report.

Provenance check: local HEAD is 5450397 (the pristine Snow Flow clone) with
the step 1 edits to README.md, index.html, package.json and package-lock.json
present as working tree changes, plus COMPANY.md untracked. src/main.js is
byte identical to HEAD (sha256 7a8220127817c00fa02fe5fbc69ce2a35b93607dda359c9068ad76f6cc14a147),
so the boot half read here is the untouched original. The pushed step 1
commit 25e6800 lives on the remote per COMPANY.md.

Scope boundary: lines 1 to 202 are boot and warm-up. Lines 203 to 283 are
the frame loop, owned by Employee 2. Lines 285 to 298 are boot completion
and the boot() invocation, so they belong to this report as the seam where
boot hands over to the loop.

## Section map, in execution order

### 1. Header and imports, lines 1 to 36

- Lines 1 to 6 state the design rule: WebGPU only, no WebGL path, no
  feature-detect branches. Missing adapter means one failure message and a
  stop.
- Lines 8 to 14 import Babylon pieces by deep path: WebGPUEngine, Scene,
  Vector3, Color3, Color4. Line 12 is a side-effect import that installs
  captureGPUFrameTime and getGPUFrameTimeCounter on the engine prototype;
  the overlay GPU row depends on it.
- Lines 16 to 36 import every local system: shader registry, settings (S and
  onChange), perf helpers, input, CameraRig, CharacterController, Character,
  SnowContact, SprayField, SurfWake, SpellSystem, Overlay, Sky, ShadowSystem,
  Terrain, DepthPass, PostChain, whenReady from gpuUtil, and the loading
  module as a namespace.
- All imports are static, so every module evaluates before boot() runs at
  line 295. An import failure never reaches the boot catch handler and never
  paints the loading failure UI.

### 2. Module scratch, lines 38 to 39

- One module-scope Vector3, _vel, allocated once. The frame loop reuses it
  for character velocity. Boot itself never touches it.

### 3. Canvas and WebGPU gate, lines 41 to 47

- boot() is async. It grabs the canvas by id "view" (index.html line 176
  carries that canvas; line 196 loads src/main.js as a module).
- If navigator.gpu is missing, loading.fail shows the unavailable message and
  boot returns. There is no fallback renderer anywhere downstream.

### 4. Engine creation, lines 49 to 65

- loading.phase("creating device", 0.05) runs first, so the loading bar
  paints before device work starts.
- WebGPUEngine options, each load-bearing:
  - antialias false, because TAA in the post chain handles edges and MSAA
    would cost bandwidth.
  - stencil false.
  - powerPreference "high-performance".
  - enableAllFeatures true, which also turns on timestamp-query where the
    adapter offers it.
  - setMaximumLimits true.
- await engine.initAsync() inside try/catch. Failure logs the error, shows
  the device initialisation failure message, and returns.

### 5. Capability warning and engine wiring, lines 67 to 84

- Lines 69 to 72 check textureFloatLinearFiltering. The heightfield is R32F
  and gets filtered in the vertex shader. Missing support only warns to the
  console and boot continues, with stepped heights as the known cost.
- Lines 74 to 76 define applyScale, which sets hardware scaling to
  1 / S.resolutionScale, run it once, then subscribe it to resolutionScale
  changes through onChange.
- Line 77 adds the window resize listener that calls engine.resize().
- Line 79 installs the perf draw counter on the engine.
- Line 83 enables GPU frame time capture. Adapters without timestamp-query
  leave the counter at zero and the overlay shows a dash.
- Line 84 registerShaders() fills the Babylon WGSL shader store. It runs
  after device init and before any scene or material exists. Every later
  constructor that builds a material depends on this having run.

### 6. Scene setup, lines 86 to 100

- loading.phase("building scene", 0.12), then new Scene(engine).
- clearColor is a very dark blue (0.02, 0.03, 0.05, alpha 1) and autoClear
  is true.
- Lines 94 to 95 disable depth/stencil auto-clear for rendering groups 1
  and 2. Group 1 is the opaque scene, group 2 is alpha-blended water and
  spray, and group 2 must depth-test against group 1. Babylon clears depth
  before every group by default, so these two lines carry the whole
  transparent pass correctness.
- ambientColor is black: no stock lights, every material computes its own
  lighting.
- CameraRig is constructed with scene and canvas, and rig.camera becomes
  scene.activeCamera before anything renders.

### 7. Sky, shadows, depth prepass, lines 102 to 115

- loading.phase("integrating atmosphere", 0.2). Sky is constructed, its mesh
  pinned to renderingGroupId 0, then await sky.solve() bakes the atmosphere
  before any consumer reads sky lighting.
- ShadowSystem is constructed next, with no loading phase of its own.
- DepthPass is constructed immediately after the shadow cascades and before
  anything that draws. The comment at lines 111 to 114 is explicit: the
  depth prepass is a custom render target, the scene renders those in
  registration order, and this creation point is the whole scheduling
  mechanism. Moving this line moves the pass.

### 8. Terrain, lines 117 to 123

- loading.phase("baking heightfield", 0.34). Terrain receives scene, sky and
  shadows. Its mesh is pinned to renderingGroupId 1.
- await terrain.build() completes the heightfield bakes before anything
  samples heights.
- onChange("showTerrain", ...) wires the visibility toggle.
- depthPass.registerCaster(terrain.mesh, terrain.makePrepassMaterial())
  registers the terrain as the first depth caster.

### 9. Character, figure, spray, contact, wake, lines 125 to 145

- loading.phase("placing character", 0.62).
- CharacterController receives terrain. Spawn is position (0, 0, 0) with y
  then set from terrain.heightAt(0, 0). This height sample is why the
  terrain build await in section 8 must finish first.
- Character (the figure: skeleton, garment simulation, shell fur) receives
  scene, terrain, sky, shadows and the controller. showCharacter toggle is
  wired, then figure.registerPrepass(depthPass).
- SprayField receives scene, terrain, sky, shadows.
- SnowContact receives the controller, terrain.deform, figure.figure and
  spray. Feet and the surf groove write into the terrain state buffer
  through this object.
- SurfWake receives scene, sky, shadows, controller, spray and terrain.
  showWake toggle is wired, then wake.registerPrepass(depthPass).

### 10. Spells, ground hook, post, overlay, input, lines 147 to 166

- SpellSystem receives eight dependencies: scene, sky, shadows, terrain,
  controller, figure.figure, rig, spray. Spells write into the same terrain
  state buffer as feet and wake, and light surfaces through one shared
  four-slot light pool.
- spells.addConsumers(...) registers every surface a spell can light:
  terrain.material, figure.bodyMat, figure.clothMat, wake.material,
  spray.material. A surface missing from this list receives no spell light.
- spells.registerPrepass(depthPass).
- rig.groundAt is assigned a closure over terrain.heightAt, giving the
  camera spring arm its ground heights. It is assigned here, after terrain
  exists and before the loop ever calls rig.update.
- PostChain receives scene, rig.camera, depthPass and sky. It needs the
  depth prepass and sky to exist, so it cannot move earlier.
- Overlay receives rig and controller. initInput runs last among the
  constructors, with an onToggleOverlay callback that closes over the
  overlay, which is why overlay construction precedes it.

### 11. Warm-up: pipeline compilation, lines 168 to 190

Detailed in the warm-up section below. Phase label "compiling pipelines"
at 0.78.

### 12. Warm-up: render target frames, lines 192 to 201

Phase label "warming render targets" at 0.92. Three real scene.render()
frames, each followed by await loading.nextFrame(). Then
spells.finishWarmUp().

### 13. Handoff to the loop and boot completion, lines 203 to 298

- Line 207 registers the render loop callback with engine.runRenderLoop.
  Boot does not wait for any loop frame.
- Line 285 await loading.done() runs after loop registration, so the
  loading screen lifts with the loop already armed.
- Line 286 schedules overlay.resetSpikes() 800 ms later, clearing warm-up
  frame spikes from the perf readout.
- Lines 288 to 292 publish globalThis.SNOWFLOW with engine, scene, rig,
  character, figure, contact, spray, wake, spells, overlay, terrain, sky,
  shadows, post, depthPass, S, input and perfStats. This is the console
  debug handle. It appears only after loading.done(), so a boot failure
  leaves no handle for inspection.
- Lines 295 to 298 invoke boot() with a catch that logs and shows the
  generic startup failure message. Every await inside boot that lacks its
  own handler lands here: sky.solve, terrain.build, all warm-up awaits,
  whenReady checks, loading.done.

Loading phase fractions in order: 0.05 creating device, 0.12 building
scene, 0.2 integrating atmosphere, 0.34 baking heightfield, 0.62 placing
character, 0.78 compiling pipelines, 0.92 warming render targets, then
loading.done() takes the bar to full. Each phase call yields a frame so the
bar paints (loading.js phase awaits nextFrame).

## Warm-up in detail, lines 168 to 201

Purpose stated at line 169: everything that can compile, compiles behind
the loading screen, so first visible frames carry no pipeline compile
hitches.

Order, with the reason each step sits where it sits:

1. shadows.update(rig.camera, sky.sunDir), line 171. Primes cascade state
   from the real camera and sun before materials warm up against it.
2. sky.render(rig, 0), line 172. Renders sky at time 0 so its uniforms and
   targets hold real values.
3. await terrain.warmUp(), line 173.
4. terrain.update(rig.camera.position, character.position, 0), line 174.
   One zero-dt terrain update from the real camera and character positions.
5. figure.update(0) then figure.sync(rig.camera.position), lines 175 to
   176. Pose and sync once before compiling figure pipelines.
6. await figure.warmUp(), line 177.
7. spray.update(0, rig.camera.position), line 178, then
   await spray.warmUp(), line 179.
8. await wake.warmUp(), line 180. Note wake gets no update call here; the
   other systems each get a zero-dt update or sync first.
9. await spells.warmUp(x + 3, y, z + 3), lines 181 to 183, at a position
   offset 3 units from the character on x and z. Spell meshes stand at
   that offset through the warm frames in step 12.
10. await whenReady(sky.material, "sky material", [sky.mesh, false]),
    line 184. Sky material readiness is checked with the mesh as argument.
11. await depthPass.warmUp(), line 185.
12. post.update(0, 0, rig.distance), line 186, then a sequential loop over
    post.passes awaiting whenReady for each pass by name, lines 187 to 190.
13. Three scene.render() frames with await loading.nextFrame() between
    them, lines 195 to 198. Real frames allocate every render target and
    bind every pipeline at least once. The nextFrame yields let those
    frames present and keep the loading bar alive.
14. spells.finishWarmUp(), line 201, strictly after the three frames. The
    comment at lines 199 to 200 gives the reason: spell meshes had to stand
    through those frames for their render pipelines to exist. Moving this
    call earlier risks a compile hitch or a broken first cast.

Properties worth holding:

- Every warm-up await is sequential. Boot time adds up system by system,
  and one hanging await stalls the whole boot behind the loading screen.
- whenReady (gpuUtil.js) polls isReady per animation frame and rejects
  after 25 seconds with a message pointing at WGSL compile errors. The
  sky material and each post pass get that protection through main.js.
  Other warm-up methods may use whenReady internally; main.js itself sets
  no timeout around sky.solve, terrain.build, or the per-system warmUp
  calls.
- Systems with no explicit warm-up call: contact, overlay, input, the
  character controller, shadows (primed by update), sky (primed by render
  plus the material whenReady). Adding warm-up calls for these needs
  evidence of a first-frame hitch, measured after the green gate.
- Warm-up runs zero-dt updates and three real renders before input is ever
  polled and before the loop starts. Any future system added to boot must
  tolerate dt 0 updates and renders with no input history.
- The three warm frames render behind the loading screen. They prove
  pipelines bound, and they prove nothing about what Anthony sees. The
  screenshot gate remains the render proof, per COMPANY.md.

## What must never change

Until the step 1 screenshot gate is green, nothing in this file changes at
all. After green, these invariants hold for every later step; breaking one
needs its own commit, push and screenshot gate, with revert to last green.

1. registerShaders() stays after engine init and before the first
   material-building constructor (Sky onward). Materials built before
   registration have no WGSL to compile.
2. Engine options stay as set: antialias false, stencil false,
   high-performance, enableAllFeatures, setMaximumLimits. Each one feeds a
   downstream assumption (TAA edges, timestamp-query, float filtering).
3. The two setRenderingAutoClearDepthStencil calls for groups 1 and 2 stay
   false, and rendering group ids stay sky 0, terrain 1, alpha systems 2.
   Restoring Babylon default depth clearing breaks water and spray depth
   testing against the opaque scene.
4. DepthPass construction stays after ShadowSystem and before terrain,
   figure, wake and spells register their casters. Registration order is
   the pass schedule.
5. await sky.solve() stays before Terrain, Character, SprayField, SurfWake
   and SpellSystem construction. They all consume sky lighting.
6. await terrain.build() stays before the spawn height sample, SnowContact,
   SurfWake, SpellSystem and the rig.groundAt closure. All of them read
   terrain heights or terrain.deform.
7. Constructor dependency order stays: rig before spells and post; figure
   before contact and spells; spray before contact, wake and spells;
   depthPass and sky before post; overlay before initInput.
8. spells.addConsumers keeps listing every spell-lit material. Any new
   surface added in later steps (worm body, trench, spice props) joins
   this list in the same diff that adds the surface, or it stays unlit by
   spells.
9. Every new drawable that must appear in the depth prepass registers with
   depthPass in boot, in the same diff that adds it. A missing caster shows
   up as post-chain artifacts (SSR, DOF, shafts) around that object.
10. Warm-up order and awaits stay. New systems warm up inside lines 168 to
    190, before the three render-target frames. A system whose meshes must
    stand through those frames finishes warm-up after them, following the
    spells pattern at line 201.
11. The three warm frames and their nextFrame yields stay. Cutting them
    pushes render target allocation into the first visible frames.
12. loading.done() stays after engine.runRenderLoop registration, and the
    resetSpikes timeout stays after done.
13. Loading phase fractions stay monotonic and in step order. Phase label
    text is a step 3a reskin candidate; fractions and call positions are
    structural.
14. Failure behaviour stays: missing WebGPU or failed device init shows one
    message and stops. No fallback branch, no retry loop, no partial boot.
15. Settings wiring in boot stays: resolutionScale apply plus subscription,
    showTerrain, showCharacter and showWake toggles. Default values belong
    to Employee 3; the wiring here is load-bearing.
16. _vel stays a single module-scope allocation. Per-frame allocation in
    the loop is a perf regression the original deliberately avoids.

Later-step insertion rule, derived from the order above: a new module
(worm body step 3e, riding step 3f, spice step 3g, audio step 3h) slots in
after every dependency it reads, registers prepass casters and spell
consumers if it draws lit surfaces, warms up before the three frames, and
joins globalThis.SNOWFLOW only if console debugging needs it. One system
per commit, screenshot gate each time.

## Risks

- Boot success is weak evidence. loading.done() fires after loop
  registration with zero loop frames observed. A black first frame still
  produces a completed loading bar and a live HUD. This is the exact
  failure shape from rounds 1 to 3, and it is why the parent Chrome
  screenshot gates step 1.
- The dark clearColor (0.02, 0.03, 0.05) makes a failed sky or empty scene
  read as near black rather than an obvious error colour. The gate
  screenshot must show terrain, sky gradient and the character, plus
  movement, to count as green.
- Static import failure leaves a dead page with no failure message, since
  the catch at line 295 only covers boot() itself. A renamed module or a
  shader registry import error presents as a stuck loading screen.
- Canvas lookup has no null check. The type cast at line 42 trusts
  index.html. A step 3a UI reskin that renames id "view" breaks boot at
  engine construction; the outer catch shows the generic startup message.
- Missing float32-filterable support degrades silently to stepped heights
  with only a console warning. On such an adapter the screenshot can look
  subtly wrong while boot reports success.
- enableAllFeatures plus setMaximumLimits asks the adapter for everything.
  On weaker hardware, device creation can fail where a plainer request
  would succeed. The init catch covers the failure; there is no reduced
  retry.
- Sequential awaits make boot latency additive, and the phase bar jumps in
  large steps: 0.62 to 0.78 covers figure, spray, contact, wake, spells,
  post, overlay and input construction with no intermediate phase. A slow
  constructor looks like a hang at "placing character".
- No timeout in main.js around sky.solve, terrain.build or per-system
  warmUp awaits. A promise that never settles holds the loading screen
  forever with no message. whenReady-protected steps reject at 25 seconds.
- Resize and onChange subscriptions are never removed and boot has no
  re-entry guard. Single boot per page load is the standing assumption.
  Hot-module reload or a second boot() call would stack engines, listeners
  and render loops on one canvas.
- globalThis.SNOWFLOW is published after loading.done(). During a hung or
  failed boot there is no console handle to inspect partial state, which
  slows diagnosis of exactly the failures this project keeps hitting.
- Warm-up side effects: zero-dt updates, sky rendered at time 0, spell
  meshes standing at the offset position, three full renders. A future
  system with dt-sensitive state (timers, accumulators, audio) can start
  the loop in a warmed state that differs from a cold start. Check new
  systems against this list before wiring them into warm-up.
- Order fragility is invisible to the type system. DepthPass scheduling,
  spell consumer completeness and prepass registration all fail as visual
  artifacts rather than errors. The screenshot gate is the only check that
  catches them, so each boot-touching diff needs its own shot.

## Proposed diff

None. Employee 1 owns no diff until the step 1 gate is green. Next action
sits with the parent: Chrome screenshot of the pushed 25e6800 build
showing snow scene rendering and character movement. On green, this map
becomes the reference for any boot-touching diff in steps 2 and 3, read
again before each change per COMPANY.md.
