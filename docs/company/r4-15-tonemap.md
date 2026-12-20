# R4 Employee 15: Tonemap and Bloom

Scope: `src/shaders/post/tonemap.fragment.wgsl` (240 lines),
`src/shaders/post/bloomDown.fragment.wgsl` (91 lines),
`src/shaders/post/bloomBlur.fragment.wgsl` (36 lines), and
`src/shaders/lib/postCommon.wgsl` (68 lines), read line by line in the Step 1
tree. Defaults and uniform wiring were read in `src/core/settings.js` lines
85 to 100 and `src/post/postChain.js` lines 157 to 171, 284 to 338, and 392
to 403. Post chain structure stays with Employee 14.
Owned diff: none until the Step 1 gate is green, per `COMPANY.md`. The warm
grade below is proposal text for a later step, after the Step 2 palette
screenshot.
Gate: Step 2 shot. Revert point: `25e6800`.
Code edits in this report: none.

## Line map: lib/postCommon.wgsl

| Lines | Section | What it does |
|---|---|---|
| 1 to 19 | Header | The shared coordinate agreement. Babylon flips `position.y` for render targets and compensates for the swapchain, so `vUV` and `position.xy / renderSize` agree in every pass and run bottom-up, with `vUV.y = 1` at the top. View space is left-handed with +z forward. |
| 21 to 27 | `POST_FAR`, `isBackground` | Cleared depth value 9000.0, matching `DEPTH_FAR` in depthPass.js. A pixel counts as background above half of that. |
| 29 to 39 | `viewFromDepth` | Rebuilds view-space position from UV, linear depth, and `projInfo` with one multiply, no matrix. |
| 41 to 45 | `uvFromView` | The inverse projection back to screen UV. |
| 47 to 51 | `ignPost` | Interleaved gradient noise, a cheap per-pixel dither with a near-blue spectrum over 3x3. |
| 53 to 56 | `lumaPost` | Rec.709 luminance, weights 0.2126, 0.7152, 0.0722. This is the one function bloomDown uses from the library. |
| 58 to 68 | `tonemapWeight`, `tonemapUnweight` | Karis compress and expand pair, `c / (1 + luma)` and its inverse. TAA uses the pair. BloomDown inlines the same `1 / (1 + luma)` weight per group and divides by the weight sum, so it never calls either function. |

Only bloomDown includes this library among my files. Tonemap and bloomBlur
include nothing. The depth helpers and noise serve other passes.

## Line map: post/bloomDown.fragment.wgsl

| Lines | Section | What it does |
|---|---|---|
| 1 to 14 | Header | States the two design choices: the 13-tap Jimenez downsample kernel, and Karis averaging on the prefilter level so single-pixel snow glints cannot dominate a 2x2 group and make the bloom flicker. |
| 16 to 32 | Inputs | Includes `snowPostCommon`. `sourceTex` is the resolved scene on the prefilter level and the previous bloom level after that. Uniforms: `srcTexel` (one source texel in UV), `prefilter` (1 on level 0, 0 after), `curve` as `(threshold, threshold - knee, 2*knee, 0.25/knee)`. |
| 34 to 36 | `tap` | One `textureSampleLevel` at mip 0. |
| 38 to 45 | `brightPass` | Soft-knee threshold on the brightest channel. `rq` clamps `br - curve.y` into `[0, curve.z]`, `soft` is `rq^2 * curve.w`, and the colour scales by `max(soft, br - curve.x) / br`. Hue is preserved because all channels share one scale factor. |
| 47 to 57 | Inner box | Taps a, b, c, d at plus and minus one texel. This group carries weight 0.5 in the combine. |
| 59 to 69 | Outer boxes | Taps e to m at plus and minus two texels and on the axes, forming four overlapping boxes. Each carries weight 0.125. |
| 71 to 75 | Groups | g0 is the inner box mean. g1 to g4 are the four outer box means. Weights sum to 0.5 + 4 * 0.125 = 1, so a uniform field passes through unchanged. |
| 77 to 86 | Prefilter combine | Each group gets Karis weight `1 / (1 + lumaPost(g))`. The weighted sum divides by the weighted weight sum, then `brightPass` thresholds the result once. |
| 87 to 89 | Plain combine | Later levels skip Karis and threshold, and take the plain weighted mean. |
| 91 | Output | Writes RGB with alpha 1. Half float target, per postChain. |

