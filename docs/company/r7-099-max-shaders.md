# R7-099: Max shaders staging, cross-check against r6-orig-09

Role: cross-checker. Sources read first: SNOWFLOW_NOTES.md, PROGRESS.md,
docs/company/r6-orig-09.md, then current code in src/shaders/lib/shading.wgsl,
src/shaders/snow.fragment.wgsl, src/shaders/sky.fragment.wgsl,
src/shaders/post/tonemap.fragment.wgsl, src/post/postChain.js,
src/core/settings.js, src/render/sky.js, src/character/character.js,
src/shaders/char.fragment.wgsl, src/main.js.
No source file edited. Gate state at writing: Step 2b palette trim plus
Step 3 UI reskin PASSED in Anthony Chrome. Step 4a stillsuit, Step 5 wake,
Step 6 spells pushing with gates pending per PROGRESS.md. Max shaders stage
after those gates. Exposure stays frozen at 0.105 until its own gate.

## Verdict on r6-orig-09

Line numbers and values in r6 check out against current code, with three
corrections that change staging:

1. r6 Diff A puts exposure first and pairs it with contrast. Current rule
   freezes exposure until its own gate, and pairing two post knobs makes
   the screenshot unreadable as evidence. Exposure moves to last, alone.
   Contrast gets its own earlier gate with exposure held.
2. r6 Diff C changes two sky knobs in one diff. cloudAmount 0.35 to 0.28
   and mix factor 0.62 to 0.45 multiply: effective cloud weight goes
   0.217 to 0.126, a 42 percent cut from two causes. Split into two gates.
3. r6 Diff D lifts scarf transmission 0.12 to 0.22 in one step, an 83
   percent lift of that term. The code comment above PARAMS in
   character.js lines 72 to 78 warns that generous transmission desaturates
   the garment until albedo stops mattering. Stage 0.18 first, then 0.22
   only if the gate shot shows the glow still weak.

Everything else in r6 holds: values, order logic for glints, cost shape,
worm contract, risk list.

## Teach-back: original code, verified

### Sand glints
lib/shading.wgsl lines 108 to 201. glintOctave hashes a world-space cell,
62 percent of cells hold one jittered facet, tilt 0.10 to 0.36 off the
normal, disc radius 0.17 cell. snowGlints runs two octaves, cell 0.052 m
at sharpness 780 and cell 0.185 m at 1500 with a 1.35 weight, each faded
as pixel footprint grows past the cell. Grazing gate:
pow(1 - NdotV, mix(1.5, 5.0, grazeGate)). Sun gate: smoothstep in from
NdotL 0.02 to 0.35, then a 55 percent cut by NdotL 0.95. Early exit when
gate falls to 0.001 or below. Call site snow.fragment.wgsl lines 482 to
488: runs only when glintIntensity above 0.001 and rockExposed below 0.5,
adds sunRadiance times g times shadow times (1 - iceAmount * 0.6) times
0.55, before occlusion (line 511) and aerial perspective (line 514).
Uniforms glintIntensity and glintGrazing declared lines 67 to 68, wired in
terrain.js lines 104, 309, 310. World anchoring lets TAA integrate each
glint. Darker sand raises glint contrast at equal energy, so restraint is
the right direction.

### Sky dust
sky.fragment.wgsl reads one equirect sky LUT, marches the far ridge in a
thin horizon band (lines 154 to 158), adds solar disc plus aureole
(lines 161 to 173), then cirrus: 4-octave fbmd on a high plane, wind
stretched, faded at horizon and zenith, cloud scaled by cloudAmount
(line 193), mixed at cloud * 0.62 (line 198). Cloud colour already warm:
mix of vec3f(0.66, 0.58, 0.48) toward sunColor * 1.35. sky.js line 357
sets cloudAmount 0.35. Dust staging reuses this cirrus path with thinner
values. A true horizon dust band needs new logic and waits for its own
step after the numeric probe.

### Post grade
tonemap.fragment.wgsl order: radial smear, shafts in scene radiance,
exposure multiply, bloom add in exposed units, speed strands, contrast
about the 0.18 pivot in linear, AgX with agxLook(v, 1.14) saturation
restore, vignette, sRGB encode, grain last. postChain.js runs 9 passes:
ssr, taa, shafts, bloomA, bloomB, bloomC, dof, composite, sharpen.
Bloom knee in postChain.js lines 392 to 403: threshold 3.0, knee 1.4, in
exposed units, fixed across exposure changes. Defaults settings.js lines
96 to 99: exposure 0.105, contrast 1.14, bloomStrength 0.22,
grainStrength 0.022. The comment at lines 90 to 95 records the snow
measurement behind 0.105. Sand albedo sits far below snow albedo, so the
frame reads dimmer at snow exposure. That is a brightness question for
the exposure gate alone, judged on a screenshot.

