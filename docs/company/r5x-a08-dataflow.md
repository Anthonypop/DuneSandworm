# R5x A8: Data-flow diagrams

Scope: pristine `~/workspace/snowflow-reference` only. Read-only study.
Sources: `src/main.js`, `src/render/sky.js`, `src/terrain/terrain.js`,
`src/terrain/heightfield.js`, `src/terrain/deformation.js`,
`src/shaders/deformSim.fragment.wgsl`, `src/character/controller.js`,
`src/character/character.js`, `src/character/figure.js`,
`src/character/cloth.js`, `src/character/snowContact.js`,
`src/post/postChain.js`, `src/render/depthPass.js`, `src/render/shadows.js`.

Legend for every diagram:

```text
[CPU state]     plain JS object or Float32Array, lives across frames
{GPU texture}   render target, procedural texture, or raw texture
(uniforms)      values pushed with setFloat / setVector / setArray4 / setTexture
-->             writes or hands off
==>             sampled or read by a shader
~~>             async wait, readback, or compile gate
```

One rule explains most of the ordering below: producers run before
consumers in the same frame, so nothing on screen is one frame stale.
Where the code splits a system into two calls (`update` then `sync`,
simulate then bind), that split exists to keep that rule true.

## 1. Boot

`boot()` in `src/main.js`. Strictly sequential. Every `await` is a gate:
the next system is constructed only after the data it samples exists.

```text
index.html canvas#view
  |
  v
navigator.gpu ? --no--> loading.fail(...) and stop. No WebGL fallback.
  | yes
  v
phase "creating device" 0.05
  WebGPUEngine(canvas, antialias:false, stencil:false,
               powerPreference:"high-performance",
               enableAllFeatures:true, setMaximumLimits:true)
  ~~> engine.initAsync()          device + adapter
  check caps.textureFloatLinearFiltering (warn only, R32F height filter)
  applyScale(): engine.setHardwareScalingLevel(1 / S.resolutionScale)
  onChange("resolutionScale", applyScale); resize --> engine.resize()
  installDrawCounter(engine); engine.captureGPUFrameTime(true)
  registerShaders()               all WGSL into Babylon ShaderStore
  |
  v
phase "building scene" 0.12
  Scene(engine), clearColor dark, ambientColor black (no stock lights)
  scene.setRenderingAutoClearDepthStencil(1,false) and (2,false)
    group 0 sky, group 1 opaque, group 2 alpha water/spray
    depth is NOT cleared between groups, group 2 tests against group 1
  rig = CameraRig(scene, canvas); scene.activeCamera = rig.camera
  |
  v
phase "integrating atmosphere" 0.20
  sky = Sky(scene)                allocates {skyLUT} {skySH} skybox mesh
  sky.mesh.renderingGroupId = 0
  ~~> sky.solve()                 see diagram 3. Sun, SH, bounce settled
  |
  v
  shadows = ShadowSystem(scene)   3 cascade render targets, no casters yet
  depthPass = DepthPass(scene)    camera-space depth RTT
    ORDER IS THE SCHEDULE: Babylon renders custom RTTs in registration
    order, so cascades first, depth prepass second, beauty last.
  |
  v
phase "baking heightfield" 0.34
  terrain = Terrain(scene, sky, shadows)
    ctor wires (heightTex) (auxTex) (detailTex) (skyLUT) (cascade0..2)
    into snow material, plus DeformationField (diagram 4)
  terrain.mesh.renderingGroupId = 1
  ~~> terrain.build()
        detailTex bakeOnce          {detailTex} grain normals
        ~~> heightfield.bake()
              heightBake  --> {heightTex 4096x4096 RG float}
              auxBake     ==> reads heightTex --> {auxTex 2048 RGBA16F}
              ~~> readPixels(heightTex)
                    --> [heightCPU 2048x2048 Float32Array, 2x2 box avg]
                    --> [minHeight, maxHeight]
        shadows.setHeightBounds(minHeight-4, maxHeight+6)
  depthPass.registerCaster(terrain.mesh, terrain.makePrepassMaterial())
  |
  v
phase "placing character" 0.62
  character = CharacterController(terrain)
  character.position = (0, terrain.heightAt(0,0), 0)   [heightCPU read]
  figure = Character(scene, terrain, sky, shadows, character)
    Figure skeleton + cloth panels + body/cloth/fur meshes
    {charTex 48x64 float} allocated, see diagram 5
  figure.registerPrepass(depthPass)
  spray = SprayField(scene, terrain, sky, shadows)
  contact = SnowContact(character, terrain.deform, figure.figure, spray)
  wake = SurfWake(scene, sky, shadows, character, spray, terrain)
  wake.registerPrepass(depthPass)
  spells = SpellSystem(scene, sky, shadows, terrain, character,
                       figure.figure, rig, spray)
  spells.addConsumers(terrain.material, figure.bodyMat, figure.clothMat,
                      wake.material, spray.material)
    spell light pool uniforms now reach every lit surface
  spells.registerPrepass(depthPass)
  rig.groundAt = (x,z) => terrain.heightAt(x,z)
  post = PostChain(scene, rig.camera, depthPass, sky)
    registers its own post shaders, attaches 9 passes to the camera:
    ssr, taa, shafts, bloomA, bloomB, bloomC, dof, composite, sharpen
  overlay = Overlay({rig, character})
  initInput(canvas, {onToggleOverlay})
  |
  v
phase "compiling pipelines" 0.78    everything compiles behind loading UI
  shadows.update(rig.camera, sky.sunDir)     fit cascades once
  sky.render(rig, 0)                         push sky uniforms once
  ~~> terrain.warmUp()
        ~~> deform.warmUp()  zero both ping-pong targets (diagram 4)
        setDeformTexture(deform.texture) on beauty+depth+prepass mats
        ~~> whenReady snow, prepass, terrainDepth0..2
  terrain.update(cameraPos, character.position, 0)
  figure.update(0); figure.sync(cameraPos)
  ~~> figure.warmUp()
  spray.update(0, cameraPos); ~~> spray.warmUp()
  ~~> wake.warmUp()
  ~~> spells.warmUp(pos + (3,0,3))   offset so effects stand in view
  ~~> whenReady(sky.material)
  ~~> depthPass.warmUp()
  post.update(0, 0, rig.distance)
  ~~> whenReady(each of post.passes)
  |
  v
phase "warming render targets" 0.92
  3 x { scene.render(); ~~> loading.nextFrame() }
    allocates every RTT, binds every pipeline at least once
  spells.finishWarmUp()   only now, spell meshes had to survive the
                          3 frames for their pipelines to exist
  |
  v
engine.runRenderLoop(frame)         diagram 2
~~> loading.done()
setTimeout(overlay.resetSpikes, 800)
globalThis.SNOWFLOW = {engine, scene, rig, character, figure, contact,
  spray, wake, spells, overlay, terrain, sky, shadows, post, depthPass,
  S, input, perfStats}              debug handle, not used by the game
boot().catch --> loading.fail("Startup failed")
```