Wiring, from postChain: bloomA runs at quarter resolution with
`prefilter = 1`, tap spacing of two source texels, reading the resolved
history texture. BloomB reduces bloomA again with `prefilter = 0`. The curve
uniform is set every frame in `update`, lines 392 to 403, with threshold 3.0
and knee 1.4, giving `curve = (3.0, 1.6, 2.8, 0.1786)`.

## Line map: post/bloomBlur.fragment.wgsl

| Lines | Section | What it does |
|---|---|---|
| 1 to 6 | Header | Nine-tap tent blur at the bottom of the chain. A tent shape keeps the 16x bilinear upsample in the composite from showing facets. |
| 8 to 19 | Inputs | `textureSampler` is the previous pass output by chain order, which is bloomB. `srcTexel` arrives pre-scaled by the desired spread. PostChain sets it to two bloomB texels. |
| 21 to 23 | `tap` | One `textureSampleLevel` at mip 0. |
| 25 to 35 | Kernel | Weights 1, 2, 1 on the outer rows and 2, 4, 2 through the middle, scaled by 1/16 at the end. Weights sum to 16/16 = 1, so a uniform field passes through unchanged. |
| 36 | Output | Writes RGB with alpha 1. This level is bloomC, the far halo. |

## Line map: post/tonemap.fragment.wgsl

| Lines | Section | What it does |
|---|---|---|
| 1 to 19 | Header | The composite rationale. Shafts enter as radiance before exposure. Contrast applies in linear before the curve. Grain applies after the encode. AgX is the default because its long shoulder and desaturation toward white keep a bright snow field legible, where ACES hue-shifts and crushes the last stop. |
| 21 to 46 | Inputs | `textureSampler` is the DOF result by chain order. `bloomNear` is bloomA at quarter resolution, `bloomFar` is bloomC at sixteenth, `shaftsTex` is the shafts pass. Uniforms: `exposure`, `contrast`, `mode` (0 AgX, 1 ACES, 2 none), `grainAmount`, `time`, `vignette`, `speedStreak`, `bloomAmount`, `shaftAmount`. |
| 50 to 60 | `AGX_IN`, `AGX_OUT` | The AgX inset and outset matrices. Row sums sit within 0.0002 of 1, so grey passes through both matrices unchanged. |
| 62 to 71 | `agxContrast` | Sixth-order polynomial fit of the AgX contrast curve. |
| 73 to 81 | `agx` | Applies the inset matrix, clamps to positive, takes log2, clamps EV into `[-12.47393, 4.026069]`, normalises by the 16.5 EV range, and runs the polynomial. |
| 83 to 90 | `agxLook` | Saturation recovery around Rec.709 luma. Called with 1.14. Grey is unaffected. |
| 94 to 101 | `acesFitted` | Narkowicz ACES fit, clamped to `[0, 1]`, already display-linear. |
| 105 to 109 | `linearToSrgb` | Exact piecewise sRGB encode, breakpoint at 0.0031308. |
| 111 to 146 | `streakStrands` | Speed spindrift. Angular cells at 96 around the frame, about a third carry a strand (`rnd > 0.34` returns 0), radial phase gives short dashes, `pow(1 - across, 20)` gives a thin strand profile. |
| 148 to 150 | Main entry | Samples the scene colour at `vUV`. |
| 152 to 167 | Radial smear | Gated on `speedStreak` times a peripheral ramp. Six taps pulled toward centre, mixed at 0.88. Runs on scene radiance before exposure, and costs nothing at rest. |
| 169 to 175 | Shafts | Adds `shaftsTex * shaftAmount` in scene radiance, so the curve rolls shafts off with the scene. |
| 177 | Exposure | `c *= uniforms.exposure`. The single exposure multiply in the whole chain. |
| 179 to 188 | Bloom add | Adds `(near * 0.35 + far * 0.65) * bloomAmount` after exposure. The wide level carries most of the weight. |
| 190 to 195 | Streak strands | Adds cool colour `vec3f(0.88, 0.94, 1.06)` scaled by strand, streak, and 0.16, in exposed units. |
| 197 to 201 | Contrast | Power curve about middle grey 0.18 in linear: `0.18 * (c / 0.18)^contrast`. |
| 203 to 219 | Display transform | AgX branch: `agx`, saturation 1.14, outset matrix, then power 2.2 to undo the polynomial's display encoding before the shared sRGB encode. ACES branch uses the fit directly. None branch clamps. |
| 221 to 226 | Vignette | Multiplies display-linear colour by a mix toward a reversed smoothstep. At the default 0.22 the factor is 1.0 at centre, about 0.887 at edge middle, about 0.783 at corners. |
| 228 | Encode | One sRGB encode for every branch. |
| 230 to 237 | Grain | Hash noise from UV and time, added after the encode as `(n - 0.5) * grainAmount`. At the default 0.022 the swing is plus or minus 0.011, about plus or minus 2.8 levels in 8-bit. |
| 239 to 240 | Output | Writes RGB with alpha 1. Sharpen runs after this pass and belongs to Employee 14. |

