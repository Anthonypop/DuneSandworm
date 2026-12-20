# R7-094 Max shaders staging: WGSL reserved-word audit

Scope: staging only. Zero source files edited. Gate state per task:
Step 2b palette trim plus Step 3 UI reskin PASSED in Anthony Chrome
(sand dunes, golden ridges, hooded character, footprint track, zero
black scene). Step 4a stillsuit palette is pushing now, so scarf work
queues behind its gate. Exposure stays frozen at 0.105 until its own
dedicated gate, which reorders the r6-orig-09 plan: its Diff A moves
from first place to last place.

## Teach-back of original code

### Sand glints: lib/shading.wgsl lines 108 to 201
`glintOctave` hashes a world-space cell. 62 percent of cells hold one
jittered facet, tilt 0.10 to 0.36 off the normal, disc radius 0.17
cell, sharpness passed in per octave. `snowGlints` runs cell 0.052 m
at sharpness 780 and cell 0.185 m at 1500 with weight 1.35, each faded
by pixel footprint. Grazing gate is
`pow(1 - NdotV, mix(1.5, 5.0, grazeGate))`. Sun gate fades in from
NdotL 0.02 and cuts 55 percent by NdotL 0.95. Call site
snow.fragment.wgsl lines 482 to 488 adds sun radiance times shadow
times glint, scaled 0.55, with ice damping `(1.0 - iceAmount * 0.6)`.
World anchoring lets TAA integrate each glint. Darker sand raises
glint contrast against the ground, so restraint wins.

### Sky dust via cirrus: sky.fragment.wgsl lines 179 to 198
Sky reads one equirect LUT, adds solar disc plus aureole, then cirrus:
4-octave `fbmd` on a high plane, wind stretched (`cp.x *= 0.28`),
faded at horizon and zenith, scaled by uniform `cloudAmount`, mixed
at `cloud * 0.62` on line 198. Cloud colour already warms toward
`sunColor * 1.35`. Step 2 set `cloudAmount` 0.35 in src/render/sky.js
line 357. A numeric probe reuses this path. A true horizon dust band
adds new logic plus new identifiers, so it waits for a later step and
must pass the reserved-word audit below before any code lands.

### Post grade: post/tonemap.fragment.wgsl lines 152 to 245
Order: radial smear, shafts in scene radiance, `c *= uniforms.exposure`
line 177, bloom add line 188, speed strands, contrast about the 0.18
pivot in linear line 200, AgX plus `agxLook(v, 1.14)` line 212,
vignette, sRGB encode, grain last. Defaults in src/core/settings.js
lines 96 to 100: exposure 0.105, contrast 1.14, bloomStrength 0.22,
grainStrength 0.022, sharpenStrength 0.55. Bloom prefilter applies the
same exposure before thresholding, knee fixed at 1.0 in exposed units.
Exposure, bloom and contrast form one coupled chain. Changing any one
alone shifts the reading of the other two, hence one value per gate.

### Scarf translucency: char.fragment.wgsl lines 232 to 237
`backScatter(N, L, V, 0.4, 4.0, 1.0)` times albedo, sun, slot
transmission and `sssStrength`, shadow mixed 0.35 to 1.0. Slot 5 in
PARAMS, src/character/character.js line 85, reads
`[0.25, 0.60, 0.12, 1.00]` with transmission 0.12. Step 4a touches
this same file, so this diff waits for the 4a gate to pass.

### Worm skin contract, build deferred
Clean tree holds zero worm files. Contract from char.fragment.wgsl
plus r6-orig-09: custom WGSL material, slot id in `aux.x`, baked
occlusion in `aux.y`, wrapped diffuse, back-scatter, Charlie sheen,
`envBRDFApprox` sky LUT tap, shared shadow lookup, aerial perspective
last. Identifier plan for that build sits in the audit section.

## Reserved-word audit, run this round

