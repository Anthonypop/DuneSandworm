# R8-037 Step 7b worm shadow

Employee 37, topic 7b-worm-shadow. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r7-041 and r7-050 7b notes,
plus original source line by line: src/render/shadows.js,
src/shaders/lib/shadowLookup.wgsl, src/shaders/charDepth.vertex.wgsl,
src/shaders/clothDepth.vertex.wgsl, src/shaders/wakeDepth.vertex.wgsl,
src/shaders/terrainDepth.fragment.wgsl, caster sign-ups in
src/character/character.js, src/vfx/surfWake.js, src/terrain/terrain.js.
Also read current worm tree: src/worm/worm.js, src/worm/wormGeometry.js,
src/shaders/worm.vertex.wgsl, src/shaders/wormDepth.vertex.wgsl,
src/shaders/lib/worm.wgsl, src/shaders/registry.js, worm lines in
src/main.js.

Tree state found Dec 20 evening: 7b code already sits in the tree.
WORM_SHADOW is true at src/worm/worm.js line 20, WORM_CASCADES is 2 at
line 19, registerCaster runs in the constructor at line 46,
wormDepth.vertex.wgsl exists, registry lines 71 and 139 wire it,
warmUp awaits every depth material. PROGRESS.md still calls this the
7a push with gate pending. So 7b needs an audit verdict plus one tiny
diff, then its own gate shot. It must never ride silently inside 7a.

## Teach-back: original shadow mechanism

- shadows.js owns hand-rolled cascaded shadow maps. CASCADE_COUNT 3,
  RESOLUTION 2048, SPLITS [26, 95, 330] metres, lines 28 to 33.
  Each cascade is a float red RenderTargetTexture, cleared to 1.0,
  refreshed every frame, pushed to scene.customRenderTargets.
- Babylon CascadedShadowGenerator stays unused for a stated reason,
  header lines 4 to 11: terrain, character, wake and crystals place
  vertices in vertex shaders from data textures. A generic depth pass
  would rasterise the undisplaced lattice. Depth pass must run the
  identical surface function. Only the projection matrix changes.
  The worm is the same kind of object, so the same rule binds it.
- registerCaster(mesh, makeMaterial, cascades), line 153, is the whole
  contract. It calls makeMaterial(i) once per cascade from the near
  end, pushes mesh into maps[i].renderList, binds through
  setMaterialForRendering, stores material in _perCascade[i]. One
  material instance per cascade holds its own lightViewProjection.
- update(camera, sunDir) refits cascades each frame. Slices overlap,
  next near equals sliceFar times 0.88, matching the 12 percent
  cross-fade in shadowLookup.wgsl sunShadow, lines 123 to 141.
  _fitCascade snaps centre to the texel lattice in world space,
  solves light depth from height bounds, adds MARGIN 12 m, builds
  ortho with halfZRange true, pushes lightViewProjection into every
  depth material of that cascade.
- Receiving is shared. snowShadowLookup declares the contract:
  sunDir, cascadeMatrices, cascadeSplits, cascadeParams, shadowTexel,
  shadowSoftness, shadowBias, cascade0/1/2 samplers. Terrain,
  character, wake already receive. Sand picks up a worm shadow the
  frame the worm writes depth. Zero receiver work in 7b.
- Caster precedents. Terrain casts into all 3 cascades,
  terrain.js line 83, no count argument. Character casts into 2,
  CHAR_CASCADES line 38, sign-ups lines 168 to 173. Wake casts into
  2, WAKE_CASCADES surfWake.js line 75, sign-up line 149. The 2
  choice carries a size reason in shadows.js lines 141 to 147:
  cascade 2 texel covers about 32 cm, a two-metre figure spans about
  two texels, shadow reads as a grey smudge, skipping saves a re-skin.
- Depth vertex shape. charDepth is 22 lines: include snowCharSkin,
  declare attributes plus lightViewProjection plus charTex, call
  skinPoint, project. wakeDepth calls identical wakePoint and carries
  erosion varyings, because wake crest discards in fragment.
  Worm beauty discards nothing, so worm reuses terrainDepth fragment,
  which writes input.position.z into red channel. Same choice as
  character. Correct as built.