Boot invariants worth keeping in any port:

- Sky solves before terrain builds, because terrain, character, wake and
  spray all bind `sky.lut` and read `sky.sh` / `sky.sunDir` at construct
  or first update.
- Heightfield bakes before the character is placed and before shadow
  bounds are set. CPU grounding and GPU height come from one bake.
- Depth pass is created after shadows and before casters register.
  Creation order is render order for custom render targets.
- No pipeline compiles on the first visible frame. Warm-up runs real
  updates with `dt = 0`, then 3 real renders.

## 2. Frame

One `engine.runRenderLoop` callback in `src/main.js`. Read top to bottom:
that is the data dependency order, not an arbitrary list.

```text
performance.now()
  dtMs = clamp(now - prev, max 100); dt = S.freezeTime ? 0 : dtMs/1000
  time += dt
pollInput()                         DOM events --> [input] snapshot
  |
  v
character.update(dt, rig)           diagram 5, top half
  [input] + rig flat forward/right + terrain.heightAt/normalAt
    --> [character.position, velocity, facing, surf, lean, carve,
         speed01, streak01, gaitPhase, footfall, footPos, cast]
terrain.heightfield.clampToPlayArea(character.position)
figure.update(dt)                   pose + cloth + charTex upload
contact.update(dt)                  feet/surf --> deform.brush() queue
                                    footfall --> spray kick
  [tChar] cpu timing mark
  |
  v
rig.update(dt, character.position, velocity, lean, speed01)
  spring arm, groundAt() clamp --> [rig.camera position + matrices]
  |
  v
post.update(dt, character.streak01, rig.distance)
  jitters projection, republishes prevViewProj / invView / projInfo /
  jitterNdc / sunUV. MUST be after rig moves, before scene.render(),
  because depth prepass and beauty both read the transform matrix.
sky.update()                        rebake only if sun moved (diagram 3)
sky.render(rig, time)               (cameraPosition, skyScale, sunDir,
                                     sunColor, sunRadiance, shR, fog...)
shadows.update(rig.camera, sky.sunDir)
  refit 3 cascades --> [cascade matrices, splits, paramData, texelSize]
  |
  v
spells.update(dt, cameraPos)        after shadow refit, before terrain
  spell state --> deform.brush() queue (same door as feet)
              --> spell light pool (uniforms on consumer materials)
              --> water / crystal / ribbon meshes posed
  [tSpells]
terrain.update(cameraPos, character.position, dt)
  deform.update(dt, focus=character) --> {deformTex} this frame
  setDeformTexture() if ping-pong flipped (beauty+depth+prepass)
  push snow + prepass (uniforms): cameraPos, lodCenter=player XZ,
    sunDir, shR, cascade params, deformCenter/Size/Texel, fog, debug
  [tTerrain]
  |
  v
figure.sync(cameraPos)              after shadow refit on purpose:
  (cameraPos, sunDir, shR, cascade splits/params, fog, palette,
   panelParams, furDroop) to body/cloth/fur materials
wake.update(dt, cameraPos)          lip position decided first
spray.update(dt, cameraPos)         wake grains enter pool, then upload
  [tVfx]
  |
  v
scene.render()
  custom RTTs in registration order:
    shadow cascades 0..2   casters: terrain, figure (2 cascades),
                           spells, wake as registered
    depth prepass          casters in registerCaster order
  group 0: skybox          ==> {skyLUT}
  group 1: opaque          terrain clipmap, figure body/cloth/fur,
                           crystals, ice. Depth kept, not cleared.
  group 2: alpha           water body, spray. Tests group 1 depth.
  camera post chain, in attach order:
    ssr ==> {depthTex}
      --> taa ==> {depthTex} + {historyTex ping-pong} + prevViewProj
      --> shafts ==> {depthTex} + sunUV
      --> bloomA down 0.25 (source = history current)
      --> bloomB down 0.25 (source = bloomA out)
      --> bloomC blur 0.0625
      --> dof ==> {sceneTex = history current} + {depthTex}
      --> composite tonemap ==> bloomNear, bloomFar, shaftsTex
      --> sharpen (unsigned byte, last before swapchain)
post.endFrame()                     history ping-pong flip, prev matrices
  [tRender]
  |
  v
perf marks: cpu character / spells / terrain / wake+spray / submit / total
stats.gpuMs = engine.getGPUFrameTimeCounter().lastSecAverage / 1e6
endFrameDraws(); stats.triangles = terrain + figure + wake + spells
                                   + spray.liveCount * 2
sample(dtMs); checkSpike(dtMs); overlay.update(dtMs, engine)
endFrame()                          clear per-frame input edges
```

