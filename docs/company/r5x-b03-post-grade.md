# R5X B3 Post grade: pristine tonemap and bloom study, warm values proposal

Dept B, Shader Lab. Study only. No game code changed. Sources read:
pristine `~/workspace/snowflow-reference/src/shaders/post/tonemap.fragment.wgsl`,
`bloomDown.fragment.wgsl`, `bloomBlur.fragment.wgsl`,
`src/post/postChain.js`, `src/core/settings.js`, plus prior maps
`05-post.md`, `r2-05-post.md`, `r5-05-post.md`. Values below are a proposal
for the later post step, sized for a screenshot gate at each stage.

## 1. What pristine actually does

Composite order in `tonemap.fragment.wgsl` main: radial smear on scene
radiance, shafts added in scene radiance, `c *= exposure`, bloom added,
speed strands added in exposed linear, contrast about the 0.18 pivot in
linear, tone curve, vignette in display-linear, sRGB encode, grain last.
Every step is defined relative to the previous one, so the grade insertion
points in section 3 respect this order.

Pristine defaults in `settings.js`: exposure 0.105, contrast 1.14,
tonemap agx, bloomStrength 0.22, grainStrength 0.022, sharpenStrength
0.55, shaftStrength 0.30, sunTempWarm 1.0, sunElevation 13, sunIntensity
4.2. Vignette 0.22 is hardcoded in the composite `onApply` in
`postChain.js`. There is no vignette setting and no warm grade uniform in
the pristine tree.

Load-bearing facts:

- Exposure 0.105 is measured for sunlit snow near 12 in linear radiance.
  12 x 0.105 = 1.26 exposed, which lands near AgX normalised 0.79 where
  slope is still healthy. Sand is darker: prior rounds put lit sand near
  scene red 4.0, so pristine exposure leaves lit sand near 0.42 exposed
  and the frame reads dim and cool. Exposure is the first value to move.
- Contrast pivots on 0.18, so middle grey is invariant. Contrast above 1
  darkens under 0.18 exposed and lifts over it. It is a slope control.
- AgX window is MIN_EV -12.47393 to MAX_EV 4.026069, 16.5 stops.
  `agxLook(v, 1.14)` restores saturation AgX removes. The
  `pow(AGX_OUT * v, 2.2)` step is mandatory. Skipping it double-encodes
  the frame into a flat milky lift.
- Bloom knee: threshold 3.0, knee 1.4, curve (3.0, 1.6, 2.8, 0.1786),
  soft ramp starting at 1.6. Composite mix is near x 0.35 + far x 0.65,
  times bloomAmount. Near is quarter resolution, far is sixteenth
  resolution with a 9-tap tent blur, weights summing to 16.
- Units trap, confirmed in pristine code: comments in both files claim
  bloom thresholds in exposed units, and the pristine `bloomDown` shader
  has no exposure uniform. It thresholds `history[k]` in raw scene
  radiance. At snow radiance 12 that works by design. At sand radiance
  near 4.0 red, lit sand sits above the 3.0 threshold and blooms as a
  milky veil, while spice emissive near scene red 1.0 never reaches the
  ramp at all. Section 4 handles this as its own diff.
- Speed strands are blue-white (0.88, 0.94, 1.06) at 0.16 energy, gated
  on speedStreak and confined to the periphery. On sand they will read
  as cold scratches. Recolour is cheap and safe.
- Grain 0.022 after encode is plus or minus 0.011 code values, uniform
  across the range. Vignette 0.22 leaves the centre at 1.0 and corners
  near 0.78. Both are finishing touches with bounded effect.

Warmth already lives upstream. `S.sunTempWarm` scales Rayleigh optical
depth in the sky solve, so a warm slider reddens the sun beam, the sky
LUT, ambient and shafts together. A post grade stacks on an already warm
sun. That stacking is the main taste risk, so the proposed grade stays
mild and rides the same slider.

## 2. Proposed values, summary table

| Knob | Pristine | Proposed | Where |
|---|---|---|---|
| exposure | 0.105 | 0.14 | settings default |
| contrast | 1.14 | 1.12 | settings default |
| AgX saturation | 1.14 | 1.16 | `agxLook(v, 1.16)` |
| warmGrade source | none | `S.sunTempWarm` (0.95 target) | new uniform |
| White balance at full warm | none | (1.05, 1.00, 0.92) | exposed linear, pre-contrast |
| Split tone shadows | none | (1.05, 0.99, 0.90), weight (1-l)^2 | post-curve, multiplicative |
| Split tone highlights | none | (1.03, 1.00, 0.94), weight l^2 | post-curve, multiplicative |
| Speed strand colour | (0.88, 0.94, 1.06) x 0.16 | (1.05, 0.88, 0.66) x 0.14 | composite strand add |
| bloomStrength | 0.22 | 0.24 | settings default, after section 4 |
| Bloom knee | th 3.0, knee 1.4, scene units | th 0.95, knee 0.40, exposed units | own diff, section 4 |
| Bloom mix | 0.35 near / 0.65 far | 0.45 near / 0.55 far | composite, with section 4 |
| Vignette | 0.22 hardcoded | 0.28, warm corners optional | later stage only |
| Grain | 0.022 uniform | 0.022, keep | no change in grade diff |
| Sharpen | 0.55 | 0.55, keep | no change |

