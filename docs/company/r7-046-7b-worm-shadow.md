# R7 046 Step 7b worm shadow pass: performance cost estimate

Role: performance cost estimator. Design note only. Zero source edits.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/render/shadows.js in full,
src/character/character.js caster and warmUp sections, src/vfx/surfWake.js
caster, depth material, uniform push and warmUp sections,
src/spells/crystals.js caster lines, src/terrain/terrain.js caster and
height bounds lines, src/terrain/clipmapMesh.js head, src/shaders/registry.js,
src/shaders/wakeDepth.vertex.wgsl, wakeDepth.fragment.wgsl,
charDepth.vertex.wgsl, terrainDepth.fragment.wgsl,
src/shaders/lib/shadowLookup.wgsl sunShadow, src/main.js boot and warm-up
order, docs/company/r7-031-7a-worm-beauty.md head for the assumed worm shape.
Tree check: src/worm does not exist yet. Step 7b lands after Step 7a beauty
passes its own gate. Gate state per PROGRESS.md: Step 2b plus Step 3 passed
in Anthony Chrome Dec 20 19:01 HKT. Step 4a commit c0f3038 and Step 5 commit
eb53fd1 pushing, gates pending. Step 6 pushing, gate pending.

## Verdict up front

Cheap. Register the worm mesh as a caster into all three cascades, reusing
the exact factory pattern character, wake and crystals already use. Added
cost per frame: 3 draw calls, roughly 14k triangles at the budget below,
zero new render targets, zero receiver-side shader change, zero per-frame
CPU allocation. The existing terrain caster already redraws a clipmap of
about 207k vertices into each of three 2048 square maps every frame. The
worm adds about one percent on top of that shadow-pass vertex load.

## Teach-back: original shadow cascade registration

- src/render/shadows.js lines 1 to 17: hand-rolled cascades. Babylon
  CascadedShadowGenerator stays unused because terrain vertices are grid
  indices and the clipmap vertex shader decides world placement. A generic
  depth pass would render a flat sheet at y equals 0. Depth lands in plain
  R32F colour targets so PCSS can run a real blocker search.
- Constants: CASCADE_COUNT 3, RESOLUTION 2048, SPLITS 26, 95, 330 metres.
  Each map is 2048 by 2048 R32F, 16 MiB, plus its depth buffer. Three maps
  total 48 MiB of colour. Cleared to far plane 1.0, clamp wrap, bilinear,
  refresh every frame, renderList starts empty, pushed into
  scene.customRenderTargets at construction.
- registerCaster(mesh, makeMaterial, cascades) lines 150 to 160: calls the
  factory once per cascade, pushes the mesh into that cascade renderList,
  binds the material via setMaterialForRendering, stores materials in
  this.materials and this._perCascade. The cascades argument caps how far
  out a caster draws, counted from the near end. Default is all three.
- update(camera, sunDir) refits every cascade to the camera frustum slice,
  bounding sphere fit, relative radius quantise, texel snap in world space,
  light volume depth solved from minHeight and maxHeight with MARGIN 12.
  _fitCascade ends by setting lightViewProjection on every material in
  _perCascade for that cascade. A new caster gets its matrices for free.
  Zero new per-frame CPU work beyond three setMatrix calls inside that loop.
- Terrain registration, terrain.js line 83: no cascades argument, so all
  three. One depth material per cascade via _makeDepthMaterial.
  setHeightBounds(heightfield.minHeight minus 4, heightfield.maxHeight
  plus 6) runs inside terrain build, before any later system constructs.
- Character registration, character.js lines 168 to 177: CHAR_CASCADES 2.
  bodyMesh with charDepth vertex shader, clothMesh with clothDepth vertex
  shader, both sharing the terrainDepth fragment shader, which writes
  vec4f(input.position.z, 0, 0, 1). Fur skips caster registration on cost
  grounds, documented in code. Depth factory lines 263 to 282: uniforms
  list lightViewProjection plus panelParams for cloth, samplers charTex,
  shaderLanguage WGSL, defines CHAR_CASCADE plus index so each cascade
  holds a distinct Effect with its own matrix, backFaceCulling false.
  charDepth.vertex.wgsl runs the identical skinPoint include as the beauty
  pass. Shadow surface equals drawn surface by construction.
