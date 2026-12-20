# r9-059 scarf: rigid strip at rest, oversized sheet in clipping frames

## Verdict

The scarf reads rigid because four settings stack in the same direction: a
long planar rest shape, hard distance plus bending constraints shared with
the robe, strong velocity damping, and weak wind force at rest. Scale
compounds the read. The tail runs 0.94 m from neck to knee height at
0.20 m wide, so any frame with the camera behind the character or inside
the spring arm shows a full sheet. Fix inside the single planned commit
with scarf-only panel parameters, a shorter curled rest shape, and a
small camera floor change. Keep the worm gating work separate in scope
within that same commit. The scarf change touches `src/character/cloth.js`
plus two constants in `src/core/camera.js`.

## Evidence

- Panel size and render density: `src/character/cloth.js:323-330` defines
  cols 12, rows 14, renderCols 24, renderRows 42, weaveU 0.46, weaveV 1.05.
  Catmull-Rom reconstruction smooths those 14 rows into a continuous sheet,
  per the header at `src/character/cloth.js:5-8`.
- Rest shape is a straight planar ribbon: `src/character/cloth.js:332-340`
  places rows from y 1.520 down to y 0.580, half-width hw up to 0.102
  (0.204 m full width), half-thickness ht up to 0.025, cz settling near
  -0.30 behind the torso. Length 1.520 - 0.580 = 0.94 m on a figure whose
  head centre sits near y 1.60 (`src/character/build.js:294-313`).
- Planarity is exact: `src/character/cloth.js:348-350` sets
  x from sin(a) * hw, y from cos(a) * ht, z constant per row. Lateral sway
  cx peaks at 0.014 m (`src/character/cloth.js:344`). The robe and mantle
  carry pleats in the rest shape for exactly this reason
  (`src/character/cloth.js:160-180` robe folds, mantle pleat at
  `src/character/cloth.js:239-244`). The scarf has zero fold content, so
  the solver faithfully preserves a flat strip. Rest lengths come from the
  bind pose (`src/character/cloth.js:86-105`), so the authored strip is
  the shape every constraint defends.
- RATE profile: `src/character/cloth.js:331` gives
  [Infinity, 40, 14, 6, 2.4, 1.3, 0.85, 0.6, 0.45, 0.36, 0.3, 0.26, 0.22, 0.18].
  The header guidance at `src/character/cloth.js:16-22` puts shape memory
  at 0.2 to 0.5 and loose cloth at 1 to 5. Rows 5 onward sit in shape
  memory territory, and the tail value 0.18 sits under the guidance floor.
  Anchors pull toward the planar bind target every iteration
  (`src/character/cloth.js:487-509`), so shape memory actively re-flattens
  any bend the wind starts.
- Solver stiffness is global: ITERATIONS 6 at `src/character/cloth.js:368`,
  distance stiffness 1 at `src/character/cloth.js:528-532`, bending
  bendK 0.22 on the last three iterations at `src/character/cloth.js:521`.
  Those values suit a heavy robe. Applied to a 0.05 m thick ribbon they
  behave like a board, since the two-row bending links defend the
  straight vertical line.
- Wind at rest is too weak to break the strip: wind speed 3.2 times
  windStrength 1.0 (`src/character/cloth.js:412-418`,
  `src/core/settings.js:37-38`), drag coefficient 0.085 times wind
  magnitude (`src/character/cloth.js:449-452`). Rest wind acceleration
  lands near 0.6 m/s2 horizontal against gravity 9.81
  (`src/character/cloth.js:465-467`). Turbulence adds roughly
  0.06 m/s2. Damping pow(0.90, h * 60) at `src/character/cloth.js:452`
  removes about 10 percent of velocity per 60 Hz frame, killing sway
  before it builds.
- Collision never engages: scarf collide mask is C_TORSO only
  (`src/character/cloth.js:329`), torso capsule radius 0.175
  (`src/character/cloth.js:372`), scarf plane at cz near -0.30. The tail
  hangs clear of the body with zero contact variation along its length.
- Camera side of the oversized read: DIST_MIN 2.6 and minZ 0.12 at
  `src/core/camera.js:31` and `src/core/camera.js:41`, shoulder offset
  0.85 and pivotHeight 1.62 at `src/core/camera.js:62-63`. Zoomed fully
  in behind the character, a 0.94 m by 0.20 m sheet at roughly 2.3 m from
  the eye fills a large frame fraction, and ground lift plus surf
  pullback (`src/core/camera.js:171-173`) can swing the eye through the
  sheet plane during the same frames where the worm clips. Spawn framing
  starts at distance 6.2, yaw 2.4 (`src/core/camera.js:51-55`), so the
  sheet problem appears on orbit and zoom, plus any frame where the arm
  collapses toward the character.

## Exact proposed change

All values land in the one planned commit. Scarf tuning stays inside
`makeScarf` plus three optional per-panel solver fields with defaults that
leave robe, mantle, and sleeves byte-identical in behaviour.

1. Shorter, narrower panel (`src/character/cloth.js:324-330`):
   renderCols 24 to 18, renderRows 42 to 28, weaveU 0.46 to 0.34,
   weaveV 1.05 to 0.62. Keep cols 12, rows 14, collide C_TORSO.
   Keeping rows at 14 preserves transform texture row allocation
   (`src/character/character.js:116-128`) and the RATE array length.

