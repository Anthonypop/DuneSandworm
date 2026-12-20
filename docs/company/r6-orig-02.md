# R6 Orig-02: Step 4 Stillsuit Palette and Scarf

Scope: read only review. Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r4-18,
r5-08, r5-09, r5x-b05, r5x-d05, plus clean tree character files checked
against snowflow-reference. Character files match the reference today.
Step 2 changed sky and sand files only. This note is the only write.

## Teach-back: original code

Colour lives in one table. `src/character/character.js` lines 58 to 68
hold `PALETTE`, eight slots of linear rgb plus roughness. Lines 79 to 88
hold `PARAMS`, eight slots of sheen, anisotropy, transmission, weave
depth. Both upload as `array<vec4f, 8>` uniforms named `matAlbedo` and
`matParams`.

Geometry picks a slot. `src/character/build.js` lines 35 to 41 name the
slots: 0 robe, 1 mantle, 2 tunic, 3 leather, 4 skin, 5 trim, 6 fur.
Each vertex carries slot id in `aux.x` and baked occlusion in `aux.y`.
Cloth panels carry a slot the same way through `buildClothMesh`.

One fragment shader shades body and cloth. `char.fragment.wgsl` line 169
clamps `vAux.x` to 0 to 7, then reads albedo, roughness, sheen,
anisotropy, transmission, weave depth for that slot. The shader holds
zero colour literals. A palette step can change numbers in
`character.js` and touch zero shader lines. SNOWFLOW_NOTES.md safe diff
rules ask for exactly that shape: numeric literals only, zero new
identifiers, zero logic change.

Slot use today:

| Slot | Worn by | Step 4 call |
|---|---|---|
| 0 robe | Hood, arms, thighs, shins, robe panel, sleeve panels | Change to stillsuit body |
| 1 mantle | Mantle panel only | Change to umber cloak |
| 2 tunic | No geometry stamps it | Leave |
| 3 leather | Belt, hands, boots | Leave, already warm and dark |
| 4 skin | Neck, head | Leave |
| 5 trim | Torso loft line 271, face scarf loft lines 308 to 313 | Change to spice orange |
| 6 fur | No fabric geometry reads it | Leave, dead row for fabric |
| 7 spare | No geometry stamps it | Leave |

Two traps sit in this table. Slot 6 looks like the fur colour and
reaches zero pixels. Live fur colour is `_furCol` at `character.js`
line 93, sent as `furColor` uniform each frame. Slot 2 also reaches
zero pixels until geometry stamps it.

The scarf today is a static face wrap. `build.js` lines 308 to 313 loft
three rings on the head bone, y 1.560 to 1.638, slot 5. No simulated
scarf panel exists. `cloth.js` `makePanels()` returns robe, mantle,
sleeve 0, sleeve 1. Recolouring slot 5 recolours face wrap and torso
together. Torso sits under robe and mantle, so visible torso reads as
matching trim. A scarf only colour needs slot 7 plus a matId edit. That
is a later step with its own gate.

Original values run dark and saturated on purpose, per the comment at
`character.js` lines 40 to 57. AgX compresses hard. A low warm sun eats
blue first. Sand is bright like snow, so the figure still needs a dark
silhouette value near 0.03 linear. Spice orange needs red pushed hard
and blue kept low, or warm sun plus AgX turns it pale.

## Exact proposed diff: Step 4a, palette only

One file: `src/character/character.js`. Four lines. Numbers only.
Comment text stays as is in this commit, per numeric literals only rule.
Comment cleanup can ride a later docs commit.

| Line | Old value | New value | Read |
|---|---|---|---|
| 60, slot 0 | `[0.030, 0.048, 0.125, 0.80]` | `[0.028, 0.024, 0.020, 0.82]` | Warm charcoal stillsuit body |
| 61, slot 1 | `[0.075, 0.105, 0.185, 0.74]` | `[0.075, 0.052, 0.034, 0.78]` | Umber cloak, red held at 0.075 |
| 65, slot 5 | `[0.120, 0.195, 0.310, 0.70]` | `[0.420, 0.130, 0.025, 0.72]` | Spice orange trim, face wrap, scarf |
| 93, fur | `new Color3(0.74, 0.755, 0.795)` | `new Color3(0.45, 0.34, 0.20)` | Sandy hood and cuff trim |