### Scarf translucency
char.fragment.wgsl lines 232 to 237: backScatter(N, L, V, 0.4, 4.0, 1.0)
times sun, albedo, slot transmission, sssStrength, and a shadow mix from
0.35 to 1.0. Slot 5 trim and scarf carries transmission 0.12 in PARAMS,
character.js line 85: [0.25, 0.60, 0.12, 1.00] as sheen, anisotropy,
transmission, weave depth. Slot 5 albedo after Step 4a reads
[0.420, 0.130, 0.025], spice orange, so transmitted light now tints warm.
Sheen and anisotropic GGX sit beside transmission, gated on NdotL above
0, so a backlit scarf glows through transmission plus ambient rim.

### Worm skin
Clean tree has zero worm files today. Contract from char.fragment.wgsl
plus r6: one custom WGSL material, slot id in aux.x, baked occlusion in
aux.y, wrapped diffuse, back-scatter transmission, Charlie sheen,
envBRDFApprox with a roughness-mip sky LUT tap, shared shadow lookup,
shared aerial perspective last, depth plus prepass draws if it casts.
Skin lands with the worm geometry step, warmUp gate from day one.

## Ranked gate order, exact numeric diffs, cost, watch items

Values only in Gates 1 to 5. Zero new identifiers. Zero logic change.
Each gate: own commit, own push, own Anthony Chrome screenshot.
Cost figures are structure estimates for ranking. The VM has no WebGPU
adapter, so Anthony Chrome overlay GPU ms is the measuring instrument.

### Gate 1, sand glints, src/core/settings.js
- Line 47: glintIntensity 0.55 to 0.40. Term energy down 27 percent.
- Line 48: glintGrazing 0.72 to 0.80. Grazing exponent mix(1.5, 5.0, g)
  moves 4.02 to 4.30, so the early exit at gate 0.001 fires sooner.
- Cost: about zero. Same two hash octaves, same taps, tighter gate.
- Watch: sparkle across the slope stays alive, looking down stays matte,
  mid-distance stays free of shimmer carpet, glints still feed bloom
  near the sun. Terrain beauty share 28 to 40 percent of GPU frame at
  1080p ultra per r5x-b10, so any regression here shows in overlay ms.

### Gate 2, sky dust probe part one, src/render/sky.js
- Line 357: cloudAmount 0.35 to 0.28. Cloud weight down 20 percent.
- Hold sky.fragment.wgsl line 198 at cloud * 0.62 for this gate.
- Cost: about zero. Same 4-octave fbmd, sky pixels only.
- Watch: horizon reads dusty and warm, ridge feet melt into haze,
  zenith stays clean, cirrus streaks keep wind direction.

### Gate 2b, sky dust probe part two, only if Gate 2 reads too thick
- src/shaders/sky.fragment.wgsl line 198: cloud * 0.62 to cloud * 0.45.
- Cost: about zero. One scalar inside the existing mix.
- Watch: sky gradient and solar aureole hold, clouds stay visible as
  dust rather than vanishing, horizon band keeps warmth.

### Gate 3, scarf translucency, src/character/character.js
- Line 85 slot 5: [0.25, 0.60, 0.12, 1.00] to [0.25, 0.60, 0.18, 1.00].
- Optional Gate 3b after a weak-glow shot: 0.18 to 0.22.
- Cost: about zero. Term already runs per character pixel.
- Watch: backlit scarf edge glows warm spice, robe silhouette holds,
  albedo still reads on the lit side, sheen rim stays separate from
  transmission glow. Judge with sun behind the character.

### Gate 4, post contrast alone, src/core/settings.js
- Line 97: contrast 1.14 to 1.12.
- Hold exposure 0.105, bloomStrength 0.22, grainStrength 0.022.
- Cost: about zero. Same 9 post passes, one scalar.
- Watch: crest detail on lit sand, warm hue in shadowed faces, sky
  gradient smooth, footprint track contrast against flat sand.

