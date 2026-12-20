# R5B-03 Cross-check of r5-01 terrain (Employee 3, deformation)

Method: independent re-read of the pristine reference
(`~/workspace/snowflow-reference`), byte comparison and diff against the
broken tree (`~/workspace/DuneSandworm-broken`), and a check of the current
`~/workspace/DuneSandworm` tree. Read-only study. This note is the only file
written.

## Verdict

r5-01 is accurate enough to build Step 2 from. The structure, the bake
order, the load-bearing values, the broken-tree diff map, the black-scene
reasoning, and the palette diff all check out. Five corrections and one
sequencing decision for the CEO are listed below. None of them blocks the
palette step. Two of them (uniform count, material count) matter for anyone
editing `terrain.js` later, and one (Step 2 versus Step 5 overlap) needs a
CEO call before either step lands.

## Confirmed against source

- Line counts in the r5-01 header are exact: `heightfield.js` 247,
  `clipmapMesh.js` 135, `terrain.js` 391, `heightBake` 32, `auxBake` 61,
  `detailBake` 94, `lib/ridge.wgsl` 268, `lib/clipmap.wgsl` 107. Broken
  tree `heightBake` 216 lines and `snow.fragment.wgsl` 862 lines also exact.
- Byte-identical between pristine and broken, verified with `cmp`:
  `terrain.js`, `clipmapMesh.js`, `auxBake`, `detailBake`,
  `lib/clipmap.wgsl`, `snow.vertex.wgsl`, and `lib/deform.wgsl`. The whole
  placement and uniform path is pristine, as claimed.
- Changed in the broken tree, as claimed: `heightfield.js` (comments plus
  additive `meanHeight` and `maxSlope` readback stats, formats and mirror
  maths untouched), `deformation.js` (values and comments only),
  `heightBake` (dune train plus mesas), `lib/ridge.wgsl` (ceiling factor
  1.05 to 0.56 at line 41, broader forms), `lib/terrain.wgsl` (ripple crest
  sharpening applied identically in `terrainFine` and its filtered twin),
  `snow.fragment.wgsl` (sand material). `patchMask` sits at
  `snow.fragment.wgsl:480` in the broken tree, so the reserved-word fix is
  in, as claimed.
- Load-bearing values table: `WORLD_SIZE` 2048, `HEIGHT_RES` 4096,
  `AUX_RES` 2048, `PLAY_RADIUS` 620, `GRID_N` 160, `LEVELS` 8,
  `BASE_SPACING` 0.085, `HOLE_SHRINK` 3, `grainScale` 0.013,
  `shadowBias` 0.022, `shadowSoftness` 1.8, exposure
  `clamp(0.5 - lap * 2.2)`, detail tiling periods 26, 61, 137, ridge march
  5500 to 45000 m in 18 steps, bowl ramp 7000 to 13000 m, floor term 0.06.
  All read directly from source. Extent maths checks: inner half-extent
  80 x 0.085 = 6.8 m, outer 6.8 x 128 = 870.4 m, coarsest spacing 10.88 m.
- Formats: `heightTex` is RG float, bilinear, clamp, no mips, refresh rate
  0, and the pristine header comment wrongly says R32F. `auxTex` is RGBA
  half float. `detailTex` is 1024 RGBA8, trilinear, wrap, mips on. All as
  claimed, including the 134 MB figure for two unused 4096 squared float
  channels.
- Bake order in `Terrain.build()` then `warmUp()`: detail bake, height
  bake, aux bake reading the height bake, CPU readback, shadow height
  bounds at `minHeight - 4` and `maxHeight + 6`, deformation clear before
  material compile, `whenReady` rejecting after 25 s in `gpuUtil.js`. All
  as claimed.
