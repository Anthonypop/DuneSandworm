# R5B-04 Cross-check of r5-05 post

Employee 4 (sky) cross-checking employee 5. Sources read: `r5-05-post.md`,
pristine `~/workspace/snowflow-reference` post, settings and sky files, and
the current Dune tree equivalents. Read only. No code changed. No screenshot
taken in this check, so visual claims stay unverified here.

## Verdict

The pristine teach-back in r5-05 is accurate. Chain order, ratios, forced
history write, jitter ownership, exposure arithmetic, bloom units trap, sky
interface and black-scene logic all check out against pristine source.

The risk sits in section 6. The current Dune tree already contains the warm
grade, the split tone, the bloom exposure uniform and the retuned knee, plus
extra finishing steps r5-05 never mentions. Applying section 6 again would
duplicate a uniform and double the grade. Treat section 6 as a record of a
diff that already landed in a stronger form. The next post change needs a
ride POV screenshot first, per the standing screenshot gate.

## Verified against pristine source

- Pass order and declared ratios match the constructor exactly:
  1.0, 1.0, 1.0, 0.25, 0.25, 0.0625, 0.0625, 1.0, 1.0. The Babylon rule
  that pass i renders into pass i+1 texture makes shafts quarter resolution
  and bloomC sixteenth resolution, while dof renders full. The warning
  against fixing the dof ratio to 1.0 is correct and load-bearing.
- Forced history: `update()` flips `_k` and sets
  `shafts._forcedOutputTexture` to `history[k].renderTarget`. Taa reads
  `history[1-k]`, bloomA and dof read `history[k]`. `historyValid` ramps by
  0.5 in `endFrame()`, so full trust starts at frame three. Resize zeroes it.
- Jitter: Halton(2,3), offsets written into projection `m[8]` and `m[9]`,
  projection frozen for the frame. Correct.
- Pristine defaults match settings: exposure 0.105, contrast 1.14, tonemap
  agx, bloomStrength 0.22, grainStrength 0.022, sharpenStrength 0.55,
  shaftStrength 0.30, vignette hardcoded 0.22 with no settings key.
- Exposure arithmetic recomputed: 12 x 0.105 = 1.26, contrast about the 0.18
  pivot gives 1.65, scalar AgX curve gives about 0.85. The pivot claim and
  the shoulder warning hold.
- AgX constants match: MIN_EV -12.47393, MAX_EV 4.026069, `agxLook` at 1.14,
  mandatory `pow(AGX_OUT * v, 2.2)`. Mode map agx 0, aces 1, none 2, unknown
  strings fall back to AgX through `?? 0`. Correct.
- Bloom knee matches: threshold 3.0, knee 1.4, curve (3.0, 1.6, 2.8, 0.1786),
  soft ramp from 1.6, composite mix near 0.35 plus far 0.65. The units trap
  is real in pristine code: comments claim exposed units, the pristine
  bloomDown shader has no exposure uniform and thresholds raw scene radiance.
- Shafts pristine values match: 24 steps, reach 0.82, decay 0.955, squared
  accumulation, radial falloff `1 - smoothstep(0.03, 0.68, d)`, binary
  `shaftAmount`, real strength in `S.shaftStrength`.
- Finishing bounds match: grain plus or minus 0.011, vignette centre 1.0 and
  corners about 0.78 recomputed from the smoothstep, sharpen
  k = 0.55 x 0.32 = 0.176 clamped to the neighbourhood.
- Sky interface: post reads exactly `sky.sunDir` and `sky.sunRadiance`, in
  both trees, three call sites total. Sun projection at `sunDir * 2000`,
  gate `fwdDot > 0.05`, radiance copied into `_sunColor`. All confirmed.
- `SUN_SCALE_BASE = 5.5` in both trees. `sunColor` is the normalised hue and
  feeds the solar disc in the sky shader. Post using radiance is deliberate.

## Corrections and stale points

1. Sun numbers in section 4 mix two cases. The pair (1.00, 0.78, 0.40) and
   (16.1, 12.5, 6.5) at 13 degrees and intensity 4.2 is the Step 2 proposal
   from r5-04 with per-channel dust tauM. Pristine at the same settings
   gives hue (1.00, 0.76, 0.39) and radiance (16.9, 12.9, 6.5), recomputed
   here from the air-mass model.
