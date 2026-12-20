# R6 orig-15 Step 7 worm body added module

Verdict: add one worm body module on the wake spine pattern, shaded
with the character custom WGSL pattern, gated by warmUp. Ship beauty
pass first. Shadow cast and prepass follow as own slices.

## Teach-back: original code

Wake, `snowflow-reference/src/vfx/surfWake.js` (764 lines):
- Spine is a ring of past path points. `SPINE_MAX 96`,
  `SPINE_STEP 0.30` m, `LIFE 0.88` s. Live head point rewrites each
  frame. Head freezes once travel passes one step, fresh head seeds
  from the frozen point. History stays a true path record.
- Mesh is a static lattice. `position` holds column, row, side.
  Real shape builds in the vertex shader from a 96 x 3 float data
  texture, rows: point plus distance, right vector plus two
  amplitudes, curl pair plus age. One upload per frame, zero alloc.
- CPU resolves hard choices once per point: amplitude, curl, side
  bias. Shader stays dumb sweep maths. `lib/wake.wgsl` holds the one
  surface function shared by beauty, depth and prepass shaders, so
  all three passes draw the same shape.
- Normal comes from differencing the surface function three times,
  with a length guard: degenerate tail falls back to up vector.
- `warmUp()` lays a synthetic straight spine, uploads it, shows the
  mesh, pushes uniforms, then awaits `whenReady` on beauty, depth
  and prepass materials. Warm frames in main rasterise real
  triangles behind the loading screen.

Character, `src/character/character.js` (520 lines):
- One `ShaderMaterial` per mesh, `ShaderLanguage.WGSL`, explicit
  attribute, uniform and sampler lists. Samplers set once in the
  maker: data texture, `skyLUT`, `cascade0` to `cascade2`.
- `update(dt)` solves pose and uploads the data texture.
  `sync(cameraPos)` pushes uniforms after camera move and shadow
  refit. Split keeps shadow matrices one frame fresh.
- `warmUp()` awaits `whenReady` for body, cloth, fur, every depth
  material and every prepass material, each with its mesh.
- Shadow casters register in the constructor, 2 cascades.
  Prepass casters register via `registerPrepass(depthPass)`.
- Main order: build systems, `figure.registerPrepass`,
  `wake.registerPrepass`, warmUp block lines 173 to 191, three real
  frames, then run loop. Frame order: controller, figure update,
  camera, post, sky, shadows, spells, terrain, `figure.sync`,
  `wake.update`, spray, render.

`core/gpuUtil.js`: `whenReady` polls `isReady`, rejects at 25 s.
A WGSL compile error surfaces as a warmUp rejection behind the
loading screen. That gate caught the reserved word failure class.

## Design: worm body module

New module `src/worm/wormBody.js`, class `WormBody`. Wake shape,
character shading contract.

Spine history:
- `SPINE_MAX 96`, `SPINE_STEP 0.75` m. Ring covers 72 m of path.
- Head point sits 15 m ahead of the controller along facing, at
  terrain height plus spine lift 0.9 m. Body trails the path the
  player already travelled. Rider station sits 15 m behind head.
- Live head rewrites each frame. Commit rule copies wake: freeze
  head after 0.75 m travel, seed new head from frozen point.
- Radius resolves on CPU from distance behind head, keys:
  0 m: 1.85, 15 m: 1.20, 30 m: 1.45, 48 m: 1.05, 63 m: 0.35,
  72 m: 0.05. Rider station radius holds 1.20 m per r5x-c01.
- Data texture 96 x 3 float, nearest, clamp. Row 0: x, y, z,
  distance behind head. Row 1: rightX, rightZ, radius, arc.
  Row 2: lift, ringPhase, age01, 0.
- Restart rule: gap over 0.25 s or teleport over 4 m reseeds a
  synthetic straight spine behind the head. Body stays whole.
  Wake clears its ring on restart; worm reseeds, since a cleared
  ring erases the animal.

Mesh and shader:
- Static lattice, `COLS 128`, `RADIAL 25` (24 plus seam column).
  `position` holds column, radial index, 0. 3,200 verts,
  127 x 24 x 2 = 6,096 tris. Counts go in `mesh.metadata`.
- `src/shaders/lib/worm.wgsl` holds `wormPoint(tex, count, u, q)`:
  Catmull-Rom spine fetch copied from `wakeSpine`, tangent from
  spine difference, right from row 1, up from cross product with
  length guard, ring point equals spine plus radius times
  cos and sin of angle in the right-up plane. Ring groove term:
  radius scale `1.0 - 0.06 * groove`, groove from arc phase.
- `worm.vertex.wgsl` calls `wormPoint` three times for the normal,
  same differencing and up fallback as `wake.vertex.wgsl`.
  Varyings: vWorld, vNormal, vAlong, vAngle, vViewDist.
- `worm.fragment.wgsl` copies the wake light block shape: sun,
  `sunShadow`, `shIrradiance`, aerial inscatter, from includes
  `snowNoise`, `snowShading`, `snowAtmosphere`, `snowShadowLookup`.
  Albedo uniform `wormAlbedo` vec3f, start value (0.42, 0.30, 0.20).
  Groove darkening from vAlong phase. Spell light uniforms stay
  out of slice 7a. `spells.addConsumers` stays untouched.
- Material: `ShaderMaterial` name `wormBody`, vertex `worm`,
  fragment `worm`, attributes `["position"]`, samplers
  `["wormTex", "skyLUT", "cascade0", "cascade1", "cascade2"]`,
  uniforms: viewProjection, cameraPos, wormCount, wormCols,
  wormRows, wormTime, wormAlbedo, sunDir, sunRadiance, shR,
  cascadeMatrices, cascadeSplits, cascadeParams, shadowTexel,
  shadowSoftness, shadowBias, fogDensity, fogHeightFalloff,
  fogStart, aerialStrength, ambientIntensity. Every uniform gets
  a setter in `_pushUniforms`, copied from wake lines 615 to 641
  with names swapped. `backFaceCulling = false`, group 1,
  identity quartet: alwaysSelectAsActiveMesh, isPickable false,
  freezeWorldMatrix, doNotSyncBoundingInfo.