- Current worm depth follows the pattern exactly. wormDepth.vertex
  includes snowWorm, calls wormSkinPoint with wormTex, wormCount,
  wormData.x, position, projects by lightViewProjection. Beauty
  vertex line 21 calls the same function with the same inputs.
  Shadow shape equals drawn shape by construction.
- Warm-up follows the pattern too. worm.warmUp seeds spine, uploads,
  syncs, awaits beauty, then awaits each depth material with
  whenReady. main.js line 184 awaits worm.warmUp behind loading.
  sync() pushes wormCount and wormTime into every depth material,
  line 185. Uniform names match shader declarations. Reserved WGSL
  words: none used as identifiers in wormDepth or lib/worm.

## The one defect: cascade count 2 is the wrong size call

CHAR_CASCADES 2 and WAKE_CASCADES 2 fit small casters near the player.
Worm geometry breaks that premise. WORM_LENGTH 63 m, peak radius
2.75 m, diameter about 5.5 m, wormGeometry.js lines 6 to 13.
In cascade 2, at about 32 to 40 cm per texel per shadowLookup lines
69 to 71, worm width spans roughly 14 texels and length spans far
more. Shadow stays legible at 95 to 330 m view distance.

With WORM_CASCADES 2 the worm writes cascade 0 and 1 only. Receiver
logic in sunShadow still blends toward cascade 2 across 83.6 to 95 m
view distance, lines 133 to 140. Cascade 2 holds terrain depth only,
so worm shadow fades to lit across that band and stays absent past
95 m, even while the worm body itself renders large on screen.
Riding in Step 8 makes this worse: camera pulls back, worm fills
frame, ground under it sits past 95 m view distance, shadow gone.
r7-041 and r7-050 both specified 3 cascades. Current value 2 copies
the character constant without its size reason.

Cost of the third cascade is one extra depth draw of about 10,370
triangles: body 180 by 28 by 2 equals 10,080, mouth 224, teeth 66.
Terrain clipmap already draws into cascade 2 every frame. This draw
is noise beside it.

## Exact smallest next diff

One file, one value, own commit after 4b and 7a gates pass:

File: src/worm/worm.js, line 19.
Change: const WORM_CASCADES = 2; becomes const WORM_CASCADES = 3;

Effects, all automatic through existing code:
- registerCaster line 46 builds a third depth material wormDepth2.
- shadows.update pushes cascade 2 lightViewProjection into it.
- sync line 185 pushes wormCount and wormTime into it.
- warmUp awaits it behind the loading screen.
Zero shader edits. Zero registry edits. Zero main.js edits.
Zero receiver edits. Sun azimuth 118, elevation 13.0, intensity 4.2
and exposure 0.105 stay frozen per SNOWFLOW_NOTES.md.

Hold these current values, they match precedent: backFaceCulling
false in depth material line 81, same as character depth;
shadowSoftness 1.5 and shadowBias 0.018 in sync lines 178 to 179,
same pair as wake surfWake.js lines 631 to 632. Tune bias only from
gate shot evidence of acne or peter-panning, in a later slice.

Small cleanup, optional, same commit only if CEO wants it: defines
WORM_CASCADE line 79 and uniform wormTime in wormDepth are declared
and set, yet unused in shader body. Harmless. Leave them; churn
here buys nothing and risks a uniform mismatch.

## Spine NaN guard, mandatory design

Rule from SNOWFLOW_NOTES.md: dt rules, clamp and damp pass NaN
through forever. Black scene root cause 1 was NaN reaching the view
matrix. Worm adds a second NaN path: spine texture feeds beauty,
depth and later prepass through one wormSkinPoint. One NaN station
poisons every vertex that blends it, in shadow map and beauty alike.
Guard design, mostly built already, keep all five rules:

1. dt gate. update() line 156: non-finite dt or dt at or under 0
   skips integration, still syncs uniforms. simDt clamps to
   0.0001 to 0.1, line 157. Never divide by raw dt.
2. Input validation before history write. Line 161 checks controller
   position x, y, z, facing and speed with Number.isFinite before
   any spine use. seedSpine lines 97 to 101 fall back to facing
   0,1 and position 0 on bad reads. heightAt result checked line
   114, falls back to controller y, then 0.