2. Current Dune settings move the beam further than section 4 suggests.
   At 17 degrees, intensity 4.6, warmth 0.95, with current tauM
   [0.036, 0.032, 0.027], recomputed hue is about (1.00, 0.83, 0.51) and
   radiance about (19.3, 16.0, 9.9). Blue share rises a lot, so hue stacking
   risk drops, while shaft energy rises in every channel. Judge the warm
   grade against those numbers.
3. Warmth slider reach is partial in the current tree. `S.sunTempWarm`
   scales the Rayleigh optical depth, and `warmGrade` rides the same slider.
   The per-channel dust tauM reddens the beam at every warmth value,
   including zero. Warmth zero cools the grade fully and the beam only
   partly.
4. Naming trap for the sky and post owners: the sky shader uniform named
   `sunIntensity` receives `sunScale`, meaning `S.sunIntensity * 5.5`. The
   disc term `sunColor * sunIntensity * 42.0` therefore carries the 5.5
   factor. Anyone tuning from the shader alone will misread the energy by
   that factor.
5. Uniform order rule versus proposal: section 3 says append new uniforms at
   the end of both lists, section 6 says declare `warmGrade` after
   `shaftAmount`. The landed code follows section 6, with aspect and invRes
   after it, and JS list order matches WGSL order exactly. Setter order in
   `onApply` differs from declaration order. Babylon binds by name, so this
   reads as harmless, and the three-place agreement is what matters.

## Current Dune tree already goes past r5-05

Each item below exists in the tree today, so section 6 must stay unapplied:

- `warmGrade` wired in all three places, set from `S.sunTempWarm ?? 1`,
  white balance (1.06, 1.0, 0.90). Stronger than the proposed
  (1.05, 1.0, 0.92).
- Split tone after the curve, three weights: shadow (1.05, 0.99, 0.90),
  midtone (1.025, 1.0, 0.965), highlight (1.03, 1.0, 0.94). Stage B landed
  with an extra midtone step.
- Speed strand colour already (1.05, 0.88, 0.66) at 0.14 energy.
- Bloom exposure uniform landed with knee threshold 0.95 and knee 0.40 in
  exposed units, plus a spice colour gate scaling the knee to 0.12 with
  gain 3.2. Composite mix is now near 0.5 plus far 0.5, with a warm lean on
  the far level.
- Settings moved: exposure 0.15 in defaults and all three presets, contrast
  1.10, bloomStrength 0.26, grainStrength 0.02, sharpenStrength 0.6,
  vignetteStrength 0.32 as a real settings key, sun elevation 17, intensity
  4.6, warmth 0.95.
- Extra finishing steps absent from r5-05: luminance-shaped AgX saturation
  from 1.08 to 1.24, aspect-correct warm-corner vignette, warm print lift,
  film-cadence coloured grain weighted by luminance, chromatic edge above
  0.55 speed, two-layer shafts with a broad dust wash term.
- Warmth zero in the current tree still leaves the print lift at 0.35
  strength, warm vignette corners and warm-tinted grain. The section 6
  verification line about warmth zero matching the pre-diff frame no longer
  holds. A neutral reference frame needs those three terms accounted for.

## Black-scene verdict, rechecked for the current tree

The verdict still holds. Exposure 0.15 across presets sits far from a
crushing value. Every added term is bounded and multiplicative or additive:
white balance peaks at 1.06 in red, split tone peaks near 1.05, vignette
centre factor stays 1.0 with corners near 0.73 in blue at rest, grain stays
near plus or minus 0.013, print lift raises blacks, chromatic edge mixes
scene taps. None of these can take a healthy centre frame to near-black.
The two narrow failure shapes from r5-05 remain the right suspects: a dead
forced history write, or a zero divisor uniform such as composite invRes.
invRes still initialises to (1, 1) and refreshes every `update()`.

## Recommendation

1. Mark r5-05 section 6 as already landed in stronger form. Owner 5 should
   confirm the landed values against a ride POV screenshot before any
   further grade change, and tune white balance strength first if the frame
   reads too orange, since the landed 1.06 and 0.90 exceed the milder
   proposal.
2. Keep the bloom units fix and spice gate as their own judged diff in
   future work. They already share the tree with the grade, so the next
   screenshot has to judge bloom energy and colour together, with care.
3. Sky owner note: shaft energy at current settings runs hotter than the
   r5-04 Step 2 estimate. If shafts blow out in the POV shot, lower
   `shaftStrength` before touching exposure, so scene and sky balance holds.
