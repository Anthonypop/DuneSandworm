# r7-049 Step 7b worm shadow pass, cross-check against r6 notes

Role: cross-checker. Sources read first: SNOWFLOW_NOTES.md, PROGRESS.md,
r6-c-05 (Step 7 worm body design, the only r6 note with a shadow slice),
plus original code in src/render/shadows.js, src/character/character.js,
src/vfx/surfWake.js, src/spells/crystals.js, src/terrain/terrain.js,
src/main.js, src/shaders/charDepth.vertex.wgsl,
src/shaders/wakeDepth.vertex.wgsl, src/shaders/terrainDepth.fragment.wgsl,
src/shaders/lib/shadowLookup.wgsl. No source file edited.

Gate state per PROGRESS.md round 7: Step 2b plus Step 3 PASSED in Anthony
Chrome, Step 4a stillsuit pushing, Steps 5 and 6 pushing. Worm shadow
lands after those gates close, as its own commit with its own screenshot.

## Naming flag from the cross-check

r6-c-05 split Step 7 into 7a pure modules, 7b beauty pass, 7c shadow
casting, 7d prepass. This task calls the shadow pass 7b. Either numbering
works, provided the shadow slice stays isolated from the beauty slice.
Bundling beauty plus shadow into one commit breaks the one system rule in
SNOWFLOW_NOTES.md and muddies the revert. Confirm the slice number with
the CEO before commit, keep the diff below unchanged either way.

## Teach-back: original shadow cascade registration

### ShadowSystem, src/render/shadows.js

- Three cascades, CASCADE_COUNT 3, RESOLUTION 2048, splits 26, 95, 330 m.
  Each cascade is an R32F colour target cleared to far plane 1.0, so
  unwritten texels occlude nothing. Depth lives in colour so PCSS can run
  a real blocker search in lib/shadowLookup.wgsl.
- registerCaster(mesh, makeMaterial, cascades) at line 153: calls the
  factory once per cascade, pushes the mesh onto that cascade renderList,
  binds the per-cascade material with setMaterialForRendering, and files
  each material in _perCascade. One material instance per cascade holds
  its own lightViewProjection matrix, so no mid-frame uniform juggling.
- The cascades argument caps how far out a caster draws, counted from the
  near end. Terrain registers with the default 3. Character, wake, and
  crystals each register 2. The comment at lines 137 to 150 gives the
  reason for the character: cascade 2 texels cover 32 cm, the whole figure
  spans two texels, and skipping saves a full re-skin plus cloth re-solve
  per frame.
- update(camera, sunDir) refits every cascade each frame: frustum slice
  corners, bounding sphere, relative radius quantisation, texel snapping
  of the centre in world space, then a solved light volume depth from
  minHeight and maxHeight. It writes lightViewProjection into every
  registered depth material at the end of _fitCascade. Casters need zero
  per-frame uniform code of their own.
- Height bounds arrive from terrain build: setHeightBounds(minHeight - 4,
  maxHeight + 6) in terrain.js line 205. The fitter adds MARGIN 12 m for
  anything standing proud of the heightfield. Sun elevation 13 degrees
  stays frozen per SNOWFLOW_NOTES.md.

### Character caster, src/character/character.js

- CHAR_CASCADES 2 at line 38. Constructor registers bodyMesh and
  clothMesh at lines 168 to 173, each with a factory calling
  _makeDepthMaterial. Fur stays unregistered: alpha-tested shells, shadow
  lands inside the hood shadow, cost exceeds gain.
- _makeDepthMaterial at line 265: ShaderMaterial, vertex charDepth or
  clothDepth, fragment terrainDepth shared with terrain, uniforms list
  lightViewProjection plus panelParams for cloth, samplers charTex,
  shaderLanguage WGSL, define CHAR_CASCADE plus index forcing a distinct
  Effect per cascade, backFaceCulling false, texture bound once, material
  pushed to _depthMats.
- charDepth.vertex.wgsl runs the identical skinning include as the beauty
  vertex shader and projects by lightViewProjection. Same surface in the
  depth map as on screen, by construction.