2. New ROWS table replacing `src/character/cloth.js:332-340`
   (cy, cz, hw, ht per row). Length becomes 1.520 to 0.900 = 0.62 m,
   max width 0.144 m, tail ends at hip height:
   [1.520, -0.100, 0.062, 0.016], [1.500, -0.160, 0.070, 0.017],
   [1.465, -0.200, 0.072, 0.017], [1.420, -0.222, 0.072, 0.016],
   [1.368, -0.235, 0.070, 0.016], [1.312, -0.242, 0.068, 0.015],
   [1.254, -0.246, 0.066, 0.015], [1.196, -0.248, 0.063, 0.014],
   [1.140, -0.248, 0.060, 0.014], [1.086, -0.246, 0.056, 0.013],
   [1.034, -0.243, 0.051, 0.012], [0.986, -0.240, 0.045, 0.011],
   [0.942, -0.237, 0.038, 0.009], [0.900, -0.234, 0.028, 0.007].
   Torso capsule radius 0.175 keeps clearance: closest tail point sits
   near sqrt(0.060^2 + 0.248^2) = 0.255 from the axis.

3. Curl in the rest shape (`src/character/cloth.js:344-350`):
   cx amplitude 0.014 to 0.032 with frequency 7.0 to 5.5, and z gains an
   edge curl term:
   p.bindPos[o + 2] = cz - 0.028 * v * Math.sin(a) * Math.sin(a)
   plus 0.012 * Math.sin(v * 6.0) * Math.sin(a).
   Edges sweep 0.028 m backward at the tail, centre stays forward, and
   the sine term gives a gentle S along the length. The strip gains a
   defended curved shape, so constraints preserve cloth-like form.

4. RATE replacing `src/character/cloth.js:331`:
   [Infinity, 24, 8, 3.0, 1.2, 0.7, 0.5, 0.4, 0.34, 0.30, 0.27, 0.25, 0.23, 0.22].
   Upper rows loosen into the 1 to 5 cloth band from the header guidance.
   Tail floor rises from 0.18 to 0.22, inside the 0.2 to 0.5 shape memory
   band, guarding against rope collapse on a shorter tail.

5. Per-panel solver fields. Add to the ClothPanel constructor near
   `src/character/cloth.js:47-58`: this.bendK = spec.bendK ?? 0.22;
   this.dampBase = spec.dampBase ?? 0.90;
   this.windBoost = spec.windBoost ?? 0.
   Scarf spec gains bendK: 0.06, dampBase: 0.96, windBoost: 1.6.
   Solver wiring: damp line `src/character/cloth.js:452` becomes
   Math.pow(p.dampBase, h * 60). Drag line `src/character/cloth.js:451`
   becomes 0.085 * wmag * (1 + p.windBoost * Math.exp(-wmag / 4)).
   At rest wmag near 3.2 gives factor 1.72, wind acceleration near
   1.0 m/s2, visible sway with gusts. At surf speed wmag near 19 the
   factor decays to 1.01, so surf behaviour stays as tuned.
   Bending line `src/character/cloth.js:521` becomes
   iteration >= ITERATIONS - 3 ? p.bendK : 0.
   Turbulence scale for the scarf rides the same drag value through
   `src/character/cloth.js:465-467`, no extra change needed.

6. Camera floor (`src/core/camera.js:31`, `src/core/camera.js:41`):
   DIST_MIN 2.6 to 3.2, minZ 0.12 to 0.25. The eye stays outside the
   scarf plane at full zoom-in, and near-plane clipping of cloth and
   worm geometry starts later during arm collapse. Default distance 6.2
   and surf pullback 1.38 factor stay untouched.

## Top risk

Wind boost plus looser RATE plus weaker bending can overshoot into
flutter or tail whip during surf entry, when apparent wind ramps through
the 4 to 10 m/s band where the boost factor still contributes 1.6 * exp(-1)
to 1.6 * exp(-2.5), roughly 1.59 down to 1.13. Mitigation is already in
the numbers: boost decays with wind magnitude, dampBase 0.96 still
removes 4 percent velocity per frame, and tail RATE floor 0.22 holds
shape. Secondary risk: DIST_MIN 3.2 changes close-up framing feel for
every scene, so confirm with Anthony in the gate screenshot pass.

## Test

Player POV screenshots, real browser, per standing game rule:
1. Spawn, hold still 5 s, orbit to directly behind the character at
   default distance 6.2. Pass: scarf tail ends near hip height, edges
   curl, tip drifts side to side with gusts, zero straight board read.
2. Zoom fully in behind the character, pitch sweep -0.62 to 1.05.
   Pass: eye stays clear of the sheet, sheet occupies a modest frame
   fraction, zero full-frame cloth.
3. Walk 10 s with turns, then sprint. Pass: tail lags turns, settles
   within about 1 s of stopping, zero rope collapse, zero torso clipping.
4. Hold right-click surf 15 s with two hard carves, release, run out.
   Pass: scarf streams backward smoothly, zero jitter or whip crack on
   entry and exit, worm visible only while the button holds (gate item
   owned by the worm lane, checked in the same pass).
5. Frame-rate check at 30 Hz cap and uncapped. Pass: sway amplitude
   matches across both, confirming RATE and damping stay time-based.
