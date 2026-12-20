# r8-039 Step 7b worm shadow

Employee 39, round 8, topic 7b-worm-shadow. Note only. Zero source edits.
State read from PROGRESS.md: Steps 4a, 5, 6 gate PASSED Dec 20 19:19 to
19:22 HKT. Step 7a worm beauty commit 62bbbad pushed. Step 7b worm shadow
pushing now, gate pending. Lash verdict already logged: held cast, capture
artefact, zero code change.
Files read line by line: SNOWFLOW_NOTES.md, PROGRESS.md, r7-041, r7-045,
r7-050, src/render/shadows.js, src/worm/worm.js, src/worm/wormGeometry.js,
src/shaders/lib/worm.wgsl, worm.vertex.wgsl, worm.fragment.wgsl,
wormDepth.vertex.wgsl, charDepth.vertex.wgsl, wakeDepth.vertex.wgsl,
terrainDepth.fragment.wgsl, registry.js.

## Teach-back: original mechanism

- shadows.js holds 3 cascades. RESOLUTION 2048. SPLITS [26, 95, 330] m.
  Each cascade is an R32F target cleared to 1.0, refreshed every frame,
  pushed into scene.customRenderTargets in construction order.
- registerCaster(mesh, makeMaterial, cascades) is the whole contract. It
  calls makeMaterial(i) once per cascade from the near end, pushes the
  mesh into maps[i].renderList, binds through setMaterialForRendering.
  One material per cascade holds its own lightViewProjection.
- _fitCascade refits per frame, snaps the centre to the texel lattice,
  solves light depth from minHeight and maxHeight, MARGIN 12 m, halfZRange
  true, then setMatrix lightViewProjection on every depth material.
  Caster code never writes that matrix by hand.
- Golden rule from charDepth and wakeDepth: depth vertex runs the same
  placement function as beauty through a shared include. Only the
  projection matrix changes. Wake adds a private depth fragment because
  beauty discards eroded texels. Worm beauty has zero discard, checked in
  worm.fragment.wgsl, so shared terrainDepth fragment is correct.
- Character and wake cast into 2 cascades. Reason in shadows.js: a 2 m
  figure spans about 2 texels in cascade 2 at 32 cm per texel. Terrain
  casts into 3. Size decides the count.

## Audit of shipped 7b against r7 plan

Shipped code matches the plan on every structural point:

- wormDepth.vertex.wgsl includes snowWorm and calls wormSkinPoint with
  the same args as worm.vertex.wgsl. Same surface, sun matrix swapped in.
- _makeDepthMaterial in worm.js: name wormDepth plus cascade, fragment
  terrainDepth, WGSL, define WORM_CASCADE plus cascade, backFaceCulling
  false, wormTex bound once, material pushed to _depthMats.
- sync() pushes wormCount 96 and wormTime into every depth material,
  same values as beauty, every frame, bad-dt path included.
- warmUp() seeds spine, uploads, syncs, awaits beauty, then loops
  _depthMats with whenReady and mat.name labels. Mesh visible through
  warm-up frames via _upload setting isVisible true.
- Receiver side in beauty: cascade0 to cascade2 bound, cascadeMatrices,
  cascadeSplits, cascadeParams, shadowTexel pushed per frame,
  shadowSoftness 1.5, shadowBias 0.018, wake values. sunShadow called
  with geometric normal. Zero receiver edits needed in 7b.
- registry.js carries wormDepthVert import plus wormDepthVertexShader
  entry, snowWorm include registered. Zero stock materials.

One value differs from every r7 note. WORM_CASCADES is 2 in worm.js.
r7-041, r7-045, r7-050 all said 3. Worm maths reverses the character
rule: body 63 m long, peak diameter 5.5 m, about 16 texels across in
cascade 2. Parked head sits 20 m ahead and 7 m to the side of spawn,
tail trails 63 m behind the head. Riding and breach views will put body
sections past the 95 m split, cross-fade band 83.6 to 95 m. With count
2, far sections lose cast shadow while near sections keep it. Sun
elevation 13 degrees stretches shadow about 4.3 times caster height,
so shadow lands far from the body, deep in cascade 2 ground.
Cost of cascade 3: geometry is 10,370 triangles (body 10,080, mouth
224, teeth 66), about 5,592 vertices. One extra depth draw per frame.
Terrain clipmap cascade draws dwarf this.

## Exact smallest next diff

One file, one literal, before the gate screenshot:

File: src/worm/worm.js
Line: const WORM_CASCADES = 2;
Change to: const WORM_CASCADES = 3;

Zero other lines. warmUp loop, sync loop, registerCaster all read the
constant, so wormDepth2 joins warm-up and per-frame sync by construction.
Gate then proves the final config in one session. Gating count 2 first
spends a screenshot session proving a config we plan to change, then
needs a second gate after the flip.

