# Round 5B, Employee 9: Cross-Check of Rider Note r5-08

Scope: read-only cross-check from the scarf seat. Sources read: `r5-08-rider.md`,
pristine `~/workspace/snowflow-reference` (`src/character/build.js`,
`src/character/figure.js`, `src/character/cloth.js`,
`src/character/character.js`, `src/shaders/char.fragment.wgsl`,
`src/character/controller.js`), the current Dune tree equivalents, and the
cloth pair `09-scarf.md` plus `r2-09-scarf.md`. No source files were changed.
This note is the only write.

## Verdict

r5-08 holds up. The palette table, the slot contract, the dead-slot traps,
the skeleton numbers spot-checked, and the black-scene trace all match the
code. Three gaps need CEO attention before Step 4 is applied or closed:
the Dune palette already differs from the proposed diff in two extra rows,
removing the shader override is a visible retune, and the optional
transmission line is now due for a decision because the scarf panel exists.

## Confirmed against source

- Pristine palette values in the r5-08 table are exact, row for row,
  including roughness: slot 0 indigo (0.030, 0.048, 0.125, 0.80) through
  slot 7 spare grey (0.100, 0.100, 0.100, 0.80), at `character.js:58-68`.
  `_furCol` pristine (0.74, 0.755, 0.795) at line 93, fed to the fur
  material as `furColor` at line 489. The slot 6 trap is real.
- Slot contract: pristine cloth stamps robe slot 0, mantle slot 1, sleeves
  slot 0 (`cloth.js` imports `M_ROBE, M_MANTLE` only). Pristine body stamps
  slots 0, 3, 4, 5. `M_TUNIC` (2) and `M_FUR` (6) appear once each in
  `build.js`, at their definitions. Slot 7 has no constant and no stamp.
  Dead-slot claims stand.
- Pristine torso loft wears `M_TRIM` (`build.js:271`), face scarf ring too
  (line 313). The spice chest band warning for a pristine base is correct.
  In the Dune tree the torso already wears `M_ROBE` (line 287) with two
  `M_TRIM` bands, so that concern is already resolved there.
- Skeleton spot checks: `BONE_COUNT` 18, `HIP_HEIGHT` 0.95, IK reach clamp
  0.995, surf feet lateral plus or minus 0.17 and stagger plus or minus
  0.11, crouch and sink formulas, head pitch damp toward minus 0.62 of
  chest pitch. All match `figure.js`. `rootOffsetY` exists only in the
  Dune tree, as r5-08 says.
- Geometry and shader spot checks: `SEG` 14, `HOOD_COLS` 34, `HOOD_ROWS`
  9, `HEAD_C` (0, 1.655, 0.005), `HOOD_SHELLS` 22, weave fade smoothstep
  0.10 to 0.45, diffuse wrap 0.18, slot clamp 0 to 7, alpha 1.0. Line
  counts 756, 619, 328 match the checks section of r5-08.
- Cloth pair ask: `09-scarf.md` suggested slot 5 near (0.42, 0.13, 0.025)
  with roughness about 0.72, and `r2-09-scarf.md` asked for slot 5
  transmission 0.12 to 0.30. r5-08 quotes both accurately.
- Black-scene trace: Dune `controller.js:210-211` still divides by `h`
  with no guard, while the `velocity.y` line above it carries the
  `h > 0` guard. The r5-08 mechanism and the proposed one-line guard
  match the file as it stands today. Whether the title gate in main.js
  now avoids feeding `dt` 0 is outside this seat; the division itself
  remains unguarded, so the item should stay open until someone confirms
  the gate or lands the guard.

## Gaps and corrections

1. The Dune palette match is overstated. r5-08 says its four-line diff
   matches the table the Dune tree already adopted. Slots 0, 1, 5 and
   `_furCol` do match exactly. Slots 2 and 6 do not: Dune carries
   slot 2 sand cloth (0.260, 0.190, 0.110, 0.85) and slot 6 sandy
   (0.450, 0.340, 0.200, 0.85), where the diff leaves pristine values.
   Visual impact today is zero, since `M_TUNIC` and `M_FUR` still stamp
   nothing in the Dune `build.js` either. It is a bookkeeping gap: either
   the diff grows to six rows for an exact sync, or the note records
   slots 2 and 6 as pre-staged values awaiting geometry.
