# R8-035 Step 7b worm shadow

Employee 35, topic 7b-worm-shadow. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r7-041 to r7-050,
src/render/shadows.js, src/worm/worm.js, src/shaders/worm.vertex.wgsl,
src/shaders/wormDepth.vertex.wgsl, src/shaders/lib/worm.wgsl,
src/shaders/charDepth.vertex.wgsl, src/shaders/wakeDepth.vertex.wgsl,
src/shaders/terrainDepth.fragment.wgsl, src/shaders/registry.js.

State today: Step 7a beauty is pushing with the full 7b plumbing already
in tree and switched off. worm.js line 16 holds WORM_SHADOW = false.
wormDepth.vertex.wgsl exists. registry.js line 71 imports it and line 139
registers wormDepthVertexShader. _makeDepthMaterial, the sync loop, and
the warmUp loop all sit ready in worm.js. Step 7b is one line.

## Teach-back: original mechanism

- shadows.js owns three cascades. RESOLUTION 2048 each. SPLITS are
  26, 95, 330 metres. Each map is R32F colour, cleared to 1.0, refreshed
  every frame, held in scene.customRenderTargets.
- Hand-rolled depth exists because every surface here gets placed in a
  vertex shader from a data texture. Terrain, character, cloth, wake,
  crystals all share this trait. A generic depth pass would draw the raw
  lattice and shadow against a surface the beauty frame never shows.
- registerCaster(mesh, makeMaterial, cascades) is the whole contract.
  It calls makeMaterial(i) once per cascade from the near end, pushes
  the mesh into maps[i].renderList, binds the material with
  setMaterialForRendering, and stores it in _perCascade[i]. One material
  per cascade lets each hold its own light matrix.
- update(camera, sunDir) refits each cascade per frame: bounding sphere
  on the frustum slice, radius quantised, centre snapped to the texel
  lattice in world space, light volume depth solved from height bounds
  with MARGIN 12, ortho projection with halfZRange true for WebGPU
  depth 0 to 1. It then pushes lightViewProjection into every depth
  material of that cascade. Caster code never sets that uniform itself.
- Each original depth vertex shader runs the identical surface function
  as its beauty twin and swaps only the projection matrix.
  charDepth calls skinPoint. wakeDepth calls wakePoint and carries the
  erosion varyings so wakeDepth.fragment discards the same texels.
  Solid casters reuse terrainDepth.fragment, which writes input
  position.z into the red channel for the PCSS blocker search.
- Cascade counts in original code: terrain 3, character 2
  (CHAR_CASCADES), wake 2 (WAKE_CASCADES). Small near casters skip
  cascade 2, where one texel spans about 32 cm and a figure reads as
  two texels of grey smudge.
- Receivers need zero edits. Terrain, character, and worm beauty
  materials already sample cascade0 to cascade2 through the shared
  shadow lookup. Registering the worm as a caster makes its shadow
  land on sand, character, and itself in the same frame.
- Height bounds come from terrain.js: heightfield min minus 4 to max
  plus 6, passed through setHeightBounds. The parked worm sits at
  terrain height plus radius times 0.42, peak radius 2.6 m, so its top
  stays inside the band with metres to spare. MARGIN 12 adds more room.

## Smallest next diff, exact

One file, one line, after the 7a gate passes:

File: src/worm/worm.js line 16
From: export const WORM_SHADOW = false; // Step 7b flips this
To:   export const WORM_SHADOW = true; // Step 7b flips this

That single flip activates code already reviewed in tree:

- Constructor calls shadows.registerCaster(this.mesh, factory,
  WORM_CASCADES) with WORM_CASCADES = 2, so the worm casts into
  cascade 0 (26 m) and cascade 1 (95 m).
- _makeDepthMaterial builds wormDepth0 and wormDepth1: vertex
  wormDepth, fragment terrainDepth, attributes position, normal,
  wormData, uniforms lightViewProjection, wormCount, wormTime,
  sampler wormTex, define WORM_CASCADE plus index. This mirrors the
  CHAR_CASCADE and WAKE_CASCADE define pattern in original code.
- wormDepth.vertex.wgsl includes snowWorm and calls wormSkinPoint
  with the same arguments as worm.vertex.wgsl, then projects with
  lightViewProjection. Same surface, sun camera. Exactly the
  charDepth pattern.
- sync() already writes wormCount 96 and wormTime into every depth
  material each frame. shadows.js writes lightViewProjection.
