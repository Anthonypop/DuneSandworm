# R7-097: Max shaders staging, screenshot gate design

Role: screenshot gate designer. Scope: plan only. Zero source files edited.
Gate state per PROGRESS.md: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome Dec 20 2026, 19:01 HKT. Sand dunes, golden
ridges, hooded character, deep footprint track, zero black scene.
Step 4a stillsuit palette, Step 5 wake, Step 6 spells pushing now.
Max shaders run last, after those gates pass, one diff per commit,
one screenshot gate per diff. Exposure stays frozen at 0.105 until
its own dedicated gate, ranked last in this plan. That ordering
supersedes r6-orig-09 Diff A going first.

Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r6-orig-09.md, plus current
tree code in src/shaders/lib/shading.wgsl, src/shaders/sky.fragment.wgsl,
src/shaders/post/tonemap.fragment.wgsl, src/core/settings.js,
src/character/character.js, src/main.js.

## Teach-back: original code

### Sand glints, lib/shading.wgsl lines 108 to 201
`glintOctave` hashes a world-space cell. 62 percent of cells hold one
jittered facet, tilt 0.10 to 0.36 off the normal, disc radius 0.17
cell. `snowGlints` runs two octaves: cell 0.052 m at sharpness 780,
cell 0.185 m at sharpness 1500 with weight 1.35. Each octave fades
out as pixel footprint grows past its cell, which stops mid-distance
shimmer. Grazing gate: `pow(1 - NdotV, mix(1.5, 5.0, grazeGate))`.
Sparkle lives looking across the surface and dies looking down.
Sun gate fades in from NdotL 0.02 and cuts 55 percent by NdotL 0.95.
Call site snow.fragment.wgsl lines 482 to 488 adds sun radiance
times shadow, scaled 0.55, gated on `rockExposed < 0.5`, before
occlusion and aerial perspective. World anchoring lets TAA integrate
each glint. Sand albedo sits darker than snow albedo, so identical
glint energy reads stronger against sand. Settings knobs already
exist: glintIntensity 0.55 line 47, glintGrazing 0.72 line 48,
wired through terrain.js lines 104, 309, 310. A value tune needs
zero new uniforms and zero shader edits.

### Sky dust, sky.fragment.wgsl lines 130 to 201
Fragment main reads one equirect sky LUT, marches the far ridge
inside dir.y band -0.050 to 0.230, shades it with the field material
logic in `shadeRidge`, adds solar disc plus aureole, then cirrus.
Cirrus projects onto a high plane, `planeY = 1 / max(0.06, dir.y)`,
stretches across wind with cp.x times 0.28, runs 4-octave `fbmd`
at lacunarity 2.13 and gain 0.52, thresholds smoothstep 0.06 to
0.34, fades at horizon and zenith, scales by cloudAmount, mixes at
`cloud * 0.62` line 198. Cloud colour already warmed in Step 2:
base vec3f(0.66, 0.58, 0.48) mixed toward sunColor times 1.35.
sky.js line 357 sets cloudAmount 0.35. Dust staging reuses this
cirrus path with thinner values first. A true horizon dust band
needs new logic and waits for its own later step, after the numeric
probe proves the direction.

### Post grade, post/tonemap.fragment.wgsl
Order in main: radial smear, shafts in scene radiance, exposure
multiply, bloom add in exposed units weighted near 0.35 and far
0.65, speed strands, contrast about the 0.18 pivot in linear,
AgX with `agxLook(v, 1.14)` saturation restore, vignette, sRGB
encode, grain last. Defaults settings.js lines 96 to 100: exposure
0.105, contrast 1.14, bloomStrength 0.22, grainStrength 0.022,
sharpenStrength 0.55. Exposure 0.105 was measured for sunlit snow
near linear 12, landing near AgX normalised 0.79. Lit sand sits
far lower, so the frame reads dimmer at snow exposure. Bloom
prefilter applies the same exposure before thresholding, knee fixed
at 1.0 in exposed units. Exposure, contrast and bloom therefore
form one coupled family. Each still gets its own gate, exposure
first inside that family, so each shift stays readable alone.

