# R7-091: Max shaders staging, line-by-line reader

Scope: staging plan only. Zero source files edited. Inputs read:
SNOWFLOW_NOTES.md, PROGRESS.md, docs/company/r6-orig-09.md, plus
src/shaders/lib/shading.wgsl, src/shaders/lib/atmosphere.wgsl,
src/shaders/sky.fragment.wgsl, src/shaders/post/tonemap.fragment.wgsl,
src/post/postChain.js, src/core/settings.js, src/render/sky.js, and the
glint call site in src/shaders/snow.fragment.wgsl lines 478 to 488.

Gate state carried in: Step 2b palette trim plus Step 3 UI reskin PASSED
in Anthony Chrome (sand dunes, golden ridges, hooded character,
footprint track, no black scene). Step 4a stillsuit palette pushing now,
Step 5 wake and Step 6 spells pushing behind it. Max shaders stay last
in the PROGRESS.md sequence. Exposure stays frozen at 0.105 until its
own dedicated gate, per this round brief. Every value below was
rechecked against the live tree on Dec 20, 2026 and matches r6-orig-09.

## Teach-back: original code

### Shading library, src/shaders/lib/shading.wgsl

- Microfacet block: distributionGGX, visSmithGGXCorrelated,
  fresnelSchlick, fresnelSchlickRough. Each denominator carries a
  max(1e-7, ...) floor, so grazing angles stay finite.
- wrapDiffuse pushes the terminator past Lambert by w. Snow wants
  0.5 to 0.7. The sky ridge call mixes 0.15 to 0.62 by snowMask
  (sky.fragment.wgsl line 59).
- backScatter builds H from L plus N times distortion and measures V
  against negative H. Sign matters: flipping it peaks the glow with
  the sun behind camera, exactly backwards for translucency.
- snowSubsurface mixes shallowTint (1.0, 0.90, 0.76) toward deepTint
  (1.0, 0.62, 0.36) by thickness times radius. On sand this warm deep
  tint already leans desert. Watch item only, zero diff proposed:
  crest lips and footprint far walls may glow orange once exposure
  moves. Judge from the exposure gate screenshot before touching it.
- glintOctave hashes a world-space cell. 62 percent of cells hold one
  jittered facet, disc radius 0.17 cell, tilt 0.10 to 0.36 off the
  normal. World anchoring keeps each glint nailed to the ground, which
  lets TAA integrate it across frames.
- snowGlints runs two octaves: cell 0.052 m at sharpness 780, cell
  0.185 m at sharpness 1500 scaled 1.35. Each octave fades as pixel
  footprint grows past its cell, which stops mid-distance shimmer.
  Grazing gate is pow(1 minus NdotV, mix(1.5, 5.0, grazeGate)). Sun
  gate fades in from NdotL 0.02 and cuts 55 percent by NdotL 0.95.
  Early-outs: intensity at zero returns zero, gate at or under 0.001
  returns zero.
- Call site snow.fragment.wgsl lines 482 to 488: glints add raw sun
  radiance times shadow, scaled 0.55, gated on rockExposed under 0.5,
  damped by iceAmount. Occlusion and aerial perspective apply after.
  Sand albedo sits far under snow albedo, so identical glint energy
  reads stronger against sand. Restraint is the right direction.
- pcssShadow works in world units with a receiver-plane bias. Under a
  13 degree sun the surface depth falls about 7.8 m across the 1.8 m
  blocker search radius. The plane extrapolation is load-bearing.
  Max shaders leave this function untouched.
- shIrradiance is the 9-coefficient Ramamoorthi and Hanrahan
  convolution. One LUT feeds skybox, ambient, reflections and aerial
  inscatter, per SNOWFLOW_NOTES.md system map.

### Sky, atmosphere.wgsl plus sky.fragment.wgsl plus sky.js

- nishitaSky integrates 32 view steps by 8 light steps with a t^2.5
  sample distribution, an isotropic multiple-scattering pass
  (MS_BOOST 1.5, SHADOW_FILL 0.5), a fast ground-bounce handover
  below the horizon, and a grazing desaturation pull toward pale
  luminance (grazing times 0.82). It bakes to an equirect LUT at load
  and again only when the sun moves. Per-frame cost is one LUT tap.
- Aerial perspective: aerialTransmittance integrates height-falloff
  extinction in closed form. aerialInscatterSky crossfades a tilted
  near-sky lookup plus a Mie forward lobe (g 0.62, phase times 5.5,
  lobe weight 0.16) onto the exact mip-0 sky sample across ext 0.55
  to 0.995. Fully hazed ground and sky pixel beside it resolve to the
  same number, so the clipmap edge dissolves.
