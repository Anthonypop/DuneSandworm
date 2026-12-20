# Employee 8 Cross-Check: Scarf r5-09, Step 4 Palette Ready

Scope: read-only cross-check from the rider seat. Sources: `r5-09-scarf.md`,
`r5-08-rider.md`, `r5x-d05-palette.md`, `r5x-b05-scarf-shader.md`, checked
against current `src/character/cloth.js`, `src/character/build.js`,
`src/character/character.js`, and `src/shaders/char.fragment.wgsl`.
No source files changed. This note is the only write.

## Verdict

Step 4 palette is ready. The scarf proposal in r5-09 also matches the
current tree closely, because the current tree already carries the panel
r5-09 describes for a pristine base. One caveat governs the gate
screenshot: the shader override still decides screen colour, so palette
table values alone will not move pixels until the CEO syncs or removes
that override.

## Scarf claims checked against current code

Every load-bearing claim in r5-09 holds in the current tree:

- `makeScarf()` exists in `cloth.js` with grid 12 cols by 16 rows,
  `matId: M_TRIM`, flattened tube about 0.21 m across and 0.03 m through,
  tapering to a soft point. `M_TRIM` is already imported from `build.js`
  alongside `M_ROBE` and `M_MANTLE`.
- `makePanels()` appends the scarf last: robe, mantle, sleeve0, sleeve1,
  scarf. Indices 0 to 3 keep their meaning in the mesh, `panelParams`,
  and the texture stack, exactly as r5-09 requires.
- Bones match the proposal: rows `j < 2` on `B_NECK`, tail rows on
  `B_CHEST`, so head turns leave the streaming tail alone.
- Pin rates match the proposed shape: Infinity at the wrap, decaying
  through 26, 8, 3.5, 1.8, then into the 0.5 to 0.32 shape memory band
  at the tip.
- `collide: C_TORSO` only and `groundRows: 0`, matching the proposal.
  The terrain clamp stays off, so a low worm run cannot fight the drape.
- Budget matches the enlarged total r5-09 predicted: robe 13 rows,
  mantle 10, sleeves 8 and 8, scarf 16, giving 55 panel rows plus 4 bone
  rows equals 59 of 64 texture rows, 5 of 6 panel slots, widest panel
  still the robe at 36 of 48 cols. Headroom: 1 panel slot, 5 rows. The
  construction guards in `character.js` still throw loudly on overflow.

Two small deltas from the r5-09 Step 4 sketch, both already in the tree
and both safe to keep: render grid is 28 by 72 rather than 28 by 56
(vertex weave ribs need the extra rows), and hem AO is 0.60 rather than
about 0.55. The current panel also carries per-panel drag, flutter,
bend, damp, and lift fields that r5-09 deliberately left out of a
pristine Step 4. On this tree they already exist, so Step 4 keeps them
and tunes only if the POV gate shows stretch, rope twist, or tip whip.

## Palette readiness from the rider seat

`character.js` already carries the Step 4 values from r5-08:

| Slot | Value (linear rgb, rough) | Scarf relevance |
|---|---|---|
| 0 stillsuit | (0.028, 0.024, 0.020, 0.82) | Suit mass the scarf streams against |
| 1 cloak | (0.075, 0.052, 0.034, 0.78) | Umber, about 2.7 times slot 0 in red, cloak stays clear of suit and scarf |
| 5 trim and scarf | (0.420, 0.130, 0.025, 0.72) | Spice orange shared by scarf, face wrap, bands, cuffs |
| `_furCol` | (0.45, 0.34, 0.20) | Sandy hood trim, the only fur colour edit that reaches a pixel |

Slot 5 needs no new slot, no renumbering, and no palette change for the
scarf to render spice. `PARAMS` slot 5 still carries transmission 0.12.
The optional lift to 0.30 from r5-08 stays untaken, and r5x-b05 argues
for 0.35 to 0.6 only after its thinness varying lands. Keep 0.12 for
Step 4 and judge backlit glow on the gate screenshot before stacking
transmission changes.

One r5-08 concern is already resolved in the current tree. Pristine
geometry wore slot 5 across the whole torso, giving a spice chest band
read. Current `build.js` lofts the torso on `M_ROBE`, and slot 5 now
covers only the face wrap, waist and chest bands, cuffs, grip, and leg
bands. The scarf joining slot 5 therefore reads as one trim set against
a dark suit, with no spice chest to explain away.

## The one caveat: shader override owns screen colour

`char.fragment.wgsl` still carries `stillsuitAlbedo(slot)`, and it
supersedes `PALETTE` rgb while roughness and `PARAMS` still come from
the uniforms. Its slot 5 value is (0.560, 0.145, 0.018), brighter and
more saturated than the palette table (0.420, 0.130, 0.025). Three
spice values now exist across the notes: palette table 0.420 red, shader
override 0.560 red, and r5x-d05 Scarf Spice Red at linear
(0.381, 0.042, 0.016), a deeper red with far less green.

Recommendation for the CEO before the Step 4 gate: pick `character.js`
`PALETTE` as the single source of truth, remove the override in the same
step that judges the scarf, and treat r5x-d05 as a UI and world reference
rather than a garment value. Judging the scarf through the override
would approve a brighter orange than the palette step actually ships,
and the mismatch would surface later as a mystery colour shift when the
override finally goes.

## Step 4 acceptance, rider side

Ready to run once the override call is made. Acceptance stays as r5-09
states, with rider checks added: build passes, boot reaches gameplay
with finite lean and roll, chase POV screenshot shows the scarf draped
at rest and streamed flat at speed, clear of the umber cloak, spice
matching the face wrap and bands, dark suit silhouette holding against
sand, no panel vanishing. Judge only after the controller lean fix, or
in shot mode, per the r5-09 sequencing caution.

## Checks run

- Read `r5-09-scarf.md` and `r5-08-rider.md` in full, plus the palette
  and backlit scarf notes `r5x-d05-palette.md` and
  `r5x-b05-scarf-shader.md`.
- Grepped current `cloth.js` and `build.js` for slot imports, panel
  order, scarf grid, bones, and slot 5 wearers.
- Read `PALETTE`, `PARAMS`, and `_furCol` in current `character.js` and
  `stillsuitAlbedo` in current `char.fragment.wgsl`.
- No source files changed. No live render run in this cross-check.
