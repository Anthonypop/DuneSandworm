# R9-055 Scarf: rigid strip at rest, oversized sheet in clipping frames

## Verdict

The scarf reads as a board because four settings stack in the same direction:
a flat closed-tube rest shape, hard distance plus bending constraints shared
with every garment, a stiff pin-rate ladder down the top half, and strong
velocity damping paired with weak rest-state wind. Its authored size then
magnifies the problem in clipping frames: roughly 0.94 m long and 0.20 m wide,
hanging in one flat plane behind the back. Fix inside `makeScarf()` plus two
optional per-panel solver knobs (`bendK`, `dragScale`, `dampBase`) with
defaults that leave robe, mantle and sleeves byte-identical in behaviour.
Ship inside the single planned commit. The worm visibility gate and camera
collision belong to sibling notes; this note only shrinks and softens the
sheet those frames expose.

## Evidence

- Size and flatness, `src/character/cloth.js:323-356`: `cols: 12, rows: 14`,
  `renderCols: 24, renderRows: 42`. The ROWS table runs `cy` 1.520 down to
  0.580 (0.94 m of drop) with half-width `hw` up to 0.102 (0.204 m wide).
  Every particle in a row shares one `cz` (line 349, `p.bindPos[o + 2] = cz`),
  and `ht` puts the ring thickness into Y (line 348). Each ring is therefore
  a flat ellipse in the XY plane and the whole panel is one flat ribbon at
  `cz` between -0.100 and -0.300. The only rest-shape variation is
  `cx = 0.014 * Math.sin(v * 7.0)` (line 344), a 1.4 cm centreline wiggle.
  Compare the robe pleats at lines 158-168 and the mantle pleat at line 239:
  those panels seed folds into the rest shape, the scarf seeds none, so the
  solver preserves a sheet and Catmull-Rom render reconstruction smooths it
  further.
- Closed tube topology, `src/character/cloth.js:79-105` and `521-538`: rest
  lengths are measured around the ring (`restU`, wrapping `i + 1 mod cols`),
  down the panel (`restV`) and two rows apart (`restB`). `_distance` solves
  ring and vertical links at stiffness 1 and bending links at `bendK = 0.22`
  on the last three of `ITERATIONS = 6` (lines 368, 480-483, 521). A closed
  ring resists curling across the width, and the two-row bending link resists
  curling along the length. On a robe tube that yields garment structure. On
  a flat 12-wide ribbon it yields a strip of card.
- Pin-rate ladder, `src/character/cloth.js:331`:
  `RATE = [Infinity, 40, 14, 6, 2.4, 1.3, 0.85, 0.6, 0.45, 0.36, 0.3, 0.26, 0.22, 0.18]`.
  The header at lines 15-20 defines 10-60 as following the body closely and
  0.2-0.5 as shape memory only. Rows 0-3 sit in the welded-to-tight band, so
  the top ~0.23 m tracks the neck and chest target rigidly. Rows 12-13 sit at
  0.22 and 0.18, and `_anchors` (lines 488-509) pulls every particle toward
  its skinned bind target with weight `(1 - exp(-rate * h)) / ITERATIONS`
  each iteration, so shape memory constantly re-flattens the tip toward the
  authored plane. Bones are `B_NECK` for rows 0-1 and `B_CHEST` below
  (line 351), so the target itself is one rigid chest-locked strip.
- Rest-state forces lose to damping, `src/character/cloth.js:411-418,
  449-467`: field wind is `3.2 * S.windStrength` with `windStrength: 1.0`
  (`src/core/settings.js:38`), gust factor near 1. Quadratic drag gives
  `drag = 0.085 * wmag`, about 0.27 at rest, so wind acceleration is roughly
  0.6 m/s^2 against gravity at 9.81 m/s^2, and turbulence adds about
  0.06 m/s^2. Damping `Math.pow(0.90, h * 60)` (line 452) keeps 90 percent
  of velocity per 60 Hz frame. The strip hangs straight, and any sway dies
  within a few frames. Surf speed flips this: apparent wind near 19 m/s gives
  drag acceleration near 31 m/s^2, which lays the panel out, matching the
  header note at lines 445-448. The failure is specific to rest and walking.
- Collision gives no shaping, `src/character/cloth.js:329, 371-381, 542-571`:
  the scarf collides with `C_TORSO` only, capsule radius 0.175. Rows below
  the shoulders sit at `cz` -0.265 to -0.300, clear of the capsule surface,
  so contact never breaks the plane into folds.
- Clipping-frame magnification, `src/core/camera.js:31, 41, 54, 62-63`:
  normal zoom stops at `DIST_MIN = 2.6` with `minZ = 0.12`, distance 6.2,
  shoulder offset 0.85, pivot height 1.62. Ordinary framing keeps the scarf
  small. Frames where the camera ends up inside the worm or character put the
  eye centimetres from a 0.94 m flat plane parked 0.30 m behind the pivot
  line, and that plane fills the screen. Shrinking the panel cuts the damage
  from those frames while the camera and worm fixes remove their cause.

## Exact proposed change

All values land in `src/character/cloth.js`. Three one-line solver reads plus
the `makeScarf()` body. No other panel changes behaviour.