- Wake registration, surfWake.js line 149: WAKE_CASCADES 2, same reasoning
  as the character. Lattice COLS 128 by ROWS 18, two sides, 4608 vertices,
  8636 triangles. _makeDepthMaterial lines 195 to 218: uniforms
  lightViewProjection, wakeCount, wakeCols, wakeRows, wakeTime, samplers
  wakeTex, defines WAKE_CASCADE plus index, backFaceCulling false.
  wakeDepth.vertex.wgsl runs the identical wakePoint include, and its
  fragment repeats the beauty erosion discard, so the crest shadow matches
  the eroded crest on screen.
- Crystals registration, crystals.js lines 89 to 91: CRYSTAL_CASCADES 2,
  same factory shape again. Three small casters all stop at cascade 1.
  Terrain alone reaches cascade 2 today.
- Uniform push pattern, surfWake.js _pushUniforms lines 645 to 652: the
  beauty material gets cascade matrices, splits, params, shadowTexel,
  shadowSoftness 1.5, shadowBias 0.018. Then a loop pushes wakeCount and
  wakeTime into every depth material and the prepass material. Depth
  materials need every per-frame scalar the shared surface function reads.
  Forgetting one leaves the shadow frozen at warm-up pose while the beauty
  mesh moves. That failure looks like a detached shadow stripe.
- warmUp pattern: character.js lines 493 to 512 and surfWake.js lines 660
  to 676 await whenReady per material with the mesh argument, depth
  materials included. Wake lays a synthetic straight spine first and forces
  the mesh visible, so real triangles rasterise behind the loading screen.
  main.js warm-up order lines 170 to 196: shadows.update, terrain, figure,
  spray, wake, spells, sky, depthPass, post, then three real scene.render
  frames. A WGSL compile error fails loading with a named label inside the
  whenReady timeout, ahead of any player frame.
- Receiver side, shadowLookup.wgsl sunShadow lines 110 to 145: cascade
  pick by view distance, 12 percent cross-fade band, fade to lit across the
  last 15 percent of cascade 2, hard return 1.0 beyond 330 m. PCSS in
  lib/shading.wgsl runs 8 blocker taps plus 12 filter taps. Terrain,
  character, cloth, fur, wake, spray and crystals already call sunShadow.
  A worm caster therefore shadows sand, character and wake with zero
  receiver edits and zero added fragment taps anywhere.

## Cost estimate, worm caster

Assumed worm geometry from the Step 7a pattern: swept tube from a spine
data texture, static lattice, vertex shader places every vertex. Budget
cap for this estimate: 96 rings by 24 radial steps, 2304 vertices, about
4608 triangles, radius 2 to 3 m, visible length 60 to 100 m. If Step 7a
lands a bigger lattice, scale the triangle line linearly. Even double the
budget stays trivial against the terrain caster.

| Item | Existing shadow pass | Worm addition |
| --- | --- | --- |
| Draw calls per frame | terrain 3, body 2, cloth 2, wake 2, crystals 2 | plus 3 |
| Triangles per frame | terrain clipmap about 350k to 410k per cascade, times 3 | about 4.6k per cascade, times 3, about 14k total |
| Vertex work | terrain displacement plus heightfield fetches, 207k vertices times 3 | 2304 vertices times 3, a few spine textureLoad reads each, same shape as wakePoint |
| Fragment work | terrain covers most of each 2048 square map, 4.19M texels per cascade | worm silhouette only. Typical breach covers a small slice of cascade 0 and 1. Worst case, worm filling half of cascade 0, about 2M simple depth writes of one float |
| Memory | 3 maps at 16 MiB colour plus depth buffers | zero new targets. Three ShaderMaterial instances and one vertex shader source |
| CPU per frame | cascade refit plus setMatrix per registered material | three extra setMatrix calls inside the existing loop, plus the worm scalar push loop over 3 depth materials |
| Compile cost | every pipeline behind loading screen | 3 depth Effects, distinct via define, compiled in worm warmUp |

Frame time estimate: under 0.1 ms typical on a desktop GPU, under 0.3 ms
in the worst-case cascade 0 fill. Reasoning: the fragment shader is the
shared terrainDepth one-liner, early depth testing against terrain depth
already in the map rejects most worm fragments behind dunes, and the
vertex count is two orders of magnitude under the terrain caster. Treat
these as estimates to confirm at the gate with the frame overlay, per the
cost-estimator role. No measurement exists yet because the worm mesh does
not exist yet.

Why three cascades for the worm, where character, wake and crystals use
two: size. The shadows.js registerCaster comment puts cascade 2 at 32 cm
per texel, where a two-metre figure spans about six texels and reads as a
grey smudge. A worm body 4 to 6 m across spans 12 to 19 texels, and its
length runs tens of metres. Its shadow stays legible across the full
330 m cascade 2 range, and a distant breach shadow on a dune face is
exactly the read that sells scale before the body crests into view. Cost
of the third cascade is one extra 4.6k triangle draw. Pay it.

