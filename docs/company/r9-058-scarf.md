# r9-058 scarf: rigid strip at rest, oversized sheet in clipping frames

## Verdict

The scarf solver runs correctly and still produces a rigid strip, because its
equilibrium shape equals its authored bind shape, and the authored shape is a
flat, oversized, fold-free plane. Four causes stack:

1. Scale: the tail is 0.94 m long and 0.204 m wide, area about 0.19 m2, hung
   0.28 to 0.30 m behind the spine axis. That is cape territory, and it fills
   the frame whenever the camera arm swings behind the character.
2. Geometry axis error: the ring thickness offset goes into Y, the same axis
   the spine descends along. Front and back faces share one Z value per row,
   so the tube collapses into a single flat sheet with zero depth.
3. Shape memory plus stiff constraints hold that plane exactly. Upper rows
   anchor hard to neck and chest, distance links solve at stiffness 1 over
   6 iterations, and the bending links preserve a straight spine.
4. Rest wind is too weak to break the plane. Apparent wind at spawn gives
   roughly 0.6 m/s2 horizontal acceleration against 9.81 m/s2 gravity, a
   deflection near 3.5 degrees, invisible on screen.

Fix inside `makeScarf` plus two small per-panel solver knobs in
`src/character/cloth.js`. One file, fits the single commit.

## Evidence

Panel definition, `src/character/cloth.js:323-331`:

- `cols: 12, rows: 14`, `renderCols: 24, renderRows: 42`,
  `weaveU: 0.46, weaveV: 1.05`, `collide: C_TORSO`, `groundRows: 0`.
- `RATE = [Infinity, 40, 14, 6, 2.4, 1.3, 0.85, 0.6, 0.45, 0.36, 0.3, 0.26, 0.22, 0.18]`.
  Rows 0 to 5 sit in the welded-to-close-follow band described at
  `cloth.js:14-19` (10 to 60 follows closely, 1 to 5 reads as cloth).
  Only rows 6 down reach cloth territory, and the tail rate 0.18 falls under
  the 0.2 to 0.5 shape-memory band at `cloth.js:18-19`.

Authored shape, `cloth.js:332-353`:

- `ROWS` runs `cy` 1.520 down to 0.580 (length 0.94 m, tail below the waist,
  mid-thigh height), `cz` -0.100 out to -0.300, `hw` up to 0.102 (width
  0.204 m), `ht` up to 0.025.
- `bindPos[o] = cx + sin(a) * hw`, `bindPos[o+1] = cy + cos(a) * ht`,
  `bindPos[o+2] = cz`. Thickness lands in Y. Every particle in a row shares
  one Z, so the closed tube from `cloth.js:3` renders as one plane. The
  Catmull-Rom reconstruction in `src/shaders/lib/charSkin.wgsl:96-137` wraps
  `u` around the tube and faithfully reproduces that plane at 24 by 42
  render resolution.
- Lateral curve is `cx = 0.014 * sin(v * 7.0)`, a 1.4 cm wiggle. The robe
  (`cloth.js:163-167`, pleats in the rest shape) and mantle
  (`cloth.js:239`) seed folds into bind positions because, per the robe
  comment, the solver preserves rest shape and a smooth cone stays a smooth
  cone. The scarf seeds zero folds.
- `finalise()` at `cloth.js:78-97` measures `restU`, `restV`, `restB` from
  bind positions, so every constraint defends the flat plane.
- Bones: rows 0 to 1 `B_NECK`, rows 2 down `B_CHEST` (`cloth.js:351`), so the
  whole tail target moves as one rigid chest attachment.

Solver forces, `cloth.js:368`, `cloth.js:414-484`:

- `ITERATIONS = 6`; `_distance` solves ring and spine links at stiffness 1
  (`cloth.js:528-535`) and bending links two rows apart at `bendK = 0.22`
  on the last 3 iterations (`cloth.js:521`). For a narrow strip this is a
  stiff beam.
- `_anchors` (`cloth.js:488-512`) pulls each particle toward its skinned
  target at `w = (1 - exp(-rate * h)) / ITERATIONS` per iteration. Gravity
  already points along the hanging plane, so anchor pull and gravity agree
  on the bind pose. Equilibrium equals the authored sheet.