- warmUp() already awaits whenReady on every depth material, so both
  pipelines compile behind the loading screen. This honours the
  warm-up rule from SNOWFLOW_NOTES.md with zero new code.
- main.js needs zero edits. The worm is built after shadows exist and
  worm.warmUp is already awaited in boot.

Cascade count call: keep 2 for this slice. The parked worm head sits
20 m ahead of spawn and the body runs 63 m, so the whole animal lives
inside the 95 m split in every gate framing. Cascade 2 adds a third
full tube draw per frame for a far view nobody has shot yet. If a far
shot later shows a floating worm past 95 m, WORM_CASCADES 2 to 3 is
its own one-line slice with its own gate. One variable per gate.

## Spine NaN guard design, mandatory

Already in tree from 7a. 7b inherits it whole. Keep every piece:

1. dt guard: update() returns through sync() when dt is non-finite or
   zero or negative. simDt clamps to 0.0001 to 0.1. Time only ever
   grows by a finite step. This is the black scene lesson from
   SNOWFLOW_NOTES.md applied at the source.
2. Input guard: controller position, facing, and speed pass
   Number.isFinite checks before any spine write. seedSpine falls
   back to facing 0,1 and position 0,0 on bad reads.
3. Height guard: terrain.heightAt output passes a finite check, with
   controller height, then 0, as fallbacks.
4. Upload gate: _scanFinite walks all 96 by 4 by 4 floats before
   dataTex.update. One bad value triggers a full reseed and a second
   scan. Still bad means mesh.isVisible = false, one console warn,
   and no upload. Bad data never reaches the GPU texture.
5. Teleport guard: head drift past 400 m reseeds the spine, so a
   respawn can never stretch the tube across the map or through the
   shadow volume.
6. Shader guard: lib/worm.wgsl clamps station index 0 to 95, clamps
   spineT 0 to 1, clamps radius scale 0.05 to 2.0, clamps local z,
   and wormSafeAxis returns a fixed fallback axis under length 1e-7
   with division by max(l, 1e-8). Zero-length axes can never divide.
7. Shadow-specific point: beauty and depth read the same wormTex
   through the same wormSkinPoint. A finite spine gives a finite
   shadow. A poisoned spine gets caught at the upload gate before
   either pass sees it. The one open check is whether Babylon skips
   an invisible mesh inside a render target renderList. The gate
   covers it: hidden worm, zero shadow streak. If a streak appears,
   the fix is removing the mesh from both cascade renderLists in the
   hide branch, as its own tiny diff after the revert.

## Gate screenshot needed

Parent session in Anthony Chrome, player point of view, live link:

1. Spawn view, worm parked ahead: long contact shadow on sand,
   attached at the body base, pointing away from the sun.
2. Side view along the body: shadow follows the curve, terminator on
   the worm body stays clean, zero speckle acne, zero peter-panning
   gap at the sand line.
3. Character standing in the worm shadow path if framing allows:
   shadow falls across character and trench, proving receivers picked
   it up with zero receiver edits.
4. Walk back until the worm sits near 80 to 90 m: shadow still reads
   on the dunes inside cascade 1, edge softness sane.
5. Regression frame: dark stillsuit, burnt-orange sash, warm trench,
   golden ridges, character shadow and track unchanged from the
   4a/5/6 gate. No black scene. Canvas decides, HUD proves nothing.
6. Frame time noted beside the shots. Two extra tube draws at 2048
   should cost little; record the number either way.

## Risks

- Acne or peter-panning on the tube: shadowBias 0.018 and softness
  1.5 in worm sync were tuned for receiving. Casting may expose
  striping on the ring grooves. Judge from shot 2. Any bias change
  is a later slice, one value at a time.
- Double shadow darkness where worm shadow overlaps dune shadow:
  PCSS handles this in the shared lookup; watch shot 1 for a hard
  doubled band.
- Invisible-mesh renderList behaviour, covered above. Low odds, gate
  catches it, fix is small.
- Reserved WGSL words: wormDepth declares position, normal, wormData,
  lightViewProjection, wormCount, wormTime. All clear of the banned
  list in SNOWFLOW_NOTES.md.
- Cost: two depth draws of the full tube per frame plus PCSS taps
  already paid by receivers. Frame time in the gate record settles it.

## Revert point

Revert the single 7b commit, or flip WORM_SHADOW back to false.
Either restores the exact 7a beauty frame: depth materials stop being
built, renderLists lose the worm, every other file stays untouched.
Record the 7a gate commit hash in PROGRESS.md at 7b push time as the
named green point.
