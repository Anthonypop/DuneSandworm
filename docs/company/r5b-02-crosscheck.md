# R5B-02 Cross-check: sky note r5-04, Step 2 palette readiness

Scope: read-only cross-check of `r5-04-sky.md` section 6 against the current
tree (`src/render/sky.js`, `src/shaders/lib/atmosphere.wgsl`,
`src/shaders/sky.fragment.wgsl`, `src/core/settings.js`), the sand palette in
`r5-02-sand-shader.md`, and the palette reference `r5x-d05-palette.md`.
Only this note was written. No code edited.

## Verdict

Ready as a value set for the pristine baseline. The arithmetic checks out,
the palette values agree across the sky, sand, and palette notes, and every
value is a literal change on an existing line.

One condition matters before anyone applies or judges it: the current tree
already carries most of these values, plus round 2 code shape that r5-04
explicitly leaves out, plus a different settings baseline. A screenshot from
the current tree therefore cannot isolate Step 2. Apply Step 2 to a pristine
tree for the clean gate in r5-04 section 8, or accept the current tree as a
later step and judge it on its own terms.

## Arithmetic verified

- Sun scale: 4.2 x 5.5 = 23.1 at the Step 2 baseline. One scale feeds the
  bake and the beam, as r5-04 section 2 requires.
- Air mass at 13 degrees elevation: 4.367 by the Kasten-Young formula in
  `sky.js`. Matches the 4.37 in the note.
- Beam colour and radiance at Step 2 values, recomputed from the shipped
  formulas: `sunColor` (1.00, 0.778, 0.400), `sunRadiance`
  (16.12, 12.53, 6.45). Matches the note table (1.00, 0.78, 0.40) and
  (16.1, 12.5, 6.5). Pristine row also recomputes clean:
  (1.00, 0.764, 0.385) and (16.9, 12.91, 6.51).
- Optical depth agreement: `BETA_M x H_MIE` with the Step 2 coefficients
  gives (0.0361, 0.0323, 0.0266). The proposed `tauM` triple
  [0.036, 0.032, 0.027] is that product rounded. Beam and sky describe the
  same dust. `BETA_R x H_RAYLEIGH` still gives (0.0464, 0.108, 0.2648),
  matching `tauR` in `sky.js`.
- Aureole peak factor: pristine (5.5 + 0.28) x 0.5 = 2.89. Step 2 proposal
  (4.5 + 0.55) x 0.55 = 2.78. Peak holds near pristine while spread widens,
  as claimed in r5-04 section 7.
- Disc: radius 0.0046 to 0.0060 rad grows disc area by a factor of 1.70
  while peak drops 42 to 34. Area up, peak down, bloom headroom held.

## Palette agreement across notes

- Ground bounce albedo [0.55, 0.41, 0.27] in r5-04 equals Ground Bounce
  Sand (0.550, 0.410, 0.270) in `r5x-d05-palette.md`, and the ridge sand
  apron in r5-04 uses the same triple. One sand colour ties bounce, aprons,
  and the palette reference together.
- Sand base (0.62, 0.44, 0.24) in `r5-02-sand-shader.md` equals Sand Base
  in the palette reference. Bounce sits darker and warmer than base sand,
  which keeps ambient fill under direct sun as the palette note intends.
- Ridge rock (0.105, 0.068, 0.046) sits close to Rock Dark
  (0.100, 0.070, 0.050) in the palette reference. Close enough to read as
  the same material family; exact equality was never claimed.
- Channel order: every warm Step 2 triple keeps red ahead of green ahead of
  blue. Grazing tint (1.12, 0.98, 0.80), cirrus shadow (0.58, 0.52, 0.50),
  and the dust coefficients (38, 34, 28)e-6 all pass the blue scan in the
  palette reference.
- Horizon Tan and Zenith Blue in the palette reference are direction
  swatches for a baked sky. Step 2 reaches toward them through the grazing
  tint and the lowered `MS_BOOST`; no constant in the diff claims to equal
  either swatch, so there is nothing to reconcile numerically.