2. Removing the `stillsuitAlbedo` override is a visible retune, and
   r5-08 understates the delta. Current shader values against current
   palette values: slot 0 (0.020, 0.016, 0.014) against (0.028, 0.024,
   0.020), slot 1 (0.052, 0.037, 0.025) against (0.075, 0.052, 0.034),
   slot 5 (0.560, 0.145, 0.018) against (0.420, 0.130, 0.025), skin
   slot 4 (0.110, 0.065, 0.045) against (0.135, 0.095, 0.072). The
   sharpest case is slot 7: maker hooks stamp `M_HOOK` 7 in Dune
   `build.js`, the shader gives them pale bone (0.380, 0.315, 0.225),
   and the palette row still holds spare grey (0.100, 0.100, 0.100).
   Override removal with the palette as-is turns the hooks grey, lifts
   suit and cloak, and dims the spice. The slot 5 glow term in the
   shader also hardcodes (0.560, 0.145, 0.018), so spice has a second
   home beyond the override function. Clean path: sync palette rows to
   shader values first, slot 7 included, then remove the override and
   the glow literal together, then run the rider POV screenshot gate.
   The other path is accepting the retune on purpose, with the same
   screenshot gate. Either way it is a CEO call with pixels attached.
3. The optional fifth line is due. r5-08 conditions slot 5 transmission
   0.12 to 0.30 on the scarf panel being in the tree. It is: Dune
   `cloth.js` `makePanels` returns robe, mantle, two sleeves, and scarf,
   with the scarf at `matId: M_TRIM`. Dune `PARAMS` slot 5 still reads
   [0.25, 0.60, 0.12, 1.00]. Take the line or record a decline; leaving
   it conditional reads as done when it is not. From this seat, take it:
   the backlit scarf is the largest slot 5 surface and the glow term
   already exists in the shader. Shared wearers in the Dune tree now
   include face wrap, two torso bands, goggle band, cuffs, hook grips,
   and three shin bands, all small next to the scarf, so the side
   effects r5-08 flags stay small.

## Scarf seat notes

- Slot 5 unity is confirmed in code: scarf panel, face wrap, and bands
  share `M_TRIM`, so one palette row moves the whole set. Employee 9
  accepts the r5-08 spice value (0.42, 0.13, 0.025) as the palette home,
  with the shader override value (0.56, 0.145, 0.018) as the live look
  until the sync decision in gap 2.
- Slot 1 cloak separation: pristine red ratio about 2.5, proposed
  palette ratio about 2.7, live shader ratio 2.6. All three hold the
  cloak clear of the suit. No change requested from this seat.
- Fur trim: `_furCol` (0.45, 0.34, 0.20) is live in the Dune tree and
  matches the r5-08 diff. Slot 6 palette and shader rows stay dead until
  geometry stamps them; the sandy values pre-staged there are harmless.

## Recommendation

Approve r5-08 as the rider map. Before Step 4 closes: record slots 2 and
6 as pre-staged or extend the diff, decide the override sync with slot 7
bone included, and land or decline the transmission line. Keep the
controller division guard open until confirmed in code or at the gate.

## Checks run

- Diffed pristine against Dune `character.js`: palette rows 0, 1, 2, 5, 6
  and `_furCol` differ; `PARAMS` identical, slot 5 transmission 0.12.
- Grepped slot constants and stamps in both `build.js` files and both
  `cloth.js` files; counted `M_` uses per tree.
- Read Dune `stillsuitAlbedo`, panel, rim, dust, and glow terms in
  `char.fragment.wgsl` (462 lines) against the palette table.
- Spot-checked figure, geometry, and shader numbers listed above.
- No source files changed. No live render run in this cross-check.
