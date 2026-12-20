# r6-orig-12: Step 4 stillsuit palette and scarf

Scope: review and exact diff only. Source files stay untouched in this note.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r4-17-geometry.md,
r4-18-cloth.md, r5-09-scarf.md, r5x-d05-palette.md.
Clean tree character files match snowflow-reference byte for byte today.

## Teach-back: original code

- Slot ids live in src/character/build.js lines 35 to 41: M_ROBE 0,
  M_MANTLE 1, M_TUNIC 2, M_LEATHER 3, M_SKIN 4, M_TRIM 5, M_FUR 6.
- Colour lives in src/character/character.js. PALETTE lines 58 to 68 holds
  eight rows of red, green, blue, roughness. PARAMS lines 79 to 88 holds
  sheen, anisotropy, transmission, weave depth per slot.
- Constructor lines 140 to 147 copies both tables into Float32Array(32)
  staging. Lines 476 to 477 push matAlbedo and matParams to body and cloth
  materials each frame. One edit recolours body mesh and cloth panels alike.
- src/shaders/char.fragment.wgsl lines 169 to 177 reads the slot from
  vAux.x, clamps it to 0 to 7, then reads albedo, roughness, sheen,
  anisotropy, transmission, weave depth. Colour work needs zero shader edits.
- Original values run dark and saturated on purpose. character.js lines 48
  to 56 give the reason: warm low sun near 17:13:6 eats blue, AgX compresses
  hard, figure must hold silhouette at distance. Step 4 keeps value steps
  near the old ones and rotates hue toward warm desert cloth.
- Scarf today is static geometry. build.js lines 306 to 313 loft three rings
  at y 1.560, 1.600, 1.638 on B_HEAD with slot M_TRIM 5. Torso loft line 271
  shares slot 5, so slot 5 recolour moves face wrap and torso wrap together.
- Simulated cloth is four panels from cloth.js makePanels line 323: robe,
  mantle, sleeve0, sleeve1. Robe and sleeves use slot 0, mantle uses slot 1.
  Palette change reaches every panel through the shared uniform table.
- Fur colour sits outside PALETTE. _furCol line 93 feeds furColor at line
  489. Slot 6 row is a mirror only, since fur vertices carry shell depth in
  aux.x. Both values change together or hood trim stays pale blue.
- Cloth solver, cloth.js lines 366 to 460: h caps at 1/30, two substeps past
  1/55, Verlet integrate with damp 0.90^(h*60), quadratic wind drag 0.085,
  six constraint iterations, capsule and ground collision last. pinRate sets
  garment character: Infinity welded, low rates loose, mid rates follow.

## Exact proposed diff

File: src/character/character.js only. Numeric literals only.
Zero new identifiers. Zero logic change. PARAMS stays frozen.
Roughness stays frozen except slot 5, raised for matte dusty cloth.

| Line | Slot and use | Old value | New value |
|---|---|---|---|
| 60 | 0 robe, hood, arms, legs, robe panel, sleeves | 0.030, 0.048, 0.125, 0.80 | 0.045, 0.042, 0.038, 0.80 |
| 61 | 1 mantle panel cloak | 0.075, 0.105, 0.185, 0.74 | 0.140, 0.105, 0.065, 0.74 |
| 62 | 2 collar lining, unused today | 0.230, 0.225, 0.205, 0.82 | 0.260, 0.210, 0.145, 0.82 |
| 63 | 3 belt, boots, gloves | 0.048, 0.033, 0.024, 0.60 | 0.028, 0.022, 0.018, 0.60 |
| 64 | 4 skin | 0.135, 0.095, 0.072, 0.85 | keep |
| 65 | 5 scarf face wrap plus torso wrap | 0.120, 0.195, 0.310, 0.70 | 0.310, 0.150, 0.070, 0.78 |
| 66 | 6 trim mirror row | 0.700, 0.720, 0.760, 0.85 | 0.550, 0.460, 0.340, 0.85 |
| 67 | 7 spare | 0.100, 0.100, 0.100, 0.80 | keep |
| 93 | _furCol hood and cuff trim | Color3(0.74, 0.755, 0.795) | Color3(0.55, 0.46, 0.34) |