- warmUp at line 493: whenReady on body, cloth, fur, then every depth
  material with its mesh, then prepass materials. Compile failures reject
  behind the loading screen with the material name in the label.

### Wake caster, src/vfx/surfWake.js

- WAKE_CASCADES 2 at line 75, registerCaster at line 149, same factory
  shape. _makeDepthMaterial at line 195: vertex wakeDepth, fragment
  wakeDepth with matching erosion discard, uniforms lightViewProjection,
  wakeCount, wakeCols, wakeRows, wakeTime, sampler wakeTex, define
  WAKE_CASCADE plus index, backFaceCulling false.
- Per-frame depth uniforms get pushed in update at lines 643 to 645,
  because wakeCount and wakeTime change. The worm depth shader below
  needs zero such pushes: CPU bend writes world positions into the
  position buffer, so lightViewProjection is the only uniform and
  ShadowSystem already sets it.
- wakeDepth.vertex.wgsl calls the shared wakePoint placement, identical
  surface rule again. Erosion travels into the depth fragment so the
  shadow matches the torn lip the beauty pass draws. The worm tube is
  solid, so the shared terrainDepth fragment suffices, exactly as
  character depth already does.
- warmUp at line 660 lays a synthetic spine, sets the mesh visible, then
  whenReady on beauty, every depth material, prepass. Real triangles
  rasterise during warm-up frames.

### Receiving side

- Terrain, character, wake, crystals, water, spray each declare
  cascadeMatrices, cascadeSplits, cascadeParams, shadowTexel,
  shadowSoftness, shadowBias, samplers cascade0 to cascade2, and include
  snowShadowLookup. Terrain shadowBias is 0.022, character 0.012, wake
  and water 0.03. The worm beauty material from r6-c-05 already carries
  the full receiver list with shadowSoftness 1.5 and shadowBias 0.018.
  Registering the caster is the only missing half. Receivers need zero
  changes: terrain samples all three cascades today, so worm depth in
  cascades 0 and 1 darkens sand through the existing lookup.

## Cross-check verdict on r6-c-05 shadow slice

r6-c-05 slice 7c proposed: wormDepth vertex shader with attribute
position and uniform lightViewProjection, registry entry
wormDepthVertexShader, depth factory plus registerCaster(mesh, factory, 2)
in worm.js, depth materials added to the warmUp whenReady loop. Checked
line by line against the originals above. The shape is correct and
complete. Three findings adjust emphasis, zero findings change the diff:

1. Cascade count rationale differs from the character case. The worm is
   63 m long with radius 1.20 to 1.85 m per r6-c-05 geometry, so in
   cascade 2 at 32 cm per texel the body still spans roughly 8 to 12
   texels across. The character smudge argument fails for the worm. Two
   cascades still suffice for a different reason: the worm travels with
   the rider, head 15 m ahead, tail 48 m behind, camera near the rider,
   so every receiver beside the body sits inside the 95 m cascade 1
   split during play. Watch item: a future distant camera, breach shot,
   or replay view past 95 m loses the worm shadow where terrain samples
   cascade 2. The fix is one constant, WORM_CASCADES 2 to 3, costing one
   extra 2,832-triangle draw into an existing target. Hold 2 for this
   gate, matching every proven caster, and flip only with a screenshot
   showing the pop.
2. Height bounds need zero change. Worm top sits at terrain height plus
   lift plus radius 1.85 m. Bounds already allow maxHeight + 6, and the
   fitter adds MARGIN 12. A later breach slice raising the body well
   above the surface reopens this check.
3. Ghost shadow check belongs in the gate. registerCaster puts the mesh
   on cascade renderLists. Whether isVisible false also removes it from
   shadow rendering decides if setVisible(false) works as the kill
   switch r6-c-05 promised. Wake starts hidden and casts correctly once
   shown, which proves the visible path only. Gate shot 5 below settles
   the hidden path.

## Exact proposed diff, shadow slice only

Precondition: worm beauty slice landed and gated, src/worm/worm.js holds
WormBody with mesh, beauty material, warmUp, setVisible.

