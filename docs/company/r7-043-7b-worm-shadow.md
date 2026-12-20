# R7-043 Step 7b Worm Shadow Pass: NaN Guard Audit

Employee 43, round 7. Role: NaN guard auditor. Read only, zero source edits.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/render/shadows.js (full),
src/character/character.js registration and depth factory and warmUp,
src/vfx/surfWake.js registration and depth factory and warmUp and uniform push,
src/shaders/charDepth.vertex.wgsl, wakeDepth.vertex.wgsl,
wakeDepth.fragment.wgsl, terrainDepth.fragment.wgsl, registry.js,
src/main.js boot order and frame loop, controller.js dt guard,
terrain.js height bounds call, crystals.js cascade count.
Fact check: grep for worm in src/ returns zero hits today. Step 7b therefore
depends on Step 7a landing the worm mesh, beauty material, and a shared
placement include first. This note plans the shadow slice on top of that.

## Verdict

GO, with guards. The registration pattern is proven three times over
(character, wake, crystals) and the worm copy is mechanical. The real risk
sits in worm spine maths feeding NaN into a data texture, where it persists
across frames and reaches beauty, depth, and prepass together. Guard the
spine upload and the cascade refit, and 7b stays a small additive diff.

## Teach-back: original shadow cascade registration

### The system (src/render/shadows.js)

- Three cascades, 2048 by 2048 each, splits at 26 m, 95 m, 330 m
  (CASCADE_COUNT, RESOLUTION, SPLITS at lines 29 to 33).
- Depth lands in R32F colour targets cleared to 1.0, so PCSS can run a real
  blocker search with ordinary filtered fetches. Receivers read cascade0/1/2
  textures plus cascadeMatrices, cascadeSplits, cascadeParams, shadowTexel,
  shadowSoftness, shadowBias through lib/shadowLookup.wgsl.
- registerCaster(mesh, makeMaterial, cascades) at line 153: calls the factory
  once per cascade, pushes the mesh into that cascade renderList, binds the
  per-cascade material with setMaterialForRendering, and records materials in
  this.materials and this._perCascade. The cascades argument caps how far out
  a caster draws, counted from the near end.
- update(camera, sunDir) refits every cascade each frame: unproject frustum
  slice corners, bounding sphere, relative radius quantise, texel snapping in
  world space, a solved light-volume depth range from minHeight/maxHeight,
  then setMatrix("lightViewProjection", ...) on every registered depth
  material. That uniform name is the contract. Every depth vertex shader
  declares `uniform lightViewProjection: mat4x4f;` and the JS uniforms list
  carries the same string.
- Terrain registers with no cascade cap, so all three. Character, wake, and
  crystals pass 2. The comment at lines 143 to 149 gives the reason: cascade 2
  texels are about 32 cm, a two-metre figure spans two texels, and skipping
  saves a full re-skin per frame.
- Height bounds come from terrain.js lines 205 to 207:
  setHeightBounds(heightfield.minHeight - 4, heightfield.maxHeight + 6).
  The fitter adds MARGIN 12 m on top when solving backoff.

### Character (src/character/character.js)

- CHAR_CASCADES = 2 (line 38). Constructor registers bodyMesh with
  charDepth and clothMesh with clothDepth, lines 168 to 173. Fur stays out,
  reason written at the site: its shadow lands inside the hood shadow and a
  22-shell alpha-tested depth pass costs real fill.
- _makeDepthMaterial(vertex, cascade, isCloth) lines 263 to 286: ShaderMaterial
  with fragment terrainDepth shared, attributes trimmed to placement only
  (position, boneIdx, boneWt; cloth takes position alone), uniforms
  lightViewProjection plus panelParams for cloth, samplers charTex,
  shaderLanguage WGSL, defines ["CHAR_CASCADE " + cascade] forcing a distinct
  Effect per cascade so each holds its own matrix. backFaceCulling = false.
  Every depth material collects into this._depthMats.
- charDepth.vertex.wgsl runs the identical skinPoint from lib/charSkin.wgsl
  as the beauty pass. Same surface in the depth map as on screen. Only the
  projection matrix differs.
- warmUp() lines 493 to 511 awaits whenReady for beauty, then loops
  _depthMats, then prepass mats. Main awaits figure.warmUp() inside the
  compiling pipelines phase, before the three warm render frames.

### Wake (src/vfx/surfWake.js)

- WAKE_CASCADES = 2 (line 72). One registration at line 149 in the
  constructor, mesh starts isVisible = false, registration still happens.
  Crystals do the same. Precedent: a hidden caster can register at boot and
  Babylon honours visibility inside renderList.
- _makeDepthMaterial(cascade) lines 203 to 226 mirrors the character factory:
  vertex wakeDepth, fragment wakeDepth (its own, because erosion discard must
  match beauty), uniforms lightViewProjection, wakeCount, wakeCols, wakeRows,
  wakeTime, samplers wakeTex, defines ["WAKE_CASCADE " + cascade],
  backFaceCulling = false, static uniforms set once at construction.
