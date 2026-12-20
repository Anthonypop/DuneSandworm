# R7-096: Max shaders staging, performance cost estimate

Role: performance cost estimator. Scope: plan only, zero source edits.
Gate state per PROGRESS.md: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome (sand dunes, golden ridges, hooded character,
deep footprint track, no black scene). Step 4a stillsuit palette, Step 5
wake recolour and Step 6 spells recolour are pushing with gates pending.
Max shaders run last, after those gates settle. Exposure stays frozen at
0.105 until its own dedicated gate, ranked last in this note.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, docs/company/r6-orig-09.md, and
the original shading, sky and post code in the clean tree, read fresh for
this note. Line numbers verified Dec 20, 2026; re-verify before each diff
because Steps 4a, 5 and 6 are landing in nearby files.

## Teach-back: original code

### Shading and glints, src/shaders/lib/shading.wgsl
`wrapDiffuse` (line 51) softens the terminator. `backScatter` (line 67)
builds the transmission vector from `L + N * distortion` and measures the
lobe against its negation, so thin edges glow when looking into the sun.
`snowSubsurface` (line 76) tints shallow scatter warm and deep scatter
red-heavy, with lobe width and amplitude keyed off thickness.
Glints start line 108. `glintOctave` (line 116) hashes a world-space
cell, 62 percent of cells hold one jittered facet, tilt 0.10 to 0.36 off
the normal, disc radius 0.17 cell, response `disc * pow(nh, sharpness)`.
`snowGlints` (line 147) runs two octaves, cell 0.052 m at sharpness 780
and cell 0.185 m at sharpness 1500 scaled 1.35, each faded out as pixel
footprint grows past the cell. The grazing gate is
`pow(1.0 - NdotV, mix(1.5, 5.0, grazeGate))`, the sun gate fades in from
NdotL 0.02 and cuts 55 percent by NdotL 0.95, and a combined gate at or
below 0.001 exits before either octave runs. Call site
`snow.fragment.wgsl` lines 482 to 488 adds the result scaled by
`glintIntensity`, gated on rock exposure. World anchoring lets TAA
integrate each glint in place. Sand albedo sits darker than snow albedo,
so identical glint energy reads stronger against sand.

### Sky, src/shaders/sky.fragment.wgsl and src/render/sky.js
The sky reads one equirect Nishita LUT, marches the far ridge inside the
band dir.y between -0.050 and 0.230, adds the solar disc plus aureole,
then cirrus at lines 179 to 198: 4-octave `fbmd` on a high plane, wind
stretched, faded at horizon and zenith, scaled by `cloudAmount` (0.35,
set in `src/render/sky.js` line 357), mixed at `cloud * 0.62` line 198.
The branch runs only when `cloudAmount` exceeds 0.001 and dir.y exceeds
0. Every scalar inside that branch runs after the `fbmd` cost is paid.

### Post, src/post/postChain.js and post/tonemap.fragment.wgsl
Nine passes stay attached at all times, each early-outing in shader.
Render sizes from the table at postChain.js lines 12 to 20: ssr full,
taa full, shafts 1/4, bloomA 1/4, bloomB 1/16, bloomC 1/16, dof full,
composite full, sharpen full. Composite order in the tonemap shader:
radial smear, shafts in scene radiance, exposure multiply line 177,
bloom add lines 182 to 187, contrast about the 0.18 pivot in linear
lines 199 to 200, AgX with `agxLook(v, 1.14)` saturation restore line
212, vignette, sRGB encode, grain last. Defaults in
`src/core/settings.js`: exposure 0.105 line 96, contrast 1.14 line 97,
bloomStrength 0.22 line 98, grainStrength 0.022 line 99. The bloom knee
sits at threshold 3.0 in exposed units, postChain.js line 393 area, so
raising exposure pushes more pixels over a fixed knee while bloom pass
cost stays constant. That coupling is visual, and it is exactly why
exposure gets its own gate with bloom held still.

### Character transmission, char.fragment.wgsl lines 232 to 237
`backScatter(N, L, V, 0.4, 4.0, 1.0)` times sun, albedo, slot
transmission and `sssStrength`, shadow mixed 0.35 to 1.0. Slot 5 trim
and scarf carries transmission 0.12 in `PARAMS`,
`src/character/character.js` line 85: `[0.25, 0.60, 0.12, 1.00]`
(sheen, anisotropy, transmission, weave depth). Step 4a recolours slot
albedos, so this diff waits for the Step 4a gate to avoid confounding
colour change with transmission change.

## Cost model