1. New file src/shaders/wormDepth.vertex.wgsl, whole content:

   ```wgsl
   // Shadow-pass vertex shader for the worm body.
   // Position buffer already holds world space from the CPU bend,
   // so depth and beauty draw one surface by construction.

   attribute position: vec3f;

   uniform lightViewProjection: mat4x4f;

   @vertex
   fn main(input: VertexInputs) -> FragmentInputs {
       vertexOutputs.position =
           uniforms.lightViewProjection * vec4f(vertexInputs.position, 1.0);
   }
   ```

2. src/shaders/registry.js: one import beside the wake depth imports and
   one map entry wormDepthVertexShader. Fragment reuses the existing
   terrainDepth entry, same pairing as charDepth. Zero new fragment file.
3. src/worm/worm.js constructor, after beauty material creation:

   ```js
   const WORM_CASCADES = 2;
   this._depthMats = [];
   shadows.registerCaster(
       this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES
   );
   ```

   Constructor signature gains shadows if the beauty slice omitted it,
   matching SurfWake(scene, sky, shadows, ...). main.js construction line
   passes shadows in the same position wake receives it.
4. src/worm/worm.js new method, copied from character _makeDepthMaterial
   with worm names:

   ```js
   _makeDepthMaterial(cascade) {
       const mat = new ShaderMaterial(
           "wormDepth" + cascade, this.scene,
           { vertex: "wormDepth", fragment: "terrainDepth" },
           {
               attributes: ["position"],
               uniforms: ["lightViewProjection"],
               samplers: [],
               shaderLanguage: ShaderLanguage.WGSL,
               defines: ["WORM_CASCADE " + cascade],
           }
       );
       mat.backFaceCulling = false;
       this._depthMats.push(mat);
       return mat;
   }
   ```

5. src/worm/worm.js warmUp: after the beauty whenReady, loop _depthMats
   with whenReady(mat, mat.name, [this.mesh, false]), character shape.
   Seed plus update(0, cameraPos) ahead of warmUp stays from the beauty
   slice, so buffers hold real world positions while pipelines compile.
6. Dispose path: depth materials join dispose alongside beauty, wake
   shape at surfWake.js line 699. ShadowSystem.dispose also disposes
   registered materials, so double dispose safety matches existing
   casters. Follow wake exactly.

Zero changes to: shadows.js, terrain, character, wake, main.js frame
loop, settings, sun, exposure. lightViewProjection arrives from
ShadowSystem.update, already called before scene.render every frame and
once inside the warm-up block at main.js line 171.

## Cost

- Two extra draws per frame, 1,477 verts and 2,832 triangles each per
  r6-c-05 counts, into existing 2048 targets. Fill covers the worm
  silhouette only. Vertex work is one matrix multiply, far cheaper than
  character re-skin or wake lattice solve already paid in both cascades.
- Zero new render targets, zero new textures, zero per-frame CPU work
  beyond the existing bend upload. Two pipeline compiles at boot behind
  the loading screen.
- backFaceCulling false doubles fragment touches on the silhouette.
  Closed tube geometry would allow front faces only, and matching the
  proven caster pattern wins over the saving at this triangle count.
  Revisit only with a profile showing shadow fill as a frame cost.

## Risks

### NaN

- Root cause one in SNOWFLOW_NOTES.md: dt 0 fed a division, NaN reached
  camera roll, canvas went black, HUD stayed live. Worm code holds zero
  division by dt per r6-c-05, and this slice adds zero arithmetic at all
  beyond one matrix multiply.
- The live NaN path here is upstream: a NaN spine point writes NaN world
  positions, depth texels store NaN, PCSS blocker search averages NaN
  into the lookup, terrain fragments beside the worm can shade NaN and
  punch black or white patches into the sand. Guard sits in worm update
  ahead of buffer upload: Number.isFinite on station points, reseed
  history and log once on failure, r6-c-05 shape. This slice adds a gate
  shot proving clean sand, plus console check for the guard log.
- dt 0 frames rewrite buffers from current state and cast the same
  shadow. Warm-up update(0, ...) exercises exactly that path at boot.

### Reserved WGSL words