Ordering traps, each one a real one-frame-late bug if moved:

- `figure.update` before `contact.update`: footprints stamp at the solved
  boot position, which exists only after posing.
- `post.update` after `rig.update`, before `scene.render`: jitter and
  reprojection matrices must match the camera that renders.
- `spells.update` after `shadows.update` (fresh cascade matrices for
  water and ice) and before `terrain.update` (brushes must be staged
  before the deform pass runs).
- `terrain.update` simulates deform, then binds the new target, so marks
  land the frame they are made.
- `figure.sync` after `shadows.update`: a shadow lagging the figure by
  one frame during a carve is the symptom otherwise.
- `wake.update` before `spray.update`: wake sheds grains into the spray
  pool, spray uploads the pool once.

## 3. Sky bake

`src/render/sky.js`. The scattering integral runs into a texture, not per
pixel per frame. Rebake happens at boot and only when the sun moves.

```text
[S settings] sunAzimuth, sunElevation, sunIntensity, sunTempWarm
  |
  v
syncFromSettings()
  sunDir = (sin az * cos el, sin el, cos az * cos el)   [unit, to sun]
  if sunDir moved > 1e-6 per axis --> _dirty = true
  sunScale = S.sunIntensity * 5.5
  airMass from zenith angle (Kasten-Young, capped 40)
  tauR = [0.0464, 0.108, 0.265], tauM = 0.0252, scaled by sunTempWarm
  sunRadiance = exp(-(tauR*warm + tauM) * airMass) * sunScale  per channel
  sunColor = sunRadiance normalised by its max channel
  |
  +-- per frame: sky.update()
  |     syncFromSettings(); if not _dirty, return
  |     if LUT shaders not ready, return and stay dirty
  |     _dirty = false; solve()   fire and forget, settles over frames
  |
  v
solve()                             async, boot awaits it
  syncFromSettings()
  ~~> whenReady(lut), whenReady(shLut)
  groundBounce = (0,0,0)
  repeat 3 times:
    bake()
    ~~> projectSH()
    _updateGroundBounce()
  bake()                            final, with converged bounce
  ~~> projectSH()                   SH matches the LUT it describes
  |
  +-- bake(): for each of {lut, shLut}:
  |     (sunDir, sunIntensity=sunScale, groundBounce) --> t.render()
  |     skyBake.fragment.wgsl: analytic scattering integral per texel
  |
  +-- projectSH():
  |     ~~> shLut.readPixels() --> Float32Array 64x32 RGBA
  |     CPU loop, 2048 texels: direction from equirect coords,
  |       weight = sin(theta) * (2pi/64) * (pi/32)
  |       accumulate 9 real SH basis terms, bands 0..2
  |     --> [sh: Float32Array(36), 9 coefficients as vec4]
  |
  +-- _updateGroundBounce():
        up = SH irradiance for normal (0,1,0), bands 0,1,6,8 only
        E = sunRadiance * max(0, sunDir.y) + up
        groundBounce = SNOW_ALBEDO [0.83,0.86,0.91] * E / pi
        feeds the NEXT bake as a uniform. Sky lights snow, snow lights
        sky. Three rounds converge, each trip scaled by albedo.
```

