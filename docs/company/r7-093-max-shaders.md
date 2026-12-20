# R7-093 Max shaders staging: NaN guard audit

Scope: audit and staging plan only. Zero source files edited.
Gate state read from PROGRESS.md: Step 2b palette trim plus Step 3 UI
reskin PASSED in Anthony Chrome, sand dunes, golden ridges, hooded
character, footprint track, zero black scene. Step 4a stillsuit palette
pushing now, gate pending. Step 5 wake and Step 6 spells also pushing
per PROGRESS.md, gates pending. Max shaders land after those gates so
each screenshot carries one changed system. Exposure stays frozen at
0.105 until its own gate, ranked last below.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, docs/company/r6-orig-09.md,
plus current src/shaders/lib/shading.wgsl, src/shaders/sky.fragment.wgsl,
src/shaders/post/tonemap.fragment.wgsl, src/core/settings.js,
src/character/controller.js, src/core/camera.js, src/main.js.

## Teach-back of original code

### Glints, lib/shading.wgsl lines 108 to 201
glintOctave hashes a world-space cell. 62 percent of cells hold one
jittered facet, tilt 0.10 to 0.36 off the normal, disc radius 0.17
cell. snowGlints runs two octaves, cell 0.052 m at sharpness 780 and
cell 0.185 m at sharpness 1500, each faded as pixel footprint grows
past the cell. Grazing gate pow(1.0 - NdotV, mix(1.5, 5.0, grazeGate))
keeps sparkle across the surface and matte looking down. Sun gate
fades sparkle in from NdotL 0.02 and cuts 55 percent by NdotL 0.95.
Call site snow.fragment.wgsl lines 482 to 488 adds sun radiance times
shadow, scaled 0.55, before occlusion and aerial perspective. The
same two settings values also feed crystal, wake and water glints:
crystals.js lines 296 to 297, surfWake.js lines 640 to 641,
waterBody.js lines 305 to 306, terrain.js lines 309 to 310. One
settings diff therefore moves four materials at once. Gate shots must
frame terrain plus wake plus a spell surface together.
Current values verified in tree: glintIntensity 0.55 line 47,
glintGrazing 0.72 line 48. Grazing exponent today: 1.5 + 3.5 * 0.72
equals 4.02. Proposed 0.80 gives 4.30.

### Sky dust, sky.fragment.wgsl lines 135 to 205
One equirect sky LUT read, far ridge march inside dir.y band -0.050
to 0.230, solar disc plus aureole, then cirrus. Cirrus projects onto
a high plane with planeY = 1.0 / max(0.06, dir.y), wind stretched,
4-octave fbmd, horizon and zenith fades, mixed at cloud * 0.62
line 198. cloudAmount is a hard-coded 0.35 setter in
src/render/sky.js line 357. Step 2 already warmed cloud colour
vec3f(0.66, 0.58, 0.48). Dust staging reuses this cirrus path with
thinner values. A true horizon dust band adds new logic and waits
for a later step with its own review.

### Post, post/tonemap.fragment.wgsl lines 150 to 245
Order: radial smear, shafts in scene radiance, exposure multiply
line 177, bloom add, speed strands, contrast about the 0.18 pivot
line 200, AgX with agxLook(v, 1.14), vignette, sRGB encode, grain
last. Defaults settings lines 96 to 99: exposure 0.105, contrast
1.14, bloomStrength 0.22, grainStrength 0.022. Bloom prefilter
thresholds in exposed units, knee fixed at 1.0, per postChain.js
lines 393 to 397. Exposure moves therefore shift bloom reach in the
same frame. Exposure gets a solo gate. Contrast gets its own earlier
gate so the exposure shot reads clean.

### Scarf transmission, char.fragment.wgsl lines 232 to 237
backScatter(N, L, V, 0.4, 4.0, 1.0) times albedo, sun, slot
transmission and sssStrength. Slot 5 PARAMS row in
src/character/character.js line 85 reads [0.25, 0.60, 0.12, 1.00],
third value is transmission 0.12. Step 4a edits this same file for
stillsuit palette. Scarf diff waits for the Step 4a gate, else one
screenshot carries two character changes.