### Scarf translucency, char.fragment.wgsl lines 232 to 237
Transmission term: `backScatter(N, L, V, 0.4, 4.0, 1.0)` times sun,
albedo, slot transmission, sssStrength, shadow mix 0.35 to 1.0.
Slot 5 trim and scarf carries PARAMS row `[0.25, 0.60, 0.12, 1.00]`
in character.js line 85: sheen 0.25, anisotropy 0.60, transmission
0.12, weave 1.00. Step 4a stillsuit palette edits this same file,
so the scarf diff waits for the Step 4a gate. One numeric lift
suffices. The character.js comment warns generous transmission
desaturates the garment toward grey, so the lift stays modest.

### Worm skin, deferred
Zero worm files exist in the tree. Contract from char.fragment.wgsl
plus r6-orig-09: one custom WGSL material, slot id in aux.x, baked
occlusion in aux.y, wrapped diffuse, back-scatter transmission,
Charlie sheen, envBRDFApprox with roughness-mip sky LUT tap, shared
shadow lookup, shared aerial perspective last. Skin lands with the
worm geometry step, warmUp gate included from day one.

## Ranked diffs in gate order, with cost estimates

Cost basis from r6-orig-09: 1080p ultra, terrain beauty 28 to 40
percent of GPU frame, post chain 15 to 25 percent, shadow cascades
8 to 14 percent. VM holds zero WebGPU adapter, so figures rank
diffs relative to each other. Anthony Chrome overlay GPU ms decides.

| Rank | Diff | Exact change | Added cost | Watch item |
|---|---|---|---|---|
| 1 | Glints | settings.js line 47 glintIntensity 0.55 to 0.40; line 48 glintGrazing 0.72 to 0.80 | ~0 ms. Same two hash octaves, same taps. Tighter gate exits earlier via gate <= 0.001 return. | Glitter carpet mid-distance; sparkle while looking down; track readability over glints |
| 2a | Sky dust probe, JS only | sky.js line 357 cloudAmount 0.35 to 0.28 | ~0 ms, slight saving. Same 4-octave fbmd, sky pixels only, lower mix weight. | Deep blue sky from Step 2 watch list; ridge feet versus horizon haze seam |
| 2b | Sky dust mix, shader literal | sky.fragment.wgsl line 198 cloud * 0.62 to cloud * 0.45 | ~0 ms. Same fbmd, same taps. | Cirrus vanishing entirely; warm cloud colour turning muddy over blue sky |
| 3 | Scarf transmission | character.js line 85 slot 5 `[0.25, 0.60, 0.12, 1.00]` to `[0.25, 0.60, 0.22, 1.00]` | ~0 ms. Term already runs per character pixel. | Grey desaturation of trim; glow reading through shadowed side |
| 4 | Exposure, own gate | settings.js line 96 exposure 0.105 to 0.14. Contrast and bloom held. | ~0 ms. One scalar in existing pass. | Crest detail clipping into AgX shoulder; bloom halo swelling as exposed values cross knee 1.0; blue-grey shadow faces from Step 2 watch list |
| 5 | Contrast follow-up | settings.js line 97 contrast 1.14 to 1.12. Only after rank 4 passes. | ~0 ms. Existing pow about 0.18 pivot. | Shadow hue flattening; sand saturation loss |
| 6 | Bloom follow-up, conditional | settings.js line 98 bloomStrength 0.22, new value chosen from rank 4 screenshot evidence only | ~0 ms. Same quarter and sixteenth resolution passes. | Halo around sun disc and glints; washed horizon |
| 7 | Worm skin | Review verdict only. Build waits for worm geometry. | Coverage bound. One sky tap plus shadow taps per worm pixel, plus depth and prepass draws if it casts. | Close breach shot filling frame; warmUp omission |

Ranking logic: settings-only diff first, single-file JS second,
single shader literal third, character file after Step 4a clears,
coupled post family last with exposure leading inside the family.
Splitting r6 Diff C into 2a and 2b isolates a JS uniform change
from a WGSL literal change. Splitting r6 Diff A into ranks 4, 5
and 6 isolates exposure from contrast and bloom. Grain 0.022 and
sharpen 0.55 stay frozen through every Max gate; they mask glint
and dust judgement.

## Screenshot gate protocol, same for every diff

Player POV in Anthony Chrome, ultra preset, same spawn, same
sequence, parent captures. Compare each frame against the prior
green gate frame side by side.

1. Boot frame: loading completes, title renders, SANDWORM visible.
   A warmUp compile failure surfaces here, behind the loading
   screen, per main.js lines 173 to 189.