One cost to refuse: a fourth cascade, higher resolution, or a dedicated
worm shadow map. The shadows.js header already prices a fourth cascade as
milliseconds nobody can see, and aerial perspective compresses contrast
past 330 m. Step 7b changes zero cascade constants. SPLITS, RESOLUTION
and CASCADE_COUNT stay frozen.

## Exact proposed diff, Step 7b only

Precondition: Step 7a worm beauty module exists with src/worm/worm.js,
a shared surface include src/shaders/lib/worm.wgsl exposing wormPoint,
a spine texture, a lattice mesh with identity world matrix, and a warmUp
method already awaited in main.js. Step 7b then touches three files.

1. New file src/shaders/wormDepth.vertex.wgsl, about 20 lines, modelled on
   wakeDepth.vertex.wgsl. Include the same worm surface include the beauty
   vertex shader uses. Attributes and uniforms mirror the beauty vertex
   shader, with viewProjection swapped for lightViewProjection. Fragment
   stage reuses terrainDepth, exactly as charDepth and clothDepth do. If
   the beauty pass discards any fragment, for example a dissolving tail,
   the depth pass needs its own fragment repeating that discard, modelled
   on wakeDepth.fragment.wgsl. Decide from the 7a beauty shader at diff
   time. A solid tube takes the shared fragment.

2. src/shaders/registry.js, two lines: one import of
   wormDepth.vertex.wgsl raw, one store entry wormDepthVertexShader.
   Zero new fragment entry when reusing terrainDepth.

3. src/worm/worm.js, about 30 lines:
   - const WORM_CASCADES equals 3 near the other lattice constants.
   - this._depthMats equals empty array in the constructor, then
     shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c),
     WORM_CASCADES). Constructor receives shadows the same way Character,
     SurfWake and Crystals receive it.
   - _makeDepthMaterial(cascade) copying the wake factory: ShaderMaterial
     name wormDepth plus cascade, vertex wormDepth, fragment terrainDepth,
     attributes list matching the lattice, uniforms list
     lightViewProjection plus every per-frame scalar wormPoint reads,
     samplers list with the spine texture name, shaderLanguage WGSL,
     defines WORM_CASCADE plus cascade, backFaceCulling false, texture
     bound once, static floats set once, material pushed to _depthMats.
   - Uniform push loop beside the beauty push, copying surfWake.js lines
     645 to 648: every per-frame scalar goes into every depth material
     each frame the beauty material receives it.
   - warmUp extension: synthetic straight spine laid, texture uploaded,
     mesh forced visible, uniforms pushed, then whenReady awaited for each
     depth material with the mesh argument, labels wormDepth0 to 2.

Zero edits to src/render/shadows.js, src/terrain/terrain.js,
src/core/settings.js, receiver shaders, sun values, exposure. main.js
stays untouched when 7a already wired construction and warmUp await. If
7a shipped without a warmUp await, adding await worm.warmUp() after
await wake.warmUp() in main.js joins this diff as one line.

## Risks

- NaN guard. Spine data feeds wormPoint in beauty, prepass and now three
  depth passes. A NaN spine entry drops triangles in every pass at once,
  leaving a hole in the body and a matching hole in its shadow. Guards,
  copied from existing code: worm update clamps dt ahead of any division,
  same rule as the 4ebf2bc controller guard, since dt 0 division is the
  proven black-scene cause in SNOWFLOW_NOTES. Shader side divides by
  max(length, 1e-8) and selects an up vector under a cross-length
  threshold, copying wake.vertex.wgsl. CPU side checks Number.isFinite on
  spine head values ahead of texture upload and holds the last good spine
  on failure. Warm-up synthetic spine guarantees valid data in the first
  rendered frames, ahead of any real update.
- Height volume clipping. _fitCascade solves light depth from minHeight
  and maxHeight, set from the heightfield with plus 6 m headroom, plus
  MARGIN 12 absorbing anything standing proud of the baked field. A breach
  apex rising more than roughly 18 m over the local heightfield maximum
  risks clipping at the light near plane, showing a flat-topped shadow
  with the apex shadow missing. Mitigation order: first gate shot at full
  breach height checks for the flat top. Only on evidence, widen via
  shadows.setHeightBounds(shadows.minHeight, shadows.maxHeight plus apex
  allowance) in the worm constructor, which runs after terrain build.
  Widening stretches the PCSS depth range in cascadeParams for every
  receiver, so it needs its own screenshot comparison. Prefer capping
  breach height inside the existing margin.