Outputs and who consumes them:

```text
{lut: skyLUT 512x256 RGBA16F, mipmapped, wrap U, clamp V, manual refresh}
  ==> skybox fragment (skyMat sampler skyLUT, group 0)
  ==> terrain snow material, character body/cloth/fur, wake, spray
      (specular reflection and aerial inscatter source)
{shLut: skySH 64x32 RGBA float, no mips}
  ==> CPU only. Read back for projectSH, never sampled by a material.
[sh Float32Array(36)]  as (shR array4 uniform)
  --> sky.render, terrain.update, figure sync: ambient hemisphere light
[sunDir, sunColor, sunRadiance, sunScale]
  --> sky.render (uniforms), shadows.update (cascade fit direction),
      terrain / character / wake / spray uniforms, post sun UV
[groundBounce Color3]
  --> next bake only. Internal to the solve loop.
```

Notes:

- One radiometric scale: `sunScale` multiplies both the baked sky and
  the direct sun, so the warm light / cool shadow balance is physical.
- `refreshRate = 0` on both LUTs. Nothing rebakes on a timer. A still
  sun means zero sky cost per frame beyond uniform pushes in
  `sky.render(rig, time)`, which also adds wind, cloud amount 0.55,
  ridge and fog uniforms for the skybox pass.
- The SH readback is the only GPU to CPU transfer in the sky system,
  and it is small and rare. During a slider drag it resolves over a few
  frames, which is invisible and avoids a stall.

## 4. Deformation

`src/terrain/deformation.js` plus `deformSim.fragment.wgsl`. One shared
terrain state buffer. Every effect that touches snow writes through the
same door, so marks are part of the surface, not decals above it.

