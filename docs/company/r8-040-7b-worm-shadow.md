# R8-040 Step 7b worm shadow

Employee 40, topic 7b-worm-shadow. Note only. Zero source edits.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7 7b notes, and the
current tree line by line for src/render/shadows.js, src/worm/worm.js,
src/worm/wormGeometry.js, src/shaders/lib/worm.wgsl,
src/shaders/wormDepth.vertex.wgsl, src/shaders/charDepth.vertex.wgsl,
src/shaders/wakeDepth.vertex.wgsl, src/shaders/terrainDepth.fragment.wgsl,
src/shaders/registry.js, plus caster counts in character.js, surfWake.js,
crystals.js, terrain.js.

## State today

PROGRESS.md says Step 7b is pushing with 2 cascades, gate pending.
The code matches: WORM_CASCADES is 2 at src/worm/worm.js line 19.
The depth path itself looks right. One gap remains, and it is one line.

## Teach-back: original shadow mechanism

- shadows.js owns 3 cascades. CASCADE_COUNT is 3, RESOLUTION is 2048,
  SPLITS are [26, 95, 330] metres. Each cascade is an R32F target
  cleared to 1.0, refreshed every frame.
- registerCaster(mesh, makeMaterial, cascades) is the whole contract.
  It calls makeMaterial once per cascade, pushes the mesh into that
  cascade renderList, and binds the depth material for that cascade.
  One material per cascade holds one lightViewProjection matrix.
- update(camera, sunDir) refits each cascade each frame and writes
  lightViewProjection into every registered depth material. Casters
  never set that uniform themselves.
- Depth vertex shaders rerun the beauty surface code. charDepth runs
  skinPoint from snowCharSkin. wakeDepth runs wakePoint from snowWake.
  Only the projection matrix changes. This rule exists because the
  vertices start as lattice data, and world place comes from a data
  texture inside the vertex shader.
- terrainDepth.fragment.wgsl writes input.position.z into the red
  channel. Receivers read it back through shadowLookup.wgsl with PCSS.
- Caster counts in the original follow size. Terrain casts into all 3.
  Character, wake, and crystals cast into 2, since each is small and
  cascade 2 texels are about 32 cm wide. shadows.js says this plainly
  in the registerCaster comment.
- The worm follows the same pattern. wormDepth.vertex.wgsl includes
  snowWorm and calls wormSkinPoint with wormTex, wormCount, wormData.x,
  and position, then projects by lightViewProjection. The fragment is
  terrainDepth. Registry entries exist for snowWorm and
  wormDepthVertexShader. worm.js syncs wormCount and wormTime into
  each depth material, and warmUp awaits each depth material through
  whenReady behind the loading screen.

## The gap

The worm is 63 m long with peak radius 2.75 m. That is terrain scale,
far past character scale. With WORM_CASCADES at 2, casting stops at
the 95 m split. Past 95 m the body still draws, since the beauty pass
reads all 3 cascades as a receiver, yet the body writes no depth into
cascade 2. The shadow vanishes while the worm stays plainly visible.
A 63 m body with no ground shadow reads as floating. Riding in Step 8
makes this worse, since the player will look back at the worm from
well past 95 m.

## Smallest next diff

One line in src/worm/worm.js:

```diff
-const WORM_CASCADES = 2;
+const WORM_CASCADES = 3;
```

Nothing else moves. registerCaster already clamps to CASCADE_COUNT.
_makeDepthMaterial already takes a cascade index. sync already loops
over this._depthMats, so the third material gets wormCount and
wormTime with zero new code. warmUp already loops over the same list.
shadows.update already writes lightViewProjection into every material
in _perCascade[2]. Receivers already sample cascade2.

Cost: one extra depth draw of the worm mesh per frame. The mesh is
10,370 triangles: 10,080 body, 224 mouth, 66 teeth. The depth vertex
shader does two textureLoad rows sets per vertex and one skin call.
This is small beside the terrain clipmap already casting into 3.