Rationale per value:

- Exposure 0.14 puts lit sand (scene red 4.0) at 0.56 exposed and crest
  (5.0) at 0.70, with haze (9.3) at 1.30, close to where pristine snow
  sat. Prior rounds ran 0.15 and read well. 0.14 leaves headroom for the
  white balance red gain and the split tone, and the gate can walk it to
  0.15 if the frame reads dim. One knob, judged on one screenshot.
- Contrast 1.12 trims the snow-tuned slope slightly. Sand albedo spread
  is narrower than snow, and 1.14 plus warm split tone risks muddy
  trench shadows. Keep the change small so the gate can attribute it.
- White balance (1.05, 1.00, 0.92) is milder than the round 1 value
  (1.06, 1.00, 0.90) because the sky pair already warms the beam. Green
  is the anchor. Applied after bloom and strands, before contrast, so
  scene, shafts, bloom and dust grade together and contrast then pushes
  the warmed reds into the AgX shoulder where they roll off softly.
- Split tone is multiplicative, so true black stays black. Shadow weight
  (1-l)^2 toward warm umber (1.05, 0.99, 0.90) warms trench walls and
  worm shadow. Highlight weight l^2 toward pale gold (1.03, 1.00, 0.94)
  warms crests and haze. Both scale by warmGrade. Midtones stay near
  neutral, which protects sand albedo identity.
- AgX saturation 1.16, up from 1.14. Round 1 tried 1.18 and round 2
  shaped it by luminance up to 1.24 in midtones. Start flat at 1.16 and
  let the gate judge. Luminance shaping is a later refinement.
- Strand colour (1.05, 0.88, 0.66) at 0.14: warm dust, slightly lower
  energy than snow strands because dust absorbs where snow scattered.
  Gated on speed, touches nothing at rest. Safe to ride in stage A.
- Vignette 0.28 waits for its own stage. Corners at 0.22 already sit
  near 0.78. Warm corners (blue cut hardest) are a taste call for the
  gate screenshot, so they stay out of the first diff.

## 3. Exact insertion points for the later diff

Stage A, white balance plus exposure and contrast defaults. Three files.

`tonemap.fragment.wgsl`:

- Declare `uniform warmGrade: f32;` after `shaftAmount`, keeping
  declaration order and JS list order identical.
- After the bloom add and strand add, before contrast:
  `c *= mix(vec3f(1.0), vec3f(1.05, 1.0, 0.92), uniforms.warmGrade);`
- Strand colour line: `vec3f(0.88, 0.94, 1.06) * s * streak * 0.16`
  becomes `vec3f(1.05, 0.88, 0.66) * s * streak * 0.14`.

`postChain.js`:

- Append `"warmGrade"` to the composite uniform list in the constructor.
- Add `e.setFloat("warmGrade", S.sunTempWarm);` in composite `onApply`.
  One slider then cools sun, sky, shafts and grade together. That slider
  is the first knob if the frame reads too orange.

`settings.js`: exposure 0.105 to 0.14, contrast 1.14 to 1.12. Confirm
quality presets carry the same pair, since presets override defaults.

At warmGrade 0 the white balance is exactly neutral and the frame differs
from pristine only by exposure and contrast. That gives the gate a clean
A/B: warmth slider 0 versus 0.95, same camera.

Stage B, only if stage A screenshots read flat. Split tone after the tone
curve, before vignette, using display-linear luminance l:

```
let shW = (1.0 - l) * (1.0 - l);
let hiW = l * l;
mapped *= mix(vec3f(1.0), vec3f(1.05, 0.99, 0.90), shW * uniforms.warmGrade);
mapped *= mix(vec3f(1.0), vec3f(1.03, 1.00, 0.94), hiW * uniforms.warmGrade);
```

AgX saturation 1.14 to 1.16 rides in stage B, or alone if time allows.
One variable per gate wherever possible.

Stage C, optional taste pass: vignette 0.22 to 0.28 through a
`vignetteStrength` setting with fallback, warm corner tint, luminance
weighted grain. Each judged on its own screenshot.

## 4. Bloom: separate diff, numeric case

Keep bloom out of the grade diff. Changing colour and bloom energy in
one diff makes the screenshot impossible to judge.

The fix has two halves that must land together:

1. Add an `exposure` uniform to `bloomDown.fragment.wgsl`, wired in all
   three places (WGSL declaration, JS uniform list for both bloom
   passes, setter from `S.exposure`), and threshold
   `outCol * uniforms.exposure` in the prefilter branch. Karis weighting
   stays in scene units, where its flicker behaviour was tuned.
2. Retune the knee in `postChain.js` update: threshold 3.0 to 0.95,
   knee 1.4 to 0.40, curve (0.95, 0.55, 0.80, 0.625). Soft ramp starts
   at 0.55 exposed. Composite mix 0.35/0.65 to 0.45/0.55 so spice reads
   as a glowing object and the wide level reads as glare in dusty air.
   bloomStrength 0.22 to 0.24 in settings.

Bright-pass output red, computed from the shipped soft-knee formula.
Scene colours are representative values from prior rounds, stated so the
gate can replace them with measured pixels later.

| Case (scene RGB) | Pristine th 3.0 scene | Proposed th 0.95 exposed, exp 0.14 |
|---|---|---|
| Shadow sand (0.35, 0.26, 0.18) | 0 | 0 |
| Lit sand (4.0, 3.0, 1.27) | 1.03 | 0.0001 |
| Crest (5.0, 3.73, 1.6) | 2.00 | 0.014 |
| Horizon haze (9.3, 7.7, 5.7) | 6.30 | 0.35 |
| Spice marker (1.0, 0.42, 0.05) | 0 | 0 |
| Sun disc and glints (well over 12) | strong | strong |

Read: pristine bloom veils the whole lit dune field and ignores spice.
Proposed bloom leaves lit sand clean, gives crests a whisper, haze a
soft glow, and keeps sun and glints strong. Spice still needs help:
brightness alone cannot separate a marker at scene red 1.0 from lit sand
at 4.0. Prior rounds solved this with a colour-ratio spice gate inside
the bright pass (blue/red and green/red ratios, knee scale 0.12, gain
3.2 at emissive radiance 1.0, see `r2-05-post.md`). Recommend adopting
that gate in the bloom diff, with the recorded warning: if spice
emissive rises several times, drop gain toward 1.6 in the same change.

Landing half the fix alone is the known failure shape. Knee retune
without the exposure uniform drops bloom energy by roughly the exposure
factor. Exposure uniform without the knee retune puts the 3.0 threshold
in exposed units where almost nothing reaches it.

## 5. Simulated frame colours

Composite maths simulated in Python (exposure, white balance, contrast,
AgX with saturation, split tone, sRGB encode; bloom, shafts, vignette
and grain excluded). Representative scene colours as in section 4.
Absolute values are approximate. Deltas are the point.

| Case | Pristine 0.105 / 1.14 | Base 0.15 / 1.10, no grade | Proposed 0.14 / 1.12 + grade at 0.95 |
|---|---|---|---|
| Shadow sand | (53, 38, 24) | (71, 53, 38) | (71, 49, 30) |
| Lit sand | (186, 154, 108) | (202, 169, 127) | (205, 167, 117) |
| Crest | (198, 164, 120) | (215, 179, 138) | (215, 177, 129) |
| Horizon haze | (225, 195, 181) | (237, 206, 193) | (239, 204, 185) |
| Spice marker | (111, 58, 6) | (132, 75, 16) | (134, 71, 11) |

Read: proposed holds the brightness of the brighter base while pulling
blue down 8 to 10 code values on lit sand and crest. That blue cut is
the desert read. Shadow sand keeps its lift and gains warmth without
going muddy. Spice deepens toward saturated orange. If the gate reads
too orange, first knob is sunTempWarm, second is white balance blue
0.92 toward 0.95, third is split tone shadow red 1.05 toward 1.03.

## 6. Verification for the later step

- Three-place uniform grep for `warmGrade` (and `exposure` in bloomDown
  for the bloom diff): WGSL declaration, JS list, setter.
- `node --check src/post/postChain.js`, then build.
- Screenshot gate, ride POV toward the sun and away from it, at warmth 0
  and 0.95, same camera. Warmth 0 must match the pre-grade frame apart
  from exposure and contrast.
- Watch items: horizon glow stays soft, corners warm without mud, crest
  gradation survives (no flat white sheet), spice halo tight with the
  gate in, strand colour at full speed reads as dust.
- Zero-shape check: a missing warmGrade uniform arrives as 0 and the
  grade degrades to neutral. Safe by construction.

## 7. Explicitly out of scope for the grade diff

Pass order, pass ratios, forced history texture, registry names (the
`snow` prefix stays until a coordinated rename), sharpen, grain amount,
shaft strength. Each changes structure or brightness in ways that would
confound the colour judgement. Bloom units and the spice gate are their
own diff per section 4.
