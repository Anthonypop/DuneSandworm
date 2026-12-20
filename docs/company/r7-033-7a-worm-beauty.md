# R7-033 Step 7a Worm Beauty Pass: NaN Guard Audit and Design Note

Role: NaN guard auditor. Design only. Zero source edits in this slice.
Gate state entering the slice: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome (sand dunes, golden ridges, hooded character,
footprint track, no black scene). Step 4a stillsuit palette pushing now.
Sources read first: SNOWFLOW_NOTES.md, PROGRESS.md, then the original
wake-spine code (src/vfx/surfWake.js, src/shaders/lib/wake.wgsl,
src/shaders/wake.vertex.wgsl), the character-geometry pattern
(src/character/build.js, src/character/character.js warmUp), the boot
sequence (src/main.js warm-up block), src/core/gpuUtil.js, and the r5
worm geometry study (docs/company/r5-06-worm-geometry.md).

## Verdict in one paragraph

Step 7a ships as one new self-contained system copied from the wake:
a CPU spine-history ring, a 3-row float data texture, a static lattice
mesh whose position attribute carries indices only, one shared WGSL
library defining the surface, and three ShaderMaterial pipelines
(beauty, shadow depth, depth prepass) warmed behind the loading screen.
The worm body is a lofted tube in the character-geometry sense: rings
around a spine, radius profile resolved on the CPU, ring ridges shaded
in the fragment stage. The NaN audit verdict: the wake pattern is safe
to copy only with four added guards, because the worm spine differs
from the wake spine in the one way that matters. The wake head follows
the player and hides itself whenever amplitude collapses. The worm is
always on screen, breaches near vertical, and owns a long history ring
that starts life full of zeros. Every guard below exists to keep a
zero, a duplicate, or a dt of 0 from reaching a normalize, a division,
or the data texture. One poisoned sample in the texture poisons every
vertex that reads it, every frame, until the ring overwrites it. That
persistence is the whole risk class, and it matches the black-scene
root cause in SNOWFLOW_NOTES.md: NaN entered once through a dt 0
division, then clamp and damp passed it through forever.

## Teach-back: the original code being copied

### Wake spine (src/vfx/surfWake.js)

- Ring of SPINE_MAX 96 samples, one committed every SPINE_STEP 0.30 m
  of travel. Parallel Float32Arrays hold x, y, z, rightX, rightZ,
  travel odometer, laid clock, strength, carve. Zero allocation per
  frame; scratch vectors live at module scope.
- The head sample rewrites every active frame and freezes once the bow
  has travelled a full step from the previous fixed sample. The new
  live slot is seeded by copying the sample it follows, so a frame
  where the head is unwritten still reads as a valid spine. This seed
  copy is a NaN guard in disguise: the ring never exposes a raw zero
  slot to the shader while count says it is live.
- _maybeRestart drops the whole spine (count = 0) when a new run starts
  more than 0.25 s after the last sample. Reconnecting across a stop
  would sweep a wall across unrelated ground. For the worm the same
  rule prevents a tube stretched across a teleport or a path reset.
- _retire drops tail samples older than LIFE 0.88 s. _resolve walks
  newest first, computes per-side amplitude and curl on the CPU, and
  writes a 96 x 3 RGBA float texture: row 0 position plus distance,
  row 1 right vector plus amplitudes, row 2 curls plus age. Decisions
  that need agreement across sides happen once on the CPU and ship as
  resolved numbers. The shader never re-derives them.
- Visibility gate: mesh.isVisible requires count >= 2 and maxAmp > 0.01.
  A NaN amplitude fails the greater-than test and hides the mesh. The
  wake gets this protection free. The worm needs the equivalent gate
  written on purpose, since its amplitude equivalent (radius) stays
  large by design.
- The right vector is stored from heading trig: rx = cos(facing),
  rz = -sin(facing). It is unit length by construction and never comes
  from a cross product. This is the single most important line to copy.
  A breaching worm tangent points near vertical, parallel to world up,
  and any frame built from cross(up, tangent) degenerates exactly at
  the hero moment of the shot.