- sky.fragment.wgsl main, lines 133 to 202: LUT tap, far ridge march
  inside dir.y between -0.050 and 0.230, shadeRidge reusing the field
  material logic (wrapDiffuse, snowSubsurface, SH ambient, identical
  inscatter), solar disc at cos(0.0046) with limb darkening scaled
  42.0, aureole pow terms 1400 and 64, then cirrus lines 179 to 199.
- Cirrus: high-plane projection, wind stretch cp.x times 0.28,
  4-octave fbmd, smoothstep(0.06, 0.34, n), horizon and zenith fades,
  cloud times cloudAmount (line 193), warm cloud colour mixed at
  cloud times 0.62 (line 198). cloudAmount is set every frame in
  src/render/sky.js line 357: m.setFloat("cloudAmount", 0.35). Step 2
  already thinned cirrus and warmed the colour. The Step 2b gate
  passed with golden ridges, so the sky probe now only trims weight.
  A true horizon dust band needs new logic and its own later step.

### Post, postChain.js plus tonemap.fragment.wgsl

- Nine passes in fixed attachment order (postChain.js lines 148 to
  180): ssr full, taa full, shafts, bloomA quarter, bloomB, bloomC
  sixteenth, dof, composite (snowTonemap) full, sharpen full. Every
  pass stays attached and early-outs in shader, because detaching
  reshuffles render targets mid-frame. Declared ratio controls the
  previous pass render size. That inversion is the easiest edit error
  in this file, so Max staging changes zero pass wiring.
- Bloom knee lives in postChain.js update: threshold 3.0, knee 1.4,
  in exposed units. Sunlit snow exposed near 1.26, so only sun disc,
  glints and lit spray cross the knee. Sand exposes lower, which
  widens the margin further. Glint restraint in Diff 1 protects this.
- Composite order, tonemap.fragment.wgsl lines 148 to 240: radial
  smear (6 taps, speed-gated), shafts added in scene radiance,
  exposure multiply line 177, bloom add (near 0.35 plus far 0.65,
  times bloomAmount) line 187, speed strands, contrast about the
  0.18 pivot in linear line 200, AgX with agxLook saturation 1.14
  line 212, vignette 0.22 set in postChain.js, sRGB encode, grain
  last line 236. AgX log input carries a max(v, 1e-10) floor and the
  contrast pow carries max(c / 0.18, 1e-5). Both guard the dark end.
- Defaults, settings.js lines 84 to 100: preset ultra line 14, taa,
  ssr, dof, bloom, grain, sharpen all true, tonemap agx, exposure
  0.105 line 96, contrast 1.14 line 97, bloomStrength 0.22 line 98,
  grainStrength 0.022 line 99, sharpenStrength 0.55 line 100.
  Balanced preset lines 221 to 224 drops ssr and dof, halves deform
  resolution, sets resolutionScale 0.85.
- Setters already wired: postChain.js lines 322 to 332 push exposure,
  contrast, mode, grainAmount, time, vignette, speedStreak,
  bloomAmount, shaftAmount every frame. Numeric diffs need zero new
  uniform entries and zero new setters.

## Ranked diffs in gate order, with cost estimates

Costs are structure estimates for ranking. The VM has no WebGPU
adapter. Reference shares from r6-orig-09 and r5x-b10: 1080p ultra,
terrain beauty 28 to 40 percent of GPU frame, post chain 15 to 25
percent, shadow cascades 8 to 14 percent. Confirm each diff with the
overlay GPU ms at its screenshot gate.

### Diff 1, sand glints, land first

File: src/core/settings.js, two numeric lines, zero new identifiers.
- Line 47: glintIntensity 0.55 to 0.40 (minus 27 percent energy).
- Line 48: glintGrazing 0.72 to 0.80. Gate exponent mix(1.5, 5.0,
  grazeGate) moves 4.02 to 4.30, so sparkle hugs grazing views harder
  and looking down stays matte.
Cost: about zero. Same two hash octaves, same taps, tighter gate hits
the 0.001 early-out sooner. Coverage is terrain pixels with
rockExposed under 0.5.
Why first: fully independent of exposure, sky and character gates.
It also lowers glint peaks before they reach the bloom knee at 3.0
exposed units, which keeps later bloom judgement clean.
Watch: mid-distance shimmer carpet, glitter on crest faces, sparkle
while looking straight down at the footprint track.

### Diff 2, sky dust probe, split into two single-value gates