### Gate 5, exposure, its own gate, src/core/settings.js
- Line 96: exposure 0.105 to 0.14. Lift of 33 percent, about 0.42 stop.
- Hold contrast at the Gate 4 result, bloomStrength 0.22, grain 0.022.
- Cost: about zero in GPU time. Risk sits in look, see watch items.
- Watch: lit sand holds crest detail below the AgX shoulder, shadows
  keep warm hue, sky keeps gradient, bloom stays a soft halo around sun
  and glints. Bloom knee threshold 3.0 in exposed units means the lift
  pushes sun disc, glints, and lit spray further past the knee while
  the sand field stays below it. If a milky veil appears, bloomStrength
  gets its own follow-up gate, 0.22 toward 0.18, judged separately.
- Sun azimuth 118, elevation 13.0, intensity 4.2 stay frozen through
  this gate, per SNOWFLOW_NOTES load-bearing values.

### Gate 6, worm skin, review verdict only
- Build waits for worm geometry. Copy the char material contract above.
- Cost: coverage bound. One sky tap plus shadow taps per worm pixel,
  small screen share at distance, large share in a close breach shot,
  plus depth and prepass draws.
- Watch: ring plate readability, dust in grooves, wet throat sheen,
  shadow contact on sand, aerial perspective matching terrain.

## Risks

- NaN dt: title or pause frames feeding dt 0 poison damp and division,
  then camera roll, then every vertex. The NaN guard commit 4ebf2bc in
  PROGRESS.md clamps the only dt division in the tree. Shader values in
  Gates 1 to 5 carry zero dt. Any Max work touching the loop rechecks
  the guard first.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers. Gates 1 to 5 add zero
  identifiers, so compile risk stays near zero. Gate 6 code gets a
  reserved-word scan before its first build.
- warmUp: main.js lines 169 to 190 compiles terrain, figure, spray,
  wake, spells, sky, depth pass, and every post pass behind the loading
  screen via whenReady. Every new material in Gate 6 joins that list.
  A compile failure must surface at boot, during loading.
- Stock materials: grep of src/ today shows zero StandardMaterial and
  zero PBRMaterial. Scene carries zero stock lights. Worm and any new
  prop use custom WGSL on the shared sky and shadow path.
- Exposure and bloom coupling: Gate 5 lifts exposed values toward the
  fixed knee. Judge glow at the gate before touching bloomStrength.
- Glint glitter: wider tilt or softer gate turns sand into glitter.
  Gate 1 moves both knobs toward restraint.
- Uniform wiring: any later new uniform needs a JS list entry plus an
  onApply setter, names matching WGSL exactly. Gates 1 to 5 reuse
  existing uniforms only: glintIntensity, glintGrazing, cloudAmount,
  contrast, exposure, each already wired and slider exposed in SCHEMA.

## Screenshot gate criteria

Player POV in Anthony Chrome, same viewpoint each gate, ultra preset,
plus one backlit character shot for Gate 3 and one sun-facing shot for
Gates 1, 2, and 5.
1. Scene renders: sand dunes, golden ridges, sky, hooded character,
   shadows, footprint track all visible, zero black canvas.
2. Gate 1: glints sparkle looking across the slope, stay sparse looking
   down, zero shimmer carpet in the mid-distance.
3. Gate 2 and 2b: horizon dusty and warm, ridge feet melt into haze,
   zenith clean, aureole intact.
4. Gate 3: backlit scarf edge glows warm, silhouette holds, lit side
   keeps spice colour.
5. Gate 4: crest detail and track contrast hold, shadow faces warm.
6. Gate 5: brightness lift with crest detail intact, bloom halo soft,
   sky gradient intact, HUD readable.
7. Ride downhill with W after each gate: track forms, camera follows,
   HUD live.
8. Overlay GPU ms recorded per gate, median and p99 noted against the
   prior gate at the same viewpoint.

## Revert point

Last passed gate: Step 2b plus Step 3 in Anthony Chrome, Dec 20 19:01
HKT, commits cbfb94a, 86ed9a8, d9bf293 per PROGRESS.md. Step 4a c0f3038,
Step 5 eb53fd1, Step 6 spells pushing with gates pending. Max Gates 1 to
5 start only after those pending gates pass, and each Max diff reverts
alone to the prior green commit on any break. Local git log in this tree
shows a single Init commit 5450397, so confirm the green hash on the
remote before the first Max push and record it in PROGRESS.md.