- Wind: `ws = 3.2 * S.windStrength` with `windStrength: 1.0`
  (`src/core/settings.js:38`), gust factor at `cloth.js:418`. At rest
  `wmag` is about 3.2, `drag = 0.085 * wmag` is about 0.27
  (`cloth.js:451`), horizontal acceleration `w * drag` is about 0.6 m/s2.
  Turbulence adds `0.9 * drag * 0.25`, about 0.06 m/s2 (`cloth.js:465-467`).
  Damping `pow(0.90, h * 60)` (`cloth.js:452`) bleeds what little motion
  starts.
- Collision never engages: torso capsule radius 0.175 (`cloth.js:372`),
  scarf rows sit at `cz` -0.28 to -0.30, clearing the capsule surface by
  roughly 0.10 m. The one row inside the capsule, row 0 at `cz` -0.100, is
  welded at `Infinity` and `_collide` skips welded particles
  (`cloth.js:558`). The sheet floats off the back with zero contact
  damping or deflection. Arms are excluded from its collide mask.

Camera context, `src/core/camera.js:31-32, 41, 54`: `DIST_MIN = 2.6`,
`minZ = 0.12`, spawn distance 6.2. A 0.19 m2 pale sheet at 0.30 m behind the
spine is the largest cloth surface near the pivot after the robe, so any
frame where the arm passes close behind the character reads as the sheet
swallowing the view. Shrinking the sheet addresses the scarf share of the
clipping frames. Camera-inside-worm belongs to the worm and camera topics.

## Exact proposed change

All edits in `src/character/cloth.js`. No other file changes.

### 1. Panel params (`makeScarf`, replacing lines 324-331)

```js
const p = new ClothPanel({
    name: "scarf", cols: 16, rows: 14, matId: M_TRIM,
    renderCols: 32, renderRows: 36,
    weaveU: 0.30, weaveV: 0.72,
    aoTop: 0.70, aoBottom: 0.55,
    collide: C_TORSO | C_ARM_L | C_ARM_R, groundRows: 0,
    windScale: 2.6, bendScale: 0.35,
});
const RATE = [Infinity, 22, 7, 2.8, 1.2, 0.7, 0.5, 0.4, 0.34, 0.3, 0.27, 0.25, 0.23, 0.22];
```

Rationale: 16 cols gives 4 samples per fold across the width, matching the
robe fold sampling rule at `cloth.js:131-134`. RATE reaches the 1 to 5 cloth
band by row 3, and the tail floor rises to 0.22, inside the shape-memory
band, so the tip keeps its authored taper. Arm capsules join the mask so a
swinging tail deflects off forearms (radii 0.078 and 0.068,
`cloth.js:377-380`).

### 2. Authored shape (replacing `ROWS` and the bind loop, lines 332-353)

Length 0.94 m becomes 0.705 m (tail at y 0.815, waist height), max width
0.204 m becomes 0.144 m, area drops from about 0.19 m2 to about 0.10 m2,
a 47 percent cut. Spine depth pulls in from -0.300 to -0.231, close enough
to the torso capsule (radius 0.175) for contact deflection to engage during
swings.

```js
const ROWS = [
    [1.520, -0.100, 0.062, 0.013], [1.500, -0.150, 0.070, 0.014],
    [1.455, -0.185, 0.072, 0.015], [1.400, -0.205, 0.072, 0.015],
    [1.335, -0.218, 0.070, 0.014], [1.270, -0.226, 0.068, 0.014],
    [1.205, -0.230, 0.065, 0.013], [1.140, -0.231, 0.062, 0.013],
    [1.075, -0.230, 0.058, 0.012], [1.012, -0.228, 0.054, 0.012],
    [0.952, -0.225, 0.049, 0.011], [0.898, -0.221, 0.043, 0.010],
    [0.852, -0.217, 0.037, 0.009], [0.815, -0.213, 0.030, 0.008],
];
for (let j = 0; j < p.rows; j++) {
    const v = j / (p.rows - 1);
    const [cy, cz, hw, ht] = ROWS[j];
    const cx = 0.030 * Math.sin(v * 5.2);
    for (let i = 0; i < p.cols; i++) {
        const a = (i / p.cols) * Math.PI * 2;
        const sa = Math.sin(a);
        // Folds seeded in the rest shape, deepening toward the tip, same
        // displacement on both faces so thickness survives.
        const fold = v * (0.020 * Math.sin(sa * 4.2 + 0.7)
                        + 0.008 * Math.sin(sa * 9.0 + 2.0));
        const o = (j * p.cols + i) * 3;
        p.bindPos[o] = cx + sa * hw;
        p.bindPos[o + 1] = cy;
        p.bindPos[o + 2] = cz + Math.cos(a) * ht + fold;
        p.bone[j * p.cols + i] = j < 2 ? B_NECK : B_CHEST;
        p.pinRate[j * p.cols + i] = RATE[j];
    }
}
```

