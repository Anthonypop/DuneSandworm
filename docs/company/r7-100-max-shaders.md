# R7-100: Max shaders staging, plain words for Anthony

Scope: staging plan only. Zero source files edited in this slice.
Gate state from PROGRESS.md: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome at 19:01 HKT on Dec 20, 2026. Sand dunes,
golden ridges, hooded character, deep footprint track, no black scene.
Step 4a stillsuit palette is pushing now. Step 5 wake and Step 6 spells
follow. Max shaders stay last, after those gates pass.
Exposure stays frozen at 0.105 until exposure gets its own solo gate.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, docs/company/r6-orig-09.md,
plus current code in src/shaders/lib/shading.wgsl,
src/shaders/lib/atmosphere.wgsl, src/shaders/sky.fragment.wgsl,
src/shaders/post/tonemap.fragment.wgsl, src/core/settings.js,
src/render/sky.js, src/character/character.js, src/main.js.

## Teach-back: what the original code does, in plain words

### 1. Sand glints: tiny mirrors glued to the ground
File: src/shaders/lib/shading.wgsl, glintOctave and snowGlints.
Picture the sand surface split into small squares fixed to the world.
62 percent of squares hold one tiny tilted mirror facet. Tilt runs
0.10 to 0.36 away from the surface direction. Two sizes run together:
cell 0.052 m at sharpness 780, and cell 0.185 m at sharpness 1500.
Each size fades out once a screen pixel grows larger than its cell.
That fade stops mid-distance shimmer. A grazing gate,
pow(1 - NdotV, mix(1.5, 5.0, grazeGate)), keeps sparkle strong when
you look across a slope and weak when you look straight down.
A sun gate fades sparkle in from NdotL 0.02 and cuts 55 percent by
NdotL 0.95. Call site: src/shaders/snow.fragment.wgsl lines 482 to
488 adds sun radiance times shadow, scaled 0.55, before occlusion
and aerial perspective. World anchoring lets TAA steady each glint.
Plain read: sand is darker than snow, so the same sparkle energy
reads louder on sand. Max tuning here means turning sparkle down
and tightening the grazing gate. Restraint wins.

### 2. Sky and dust: one baked sky picture feeds everything
Files: src/shaders/lib/atmosphere.wgsl, src/shaders/sky.fragment.wgsl,
src/render/sky.js.
The Nishita sky maths runs once at load and bakes into one equirect
LUT, a wide picture of the whole sky, plus SH irradiance for ambient
light. Skybox, ambient, reflections and aerial haze all read that
one LUT, per SNOWFLOW_NOTES.md system map. Sun azimuth 118,
elevation 13.0 and intensity 4.2 stay frozen until their own step.
The sky fragment shader then adds the solar disc, aureole, far ridge
inside a thin horizon band, and cirrus clouds. Cirrus uses 4-octave
fbmd noise on a high plane, wind stretched, faded at horizon and
zenith, mixed at cloud * 0.62 on line 198. Step 2 already set
cloudAmount 0.35 in src/render/sky.js line 357 and warmed cloud
colour to vec3f(0.66, 0.58, 0.48) on sky.fragment.wgsl line 197.
Plain read: dust staging reuses this cirrus path with thinner,
warmer values. A true horizon dust band needs new logic and waits
for its own later step, after the numeric probe proves the look.

### 3. Post grade: the camera film at the very end
File: src/shaders/post/tonemap.fragment.wgsl.
Order in code: radial smear, light shafts in scene radiance,
exposure multiply on line 177, bloom add on lines 182 to 187,
contrast about the 0.18 pivot in linear on line 200, AgX curve with
agxLook(v, 1.14) saturation restore on line 212, vignette, sRGB
encode, grain last on lines 232 to 236.
Defaults in src/core/settings.js lines 96 to 99: exposure 0.105,
contrast 1.14, bloomStrength 0.22, grainStrength 0.022.
The settings comment says exposure 0.105 was measured for sunlit
snow near linear 12. Sand reflects less, so the same exposure can
read dim. Bloom thresholding uses exposed units, so raising
exposure also pushes more pixels into the bloom knee. That coupling
is exactly why exposure gets a solo gate, with bloom held still.
Plain read: post values are cheap scalars. Judging them together
hides which knob caused a change. One knob per gate keeps blame
clear and revert trivial.

