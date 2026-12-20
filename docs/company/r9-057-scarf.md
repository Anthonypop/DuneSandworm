# r9-057 Scarf: rigid strip at rest, oversized sheet in clipping frames

## Verdict

The scarf reads rigid at rest because three settings stack: a perfectly flat bind plane, hard pin rates over the upper half, and shape memory that preserves that flat plane. Its scale makes every clipping frame worse: a 0.94 m long, 0.20 m wide double sheet hanging 0.12 m clear of the back fills the screen the moment the camera near plane crosses it. Fix inside `makeScarf()` plus two per-panel solver knobs in the same single commit: shrink it about 30 percent, free rows 2 to 6, bake folds into the rest shape, soften bending for this panel only, and raise its wind response. Camera clipping itself needs the camera fix from its own lane; a smaller scarf only reduces the damage per clipped frame.

## Evidence

- Flat bind plane: `src/character/cloth.js:348-350` sets `x = cx + sin(a) * hw`, `y = cy + cos(a) * ht`, `z = cz` with one constant `cz` per row. Every particle in a row shares one z, so the panel is a planar ribbon. The only break is `cx = 0.014 * sin(v * 7.0)` at line 344, a 1.4 cm sideways wiggle. Compare the robe pleats at lines 163-167 and mantle pleat at line 239: both bake folds into the rest shape. The scarf got none.
- Shape memory locks the plane in: `finalise()` at lines 87-108 measures `restU`, `restV`, and two-row `restB` from the bind pose, so the authored shape is the rest shape. Distance links solve at stiffness 1 (lines 528-531) and bending at `bendK = 0.22` on the last three of six iterations (line 521). The solver faithfully preserves a flat sheet.
- Pin rates weld the upper half: `RATE` at line 331 is `[Infinity, 40, 14, 6, 2.4, 1.3, 0.85, ...]`. The file header at lines 15-19 defines 10-60 as close following with a frame or two of give, 1-5 as loose cloth, 0.2-0.5 as shape memory only. Rows 1 to 3 sit in the close-follow band, row 4 at 2.4 and row 5 at 1.3 barely enter the loose band, and rows 6 to 13 at 0.85 down to 0.18 are shape memory. Half the scarf tracks the chest bind pose rigidly; the free half inherits a straight line from it.
- Weak rest wind: apparent wind is `3.2 * S.windStrength` (line 413) with `windStrength: 1.0` default (`src/core/settings.js:38`). Drag is `0.085 * wmag` (line 451), giving roughly 0.9 m/s2 of wind acceleration at rest against 9.81 gravity (line 466) and pin pulls of 6 to 40 per second. Turbulence (lines 460-467) scales with the same small drag. Nothing at rest can bend the strip visibly.
- Oversized scale: `ROWS` at lines 332-340 runs `cy` from 1.520 down to 0.580, a 0.94 m tail ending near the knees, with `hw` up to 0.102 for 0.204 m width and `ht` up to 0.025. The ring lies in the XY plane, so the closed tube renders as two overlapping sheets offset vertically by `2 * ht`, about 5 cm. Render tessellation is 24 by 42 (line 326) with Catmull-Rom reconstruction, so the sheet edges stay smooth and slab-like.
- Floating clear of the body: `cz` reaches -0.300 (line 337) while the torso capsule radius is 0.175 (line 372) and the scarf collides only against `C_TORSO` (line 329). The gap is about 0.125 m, so collision never touches it at rest and the strip hovers behind the back as a separate board.
- Clipping frames: camera `minZ` is 0.12 and `DIST_MIN` is 2.6 (`src/core/camera.js:31,41`), and the arm distance is measured from a spring pivot (`src/core/camera.js:139,171`). During surf lag or a fast yaw swing the eye can cross the scarf plane, and a 0.94 by 0.20 m pale sheet at near-plane range covers most of the frame. Shrinking the panel cuts that coverage roughly in half by area.

## Exact proposed change

All edits in `src/character/cloth.js`, inside the one planned commit. No other garment changes behaviour.