## Exposure maths at defaults

Defaults from settings.js: `tonemap: "agx"`, `exposure: 0.105`,
`contrast: 1.14`, `bloom: true`, `bloomStrength: 0.22`, `grain: true`,
`grainStrength: 0.022`. Vignette is hardcoded 0.22 in postChain line 327.
Shaft amount is 1 when light shafts are on. Speed streak is 0 at rest.

Order of operations for one pixel, at rest, ignoring shafts:

1. `c = scene radiance L`
2. `c = L * 0.105` (exposure)
3. `c = c + bloom add` (see bloom section)
4. `c = 0.18 * (c / 0.18)^1.14` (contrast about middle grey)
5. AgX: log2, clamp EV to `[-12.47393, 4.026069]`, normalise over 16.5 EV,
   polynomial, saturation 1.14, outset matrix, power 2.2
6. Vignette multiply, sRGB encode, grain add

Anchors worth memorising:

- The contrast pivot, exposed 0.18, is scene radiance 0.18 / 0.105 = 1.714.
  A grey pixel there maps to sRGB 0.501, level 128 of 255. Middle grey lands
  at middle display value, as designed.
- Contrast stretches stops by 1.14 around the pivot. One stop in becomes
  1.14 stops into the AgX curve. Below the pivot it darkens: scene 1.0
  exposes to 0.105 and contrast takes it to 0.097.
- The AgX ceiling is EV 4.026, a contrast output of 2^4.026 = 16.29. Scene
  radiance near 89 reaches it with no bloom. Everything brighter clamps to
  the same normalised 1.0 and displays at sRGB 0.999.
- Sunlit snow at scene 12, the figure in the settings comment, exposes to
  1.26. That is 7x the pivot, 2.81 stops above middle grey. Contrast takes
  it to 1.655, EV +0.726, AgX normalised 0.800. The polynomial slope there is
  0.081 per stop, close to the 0.09 per stop the settings comment quotes at
  normalised 0.79. Display value before bloom: sRGB 0.857, level 218. One
  stop brighter, scene 24, displays at 0.930. The last stops still separate
  by 0.073 and then 0.042 of display range, so lit slopes keep gradation.
- ACES at the same scene 12 gives sRGB 0.950 against AgX 0.857, and scene 24
  gives 0.986. The header claim checks out in grey maths: ACES spends the
  highlight range much faster on this content. Keep AgX as default.