- wakeDepth.vertex.wgsl calls the identical wakePoint from lib/wake.wgsl.
  Dynamic uniforms wakeCount and wakeTime get pushed to every depth material
  each frame in _pushUniforms, lines 646 to 649. Any uniform the depth shader
  reads needs a setter in that loop, every frame, or it freezes at boot value.
- warmUp() lines 660 to 674 lays a synthetic straight spine, uploads the data
  texture, sets mesh visible, pushes uniforms, then whenReady on beauty,
  depth, prepass. Warm frames rasterise real triangles. Copy this shape.

## Exact plan for the worm caster

Assumes 7a delivers: worm mesh with shader-placed vertices, beauty material,
shared placement function wormPoint in src/shaders/lib/worm.wgsl registered
as include snowWorm, spine data texture wormTex, module with _depthMats,
warmUp, and a main.js construction site after wake. If 7a ships placement
code inline in the beauty vertex shader, extracting lib/worm.wgsl becomes
the first hunk of 7b, before any registration. Depth and beauty must call
the same function text, per charSkin and wake precedent.

Diff, file by file:

1. New file src/shaders/wormDepth.vertex.wgsl. Includes snowNoise only if
   wormPoint needs it, plus snowWorm. Attributes exactly as beauty placement
   needs (position, plus any spine parameter attribute 7a defines). Uniforms:
   lightViewProjection plus whichever dynamic worm uniforms wormPoint reads
   (wormCount, wormTime, breach01 style values). Sampler wormTex with its
   Sampler pair. Body: world = wormPoint(...); vertexOutputs.position =
   uniforms.lightViewProjection * vec4f(world, 1.0);
2. Fragment: reuse terrainDepth, same as character and crystals. Switch to a
   wormDepth fragment only if beauty discards (mouth interior alpha, erosion)
   and the discard must match, following the wake precedent.
3. registry.js: import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
   add wormDepthVertexShader: depth entry beside wakeDepthVertexShader.
   Add snowWorm to INCLUDES if 7a has yet to register it.
4. Worm module: const WORM_CASCADES = 3; in constructor after mesh and
   beauty material exist:
   shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES);
   _makeDepthMaterial(cascade) copied from surfWake.js lines 203 to 226 with
   names swapped: material "wormDepth" + cascade, vertex "wormDepth",
   fragment "terrainDepth", defines ["WORM_CASCADE " + cascade],
   backFaceCulling = false, wormTex bound once, static uniforms set once,
   push into this._depthMats, return mat.
5. _pushUniforms: loop _depthMats and set every dynamic uniform the depth
   shader declares, mirroring surfWake.js lines 646 to 649.
6. warmUp: synthetic straight spine at full radius (wake _syntheticSpine
   shape), texture upload, mesh visible, _pushUniforms, whenReady beauty,
   then whenReady each _depthMats entry, then prepass if 7a added one.
7. main.js: await worm.warmUp(); inside compiling pipelines, after
   wake.warmUp(), before depthPass.warmUp() and the warm frames. Construction
   order: after shadows exists (line 109) and after terrain, beside wake.
8. NaN guards, section below. Two hunks: spine upload guard in worm module,
   finite guard at top of ShadowSystem.update.

Cascade count call: 3, full set. A worm body metres thick and tens of metres
long spans many 32 cm cascade-2 texels, so its far shadow stays legible where
the character shadow turns to smudge. Splits at 26 and 95 m will cut through
the body during a breach beside the player; receiver cross-fade over the last
12 percent of each split already handles the seam, and gate criteria below
check it visually.

Cost: vertex work equals 3 times lattice vertices per frame, plus fragment
fill inside three 2048 maps bounded by silhouette area, doubled by
backFaceCulling = false. Example lattice 256 by 24 gives about 18k vertex
invocations across cascades, trivial beside the terrain clipmap. Receiver
PCSS cost stays flat; terrain, character, wake already sample all cascades.
Closed-tube backface culling for depth only is a later optimisation, after
the gate passes with the proven setting.

Height headroom check before merge: bounds top equals heightfield max plus
6, fitter margin adds 12. A breach apex rising more than about 18 m above the
highest terrain point risks clipping at the light volume near end and losing
the top of its shadow. Read the 7a breach height; if apex exceeds headroom,
raise bounds once at worm init through shadows.setHeightBounds with the same
min and a raised max, and note the depth-range cost in the commit message.

Buried segments: terrain casts into all three cascades and writes nearer
depth along any light ray entering the ground, so a buried worm segment
loses the depth test and casts no phantom shadow beyond the dune. Still
collapse radius toward zero by burial factor inside wormPoint. It saves
fill, keeps beauty and depth identical, and covers trench and deformation
edge cases where the surface dips.

## NaN guard audit