r6-orig-09 paired both values in one diff. Combined peak cloud mix
falls 0.35 times 0.62 equals 0.217 down to 0.28 times 0.45 equals
0.126, a 42 percent cut in one gate with weak attribution. Split it.
- Diff 2a: src/render/sky.js line 357, cloudAmount 0.35 to 0.28.
- Diff 2b, only if 2a still reads heavy: src/shaders/sky.fragment.wgsl
  line 198, cloud times 0.62 to cloud times 0.45.
Cost: about zero each. Same 4-octave fbmd, sky pixels with dir.y
above 0 only. The cloudAmount guard at line 179 skips the whole block
at zero, and 0.28 keeps the path warm and compiled.
Watch: horizon warmth after the Step 2b ridge trim, ridge feet
melting into haze, zenith staying clean, cirrus bands reading as dust
streaks along the wind direction 42 degrees.

### Diff 3, scarf translucency, after Step 4a and 4b gates pass

File: src/character/character.js line 85, slot 5 PARAMS row.
- [0.25, 0.60, 0.12, 1.00] to [0.25, 0.60, 0.22, 1.00].
  Transmission rises 0.12 to 0.22, plus 83 percent. Sheen 0.25,
  anisotropy 0.60 and weave depth 1.00 hold.
Cost: about zero. char.fragment.wgsl lines 234 to 235 already run
backScatter(N, L, V, 0.4, 4.0, 1.0) times albedo, sun, transmission
and sssStrength. Scalar change only, coverage is scarf pixels.
Why third: Step 4a stillsuit palette and the 4b scarf work touch the
same slot colours. Transmission multiplies albedo by warm sun, and
the PARAMS comment warns generous transmission desaturates the
garment. Land it only after the new suit colours pass their gate, so
glow judgement uses final albedo.
Watch: backlit scarf edge glow, robe silhouette holding, colour
washing toward grey at sun-facing angles.

### Diff 4, exposure gate, dedicated and alone

File: src/core/settings.js line 96.
- exposure 0.105 to 0.14. Ratio 1.333, plus 0.42 stop.
Hold contrast 1.14, bloomStrength 0.22, grainStrength 0.022 and
sharpenStrength 0.55 through this gate. r6-orig-09 paired contrast
into the same diff. Splitting keeps one variable per screenshot.
Cost: about zero. One scalar multiply at tonemap line 177, same nine
passes. Bloom prefilter thresholds in exposed units, so more of the
frame crosses the knee at 3.0 after this lift. That coupling is the
main thing the gate screenshot judges.
Why fourth: exposure rescales every other judgement. Glints, sky and
scarf gates above read cleanly at frozen exposure, then this gate
sets the final brightness for the whole frame in one move.
Watch: lit crest detail holding in the AgX shoulder, shadowed faces
keeping warm hue, sky gradient keeping separation, bloom staying a
soft halo around sun and glints, subsurface crest glow staying
believable, HUD and title contrast unchanged (DOM, unaffected).

### Diff 5, contrast trim, only on Diff 4 evidence

File: src/core/settings.js line 97.
- contrast 1.14 to 1.12, only if the Diff 4 screenshot shows crushed
  shadow faces or clipped crests. Skip the diff entirely if Diff 4
  passes clean.
Cost: about zero. One pow per composite pixel, already running.
Watch: footprint track depth reading, trench wall separation, sky
gradient banding after the sRGB encode.

### Diff 6, bloom trim, only on Diff 4 evidence

File: src/core/settings.js line 98.
- bloomStrength 0.22 to 0.18, only if Diff 4 shows a milky veil or
  seething halo around glints. Skip if the halo reads as glare.
Cost: about zero, slightly negative. Same bloom passes, smaller add
at tonemap line 187.
Watch: sun disc halo size, glint sparkle staying discrete, spell
glow in Step 6 colours holding presence.

### Diff 7, worm skin, contract only until geometry lands

Clean tree has zero worm files today. Contract from r6-orig-09 and
the char material: one custom WGSL material, slot id in aux.x, baked
occlusion in aux.y, wrapped diffuse, backScatter transmission,
Charlie sheen, envBRDFApprox with roughness-mip sky LUT tap, shared
shadow lookup, applyAerial last. Ring plates, dust in grooves, wet
throat and tooth translucency ride on that skeleton.
Cost: coverage bound. One sky tap plus shadow taps per worm pixel.
Small screen share at distance, large share in a close breach shot,
plus depth and prepass draws if the worm casts. Budget it inside the
Step 7 worm gate with overlay GPU ms, ultra and balanced.
Watch: shadow acne on curved plates, aerial mismatch at the far
field, transmission blowing out the throat against the sun.

### Held values, zero diff until screenshot evidence

