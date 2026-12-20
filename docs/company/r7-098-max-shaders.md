# R7-098: Max shaders staging, revert plan

Role: revert planner. Scope: plan only. Zero source files edited.
Sources read first: SNOWFLOW_NOTES.md, PROGRESS.md,
docs/company/r6-orig-09.md, plus current src/shaders/lib/shading.wgsl,
src/shaders/sky.fragment.wgsl, src/shaders/post/tonemap.fragment.wgsl,
src/post/postChain.js, src/core/settings.js, src/render/sky.js,
src/character/character.js, src/shaders/char.fragment.wgsl,
src/shaders/snow.fragment.wgsl.

Gate state at writing: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome, 19:01 HKT Dec 20 2026. Evidence per
PROGRESS.md: sand dunes, golden ridges, hooded character, deep
footprint track, SANDWORM title, zero black scene. Hint text stays a
minor watch item. Step 4a stillsuit palette commit c0f3038, Step 5
wake commit eb53fd1, Step 6 spells recolour: all pushing, gates
pending. Max shaders stage behind those three gates. Stacking a Max
diff on an ungated step destroys revert isolation, since a bad frame
then has two candidate causes.

Exposure rule for this round: exposure stays frozen at 0.105 until
its own dedicated gate, ranked near the end below. R6-orig-09 put
exposure first as Diff A. This plan moves it later and splits it.

## Teach-back of original code

### Glints, shading.wgsl plus snow.fragment.wgsl
glintOctave hashes a world-space cell. 62 percent of cells hold one
jittered facet, tilt 0.10 to 0.36 off the normal, disc radius 0.17
cell. snowGlints runs two octaves: cell 0.052 m at sharpness 780,
cell 0.185 m at sharpness 1500 with weight 1.35. Each octave fades
as pixel footprint grows past its cell, which stops mid-distance
shimmer. Grazing gate: pow(1 - NdotV, mix(1.5, 5.0, grazeGate)).
Sun gate: smoothstep in from NdotL 0.02 to 0.35, then a 55 percent
cut by NdotL 0.95. Call site snow.fragment.wgsl line 482 to 488 adds
sunRadiance times g times shadow times 0.55, scaled down on ice.
World anchoring lets TAA integrate each glint in place. Darker sand
raises glint contrast against the ground at equal energy, so the
snow-tuned values read stronger here. Both proposed moves pull
toward restraint.

### Sky, sky.fragment.wgsl plus sky.js
One equirect LUT feeds skybox, ambient, reflections and aerial
inscatter. The fragment shader marches the far ridge in a thin
horizon band, adds solar disc plus aureole, then cirrus: 4-octave
fbmd on a high plane, wind stretched by cp.x *= 0.28, faded at
horizon and zenith, mixed at cloud * 0.62 on line 198. Step 2 set
cloudAmount 0.35 at sky.js line 357 and warmed cloudCol to
vec3f(0.66, 0.58, 0.48). Dust staging reuses this cirrus path at
lower, thinner values. A true horizon dust band needs new logic,
new identifiers and its own later step. This plan keeps values only.

### Post, tonemap.fragment.wgsl plus postChain.js
Composite order: radial smear, shafts in scene radiance, exposure
multiply line 177, bloom add lines 182 to 187, contrast about the
0.18 pivot in linear line 200, AgX with agxLook(v, 1.14), vignette
0.22 hardcoded in postChain.js, sRGB encode, grain last. Defaults,
settings.js lines 96 to 100: exposure 0.105, contrast 1.14,
bloomStrength 0.22, grainStrength 0.022, sharpenStrength 0.55.
Bloom threshold sits in exposed units: postChain.js lines 393 to
404 set th 3.0, knee 1.4. Exposure lifts every exposed value toward
that knee, so exposure, contrast and bloom form one coupled chain.
Each link gets its own gate below, in chain order.

### Scarf transmission, char.fragment.wgsl plus character.js
Lines 232 to 237: backScatter(N, L, V, 0.4, 4.0, 1.0) times albedo,
sun, slot transmission and sssStrength, softened by shadow mix
0.35 to 1.0. PARAMS slot 5, character.js line 85, reads
[0.25, 0.60, 0.12, 1.00] as sheen, anisotropy, transmission, weave.
The PARAMS comment warns that generous transmission desaturates the
garment until albedo stops mattering. Step 4a changes suit albedo
in this same file, so this diff waits for the Step 4a gate and a
fresh look at backlit cloth colour.