- warmUp lays a synthetic straight spine (_syntheticSpine, 24 samples),
  uploads the texture, forces mesh visible, pushes uniforms, then
  awaits whenReady for beauty, each depth material, and prepass. The
  warm-up frames rasterise real triangles, so pipeline compile happens
  behind the loading screen with valid data in the texture.

### Wake WGSL (src/shaders/lib/wake.wgsl, wake.vertex.wgsl)

- One shared library defines the surface. Beauty, depth, and prepass
  vertex shaders all call wakePoint, so the shadow shape and the drawn
  shape agree by construction.
- wakeSpine is Catmull-Rom through four texture samples with clamped
  indices. wakeScalars blends per-side scalars with a smoothstep
  weight for C1 continuity. Count is floored with max(count, 2.0) so
  the parameter mapping never divides by a zero span.
- wakePoint normalizes the stored right vector:
  normalize(textureLoad(tex, vec2i(i1, 1), 0).xy). With a zero right
  vector this returns NaN in WGSL, and the NaN spreads to the vertex
  position. The wake survives because every live slot carries trig
  right vectors and count gates the rest. The worm copies the storage
  pattern and adds a length floor in the shader as belt and braces.
- Vertex normals come from differencing wakePoint, with the difference
  offset flipping sign past the midpoint so the pair never straddles a
  clamp. A zero-length cross product falls back to up through select
  with a length threshold: N = select(up, N / max(nl, 1e-8), nl > 1e-7).
  Copy this exact guard shape for the worm tube, where head and tail
  radius taper to near zero and ring vertices converge.
- Lattice position is (column, row, side). Column and row divide by
  max(cols - 1.0, 1.0) and max(rows - 1.0, 1.0). Every division in the
  vertex shader carries a floored denominator. The worm shader keeps
  that rule for every division it adds.

### Character geometry (src/character/build.js)

- Surfaces are lofted tubes through ring tables. loft derives each
  ring section plane from neighbour direction, closed rings share the
  seam vertex through (s + 1) % SEG, UVs are metres of surface, aux
  carries (materialId, bakedOcclusion), and one area-weighted
  smooth-normal pass derives normals. computeNormals floors the length
  with || 1 before dividing. loft floors axis length and section axis
  length the same way. The original code floors every normalize it
  writes by hand. The worm CPU code follows the same habit.
- finishSkinned upload contract: static buffers, alwaysSelectAsActiveMesh,
  isPickable false, freezeWorldMatrix, doNotSyncBoundingInfo. The
  vertex shader places every vertex, the CPU bounding box is fiction,
  frustum culling stays off. The wake lattice mesh uses the identical
  four lines. The worm mesh uses them too.
- character.js warmUp awaits whenReady per material with its mesh.
  main.js awaits every system warmUp inside the compiling-pipelines
  phase, then renders three real frames, then starts the loop. The
  worm joins that await chain. A worm material that first compiles
  during gameplay repeats the stock-material failure ranked third in
  SNOWFLOW_NOTES.md.

### The dt rule already in tree

controller.js update clamps h = min(max(dt, 1/240), 1/30) with the
comment naming the black scene. main.js still produces dt = 0 when
S.freezeTime is set, and dtMs clamps at 100 ms. The worm update
receives the same dt. Worm motion integration clamps its own h the
same way and never divides by dt anywhere. Speed comes from authored
path parameters, never from distance over dt.

## NaN audit: every entry point on the worm path

Ranked by blast radius. Each row names the source, the mechanism, and
the guard that closes it. Guards G1 to G6 are defined after the table.

1. Unwritten history ring. Float32Array starts as zeros. A worm ring
   of 256 samples uploaded before seeding puts 256 copies of the
   origin with zero right vectors into the texture. Catmull-Rom
   through origin points plus normalize(vec2f(0,0)) yields NaN vertex
   positions across the whole tube. Guard: G1 seed every slot at
   construction and in warmUp, G4 count gate, G5 shader length floor.
2. Duplicate consecutive samples. A stationary or slow head commits
   identical positions. Tangent from p2 - p0 collapses toward zero,
   arc-length division by segment length explodes, ring frames flip.
   The wake avoids this by committing only after 0.30 m of travel.
   Guard: G2 commit-on-travel with a minimum step, head rewrite in
   place between commits, seed copy on commit.
