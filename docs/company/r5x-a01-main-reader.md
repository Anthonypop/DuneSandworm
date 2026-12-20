# A1 Reading Academy: main.js teach-back

Source read line by line: `~/workspace/snowflow-reference/src/main.js` (298 lines).
Role: entry point and frame orchestration only. It builds every system in dependency order, warms every pipeline behind the loading screen, then runs one fixed per-frame sequence. It owns almost no behaviour itself. Order is the behaviour.

## 1. Boot order

1. Gate first. Get `#view` canvas. If `navigator.gpu` is absent, `loading.fail(...)` and return. WebGPU only, no WebGL fallback, no feature-detect branches.
2. Create device. `WebGPUEngine` with `antialias: false` (TAA handles edges), `stencil: false`, `powerPreference: "high-performance"`, `enableAllFeatures: true`, `setMaximumLimits: true`. `await engine.initAsync()` in try/catch; failure shows loading fail and returns. Note the side-effect import of `abstractEngine.timeQuery` at top: without it the overlay GPU row would not be a real GPU number.
3. Warn, do not stop, if `textureFloatLinearFiltering` is missing. The R32F heightfield is filtered in the vertex shader, so height will step. Degrade, not die.
4. Resolution and resize wiring. `applyScale()` sets hardware scaling to `1 / S.resolutionScale`, reapplied on settings change. Window resize calls `engine.resize()`.
5. Instrumentation before scene. `installDrawCounter(engine)`, `engine.captureGPUFrameTime(true)`, then `registerShaders()`. Shaders must exist before any material is built.
6. Scene setup. Dark clear colour `(0.02, 0.03, 0.05, 1)`, `autoClear = true`, ambient black, no stock lights because every material computes its own lighting. Critical: `setRenderingAutoClearDepthStencil(1, false)` and `(2, false)`. Babylon clears depth before each rendering group by default. Here group 1 is opaque, group 2 is alpha-blended water and spray, and group 2 must depth-test against group 1. Leave the default and transparent stuff draws through terrain.
7. Camera rig. `CameraRig(scene, canvas)`, assigned as `scene.activeCamera`. Everything later reads this camera.
8. Sky, then shadows, then depth pass. Sky mesh is rendering group 0 and `await sky.solve()` runs before anything that needs sun or atmosphere. `ShadowSystem` next. `DepthPass` next, and its position in the file is its scheduling: custom render targets render in registration order, so it is created after the shadow cascades and before anything that draws.
9. Terrain. Built with `(scene, sky, shadows)`, group 1, `await terrain.build()`. Visibility toggle wired. Registered as a depth-prepass caster with its own prepass material.
10. Character controller, placed at origin with `y = terrain.heightAt(0, 0)`. Ground height comes from terrain, so terrain must exist first.
11. Figure (skeleton, garment, shell fur) built with terrain, sky, shadows, controller. Visibility toggle wired. Registered with the depth prepass.
12. Spray field, then snow contact. Contact takes controller, `terrain.deform`, figure, and spray: feet and surf groove write into the terrain state buffer through it, and footfall kick goes to spray.
13. Surf wake, built with sky, shadows, controller, spray, terrain. Toggle wired, prepass registered.
14. Spell system last of the world systems, because it touches everything: scene, sky, shadows, terrain, controller, figure, rig, spray. Then `spells.addConsumers(...)` lists every surface a spell can light: terrain, figure body, figure cloth, wake, spray materials. Miss a consumer and that surface silently never receives spell light. Prepass registered.
15. Back-fill the rig: `rig.groundAt = (x, z) => terrain.heightAt(x, z)` so the spring arm stays above snow. This could not be set at rig creation because terrain did not exist yet.
16. Post chain `(scene, rig.camera, depthPass, sky)`, overlay, then `initInput` with the overlay toggle callback.
17. Warm-up behind the loading screen, in dependency order: shadow update, sky render, terrain warm-up and update, figure update, sync, warm-up, spray update and warm-up, wake warm-up, spells warm-up offset 3 units from the character, `whenReady` on sky material, depth pass warm-up, post update, `whenReady` on every post pass.
18. Three real `scene.render()` frames with `loading.nextFrame()` between, so every render target is allocated and every pipeline has been bound once. Only after those frames: `spells.finishWarmUp()`, because spell meshes had to stand through those frames for their pipelines to exist.
19. Start `engine.runRenderLoop`, then `await loading.done()`, reset spike stats after 800 ms, and publish `globalThis.SNOWFLOW` with every system for debugging. `boot().catch(...)` at file end turns any unhandled boot error into a loading-screen failure, not a silent hang.

Loading phases mark progress at 0.05, 0.12, 0.2, 0.34, 0.62, 0.78, 0.92. They are also yield points, so the loading screen can paint between heavy steps.

## 2. Frame order

Each render-loop tick, in exact order:

