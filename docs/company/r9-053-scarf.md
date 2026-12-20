# r9-053 scarf: rigid strip at rest, oversized sheet in clipping frames

## Verdict

The scarf reads as a rigid strip because its rest shape, constraint set, and
anchor rates all agree on one straight vertical slab, and gravity pulls along
that slab. It reads as an oversized sheet in clipping frames because that slab
is 0.94 m long, 0.20 m wide, flat toward the camera, and rendered double
sided. Fix inside `makeScarf` plus two small per-panel solver knobs: shorten
and narrow the tail, soften the upper RATE rows, bake a fold into the rest
shape, cut bending stiffness for this panel only, and raise rest turbulence
for this panel only. Keep the global solver values untouched so robe, mantle,
and sleeves keep their current feel. This fits the single planned commit and
leaves the worm visibility gate and camera arm collapse to their owners.

## Evidence

- Scale and shape, `src/character/cloth.js:323-341`: `makeScarf` builds
  cols 12, rows 14, renderCols 24, renderRows 42, weaveU 0.46, weaveV 1.05,
  collide `C_TORSO` only. ROWS run cy 1.520 down to 0.580, a 0.94 m tail
  ending near mid thigh, past the mantle hem near 1.05 to 1.16
  (`cloth.js:209-246`) and past the robe waist at 0.990 (`cloth.js:142-187`).
  Half width hw peaks at 0.102, so full width reaches 0.204 m. Face area is
  roughly 0.19 m2.
- Flat cross-section, `cloth.js:343-352`: every particle in a row shares one
  cz value. x uses `sin(a) * hw`, y uses `cos(a) * ht` with ht 0.010 to
  0.025, z stays constant per row. The closed tube therefore has width in x,
  a thin lip in y, and zero depth in z. The broad face points straight back
  toward the third-person camera. `src/character/character.js:316` sets
  `backFaceCulling = false` on the cloth material, so the sheet draws from
  inside as well.
- Plumb hang, `cloth.js:332-341`: cz settles at -0.283 to -0.300 for the
  lower half and cx wobble is only `0.014 * Math.sin(v * 7.0)` at
  `cloth.js:345`. Gravity at `cloth.js:466` pulls straight down the panel
  axis, so the equilibrium pose equals the authored straight pose. The robe
  and mantle avoid this with baked pleats in the rest shape
  (`cloth.js:160-187` robe fold terms, `cloth.js:240-246` mantle pleat). The
  scarf has no fold term, and rest lengths measured from the bind pose at
  `cloth.js:84-101` preserve the slab exactly.
- Anchor rates, `cloth.js:331`: RATE is Infinity, 40, 14, 6, 2.4, 1.3, 0.85,
  0.6, 0.45, 0.36, 0.3, 0.26, 0.22, 0.18. The header at `cloth.js:14-21`
  calls 10 to 60 close following and 0.2 to 0.5 shape memory. Rows 1 to 3 sit
  in close-following territory, so the top third of the tail tracks the chest
  as one piece. Every column in a row shares the same rate and the same bone
  (`j < 2 ? B_NECK : B_CHEST`, `cloth.js:351`), so rows translate as rigid
  rings with no edge lag.
- Constraint stiffness, `cloth.js:368`, `cloth.js:480-484`,
  `cloth.js:518-535`: ITERATIONS is 6, distance links solve at stiffness 1,
  and bending links two rows apart solve at bendK 0.22 on the last three
  iterations. The closed ring links (`cloth.js:528`, wrap via `% cols`)
  preserve the flattened ellipse, which blocks creasing and twisting.
- Weak rest excitation, `cloth.js:408-418` and `cloth.js:445-467`: apparent
  wind at rest is 3.2 times windStrength (default 1.0,
  `src/core/settings.js:37-38`) with gust variation. Drag is
  `0.085 * wmag`, near 0.27 at rest, giving wind acceleration near
  0.87 m/s2 against gravity 9.81. Turbulence enters at
  `drag * 0.25`, near 0.06 m/s2. Damping `Math.pow(0.90, h * 60)` at
  `cloth.js:452` removes 10 percent of velocity per frame at 60 fps. The
  solver holds the slab still at spawn.
- Collision gap, `cloth.js:329` and `cloth.js:371-372`: the scarf collides
  with `C_TORSO` only, capsule radius 0.175 from B_ROOT to B_NECK. Rest cz
  near -0.29 sits about 0.11 m behind that capsule surface, so collision
  rarely engages, and arms and legs have no capsule check for this panel.
  A swinging 0.94 m tail can pass through thighs and sleeves unchecked.
- Clipping context, `src/core/camera.js:31` and `src/core/camera.js:41`:
  DIST_MIN is 2.6 and minZ is 0.12. At normal arm length the scarf is a
  small part of frame. The sheet effect appears when the arm collapses
  inside the worm or terrain and the eye lands within a few decimetres of a
  0.19 m2 double-sided face. Scarf tuning shrinks the blast radius. Arm
  collapse itself belongs to the camera fix.

## Exact proposed change

All values land in `src/character/cloth.js`. One commit, scarf scope only.

