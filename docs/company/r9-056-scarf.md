# r9-056 Scarf: rigid strip at rest, oversized sheet in frame

## Verdict

The scarf reads rigid because four settings stack in the same direction: a
0.94 m long closed tube, a perfectly straight flat rest shape, stiff top-row
shape memory, and heavy solver damping with weak rest wind. It reads oversized
because the tube is 0.20 m wide and hangs from y 1.52 to y 0.58 on a 1.79 m
figure, directly behind the torso where the over-shoulder camera looks. Fix
inside `makeScarf()` plus three per-panel solver knobs. Keep the panel
topology, shader, camera, and every other garment untouched, so the change
fits the single planned commit.

## Evidence

- Scale and shape, `src/character/cloth.js:323-340`: `cols: 12, rows: 14`,
  `renderCols: 24, renderRows: 42`. The ROWS table runs cy 1.520 down to
  0.580 (0.94 m of tail), half-width hw peaks at 0.102 (0.204 m wide), and
  half-thickness ht peaks at 0.025 (0.050 m thick). Figure height is 1.79 m
  (`src/character/figure.js:48`), so the tail alone covers 52 percent of body
  height and ends near knee level.
- Flat straight rest shape, `cloth.js:341-353`: every particle in a row shares
  one z (`p.bindPos[o + 2] = cz`), cz sits at -0.292 to -0.300 for rows 5 to
  13, and the only lateral curve is `cx = 0.014 * Math.sin(v * 7.0)`, a 14 mm
  wiggle. The robe and mantle bake pleats into the rest shape for exactly
  this reason (`cloth.js:157-172` and `cloth.js:238`); the scarf has none.
  Rest lengths come from the bind pose (`cloth.js:82-102`), so the distance
  and bending constraints faithfully preserve a straight board.
- Closed tube topology, `cloth.js:89` and `cloth.js:528`: ring links wrap with
  `(i + 1) % cols`. The scarf is a flattened inflated tube, so it resists
  folding across its width the way a real strip of cloth folds freely.
- Shape memory, `cloth.js:331`:
  `RATE = [Infinity, 40, 14, 6, 2.4, 1.3, 0.85, 0.6, 0.45, 0.36, 0.3, 0.26, 0.22, 0.18]`.
  The header scale at `cloth.js:15-20` calls 10 to 60 "follows the body
  closely" and 1 to 5 the range where cloth starts to read as cloth. Rows 1
  to 3 sit at 40, 14, 6, so the top third is welded in practice and the tail
  pivots as one piece from a stiff root. Anchors apply every iteration
  (`cloth.js:480-504`).
- Bending stiffness, `cloth.js:368` and `cloth.js:521`: 6 iterations, distance
  links at stiffness 1 (`cloth.js:528-535`), bending `bendK = 0.22` on the
  last 3 iterations against a two-row rest length of about 0.16 m of straight
  line. One global value serves robe, mantle, sleeves, and scarf alike.
- Weak forces at rest, `cloth.js:403-412` and `cloth.js:451-452`: default
  wind is 3.2 m/s (`src/core/settings.js:37-38`), so drag acceleration is
  about `3.2 * 0.085 * 3.2 = 0.87` m/s2 against gravity 9.81, turbulence adds
  roughly 0.06 m/s2, and `damp = Math.pow(0.90, h * 60)` removes 10 percent
  of velocity per 60 Hz frame. The tail settles into the bind pose and stays
  there. Even the soft tail rates (0.18 to 0.6) pull it back to the straight
  rest line within a few seconds.
- No drape contact, `cloth.js:329` and `cloth.js:371-372`: collision is
  `C_TORSO` only, capsule radius 0.175 around the root-to-neck axis. The tail
  hangs at z about -0.30, roughly 0.12 m clear of the capsule surface, so it
  never touches the back and never breaks its straight line.
- Frame presence, `src/core/camera.js:41,54,62-63`: minZ 0.12, distance 6.2,
  shoulder offset 0.85, pivot height 1.62. A 0.20 m wide, 0.94 m long sheet
  starting 0.10 m below the pivot, on the camera side of the character, fills
  the centre of frame at spawn and at minimum zoom (DIST_MIN 2.6,
  `camera.js:31`). Camera values look sane; the sheet size creates the
  clipping-frame impression.

## Exact proposed change

All edits in `src/character/cloth.js`.

