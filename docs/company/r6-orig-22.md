# R6 Orig-22: Step 4 stillsuit palette and scarf

## Verdict

Ready to apply as one numeric-only diff. Character files in the clean tree
match the original today. Step 4 changes colour values in one file and
leaves cloth, geometry, shaders, and logic frozen. A flowing scarf panel
waits for its own later step.

## Teach-back: original code

- Slots live in `src/character/build.js` lines 35 to 41: `M_ROBE` 0,
  `M_MANTLE` 1, `M_TUNIC` 2, `M_LEATHER` 3, `M_SKIN` 4, `M_TRIM` 5,
  `M_FUR` 6. Geometry carries a slot id per vertex. Colour lives elsewhere.
- Colour values live in `src/character/character.js` lines 58 to 68,
  the `PALETTE` array. Each row holds linear rgb plus roughness. Rows
  upload into a `Float32Array(32)` at lines 140 to 144 and reach the
  shader as the `matAlbedo` uniform array of eight vec4 values.
  `char.fragment.wgsl` line 63 declares that uniform. Line 170 reads the
  slot row. Albedo feeds diffuse, transmission, sheen tint, and bounce.
- `PARAMS` at lines 79 to 88 holds sheen, anisotropy, transmission, and
  weave depth per slot. Step 4 leaves every `PARAMS` value frozen.
- The scarf today is a static face wrap. `build.js` lines 308 to 313 loft
  three rings on the head bone with slot `M_TRIM`. Slot 5 also paints the
  torso band at `build.js` line 271. One slot value colours both spots.
- Cloth panels come from `makePanels()` in `cloth.js` line 324: robe,
  mantle, sleeve0, sleeve1. Robe uses slot 0, mantle slot 1, sleeves
  slot 0. Panel slots and cloth texture rows stay frozen per
  SNOWFLOW_NOTES.md. `CLOTH_ROW0` equals 4 in `character.js`.
- Solver shape: `h = min(dt, 1/30)`, two substeps past `1/55`, Verlet
  integrate with damping `0.90^(h*60)`, quadratic wind drag `0.085*|wind|`,
  six constraint iterations, capsule plus ground collision last.
  Pin rate sets garment character. Infinity welds a particle to its
  skinned target. Low rates give loose cloth follow.
- Fur colour sits apart. `_furCol` at `character.js` line 93 feeds the
  fur material through the `furColor` setter at line 489. Palette row 6
  stays unused by the fabric shader per its own comment.
- Original values run dark and saturated on purpose. AgX compresses
  hard. A dark figure reads as a silhouette against a bright field at
  fifteen metres. Step 4 keeps that value structure and swaps hue only.
  Warm sun at low elevation already strips blue from the beam, so a
  near-neutral dark suit survives the multiply with its grey-green read.

## Exact proposed diff

File: `src/character/character.js`, `PALETTE` lines 60 to 67, plus
`_furCol` line 93. Values come from r5x-d05-palette.md where a named
value exists: Stillsuit `(0.042, 0.050, 0.042)`, Scarf Spice Red
`(0.381, 0.042, 0.016)`.

| Line | Slot | Old value | New value |
|---|---|---|---|
| 60 | 0 robe to stillsuit body | `[0.030, 0.048, 0.125, 0.80]` | `[0.042, 0.050, 0.042, 0.72]` |
| 61 | 1 mantle to suit over-layer | `[0.075, 0.105, 0.185, 0.74]` | `[0.070, 0.078, 0.062, 0.78]` |
| 62 | 2 collar lining to dusty cloth | `[0.230, 0.225, 0.205, 0.82]` | `[0.260, 0.205, 0.135, 0.82]` |
| 63 | 3 leather belt and boots | `[0.048, 0.033, 0.024, 0.60]` | `[0.055, 0.036, 0.022, 0.60]` |
| 64 | 4 skin | `[0.135, 0.095, 0.072, 0.85]` | unchanged |
| 65 | 5 trim and scarf to spice red | `[0.120, 0.195, 0.310, 0.70]` | `[0.381, 0.042, 0.016, 0.70]` |
| 66 | 6 fur row to dusty hood trim | `[0.700, 0.720, 0.760, 0.85]` | `[0.320, 0.270, 0.200, 0.85]` |
| 67 | 7 spare | `[0.100, 0.100, 0.100, 0.80]` | unchanged |
| 93 | `_furCol` | `Color3(0.74, 0.755, 0.795)` | `Color3(0.36, 0.31, 0.24)` |