- Submerged shadow leak. Sun elevation 13 degrees throws long shadows. A
  worm body travelling under a dune can still write depth into a cascade
  where terrain depth along the light ray fails to cover it, printing a
  shadow stripe on a sunlit dune face with no visible caster. Mitigation:
  one visibility flag drives beauty and caster together, mesh.isVisible
  false while fully submerged, true from first emergence. Wake already
  relies on isVisible gating its caster registration. Gate shot with the
  worm submerged proves the stripe stays absent.
- Reserved WGSL words. Banned identifiers per SNOWFLOW_NOTES: patch,
  filter, pass, sample, type, match, move, final, common. Spine code
  invites the word sample for a spine entry. Name spine entries spinePt,
  ringPt, headPt instead. A reserved word fails compile, warmUp rejects,
  loading screen hangs with a named label. The warmUp gate catches it
  ahead of the player, and the fix is a rename.
- warmUp completeness. Every depth material gets a whenReady await with
  the mesh argument, mesh visible, synthetic spine uploaded. Skipping one
  cascade compiles that pipeline inside a live frame, the exact hitch
  warmUp exists to prevent, and a compile error then surfaces mid-game.
  The per-cascade define forces three distinct Effects, so all three need
  their own await, same as character and wake loops.
- Stock materials. ShaderMaterial with shaderLanguage WGSL only. Zero
  StandardMaterial, zero CascadedShadowGenerator, zero stock lights. The
  scene has no stock lights, and stock material first-compile inside
  render frames is ranked cause 3 of the black scene in SNOWFLOW_NOTES.
- Uniform list mismatch. Every uniform declared in wormDepth.vertex.wgsl
  appears in the JS uniforms list with a setter, and every sampler in the
  samplers list with a bound texture. The shared wormPoint include may
  declare uniforms of its own. Copy the beauty material lists and swap
  only the projection uniform, then diff the two lists by eye at review.
- Shadow acne and peter-panning on the worm itself. Receiver bias values
  shadowBias 0.018 to 0.022 and shadowSoftness 1.5 to 1.8 were tuned for
  terrain, character and wake. The worm beauty material from 7a carries
  its own pair. Self-shadow striping on the tube flank or a detached
  contact shadow at the sand line means retuning the worm pair only.
  Terrain values stay frozen.
- Backface culling. Depth material keeps backFaceCulling false, matching
  every existing caster. A tube viewed from the sun side with culling on
  would write far-side depth and shrink the shadow. Cost of both faces at
  4.6k triangles is negligible.

## Screenshot gate criteria, Anthony Chrome, player POV

1. Breach shot: worm arched out of the sand with sun to the side. A dark
   shadow band lies on the sand offset from the body along the sun azimuth
   direction, soft edged, connected at the sand contact line, full apex
   shadow present with a rounded top. Flat-topped shadow fails.
2. Distance shot: worm breaching 100 m plus from camera. Shadow still
   visible on the dune face, proving cascade 2 registration. Shadow
   vanishing past 95 m means the cascades argument regressed to 2.
3. Submerged shot: worm fully under, trench or mound visible. Zero shadow
   stripe on surrounding sunlit sand. Any stripe fails.
4. Character shot: character standing inside the worm shadow band.
   Character and footprint track darken inside the band, proving receiver
   side pickup with zero receiver edits.
5. Regression shot: spawn view matching the Step 2b plus Step 3 gate
   frame. Golden ridges, hooded character, footprint track, no black
   scene, HUD live. Frame overlay reading recorded in the step report for
   the cost estimate check.
6. Motion pair: two frames seconds apart during a breach. Shadow tracks
   the body with zero lag stripe left behind, proving the depth uniform
   push loop runs per frame.

Pass rule: all six hold in Anthony Chrome. Any black frame, missing
shadow, flat-topped shadow, submerged stripe or detached shadow fails the
gate and triggers revert.

## Revert point

Revert to the last green commit ahead of Step 7b, which is the Step 7a
worm beauty gate commit once it passes. Until 7a exists, the known green
floor is the Step 2b plus Step 3 gate state, commits cbfb94a and 86ed9a8,
with Step 4a c0f3038 and Step 5 eb53fd1 awaiting their gates. Step 7b is
one commit, own push, own gate, per SNOWFLOW_NOTES safe diff rules. The
diff is additive registration plus one shader file, so revert restores the
7a state exactly, worm visible with terrain and character shadows intact.