### 4. Scarf translucency: light shining through thin cloth
Files: src/shaders/char.fragment.wgsl lines 232 to 237,
src/character/character.js line 85.
backScatter(N, L, V, 0.4, 4.0, 1.0) measures light passing through
cloth toward the eye. It peaks when you look toward the sun through
a thin edge. The term multiplies albedo, sun, slot transmission and
sssStrength. Slot 5, trim and scarf, carries transmission 0.12 in
PARAMS on line 85: [0.25, 0.60, 0.12, 1.00], read as sheen,
anisotropy, transmission, weave depth. The PARAMS comment warns
that generous transmission desaturates cloth colour. Plain read:
one small lift can make a backlit scarf glow warm. A large lift
washes the stillsuit colour out. This diff waits until the Step 4a
stillsuit palette gate passes, so colour judgement stays clean.

### 5. Worm skin: a contract, zero code yet
Clean tree holds zero worm files today. Prep contract from
r6-orig-09.md and char.fragment.wgsl: one custom WGSL material,
slot id in aux.x, baked occlusion in aux.y, wrapped diffuse,
back-scatter transmission, Charlie sheen, envBRDFApprox with a
roughness-mip sky LUT tap, shared shadow lookup, shared aerial
perspective last. Ring plates, dust in grooves, wet throat and
tooth translucency ride on that skeleton. Skin lands only with the
worm geometry step, warmUp gate included from day one.

## Ranked exact numeric diffs, in gate order

Rules for every row: values only, zero new identifiers, zero logic
change, own commit, own push, own screenshot gate in Anthony Chrome,
ultra preset, same viewpoint each time. Exposure frozen at 0.105
through rows 1 to 4. Row 5 is the exposure solo gate.

| Rank | Diff | Exact change | Cost estimate | Watch item |
|---|---|---|---|---|
| 1 | Sand glints restraint | src/core/settings.js line 47: glintIntensity 0.55 to 0.40. Line 48: glintGrazing 0.72 to 0.80 | About zero added GPU cost. Same two hash octaves, same taps. Tighter gate exits earlier, per r6-orig-09.md | Glitter carpet in mid-distance. Sparkle while looking straight down. Track readability in the passed gate shot |
| 2a | Sky dust probe, amount | src/render/sky.js line 357: cloudAmount 0.35 to 0.28 | About zero. Same 4-octave fbmd, sky pixels only | Deep blue sky from Step 2 watch items. Horizon warmth. Ridge feet melting into haze |
| 2b | Sky dust probe, mix | src/shaders/sky.fragment.wgsl line 198: cloud * 0.62 to cloud * 0.45 | About zero. Same noise, smaller mix weight | Zenith staying clean. Cloud bands reading as dirt smears. Golden ridges keeping contrast against sky |
| 3 | Scarf translucency lift | src/character/character.js line 85 slot 5: [0.25, 0.60, 0.12, 1.00] to [0.25, 0.60, 0.22, 1.00] | About zero. Term already runs every frame. Scalar change only | Stillsuit colour washing out. Hood silhouette holding. Wait for Step 4a gate first |
| 4 | Contrast probe, exposure held | src/core/settings.js line 97: contrast 1.14 to 1.12. Exposure stays 0.105. Bloom stays 0.22 | About zero. Same post passes, one scalar | Shadowed faces going blue-grey teal again, the Step 2 watch item. Crest detail holding |
| 5 | Exposure solo gate | src/core/settings.js line 96: exposure 0.105 to 0.14. Contrast held at the row 4 result. Bloom held at 0.22 | About zero GPU cost. Highest visual risk in this list | Bloom halo swelling, since bloom knee uses exposed units. Lit sand blowing to flat white. Sky gradient flattening |
| 6 | Bloom follow-up, conditional | Only if row 5 gate shows halo too strong: src/core/settings.js line 98: bloomStrength 0.22 to 0.18 | About zero. Same bloom passes, smaller add | Sun and glint halo shrinking to a soft glow. Grain 0.022 stays untouched |
| 7 | Worm skin build | Review verdict only in this slice. Build waits for worm geometry step | Coverage bound. One sky tap plus shadow taps per worm pixel. Small screen share at distance, large share in a close breach shot. Depth and prepass draws add cost if it casts | Close breach frame time. Shadow acne on ring plates. Aerial perspective matching terrain |

Cost basis: r6-orig-09.md reference frame at 1080p ultra puts
terrain beauty at 28 to 40 percent of GPU frame, post chain at 15
to 25 percent, shadow cascades at 8 to 14 percent. Rows 1 to 6
change scalars inside passes that already run, so added cost rounds
to zero and ranking follows visual risk plus gate clarity. Balanced
preset already drops SSR and DoF and halves deform resolution,
per settings.js lines 221 to 224, so tier behaviour stays intact.
Confirm every estimate with overlay GPU ms in Anthony Chrome.
The VM holds no WebGPU adapter, so structure estimates rank the
work and the Chrome gate measures it.

