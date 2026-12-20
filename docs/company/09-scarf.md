# Employee 9: Scarf Cloth Physics

Files touched: `src/character/cloth.js`, `src/shaders/cloth.vertex.wgsl`, this report.
Public API kept: `ClothPanel`, `ClothSolver`, `makePanels()` with the same
signatures. `makePanels()` now returns five panels. The panel index order
keeps robe, mantle, sleeve0, sleeve1 first and appends scarf last.

## What changed

### New scarf panel
- 12 cols by 16 rows, render grid 28 by 56. A flattened tube: 0.21 m across,
  about 0.03 m through, tapering to a soft point. It shares the garment
  solver and the Catmull-Rom surface, so no new render path was needed.
- Roughly 1.8 m of cloth. Bind pose drapes back and down in a shallow S from
  the neck, tip behind the knees. Shape memory holds the drape at rest.
- Wrap rows anchor to the neck bone. Tail rows target the chest frame, so
  head turns leave the streaming tail alone.
- Material slot M_TRIM (slot 5, the trim and scarf slot). Colour lives in
  the character palette, outside my files. See CEO requests.

### Cloak (mantle panel, longer)
- Rows 7 to 10, render rows 22 to 30. Back hem drops from about y 0.93 to
  y 0.68, front hem stays near y 1.16 so forearms still read.
- Hem flare widens to rx 0.302, rz 0.272. Pleats deepen. Hem pin rate 0.28.

### Robe train (longer)
- Rows 12 to 13, render rows 32 to 36. Back hem reaches near the feet
  (hemY centre 0.26, back about 0.02, front about 0.50). Back flare grows
  (rz factor 1 to 0.16 ca). Hem pin rate 0.20.

### Sleeves
- Cuff extends past the wrist from 0.125 m to 0.20 m, flares to r 0.105,
  cuff pin rate 0.9. Cuffs trail in the wind.

### Solver: streaming response
- Per-panel tuning fields, all optional with safe defaults: drag, flutter,
  bend, damp, lift. Scarf drag 1.55, flutter 1.15, bend 0.12, damp 0.94,
  lift 1.0. Cloak drag 1.3, flutter 0.8, lift 0.5. Robe drag 1.05,
  flutter 0.45. Sleeves drag 0.95, flutter 0.5.
- Drag stays quadratic with a soft cap:
  `0.115 * w^2 / (1 + (w/31)^1.5) * panel.drag`.
  At 20 m/s the scarf feels about five times gravity and streams flat.
  Past that, extra speed adds streaming and flutter while peak acceleration
  stays inside what the solver holds.
- Flutter waves travel along each panel. Phase advances down the rows,
  frequency rises with wind speed, amplitude grows toward the free edge.
  Tip flutter at 30 m/s reaches about 8 m/s squared on the scarf.
- Small lift term on scarf and cloak, scaled by free edge and wind squared,
  so both stream level instead of drooping.
- Apparent wind now includes vertical velocity at 0.85 weight. A breach arc
  presses cloth down on the way up and lifts it on the way down.

### Solver: stability
- Substeps shrink as apparent wind rises: target step 1/60 below 14 m/s,
  1/90 above 14, 1/120 above 24, capped at 4 substeps and a 1/30 total
  step. A frame rate dip reads as brief slow cloth.
- Diagonal shear constraints, both diagonals, stiffness 0.25. Panels keep
  their rectangle under load and the scarf ribbon resists twisting to rope.
- Constraint iterations 6 to 7.
- Velocity clamp at apparent wind speed plus 18 m/s. Teleports and breach
  landings arrive as one huge implicit velocity and get clamped, while
  legitimate travel at rider speed passes through.
- NaN guard per particle: a poisoned particle resets onto its target and
  the panel heals within a frame.
- No per-frame allocation added. Phase, freedom and diagonal rest lengths
  are typed arrays sized at construction.