3. Vertical breach tangent. cross(up, tangent) length goes to zero as
   the worm breaches. Any frame derived that way produces NaN or a
   spinning ring at the visual peak. Guard: G3 stored right vector
   from heading trig, parallel-transported on the CPU, never crossed
   with up in the shader.
4. dt 0 and freezeTime. Heading integration, undulation phase, and
   breach timing all consume dt. A division by dt or a damp with dt 0
   repeats the original black scene inside the worm, and a NaN heading
   writes NaN into every later history sample. Guard: G6 clamped h,
   zero divisions by dt, finite check at the write boundary (G1).
5. Clamp helpers pass NaN through. clamp01 and clampRange in
   surfWake.js use comparisons; NaN fails both comparisons and returns
   NaN unchanged. smoothstep01 inherits this. Any worm code that
   clamps a possibly-NaN value and trusts the result is unguarded.
   Guard: G1 finiteOr at the single write choke point, before clamps.
6. Radius taper to zero. Head and tail rings converge to the spine.
   Differenced normals degenerate, and fragment ring-ridge shading
   divides by radius or arc spacing. Guard: radius floor 0.02 m in the
   CPU resolve, wake-style select fallback for the normal, floored
   denominators in fragment maths.
7. pow and sqrt domains. Ring ridge profile via pow(sin(...), k) with
   a negative base and fractional exponent returns NaN in WGSL.
   sqrt of a negative from a squared-length subtraction does the same.
   Guard: clamp bases with max(x, 0.0) before pow and sqrt; prefer
   integer exponents written as multiplies.
8. acos and atan2 domains. Heading from atan2(0, 0) is undefined when
   the path derivative vanishes at a loop seam. acos of a dot product
   at 1.0000001 returns NaN. Guard: heading integrated from authored
   turn rate, never recovered from a zero derivative; dot clamped to
   [-1, 1] before any acos, and 7a needs no acos at all.
9. Path loop seam and teleport. A looping breach path wraps position
   from end to start. History samples before the wrap plus head after
   the wrap sweep a tube across the map, and a large jump makes
   Catmull-Rom overshoot wildly. Guard: G2 restart rule copied from
   _maybeRestart plus a jump test: head farther than 4 steps from the
   previous sample resets count to 0 and reseeds.
10. Terrain heightAt. Spine y samples terrain.heightAt. A NaN height
    at an out-of-range x, z writes NaN y into history. The breach path
    stays inside the play area by authoring, and G1 finiteOr replaces
    a non-finite y with the previous sample y.
11. Texture upload timing. dataTex.update before the first resolve
    uploads zeros. Guard: constructor seeds, warmUp synthetic spine
    uploads, first real update overwrites. Same order as wake.
12. Camera contagion. 7a keeps the worm out of camera, controller,
    and rig maths entirely. A NaN worm then costs one invisible or
    garbled tube. It can never black the scene, because viewProjection
    never reads worm state. Riding (Step 8) reopens this audit.

### The six guards, exact form

- G1 Write-boundary sanitise. One function writes history samples.
  Every field passes finiteOr(v, fallback) where fallback is the
  previous sample field, or the seeded start pose for sample zero.
  finiteOr is Number.isFinite(v) ? v : fallback. Sanitising happens
  once, at write time, so the texture only ever holds finite floats
  and every later reader stays simple.
- G2 Commit discipline. Head rewrites in place each frame. Commit
  only after WORM_STEP 0.45 m of travel from the last fixed sample.
  On commit, seed the new head slot by copying the frozen sample.
  Restart (count = 0, reseed) when age gap exceeds 0.25 s or head
  jump exceeds 4 * WORM_STEP.
- G3 Stored frame. Right vector from heading trig on the CPU,
  parallel-transported through the breach: each committed sample
  rotates the previous right by the heading change and re-orthogonalises
  against the tangent with a floored length. Shader reads right and
  tangent basis from the texture and never crosses with world up.
- G4 Visibility and count gate. Mesh visible only when count >= 4 and
  resolved head radius is finite and greater than 0.01. During warmUp
  the synthetic spine satisfies the gate with authored finite data.
- G5 Shader length floors. Every normalize becomes v / max(length(v),
  1e-5) with a select fallback where a direction matters. Every
  division denominator gets max(den, 1e-5) or the wake pattern
  max(n - 1.0, 1.0). pow and sqrt bases get max(x, 0.0).
