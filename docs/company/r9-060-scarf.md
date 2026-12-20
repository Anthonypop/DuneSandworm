# r9-060 Scarf: rigid strip at rest, oversized sheet in clipping frames

## Verdict

The scarf reads rigid at rest because its authored shape, its constraint set, and the rest-state forces all agree on one answer: a straight, flat, vertical strip. Tuning inside `makeScarf()` plus two panel-local solver knobs fixes the read. The oversized sheet in clipping frames is mostly scale: the tail is 0.20 m wide and 0.94 m long, so any frame where the camera sits inside or beside it fills with cloth. Shrinking the panel to roughly 43 percent of its current area cuts that sheet down. The camera entering the worm and scarf at spawn belongs to the worm gating and camera work in the same commit; this note only removes the scarf contribution.

## Evidence

Geometry, `src/character/cloth.js:323-357`:

- Panel is 12 cols by 14 rows, rendered 24 by 42 (`cloth.js:325-326`).
- `ROWS` (`cloth.js:332-340`) runs y 1.520 down to 0.580, a 0.94 m tail ending near the knees. Half-width `hw` peaks at 0.102, so full width is 0.204 m, close to half the mantle diameter (mantle radius peaks at 0.246, `cloth.js:198-203`).
- Bind position (`cloth.js:348-350`): `x = cx + sin(a)*hw`, `y = cy + cos(a)*ht`, `z = cz`. Every particle in a row shares one z value. The ring cross-section lies in the XY plane and the panel has zero depth. It is a mathematically flat sheet, and the half-thickness `ht` (0.010 to 0.025) is spent on vertical wobble inside each row instead of front-to-back thickness.
- The only asymmetry is `cx = 0.014 * sin(v * 7.0)` (`cloth.js:344`), a 1.4 cm centreline sway. Compare the robe, which bakes three pleat frequencies into its rest shape because, per the comment at `cloth.js:145-153`, a smooth authored shape gives the solver nothing to break symmetry with. The scarf has no pleats.
- `finalise()` copies bind pose into `pos` and `prev` (`cloth.js:99-100` in the panel class), so spawn frame one already shows the authored strip with zero settle transient.

Shape memory and constraints:

- `RATE = [Infinity, 40, 14, 6, 2.4, 1.3, 0.85, 0.6, 0.45, 0.36, 0.3, 0.26, 0.22, 0.18]` (`cloth.js:331`). Rows 1 to 3 sit in the 6 to 40 band that the header (`cloth.js:15-19`) describes as following the body closely. The upper third of the tail is effectively welded to the chest target, and every row keeps a permanent pull toward the straight bind shape via `_anchors` (`cloth.js:488-509`).
- Rest lengths come from the bind pose (`cloth.js:82-98`), and `_distance` solves ring, vertical, and two-row bending links at stiffness 1, 1, and `bendK = 0.22` on the last three of six iterations (`cloth.js:517-538`). For a flat ribbon, that set preserves width, length, and straightness. Bending links preserve the straight centreline specifically.
- Collision is torso only (`cloth.js:329`), capsule radius 0.175 (`cloth.js:372`). Tail rows sit at z -0.280 to -0.300 (`cloth.js:336-339`), well clear of the capsule, so contact never disturbs the strip either.

Forces at rest, `cloth.js:411-418` and `cloth.js:449-467`, with `windStrength: 1.0` (`src/core/settings.js:38`):

- Field wind speed is `3.2 * gust`, gust between about 0.47 and 1.53, so apparent wind at standstill is roughly 1.5 to 4.9 m/s, typically near 3.2 m/s.
- Drag acceleration is `0.085 * w^2`: about 0.87 m/s^2 at 3.2 m/s against gravity 9.81 m/s^2. Equilibrium deflection is near 5 degrees, a tail offset of a few centimetres, and the anchor pull plus bending stiffness eat most of it.
- Turbulence terms (`cloth.js:460-467`) scale with `drag * 0.25`, about 0.07 m/s^2 at rest. Flutter is negligible.
- Damping `Math.pow(0.90, h * 60)` (`cloth.js:452`) keeps 90 percent of velocity per 60 Hz frame, which is heavy. Any sway that does start dies within a few frames.
- At surf speed the same formula gives `0.085 * 19.5^2`, about 32 m/s^2, so the tail streams correctly while surfing. The failure is specific to rest and walking pace, which matches the gate report.

Camera context, `src/core/camera.js`:

- `DIST_MIN = 2.6`, default distance 6.2, shoulder offset 0.85, pivot height 1.62 (`camera.js:31-32, 54-63`), `minZ = 0.12` (`camera.js:41`). The arm has ground clearance only (`camera.js:175-196`); nothing keeps the eye out of the character cloth. A 0.20 by 0.94 m sheet 0.12 m from the near plane fills the frame, which is the clipping-frame sheet in the gate report.

## Exact proposed change

All edits stay inside `src/character/cloth.js`. One commit, alongside the worm gating work.