3. Scan before upload, never upload partial. _scanFinite lines
   137 to 142 walks all 96 by 4 by 4 floats. _upload lines 143 to
   154: on a bad value, reseed once, rescan, and on second failure
   hide mesh, warn once, return false. dataTex.update runs only on
   a fully finite array. Last good texture stays on GPU.
4. Hide covers shadow too. mesh.isVisible false is the same switch
   wake relies on: surfWake.js line 145 starts invisible while
   registered as caster line 149, setEnabled toggles visibility.
   Character setVisible lines 324 to 329 does the same. Gate shot
   must confirm a hidden worm casts nothing; if Babylon RTT ever
   renders invisible casters, fallback is WORM_SHADOW false flip.
5. Shader side stays finite on finite input. lib/worm.wgsl:
   wormSafeAxis lines 13 to 17 returns fallback under length 1e-7
   and divides by max(l, 1e-8). denom max(wormCount minus 1, 1)
   line 20. spineT clamped 0 to 1, column clamped 0 to 95, scale
   clamped 0.05 to 2.0, zLocal clamped minus 6 to 0.5. No division
   by an unguarded value anywhere in the depth path.

Step 8 warning, write it now: parked worm rewrites spine only on
seed and teleport reseed, lines 163 to 169, teleport threshold
400 m. Riding will write spine every frame. That step must call
_scanFinite plus _upload every frame before render, and on failure
keep last good texture and freeze spine, same as rule 3. A per-frame
writer that uploads first and scans later breaks the guard.

## Gate screenshot needed

Player POV in Anthony Chrome on live link, after the one-value diff
pushes. Three shots, one session:

1. Spawn shot, click then W a few seconds, camera facing worm head
   20 m ahead and 7 m to the side. Pass signs: long worm shadow on
   sand on the side away from sun, shadow edge soft, contact line
   attached to body with no gap and no dark acne stripes on worm
   skin or sand, character shadow still present, no black scene.
   Sun elevation 13 degrees stretches a roughly 3.8 m tall body top
   into about 16 m of shadow, so frame wide enough to see it land.
2. Distance shot. Ride or run so worm sits 100 to 150 m from camera,
   still in frame. Pass sign: worm shadow still visible on sand.
   This shot proves cascade 2 casting. Before the diff this shot
   fails by construction, shadow fades across 83.6 to 95 m.
3. Carve shot past the body at speed. Pass signs: shadow stable,
   no crawling edge, no flicker band where cascades cross-fade,
   scarf and wake still clean from earlier gates.

Fail handling: acne stripes mean raise shadowBias in 0.006 steps in
a follow-up slice. Detached shadow means lower it. Missing shadow
in shot 1 with body visible means check registerCaster ran and
depth materials warmed; missing only in shot 2 means cascade count
regressed to 2.

## Risks

- Gate order risk. 4b scarf gate and 7a beauty gate still pending
  per PROGRESS.md. 7b diff lands after both pass, own commit, own
  gate, per safe diff rules. Bundling hides which slice broke.
- Self-shadow acne on ring grooves at grazing sun. Bias 0.018 plus
  normal offset in shadowLookup should absorb it. Shot 1 decides.
- Mouth and teeth cast as solid. Beauty draws funnel and teeth,
  depth draws identical geometry, so shadow matches drawn shape.
  Interior shadow detail at cascade texel size is coarse. Accept.
- Extra cascade draw cost is trivial, about 10k triangles. Frame
  cost risk near zero.
- Hidden-mesh casting assumption, rule 4 above. Precedent backs it.
  Gate shot 1 with worm visible proves casting; a console hide test
  proves the reverse if CEO wants belt and braces.

## Revert point

Last green before 7b: Step 6 commit 5040c4a plus 4b commit eda2679,
gates per PROGRESS.md. Revert ladder, cheapest first:
1. WORM_CASCADES back to 2. One value, shadow stays near field.
2. WORM_SHADOW false at line 20. registerCaster never runs, beauty
   worm remains, shadow gone, zero other systems touched.
3. Full slice revert to eda2679 if beauty itself breaks.