- G6 dt discipline. h = min(max(dt, 1/240), 1/30) at worm update
  entry, mirroring controller.js. Phase and heading integrate with h.
  Zero divisions by dt or h anywhere in worm code. freezeTime then
  freezes the worm cleanly instead of poisoning it.

## Exact module plan for Step 7a

Scope fence for 7a: beauty only. One worm on an authored looping
breach path near spawn, visible from the start framing. No player
tracking, no mouth interior, no teeth, no riding, no spice, no audio,
no deformation brushes. Those land in later slices with their own
gates. Path authoring keeps the worm inside the play area and clear
of the spawn track so the Step 2b plus Step 3 gate composition stays
readable in the same screenshot.

New files:

1. src/worm/sandworm.js
   Class Sandworm. Constructor(scene, sky, shadows, terrain).
   Spine ring WORM_MAX 256 samples at WORM_STEP 0.45 m, about 115 m
   of body history. Parallel Float32Arrays: x, y, z, rightX, rightY,
   rightZ, tanX, tanY, tanZ, arc, radius, laid. Right and tangent are
   full vec3 because the breach leaves the ground plane; the wake
   vec2 right suffices only for a ground-hugging sheet.
   Data texture 256 x 4 RGBA float, nearest, clamp:
   row 0 (x, y, z, arc metres from head)
   row 1 (rightX, rightY, rightZ, radius metres)
   row 2 (tanX, tanY, tanZ, ringPhase 0..1)
   row 3 (aoBake, sandTint, breach01, unused 0)
   Lattice mesh: WORM_COLS 192 along body, WORM_ROWS 28 around
   circumference, position attribute (column, row, 0). Indices wrap
   the seam with (s + 1) % WORM_ROWS, character-loft style, so the
   seam shades smooth. Mesh flags copy buildLattice exactly:
   alwaysSelectAsActiveMesh, isPickable false, freezeWorldMatrix,
   doNotSyncBoundingInfo, renderingGroupId 1.
   Radius profile resolved on CPU in _resolve: head taper over the
   first 6 m, full radius 2.6 m through the trunk, tail taper over
   the last 18 m, floor 0.02 m. Ring ridge amplitude also resolved
   CPU-side into row 3 aoBake so fragment shading stays arithmetic.
   Methods: update(dt, cameraPos), warmUp(), registerPrepass(depth),
   setEnabled(v), dispose(). Internal: _writeHead, _commit, _restart,
   _resolve, _pushUniforms, _syntheticSpine, _makeMaterial,
   _makeDepthMaterial. Allocation per frame: none.
   Path: authored breach loop. Head follows a closed spline circuit
   with a raised arc segment; heading from spline derivative with
   floored length, turn rate clamped. Undulation adds a lateral sine
   offset to spine points behind the head, amplitude growing with arc
   distance, phase integrated with clamped h (G6).

2. src/shaders/lib/worm.wgsl
   Include name snowWorm. Functions: wormSpine (Catmull-Rom, copied
   shape from wakeSpine), wormFrame (reads right and tangent rows,
   applies G5 floors, builds binormal as cross(tangent, right) with
   select fallback), wormScalars (radius, arc, ringPhase, ao with
   smoothstep blend), wormPoint (spine plus ring offset:
   right * cos(a) * r + binormal * sin(a) * r, ring ridge radial
   modulation from ringPhase), wormEroded omitted in 7a; the tube is
   a closed solid and erosion belongs to a later slice if ever.
   Identifier discipline: wormSeg, wormArc, wormRing, wormRad. Banned
   reserved words from SNOWFLOW_NOTES.md stay out: patch, filter,
   pass, sample, type, match, move, final, common. The word sample
   is the trap here; spine entries are called entries or points in
   WGSL, never sample.

3. src/shaders/worm.vertex.wgsl and worm.fragment.wgsl
   Vertex: attributes position only. Varyings vWorld, vNormal, vArc,
   vRing, vAO, vViewDist. Normals by differencing wormPoint with the
   wake sign-flip offsets and select fallback. Fragment: sand-brown
   segmented hide. Base albedo from uniform wormAlbedo, ring grooves
   darkened by ringPhase, dorsal lightening, ventral sand dusting by
   world normal y, sky SH ambient, sun plus shadow cascades, aerial
   inscatter, spell lights. Includes snowNoise, snowShading,
   snowShadowLookup, snowAtmosphere, snowSpellLights, mirroring
   char.fragment.wgsl and wake.fragment.wgsl wiring.