1. Per-panel knobs with current behaviour as defaults. In the `ClothPanel`
   constructor near line 59 add:

   ```js
   this.bendK = spec.bendK ?? 0.22;
   this.dragScale = spec.dragScale ?? 1;
   this.dampBase = spec.dampBase ?? 0.90;
   ```

   Line 451 becomes `const drag = 0.085 * wmag * p.dragScale;`
   Line 452 becomes `const damp = Math.pow(p.dampBase, h * 60);`
   Line 521 becomes `const bendK = iteration >= ITERATIONS - 3 ? p.bendK : 0;`

2. Scarf spec, lines 324-330:

   ```js
   name: "scarf", cols: 12, rows: 14, matId: M_TRIM,
   renderCols: 24, renderRows: 32,
   weaveU: 0.30, weaveV: 0.78,
   aoTop: 0.70, aoBottom: 0.55,
   collide: C_TORSO, groundRows: 0,
   bendK: 0.05, dragScale: 1.5, dampBase: 0.96,
   ```

   `bendK` 0.22 to 0.05 lets the strip curl along its length.
   `dragScale` 1.5 lifts rest wind acceleration to roughly 0.9 m/s^2, enough
   for visible sway, and surf drag to roughly 46 m/s^2, still inside what
   six hard distance iterations already absorb today.
   `dampBase` 0.96 keeps flutter alive across frames at rest.
   `weaveU` 0.30 and `weaveV` 0.78 match the smaller physical surface, so
   weave scale stays honest per the comment at line 136.

3. Softer pin ladder, line 331:

   ```js
   const RATE = [Infinity, 18, 6, 2.2, 1.0, 0.55, 0.38, 0.30, 0.24, 0.20, 0.16, 0.13, 0.11, 0.09];
   ```

   Row 0 stays welded at the neck. Rows 1-3 drop from the tight band into
   the loose-cloth band from the header scale. The tip at 0.09 keeps a slow
   anti-collapse pull with a time constant near 11 s, weak enough to stop
   re-flattening the strip every frame.

4. Shorter, narrower rest shape, lines 332-340. Drop goes 0.94 m to 0.725 m,
   max width 0.204 m to 0.144 m, back offset -0.300 m to -0.238 m. Panel
   area falls by roughly 45 percent, which directly shrinks the sheet seen
   in clipping frames. Tip rests at `cy` 0.795, clear of the robe hem train
   and clear of the ground, so `groundRows: 0` stays correct.

   ```js
   const ROWS = [
       [1.520, -0.095, 0.062, 0.016], [1.500, -0.150, 0.070, 0.017],
       [1.455, -0.185, 0.072, 0.016], [1.395, -0.205, 0.072, 0.015],
       [1.330, -0.218, 0.070, 0.014], [1.265, -0.226, 0.068, 0.013],
       [1.200, -0.232, 0.066, 0.012], [1.135, -0.236, 0.063, 0.011],
       [1.070, -0.238, 0.060, 0.010], [1.005, -0.238, 0.056, 0.009],
       [0.945, -0.236, 0.052, 0.008], [0.890, -0.232, 0.047, 0.008],
       [0.840, -0.228, 0.041, 0.007], [0.795, -0.224, 0.034, 0.006],
   ];
   ```

5. Seed folds into the rest shape, lines 344-349. Centreline sway grows and
   each ring gains a z wave that deepens toward the tip, mirroring the robe
   pleat approach at lines 158-168:

   ```js
   const cx = 0.030 * Math.sin(v * 5.0);
   // inside the column loop, replacing line 349:
   p.bindPos[o + 2] = cz + 0.016 * Math.sin(a * 3 + v * 6.0) * (0.3 + 0.7 * v);
   ```

   Rest lengths in `finalise()` measure this wavy shape, so constraints
   preserve gentle folds instead of ironing them out.

## Top risk

Softening pin rates, bending and damping together can overshoot into a tip
that collapses toward a rope, wraps the torso capsule, or jitters against
the mantle during surf, since surf drag acceleration rises to roughly
46 m/s^2 while shape memory at the tip falls to 0.09. The header at lines
19-20 warns shape memory exists to stop hem collapse. Mitigation values are
already floored in the proposal: tip rate 0.09, `bendK` 0.05, `dragScale`
capped at 1.5. If the test below shows collapse or jitter, raise tip rates
to 0.14 and `bendK` to 0.09 before touching anything else, and keep the new
size table regardless.

## Test

1. Spawn, idle 10 s, screenshot plus short clip from behind and from the
   side. Pass: tip sways 3-8 cm laterally with visible fold shading, edges
   curve, no straight board silhouette. Stay idle 60 s. Pass: tip width
   holds, no rope collapse, no capsule wrap.
2. Walk, turn 180 degrees, run. Pass: scarf lags, swings across the back,
   settles within about 2 s, zero intersection with mantle or robe.
3. Hold right-click surf for 10 s at full speed, then release. Pass: scarf
   streams behind during surf, recovers drape after release, no jitter, no
   stretch spikes, frame rate unchanged from baseline.
4. Zoom to minimum distance and orbit a full circle, then reproduce the gate
   clipping frame. Pass: scarf occupies a small fraction of frame at minimum
   zoom, and the clipping frame shows a visibly smaller sheet than baseline
   screenshots while sibling camera and worm fixes land in the same commit.