Comment text on lines 60 to 66 may update in the same commit. Comment
edits carry zero runtime effect. Zero new identifiers. Zero logic edits.
Zero shader edits. Roughness moves on rows 0 and 1 only, giving the suit
body a slight rubber sheen and the over-layer a duller cloth read.

Slot sharing note: row 5 red also paints the torso band. The band reads
as a spice-red sash line. That accent fits the palette budget in
r5x-d05, which reserves saturated red for scarf and small cloth accents.
Splitting scarf onto spare slot 7 needs a `build.js` slot edit plus a
`PARAMS` row 7 tune. That split belongs in a later step with its own
gate, since geometry slot ids sit closer to load-bearing ground.

## Risks

- NaN dt: palette values carry zero dt risk. Cloth risk stays where it
  already lives. `ClothSolver.update` takes `h = min(dt, 1/30)`. A NaN
  dt gives a NaN h, NaN damping, NaN particle positions, and the damage
  persists across frames. A dt of 0 gives h of 0, damping of 1, anchor
  weight of 0, and a frozen step with finite positions. The title gate
  dt guard from SNOWFLOW_NOTES.md root cause 1 protects cloth and camera
  together. Step 4 adds zero new dt paths.
- Reserved WGSL words: zero shader edits, zero new identifiers anywhere.
  Words patch, filter, pass, and sample stay out of the diff by
  construction. Compile risk stays at the Step 2 level.
- Stock materials: zero new materials. Body, cloth, and fur materials
  keep their custom WGSL path. The stock material trap from root cause 3
  stays untouched.
- warmUp: `Character.warmUp()` at lines 493 to 506 already gates body,
  cloth, fur, and depth materials through `whenReady`. Palette values
  ride existing uniforms, so warm-up coverage stays complete with zero
  additions.
- Cloth stability: solver constants, pin rates, panel grids, capsule
  table, and texture rows stay frozen. Robe and mantle keep their exact
  motion. Only their colour changes. Stability risk from Step 4 equals
  zero in code terms.
- Visual risk one: suit rows 0 and 1 sit close in value. Mantle over
  robe separation may flatten at distance. The screenshot gate decides.
  First fix lever: raise row 1 green channel toward 0.090.
- Visual risk two: red row 5 plus transmission 0.12 and sheen 0.25 in
  `PARAMS` may glow at grazing sun angles. First fix lever: drop row 5
  red toward 0.300. `PARAMS` edits wait for a later step.
- Visual risk three: dusty fur at 0.36 may read muddy against sand.
  Hood rim separation from the dark hood carries the read. Gate decides.
- Future flowing scarf: a fifth panel touches panel slots, cloth
  texture rows, collision masks, and pin rate tuning near the head and
  shoulders. Each item sits on the frozen list. That work needs its own
  step, own commit, own gate. Quadratic drag already streams cloth
  behind a fast rider, so the solver core likely needs zero changes.
  Welded top row plus low pin rates below gives the streaming tail.

## Screenshot gate criteria

Player POV in Anthony Chrome, after Step 2 gate passes, one Step 4
commit. All items must hold:

1. Figure reads as a dark silhouette against bright sand at spawn
   distance and at fifteen metres.
2. Suit reads grey-green and near-neutral. Zero blue cast on robe,
   mantle, sleeves, or hood.
3. Scarf reads spice red across the lower face. Torso band reads as a
   thin red accent line.
4. Hood rim fur reads dusty tan and separates cleanly from the dark hood.
5. Collar lining reads warm dusty cloth at the neck.
6. Robe hem and mantle stream behind the figure during a downhill run,
   matching Step 1 cloth behaviour frame for frame in character.
7. Standing idle shows gentle gust motion in robe and mantle.
8. Shadow side keeps suit detail above pure black. Sun side keeps the
   red scarf below bloom blowout.
9. Zero black canvas, zero frozen cloth, zero stretched panels, zero
   particles stuck through legs or torso.
10. Greyscale check: figure, scarf, and sand separate by value alone.

## Revert point

Step 2 commit `538e17a703ab8973c19e855560089c2146c9404b` per
PROGRESS.md, with Step 1 green commit `25e6800` behind it. Any gate
failure reverts the single Step 4 commit and restores `PALETTE` lines
60 to 67 plus `_furCol` line 93 to the old values in the table above.