- Clipmap placement: vertices store `(gridI, ringLevel, gridJ)`, ring
  origin floored to 2x spacing, morph band Chebyshev 0.70 to 0.86,
  alternating quad diagonal, clockwise front in Babylon left-handed space,
  beauty back-face culling on, prepass and depth culling off, depth
  materials forced distinct by a `SNOW_CASCADE n` define. All as claimed.
  r5-01 also correctly follows the code on `lodCenter`: `terrain.js` sets
  it to the player focus, while the pristine `lib/clipmap.wgsl` header
  comment still says camera. The code wins.
- `heightRes` literal 4096 set in three places in `terrain.js` (beauty,
  prepass, depth update blocks), separate from `HEIGHT_RES`. Confirmed.
  `macroAmp` is declared in `snow.vertex.wgsl` and set every frame, and
  nothing reads it. Dead uniform, harmless, as claimed.
- Black-scene reasoning holds. A terrain shader compile failure stalls
  behind the loading screen through the 25 s `whenReady` reject, so a live
  HUD clears terrain pipelines. Spawn fade `smoothstep(35.0, 130.0, ...)`
  is at broken `heightBake:210`, spawn grounds on `heightAt(0, 0)` in
  `main.js`, base sand albedo is `vec3f(0.62, 0.44, 0.24)`. Fog settings
  in the broken tree are `fogDensity 0.0088`, `fogStart 32`,
  `aerialStrength 1.1`, and a rough extinction estimate at 332 m lands
  near the claimed 0.93, so the fog and sky LUT path stays the one
  terrain-adjacent suspect worth the debug mode 10 test. Debug mode 10
  does overwrite colour with raw albedo after the aerial pass, so it
  bypasses fog as claimed.
- Deformation interface claims hold. Coverage 80 to 112 m, clamps
  `maxDepth` 0.55 to 1.65 and `maxBerm` 0.34 to 0.95 scaled by
  `S.deformDepth` and `S.deformBerm`. Texel maths checks: 112 / 2048 =
  5.5 cm, 112 / 1024 = 10.9 cm, about 25 texels across a 2.7 m trench
  floor at Medium. `terrain.js` reads `deform.size`, `deform.center`, and
  `deform.texel` every frame, so the resize propagates with zero terrain
  edits. `heightAt` reads the macro bake only, so deformation is visual
  and the worm grounds on undeformed height. That caveat is real and
  correctly flagged for ride feel over an old trench.

## Corrections

1. Uniform count is 39, not 36. The beauty material lists 36 named
   uniforms in `_makeSnowMaterial`, then spreads `SPELL_LIGHT_UNIFORMS`,
   which adds the spell trio (`spellLightPos`, `spellLightCol`,
   `spellLightCount`). r5-01 says 36 including the trio. The 8 samplers
   count is correct.
2. Material count is five instances in three kinds. Beauty, one prepass,
   and three cascade depth materials (`CASCADE_COUNT` is 3). r5-01 says
   three materials draw the clipmap and that `setDeformTexture` rebinds
   all four. The four comes from a stale pristine comment in
   `terrain.js`; the code binds beauty, prepass, and all three depth
   materials. Same point for draw calls: one static mesh, drawn once per
   pass, so five terrain draws per frame across beauty, prepass, and
   cascades. Anyone budgeting frame cost or adding a sixth pipeline needs
   the real count.
3. `INNER_EXTENT` sizes nothing. It is a dead export in `clipmapMesh.js`
   with a stale comment about sizing the deformation area. Deformation
   size is the `COVERAGE` constant inside `deformation.js`. `OUTER_EXTENT`
   is imported by `terrain.js` and never used. The real extent is derived
   in the shader from `gridHalfN`, `baseSpacing`, and ring level. The
   r5-01 warning to keep `INNER_EXTENT` and `OUTER_EXTENT` in step points
   at the wrong constants. Changing `GRID_N`, `LEVELS`, or `BASE_SPACING`
   still matters through the mesh and the uniforms, and `COVERAGE` is the
   constant to watch for the deformation window.
