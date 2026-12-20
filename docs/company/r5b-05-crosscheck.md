# R5B-05 Cross-check: sky r5-04 exposure chain

Employee 5, reassigned to cross-check. Read-only review, no game code
edited. Sources: `r5-04-sky.md`, `r5-05-post.md`, `r5x-b02-sky-shader.md`,
`r5x-b03-post-grade.md`, pristine `~/workspace/snowflow-reference`
(`src/core/settings.js`, `src/render/sky.js`,
`src/shaders/sky.fragment.wgsl`, `src/post/postChain.js`,
`src/shaders/post/tonemap.fragment.wgsl`,
`src/shaders/post/bloomDown.fragment.wgsl`), and current Dune defaults in
`~/workspace/DuneSandworm/src/core/settings.js` and
`~/workspace/DuneSandworm/src/render/sky.js`. Numbers below were
recomputed from the shipped formulas.

## Verdict

The r5-04 exposure chain is arithmetically sound at its stated baseline:
elevation 13.0, intensity 4.2, warmth 1.0, exposure 0.105. One scale,
`sunScale = 4.2 * 5.5 = 23.1`, feeds the bake, the beam, the disc, and
the aureole, and exposure multiplies scene plus shafts once in the
composite. Holding exposure at 0.105 is the right call for a Step 2
palette isolation shot. It is not a final desert exposure, and two
r5-04 claims need qualification before anyone treats the Step 2 values
as proven under either post version: the aureole spread, and bloom
behaviour under the pristine scene-unit knee.

## Chain, in order

1. Settings: `sunElevation 13.0`, `sunIntensity 4.2`, `sunTempWarm 1.0`,
   `exposure 0.105`, `contrast 1.14`, `bloomStrength 0.22`,
   `shaftStrength 0.30` in pristine `settings.js`. Confirmed.
2. `Sky.syncFromSettings()` builds `sunDir`, sets
   `sunScale = S.sunIntensity * SUN_SCALE_BASE` with
   `SUN_SCALE_BASE = 5.5`, then sets
   `sunRadiance = transmittance * sunScale` and normalised `sunColor`.
3. The bake receives `sunScale` in a uniform named `sunIntensity`. The
   skybox disc and aureole receive the same `sunScale` under the same
   uniform name, plus `sunColor`. Anyone reading `sunIntensity` in a
   shader as the 4.2 slider value will be wrong by a factor of 5.5.
4. SH ambient, specular, ridge light, and aerial inscatter all derive
   from the baked LUT, so they inherit `sunScale` and the ground albedo
   in the bounce solve. No second exposure exists anywhere upstream.
5. Post reads only `sky.sunDir` and `sky.sunRadiance`. Shafts are
   `sunRadiance` scaled by the march, added in scene units before
   exposure, so exposure scales shafts and scene together. Confirmed
   in `tonemap.fragment.wgsl`: shafts add, then `c *= exposure`, then
   bloom adds, then contrast about the 0.18 pivot, then AgX.
6. Bloom is the one break in the chain. Pristine `bloomDown` has no
   exposure uniform and thresholds `history[k]` in scene radiance at
   threshold 3.0, knee 1.4, ramp from 1.6, despite comments in both
   files claiming exposed units. The composite then adds that
   scene-unit bright pass after exposure, scaled only by
   `bloomAmount`. The current Dune tree already carries the fix:
   an `exposure` uniform in `bloomDown`, threshold 0.95 exposed,
   knee 0.40, ramp from 0.55.

## Verified numbers

| Case | Recomputed | r5-04 | Match |
|---|---|---|---|
| Pristine sunDir | (0.860, 0.225, -0.457) | same | yes |
| Pristine air mass at 13 degrees | 4.37 | 4.37 | yes |
| Pristine sunScale | 23.1 | 23.1 | yes |
| Pristine sunRadiance | (16.9, 12.9, 6.5) | (16.9, 12.9, 6.5) | yes |
| Pristine sunColor | (1.00, 0.76, 0.39) | (1.00, 0.76, 0.39) | yes |
| Step 2 tauM vs BETA_M * H_MIE | (0.0361, 0.0323, 0.0266) | (0.036, 0.032, 0.027) | yes, rounding |
| Step 2 sunRadiance | (16.1, 12.5, 6.5) | (16.1, 12.5, 6.5) | yes |
| Step 2 sunColor | (1.00, 0.78, 0.40) | (1.00, 0.78, 0.40) | yes |
| Disc peak, pristine | 23.1 * 42 = 970 red scene, 102 exposed | about 970 | yes |
| Disc peak, Step 2 | 23.1 * 34 = 785 red scene, 82.5 exposed | peak drops 42 to 34 | yes |
| Aureole peak factor | 2.89 pristine, 2.78 Step 2 | 2.89, 2.78 | yes |
| Snow 12 exposed, then contrast | 1.26, then 1.65 | 1.26, about 1.65 in r5-05 | yes |
| Zenith (0.17, 0.31, 0.54) exposed | (0.018, 0.033, 0.057) | (0.02, 0.03, 0.06) | yes |
| Horizon 11 red exposed | 1.16 | 1.0 to 1.2 | yes |