### Worm skin
Zero worm files exist in tree today. Contract from r6-orig-09 stands:
one custom WGSL material copying the char contract, slot id aux.x,
baked occlusion aux.y, wrapped diffuse, back-scatter, Charlie sheen,
envBRDFApprox with roughness-mip sky tap, shared shadow lookup,
shared aerial perspective last, warmUp whenReady from day one.
Build waits for worm geometry step. Review verdict only here.

## NaN guard audit, the core of this slice

### dt path, verified in current tree
main.js lines 209 to 212: dtMs capped at 100, dt equals 0 under
freezeTime, else dtMs / 1000. No lower bound at source.
controller.js line 117 carries the landed guard:
h = Math.min(Math.max(dt, 1/240), 1/30). Acceleration division at
lines 144 to 145 divides by h, so dt 0 now steps at 1/240 and lean,
carve and camera roll stay finite. This closes the black-scene root
cause 1 from SNOWFLOW_NOTES.md for the dt 0 case.
Residual hole: Math.max(NaN, 1/240) returns NaN in JS, and
Math.min(NaN, 1/30) returns NaN. A NaN dt still poisons h, then
acceleration, lean, carve, roll, view matrix, every vertex. dt today
comes from performance.now deltas, finite in practice. Any future
title gate, pause gate or started flag feeding computed dt reopens
the hole. Watch item W1 below.
Side effect: freezeTime dt 0 still steps the controller at 1/240, so
the character creeps during freeze while camera, post and spells see
dt 0. Harmless for staging. Recorded so nobody chases it as a Max bug.
Other dt consumers checked: camera expDamp line 235 safe at dt 0
(exp(0) equals 1), springDamp lines 244 to 259 multiplies by h with
h capped at 1/45, safe at 0, postChain update line 358 adds dt to
time, focus damp line 363 clamps with Math.min(1, dt * 4.0). Grep
for division by dt across src returns only controller lines 144 to
145, already guarded. Shader numeric diffs below carry zero dt.

### WGSL pow and division sites in shading, sky, post
WGSL pow(x, y) is undefined for x below 0, a classic NaN source.
Site by site:
- shading line 176 graze pow: NdotV clamped 0 to 1 line 175, base
  0 to 1, exponent 4.02 today, 4.30 proposed. Safe.
- shading line 144 glint pow(nh, sharpness): nh clamped 0 to 1
  line 143. Safe. Disc division line 133 divides by cell * 0.17,
  cell constants 0.052 and 0.185. Safe.
- shading line 69 backScatter pow: dot clamped 0 to 1. Safe.
  normalize(L + N * distortion) line 68: unit L plus 0.28 to 0.4
  scaled N can never sum to zero. Safe.
- shading lines 38 and 43 fresnelSchlick pow(1.0 - u, 5.0): callers
  pass clamped cosines, char line 253 VdotH clamped 0 to 1. A caller
  passing u above 1 gives a negative base and undefined pow. Frozen
  original code, zero proposed diff touches it. Watch item W2.
- shading line 167 normalize(V + L): exact V equals -L gives a zero
  vector and NaN H, then NaN glints for that pixel. Measure-zero
  alignment, original code, sun elevation 13 degrees keeps V + L
  away from zero in normal play. Watch item W3.
- shading lines 26 and 34 GGX divisions: denominators floored with
  max(1e-7, ...). Safe. wrapDiffuse line 53 divides by (1 + w)
  squared, w 0.15 to 0.62 at call sites. Safe.
- sky line 182 planeY division floored at max(0.06, dir.y), plus
  dir.y above 0 gate line 179. Safe at proposed cloudAmount 0.28,
  still above the 0.001 branch gate.