4. src/shaders/wormDepth.vertex.wgsl, wormDepth.fragment.wgsl,
   wormPrepass.vertex.wgsl, wormPrepass.fragment.wgsl
   Depth pair mirrors wakeDepth: lightViewProjection, wormCount,
   wormCols, wormRows, wormTime, sampler wormTex, per-cascade define
   WORM_CASCADE n. Prepass mirrors wakePrepass. Both call wormPoint
   from the shared library. Shadow cascades: registerCaster with 2
   cascades, same reasoning as wake WAKE_CASCADES.

Edited files, exact touch points:

5. src/shaders/registry.js
   Import wormLib plus six shader sources. INCLUDES gains
   snowWorm: wormLib. SHADERS gains wormVertexShader,
   wormPixelShader, wormDepthVertexShader, wormDepthPixelShader,
   wormPrepassVertexShader, wormPrepassPixelShader. Registration
   order in the file follows the wake block.

6. src/main.js
   Import Sandworm. Construct after wake, before spells, so spell
   consumer registration can include worm.material in the same edit
   if the CEO wants spell light on the hide in 7a; otherwise leave
   consumers untouched and add in the spells slice. Call
   worm.registerPrepass(depthPass) beside wake.registerPrepass.
   In the warm-up block, await worm.warmUp() immediately after
   await wake.warmUp(). In the run loop, worm.update(dt,
   rig.camera.position) beside wake.update, before spray.update.
   Boot DOM ids untouched. dt production untouched.

7. PROGRESS.md and SNOWFLOW_NOTES.md
   One step-log line each after the gate passes, per house habit.

Zero edits to: controller.js, camera, terrain, deformation, sky,
post, settings defaults, character files. Sun azimuth 118, elevation
13.0, intensity 4.2, exposure 0.105 stay frozen. Worm palette values
are new uniforms, tuned inside the worm fragment only.

## WGSL contract, exact

Beauty material ShaderMaterial name sandworm, vertex worm, fragment
worm, shaderLanguage WGSL, backFaceCulling true (closed tube; the
wake and character set false because their surfaces are open sheets).
Attributes: ["position"].
Uniforms: viewProjection, cameraPos, wormCount, wormCols, wormRows,
wormTime, wormAlbedo, wormGroove, sunDir, sunRadiance, shR,
cascadeMatrices, cascadeSplits, cascadeParams, shadowTexel,
shadowSoftness, shadowBias, fogDensity, fogHeightFalloff, fogStart,
aerialStrength, ambientIntensity, plus SPELL_LIGHT_UNIFORMS spread.
Samplers: wormTex, skyLUT, cascade0, cascade1, cascade2.
Every uniform in the list is declared in WGSL with matching type, and
every WGSL uniform appears in the list. _pushUniforms sets each one
every visible frame; wormCols and wormRows set once at construction,
mirroring wakeCols and wakeRows. viewProjection stays Babylon-bound,
never hand-set, so prepass jitter alignment holds.
Depth materials: attributes ["position"], uniforms
lightViewProjection, wormCount, wormCols, wormRows, wormTime,
samplers ["wormTex"], defines ["WORM_CASCADE " + cascade].
Prepass material: attributes ["position"], uniforms viewProjection,
wormCount, wormCols, wormRows, wormTime, samplers ["wormTex"].
Texture sampler declarations follow the wake pattern: var wormTex:
texture_2d<f32> plus var wormTexSampler: sampler, reads via
textureLoad with integer coords, so filtering mode never interpolates
history entries.

## warmUp plan

