# r8-036 Step 7b worm shadow

Employee 36, topic 7b-worm-shadow. Note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-041 and r7-045 7b notes,
src/render/shadows.js, charDepth, crystalDepth and wakeDepth vertex
shaders, terrainDepth fragment, plus the landed 7a tree: src/worm/worm.js,
src/worm/wormGeometry.js, src/shaders/worm.vertex.wgsl,
src/shaders/wormDepth.vertex.wgsl, src/shaders/lib/worm.wgsl,
src/shaders/registry.js, worm lines in src/main.js.

## State found in tree

7b wiring already sits in the tree beside 7a. worm.js line 19 sets
WORM_SHADOW true. Line 18 sets WORM_CASCADES 2. Constructor registers the
caster. _makeDepthMaterial builds wormDepth0 and wormDepth1 with fragment
terrainDepth, backFaceCulling false, define WORM_CASCADE plus index.
sync pushes wormCount 96 and wormTime into each depth material.
warmUp seeds the spine, uploads, syncs, then awaits beauty plus each
depth material by name. Registry carries snowWorm include plus
wormDepthVertexShader. main.js builds the worm after shadows and depth
pass exist, awaits worm.warmUp behind the loading screen, and calls
worm.update after shadows.update each frame. Receiver side in the worm
fragment calls sunShadow with softness 1.5 and bias 0.018 from sync.
Gate state: 4a, 5 and 6 passed Dec 20 19:19 to 19:22 HKT. 4b commit
eda2679 gate pending. 7a beauty pushing, gate pending. 7b gate runs
after the 7a gate passes, per one system at a time.

## Teach-back: original mechanism

- shadows.js owns three cascades, 2048 texels each, splits 26, 95 and
  330 m. Each map is an R32F target cleared to 1.0, refreshed each
  frame, held in scene.customRenderTargets in construction order.
- registerCaster(mesh, makeMaterial, cascades) fills from the near end.
  It calls the factory once per cascade, pushes the mesh into each
  renderList, binds the material for rendering, and stores each
  material per cascade. One instance per cascade holds its own light
  matrix with zero mid-frame uniform juggling.
- update(camera, sunDir) refits each cascade each frame: frustum slice,
  bounding sphere, texel snap in world space, light depth solved from
  height bounds with fy clamped at -0.0349, margin 12 m, ortho volume
  with halfZRange true. It then writes lightViewProjection into every
  registered depth material. Caster code never writes that matrix.
- Original casters share one rule. Terrain casts into 3 cascades.
  Character, cloth, wake and crystals cast into 2. Each depth vertex
  shader runs the identical placement function from the shared include
  as beauty, with the light matrix as the sole change. charDepth runs
  skinPoint. crystalDepth runs crystalPoint. wakeDepth runs wakePoint
  plus a private fragment, since wake erosion discards texels and the
  discard test must match beauty. Solid casters share the
  terrainDepth fragment, which writes input.position.z into red.
- Size drives cascade count in the original. A 2 m figure spans about
  two texels in cascade 2, so the far pass buys a grey smudge at full
  re-skin cost. The worm reverses the maths. Diameter peaks at 5.5 m,
  length runs 63 m, and the 13 degree sun stretches its shadow about
  4.3 times caster height. Cascade 2 texels near 0.35 m leave the body
  about 15 texels wide, legible far past 95 m.

## Exact smallest next diff

One literal in src/worm/worm.js line 18:

```js
const WORM_CASCADES = 3;
```

Value today is 2. r7-041 and r7-045 both called for 3. Cost check from
wormGeometry.js: 181 rows of 29 verts plus mouth and teeth gives about
5,600 verts and about 10,500 triangles. The third cascade adds one
vertex-only draw of that size per frame. Terrain cascade draws dwarf
it. Parked spawn geometry hides the gap at first: head sits 20 m ahead
and 7 m to the side, tail trails 63 m back, so the whole parked body
sits inside cascade 1 range at 95 m. The gap shows once the player
rides away and looks back, and again at Step 8 riding and breach
views. Flip the literal inside the 7b commit, before its gate, so the
gate shot set covers the far shadow once.
Zero other edits in 7b. Sun azimuth 118, elevation 13.0, intensity
4.2 and exposure 0.105 stay frozen. Receiver softness 1.5 and bias
0.018 stay at landed values until the gate shot judges them. Bias
tuning, if needed, lands later as its own constants-only commit,
steps of 0.006, sane range bounded by character 0.012 and terrain
0.022.

