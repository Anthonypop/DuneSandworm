# R9-052 Scarf: rigid strip at rest, oversized sheet in frame

## Verdict

The scarf solver is healthy. The authored panel is the problem. It is a long, wide, perfectly symmetric flat tube with a straight rest shape, strong upper anchors, and the same bending stiffness as the robe. At rest it hangs plumb behind the back as one stiff sheet. Fix inside `makeScarf()` plus one per-panel bending value. Keep the global solver, drag, damping, and iteration count untouched. Ship this inside the single planned commit alongside the worm gating work.

## Evidence

- Panel size, `src/character/cloth.js:323-330`: `cols: 12, rows: 14`, `renderCols: 24, renderRows: 42`, `weaveU: 0.46, weaveV: 1.05`, `collide: C_TORSO`, `groundRows: 0`.
- Authored scale, `src/character/cloth.js:332-341`: rows run from `y 1.520` down to `y 0.580`, a 0.94 m tail reaching mid-thigh. Half width peaks at `0.102`, giving 0.204 m full width. Centre depth reaches `z -0.300`, well behind the torso capsule radius `0.175` at `src/character/cloth.js:372`. The sheet therefore hangs clear of the body, fully visible from the follow camera, overlapping mantle and robe.
- Flat symmetric cross-section, `src/character/cloth.js:343-350`: `x = cx + sin(a) * hw`, `y = cy + cos(a) * ht`, `z = cz` with `ht` between `0.010` and `0.025`. Every particle in a row shares one `z`. Centre sway `cx = 0.014 * sin(v * 7.0)` moves the whole row sideways by at most 14 mm. No per-column fold, twist, or edge drop exists in the rest shape.
- Contrast with the robe and mantle: pleats are seeded into the rest shape at `src/character/cloth.js:165-175` and `src/character/cloth.js:238`, with the stated reason that a smooth authored shape stays smooth because the solver has nothing to break symmetry with. The scarf skips that step entirely.
- Anchor rates, `src/character/cloth.js:331`: `RATE = [Infinity, 40, 14, 6, 2.4, 1.3, 0.85, 0.6, 0.45, 0.36, 0.3, 0.26, 0.22, 0.18]`. Rows 1 to 4 sit in the close-follow band described at `src/character/cloth.js:15-19`, so the upper third tracks the chest rigidly and the hinge only starts near row 5. Tail rates `0.18` to `0.45` already sit in the shape-memory band. The tail is held straight by rest shape and bending, with pinning as a secondary cause.
- Bending, `src/character/cloth.js:518-535`: `bendK = 0.22` on the last three of six iterations for every panel, solving two-row rest distances from `restB`. On a straight authored tail this acts as a spine. Distance links solve at stiffness `1` in `solveLink` calls at `src/character/cloth.js:528-531`, and the flattened ring braces the width direction.
- Rest wind is weak by design: field wind `3.2 * S.windStrength` at `src/character/cloth.js:413`, `windStrength: 1.0` in `src/core/settings.js:38`, drag `0.085 * wmag` at `src/character/cloth.js:451`. Horizontal wind acceleration lands near 0.9 m/s2 against gravity `9.81` at `src/character/cloth.js:466`. A straight symmetric sheet under that load hangs plumb with minor sway. Turbulence at `src/character/cloth.js:460-467` is scaled by `drag * 0.25`, too small to fold it.

## Exact proposed change

All values land in `makeScarf()` at `src/character/cloth.js:323-356`, plus one optional panel field.

1. Scale down. Keep `cols: 12, rows: 14`. Replace `ROWS` so the tail ends at `y 0.860` (length 0.66 m), peak half width `0.072` (full width 0.144 m), deepest centre `z -0.240`, half thickness `0.010` to `0.016`:

```js
const ROWS = [
    [1.520, -0.100, 0.062, 0.016], [1.500, -0.160, 0.070, 0.016],
    [1.460, -0.200, 0.072, 0.015], [1.405, -0.222, 0.072, 0.015],
    [1.345, -0.234, 0.070, 0.014], [1.285, -0.240, 0.068, 0.014],
    [1.225, -0.242, 0.065, 0.013], [1.168, -0.242, 0.062, 0.013],
    [1.112, -0.240, 0.058, 0.012], [1.058, -0.238, 0.054, 0.012],
    [1.005, -0.235, 0.049, 0.011], [0.955, -0.232, 0.044, 0.011],
    [0.907, -0.230, 0.038, 0.010], [0.860, -0.228, 0.030, 0.010],
];
```