- grainStrength 0.022, sharpenStrength 0.55, shaftStrength 0.30
  (settings.js line 44), fogDensity 0.0072, aerialStrength 1.0,
  ambientBlue 1.0, sssStrength 1.0, sssRadius 1.0. Each one is a
  plausible desert knob. Each one also confounds the gates above.
  One at a time, own commit, own screenshot, after Diff 4 settles.

## Risks

- NaN: the black-scene root cause was dt 0 feeding controller
  division, then camera roll, then every vertex (SNOWFLOW_NOTES.md).
  NaN guard commit 4ebf2bc clamps the only dt division. Diffs 1 to 6
  carry zero dt and zero division. Post time accumulates dt in
  postChain.js update, so a NaN dt would still poison grain and
  streak phase. Keep the guard ahead of any Max work touching the
  loop. Shader floors already guard the dark end: max(1e-7, ...) in
  the BRDF, max(v, 1e-10) in agx, max(c / 0.18, 1e-5) in contrast.
- Reserved WGSL words banned as identifiers: patch, filter, pass,
  sample, type, match, move, final, common, plus varying outside the
  Babylon dialect. Diffs 1 to 6 add zero identifiers, so compile risk
  stays near zero. Diff 7 worm code gets a reserved-word grep before
  its first build. The original terrain shader even warns about the
  patch trap, per SNOWFLOW_NOTES.md.
- warmUp: src/main.js lines 173 to 189 gate terrain, figure, spray,
  wake, spells, sky material, depth pass and every post pass behind
  whenReady during loading, then render three real frames. Diffs 1 to
  6 reuse compiled materials, so warm-up behaviour is unchanged. Any
  new material in Diff 7 joins that list on day one, with its depth
  and prepass variants, so a compile failure surfaces at boot.
- Stock materials: grep of src/ returns zero StandardMaterial uses.
  The scene has zero stock lights. Worm and any new prop use custom
  WGSL on the shared sky and shadow path. A stock material would
  compile inside render frames with no warm-up gate, the exact risky
  pattern from the black-scene audit.
- Uniform wiring: every uniform touched here already has a JS list
  entry plus an onApply or render setter with matching names
  (glintIntensity, glintGrazing, cloudAmount, exposure, contrast,
  bloomAmount). A future new uniform needs all three pieces in one
  commit: WGSL declaration, JS list entry, setter.
- Exposure and bloom coupling: Diff 4 lifts exposed values toward
  the knee at 3.0 with knee width 1.4. Judge glow at that gate before
  Diff 6 touches bloomStrength. Reversing the order hides the cause.
- Glint glitter: wider facet tilt or a softer gate turns sand into
  glitter. Diff 1 moves both knobs toward restraint and leaves tilt
  0.10 to 0.36 and disc radius 0.17 untouched.
- Gate collision: Steps 4a, 5 and 6 are pushing now. Max diffs land
  after those gates pass, one system at a time, own commit, own push,
  own screenshot, per SNOWFLOW_NOTES.md safe diff rules.

## Screenshot gate criteria

Player POV in Anthony Chrome, ultra preset, same spawn viewpoint and
sun-facing framing each diff, plus one downhill W run per diff.
1. Scene renders every time: dunes, golden ridges, sky gradient,
   hooded character, shadows, deep footprint track, zero black frame.
2. Diff 1: glints sparkle looking across the slope, stay sparse
   looking down, zero shimmer carpet in the mid-distance, track
   walls keep definition.
3. Diff 2a and 2b: horizon reads dusty and warm, ridge feet melt
   into haze, zenith stays clean, cirrus stays background texture.
4. Diff 3: backlit scarf edge glows warm, suit colours hold
   saturation, silhouette reads at gameplay distance.
5. Diff 4: lit sand holds crest detail, shadows keep warm hue, sky
   keeps gradient, bloom stays a soft halo, character exposure
   matches terrain exposure.
6. Diff 5 and 6, when taken: shadow detail and halo size improve
   against the Diff 4 frame side by side, nothing else shifts.
7. Ride downhill with W: track forms, camera follows, HUD live,
   wake and spell colours from Steps 5 and 6 still read correctly.
8. Overlay GPU ms recorded per diff, median and p99 noted, balanced
   preset spot-checked once after Diff 4.

## Revert point

Last fully green gate: Step 2b commit cbfb94a plus Step 3 commit
86ed9a8 and Step 3b commit d9bf293, PASSED Dec 20, 2026 19:01 HKT.
Step 4a commit c0f3038 and Step 5 commit eb53fd1 sit on top with
gates pending, per PROGRESS.md. Each Max diff lands as its own commit
on the last green head and reverts alone on any break. Verify the
remote hash before reverting, since local history here shows a single
Init commit 5450397.