- sky lines 168 to 172 and 196: sqrt and pow bases floored with
  max(0.0, ...). Safe. Line 117 pow(t, aerialStrength): t is aerial
  transmittance, 0 to 1 by construction. Safe while fog values hold.
- tonemap line 200 contrast pow base floored max(c / 0.18, 1e-5).
  Line 108 sRGB pow base floored max(c, 0). Line 213 AgX out pow
  base floored max(..., 0). agx() line 78 log2 floored max(v, 1e-10)
  and clamped to EV range. Safe for finite input.
- tonemap has zero NaN sanitiser. One NaN radiance pixel flows
  through max and clamp with implementation-defined results, then
  TAA history and bloom spread it across frames and neighbours.
  Symptom reads as a black or white speck that smears. Any Max gate
  shot showing a persistent speck means hunt the upstream material,
  starting with W2 and W3. Watch item W4.

### Verdict on numeric diffs
Every ranked diff below changes a finite literal inside a guarded
expression. Zero new identifiers, zero new divisions, zero new pow
bases, zero dt contact. NaN risk from the diffs themselves: nil.
Residual NaN risk lives in pre-existing holes W1 to W4, each frozen
until its own hardening diff with its own gate.

## Ranked exact diffs in gate order, with cost estimates

Cost basis from r6-orig-09 and r5x-b10 shares: 1080p ultra, terrain
beauty 28 to 40 percent of GPU frame, post 15 to 25 percent, shadow
cascades 8 to 14 percent. VM has no WebGPU adapter. Figures rank
diffs, Anthony Chrome overlay GPU ms confirms at each gate.

Gate 1, sand glints, src/core/settings.js, two numeric lines:
- Line 47: glintIntensity 0.55 to 0.40
- Line 48: glintGrazing 0.72 to 0.80
Rationale: sand albedo sits darker than snow, same glint energy reads
stronger, restraint first. Cost ~0: same two hash octaves, same taps
on terrain, crystal, wake, water. Tighter gate exits earlier at
gate <= 0.001 line 185, tiny saving possible. Watch: shared uniform
moves spell and wake sparkle in the same shot, frame all three.
Prerequisite: Step 5 and Step 6 gates passed, else wake and spell
recolours confound the read.

Gate 2, sky dust probe, two numeric lines, one commit:
- src/render/sky.js line 357: cloudAmount 0.35 to 0.28
- src/shaders/sky.fragment.wgsl line 198: cloud * 0.62 to cloud * 0.45
Combined cirrus weight drops from 0.217 to 0.126 of cloud colour.
Cost ~0: same 4-octave fbmd on sky pixels only, branch still taken.
Watch: horizon warmth after Step 2b trim, ridge feet haze line,
zenith cleanliness. Split into two commits if the shot reads muddy,
cloudAmount first.

Gate 3, scarf translucency, src/character/character.js one line:
- Line 85 slot 5: [0.25, 0.60, 0.12, 1.00] to [0.25, 0.60, 0.22, 1.00]
Cost ~0: transmission term already runs behind transmit > 0.001.
Prerequisite: Step 4a stillsuit gate passed. Watch: backlit trim
glow versus robe silhouette, sssStrength held at 1.0.

Gate 4, contrast solo probe, src/core/settings.js one line:
- Line 97: contrast 1.14 to 1.12
Exposure held 0.105, bloomStrength held 0.22, grainStrength held
0.022. Cost ~0: same 9 post passes, scalar change. Purpose: isolate
contrast before exposure moves, so Gate 5 has one variable. Watch:
shadow hue warmth, crest detail, AgX shoulder rolloff.

Gate 5, exposure solo gate, src/core/settings.js one line:
- Line 96: exposure 0.105 to 0.14
Contrast held at Gate 4 result, bloomStrength held 0.22 for this
shot. Cost ~0 GPU. Visual cost risk: exposed values lift into the
bloom knee at 1.0, glints and sun disc halo grow. Judge bloom in
this shot, then a follow-up bloomStrength diff only if halo reads
hot, candidate 0.22 to 0.18, own gate. Sun azimuth 118, elevation
13.0, intensity 4.2 stay frozen through every Max gate.