Verdict: approve this diff as Step 4 after Step 2 gate passes and Step 3
lands. Slot 0 reads charcoal stillsuit. Slot 1 reads tan cloak one value
step up. Slot 5 keeps near old luminance, peak channel moves blue to red,
so scarf reads dusty spice ochre with face contrast intact. Slot 3 drops
darker for seals. Comments beside rows go stale; fix comment text in a later
docs pass to keep this step numeric only, per SNOWFLOW_NOTES safe diff rules.
Scarf ring length change from r4-18 and any simulated scarf tail stay out.
Each needs a separate step, commit, and screenshot.

## Risks

- Cloth stability: palette diff touches uniforms only. Solver, pinRate,
  rest lengths, capsules, texture rows all stay frozen, so cloth risk from
  this diff is zero. Future scarf panel risk is real: panel grid wraps ring
  column last to first, transform texture is 48 by 64 with cloth from row 4,
  panelParams holds six slots, capsule set has no head capsule. A tail panel
  needs seam, row budget, pin rate, and collision proof in its own step.
- NaN dt: cloth.js line 369 h = min(dt, 1/30). NaN dt gives NaN h, NaN damp
  at line 415, NaN positions, and Verlet prev state keeps NaN forever. dt 0
  alone leaves cloth still. Known black scene came from controller and camera
  NaN upstream. Guard belongs in the game loop step. Keep guard code out of
  this palette diff, and judge Step 4 shots only on a build with finite lean
  and roll.
- Reserved WGSL words: zero WGSL edits, zero new identifiers, so patch,
  filter, pass, sample risk is zero here. Any later shader edit must scan
  for the full banned list in SNOWFLOW_NOTES.
- Stock materials: none added. Body, cloth, fur use custom ShaderMaterial.
- warmUp: character.js warmUp lines 493 to 509 gates body, cloth, fur,
  depth, and prepass materials with whenReady behind the loading screen.
  Diff adds no material and no uniform, so warmUp coverage stays complete.
- Visual risk: tan mantle and sand fur can melt into bright sand at distance.
  Charcoal slot 0 carries silhouette. Screenshot gate decides, numbers alone
  settle nothing.
- Slot 5 sharing: torso slivers turn ochre with the scarf. Accept as matching
  wrap. Scarf-only colour needs spare slot 7 plus a matId edit, a bigger diff
  for a CEO call.

## Screenshot gate criteria

Player POV in Anthony Chrome, same framing as Step 1 green shot where possible:

1. Boot reaches gameplay, canvas live, figure visible, no black scene.
2. Rest shot: charcoal suit, tan mantle, ochre face wrap, sand hood trim,
   dark belt and boots, skin still in shade. Eyes stay clear of scarf top.
3. Downhill W shot: robe, mantle, sleeves stream and settle with no tear,
   stretch spike, leg clip, or ground sink. Track still draws behind.
4. Sun-facing and sun-back shots: scarf holds hue both ways, mantle edge
   separates from sand, silhouette reads at gameplay distance.
5. Close shot: weave and sheen still read as cloth, fur trim reads sand,
   torso wrap matches scarf tone.
6. Greyscale check: suit, cloak, scarf, sand separate by value alone.

Fail on any item: revert Step 4 alone, keep prior green build live.

## Revert point

Last green: Step 1 commit 25e6800, gate passed. Step 2 pushed commit
538e17a703ab8973c19e855560089c2146c9404b, gate pending at note time.
Step 4 lands as one own commit after Step 2 and Step 3 gates pass.
Revert point is the commit right before Step 4. Palette diff is one file,
nine numeric rows, so revert is a clean single commit undo.