## Risks

- NaN: title or pause frames feeding dt 0 poison damp and division,
  then camera roll, then every vertex. SNOWFLOW_NOTES.md ranks this
  as black scene cause 1. NaN guard commit 4ebf2bc clamps the only
  dt division. Rows 1 to 6 carry zero dt and zero new division.
  Keep the guard untouched during Max work.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common and varying outside Babylon dialect stay
  banned as identifiers. The patch variable already broke terrain
  compile once and warmUp rejected it. Rows 1 to 6 add zero
  identifiers, so compile risk stays near zero. Worm skin code
  gets a reserved-word scan before its first gate.
- warmUp: every new material gets a whenReady gate behind the
  loading screen, matching src/main.js lines 173 to 189, where
  terrain, figure, spray, wake, spells, sky, depth pass and post
  passes all warm up before play. A compile failure must surface
  at boot, during loading, with a named label.
- Stock materials: zero stock lights exist in this scene. Babylon
  StandardMaterial props caused black scene cause 3 in
  SNOWFLOW_NOTES.md. Worm and any new prop use custom WGSL with
  the shared sky and shadow path.
- Exposure and bloom coupling: row 5 lifts exposed values into
  the bloom knee. Judge glow at that gate before touching
  bloomStrength in row 6.
- Glint glitter: wider facet tilt or a softer gate turns sand into
  glitter. Row 1 moves both knobs toward restraint and leaves
  tilt 0.10 to 0.36 plus sharpness 780 and 1500 untouched.
- Uniform wiring: any later new uniform needs a JS list entry plus
  an onApply setter, names matching WGSL exactly, per
  SNOWFLOW_NOTES.md load-bearing values.
- Frozen values: sun azimuth 118, elevation 13.0, intensity 4.2,
  sky LUT and SH formats, ground bounce albedo input, deformation
  buffer format and boot DOM ids stay frozen through this staging.

## Screenshot gate criteria, per diff

Player POV in Anthony Chrome, ultra preset, same viewpoint, same
sun-facing slope each time. Record overlay GPU ms, median and p99.
1. Scene renders: sand dunes, golden ridges, sky, hooded character
   and shadows all visible. Zero black scene. HUD live.
2. Row 1 glints: sparkle looking across the slope, sparse sparkle
   looking down, zero shimmer carpet in the mid-distance.
3. Rows 2a and 2b dust: horizon reads dusty and warm, ridge feet
   melt into haze, zenith stays clean, sky keeps its gradient.
4. Row 3 scarf: backlit scarf edge glows warm, robe silhouette
   holds, stillsuit colour keeps saturation.
5. Row 4 contrast: lit sand holds crest detail, shadows keep warm
   hue, shadowed faces stay clear of blue-grey teal.
6. Row 5 exposure: whole frame lifts, crest detail survives, sky
   gradient survives, bloom stays a soft halo around sun and
   glints. Any flat white slope fails the gate.
7. Row 6 bloom, if used: halo shrinks, sun disc stays readable.
8. Ride downhill with W after every row: footprint track forms,
   camera follows, character stays centred. Hint text stays a
   minor watch item from the passed Step 2b plus Step 3 gate.
9. Build success alone never passes a gate. The player POV
   screenshot decides, per SNOWFLOW_NOTES.md safe diff rules.

## Revert point

Last green: Step 2b palette trim commit cbfb94a plus Step 3 UI
reskin commit 86ed9a8 and Step 3b commit d9bf293, screenshot gate
PASSED in Anthony Chrome at 19:01 HKT on Dec 20, 2026, per
PROGRESS.md. Step 4a commit c0f3038 is pushing with gate pending,
so Max rows start only after Step 4a, Step 5 and Step 6 gates pass
and set a newer green. Each Max row reverts alone to the prior
green commit on any break. Exposure row 5 reverts by restoring
exposure 0.105 on settings.js line 96, a one-line revert.

## Verdict in one breath

Max shaders here mean restraint tuning on a proven original, staged
as seven small gates with exposure held for its own solo judgement.
First move after Step 4a to 6 gates pass: row 1 glints, settings.js
lines 47 and 48, glintIntensity 0.55 to 0.40 and glintGrazing 0.72
to 0.80, then screenshot before touching sky values.