Watch item, separate cleanup after the gate: wormDepth declares
normal attribute and wormTime uniform, and its body reads neither.
JS lists both and sync sets wormTime each frame, so names match across
WGSL, JS list and setter. Original depth shaders trim attributes to
placement inputs: crystalDepth carries position alone. A later tidy
commit can drop normal and wormTime from wormDepth plus the JS lists.
Keep that out of 7b so the gate tests one variable.

## Spine NaN guard design, mandatory

Landed guard, verified line by line in worm.js and lib/worm.wgsl:

1. update(dt) rejects non-finite dt and dt at or under 0. It syncs and
   returns, with zero integration. simDt clamps to 0.0001 through 0.1.
   _time only grows by simDt, so wormTime stays finite.
2. Controller reads pass Number.isFinite checks on position, facing
   and speed before any history write. seedSpine falls back to facing
   0,1 and origin on bad reads, and falls back on non-finite
   terrain.heightAt.
3. _scanFinite walks all 1,536 staging floats before upload. _upload
   reseeds once on a bad value, rescans, and on a second failure hides
   the mesh, warns once with the index, and skips dataTex.update. The
   last good texture stays bound. Depth reads the identical wormTex,
   so a finite spine gives finite depth verts by construction.
4. WGSL side: wormStation clamps column 0 to 95. wormSkinPoint clamps
   spineT 0 to 1, divides by max(wormCount - 1.0, 1.0), clamps radius
   scale 0.05 to 2.0, clamps local z -6.0 to 0.5. wormSafeAxis returns
   a fallback axis under length 1e-7 and divides by max(l, 1e-8).
5. Teleport guard reseeds past 400 m head distance.
Keep _scanFinite in release builds. One NaN station would hole beauty
and shadow together, and a NaN depth write would poison PCSS blocker
search across the filter footprint. CPU scan stays the primary wall.
WGSL clamps stay the second wall for axis and scale maths. Any future
spine writer at Step 8 must route through _upload, with zero direct
dataTex.update calls elsewhere.

## Gate screenshot needed

Player POV in Anthony Chrome, console open, after 7a gate passes:

1. Title wait 10 seconds, then click. First frame lit, worm shadow
   present from frame one, console free of WGSL errors and whenReady
   labels. Retests dt guard plus depth warmUp together.
2. Spawn frame, zero input: head ahead, long shadow stretching away
   from the sun, contact line attached under the body, character
   shadow and footprint track still visible, shadow direction matching
   the character shadow in the same frame.
3. Side view along the body: shadow reads as one band across the 26 m
   cascade boundary, zero step or gap. Sun flank free of acne stripes.
   Mouth shadow solid, matching the drawn silhouette.
4. Ride away past 95 m, turn and look back: far body still casts a
   legible shadow. This shot proves the WORM_CASCADES 3 flip.
5. Ride straight 10 seconds, hard carve both ways, then idle 5
   seconds: shadow tracks the body same frame, zero lag, zero black
   frame, frame time beside the 7a gate value.
Fail rule: black frame, missing or detached shadow, acne flood, far
shadow absent in shot 4, or console compile error stops the slice.

## Risks

- Height bounds: terrain sets bounds to heightfield min - 4 and
  max + 6, fitter adds 12 m margin. Parked worm top sits near terrain
  plus 3.7 m at the head, inside the band with room. Step 8 breach
  arch height needs a fresh check against maxHeight before it ships.
- Self-shadow acne on the curved flank at grazing sun. Fix order:
  bias literal, then softness, then cascade count. One literal per
  commit, one shot per change.
- Hidden mesh in cascade renderLists: _upload hides the mesh on guard
  failure, and wake plus crystal precedent says isVisible false gates
  RTT draws. Gate shot 1 and a buried-tail view at Step 8 confirm.
- Reserved WGSL words: new names wormDepth, WORM_CASCADE, wormCount,
  wormTime all clear the banned list. Grep the 7b diff for patch,
  filter, pass, sample, type, match, move, final and common as whole
  identifiers before push.
- Stock materials: zero in the worm module. Custom WGSL
  ShaderMaterial only, matching every original caster.

## Revert point

Record the 7a gate commit hash in the 7b commit message. One git
revert of the 7b commit returns to 7a beauty with zero cast shadow,
since receivers and shadows.js carry zero 7b edits. Emergency
shadow-off with zero revert: set WORM_SHADOW false in worm.js line
19. Registration skips, _depthMats stays empty, sync and warmUp loops
become no-ops, beauty keeps receiving shadows. Last fully green gate
before worm work: steps 4a, 5 and 6, passed Dec 20 19:19 to 19:22 HKT,
with 4b commit eda2679 as the nearest recorded hash.

Top recommendation: flip WORM_CASCADES from 2 to 3 as the sole 7b
literal change, then gate with the ride-away look-back shot past 95 m.