One unstated assumption: the r5-04 broken-tree row, sunRadiance
(19.3, 16.0, 9.8) and sunColor (1.00, 0.83, 0.51) at elevation 17.0,
intensity 4.6, warmth 0.95, only reproduces with the Step 2 dust
`tauM` triple (0.036, 0.032, 0.027). With pristine scalar `tauM`
0.0252 the same row gives (20.0, 16.4, 9.9) and (1.00, 0.82, 0.50).
The current Dune `sky.js` does carry the triple, so the row is correct
for the broken tree, but the table should say so. A reader checking it
against pristine code will think the row is wrong.

## Findings

### 1. Aureole peak holds, aureole spread does not

r5-04 section 7 says peak holds and spread widens, then treats disc
peak as the first trim if the sun shot blooms too wide. The spread
numbers say the aureole lobe is the first trim, matching r5x-b02.
Coefficient before `sunColor * sunScale`, recomputed:

| Angle from sun | Pristine | Step 2 | Step 2 exposed red, aureole alone |
|---|---|---|---|
| 0 degrees | 2.89 | 2.78 | 6.74 |
| 5 degrees | 0.12 | 0.45 | 1.09 |
| 10 degrees | 0.05 | 0.21 | 0.51 |
| 25 degrees | 0.0003 | 0.029 | 0.07 |

At 5 degrees the Step 2 aureole alone exposes to about 1.09 in red,
past the fixed bloom threshold of 0.95 and well past the 0.55 ramp
start, before the baked horizon behind it adds anything. At 10 degrees
it sits at 0.51, just under the ramp. So under the fixed knee the
Step 2 sky carries a soft bloom disc roughly 10 degrees wide around
the sun. That may read as dusty glare and pass the gate, but it is a
bloom decision hiding inside a palette diff. First trim if it walls:
the `pow(mu, 24) * 0.55` lobe, ahead of disc peak 34 to 28.

### 2. Step 2 values do not survive pristine bloom unchanged

r5-04 section 7 says the Step 2 values were sized to survive either
post version. For exposure, shafts, and the warm grade that holds.
For bloom it does not. Bright-pass red from the shipped soft-knee
formula, uniform-field approximation before blur spread:

| Case, scene RGB | Pristine knee, scene units | Fixed knee at exposure 0.105 |
|---|---|---|
| Lit sand (4.0, 3.0, 1.27) | 1.03 | 0 |
| Horizon haze (9.3, 7.7, 5.7) | 6.30 | 0.11 |
| Aureole at 5 degrees, Step 2, about (10.4, 8.1, 4.1) | 7.35 | 0.18 |

Under pristine bloom the composite adds roughly 0.22 times those
scene-unit values after exposure, so lit sand gains about 0.23 red
and the horizon about 1.39 red on top of an exposed 1.16. The frame
would veil and the sun side would blow toward white regardless of
the sky palette. Conclusion: judge Step 2 only with the bloom units
fix in place, or with bloom off. A Step 2 shot taken on pristine post
proves nothing about the sky values. r5-05 and r5x-b03 both state the
units trap; r5-04 section 7 understates its effect on its own gate.

### 3. Exposure 0.105 isolates the palette, then understates the desert

Lit sand near scene red 4.0 exposes to 0.42 at 0.105, against sunlit
snow at 1.26. With sand albedo (0.55, 0.41, 0.27) replacing snow in
the bounce solve, ambient also drops. A Step 2 shot at 0.105 will
read dim with dark shadows by construction. That is fine for judging
hue, horizon band height, and seam behaviour. It must not be used to
judge final brightness or to set `ambientIntensity`, because r5x-b03
proposes exposure 0.14 for the desert grade and the current Dune tree
runs 0.15. Sequence that keeps each shot attributable:

1. Step 2 palette at elevation 13.0, intensity 4.2, exposure 0.105,
   bloom units fix in, warm grade off. Judge colour only.
2. Exposure alone to 0.14, same camera. Judge brightness. Horizon
   11 red then exposes to 1.54 and the 5 degree aureole to about
   1.45, so expect stronger sun-side bloom in this shot, not the
   first.
3. Warm grade stage A from r5-05, then split tone only if flat.

Current Dune defaults stack all of it at once: elevation 17.0,
intensity 4.6, exposure 0.15. Intensity and exposure alone give a
1.56x gain over the r5-04 baseline, about 0.65 stop, before the
higher sun raises transmittance further. r5x-b02 flags the same
stack. No sky value should be trimmed against that frame until the
baseline shot exists.

### 4. Warm grade figures in r5-04 are one round stale

r5-04 section 7 cites white balance red 1.06, blue 0.90, and
saturation recovery up to 1.24. Those are round 2 values. The current
proposal in r5-05 and r5x-b03 is milder: white balance (1.05, 1.00,
0.92), AgX saturation 1.14 to 1.16 in stage B, split tone after the
curve, all scaled by `warmGrade = S.sunTempWarm`. Two consequences.
First, the orange anti-sun horizon risk is smaller than r5-04 sizes
it, and the grazing tint trim (blue 0.80 toward 0.86) stays a second
knob, not a first. Second, at the Step 2 baseline warmth is 1.0, so
the grade would run at full strength, not at the 0.95 the Dune tree
currently carries. Any combined sky plus grade shot must state which
warmth it used.

### 5. Stale LUT splits the chain during slider tests

In pristine code only a `sunDir` move over 1e-6 sets the dirty flag.
Dragging intensity or warmth updates `sunRadiance`, `sunColor`, disc,
aureole, and shafts at once, while the baked LUT, SH ambient, and
aerial inscatter keep the old scale. During such a drag the exposure
chain is temporarily split: beam and disc at the new scale, sky and
shadow fill at the old. r5-04 states this correctly. The current
Dune tree already carries the rebake triggers for `sunScale` moves
over 0.02 and warmth moves over 0.002, so the split does not apply
there. Gate shots should still be taken after a reload or a sun move,
never mid-drag, so the LUT in the shot is the LUT the numbers assume.

## What holds without qualification

- One radiometric scale for beam and bake. Splitting `SUN_SCALE_BASE`
  would break the sun to sky ratio everywhere at once.
- Shafts in scene units before exposure, fed by `sunRadiance`, not
  `sunColor`. Step 2 beam (16.1, 12.5, 6.5) sits just under pristine
  (16.9, 12.9, 6.5), so shaft energy holds.
- Disc and aureole kept out of the bake, so SH and aerial inscatter
  never see the disc spike.
- Exact mip 0 sky sample at full aerial extinction, so hazed ground
  and sky converge to the same number at any exposure.
- Black-scene verdict: no value in this chain multiplies a healthy
  frame toward black. Exposure would need to fall near 0.002 to crush
  design radiance, and every default and preset sits at 0.105 or
  0.15. If the frame is black, the fault is upstream radiance, a
  shader compile failure, a NaN, or the history write, per r5-04
  section 5 and r5-05 section 5.

## Gate probes to log with the Step 2 shot

- `sky.sunDir` near (0.860, 0.225, -0.457), `sky.sunScale` 23.1,
  `sky.sunRadiance` near (16.1, 12.5, 6.5), `sky.sunColor` near
  (1.00, 0.78, 0.40).
- Live `S.exposure` 0.105, `S.sunElevation` 13.0,
  `S.sunIntensity` 4.2, `S.sunTempWarm` 1.0, read from the debug
  panel, not assumed from defaults. Persisted state can override all
  four.
- Bloom state stated in the shot note: units fix in or bloom off.
  A shot with pristine scene-unit bloom is not a sky verdict.
- LUT maximum texel near 11 red at the sun-azimuth horizon. Well past
  13 red at this baseline means the horizon stack landed hot before
  post enters the argument, per r5x-b02.
- Four framings from r5-04 section 8, plus a 5 degree off-sun framing
  to judge the aureole bloom disc from finding 1.