Why these numbers:

- Slot 0 red 0.028 keeps the dark silhouette. Hue turns warm. Roughness
  0.82 calms sheen a touch.
- Slot 1 red stays 0.075, so cloak to suit red ratio stays near 2.7 to
  1. Chase camera keeps cloak clear of suit. Roughness 0.78 settles
  cloak sheen.
- Slot 5 red 0.420 against blue 0.025 keeps orange alive through warm
  sun and AgX. Values match the cloth pair ask in r5-08 and r5-09.
- Fur 0.45, 0.34, 0.20 turns pale blue trim sandy. This line is the
  sole fur colour edit that reaches a pixel.

Hold these lines fixed in Step 4a:

- `PARAMS` line 85 slot 5 transmission stays 0.12. A rise to 0.30 pays
  off with a streaming scarf panel in the tree. Today slot 5 covers
  torso and face wrap, so extra transmission adds chest glow with low
  value.
- Slots 2, 3, 4, 6, 7 stay fixed. Leather and skin already read
  desert. Slots 2, 6, 7 stamp zero fabric pixels today.
- Sun azimuth 118, elevation 13.0, intensity 4.2, exposure 0.105 stay
  frozen, per SNOWFLOW_NOTES.md load-bearing values.
- Scarf ring geometry lines 309 to 311 stays fixed. Ring length change
  from r4-18 is a silhouette change and needs its own gate.

Verdict: ship Step 4a as one commit after Step 2 gate passes. Step 3 UI
reskin sits unpushed until Step 2 gate passes, per PROGRESS.md. Keep
Step 4a clear of Step 3 files so each gate judges one system.

## Cloth stability risks

Step 4a touches zero cloth code. Solver risk from Step 4a is zero.
Panels keep slot 0 and slot 1, so robe, sleeves, mantle change colour
through the same uniform path.

A streaming scarf panel is Step 4b, separate commit, separate gate.
r5-09 gives the shape: 12 cols by 16 rows, render 28 by 56, flattened
closed tube near 0.21 m across and 0.03 m through, slot 5, torso
capsule only, groundRows 0, appended last in `makePanels()`. Budget
check: panel rows go 35 to 51, plus 4 bone rows equals 55 of 64 texture
rows. Panel count goes 4 to 5 of 6 `panelParams` slots. Widest panel
stays robe at 36 of 48 cols. `character.js` lines 121 and 128 throw
named errors past those limits, so overflow fails loud at boot.

Stability risks for Step 4b, from `cloth.js` solver constants:

- Tube wrap. `sampleCloth` wraps u around the ring. An open ribbon
  sews its long edges together. Author the scarf as a flattened tube.
- Pin rate table is the tuning surface. Infinity welds the wrap rows.
  Tip rates in the 0.2 to 0.5 band give shape memory. Lower tip rates
  stream freer and collapse easier at rest. A collapsed ring can give
  a zero normal in the Catmull-Rom rebuild, and pristine shader code
  holds zero guard for that case.
- Drag coefficient 0.085 with quadratic apparent wind does the
  streaming work. At 20 m/s apparent wind, drag accel sits near
  34 m/s squared, near 3.5 times gravity. Tip whip and rope twist are
  the failure reads to check at full speed.
- Solver constants stay frozen for 4b: ITERATIONS 6, bending stiffness
  0.22 on last 3 iterations, damping base 0.90, gravity 9.81, step cap
  1/30, substep split past 1/55. Change one constant per later diff,
  with a screenshot attached.
- Collision mask torso only. Arm capsules would shove the tail during
  carve poses. Ground clamp stays off, since rider height over terrain
  varies and a terrain clamp would fight the drape.