4. `heightAt` agreement is approximate, and r5-01 overstates it twice.
   The CPU mirror is 1 m spacing against a 0.5 m GPU bake, so the same
   B-spline weights run over coarser data. The broken `heightfield.js`
   header itself puts crest rounding near 10 cm. On top of that, the
   vertex shader adds `terrainFine` displacement where ring spacing is
   under 0.42 m (sastrugi near plus or minus 12 cm) and deformation
   displacement where spacing is under 1.0 m. Neither term exists in
   `heightAt`. Grounding tracks the drawn macro surface closely and the
   fine surface loosely. That is fine for a worm body radius, and the
   Step 2 gate should still expect centimetre-scale float or sink on
   sharp crests rather than exact contact.
5. Two small deformation summary slips. First, `deformation.js` carrying
   values only is true for that file, while the deformation lane also
   changed `deformSim.fragment.wgsl` and `snowContact.js` (see r5-03).
   Second, the warm-up clear passes set unscaled clamps (1.65 and 0.95),
   where the per-frame pass scales by `S.deformDepth` and `S.deformBerm`.
   Harmless, since warm-up only zeroes scrolled-in texels, and worth
   knowing before anyone copies the pattern.

## Step 2 palette diff check

Every minus line in the proposed diff exists exactly once in pristine
`snow.fragment.wgsl`, inside one material block at lines 320 to 372, so
the diff applies cleanly with no ambiguity. Eleven of the twelve plus
lines exist verbatim in the broken tree. The exception is the compression
tint: the broken tree mixes `vec3f(0.66, 0.32, 0.10)` at
`compression * 0.8` through a `spiceTint` variable, while the proposal
keeps the pristine factor 0.85 inline. Same colour, slightly stronger
mix, one less new identifier. That reads as a deliberate improvement and
should be noted as such rather than described as a copy.

One wording correction: the values are cleared by inspection in r3, and
the black scene means no screenshot has ever shown them. Proven is too
strong. The Step 2 screenshot gate is the first visual proof, and the
expected result in r5-01 (warm gold ground, spice trench, amber crust,
warm rock, pale berms) is a prediction to check at that gate, with debug
mode 10 as the isolation test if the frame looks wrong.

Tree caution for whoever lands the diff: the minus lines exist in the
pristine reference and in the green base. The current
`~/workspace/DuneSandworm` working tree still carries the broken terrain
files byte for byte (`snow.fragment.wgsl`, `heightBake`, `heightfield.js`,
`deformation.js`, `terrain.js` all match `DuneSandworm-broken`). Apply
Step 2 on the green base tree, and confirm which tree is checked out
before editing.

## Sequencing decision for the CEO

r5-01 Step 2 and r5-03 Step 5 overlap. Step 2 already recolours the
compression, ice, and loose berm channels, and also changes their
roughness values (compression 0.34 to 0.68, ice 0.07 to 0.18, loose 0.78
to 0.95). r5-03 Step 5 proposes the same three colours later while
deliberately keeping pristine roughness. Landing both as written means
the trench colours change twice and the roughness question gets decided
by accident.

Recommendation: split Step 2 into two gated halves. Step 2a takes base
albedo, base roughness, base f0, and the two rock lines (5 literals),
which recolours the open field and leaves every deformation channel in
pristine snow colours. Step 2b, or the existing Step 5 slot, takes the
seven trench channel literals, with the roughness values decided once,
in the open, against a trench screenshot. Each half gets its own POV
gate, and a colour fault in either half convicts five or seven literals
instead of twelve. If the CEO prefers one gate, land all twelve and
retire the r5-03 three-line step, recording the roughness values as
accepted at that gate.

## Bottom line

Trust r5-01 for the terrain structure, the diff map, and the palette
values. Fix the uniform count, the material count, and the
`INNER_EXTENT` warning in any later summary. Treat `heightAt` as close
tracking with centimetre-scale slack. Decide the Step 2 and Step 5
overlap before landing either.