### Worm skin
Clean tree holds zero worm files. Contract from char material plus
r6-orig-09: one custom WGSL material, slot id in aux.x, baked
occlusion in aux.y, wrapped diffuse, back-scatter transmission,
Charlie sheen, envBRDFApprox with roughness-mip sky LUT tap, shared
shadow lookup, shared aerial perspective last. Skin lands with the
worm geometry step, with depth and prepass draws decided then.

## Ranked diffs in gate order, with cost and watch items

Every diff: numeric literals only, zero new identifiers, own commit,
own push, own Anthony Chrome screenshot gate, ultra preset, same
viewpoint as the Step 2b plus Step 3 passing frame where possible.
Cost figures are structure estimates from r6-orig-09 and r5x-b10.
VM holds no WebGPU adapter. Confirm GPU ms on Anthony Chrome.

### Gate M1, sand glints, src/core/settings.js
- Line 47: glintIntensity: 0.55 to glintIntensity: 0.40
- Line 48: glintGrazing: 0.72 to glintGrazing: 0.80
Cost: near zero. Same two hash octaves, same taps. Tighter grazing
gate exits earlier through the gate <= 0.001 early-out.
Watch: sparkle across the slope toward sun, sparse looking down,
zero shimmer carpet mid-distance, footprint track stays readable,
glints stay clear of the golden ridge crests from the passing frame.
Revert: single commit revert restores 0.55 and 0.72. Zero other
system reads these two values.

### Gate M2, sky dust amount, src/render/sky.js
- Line 357: m.setFloat("cloudAmount", 0.35) to
  m.setFloat("cloudAmount", 0.28)
Cost: near zero. Same 4-octave fbmd on sky pixels only.
Watch: horizon warmth holds, zenith stays clean, ridge feet melt
into haze, sky gradient keeps the desert read from Step 2b.
Revert: single commit revert restores 0.35. Split from M3 on
purpose: r6-orig-09 bundled both sky knobs, and a bundled gate
cannot say which knob caused a flat or dirty sky.

### Gate M3, sky dust mix, src/shaders/sky.fragment.wgsl
- Line 198: cloud * 0.62 to cloud * 0.45
Cost: near zero. One scalar in an existing mix.
Watch: cirrus reads as thin dust, solar aureole keeps its glow,
cloud colour stays warm against the deep blue upper sky watch item.
Revert: single commit revert restores 0.62. Shader recompile rides
the existing sky material warmUp gate in main.js line 184.

### Gate M4, scarf transmission, src/character/character.js
- Line 85 slot 5: [0.25, 0.60, 0.12, 1.00] to
  [0.25, 0.60, 0.22, 1.00]
Precondition: Step 4a stillsuit gate passed, since Step 4a edits
albedo in this file and transmission multiplies that albedo.
Cost: near zero. Term already runs per character pixel.
Watch: backlit scarf edge glows warm, robe silhouette holds, cloth
colour keeps saturation per the PARAMS warning, hood read from the
passing frame survives.
Revert: single commit revert restores 0.12.

### Gate M5, exposure alone, src/core/settings.js
- Line 96: exposure: 0.105 to exposure: 0.14
This is the dedicated exposure gate. Sun azimuth 118, elevation
13.0, intensity 4.2 stay frozen. Contrast 1.14 and bloomStrength
0.22 stay frozen through this gate so the frame delta has one cause.
Cost: near zero. One scalar multiply, same nine post passes.
Watch: lit sand holds crest detail with zero flat white shoulder,
shadowed faces keep warm hue, sky keeps gradient, bloom halo around
sun and glints stays soft, track contrast survives. Judge bloom
veil here, fix it at M7 only.
Revert: single commit revert restores 0.105, the value every prior
passing gate used. This is the safest revert in the chain.