- Vertical character velocity feeds zero apparent wind in pristine
  solver. Breach arcs give cloth zero extra lift or press. Judge 4b on
  drape at rest and stream at speed first. Vertical wind is a later
  solver diff.
- Cloth on cloth collision stays out, matching every pristine panel.
  Scarf can clip mantle in sharp turns. Gate shot must include a turn.

## Risks: standing traps

- NaN dt. SNOWFLOW_NOTES.md root cause 1: dt 0 fed the controller,
  acceleration divided by h 0, lean and carve went NaN, camera roll
  went NaN, view matrix went NaN, canvas went black under a live HUD.
  Step 4a adds zero dt paths. Cloth solver takes dt as given: h equals
  min(dt, 1/30), and NaN dt poisons pos and prev through damp and
  anchor pull, with zero recovery inside the solver. Judge Step 4
  only with finite lean and roll, or in shot mode. A black frame after
  Step 4a points at the dt gate first, since four numeric literals
  hold zero path to a NaN view matrix.
- Reserved WGSL words. Banned identifiers: patch, filter, pass,
  sample, type, match, move, final, common. Step 4a edits zero WGSL
  files and adds zero identifiers, so this trap stays closed. Step 4b
  also needs zero shader edits if it reuses slot 5 and `panelParams`.
  Any later scarf shader work from r5x-b05 must scan new identifiers
  against the banned list before build.
- Stock materials. Scene holds zero stock lights. Objectives and props
  with Babylon StandardMaterial were root cause 3 in the black scene.
  Character body, cloth, fur all use ShaderMaterial with custom WGSL.
  Step 4a and 4b add zero materials, so this trap stays closed.
- warmUp. `character.js` lines 493 to 511 gate body, cloth, fur, depth,
  prepass materials through `whenReady` behind the loading screen.
  `main.js` line 177 awaits `figure.warmUp()`. Step 4a changes uniform
  values only, so pipelines stay compiled as before. Step 4b adds zero
  materials and zero uniforms, so warmUp coverage stays complete. Any
  new material in later scarf work needs a `whenReady` gate plus JS
  uniform list entry plus setter, per safe diff rules.

## Screenshot gate criteria

Gate runs in Anthony Chrome, player POV, after Step 2 gate passes.
Build success alone proves zero. HUD alone proves zero.

Shots needed:

1. Chase POV at rest, sun side on. Suit reads warm charcoal, cloak
   reads umber and clear of suit, face wrap reads spice orange, hood
   trim reads sandy. Zero indigo, zero pale blue on the figure.
2. Chase POV at speed downhill with track visible. Robe, mantle,
   sleeves stream as in Step 1 gate shot. Silhouette holds against
   bright sand.
3. Sun behind rider, camera looking into sun. Face wrap and torso trim
   stay orange, with zero pale wash and zero bloom blowout.
4. Sun in front of rider. Suit stays dark, cloak edge stays readable,
   leather belt and boots stay warm dark, skin stays in hood shade.
5. Grey check on shot 1. Suit, cloak, trim separate by value alone.

Pass rule: all five reads hold, terrain and sky match Step 2 gate shot,
frame rate feel matches Step 1, zero black frame, zero missing panel.
Step 4b gate adds two reads: scarf draped at rest clear of cloak, and
scarf streamed flat at speed with zero rope twist, zero tip whip past
the knees, zero panel vanishing in a turn.

## Revert point

Last green: Step 1 commit 25e6800, gate passed. Step 2 commit
538e17a703ab8973c19e855560089c2146c9404b sits pushed with gate pending.
Land Step 4a only after Step 2 gate passes, as its own commit on top
of Step 2. Any gate break reverts the Step 4a commit alone and returns
to the Step 2 commit. If Step 2 gate fails, revert to 25e6800 and redo
smaller, per safe diff rules. Step 4b reverts alone to the Step 4a
commit, leaving palette values in place.