1. Panel params at `cloth.js:324-330`: renderCols 24 to 18, renderRows 42
   to 28, weaveU 0.46 to 0.30, weaveV 1.05 to 0.62,
   collide `C_TORSO` to `C_TORSO | C_LEGS | C_ARM_L | C_ARM_R`. Add two spec
   fields read in the `ClothPanel` constructor near `cloth.js:53-59` with
   defaults for every other panel: `bendScale: 0.35` and `turbScale: 3.0`.
2. RATE at `cloth.js:331` becomes:
   `[Infinity, 18, 7, 3.2, 1.6, 1.0, 0.7, 0.5, 0.38, 0.3, 0.26, 0.22, 0.2, 0.18]`
   Tail rows keep shape memory in the 0.18 to 0.38 band so the shorter tail
   holds its width and avoids rope collapse. Upper rows drop into the loose
   band from the header guide at `cloth.js:17`.
3. ROWS at `cloth.js:332-341` becomes a 0.59 m tail ending at cy 0.934,
   just below the mantle hem, half width peaking at 0.068 (full width
   0.136 m), face area near 0.08 m2, a 58 percent cut:

   ```js
   const ROWS = [
       [1.520, -0.100, 0.060, 0.014], [1.500, -0.160, 0.066, 0.015],
       [1.462, -0.200, 0.068, 0.015], [1.414, -0.225, 0.066, 0.014],
       [1.366, -0.240, 0.064, 0.014], [1.318, -0.250, 0.062, 0.013],
       [1.270, -0.255, 0.060, 0.013], [1.222, -0.256, 0.058, 0.012],
       [1.174, -0.254, 0.055, 0.012], [1.126, -0.250, 0.052, 0.011],
       [1.078, -0.245, 0.048, 0.011], [1.030, -0.240, 0.044, 0.010],
       [0.982, -0.234, 0.038, 0.009], [0.934, -0.228, 0.030, 0.008],
   ];
   ```

4. Rest-shape fold and edge lag in the fill loop at `cloth.js:342-353`:
   cx amplitude 0.014 to 0.035 with `Math.sin(v * 5.2)`. Add depth across
   the width: `p.bindPos[o + 2] = cz + 0.022 * v * Math.sin(Math.sin(a) * 3.0);`
   so edges and centre sit at different depths and rest lengths preserve a
   soft S fold. Vary rate per column:
   `p.pinRate[...] = RATE[j] * (0.8 + 0.4 * Math.abs(Math.sin(a)));`
   with Infinity preserved for row 0. Bone split `j < 2` to `j < 3` so head
   turns carry one more row.
5. Solver knobs, minimal lines: at `cloth.js:521`,
   `const bendK = (iteration >= ITERATIONS - 3 ? 0.22 : 0) * (p.bendScale ?? 1);`
   giving the scarf an effective bendK near 0.077. At `cloth.js:465-467`,
   multiply only the turbulence terms by `(p.turbScale ?? 1)`, keeping wind
   drag and gravity unchanged, so surf speed behaviour stays governed by
   apparent wind. Rest turbulence acceleration rises from near 0.06 to near
   0.18 m/s2, enough for a slow ripple against the softer rates and fold.

Expected read: spawn shows a waist-length tail with a visible fold, slow
edge ripple, and lag on turns. A collapsed camera frame shows a sheet near
0.08 m2 with a curled tip, a smaller and softer obstruction while the camera
fix lands.

## Top risk

Softer upper rates plus tripled turbulence can make the tail whip during
surf runs and swing into the camera more often, trading a rigid strip for a
flapping one. Apparent wind at surf speed already produces drag several
times gravity (`cloth.js:445-451`), and turbulence scales with that drag.
Mitigation inside the same commit if the test shows whip: turbScale 3.0 to
1.8 first, then RATE rows 4 to 6 up by 30 percent (1.6 to 2.1, 1.0 to 1.3,
0.7 to 0.9). Keep scale and fold values fixed during that adjustment so one
variable moves at a time. Secondary risk: the shorter tail may read as a
collar flap against the mantle. The fold depth and edge lag carry the scarf
read at the new length.

## Test

1. Spawn idle, camera behind at default distance 6.2
   (`src/core/camera.js:54-55`): watch
   10 seconds. Pass when the tip drifts side to side by at least a few
   centimetres, the fold stays visible, and the tail ends near the waist
   clear of the robe hem.
2. Walk a tight circle and stop. Pass when edges lag the centre, the tail
   settles within about 2 seconds, and no part passes through thighs,
   sleeves, or mantle.
3. Hold right-click surf for a full run with turns. Pass when the tail
   streams back with a wave along its length, width holds without rope
   collapse, and no sustained whip crosses the camera view.
4. Zoom to DIST_MIN 2.6 and pitch down, then force a close frame against
   terrain. Pass when the scarf covers a clearly smaller share of frame
   than the current build and the tip curl keeps the face off axis.
5. Regression check robe, mantle, and both sleeves at idle and surf speed.
   Pass when their motion matches the current build, confirming bendScale
   and turbScale defaults of 1 held for every other panel.
