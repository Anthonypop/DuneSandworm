# R6 Orig-19: Max shaders preparation

Scope: prep only. Zero source edits in this note. Sources: SNOWFLOW_NOTES.md,
PROGRESS.md, r5x-b02, r5x-b03, r5x-b04, r5x-b05, r5x-b09, r5x-b10, plus
original code in ~/workspace/snowflow-reference/src. Clean tree today holds
Step 2 palette values. Step 2 gate still waits on a parent screenshot, so
every diff below queues behind that gate.

## Teach-back: original code

Sand glints. lib/shading.wgsl lines 108 to 201 hold snowGlints. Two world
hash octaves use cells 0.052 m and 0.185 m, 62 percent occupancy, facet tilt
0.10 to 0.36, lobe powers 780 and 1500. A grazing gate with exponent from
glintGrazing 0.72 keeps sparkle strong across the surface and weak looking
down. A sun gate fades sparkle at high sun. Footprint fades kill each octave
before cells alias. snow.fragment.wgsl lines 478 to 488 add the result as raw
sun radiance times shadow, scale 0.55, before occlusion and aerial haze.
Wake, water and crystal call the same function, so one shared constant
retunes four surfaces at once. TAA and Karis bloom exist partly to hold this
field steady.

Sky dust. Original sky has zero dust system. lib/atmosphere.wgsl bakes a
Nishita integral into an equirect LUT plus SH. Skybox, ambient, reflections
and aerial inscatter all read that LUT. sky.fragment.wgsl adds ridge haze
and cirrus bands. Step 2 already warmed the grazing horizon tint, ridge
colours and cloud colour, and cut cloudAmount 0.55 to 0.35 in
src/render/sky.js. Cheap dust therefore means tuning fogDensity, currently
0.0072 in src/core/settings.js line 29, plus aerialStrength 1.0. A second
bake layer stays parked. r5x-b02 shows that route needs a matching CPU tau
change in the same commit, or sun beam and sky disagree on extinction.

Post grade. post/tonemap.fragment.wgsl order: speed smear, shafts in scene
radiance, exposure multiply, bloom add, contrast near pivot 0.18, AgX curve,
vignette, sRGB encode, grain last. Settings hold exposure 0.105, contrast
1.14, bloomStrength 0.22, grainStrength 0.022. Exposure 0.105 was measured
for snow near 12 linear. Sand albedo 0.62, 0.42, 0.24 reflects far less, so
the frame likely reads dim after Step 2. r5x-b03 proposes exposure 0.14 as
its own step. Bloom threshold units need care: bloomDown thresholds raw
scene radiance near 3.0, and lit sand can cross that line and veil.

Worm skin. Clean tree has zero worm shader today. The template is
char.fragment.wgsl: wrapped diffuse, backScatter transmission, anisotropic
GGX, Charlie sheen, SH ambient plus ground bounce, sky LUT reflection, spell
lights, aerial haze last. r5x-b04 verdict: copy that skeleton, keep plain
GGX for hide plates, skip Charlie sheen and weave anisotropy, add envBRDF
sky specular and spellLightingSurface, fade micro detail by pixel footprint.
One mesh, slot in aux.x, baked occlusion in aux.y, identity mesh matrix.

Scarf translucency. Cloth panels and body share char.fragment.wgsl.
Transmission already exists at lines 232 to 237: backScatter(N, L, V, 0.4,
4.0, 1.0) times slot transmit times sssStrength times shadow mix 0.35 to
1.0. Slot 5 trim and scarf carry transmit 0.12 in character.js PARAMS line
85. Raising that one number is the whole first scarf step. Extra vertex AO
lifts and emissive rims from the old build stay out. r5x-b05 shows stacked
backlit terms multiply and glow inside shadow.

## Cost per feature

Estimates from r5x-b10 code structure at 1080p ultra. VM has zero WebGPU
adapter, so treat shares as ranking only. Confirm on Anthony Chrome overlay
GPU ms after each step.