Grey table, uniform field, no shafts, no streak, centre of frame so no
vignette, grain excluded. The bloom column assumes the whole field sits at
that radiance, so near and far levels both hold the bright-pass result and
the add is `0.22 * brightPass(L)`. An isolated glint spreads its energy over
the downsample and blur, so its own pixel gains less and its neighbours gain
the rest.

| Scene L | Exposed | Bloom add | Total | sRGB, no bloom | sRGB, with bloom |
|---|---|---|---|---|---|
| 0.25 | 0.026 | 0.000 | 0.026 | 0.144 (37) | 0.144 (37) |
| 0.50 | 0.053 | 0.000 | 0.053 | 0.255 (65) | 0.255 (65) |
| 1.00 | 0.105 | 0.000 | 0.105 | 0.389 (99) | 0.389 (99) |
| 1.714 | 0.180 | 0.001 | 0.181 | 0.501 (128) | 0.501 (128) |
| 3.00 | 0.315 | 0.077 | 0.392 | 0.617 (157) | 0.661 (168) |
| 6.00 | 0.630 | 0.660 | 1.290 | 0.750 (191) | 0.860 (219) |
| 12.00 | 1.260 | 1.980 | 3.240 | 0.857 (218) | 0.948 (242) |
| 24.00 | 2.520 | 4.620 | 7.140 | 0.930 (237) | 0.987 (252) |
| 48.00 | 5.040 | 9.900 | 14.940 | 0.972 (248) | 0.999 (255) |

## Bloom maths and one comment mismatch to verify at the gate

The knee curve is `(3.0, 1.6, 2.8, 0.1786)`. For a grey field the bright
pass keeps:

- `L` at or below 1.6: nothing. The knee starts at scene 1.6, just under the
  contrast pivot scene value of 1.714.
- `L = 3.0`: keeps 0.35, which is 11.7 percent of the pixel.
- `L = 4.4` (threshold plus knee): keeps 1.4, 31.8 percent. The soft term
  and the linear term meet here.
- Above 4.4: keeps `L - 3.0`. Scene 6 keeps 50 percent, scene 12 keeps 75
  percent, scene 24 keeps 87.5 percent.

Karis weights on the prefilter use unexposed luma. A group at luma 12 weighs
1/13 = 0.077. A group at luma 1 weighs 0.5. The bright group counts about
6.5x less per unit weight, which is the glint flicker protection the header
describes.

Mismatch flag, for the screenshot gate, frozen until then: the tonemap
comment at lines 179 to 181 says both bloom levels arrive in exposed units
because the prefilter applied the same exposure, with the knee at a fixed
1.0. The code does something else. BloomDown has no exposure uniform and
reads the resolved history texture, which holds scene radiance. The curve
threshold is 3.0 in scene units, equal to 0.315 exposed. The postChain
comment at lines 392 to 397 describes the threshold as exposed units with
sunlit snow at 1.26 sitting below it. In scene units sunlit snow at 12 sits
two stops above the threshold and keeps 75 percent into bloom. The uniform
field table shows the consequence: a full frame of sunlit snow gains 1.98 of
bloom on top of 1.26 exposed, displays at 0.948 instead of 0.857, and the
AgX slope there halves to 0.041 per stop. That is the milky veil shape the
postChain comment warns about, arriving through unit confusion, if the
scene 12 figure holds across a real frame.

Two readings are possible. The upstream look may genuinely run this hot and
the comments are stale. Or the threshold was tuned in exposed units and the
exposure multiply in the prefilter was lost. The Step 1 screenshot in
Anthony Chrome decides which reading matches the reference look. No fix is
proposed in this round. Any unit fix is its own small diff with its own
screenshot gate, after green, and it must never ride along with the palette
step or the warm grade.

Desert consequence, for Step 2 planning: sand albedo and sky colours change
scene radiance, so the same exposure and knee will land differently. If the
Step 2 shot reads washed out, the first suspects in order are the bloom add
above, then exposure, then contrast. Change one at a time.