2. Spawn frame, zero input: dunes, golden ridges, hooded character
   centre, sky gradient, shadows visible. Zero black canvas.
   HUD live over a black canvas counts as FAIL, per the NaN lesson
   in SNOWFLOW_NOTES.md.
3. Across-slope frame: camera looking across a lit slope toward
   the sun side. Rank 1 glints sparkle here, sparse and discrete.
4. Look-down frame: slope fills lower frame. Rank 1 glints stay
   near absent. A shimmer carpet here counts as FAIL.
5. Horizon frame: ridge feet, horizon band, zenith in one frame.
   Ranks 2a and 2b read dusty and warm at the horizon, zenith
   stays clean, ridge feet melt into haze with zero visible seam
   where clipmap edge meets range feet.
6. Backlit character frame: character between camera and sun side.
   Rank 3 scarf edge glows warm, robe silhouette holds, trim keeps
   its colour.
7. Ride frame: click, hold W downhill 3 seconds. Footprint track
   forms and stays readable, camera follows, HUD live. Track
   readability was a Step 2 watch item; every Max diff rechecks it.
8. Overlay GPU ms recorded per diff, median and p99, same viewpoint
   as spawn frame. Any diff adding over 0.5 ms median at 1080p
   ultra gets flagged before the next diff starts.

Per-diff pass lines:
- Rank 1 PASS: discrete sparkle across slope, matte look-down,
  zero mid-distance carpet, track still readable.
- Rank 2a PASS: cirrus thinner, sky gradient intact, horizon warm.
- Rank 2b PASS: dust veil softer, ridge seam invisible, zenith clean.
- Rank 3 PASS: warm scarf rim, zero grey wash over trim.
- Rank 4 PASS: lit sand holds crest detail, shadows keep warm hue,
  sky keeps gradient, bloom stays a soft halo. Crest clipping or
  halo swell counts as FAIL and sends bloom to rank 6 with evidence.
- Rank 5 PASS: shadow detail opens slightly, saturation holds.
- Rank 6 PASS: halo tightens around sun and glints, horizon clear.

## Risks

- NaN dt: title or pause frames feeding dt 0 poison damp and
  division, then camera roll, then every vertex. NaN guard commit
  4ebf2bc already clamps the one dt division in the tree. Max diffs
  touch zero loop code. Gate frame 2 catches any regression: HUD
  live over black canvas means stop and revert.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common, varying outside Babylon dialect stay banned
  as identifiers. Ranks 1 to 6 add zero identifiers. Rank 2b edits
  one numeric literal inside existing code. Compile risk stays
  near zero.
- warmUp: every new material gets a whenReady gate behind the
  loading screen, matching main.js lines 173 to 189. Ranks 1 to 6
  add zero materials. Worm skin at rank 7 ships with warmUp from
  day one, plus depth and prepass materials in the same gate.
- Stock materials: scene holds zero stock lights. Worm and any new
  prop use custom WGSL with shared sky, shadow and aerial paths.
  Babylon StandardMaterial stays banned for new systems.
- Uniform wiring: ranks 1 to 6 reuse existing uniforms with JS list
  entries and setters already present. Any later new uniform needs
  a JS list entry plus an onApply setter, names matching WGSL
  exactly, per SNOWFLOW_NOTES.md load-bearing values.
- Exposure and bloom coupling: rank 4 lifts exposed values into
  the bloom knee at 1.0. Judging bloom before rank 4 evidence
  exists would tune against a moving target, so bloom waits at
  rank 6, conditional.
- Glint glitter: wider facet tilt or a softer grazing gate turns
  sand into glitter. Rank 1 moves both knobs toward restraint and
  leaves tilt 0.10 to 0.36 untouched in shading.wgsl.
- Confound risk: Step 4a, 5 and 6 gates still pending. Starting
  Max diffs before those pass mixes two changes into one screenshot
  and voids the comparison. Rank 3 shares character.js with Step 4a,
  so rank 3 waits longest among the early diffs.
- Sun azimuth 118, elevation 13.0, intensity 4.2 stay frozen
  through every Max gate, per SNOWFLOW_NOTES.md.

## Revert point

Last green: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8 plus
Step 3b commit d9bf293, gate PASSED Dec 20 2026 19:01 HKT.
Step 4a commit c0f3038 and Step 5 commit eb53fd1 become the new
revert base once their gates pass. Each Max diff lands as its own
commit and reverts alone to the prior green commit on any FAIL.
Exposure revert is a one-line restore to 0.105.