Gate 6, worm skin: review verdict only, build with worm geometry.
Cost coverage bound: one sky tap plus shadow taps per worm pixel,
small share at distance, large share in close breach framing, plus
depth and prepass draws if it casts. Custom WGSL only.

Optional hardening diff H, own gate, any time before worm work:
- controller.js line 117: guard finite dt, h falls back to 1/60
  when dt is NaN or infinite, clamp range unchanged otherwise.
Logic change, so it rides alone with a title, pause and W-drive
screenshot set. Zero shader contact. Closes W1.

## Risks

- NaN: diffs add zero NaN sources, audit above. Residual holes W1
  NaN dt bypassing Math.max, W2 fresnel pow negative base from an
  unclamped caller, W3 normalize(V + L) at exact opposition, W4
  tonemap passing NaN into TAA and bloom. Each stays frozen until
  its own diff. A black scene or smeared speck at any Max gate means
  revert that diff first, then hunt W1 to W4 in order.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common, varying outside Babylon dialect stay banned
  as identifiers. Gates 1 to 5 add zero identifiers. Gate 2 edits a
  literal inside sky.fragment.wgsl, compile risk near zero, warmUp
  still proves it at boot.
- warmUp: main.js lines 173 to 189 gate terrain, figure, spray,
  wake, spells, sky material, depth pass and every post pass behind
  loading. Gates 1 to 5 reuse warmed materials. Worm skin and any
  new material join that list with whenReady before first render.
  Compile failure must surface during loading, per SNOWFLOW_NOTES.md
  black-scene cause 2.
- Stock materials: scene holds zero stock lights. Gates 1 to 5 add
  zero materials. Worm, props and dust band use custom WGSL on the
  shared sky and shadow path, per black-scene cause 3.
- Uniform wiring: Gates 1 to 5 reuse wired uniforms, setters verified
  above. Any later new uniform needs JS list entry plus onApply
  setter, names matching WGSL exactly.
- Glitter: loosening glint gates multiplies sparkle fast. Gate 1
  moves both knobs toward restraint. Reversing direction needs a
  fresh gate, never a silent slider commit.
- Confounding: Step 4a, 5 and 6 gates pending. Max gates queue
  behind them in the order ranked. One system per screenshot.

## Screenshot gate criteria

Player POV in Anthony Chrome, ultra preset, same viewpoint per gate,
overlay GPU ms median and p99 recorded per gate.
1. Scene renders whole: dunes, golden ridges, sky gradient, hooded
   character, shadows, zero black frame, zero smeared speck (W4).
2. Gate 1: glints sparkle looking across the slope, sparse looking
   down, zero shimmer carpet mid-distance, wake and spell sparkle
   read as sand and spice glints at the same restraint level.
3. Gate 2: horizon dusty and warm, ridge feet melt into haze,
   zenith clean, cirrus reads as thin dust streaks.
4. Gate 3: backlit scarf and trim edge glow warm, robe silhouette
   and stillsuit palette from Step 4a hold.
5. Gate 4: shadow faces keep warm hue, crest detail holds, sky
   gradient smooth.
6. Gate 5: lit sand holds crest detail clear of the AgX shoulder,
   bloom halo soft around sun and glints, footprint track readable.
7. Every gate: click, W downhill, deep footprint track forms,
   camera follows, HUD live, title and pause frames leave the scene
   finite on resume.

## Revert point

Last green: Step 2b plus Step 3 gate PASSED, commits cbfb94a and
86ed9a8 per PROGRESS.md, with 3b d9bf293 in the same gate set.
Each Max gate commits alone and reverts alone to the prior green on
any break. Exposure revert is one line back to 0.105. Local tree
shows uncommitted Step 4a to 6 work, so parent confirms the green
hash at push time before Gate 1 lands.