Timing: fold this line into the 7b commit if the gate shot has yet to
run. If 7b already landed, ship it as its own one-line commit with
its own gate shot. Keep 7c prepass work in a separate commit.

## Spine NaN guard design

Mandatory, and mostly present already. Keep every layer:

1. dt guard. update() returns early through sync() when dt is
   non-finite or at most 0. simDt clamps to [0.0001, 0.1]. This
   follows the black scene lesson in SNOWFLOW_NOTES.md: dt 0 fed a
   division, lean went NaN, and the whole view matrix went NaN.
2. Input guard. Controller position, facing, and speed each pass
   Number.isFinite before any spine write. seedSpine falls back to
   facing (0, 1) and position (0, 0) on bad reads, and falls back on
   height when terrain.heightAt returns a non-finite value.
3. Upload guard. _scanFinite walks all 96 x 4 x 4 floats before
   dataTex.update. On a bad value it reseeds once and scans again.
   On a second bad value it hides the mesh, warns once, and skips
   the upload, so the texture keeps its last good spine. The depth
   pass then shadows the last good pose, which is safe.
4. Shader guard. wormSafeAxis returns a fixed fallback axis when a
   spine axis length falls under 1e-7, and divides by max(l, 1e-8).
   wormSkinPoint clamps spineT to [0, 1], clamps scale to
   [0.05, 2.0], and clamps local z to [-6.0, 0.5]. Column index
   clamps to [0, 95] in wormStation.
5. Warm-up order. warmUp seeds, uploads, syncs, then awaits
   whenReady for beauty and each depth material. First frame never
   pays a compile, and first upload carries a finite spine.

One residual hole, for a later slice: WGSL clamp and the length test
pass NaN through, since comparisons with NaN return false. The CPU
scan is the real wall. Keep the scan ahead of every upload forever,
including the Step 8 moving spine. A second small hole: a failed
first upload leaves a zero texture, and zero rows collapse the body
near the origin at scale 0.05. The mesh hides in that path, and the
gate shot near spawn would catch a stray blob shadow at origin.

## Gate screenshot needed

Player point of view in Anthony Chrome, live link, three shots:

1. Spawn shot. Worm head 20 m ahead and 7 m to the side. Long contact
   shadow on sand, attached at the body base, pointing away from the
   sun. Zero speckle acne on the shaded flank. Zero detached shadow.
2. Far shot. Ride or walk past 120 m, turn back. Worm shadow still
   on the dunes. This shot proves cascade 2 casting works, and it
   fails with the current value 2.
3. Regression shot. Character shadow, footprint track, golden ridges,
   title screen. Match the Step 4a, 5, 6 gate frame from Dec 20
   19:19 to 19:22 HKT. No black scene.

Frame time beside the shots for the cost record.

## Risks

- Acne or peter-panning on the flank. shadowBias for the worm is
  0.018 in sync(), matching wake at 0.018, terrain at 0.022,
  character at 0.012. Sun elevation is 13.0 degrees, so shadows run
  long and bias errors show. Judge from shot 1. Change bias alone in
  its own commit if the flank speckles.
- Height band clipping later. terrain warmUp sets height bounds to
  minHeight - 4 and maxHeight + 6. The parked worm top sits about
  3.9 m over local ground, inside the band. A tall breach in Step 8
  could pass maxHeight + 6 and lose shadow depth at the head. Watch
  it then. Leave the band alone in 7b.
- Back faces. Depth material sets backFaceCulling false, matching
  beauty. The mouth funnel and teeth cast too. Teeth shadows at
  cascade 2 texel size merge into the head shadow. Harmless.
- Reserved WGSL words. wormDepth.vertex.wgsl declares position,
  normal, wormData, lightViewProjection, wormCount, wormTime. All
  clear of the banned list in SNOWFLOW_NOTES.md.

## Revert point

Revert the one line, WORM_CASCADES back to 2. Beauty, depth shader,
registry, and prepass stay untouched. Last recorded worm commit is
Step 7a at 62bbbad per PROGRESS.md, gate pending. If shot 2 fails
after the change, revert whole and check _perCascade registration
before touching bias or splits.