Reference frame 1920 by 1080 equals 2.07 M pixels. Post chain pixel
invocations per frame at ultra, resolutionScale 1.0: five full passes
(ssr, taa, dof, composite, sharpen) at 2.07 M each equals 10.37 M,
shafts plus bloomA at 1/4 area equals 1.04 M, bloomB plus bloomC at
1/16 area equals 0.26 M. Total near 11.7 M post invocations before
terrain, sky, character and shadow cascades. Terrain beauty covers
roughly 60 to 80 percent of a typical dune frame, 1.2 M to 1.7 M pixels.
Sky covers roughly 20 to 40 percent. Character covers under 2 percent,
near 40 K pixels. The VM has no WebGPU adapter, so these are structure
estimates for ranking; Anthony Chrome overlay numbers settle each gate.
`src/core/perf.js` already reports median and p99 frame time plus
gpuMs, with budget guides at 11.1 ms and 16.7 ms (line 159).

Cost verdict per candidate diff:

| Diff | Added taps | Added invocations | Estimated GPU delta |
|---|---|---|---|
| Glint values | 0 | 0 | 0 ms. Same two octaves, same hashes. Grazing exponent rises from mix result 4.02 to 4.30, gate values shrink, a few more pixels exit at the 0.001 gate. |
| Sky dust values | 0 | 0 | 0 ms. `fbmd` 4 octaves already paid on sky pixels; scalars apply after. Saving appears only at cloudAmount 0, which kills the effect. |
| Scarf transmission | 0 | 0 | 0 ms. Term already runs on under 40 K pixels; one scalar multiply changes. |
| Contrast value | 0 | 0 | 0 ms. The pivot pow already runs on 2.07 M composite pixels whenever contrast differs from 1.0. |
| Exposure value | 0 | 0 | 0 ms. One multiply on 2.07 M composite pixels, already present. Visual bloom coupling only. |
| Bloom strength follow-up | 0 | 0 | 0 ms. Scalar on the existing bloom add. |
| Worm skin, later | 1 sky LUT tap plus shadow taps per worm pixel | Coverage bound | Small at distance, large in a close breach frame, plus depth and prepass draws if it casts. Lands with worm geometry only. |
| Third glint octave, rejected | 2 hash22 plus pow per terrain pixel | 1.2 M to 1.7 M | Glint hash work rises 50 percent on the largest coverage surface in the frame. Visual gain unproven. |
| New horizon dust band, deferred | 1 noise read per sky pixel in band | 0.2 M to 0.8 M | Low, and it needs new logic plus new identifiers. Waits until the numeric sky probe proves the look. |
| resolutionScale 1.25, rejected for now | All taps scale with area | Post alone 11.7 M to 18.3 M | Plus 56 percent pixels everywhere, terrain and shadows included. Needs measured headroom first. Balanced preset at 0.85 already cuts pixel count 28 percent for weaker GPUs. |

Headline: every ranked diff below is a numeric literal change inside
code paths that already run. Frame cost stays flat by construction. The
real budget risk in Max shaders lives in new logic, and this staging
keeps new logic out until value probes pass.

## Ranked diffs in gate order

Each diff: own commit, own push, own screenshot gate, values only, zero
new identifiers, zero logic change. Exposure frozen at 0.105 through
Diffs 1 to 4.

Diff 1, sand glints, `src/core/settings.js`:
- Line 47: `glintIntensity: 0.55` to `glintIntensity: 0.40`
- Line 48: `glintGrazing: 0.72` to `glintGrazing: 0.80`
Rationale: largest coverage surface first, restraint direction, darker
sand amplifies existing glint energy. Watch item: footprint track from
the Step 2b gate must stay readable; glint sparkle competing with track
edges fails this gate.

Diff 2, sky dust probe, sky only:
- `src/render/sky.js` line 357: `cloudAmount` 0.35 to 0.28
- `src/shaders/sky.fragment.wgsl` line 198: `cloud * 0.62` to
  `cloud * 0.45`
Rationale: thinner, warmer cirrus reads as dust haze with zero new
logic. Watch items from Step 2: deep blue sky and blue-grey ridge faces
already improved at Step 2b; this probe must hold golden ridges and
keep the zenith clean.

Diff 3, scarf translucency, after Step 4a gate passes:
- `src/character/character.js` line 85 slot 5:
  `[0.25, 0.60, 0.12, 1.00]` to `[0.25, 0.60, 0.22, 1.00]`
Rationale: backlit scarf edge glow for the stillsuit read. Cost zero.
Watch item: transmission desaturates albedo under warm sun, per the
PARAMS comment lines 71 to 78; a grey scarf fails this gate.

Diff 4, contrast probe with exposure still frozen:
- `src/core/settings.js` line 97: `contrast: 1.14` to
  `contrast: 1.12`