### Gate M6, contrast alone, src/core/settings.js
- Line 97: contrast: 1.14 to contrast: 1.12
Precondition: M5 passed. R6-orig-09 bundled this with exposure.
Split here so a washed or crushed frame names its own cause.
Cost: near zero. One pow about the 0.18 pivot, already running.
Watch: dune modelling keeps depth, shadow detail opens slightly,
AgX saturation restore at 1.14 in shader stays untouched.
Revert: single commit revert restores 1.14.

### Gate M7, bloom verdict, src/core/settings.js, conditional
- Only if M5 or M6 frames show a milky veil: line 98
  bloomStrength: 0.22 to bloomStrength: 0.18
- Clean M5 and M6 frames close M7 with zero diff.
Cost: near zero. Same bloom chain, lower composite weight.
Watch: sun disc and glint halos stay present, lit sand field stays
clear of uniform glow, shafts keep separation from bloom.
Revert: single commit revert restores 0.22.

### Gate M8, worm skin, verdict only in this round
Zero diff now. Build waits for worm geometry. When built: custom
WGSL, warmUp whenReady from day one, depth plus prepass draws
decided with geometry, one sky tap plus shadow taps per worm pixel.
Cost: coverage bound. Small screen share at distance, large share
in a close breach shot.
Revert: geometry and skin land in separable commits, skin reverts
alone, geometry stays.

## Risks

- NaN dt: title or pause frames feeding dt 0 poison damp and
  division, then camera roll, then every vertex, per
  SNOWFLOW_NOTES.md root cause 1. NaN guard commit 4ebf2bc already
  clamps the one dt division. M1 to M7 carry zero dt contact. Any
  black frame during a Max gate points first at loop changes in
  Steps 4a to 6, so those gates must pass before M1 starts.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common stay banned as identifiers. M1 to M7 add zero
  identifiers. M3 edits one literal inside existing WGSL. Compile
  risk stays near zero across the whole chain.
- warmUp: main.js lines 173 to 189 gate terrain, figure, spray,
  wake, spells, sky, depth pass and every post pass behind
  whenReady. M3 rides the sky gate. M8 worm material joins this
  list at build time, with failure surfacing during loading.
- Stock materials: scene holds zero stock lights. Worm and any new
  prop use custom WGSL on the shared sky and shadow path. A stock
  StandardMaterial compiles inside render frames and lights wrong.
- Uniform wiring: M1 to M7 reuse existing uniforms with existing JS
  setters. Any later new uniform needs a JS list entry plus an
  onApply setter, names matching WGSL exactly.
- Coupled post chain: exposure moves bloom input and contrast
  pivot behaviour together. M5, M6, M7 split the chain so each
  screenshot delta has one author and one revert.
- Glint glitter: loosening either glint knob multiplies fast on
  dark sand. M1 tightens both knobs in one diff since both moves
  share one direction, restraint, and one revert restores both.
- Screenshot confounds: viewpoint, sun-facing angle and ride state
  change glint and scarf reads. Hold viewpoint and ultra preset
  fixed across M1 to M7, record GPU ms median and p99 per gate.

## Screenshot gate criteria, every Max diff

Player POV in Anthony Chrome. Build success and HUD state prove
nothing on their own.
1. Scene renders: dunes, golden ridges, sky, hooded character,
   shadows, footprint track all visible, zero black canvas.
2. The one system under gate matches its watch list above.
3. Prior passing elements hold: title and hint readable, track
   deep and clear, ridge colour warm, hood silhouette intact.
4. Click plus W ride: character advances, track forms, camera
   follows, HUD live.
5. Overlay GPU ms recorded, median and p99, same viewpoint.
Fail on any line: revert that one commit, re-shoot the prior green
frame, stop the chain until the cause is named.

## Revert point

Last proven green: Step 2b commit cbfb94a plus Step 3 commit
86ed9a8 and Step 3b commit d9bf293, gate PASSED 19:01 HKT.
Pending gates ahead of Max: Step 4a c0f3038, Step 5 eb53fd1,
Step 6 spells. Each Max diff commits alone on top of the latest
passed gate. Revert means git revert of that single Max commit,
then a confirmation screenshot of the restored frame. Chain order
M1 to M8 keeps every revert independent: no diff depends on a
later diff, and M5 exposure revert restores the exact brightness
every earlier gate passed at.
