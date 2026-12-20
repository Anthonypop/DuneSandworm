# 05 Post-Processing

Mission: warm filmic grade, bloom that makes spice glow, vignette and grain
tuned for desert.

Files touched, only the three owned plus this report:

- `src/post/postChain.js`
- `src/shaders/post/tonemap.fragment.wgsl`
- `src/shaders/post/bloomDown.fragment.wgsl`

PostChain API stays stable: constructor, `update(dt, streak, focus)`,
`endFrame()`, `resetHistory()`, `dispose()` and `passes` keep their shapes.
No pass order, ratio or texture changes.

## What changed

### Warm filmic grade (tonemap)

- New `warmGrade` uniform wired to the existing `S.sunTempWarm` setting
  (0.95 at time of writing), so sun, sky and grade cool down together from
  one slider. At 0 the grade is exactly neutral.
- White balance in exposed linear before the curve: red x1.06, green held,
  blue x0.90 at full warmth. Scene, shafts, bloom and dust all grade
  together.
- Split tone after the curve, multiplicative so true black stays black:
  shadows lean warm umber, highlights lean pale gold.
- AgX saturation recovery raised 1.14 to 1.18. Sand and spice chroma carry
  the desert read, and AgX takes more of it away in highlights than this
  scene can spare. AgX stays the default through `S.tonemap`.
- Speed streak strands recoloured from blue-white snow to warm sand dust
  (1.05, 0.88, 0.66) at slightly lower energy, since dust absorbs where
  snow scattered.

### Spice bloom (bloomDown plus postChain)

- Coherence fix first. The composite always treated bloom as exposed units,
  and the prefilter never applied exposure, so the old threshold of 3.0 sat
  in scene units and bloom energy scaled with the exposure slider in a way
  nobody tuned. The prefilter now takes an `exposure` uniform from
  `S.exposure` and thresholds in exposed units. Karis weighting stays in
  scene units, where its flicker behaviour was tuned.
- Knee retuned for desert: threshold 0.80 exposed, knee 0.45. Lit sand sits
  well under the knee, bright horizon haze glows softly, the sun disc and
  grain sparkle bloom hard.
- Spice gate inside the bright pass. Saturated orange, red far above blue
  and clearly above green, scales the knee down to 0.42x and gains 1.35x
  energy. Lit sand has a red to blue ratio near 2 and the gate opens above
  2.1, ramping to full at 3.4, so warm sand stays clean while spice glows
  from about 0.35 exposed.
- Composite bloom mix moved from 0.35 near / 0.65 far to 0.45 / 0.55. The
  tight level makes spice read as a glowing object, the wide level reads as
  glare in dusty air.

### Vignette and grain (tonemap plus postChain)

- Vignette amount moved out of a hardcode into `S.vignetteStrength` with a
  0.32 fallback until the settings key lands. Corners darken warm, blue
  hardest and red least, like heat haze closing in. The centre half of the
  frame stays untouched. Speed deepens the vignette by up to 0.12 for the
  tunnel feel while riding flat out.
- Grain is luminance weighted the film way: strongest in shadows and mids,
  gentle in highlights, so bright sand and sky stay clean while the worm
  shadow and trench walls get texture. Slightly warm tint. It also dithers
  the sky gradient, where banding would show first.
- Snow wording and em dashes scrubbed from comments in the three owned
  files. Shader registry names keep their `snow` prefix on purpose: other
  shaders include `snowPostCommon` by name, and renaming belongs to a
  coordinated pass across owners.

## Checks run

- `node --check src/post/postChain.js` passes.
- Brace and paren balance checked on all three files.
- Uniform audit by hand: tonemap declares exposure, contrast, mode,
  grainAmount, time, vignette, speedStreak, bloomAmount, shaftAmount,
  warmGrade, and the composite pass lists all ten. BloomDown declares
  srcTexel, prefilter, curve, exposure, and both bloom passes list all
  four and set exposure from `S.exposure`.
- Bright pass simulated numerically in Python against the shipped formula:
  lit sand exposed (0.45, 0.33, 0.22) blooms at 0.006, effectively clean.
  Bright crest (0.70, 0.52, 0.35) blooms at 0.068, a soft edge glow.
  Horizon haze (0.90, 0.72, 0.52) blooms at 0.168. Dim spice
  (0.35, 0.16, 0.04) blooms at 0.074, mid spice (0.60, 0.27, 0.06) at
  0.356, bright spice (1.20, 0.54, 0.12) at 1.166. Sun disc and sparkle
  pass through strong, as intended.
- No em dashes in the three owned files or this report, checked by grep.
- Full build left to CEO integration, since 39 files across owners were in
  flight at once. WGSL compile still needs a live frame check at
  integration.

## Risks

- Bloom energy drops versus the old scene-units behaviour. That is the
  coherence fix working, and the frame may read less glowy until
  bloomStrength is tuned on a live frame. See CEO requests.
- Spice glow depends on spice emissive colour ratios. A pale or yellow
  spice colour with red to blue under 2.1 misses the spice gate and blooms
  on brightness alone. Saturated orange is the safe authoring choice.
- Warm grade stacks with the sky and sand warm work from employees 2 and 4.
  If the frame reads too orange at integration, the first knob is
  `S.sunTempWarm`, which now cools sun, sky and grade together. Second knob
  is the white balance strength in the tonemap.
- Grain highlight weight is 0.35, so the current grainStrength default
  reads softer than before on bright sand. Intentional, with a default bump
  requested below.

## Requests for CEO

Settings defaults, for employee 26 or CEO integration. Current values at
time of writing: exposure 0.15, contrast 1.10, bloomStrength 0.26,
grainStrength 0.02, sunTempWarm 0.95, tonemap agx. Those already suit the
grade. Three asks:

1. Add `vignetteStrength: 0.32` to `S` with a Post group slider, range 0 to
   0.6, step 0.01, label "Vignette". The chain already reads it with a 0.32
   fallback, so this is safe to land any time.
2. Try `bloomStrength` 0.30 on a live frame with spice markers visible, and
   keep whichever of 0.26 or 0.30 reads better. The exposure coherence fix
   changed bloom energy, so this wants eyes on it.
3. Try `grainStrength` 0.026, since highlight weighting softens the
   perceived grain on bright sand.

For the objectives and abilities owners, via CEO: author spice emissive as
saturated orange with red at least 3x blue and at least 1.8x green, exposed
red around 0.35 or higher, and the bloom gate does the rest. At exposure
0.15 that means scene-space emissive red around 2.3 or higher.

Integration check worth one screenshot: ride toward the sun with a spice
marker in frame, confirm horizon glow stays soft, spice halo reads tight,
and corners warm without going muddy.