Method: scanned every declaration (`let`, `var`, `const`, `fn`,
`uniform`) and every function parameter across src/shaders/**/*.wgsl,
914 distinct declaration identifiers, checked against the
SNOWFLOW_NOTES banned list plus the wider WGSL reserved list
(abstract, active, alignas, asm, async, await, cast, class, enum,
extern, goto, impl, import, interface, macro, module, namespace, new,
null, operator, package, private, protected, public, ref, register,
self, shared, sizeof, static, super, template, this, trait, try,
typedef, typeof, union, unsafe, using, virtual, volatile, yield and
peers).

Result: zero banned declarations. Zero banned parameters. Every
whole-word hit for patch, filter, pass, sample, match, move, final,
common sits inside a comment. The original warning survives at
lib/terrain.wgsl line 219: the identifier is `scour`, with a comment
naming `patch` as reserved. That comment is the load-bearing lesson
from the black scene root cause 2.

Watch items for future Max code, with safe names ready:
- `patch` -> `scourMask` or `dustMask`
- `filter` -> `kernel` or `tapWeights`
- `pass` -> `stage` or `stageKind`
- `sample` -> `tap` or `tapValue`
- `type` -> `slotKind`
- `match` -> `blendAmt`
- `move` -> `drift`
- `final` -> `outCol`
- `common` -> `sharedTerm` (shared alone is also reserved)
- `varying` stays out outside Babylon dialect
- `exposure` as a local name already exists legally
  (snow.fragment.wgsl line 208, terrain.wgsl parameter). Keep it
  scoped. A new uniform named exposure in a terrain shader would
  collide in reading and in JS wiring, so name any new one
  `windExposure` or similar.
- Babylon dialect words (`uniforms.`, `fragmentOutputs`,
  `FragmentInputs`) come from the registry prelude. New code copies
  that shape exactly and adds zero new dialect.

Pre-commit audit command for every Max diff that adds identifiers:
grep declaration lines for the banned list, expect zero hits outside
comments, then confirm warmUp covers the material.

## Ranked exact diffs in gate order

Each diff: own commit, own push, own Anthony Chrome screenshot gate,
ultra preset, same viewpoint. Values only, zero new identifiers,
zero logic change, until Diff F.

Diff 1, sand glints, src/core/settings.js:
- line 47: `glintIntensity: 0.55` -> `glintIntensity: 0.40`
- line 48: `glintGrazing: 0.72` -> `glintGrazing: 0.80`
Cost estimate: ~0 GPU. Same two hash octaves, same taps. Tighter
graze gate exits earlier through `gate <= 0.001` on more pixels.
Watch: glitter carpet mid-distance, sparkle while looking down,
TAA shimmer on a slow pan.

Diff 2, sky dust probe, two files:
- src/render/sky.js line 357: `cloudAmount` 0.35 -> 0.28
- src/shaders/sky.fragment.wgsl line 198: `cloud * 0.62` ->
  `cloud * 0.45`
Cost estimate: ~0 GPU. Same 4-octave fbmd, sky pixels only.
Watch: horizon band reading as dirt smear, zenith losing all
texture, ridge feet melting too far into haze, deep blue sky
watch item from Step 2 getting worse.

Diff 3, scarf translucency, after Step 4a gate passes,
src/character/character.js line 85:
- `[0.25, 0.60, 0.12, 1.00]` -> `[0.25, 0.60, 0.22, 1.00]`
Cost estimate: ~0 GPU. Term already runs, scalar change only.
Watch: scarf glowing in full shadow, trim reading neon against
the new stillsuit palette, silhouette loss backlit.

Diff 4, grain trim, src/core/settings.js line 99:
- `grainStrength: 0.022` -> `grainStrength: 0.016`
Cost estimate: ~0 GPU, one scalar in the final pass.
Watch: banding in sky gradient once grain drops, sand reading
sterile. Grain sits after sRGB encode, so this probe stays readable
while exposure holds frozen.

Diff 5, exposure gate, dedicated, src/core/settings.js line 96:
- `exposure: 0.105` -> `exposure: 0.14`
Contrast 1.14 and bloomStrength 0.22 hold still for this gate.
Cost estimate: ~0 GPU. Watch: crest detail washing into the AgX
shoulder, bloom halo growing around sun and glints as exposed
values cross the knee, shadow hue shifting blue-grey again.
Judge this shot alone before Diff 6 exists.