1. Panel spec (`cloth.js:324-330`): `cols: 12, rows: 11`,
   `renderCols: 18, renderRows: 33`, `weaveU: 0.32, weaveV: 0.68`,
   keep `collide: C_TORSO, groundRows: 0`, add `bendK: 0.06, dragScale: 1.5,
   dampBase: 0.96`.
2. RATE (`cloth.js:331`):
   `[Infinity, 18, 6, 2.5, 1.2, 0.70, 0.45, 0.34, 0.28, 0.24, 0.20]`.
   Row 1 keeps the collar seated; rows 2 to 4 enter the 1 to 5 cloth range;
   the tail floor stays at 0.20, the bottom of the shape-memory band named
   at `cloth.js:19-20`, so the hem keeps its width.
3. ROWS table (`cloth.js:332-340`), 11 rows, tail 1.52 to 0.90 (0.62 m),
   max width 0.136 m, max thickness 0.026 m, hanging closer to the back:

   ```
   [1.520, -0.100, 0.058, 0.012], [1.495, -0.160, 0.066, 0.013],
   [1.445, -0.195, 0.068, 0.013], [1.385, -0.210, 0.067, 0.012],
   [1.320, -0.215, 0.065, 0.012], [1.250, -0.215, 0.062, 0.011],
   [1.180, -0.212, 0.058, 0.010], [1.110, -0.208, 0.053, 0.009],
   [1.040, -0.203, 0.047, 0.008], [0.970, -0.198, 0.040, 0.007],
   [0.900, -0.192, 0.031, 0.006],
   ```

   Mid-tail cz -0.215 leaves 40 mm clearance from the 0.175 torso capsule,
   close enough for pleats and sway to make occasional contact and break the
   straight line.
4. Rest curve and pleats (`cloth.js:342` and `cloth.js:350`):
   `const cx = 0.040 * v * Math.sin(v * 5.2);` and
   `p.bindPos[o + 2] = cz + v * (0.016 * Math.sin(a * 2 + 1.3) + 0.010 * Math.sin(a * 3 - 0.7));`
   This gives an S-curve root-to-tip and plus or minus 26 mm of z pleat at
   the hem, matching the robe approach at `cloth.js:165-172`.
5. Solver plumbing, defaults preserve current behaviour for other panels:
   in the constructor near `cloth.js:53-60` add
   `this.bendK = spec.bendK ?? 0.22; this.dragScale = spec.dragScale ?? 1; this.dampBase = spec.dampBase ?? 0.90;`
   At `cloth.js:451-452` use `const drag = 0.085 * wmag * p.dragScale;` and
   `const damp = Math.pow(p.dampBase, h * 60);`
   At `cloth.js:521` use `const bendK = iteration >= ITERATIONS - 3 ? p.bendK : 0;`
   (`p` is already destructured or in scope at each site; `_distance` receives
   `p` as its first argument.)

Expected rest behaviour: wind drag acceleration rises to about 1.3 m/s2,
damping loss drops from 10 percent to 4 percent per frame, bending resistance
drops by roughly 73 percent, and the rest shape itself carries curve. The
tail should sway and settle with visible lag after turns. During surf the
drag scale also raises whip, which suits a light scarf.

## Top risk

Capsule contact jitter plus tail collapse. Pleats reach z about -0.19 at
mid-tail, inside the 0.175 capsule reach once sway starts, and `_collide`
runs once after the constraint loop (`cloth.js:484`), so push-out can fight
the anchors frame to frame and buzz against the mantle. The softer bendK
0.06 and tail RATE floor 0.20 also raise the chance the hem folds into a
narrow rope during a long surf. If either shows, first knobs: cz mid-tail
from -0.215 to -0.225, then bendK 0.06 to 0.10. Keep RATE unchanged during
that check so one variable moves at a time.

## Test

1. Spawn idle 10 s, screenshot at default camera: tail shows S-curve and
   pleats, tip drifts with gusts, sheet occupies a narrow band right of the
   torso. Fail sign: straight vertical strip or centre-frame sheet.
2. Walk a tight 360 degree turn both directions, then stop: tail lags,
   swings past centre, settles within about 2 s, zero buzzing against the
   back.
3. Hold right-click surf 5 s at speed, release: tail streams behind, keeps
   visible width (no rope collapse), recovers drape within about 3 s of
   stopping, zero stretch spikes.
4. Zoom to DIST_MIN and orbit behind the character: scarf stays clear of the
   near plane and covers under a quarter of frame width.
5. Regression glance at robe, mantle, sleeves at rest and surf: identical to
   before, since their panel specs take the new defaults.