1. Panel spec (lines 324-330): keep `cols: 12, rows: 14` for fold sampling. Set `renderCols: 24, renderRows: 36`, `weaveU: 0.32, weaveV: 0.82`, keep `aoTop: 0.70, aoBottom: 0.55`, keep `collide: C_TORSO`. Add two spec fields: `bendK: 0.08, dragScale: 1.35`.
2. Solver knobs: in `ClothPanel` constructor store `this.bendK = spec.bendK ?? 0.22;` and `this.dragScale = spec.dragScale ?? 1;`. In `_distance` (line 521) use `const bendK = iteration >= ITERATIONS - 3 ? p.bendK : 0;`. In `_step` (line 451) use `const drag = 0.085 * wmag * p.dragScale;`. Defaults keep robe, mantle, and sleeves identical.
3. RATE (line 331) becomes `[Infinity, 18, 6, 2.6, 1.4, 0.9, 0.6, 0.45, 0.35, 0.3, 0.26, 0.22, 0.2, 0.18]`. Row 1 at 18 still anchors at the neck inside the close-follow band. Rows 2 to 4 enter the loose band. The tail keeps shape-memory rates so it holds form without collapsing into a rope.
4. ROWS (lines 332-340) becomes, as `[cy, cz, hw, ht]`:
   `[1.520, -0.095, 0.058, 0.014], [1.500, -0.150, 0.066, 0.015], [1.455, -0.190, 0.070, 0.015], [1.395, -0.215, 0.070, 0.015], [1.330, -0.230, 0.068, 0.014], [1.265, -0.238, 0.066, 0.014], [1.200, -0.242, 0.063, 0.013], [1.135, -0.243, 0.060, 0.012], [1.070, -0.242, 0.056, 0.012], [1.010, -0.240, 0.052, 0.011], [0.950, -0.237, 0.047, 0.010], [0.895, -0.233, 0.041, 0.009], [0.845, -0.229, 0.034, 0.008], [0.800, -0.225, 0.026, 0.007]`.
   Result: length 0.72 m ending at mid-thigh, max width 0.14 m, sheet separation 3 cm, back gap about 0.068 m from the torso capsule surface.
5. Rest-shape folds (lines 344-350): set `const cx = 0.030 * Math.sin(v * 5.5);` and `p.bindPos[o + 2] = cz + v * (0.022 * Math.sin(a * 2 + 0.7) + 0.010 * Math.sin(a * 5 + 1.9));`. The z ripple grows toward the tail and varies across the width, so `restB` preserves gentle folds and the strip catches light unevenly at rest. Amplitude stays under the 0.068 m back gap, so folds clear the torso capsule.

Expected rest behaviour: upper rows follow the neck with visible give, mid rows sway under gust term (line 415) with 1.35x drag, tail keeps a folded S-curve from shape memory. Surf behaviour: apparent wind still lays it back; smaller area plus closer `cz` keeps it off the camera arm path more often.

## Top risk

Freeing rows 2 to 4 plus 1.35x drag can whip the tail into the torso or arms during surf turns, since collision covers only the torso capsule (line 329) and arms have no capsule in this panel mask. Watch for tail-through-mantle frames at surf speed near 19 m/s. Mitigation if seen: drop `dragScale` to 1.15 first, keep the new RATE and scale. Secondary risk: row 1 at rate 18 may lag visibly during fast head turns; raise row 1 to 24 if the neck anchor slides.

## Test

1. Spawn, hold still 10 seconds, screenshot from behind at default distance 6.2. Pass: scarf shows an S-curve with fold shading, tail tip moves with gusts, no straight vertical strip.
2. Walk a slow circle and sprint 20 m. Pass: scarf trails with lag, neck anchor stays seated, tail clears the mantle.
3. Hold right-click surf 15 seconds with two hard carves, release, stop. Pass: scarf streams back during surf, settles into folds within 2 seconds of stopping, zero tail-through-body frames in a screen recording scrub.
4. Zoom to minimum distance and yaw 360 degrees around the character, then repeat during surf. Pass: any near-plane crossing covers under a quarter of the frame and lasts under 3 frames. Full elimination of clipping depends on the camera lane fix.
5. Regression check robe, mantle, sleeves at rest and surf. Pass: identical look to before, confirming the `bendK` and `dragScale` defaults held.