Diff 6, post follow-up, one value per gate, order set by Diff 5 shot:
- contrast 1.14 -> 1.12 (settings.js line 97), then separately
- bloomStrength 0.22 -> 0.18 (settings.js line 98) if halo grew,
  or hold 0.22 if halo stayed soft.
Cost estimate: ~0 GPU each. Watch: shadow crush from contrast,
glint halo size from bloom.

Diff 7, worm skin build, waits for worm geometry step:
custom WGSL per contract above, safe identifier list applied,
warmUp whenReady from day one. Cost estimate: coverage bound,
one sky tap plus shadow taps per worm pixel, plus depth and
prepass draws if it casts. Small at distance, large in a close
breach shot. Record overlay GPU ms median and p99 at its gate.

Deferred beyond Diff 7: horizon dust band with new logic, glint
octave retune inside shading.wgsl, `agxLook` saturation 1.14
change. Each needs its own note plus audit plus gate.

## Risks

- NaN dt: root cause 1 of the black scene. Title or pause frames
  feeding dt 0 poison damp and division, then camera roll, then
  every vertex. NaN guard commit 4ebf2bc covers the controller.
  Diffs 1 to 6 carry zero dt. Any Max work touching the loop
  rechecks the guard first.
- Reserved WGSL words: audit clean today, zero banned declarations.
  Risk concentrates in Diff 7 and the deferred dust band, the two
  places new identifiers appear. Safe name table above applies.
  A reserved word fails compile, warmUp rejects, boot stalls
  behind the loading screen. That failure mode is loud and safe.
- warmUp: src/main.js lines 173 to 189 gate terrain, figure,
  spray, wake, spells, sky, depth pass and every post pass behind
  loading. Diffs 1 to 6 add zero materials, so coverage holds.
  Diff 7 adds its whenReady line in the same commit as the
  material, mirroring sky line 184.
- Stock materials: zero StandardMaterial or PBRMaterial in src
  today, verified by grep this round. Scene holds zero stock
  lights. Worm and props use custom WGSL with shared sky and
  shadow path. Stock material first compile inside a render frame
  stays banned.
- Uniform wiring: Diffs 1 to 6 reuse existing uniforms
  (glintIntensity, glintGrazing, cloudAmount, grainStrength,
  exposure, contrast, bloomStrength), each already present in JS
  lists and WGSL declarations. Any later new uniform needs JS list
  entry plus onApply setter plus WGSL declaration, names matching
  character for character.
- Exposure coupling: Diff 5 alone, then Diff 6 values one at a
  time. Bundling exposure with contrast, as r6-orig-09 proposed,
  hides which value moved the frame.
- Palette interaction: Step 2b warm ridges plus Diff 1 glint cut
  could flatten crest sparkle. Gate shot compares against the
  passed Step 2b plus Step 3 frame from the same viewpoint.

## Screenshot gate criteria

Player POV in Anthony Chrome, ultra preset, same viewpoint each diff.
1. Scene renders: dunes, golden ridges, sky gradient, hooded
   character, shadows, footprint track, HUD live. Zero black scene.
2. Diff 1: sparkle across the slope, sparse looking down, zero
   shimmer carpet mid-distance, slow pan stays stable.
3. Diff 2: horizon dusty and warm, ridge feet in haze, zenith
   clean, cirrus still faintly present.
4. Diff 3: backlit scarf edge glows warm, robe silhouette holds,
   shadow side stays dark.
5. Diff 4: sky gradient smooth, zero banding steps, sand texture
   still alive.
6. Diff 5: lit sand holds crest detail, shadows keep warm hue,
   bloom soft around sun, sky keeps gradient.
7. Diff 6: shadow detail survives contrast step, halo size judged
   against Diff 5 shot side by side.
8. Ride downhill with W each gate: track forms, camera follows.
9. Overlay GPU ms recorded per diff, median and p99 noted.

## Revert point

Last green: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8,
gate PASSED Dec 20 19:01 HKT per PROGRESS.md. Step 4a commit
c0f3038 is pushing with gate pending, so Diff 3 waits. Each Max
diff reverts alone to the prior green commit on any break.
Exposure revert is one line back to 0.105.