```text
WRITERS (CPU, during frame, before terrain.update)
  SnowContact.update(dt)
    footfall stamp, walk scuff, 3-brush surf groove
  spells: bloom, crystallize, ribbon, sweep, vortex
    (ctx.deform.brush(...) / f.brush(...))
  wake groove arrives via SnowContact surf path, not its own writer
        |
        |  brush(x, z, radius, depth, berm, compression, ice,
        |        yaw, elongation, edge)
        |  guards: count < 96, radius > 0, inside window + 2*radius
        v
  [_brushData Float32Array(96 * 3 * 4), preallocated, written in place]
    row 0: (worldX, worldZ, radius, elongation)
    row 1: (cos yaw, sin yaw, depth, berm)
    row 2: (compression, ice, edgeRoughness, seed from position)
  [_brushCount], _brushDirty = true
        |
        v
SIMULATE (terrain.update calls deform.update(dt, focus=player pos))
  center = texel-snapped focus (round to texel = size/res)
  _prevCenter kept for scroll detection
  if dirty or count > 0: _uploadBrushes()
    zero radius in tail slots, brushTex.update(_brushData)
    {brushTex 96x3 RGBA float, nearest, clamp}
  relax banking: _relaxOwed += dt
    relaxDt = _relaxOwed once it reaches 0.4 s, else 0
    (half-float cannot store a 400 s decay at frame cadence;
     banking avoids rounding turning it into a 10 s decay)
  pt = targets[write], prev = targets[1-write]
  (prevTex=prev, brushTex, center, prevCenter, size=80, res,
   dt=relaxDt, brushCount, refillRate, maxDepth=0.55*S.deformDepth,
   maxBerm=0.34*S.deformBerm, windAngle) --> pt.render()
        |
        v
  deformSim.fragment.wgsl, one full-screen pass, four jobs in order:
    1 scroll  texels newly wrapped into the window write zero
    2 relax   diffusion, berm slump, wind infill, slow decay (dt gated)
    3 splat   each queued brush accumulated additively
    4 clamp   depression and berm capped
  channels: R depression m, G berm m, B compression 0..1, A ice 0..1
        |
        v
  {targets[0], targets[1]: res x res RGBA16F, bilinear, wrap both axes,
   no mips, autoClear false, manual refresh}
   res = max(512, S.deformResolution), coverage 80 m, toroidal UV
   = fract(worldXZ / 80). Window follows player with no copy.
  texture = pt; write flips; _brushCount = 0
        |
        v
BIND (terrain.update, same frame, after simulate)
  if deformTex changed: setDeformTexture(tex) on
    snow material + terrainDepth0..2 + prepass material
  (deformCenter, deformSize, deformTexel, deformDepthScale) uniforms
        |
        v
READERS (GPU, scene.render)
  snow vertex + terrainDepth vertex + terrainPrepass vertex
    ==> lib/deform.wgsl deformHeight(): drawn surface, shadow and
        prepass agree on the displaced height
  snow fragment
    ==> normals, compression darkening, ice reflection, berm
        brightening, cavity occlusion from the same texels
```

Warm-up path, boot only:

```text
deform.warmUp()
  ~~> whenReady(target 0), whenReady(target 1)
  brushCount = 0, upload empty brushes
  2 passes with prevCenter offset by 1e6:
    every texel reads as just scrolled in, shader writes zero
  both targets cleared by the normal frame code path, no special clear
  terrain.warmUp then binds deform.texture before snow material
  compiles, so no vertex ever reads uninitialised VRAM as height
```

Invariants:

- No readback, no copy, no separate clear, ever. One pass per frame.
- Brushes are world-space and absolute. Callers never think about the
  toroid; the shader wraps positions into the window.
- Overflow is silent and safe: brush 97 in a frame is dropped.
- The window follows the player, not the camera. Clipmap LOD centre
  follows the player for the same reason.
- CPU grounding (`heightAt`) does NOT include deformation. Feet stand
  on the baked heightfield; deformation is visual state only.

## 5. Character

Three layers with one shared state object. Controller decides where the
character is, Figure decides what the body does, Character owns meshes
and the single texture that carries transforms to the GPU. SnowContact
reads the solved figure and writes back into deformation and spray.