## Later warm grade proposal, diff text only

Timing: after the Step 2 palette screenshot, as its own commit with its own
screenshot gate. Reason for waiting: Step 2 already warms sand and sky
albedo, and `sunTempWarm` already defaults to 1.0, full warm low-sun tint.
Grading before seeing the palette result risks double warming with no way to
tell which change did what.

Design: one constant multiply in exposed linear, after contrast, before the
display transform. Placement reasons:

- After contrast, so the channel ratio stays exactly the constant ratio.
  Before contrast, the 1.14 power would stretch a 1.073 red to blue ratio
  to 1.084 and couple the grade to the contrast slider.
- Before AgX, so highlights desaturate toward white through the shoulder
  and the grade reads strongest in midtones and shadows, where desert
  shadow warmth belongs.
- Before the mode branch, so AgX, ACES, and none all share one grade.
- Luminance stays put. Rec.709 luma of `(1.03, 1.0, 0.96)` is
  1.03 * 0.2126 + 0.7152 + 0.96 * 0.0722 = 1.0035, a 0.35 percent lift.
  Exposure maths above survives untouched. Red to blue ratio is 1.073.

Proposed diff, one file, two added lines:

```diff
--- a/src/shaders/post/tonemap.fragment.wgsl
+++ b/src/shaders/post/tonemap.fragment.wgsl
@@ -199,6 +199,9 @@
     if (abs(uniforms.contrast - 1.0) > 0.001) {
         c = 0.18 * pow(max(c / 0.18, vec3f(1e-5)), vec3f(uniforms.contrast));
     }
+
+    // Desert warm grade. Luma of the constant is 1.0035, so exposure holds.
+    c *= vec3f(1.03, 1.0, 0.96);
 
     // Every branch below returns *display-linear*, ready for one sRGB encode.
     var mapped: vec3f;
```

Tuning path if the first shot reads weak or strong: change only the
constant, in steps that keep luma near 1. Half strength is
`(1.015, 1.0, 0.98)`, luma 1.0017. Double strength is `(1.06, 1.0, 0.92)`,
luma 1.0070, red to blue ratio 1.152. One constant per screenshot.

Separate follow-up, deliberately outside this diff: the streak strand colour
at line 194 is cool, `vec3f(0.88, 0.94, 1.06)`, blown snow tearing past the
lens. On sand it should read as blown dust, a warm constant with similar
luma, for example `vec3f(1.06, 0.95, 0.80)`. That is a second one-line diff
with a surf-speed screenshot, since streaks only show while moving fast.

Risks to check on the warm grade shot:

- Sky zenith going green or grey. Blue cut of 4 percent is small, and AgX
  desaturation plus the existing saturation recovery at 1.14 both push the
  other way. Watch the horizon band where sky meets sand.
- Shadow detail. The grade lifts red in shadows by 3 percent before the
  curve. Shadow separation from the table, scene 0.25 to 1.0 mapping to
  sRGB 0.144 to 0.389, has room.
- Interaction with the bloom mismatch above. Bloom adds ungraded colour
  before this multiply, so bloom gets graded too. Consistent either way,
  and one more reason to settle the bloom units question on its own gate
  first if the Step 1 shot looks veiled.

## Summary

- Frozen until green: exposure 0.105, contrast 1.14, AgX default, bloom
  strength 0.22, grain 0.022, vignette 0.22. Middle grey scene 1.714 maps
  to display 128. Sunlit snow scene 12 maps to 218 before bloom.
- One flag for the gate: bloom threshold units in code (scene radiance,
  threshold 3.0) disagree with both comments (exposed units). Uniform
  sunlit snow would display at 242 with bloom. Screenshot decides. No fix
  bundled anywhere.
- Warm grade waits for the Step 2 palette shot, then lands as a two-line
  diff, one luma-neutral constant, tuned one step per screenshot.