warmUp gate:
- `async warmUp()` copies wake lines 660 to 673: synthetic spine,
  texture upload, mesh visible, push uniforms, await
  `whenReady(this.material, "worm material", [this.mesh, false])`.
- Slice 7b adds depth materials to the same warmUp loop.
  Slice 7c adds the prepass material. Each slice extends warmUp
  in the same diff that adds its material.

## Exact proposed small diff, slice 7a beauty only

| File | Line area | Old value | New value |
|---|---|---|---|
| `src/worm/wormBody.js` | new file | absent | WormBody class, spine ring, lattice builder, material maker, update, warmUp, dispose. About 380 lines. |
| `src/shaders/lib/worm.wgsl` | new file | absent | wormPoint plus wormScalars, about 90 lines |
| `src/shaders/worm.vertex.wgsl` | new file | absent | sweep vertex shader, about 55 lines |
| `src/shaders/worm.fragment.wgsl` | new file | absent | hide shading, about 110 lines |
| `src/shaders/registry.js` | after line 23 wakeLib import | no worm import | `import wormLib from "./lib/worm.wgsl?raw";` |
| `src/shaders/registry.js` | after line 54 wakeFrag import | no worm import | wormVert and wormFrag imports |
| `src/shaders/registry.js` | INCLUDES after snowWake line | no entry | `snowWorm: wormLib,` |
| `src/shaders/registry.js` | SHADERS after wakePixelShader line | no entry | `wormVertexShader: wormVert, wormPixelShader: wormFrag,` |
| `src/main.js` | after line 27 SurfWake import | no worm import | `import { WormBody } from "./worm/wormBody.js";` |
| `src/main.js` | after line 145 wake.registerPrepass | no worm build | `const worm = new WormBody(scene, sky, shadows, character, terrain);` |
| `src/main.js` | warmUp block, after line 180 wake.warmUp | no worm warmUp | `await worm.warmUp();` |
| `src/main.js` | frame loop, after line 251 figure.sync, before line 254 wake.update | no worm update | `worm.update(dt, rig.camera.position);` |

Zero edits to wake, character, terrain, sky, post, settings.
Sun, exposure and palette values stay frozen.

Later slices, own diff and own gate each:
- 7b shadow: `wormDepth.vertex.wgsl` plus `terrainDepth` fragment,
  registerCaster 2 cascades in constructor, warmUp loop extends.
- 7c prepass: `wormPrepass.vertex.wgsl` plus shared `prepass`
  fragment, vMask 0, `registerPrepass(depthPass)` call in main
  after worm build, warmUp loop extends.
- 7d mouth and teeth: extra lattice rows at head station, slot
  value in row 2, fragment branch. Spine and sweep stay fixed.

## Risks

- NaN dt: title gate and freezeTime can feed dt 0. Worm update
  first line: `const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;`
  Clock and travel use step only. Zero division by dt anywhere.
  Head rewrite at dt 0 writes the same finite point. Commit check
  uses distance squared against step squared constant. Shader
  guards: tangent length max with 1e-5, normal length select to
  up vector, count max with 2.0 in every fetch.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common stay banned as identifiers in all three new
  WGSL files. Use scour, grain, ringPhase, headDist, slotId.
  Grep the three files for the banned list before build. The
  terrain lib line 219 warning is the standing example.
- Stock materials: zero StandardMaterial, zero stock lights.
  Scene ambient stays black. One ShaderMaterial, WGSL language
  flag set, same as wake and character makers.
- warmUp: material compiles behind loading screen or boot fails
  loud at 25 s. Synthetic spine guarantees real triangles in the
  three warm frames. A compile error here blocks loading screen
  exit, which is the safe failure shape.
- Uniform contract drift: JS uniform list, WGSL declarations and
  setters must match name for name. Check by grep across the four
  files before build. Spell light names stay out until a slice
  adds declarations plus addConsumers entry together.
- Spine history edge: sharp turn folds the tube through itself.
  Radius 1.85 m against turn radius under 4 m self-intersects.
  Accept for 7a, judge on screenshot, fix with head steering
  limits in a later slice if the fold reads badly.
- Ground clip: spine lift 0.9 m with radius up to 1.85 m puts the
  belly under sand on crests. Reads as burrowing. Judge on gate
  shots before adding terrain height clamping per point.

## Screenshot gate criteria

Player POV in Anthony Chrome, real play, four shots:
1. Title backdrop: scene renders, worm visible, HUD live, canvas
   full colour. This shot covers the black scene failure shape.
2. Spawn still, rear three-quarter: head ahead, tube tapers to
   tail, rings read, belly meets sand with a clean contact line.
3. Ten seconds of travel with one hard turn: body follows the
   travelled path, no fold through the rider, no gap at head,
   tail stays attached.
4. Side view at speed: radius at rider station reads near 1.2 m,
   head radius larger, groove shading visible, shadow side dark
   with sky fill, fog matches terrain at distance.
Console clean in all four. Lean and carve values finite.
Loading screen exits with no warmUp timeout message.
Any black frame, missing tube or NaN freeze fails the gate.

## Revert point

Last green before Step 7: the Step 6 gate commit. Slice 7a revert
equals removing the four main.js lines and the four registry.js
lines. New files stay on disk unimported and inert. Scene returns
to the Step 6 shape exactly, since zero shared files change logic.