1. Panel spec (`cloth.js:324-330`): keep cols 12, rows 14. Set `renderRows: 36`, `weaveU: 0.30`, `weaveV: 0.68` so weave density stays physical at the new size. Add two panel-local fields, `bendK: 0.05` and `dampPow: 0.96`, read in the constructor with defaults `0.22` and `0.90` so robe, mantle, and sleeves keep current behaviour exactly.

2. `RATE` (`cloth.js:331`) becomes:
   `[Infinity, 18, 6, 2.2, 1.0, 0.55, 0.35, 0.25, 0.18, 0.14, 0.11, 0.09, 0.07, 0.06]`
   Row 0 stays welded to the neck. The tail floor of 0.06/s keeps a slow shape-memory pull while letting gusts move the hem. Ring and vertical distance links still prevent collapse into a rope.

3. `ROWS` (`cloth.js:332-340`) becomes a 0.62 m tail ending at the small of the back, max width 0.132 m, sitting closer to the body:
   ```
   [1.520, -0.100, 0.058, 0.014], [1.475, -0.150, 0.064, 0.014],
   [1.430, -0.185, 0.066, 0.013], [1.382, -0.205, 0.066, 0.013],
   [1.334, -0.220, 0.064, 0.012], [1.286, -0.230, 0.062, 0.012],
   [1.238, -0.236, 0.060, 0.011], [1.190, -0.240, 0.057, 0.011],
   [1.142, -0.242, 0.054, 0.010], [1.094, -0.242, 0.050, 0.010],
   [1.046, -0.240, 0.046, 0.009], [0.998, -0.238, 0.042, 0.008],
   [0.950, -0.235, 0.038, 0.008], [0.900, -0.232, 0.033, 0.007],
   ```
   Tail z of -0.232 to -0.242 keeps 6 cm clearance from the 0.175 torso capsule, close enough that inward sway makes soft contact instead of hanging in empty space.

4. Bind position (`cloth.js:344-350`) gains real thickness and baked pleats:
   ```
   const cx = 0.030 * Math.sin(v * 5.5);
   const pleat = v * (0.020 * Math.sin(Math.sin(a) * 4.5 + v * 4.0)
                    + 0.010 * Math.sin(Math.sin(a) * 7.5 - v * 3.0));
   p.bindPos[o]     = cx + Math.sin(a) * hw;
   p.bindPos[o + 1] = cy;
   p.bindPos[o + 2] = cz + Math.cos(a) * ht + pleat;
   ```
   Thickness now runs front to back (2 * ht, 1.4 to 2.8 cm). Pleats deepen toward the hem and vary across the width via `sin(a)`, so front and back faces share the wave and the tube keeps its thickness. Rest lengths pick the pleats up automatically through `finalise()`.

5. Solver wiring: in `_distance` (`cloth.js:521`), `const bendK = iteration >= ITERATIONS - 3 ? p.bendK : 0;`. In `_step` (`cloth.js:452`), `const damp = Math.pow(p.dampPow, h * 60);`. Scarf values 0.05 and 0.96 soften straightness enforcement and let sway persist; every other panel keeps 0.22 and 0.90 through the constructor defaults.

Expected rest behaviour: gust peaks near 4.9 m/s give drag near 2.0 m/s^2, a deflection near 12 degrees, and hem travel around 10 cm on a 0.62 m tail, with pleats catching light through the swing. Walking pace adds apparent wind and the tail trails visibly. Surf behaviour is unchanged in kind, since 32 m/s^2 of drag still dominates every anchor rate in the new table.

## Top risk

The soft tail (RATE floor 0.06, bendK 0.05, dampPow 0.96) slowly twists or folds into a rope during long idle periods, or pops against the torso capsule now that the tail hangs 6 cm from it. The ring constraints and the 0.06/s anchor floor are the guards. If the 60 second idle test shows twist, raise the last four RATE values to `[0.14, 0.12, 0.10, 0.09]` before touching anything else; that trades a little sway for shape recovery in one line.

## Test

1. Spawn, stand still 60 seconds, camera at default 6.2 m behind and to the side. Pass: hem sways at least 4 cm peak to peak in gusts, pleats visible, tail still a flat ribbon at 60 seconds with width intact.
2. Walk forward 10 seconds, stop. Pass: tail trails during the walk and settles within about 2 seconds of stopping, with one visible overshoot swing.
3. Hold right-click surf for 5 seconds at speed, release. Pass: tail streams back flat while surfing, recovers to hanging sway after release, no capsule popping through the torso.
4. Zoom to `DIST_MIN` 2.6 m and orbit a full circle at spawn. Pass: scarf occupies a narrow band of frame at every angle; any full-frame sheet points at camera or worm placement, with scarf scale already ruled out.
5. Repeat test 1 at 30 Hz and 144 Hz frame caps. Pass: sway amplitude and settle time match the 60 Hz run closely, since RATE and damping are both time-based.