Centre depth `-0.240` keeps the sheet clear of the `0.175` torso capsule with margin for sway, and pulls it 60 mm closer to the back so it stops dominating the frame.

2. Match render and weave scale to the smaller panel: `renderCols: 24` stays, `renderRows: 42` becomes `33`, `weaveU: 0.46` becomes `0.34`, `weaveV: 1.05` becomes `0.72`. This keeps weave density physical per the convention at `src/character/cloth.js:136-137`.

3. Soften anchors. Replace `RATE` at line 331 with:

```js
const RATE = [Infinity, 24, 7, 2.6, 1.1, 0.65, 0.45, 0.34, 0.28, 0.24, 0.20, 0.17, 0.15, 0.13];
```

Row 0 stays welded at the neck. The hinge moves up to rows 2 to 4. Tail rates stay near the shape-memory floor from `src/character/cloth.js:19`, with the last two rows slightly under it for a free tip.

4. Seed folds and twist into the rest shape, replacing lines 343-350:

```js
const cx = 0.032 * Math.sin(v * 5.2) + 0.020 * v * v;
const czc = cz + 0.016 * Math.sin(v * 9.0 + 1.3) * v;
...
p.bindPos[o]     = cx + Math.sin(a) * hw;
p.bindPos[o + 1] = cy + Math.cos(a) * ht + Math.sin(a) * 0.014 * v;
p.bindPos[o + 2] = czc + v * (0.016 * Math.sin(a * 2 + v * 4.0)
                            + 0.010 * Math.sin(a * 3 - 1.7));
```

The `z` terms give each row up to 26 mm of depth variation growing toward the tip, the `y` term drops one edge by up to 14 mm, and `cx` gives a visible S-curve with a 20 mm side drift at the tip. Rest lengths from `finalise()` at `src/character/cloth.js:84-101` then preserve these folds under load, the same mechanism the robe pleats rely on.

5. Per-panel bending. Add `bendK: 0.07` to the scarf spec, store `this.bendK = spec.bendK ?? 0.22` in the `ClothPanel` constructor near line 59, and change line 521 to `const bendK = iteration >= ITERATIONS - 3 ? p.bendK : 0;`. Robe, mantle, and sleeves keep `0.22` exactly. The scarf spine softens by a factor of three.

6. Leave alone: `ITERATIONS = 6` (line 368), drag `0.085` (line 451), damping `0.90` (line 452), `collide: C_TORSO`, `groundRows: 0`, bone split `j < 2 ? B_NECK : B_CHEST` (line 351).

## Top risk

Tail collapse into a rope. Lower tail rates plus softer bending plus seeded folds can let the tip twist shut and tangle against the mantle during surf runs, when apparent wind rises and drag grows quadratically per `src/character/cloth.js:445-451`. The shape-memory floor exists to prevent exactly this, per `src/character/cloth.js:19`. Mitigation order if it appears: raise the last four rates to `0.22, 0.20, 0.18, 0.16` first, then raise scarf `bendK` to `0.10`. Keep scale and fold seeding in both cases.

Secondary risk: the closer centre depth `-0.240` with fold amplitude `0.026` can clip the mantle surface during sharp turns, since the scarf collides with the torso capsule only and panels never collide with each other. Watch the shoulder line in the test below.

## Test

1. Spawn idle, camera behind at default distance `6.2` (`src/core/camera.js:54`), hold still 10 seconds. Pass: tail shows an S-curve with visible fold shading, tip sways gently, tip ends near the small of the back, sheet width reads narrower than the shoulders.
2. Walk forward, then strafe and turn 180 degrees twice. Pass: tail lags, swings across the back, settles within about 2 seconds, zero clipping through mantle or robe, zero rigid board rotation.
3. Hold right-click surf for 10 seconds at speed. Pass: tail streams behind with ripple along its length, tip stays open with width visible, zero rope collapse, zero camera intrusion from the sheet.
4. Release surf and stop. Pass: tail falls back into the folded rest shape within about 3 seconds.
5. Regression check on robe and mantle in the same session: pleats, hem behaviour, and mantle drape unchanged, confirming the `bendK` default preserved their tuning.