Sandworm.warmUp copies SurfWake.warmUp line for line in structure:
_syntheticSpine lays 64 entries along a raised arc ahead of spawn with
authored finite positions, trig right vectors, floored tangents,
radius profile applied. dataTex.update uploads. mesh.isVisible true.
_pushUniforms runs. Await whenReady beauty, then each depth material,
then prepass, each with [this.mesh, false]. main.js awaits it inside
the compiling-pipelines phase after wake.warmUp and before
depthPass.warmUp, so the three real warm frames rasterise the tube
through every pipeline. First real update restarts history from the
authored path start (G2 jump rule fires against the synthetic spine,
count resets, reseed), so synthetic geometry never blends into live
history. A WGSL compile error then surfaces as a whenReady timeout
behind the loading screen with the label in the message, exactly the
failure mode gpuUtil.js was built to expose, instead of a black scene
after click.

## Risks beyond NaN

- Reserved WGSL words. The patch incident is the template. Worm code
  invites sample, pass, and type as natural names. All three are
  banned. Review greps the new WGSL for the banned list before push.
- Stock materials. Zero StandardMaterial, zero stock lights. Every
  worm surface is ShaderMaterial WGSL with whenReady coverage. This
  closes ranked cause 3 from SNOWFLOW_NOTES.md for this system.
- Uniform list drift. A WGSL uniform missing from the JS list, or a
  list entry the WGSL never declares, fails compile or bind. The
  contract table above is the checklist; diff review compares the
  three lists against declarations mechanically.
- Shadow acne on a huge curved tube. shadowBias starts at the wake
  value 0.018 and shadowSoftness 1.5; tune inside worm uniforms only.
- Overdraw and vertex cost. 192 x 28 lattice is about 5.4k vertices,
  three wormPoint evaluations each for differenced normals, each
  evaluation four textureLoads plus frame reads. Trivial against the
  wake lattice. Fragment cost is one full-screen-ish tube at breach;
  acceptable, watched in the gate screenshot frame time if visible.
- Ring groove aliasing at distance. Grooves keyed on arc metres with
  fwidth-free smoothstep bands can shimmer under TAA. 7a accepts
  mild shimmer; a distance fade on groove contrast is the known fix
  if the gate shot shows crawling.
- Path intersecting dunes. Authored arc clearance checked against
  terrain.heightAt at design time; the tube clipping a dune crest
  reads as burrowing and is acceptable, clipping through the spawn
  track area is a gate failure.

## Screenshot gate criteria, Step 7a

Player POV in Anthony Chrome, same framing discipline as prior gates.
All items required:

1. Title screen renders SANDWORM over sand dunes with golden ridges.
   No black scene. Boot completes without console WGSL errors.
2. After click, hooded character centre frame, footprint track visible
   after W, matching the Step 2b plus Step 3 passed composition.
3. Worm visible in frame or within a short pan: raised breach arc,
   segmented ring grooves readable, head taper clear, trunk radius
   reads massive against the character, sand-brown hide lit by the
   frozen sun with a cast shadow on the dune.
4. Tube surface continuous: no holes, no NaN spikes, no origin
   streaks, no seam line, no frame flip at the breach apex.
5. Soak checks: 60 s on title before click (dt 0 path), then click
   and idle 30 s, then W downhill 10 s. Scene stays live through all
   three. This soak is the NaN regression test for G1 to G6.
6. freezeTime toggled on and off once: worm freezes and resumes,
   scene never blacks.
7. Wake still throws behind the character at speed and the trench
   track still stamps. Worm addition changed zero existing systems.

Failure on any item reverts the slice. Build success and HUD state
count for nothing, per SNOWFLOW_NOTES.md safe diff rules.

## Revert point

Last green gate: Step 2b plus Step 3 passed composition (commits
cbfb94a and 86ed9a8 per PROGRESS.md), with Step 4a commit c0f3038
pushing ahead of this slice. Step 7a lands as one commit touching
only the files listed in the module plan. Revert is that single
commit dropped; registry and main.js edits are additive lines, so the
revert restores the exact Step 4a tree. No data migration, no settings
change, no save state involved.

## Exact next diff

One commit, seven new files plus two additive edits, in this order:
src/shaders/lib/worm.wgsl, worm vertex and fragment, wormDepth pair,
wormPrepass pair, src/worm/sandworm.js with guards G1 to G6 written
before the path code, registry.js additive entries, main.js import
plus construction plus registerPrepass plus await worm.warmUp() after
wake.warmUp plus worm.update beside wake.update. Then build, then
Anthony Chrome gate against the seven criteria above.
