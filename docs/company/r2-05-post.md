# Employee 5, Post-Processing, Round 2

Mission: filmic grade polish, bloom threshold tuned for spice glow, vignette
and grain balance, breach speed chromatic edge inside existing passes.
No new full-screen passes. Settings keys unchanged. Two internal composite
uniforms added (aspect, invRes), fed from the engine each frame.

## Key finding first

Spice emissive sits at radiance 1.0, colour (1.0, 0.42, 0.05) in
objectives.js, and spice patches peak near (1.14, 0.48, 0.08) in props.js.
At the default exposure of 0.15 a marker exposes near 0.15 in red. Lit sand
exposes near 0.6 in red by the shading maths (albedo over pi times sun
radiance). Round 1 spice scaling (knee times 0.42, gain 1.35) put the spice
threshold near 0.34 exposed, so markers produced almost no bloom at all.
Brightness can never separate spice from a dune face. Colour ratios can:
blue over red is near 0.05 for emissive spice, near 0.14 for spice-tinted
trench sand, near 0.32 for lit sand. Round 2 keys the gate on ratios.

## Changes

### src/shaders/post/bloomDown.fragment.wgsl
- Spice gate rebuilt on channel ratios: blue over red gate from 0.06 to
  0.15, green over red gate from 0.55 to 0.75. Trench tint lands near 0.02
  spice weight, markers at 1.0, lit sand at 0.
- Spice knee scale 0.42 to 0.12, spice gain 1.35 to 3.2, sized for the
  current emissive radiance. Warning recorded in code: if spice emissive
  rises several times, drop gain toward 1.6 in the same change.
- Karis average kept. It helps dim saturated marker groups outweigh bright
  sand groups, so ratios survive the downsample.

### src/post/postChain.js
- Bloom knee retuned: threshold 0.80 to 0.95 exposed, knee 0.45 to 0.40.
  Soft ramp starts at 0.55, so dune faces stay clean and crests glow a
  whisper. Sun, haze and sparkle still bloom hard.
- Far bloom spread 2.0 to 1.7 texels per step, matching the wider kernel.
- Speed streak eased before the composite: attack near 10/s, release near
  3.5/s, frame-rate independent. Breach swells speed effects in, landing
  settles them out, no popping.
- Composite now receives aspect and invRes uniforms.

### src/shaders/post/bloomBlur.fragment.wgsl
- Tent kernel replaced with a 5x5 binomial (1, 4, 6, 4, 1). Wider, softer
  far halo, upsample facets gone, total energy preserved (weights sum to
  256). Runs at a sixteenth resolution, so 25 taps cost about a tenth of
  one full-resolution tap per pixel. Estimate only, VM has no GPU.

### src/shaders/post/tonemap.fragment.wgsl
- Chromatic edge at high speed: red sampled a few pixels outward, blue
  inward, green anchored. Two taps, gated above 0.55 speed and confined to
  the periphery. The speed signal stays live through the breach arc
  (streak01 is speed based in controller.js), so breach at speed triggers
  it with no new wiring. Cruising frames pay nothing.
- Aspect-correct periphery radius, corner normalised to 1.0. Vignette,
  radial smear gate and sand strand angles all use it, so the speed tunnel
  and vignette stay circular on wide screens and portrait phones.
- Vignette balance: softer pow shaping, strength scale 1.3, speed deepens
  and pulls the edge inward. Sides and corners close in on wide frames
  while sky and foreground stay open.
- Filmic grade: AgX saturation recovery shaped by luminance (1.24 peak in
  midtones where sand and spice chroma live, 1.08 at both ends), midtone
  gold step added to the split tone, warm print lift near two code values
  under the blacks, far bloom halo leans warm with the grade, near and far
  bloom split even.
- Grain balance: real pixel sizing through invRes, sine-free hash, seed
  steps at 24 fps film cadence, luminance bell weight strongest in
  midtones and still present in bright sky for dither, a third of the
  pattern decorrelated per channel for the dye-cloud look, eases back at
  speed.

## Numeric check of the bright pass

Ran the shader maths in node at default exposure. Output is exposed red
entering the bloom chain.

| Case | Spice weight | Bloom red out |
|---|---|---|
| Lit sand (0.60, 0.45, 0.19) | 0 | 0.0016 |
| Sun-facing crest (0.75, 0.56, 0.24) | 0 | 0.025 |
| Spice trench tint (0.63, 0.30, 0.09) | 0.018 | 0.0052 |
| Spice marker (0.15, 0.063, 0.0075) | 1.0 | 0.118 |
| Spice patch peak (0.171, 0.072, 0.013) | 0.94 | 0.061 |
| Horizon haze (1.4, 1.15, 0.85) | 0 | 0.45 |
| Sun disc (8, 7, 5.5) | 0 | 7.05 |

Marker halo added back in the composite peaks near 0.03 exposed before
spatial dilution, a soft visible glow. Beacon column colour alone stays
under its scaled knee; the column blends over sky, so in frame it rides
the sky brightness, and the core carries the halo.

## Cost estimate

Composite gains two gated taps at high speed plus a few ALU ops. Grain
hash runs three times when grain is on. Far blur goes from 9 taps to 25 at
a sixteenth resolution. Medium preset impact should stay well under a
tenth of a millisecond on a mid GPU. Honest estimate, no adapter here.

## Checks run

- node --check src/post/postChain.js: pass.
- npm run build: pass, built in 10.43s. Chunk size warning pre-existing.
- Em dash and banned phrasing grep over all four owned files: clean.
- Bright pass numeric table above, computed from the shipped constants.
- WGSL compiles only at runtime. VM has no WebGPU adapter, so no ride POV
  screenshot and no live grade judgement. That gate needs Anthony desktop
  Chrome. Watch items there: marker halo strength at distance, vignette
  side weight on a wide window, chromatic edge width at full speed, grain
  visibility in sky.

## Requests for CEO

- Optional, employee 21 and 22 territory: spice emissive could rise for a
  stronger objective read. If it rises several times, bloom spice gain in
  bloomDown must drop from 3.2 toward 1.6 in the same change, or halos
  blow out. Current tuning is correct for emissive radiance 1.0.
- Ride POV screenshot gate on Anthony desktop Chrome before calling the
  grade verified.