### Vertex shader
- Scarf tip shading: material slot 5 darkens toward the tip along v
  (occlusion factor to 0.68). The gradient sells streaming length from the
  chase camera.
- Normal guard: a collapsed ring handing back a zero or NaN normal falls
  back to up, so one bad node never blacks out a panel.
- Include name `snowCharSkin` kept. It is a registry name outside my files.

## Budget check
- Transform texture rows: panels total 55 rows, plus 4 bone rows equals
  59 of 64. Five rows of headroom remain.
- Widest panel 36 cols, texture width 48. Five panels, panelParams holds 6.

## Checks run
- `node --check src/character/cloth.js`: pass.
- `npm run build`: pass, built in 4.92 s, only the pre-existing chunk size
  warning.
- Headless harness (solver code copied with import stubs, rider held at
  origin, apparent wind through velocity, sand at y -2):
  - Steady speeds 0, 8, 19.5, 30, 45 m/s at 60 Hz, 4 s each. No NaN.
    Scarf tip: rest y 0.24 z -1.21; 19.5 m/s y 0.78 z -1.66; 30 m/s
    y 0.99 z -1.78; 45 m/s y 1.13 z -1.86. Scarf arc holds 1.71 to 1.79 m.
  - Cloak back hem: rest y 0.62; 19.5 m/s y 0.74 z -0.51; 45 m/s y 1.05
    z -0.85. Robe back hem: rest y 0.00; 19.5 m/s y 0.24 z -0.71.
  - 35 m/s at 30 Hz and at 144 Hz: stable, scarf tip within 0.03 m of the
    60 Hz result.
  - Ten second speed and yaw swing, 10 to 42 m/s: no NaN, max radius 1.84 m.
  - Breach cycles, forward 26 m/s with vertical velocity swinging plus and
    minus 10 m/s for 9 s: stable, scarf tip y 0.91 z -1.74.
  - Abuse cases, all recover: 30 m teleport of every particle, NaN and
    Infinity injection, repeated 0.25 s frame hitches at 32 m/s.
  - Worst down-panel link stretch after settle: 1.58 at rest and 1.53 at
    19.5 m/s, both on short collar and waist links hidden under cloak and
    belt. 2.04 at 45 m/s on a cloak collar link. Streaming lengths hold.
- Grep: zero em dashes and zero banned contrast phrasing in both owned files.

## Risks
- Scarf colour depends on palette slot 5. Until that slot turns spice
  orange or deep rust, the scarf renders pale blue trim colour.
- The scarf collides with the torso capsule only. At rest it drapes behind
  the back and clears the cloak by shape memory. A hard carve at low speed
  could clip the cloak visually. Cloth on cloth collision stays out.
- Robe ground rows still clamp to sand height. Riding high on the worm,
  the train hangs to the feet and the clamp stays idle. Near the sand it
  pools on the surface, which reads fine.
- Collar and waist links stretch about 1.5 times rest length in steady
  state. This predates my change, sits under other garments, and held
  steady in every test. Worth a look only if a collar gap shows on screen.
- If top speed goes far past 45 m/s, retest. The drag cap and substeps
  were validated to 45 m/s apparent wind.

## Requests for CEO
1. Palette slot 5 (M_TRIM) to spice orange or deep rust, in
   `src/character/character.js` PALETTE and PARAMS, coordinated with
   Employee 8. Suggested albedo near [0.42, 0.13, 0.025] before sun and
   tonemap judgement, roughness about 0.72, transmission up a little since
   the scarf is thin and backlit at speed. The static face scarf and torso
   trim in build.js share slot 5, so all three read as one garment set.
2. Keep the `M_TRIM` export in build.js. cloth.js imports it now.
3. Visual pass at integration: scarf length against the worm scale, cloak
   back hem against the robe train, cuff length against the maker hooks.
   Tuning knobs are the per-panel drag, flutter, lift and pin rate tables
   at the top of each panel maker in cloth.js.