```text
INPUT AND LOCOMOTION  src/character/controller.js
  [input] move axes, sprint, surf, cast inputs
  rig.getFlatForward / getFlatRight     camera-relative move basis
  terrain.heightAt / normalAt           [heightCPU] grounding
        |
        v
  CharacterController.update(dt, rig), step h = min(dt, 1/30)
    surf blend eased toward input.surf (rates 2.6 in, 3.4 out)
    surf > 0.5 ? _surfStep(h, rig) : _walkStep(h)
    position.x/z += velocity * h
    groundY = heightAt(x,z); groundNormal = normalAt(x,z)
    position.y damped toward groundY (rate 26)
    speed, speed01 = clamp(speed / SURF_MAX)
    acceleration from velocity delta; lean and carve from lateral
      acceleration, eased; streak01 from surf and speed deadband
    _gait(h): gaitPhase, stepping, footfall (one frame), footIndex,
      footPos, footImpact
    cast, castAim written by SpellSystem, read by Figure
        |
        v
  [controller state] single source of truth for "what is the
    character doing": position, velocity, facing, surf, lean, carve,
    speed01, streak01, gait, footfall, cast. Camera, figure, contact,
    wake, spells and post all read this, nobody keeps a copy.
        |
        +--------------------+---------------------+------------------+
        v                    v                     v                  v
   rig.update          figure.update        contact.update     post.update
   (diagram 2)         (below)              (below)            streak01

POSE AND CLOTH  src/character/figure.js + cloth.js, via Character.update
  Character.update(dt):
    figure.update(dt, controller)
      foot planting: stance foot world position frozen, swing foot
        aimed at predicted touchdown, surf blend overrides both
      two-bone leg IK to planted feet, spine and arm pose from
        facing, lean, surf, cast and castAim
      [world matrices 18 bones] --> skin = world * invBind
      [skin Float32Array(18*16)], [footPos, footNormal, footWeight,
        touchdown events]
    first update only: _settleCloth() drops panels onto skin targets
    solver.update(dt, figure, controller)
      apparent wind = field wind (S.windDirection, S.windStrength,
        gust) minus controller.velocity
      verlet integrate panel nodes [pos, prev], drag vs apparent wind
      pin and pull nodes toward kinematic targets (bind pos through
        bone skin matrix), distance and bending constraints,
        Gauss-Seidel iterations
      terrain height floor so cloth does not sink through snow
        |
        v
  _uploadTransforms()   the only per-frame character upload
    [_texData Float32Array(48*64*4), preallocated]
      rows 0..3: bone skin matrices, column per bone (18 bones)
      rows 4.. : cloth panel node positions, one row block per panel,
                 layout in [_panelParams: rowBase, cols, rows per panel]
    charTex.update(_texData)
    {charTex 48x64 RGBA float, nearest, clamp}
        |
        v
  MESHES  src/character/build.js geometry, built once at boot
    body mesh, cloth mesh, fur shell mesh
    vertex shaders ==> {charTex}: skinning from rows 0..3,
      cloth vertices from panel rows via (panelParams uniform)
    materials: body, cloth, fur beauty; body and cloth depth for
      2 shadow cascades (fur casts into none); body and cloth prepass
    beauty mats bind {charTex} plus (skyLUT) and (cascade0..2) samplers;
      depth and prepass mats bind {charTex} only
        |
        v
  Character.sync(cameraPos)   later in frame, after shadow refit
    (cameraPos, sunDir, sunRadiance, shR, cascadeSplits, cascadeParams,
     shadowTexel, bias, fog, ambient, matAlbedo[8], matParams[8],
     sss, screenSize, weaveDensity, panelParams, furDroop, furDensity)
    --> bodyMat, clothMat, furMat uniforms
    spell light pool uniforms arrive via spells.addConsumers at boot

CONTACT FEEDBACK  src/character/snowContact.js, after figure.update
  reads [controller surf, speed, footfall] + [figure footPos, weight]
    walking: footfall stamp brush at planted boot, shallow scuff brush
    surfing: centre groove brush plus two berm brushes, carve weighted
    --> terrain.deform.brush(...) queue, diagram 4
    footfall and surf spray --> spray pool kick (position, impact)
  runs before terrain.update, so stamps render the frame they happen
```

Character invariants:

- One upload per frame: `charTex`. No per-frame buffers, no matrix
  uniforms, no vertex data after boot. Allocation per frame: none.
- `update` and `sync` are split on purpose. Pose and cloth must solve
  before contact reads the feet; uniforms must wait for camera and
  cascades. One call would make one of the two a frame stale.
- The controller is the only writer of locomotion state, except `cast`
  and `castAim`, which SpellSystem writes into the controller so the
  figure reads one object. Arms and legs cannot disagree about the frame.
- Gait truth is shared: controller `stepping` and `footfall`, figure
  planting, and contact stamps all key off the same events, so feet
  and footprints stay in agreement.
- Cloth is CPU simulated and rides the same texture as bones. A port
  that moves cloth to GPU must keep the row layout contract or change
  every character vertex shader with it.

## Cross-cutting summary

```text
settings S ----> sky solve, deform caps, post, cloth wind, materials
heightCPU -----> controller grounding, camera ground clamp, spawn
skyLUT + sh ----> every lit material, skybox, post sun position
deformTex ------> terrain beauty, depth, prepass (one bind, three mats)
charTex --------> character beauty, depth, prepass (one texture, all mats)
cascade maps ---> terrain, character, wake, spray, spell surfaces
depthTex -------> ssr, taa, shafts, dof
historyTex -----> taa feedback, bloom source, dof scene source
brush queue ----> deform pass (feet, surf groove, five spells, one door)
spell lights ---> terrain, body, cloth, wake, spray (consumer list)
```

The whole engine is three textures written once or rarely (`heightTex`,
`skyLUT`, `detailTex`), two ping-pong state buffers written every frame
(deform, TAA history), one small upload per frame (`charTex`, plus the
3 KB brush texture), and uniform pushes. Everything else is ordering.