1. Clock. `dtMs` from `performance.now()`, clamped to 100 ms so a tab switch or hitch cannot teleport the simulation. `dt` is 0 when `S.freezeTime` is set. `time` accumulates `dt` only, so frozen time truly freezes shaders that read it.
2. `pollInput()` before anything moves.
3. Character first. `character.update(dt, rig)`, then clamp position to the play area, then `figure.update(dt)` to pose and simulate, then `contact.update(dt)`. Pose before contact is load-bearing: footprints stamp at the boot's actual planted position, which only exists after the figure is solved.
4. Camera. Copy velocity into module scratch `_vel` (no per-frame allocation), then `rig.update(...)` with position, velocity, lean, speed.
5. `post.update(dt, streak01, rig.distance)`. This jitters the projection for TAA and republishes everything screen-space passes derive from the camera. It must run after the rig moves and before anything reads `scene.getTransformMatrix()`, which both the depth prepass and the beauty pass do. Move it and you get one-frame-stale matrices, visible as TAA shimmer or swimming.
6. Sky and shadows. `sky.update()`, `sky.render(rig, time)`, `shadows.update(camera, sky.sunDir)`. Sun direction is final before cascades refit.
7. Spells, then terrain. `spells.update(...)` after the shadow refit so water and ice carry this frame's cascade matrices, and before terrain so spell brushes are in the staging array when the terrain simulation pass runs. Then `terrain.update(camera pos, character pos, dt)`.
8. Figure sync after terrain: `figure.sync(camera pos)` after the shadow refit so figure uniforms carry this frame's cascades, not last frame's.
9. Wake, then spray. Wake decides where its lip is and sheds grains; grains must be in the pool before spray uploads it. Reverse these and spray is one frame behind the wake.
10. Render. `scene.render()` (which internally runs shadow targets, depth prepass, then groups 0, 1, 2 in order), then `post.endFrame()`.
11. Bookkeeping after render, never before: CPU marks per system, GPU ms from the timestamp counter, draw count close-out, triangle estimate summed from terrain, figure, wake, spells, and spray live count, frame sample, spike check, overlay update, and `endFrame()` for input last so pressed-this-frame state survives the whole tick.

## 3. Load-bearing sequence, the short list

- Shaders registered before materials. Sky solved before terrain, figure, wake, spells. Terrain built before character placement, rig ground query, and contact.
- DepthPass creation position is its render scheduling. Registration order is execution order for custom render targets.
- Rendering groups: sky 0, opaque 1, alpha 2, with depth clear disabled for 1 and 2.
- Consumers list for spells is manual and exhaustive. New lit surface, new entry, or it stays unlit by spells with no error.
- Warm-up is not optional polish. Pipelines compile and targets allocate behind the loading screen, plus three real frames, plus `spells.finishWarmUp()` strictly after those frames. Skip it and the cost lands as first-seconds hitches, or spell pipelines that do not exist yet.
- Per frame: input, character, pose, contact, camera, post jitter, sky, shadows, spells, terrain, figure sync, wake, spray, render, bookkeeping. Every adjacent pair above has a stated reason in the comments. Treat comments in this file as contracts, not narration.

## 4. Black-scene lesson

This scene is built to be black by default. Clear colour is near black, ambient is black, there are no stock lights, and every surface lights itself from sky, shadows, and spell consumers passed in by hand. So a black or near-black frame usually means the frame ran and the light path did not, not that rendering stopped.

Diagnostic order when the scene goes black:

1. Is it the clear colour or a rendered black surface? Dark blue-black `(0.02, 0.03, 0.05)` means nothing drew, or post output nothing. Pure black surfaces with a visible sky means materials drew without light.
2. Check boot actually finished. `loading.fail` paths return early, and `boot().catch` reports startup failure. A black canvas with the loading screen gone and no `globalThis.SNOWFLOW` means boot died partway. Check console first.
3. Check sky. If `sky.solve()` did not complete or sun direction is wrong, terrain, figure, wake, and spells all inherit darkness, because all of them take sky as a constructor dependency. Sky is the single point of light failure.
4. Check group and depth setup. Sky must be group 0, terrain group 1, alpha group 2, depth clear off for 1 and 2. Wrong group order can bury the opaque scene under a later clear or let alpha overdraw it.
5. Check the manual wiring that fails silently: spell consumers list, prepass caster registration, `rig.groundAt`, visibility toggles (`showTerrain`, `showCharacter`, `showWake`). None of these throw when missing. They just produce absence.
6. Check warm-up and post. If post passes were not ready or `post.update` runs before the rig moves, TAA and screen-space passes read stale matrices and can smear or black out the composite while the beauty pass is fine. Test by suspecting post last in code, first in symptoms: correct scene, black screen, look at the chain that touches every pixel last.
7. Remember the degrade path: missing float32-filterable only steps the heightfield. It does not black the scene. Do not chase it first.

Rule for SANDWORM 101: in a hand-lit engine, black is information. It tells you which dependency in the boot chain failed to hand light to the next system. Walk the constructor arguments in file order and find the first system that received a dead input.