Hold these as separate later diffs, judged from gate shots:
- shadowBias 0.018 and shadowSoftness 1.5 tuning, one literal per commit.
- Unused normal attribute and wormTime uniform in wormDepth. JS lists
  match WGSL declarations and setters exist, so risk is low. Trim only
  if warmUp stalls on wormDepth0, and trim WGSL plus JS lists together.
  When undulation reads wormTime in placement, depth needs it back in
  the same commit as beauty.

## Spine NaN guard design, mandatory, audit result

Guard stack already shipped in worm.js and lib/worm.wgsl. Keep whole:

1. dt guard: update() skips integration when dt is non-finite or dt <= 0,
   still syncs. simDt clamped to 0.0001 to 0.1. _time grows by addition
   only. Zero division by dt anywhere in worm code.
2. Input guard: controller position, facing, speed checked finite before
   any spine write. seedSpine guards facing, position, heightAt result,
   each with a finite fallback.
3. Upload guard: _scanFinite walks all 1,536 texData floats before
   dataTex.update. Bad value triggers one reseed plus rescan. Still bad
   hides the mesh, warns once with the index, skips upload. Depth pass
   reads the same wormTex as beauty, so finite spine gives finite depth
   vertices by construction.
4. WGSL guard: denom max(wormCount - 1.0, 1.0), spineT clamped 0 to 1,
   station column clamped 0 to 95, wormSafeAxis returns fallback under
   length 1e-7 and divides by max(l, 1e-8), radius scale clamped 0.05
   to 2.0, zLocal clamped -6.0 to 0.5. Zero unguarded normalize.
5. Teleport guard: head to player distance past 400 m reseeds spine.
6. Seed guard: warmUp seeds and uploads before first cascade render,
   so first depth photo rasterises real triangles from finite data.

Residual holes, low risk, record only:
- clamp(NaN) is undefined in WGSL. spineT comes from static geometry,
  finite by construction. wormCount is constant 96.
- _upload hides mesh on bad spine. Gate must prove hidden mesh casts
  zero shadow into cascade targets. Wake precedent says visibility
  gates RTT draws. Screenshot decides.

## Gate screenshot needed

Player POV in Anthony Chrome, live link, console open. One session:

1. Boot past loading, title over lit dunes, console zero WGSL errors,
   zero whenReady rejection, zero worm reseed warning.
2. Title wait 10 s, click, first frame lit with worm shadow present.
   Retests dt guard plus depth warmUp together.
3. Spawn frame: parked worm beside spawn, long shadow away from sun,
   contact line attached at body base, zero floating gap, character
   shadow and trench still visible.
4. Side view along body crossing 26 m boundary: shadow band continuous,
   zero step, doubling, or gap. Sun flank clean, zero acne stripes.
5. Ride away and look back past 95 m: far body section still casts.
   This shot proves cascade 3. Count 2 fails this shot by design.
6. Hard carve both ways: shadow bends with spine same frame, zero lag,
   zero black frame.
7. Idle 5 s: stable frame, HUD live, shadow edge steady.
8. Frame time noted beside 7a value. Third cascade adds about 10k
   triangles of vertex work. Visible jump triggers count review with
   numbers attached.

Fail on any item: revert, fix one variable, re-gate.

## Risks

- Height bounds: parked top is terrain plus about 3.9 m (centre radius
  times 0.42, peak radius 2.75 m). Inside maxHeight plus 6 plus MARGIN
  12. Safe for parked slice. Breach slice rechecks arch apex against
  the band before shipping, widening via setHeightBounds only with a
  measured number.
- Self-shadow acne at grazing sun on curved hide. Bias 0.018 start.
  Acne stripes mean bias low. Floating contact means bias high. Tune
  one literal per commit after gate.
- Reserved WGSL words: new names wormDepth, wormSkinPoint, wormSafeAxis,
  wormStation, WORM_CASCADE all clear the banned list. Build success
  proves zero here. Labelled whenReady turns compile failure into a
  named loading stall.
- Warm-up gap: skipping any depth material compiles it inside a render
  frame. Loop over _depthMats stays whole, count flip included.
- Stale depth uniform: sync loop pushes same clock as beauty. Any new
  placement uniform joins beauty, depth, prepass setters in one diff.
- Shadow direction: azimuth 118, elevation 13.0 frozen. Shadow toward
  sun or mirrored across body axis points at matrix or stale uniform.

## Revert point

7b is its own slice on top of 7a commit 62bbbad. Revert target: 62bbbad.
Reverting 7b restores 7a beauty with shadow absent, receivers untouched.
Emergency shadow-off without revert: WORM_SHADOW false in worm.js skips
registerCaster, _depthMats stays empty, sync and warmUp loops become
no-ops, beauty keeps receiving. Cascade flip alone reverts by restoring
the literal 2.