Rationale: separates contrast judgement from exposure judgement. One
variable per gate keeps the screenshot verdict attributable.

Diff 5, exposure, its own gate, last:
- `src/core/settings.js` line 96: `exposure: 0.105` to
  `exposure: 0.14`
That is plus 33 percent, near 0.42 stop. Hold bloomStrength 0.22,
contrast at the Diff 4 result, sun azimuth 118, elevation 13.0,
intensity 4.2 untouched. Judge bloom veil against the fixed 3.0 knee
before any bloom move.

Diff 6, conditional bloom trim, only if Diff 5 shows a milky veil:
- `src/core/settings.js` line 98: `bloomStrength: 0.22` to
  `bloomStrength: 0.18`
Skip Diff 6 entirely if Diff 5 bloom reads as a soft halo.

Diff 7, worm skin: review verdict only here. Build waits for worm
geometry, copying the char material contract: custom WGSL, slot id,
wrapped diffuse, back-scatter, sheen, sky LUT tap, shared shadow
lookup, aerial perspective last, warmUp gate from day one.

## Risks

- NaN: shader values here carry no dt, so direct NaN risk is nil. The
  standing rule still applies to any loop change nearby: never feed dt
  0 into damp or division; clamp and damp pass NaN through forever, and
  the black scene root cause 1 in SNOWFLOW_NOTES.md came from exactly
  that path. Max diffs touch zero loop code.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers. Diffs 1 to 6 add zero
  identifiers, so compile risk stays near zero. Diff 7 and any horizon
  band write new WGSL and need the banned list checked line by line.
- warmUp: every new material gets a `whenReady` gate behind the
  loading screen, matching `src/main.js` lines 173 to 189, where
  terrain, figure, spray, wake, spells, sky, depth pass and every post
  pass already gate. A compile failure must surface during loading,
  never inside a render frame.
- Stock materials: the scene has zero stock lights. Worm skin and any
  new prop use custom WGSL on the shared sky and shadow path.
  StandardMaterial in this scene repeats black scene root cause 3.
- Uniform wiring: Diffs 1 to 6 reuse existing uniforms with existing
  JS list entries and onApply setters. Any later new uniform needs all
  three pieces with names matching WGSL exactly.
- Glint glitter: wider facet tilt or a softer grazing gate turns sand
  into glitter, per the shading.wgsl comments. Diff 1 moves both knobs
  toward restraint; tilt and cell sizes stay untouched.
- Exposure and bloom coupling: Diff 5 lifts exposed values over the
  fixed 3.0 knee. More pixels bloom, pass cost unchanged, veil risk
  real. Diff 6 exists for that outcome and runs only on evidence.
- Concurrent landing: Steps 4a, 5 and 6 edit character, wake and
  spells files now. Re-read target lines immediately before each Max
  diff; line numbers in this note age fast this week.
- Perf measurement noise: overlay median and p99 move with thermals
  and background load. Accept a diff on cost when median gpuMs stays
  within 0.2 ms of the prior gate at the same viewpoint; investigate
  any larger jump as a real regression, since these diffs add zero
  work by construction.

## Screenshot gate criteria

Player POV in Anthony Chrome, ultra preset, same viewpoint and sun
angle each diff, 10 second settle before reading overlay numbers.
1. Scene renders: dunes, golden ridges, sky gradient, hooded character,
   shadows, footprint track all visible, zero black canvas.
2. Diff 1: glints sparkle looking across the slope, stay sparse looking
   down, zero shimmer carpet mid-distance, track edges still readable.
3. Diff 2: horizon reads dusty and warm, ridge feet melt into haze,
   zenith stays clean, sky keeps its gradient.
4. Diff 3: backlit scarf edge glows warm, suit silhouette holds, scarf
   colour stays saturated.
5. Diff 4: shadow faces keep warm hue, crest detail holds, mid-tones
   open slightly.
6. Diff 5: lit sand holds crest detail below the AgX shoulder, bloom
   stays a soft halo around sun and glints, sky gradient survives.
7. Ride downhill with W each gate: track forms, camera follows, HUD
   live, hint text readable.
8. Overlay median frame ms, p99 and gpuMs recorded per diff beside the
   screenshot; cost pass means gpuMs within 0.2 ms of prior gate.

## Revert point

Last green: Step 2b plus Step 3 gate PASSED Dec 20, 2026, commits
cbfb94a (Step 2b) and 86ed9a8 plus d9bf293 (Step 3 and 3b) per
PROGRESS.md. Steps 4a, 5 and 6 become the new revert floor as their
gates pass. Each Max diff reverts alone to the prior green commit on
any gate failure; exposure Diff 5 reverts to 0.105 without touching
Diffs 1 to 4.