Key moves: `ht` offsets Z, giving real front and back faces 0.016 to 0.030 m
apart; fold amplitude reaches 0.028 m peak at the tip, about 20 percent of
width, enough for the Catmull-Rom surface to shade as cloth at rest; lateral
S-curve amplitude rises from 0.014 to 0.030. `weaveU` 0.30 matches the new
ellipse perimeter (about 0.29 m), `weaveV` 0.72 matches spine length, so
weave scale stays physical per `cloth.js:136`.

### 3. Two per-panel solver knobs

Constructor, after `this.collide = spec.collide;` (`cloth.js:59`):

```js
this.windScale = spec.windScale || 1;
this.bendScale = spec.bendScale || 1;
```

Integrate, replacing `const drag = 0.085 * wmag;` (`cloth.js:451`):

```js
// Saturating boost: strong at rest where apparent wind is weak, fading
// out at surf speed where quadratic drag already dominates.
const boost = 1 + (p.windScale - 1) * Math.exp(-wmag * 0.18);
const drag = 0.085 * wmag * boost;
```

At rest `wmag` 3.2 gives boost 1.90, horizontal acceleration about
1.15 m/s2, deflection near 6.7 degrees plus gust swing (gust factor ranges
roughly 0.47 to 1.53, `cloth.js:418`), so the tail visibly breathes and
sways at spawn. At 19 m/s surf speed boost falls to 1.05, leaving the
existing surf behaviour untouched. Turbulence scales with `drag`
automatically through `cloth.js:465-467`, rising to about 0.11 m/s2, still
small against gravity.

Bending, replacing line 521:

```js
const bendK = iteration >= ITERATIONS - 3 ? 0.22 * p.bendScale : 0;
```

Scarf effective bend stiffness becomes 0.077. Every other panel keeps 0.22
through the default. The strip can now curl and twist along its length
instead of rotating as one beam.

## Top risk

Softer RATE, weaker bending, and stronger rest wind let the tail swing into
the mantle and robe, and the solver has zero cloth-to-cloth collision
(`_collide` at `cloth.js:542` checks body capsules and ground only).
Interpenetration with the mantle hem would read worse than stiffness.
Mitigations already in the numbers: spine depth -0.231 keeps the sheet
behind the mantle surface (mantle back edge reaches `rz` 0.214 plus pleat,
`cloth.js:213-218`, so clearance holds near 0.02 m at rest), tail
RATE floor 0.22 pulls the tip back to its authored line, and the saturating
boost caps rest deflection near 7 degrees. Watch the mantle overlap first in
testing. If clipping appears, raise rows 4 to 7 RATE by 0.2 each before
touching geometry.

Secondary risk: fold seeding plus 16 cols changes `restU` around the ring;
`finalise()` recomputes from bind positions, so constraints stay consistent.
Transform texture width check at `src/character/character.js:121`
passes, since the robe already uses 36 cols.

## Test

1. Spawn idle, camera behind at default distance 6.2, watch 10 seconds.
   Pass: tail sways with gusts, tip lateral travel at least 3 cm peak to
   peak, folds shade as vertical stripes, sheet hangs with visible depth
   from a side angle.
2. Orbit 360 degrees at `DIST_MIN` 2.6 zoom, pitch extremes -0.62 and 1.05.
   Pass: scarf covers under a quarter of frame height in every heading,
   zero frames where the sheet fills the view.
3. Hold right-click surf 10 seconds, release, stop. Pass: scarf streams
   behind during surf with length stretch under 10 percent, settles within
   2 seconds of stopping, zero sustained jitter at 30 Hz sub-steps
   (`cloth.js:406-408`).
4. Turn in place fast, both directions, 5 reps. Pass: tail lags, wraps
   toward the turn, deflects off the arm capsule, clears the mantle hem
   with zero visible interpenetration frames.
5. Regression: robe, mantle, sleeves unchanged on screen (defaults keep
   `windScale` and `bendScale` at 1), frame time unchanged within noise.
   Scarf particles rise from 168 to 224, trivial against the robe at 432.