History, from SNOWFLOW_NOTES.md: dt 0 fed the controller, acceleration
divided by h = 0, lean and carve went NaN, camera roll inherited NaN, view
matrix went NaN, every vertex projected to NaN, HUD stayed live over black.
Guard landed in controller.js line 117: h clamped to 1/240..1/30. Clamp and
damp pass NaN through forever once it enters. The worm adds fresh entry
points. Each one needs a named guard:

1. Spine tangent from duplicate samples. Worm stationary, title idle, or
   freezeTime (main.js line 214 sets dt = 0 under S.freezeTime) can lay
   identical head positions. Tangent = head minus previous, length zero,
   normalize gives NaN, frame basis goes NaN, whole tube collapses to NaN
   vertices in beauty and depth alike. Guard on CPU before upload: compute
   length squared, below 1e-6 keep the previous tangent, initial fallback
   (0, 0, 1). Same for any turn-rate or speed division: clamp h exactly as
   controller.js line 117, reuse the pattern verbatim.
2. Data texture persistence. A single NaN float uploaded into wormTex stays
   until overwritten and poisons every vertex sampling that texel, frame
   after frame. Guard at upload: Number.isFinite check on head position,
   tangent, radius, breach value; on failure skip the upload and keep the
   last good frame. One skipped frame reads as a hitch. One NaN upload
   reads as a black scene hunt.
3. WGSL normalize of degenerate vectors. Spine kink, radius profile hitting
   zero at tail tip, or burial collapse can make cross products zero length.
   Guard with the house style from lib/charSkin.wgsl line 42:
   divide by max(1e-4, length), and clamp radius profile at zero floor with
   max(radius, 0.0). smoothstep edges must differ; equal edges divide by
   zero inside the builtin. Attribute divisions follow wakeDepth pattern:
   x / max(cols - 1.0, 1.0).
4. Cascade refit poison path. shadows.js _fitCascade divides by frustum edge
   length, by (camFar - camNear), by texelWorld, and by fy clamped to -0.0349
   at line 304, so the sun side is guarded. Camera side is exposed:
   Math.max(radius, 0.5) at line 247 passes NaN straight through, radius
   quantise goes NaN, matrices go NaN, setMatrix pushes NaN into every depth
   material, and receiver PCSS samples at NaN uv, which can blacken terrain
   shading far beyond the worm. Add a finite guard at top of update():
   if sunDir or camera position fails Number.isFinite, return early and keep
   last good matrices. Three lines, shadow system scope, belongs in 7b.
5. Depth fragment itself is safe. terrainDepth writes input.position.z.
   NaN vertices clip and drop their triangles, leaving a shadow hole. The
   dangerous direction is receiver side, covered by guard 4.
6. Reserved WGSL words banned as identifiers, per SNOWFLOW_NOTES.md:
   patch, filter, pass, sample, type, match, move, final, common. The patch
   incident killed terrain compile and warmUp rejected. Name things
   wormDepth, WORM_CASCADE, spineT, ringRadius, burial01. Babylon dialect
   varying declarations appear in wakeDepth and stay legal in that dialect;
   keep new varyings minimal anyway since terrainDepth fragment reads none.
7. warmUp discipline: every new material gets whenReady behind the loading
   screen. A depth material compiling inside a render frame was failure
   class 3 in the notes. Synthetic spine at full radius ensures warm frames
   rasterise the tube through all three cascades.
8. Stock materials: zero. ShaderMaterial with ShaderLanguage.WGSL only,
   matching every existing caster. Babylon StandardMaterial has no place in
   a scene with zero stock lights.
9. Uniform contract: every WGSL uniform and sampler appears in the JS
   uniforms and samplers lists, every dynamic one gets a per-frame setter.
   A missing list entry is a compile or bind failure at warmUp, which is
   exactly where we want it caught.

## Screenshot gate criteria (Anthony Chrome, player POV)

1. Breach beside character: worm shadow attached at sand contact line,
   stretching away from sun azimuth 118, length roughly 4.3 times exposed
   height at 13 degree elevation. Character, hood, footprint track visible.
2. Cascade seam shot: worm body crossing the 26 m split, shadow continuous
   across the boundary, no step, doubling, or missing band.
3. Far shot: worm at 100 m plus, shadow still present from cascade 2.
4. Buried or hidden state: no phantom shadow on open sand.
5. Title idle 60 seconds, then click and W: no black scene, shadow tracks
   the moving worm with no lag frame visible.
6. Console clean: zero WGSL compile errors, zero warmUp rejections.
7. Regression frame matching Step 2b plus Step 3 gate: golden ridges,
   hooded character, deep footprint track, SANDWORM title.

## Revert point

One commit for 7b on top of the Step 7a green commit. Registration is purely
additive: reverting the commit removes registerCaster call, depth shader,
registry entry, warmUp lines, and guards, restoring 7a exactly. If the gate
fails, revert first, diagnose from the screenshot, re-land smaller. Last
known green before 7b is the 7a gate commit; before that, Step 2b plus
Step 3 gate passed Dec 20 19:01 HKT per PROGRESS.md.