## Presence in the current tree

24 values in the r5-04 section 6 diff: 9 in `atmosphere.wgsl`, 3 in
`sky.js`, 10 in `sky.fragment.wgsl`, 2 paired settings. 20 of 24 are
already present at the exact Step 2 value in the current tree.

Exact matches include `H_MIE` 950, `BETA_M` (38, 34, 28)e-6, `MIE_G` 0.80,
`MS_BOOST` 1.05, Mie multiple-scattering term 0.65, grazing edge 0.34,
grazing tint (1.12, 0.98, 0.80), grazing strength 0.78, `tauM`
[0.036, 0.032, 0.027], ground albedo [0.55, 0.41, 0.27], `cloudAmount`
0.32, ridge rock and sand albedos, mask edges smoothstep(0.30, 0.62),
subsurface strength 0.30, disc peak 34, cirrus shadow colour, cirrus alpha
cloud x 0.50, `fogDensity` 0.0088, and `ambientBlue` 0.55.

Four deviations to decide on, each small:

| Value | Step 2 proposal | Current tree | Effect of keeping current |
|---|---|---|---|
| Near-sky tilt | 0.30 | 0.26, plus a warm multiply (1.07, 0.99, 0.88) the proposal lacks | Short-path haze samples lower and warmer |
| Ridge wrap, rock end | mix(0.15, 0.45) | mix(0.12, 0.45) | Rock faces shade slightly harder |
| Disc radius | 0.0060 rad | 0.0068 rad | Disc area 1.28x the proposal at the same peak |
| Aureole shape | pow 700 x 4.5 plus pow 24 x 0.55, scale 0.55, peak factor 2.78 | Five layered lobes, scale 0.55, peak factor 2.96 before the horizon halo, up to 3.08 with it | Wider glow, peak about 7 to 11 percent over proposal |

## Baseline gaps in the current tree

r5-04 holds these fixed for the Step 2 screenshot. The current tree differs
on each one, so its picture mixes palette with baseline moves:

| Setting | Step 2 baseline | Current tree |
|---|---|---|
| `sunElevation` | 13.0 | 17.0 |
| `sunIntensity` | 4.2 | 4.6 |
| `sunTempWarm` | 1.0 | 0.95 |
| `exposure` | 0.105 | 0.15 |
| `ambientIntensity` | 1.0 | 1.05 |
| `fogStart` | 24 | 32 |
| `fogHeightFalloff` | 0.045 | 0.04 |
| `aerialStrength` | 1.0 | 1.1 |

At current settings the beam recomputes to `sunRadiance`
(19.29, 16.04, 9.85), well over the Step 2 probe values in r5-04 section 8.
Anyone logging probes against the current tree should expect those numbers,
and a probe near (16.1, 12.5, 6.5) would mean the baseline settings were
restored first.

Round 2 code shape that r5-04 leaves out is also present in the current
tree: the second dust sheet (`H_DUST`, `BETA_DUST`, `DUST_G`), baked dust
glow lobes, animated veils with the `dustAmount` uniform, and the two-lobe
aerial forward term. Their presence is a sequencing question for the CEO,
covered in r5-04 section 5. This cross-check takes no new position on it.

## Readiness checklist

1. Values complete: yes. Three sky files plus two paired settings, each row
   carrying pristine value, Step 2 value, and effect.
2. Arithmetic sound: yes. Sun scale, air mass, beam colour, optical depth
   match, aureole peak, and disc area all recompute as claimed.
3. Palette consistent: yes. Bounce, apron, sand base, and rock agree with
   `r5-02-sand-shader.md` and `r5x-d05-palette.md` within stated rounding.
4. Code shape held: yes in the proposal. Value literals only, no new
   uniforms, layers, or passes.
5. Gate defined: yes. Four framings, pass signs, fail signs with first
   trims, and numeric probes in r5-04 section 8.
6. Open decisions: the four deviations in the table above, and whether the
   gate runs on a pristine tree with Step 2 applied or on the current tree
   as a later step. Neither blocks the value set itself.