| Feature | Coverage | Added taps | Est. share | Tier rule |
| --- | --- | --- | --- | --- |
| Sand glints, value tune | Terrain pixels, gated | 0 new | Inside terrain 28 to 40 | Keep at every tier, TAA holds it |
| Sky dust via fog values | Every beauty pixel | 0 new | Inside aerial term | Keep, values only |
| Sky dust via bake layer | LUT bake only | 0 per frame | Near 0 per frame | Parked, CPU tau risk |
| Post grade, values only | Full screen composite | 0 new | Inside composite 3 to 5 | Keep, light identity |
| Worm skin, one mesh | Body pixels plus 2 cascades plus prepass | Shadow 20, sky 1 | 1 to 3, camera dependent | Keep, detail fades at low |
| Scarf transmit raise | Cloth pixels | 0 new | Inside character 1 to 3 | Keep |
| Fur shells, if reused | Hood and cuffs, 40 shells | Alpha test overdraw | Spike risk close up | Cut first at low tier |

Post chain total runs 15 to 25 share. Terrain beauty runs 28 to 40. Any new
full screen pass costs more than every value tune in this note combined.
Rule: values first, shared functions second, new passes last.

## Exact proposed small diff, first in queue

Wait for Step 2 gate pass. Then one commit, one file, one number:

File: src/core/settings.js, line 47 area, snow settings block.
Old: `glintIntensity: 0.55,`
New: `glintIntensity: 0.35,`

Reason: sand albedo fell from 0.855 to 0.62 red, so glint radiance now sits
against a darker field and reads stronger at equal intensity. 0.35 keeps
sparkle visible across a crest and cuts glitter risk looking down. Zero new
identifiers, zero uniform changes, zero logic change. Shared callers wake,
water and crystal scale down with terrain. Judge all four in the gate shot
set. If wake sparkle dies, revert and move the dial into the terrain call
site scale 0.55 at snow.fragment.wgsl line 487 instead, as its own commit.

Queue after that, each own commit and gate: exposure 0.105 to 0.14 in
settings.js; fogDensity 0.0072 to 0.0088 for dust; slot 5 transmit 0.12 to
0.30 in character.js line 85; worm skin as a new custom WGSL material copied
from char.fragment.wgsl structure. Post warm grade uniform work waits until
exposure settles, per r5x-b03.

## Risks

NaN dt: shader value tunes add zero dt paths. Worm and scarf animation code
must clamp dt above zero before any damp or divide. SNOWFLOW_NOTES records
dt 0 feeding acceleration division, NaN lean, NaN camera roll, black canvas
with live HUD. Keep title and loading frames out of movement maths.

Reserved WGSL words: patch, filter, pass, sample, type, match, move, final
and common stay banned as identifiers. The old sand shader died on a
variable named patch and warmUp rejected. New worm code uses names like
plateMask, dustAmt, skinSlot. Check every new identifier against the list
before commit.

Stock materials: zero Babylon StandardMaterial for worm, scarf extras or
props. Scene has zero stock lights. Custom WGSL ShaderMaterial only, same
pattern as character body, cloth and fur.

warmUp: every new material gets a whenReady gate behind the loading screen,
following main.js lines 173 to 190: terrain, figure, spray, wake, spells,
sky, depthPass, then each post pass. Worm material joins that list with its
mesh argument. Depth and prepass variants get gates too. A material
compiling inside a render frame counts as a defect.

Uniform contract: every new uniform needs a WGSL declaration, a JS uniform
list entry and an onApply setter, all three in one commit. Value tunes above
touch zero uniforms, which is why they go first.

Shared function blast radius: snowGlints, backScatter, applyAerial and
sunShadow serve many surfaces. Constants inside them retune the whole
scene. Prefer settings values and call site scales.

## Screenshot gate criteria

Player POV in Anthony Chrome, same viewpoint before and after, four shots:
looking across a crest toward sun, looking down at sand near feet, rider and
scarf side view, far ridge and horizon. Pass needs all of: terrain visible
with warm sand colour, sparse glints across the crest, matte sand looking
down, zero glitter carpet at mid distance, sky horizon warm with ridge
silhouette intact, character readable against sand, HUD live, zero black
canvas, zero compile errors in console. Riding shot with W held for three
seconds shows track plus camera follow. Record overlay GPU ms median beside
each shot. Any fail means revert first, discuss second.

## Revert point

Step 1 green: commit 25e6800. Step 2 palette: commit
538e17a703ab8973c19e855560089c2146c9404b, gate pending. Revert target for
the glint diff is the Step 2 commit once its gate passes. Until then, revert
target stays 25e6800.