- Banned identifiers from SNOWFLOW_NOTES.md: patch, filter, pass, sample,
  type, match, move, final, common, varying outside Babylon dialect.
  Root cause two was a variable named patch killing terrain compile.
- wormDepth.vertex.wgsl declares position, lightViewProjection, main,
  input only. Every name already compiles in charDepth.vertex.wgsl.
  Screen confirms zero banned words, zero near names.
- Uniform and attribute lists match the WGSL declarations character for
  character in both directions: JS attributes ["position"], uniforms
  ["lightViewProjection"], samplers []. A mismatch risks bind failure at
  warmUp, which the gate catches at boot with the material name logged.

### warmUp

- Every new pipeline joins warmUp: both depth materials, whenReady each,
  label wormDepth0 and wormDepth1. Missing warmUp entry means first
  compile inside a play frame, the stock material failure shape from
  root cause three.
- Registry entry missing gives a boot stall with label, loading screen
  held. Review checks import, map entry, material vertex name as one
  triple before the gate.
- Mesh visible during the three warm-up render frames in main.js, so
  cascade targets rasterise real worm triangles before first play frame.
  shadows.update runs ahead of warmUp, so lightViewProjection holds a
  real matrix during compile.

### Stock materials

- Zero StandardMaterial in the slice. ShaderMaterial with
  shaderLanguage WGSL for both depth materials, fragment shared with
  terrain and character depth. Review grep for StandardMaterial in
  src/worm/ returns empty before gate. Scene holds zero stock lights, so
  a stock material would compile late and shade wrong.

### Shadow quality

- Acne on the hide: worm beauty shadowBias 0.018 from r6-c-05, receiver
  plane gradient plus normal offset in shadowLookup already handle the
  grazing 13 degree sun for character and wake. Acne stripes in the gate
  shot mean tune worm shadowBias first, one numeric literal, zero other
  changes.
- Contact detachment on sand: terrain shadowBias 0.022 stays frozen.
  Shadow edge floating away from the body base convicts cascade fit or
  height bounds, and the fix discussion starts from the screenshot.
- Self-shadow banding along ring grooves is expected at cascade 1 texel
  size near the tail. Judge from the side shot at play distance.

## Screenshot gate criteria

Player POV in Anthony Chrome, real play framing, console open. Build
success and HUD state count for zero. Screenshot decides.

1. Spawn frame, zero input: worm body lit, long cast shadow on sand
   beside the tube running away from the sun azimuth, terrain and sky
   lit, character visible, footprint track visible. Black canvas fails.
2. Side view at play distance: shadow attached at the body base along
   head, rider ring, and tail, edge softness matching character shadow,
   zero acne stripes on hide, zero shadow swimming across two frames.
3. Rear three-quarter ride shot: tail shadow tracks the bend through a
   carve, shadow present past 26 m into cascade 1 territory with zero
   visible split seam across the sand.
4. Loading exit frame: scene lit on first play frame, warmUp finished
   behind loading screen, console free of WGSL errors, whenReady
   timeouts, and NaN guard logs.
5. Kill switch check via console setVisible(false): body and shadow both
   gone, sand clean. A lingering shadow fails the slice and the fix is
   explicit renderList handling, reviewed as its own diff.
6. Regression frame matching the Step 2b plus Step 3 gate shot: golden
   ridges, hooded character, deep footprint track, character shadow
   unchanged.

Fail action: stop, revert this slice only, report screenshot plus console
text. Beauty slice and earlier steps stand proven.

## Revert point

- Revert target: the commit immediately ahead of the shadow slice, which
  holds the gated worm beauty pass on the Step 2b plus Step 3 green base.
  PROGRESS.md round 7 records that gate PASSED, with Step 4a commit
  c0f3038, Step 5 commit eb53fd1, Step 6 pushing.
- Slice footprint for a clean revert: delete wormDepth.vertex.wgsl, drop
  the two registry lines, drop registerCaster plus _makeDepthMaterial
  plus warmUp loop plus dispose lines in worm.js. Receivers and
  ShadowSystem carry zero edits, so revert restores prior rendering
  exactly.
- Fast kill switch ahead of revert: setVisible(false), pending gate
  shot 5 proof that the shadow leaves with the body.
