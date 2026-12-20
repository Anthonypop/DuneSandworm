# R8-090 max shaders: first diff stays sand glints

Scope: note only. Zero source files edited.
Gate state read Dec 20: Steps 4a, 5, 6 passed 19:19 to 19:22 HKT.
PROGRESS.md also logs 4b, 7a, 7b, 7c, 8 pushing, gates pending.
Max shaders stay last, after riding, spice loop, and audio gates.
Exposure stays frozen at 0.105 through this diff.

## Teach-back: original mechanism

Glints live in `src/shaders/lib/shading.wgsl`, function `snowGlints`.
Two world anchored hash octaves make the sparkle.
Cell sizes: 0.052 m at sharpness 780, and 0.185 m at sharpness 1500.
Each cell holds one jittered facet in 62 percent of cells.
Facet tilt runs 0.10 to 0.36 off the surface normal.
Each octave fades once pixel footprint grows past its cell size.
That fade stops mid distance shimmer.
Grazing gate: `pow(1.0 - NdotV, mix(1.5, 5.0, grazeGate))`.
Sparkle fires looking across a slope. Looking down stays matte.
Sun gate fades in from NdotL 0.02. It cuts 55 percent by NdotL 0.95.
Early outs: intensity at zero returns zero. Gate at 0.001 or under
returns zero.

Call site: `src/shaders/snow.fragment.wgsl` lines 482 to 488.
Glints add raw sun radiance times shadow, scaled 0.55.
Gate there: `glintIntensity > 0.001` and `rockExposed < 0.5`.
Ice amount damps the add. Occlusion and aerial haze apply after.

Wiring is already complete in three places.
WGSL uniforms sit at snow fragment lines 67 and 68.
JS uniform list sits in `src/terrain/terrain.js` line 104.
Setters sit at terrain.js lines 309 and 310, reading settings.
Settings today: `src/core/settings.js` line 47 `glintIntensity: 0.55`,
line 48 `glintGrazing: 0.72`. Values match r7-091 and r7-095.
Sand albedo sits far under snow albedo.
Equal glint energy reads stronger against sand.
Restraint is the right direction. R7 ranked this diff first.
Fresh read confirms the ranking still holds.

Wider max shader map, held for later gates:
Sky cirrus mixes at `cloud * 0.62`, sky fragment line 198.
`cloudAmount` is hardcoded 0.35 in `src/render/sky.js` line 357.
Post composite multiplies exposure at tonemap line 177.
Bloom adds at line 187. Contrast pow sits at line 200.
Worm beauty already reuses the shared shading library.
`src/shaders/worm.fragment.wgsl` uses wrapDiffuse 0.22, ring groove
darkening, dust mix, SH ambient, spell lights, aerial haze last.
Worm polish waits for 7a to 8 gate shots. Touching it now mixes
two verdicts in one screenshot.

## Exact smallest next diff

Land this only on the last screenshot green head after Step 10.
One file. Two numeric lines. Zero new identifiers.
Zero new uniforms. Zero new materials. Zero warmUp change.

File: `src/core/settings.js`
- Line 47: `glintIntensity: 0.55` to `glintIntensity: 0.40`
- Line 48: `glintGrazing: 0.72` to `glintGrazing: 0.80`

Effect maths:
Intensity drops 27 percent. Glint peaks drop with it.
That gives bloom knee headroom before any exposure move.
Grazing exponent moves from mix result 4.02 to 4.30.
Sparkle hugs grazing views harder. Downward views stay matte.
Cost: about zero. Same two hash octaves. Same taps.
Tighter gate hits the 0.001 early out sooner.

Held values in the same commit, zero change:
Exposure 0.105, contrast 1.14, bloomStrength 0.22,
grainStrength 0.022, sharpenStrength 0.55, cloudAmount 0.35,
sun azimuth 118, elevation 13.0, intensity 4.2.

Later max gates, in order, each alone:
M2a cloudAmount 0.35 to 0.28 in sky.js line 357.
M2b cloud mix 0.62 to 0.45 in sky fragment line 198, only on M2a evidence.
M3 scarf transmission 0.12 to 0.22, only after 4b gate passes clean.
M4 exposure 0.105 to 0.14 alone, dedicated gate.
Contrast and bloom trims only on M4 screenshot evidence.

## NaN guards

This diff carries zero dt maths and zero division.
Values are finite literals inside existing correct setters.
Existing shader floors stay in place:
BRDF denominators carry `max(1e-7, ...)` floors in shading.wgsl.
AgX log input carries a `max(v, 1e-10)` floor.
Contrast pow carries `max(c / 0.18, 1e-5)`.
Glint early outs return zero before any hash work at low gate.
Controller dt guard from commit 4ebf2bc stays ahead of this work.
Check before push: grep the diff for new identifiers. Expect none.
Reserved WGSL words stay banned: patch, filter, pass, sample, type,
match, move, final, common. This diff adds zero shader text.

## Gate screenshot needed

Player POV in Anthony Chrome, ultra preset, live link.
Same spawn framing as the Step 10 green shot, plus two extra views.
1. Spawn view: dunes, golden ridges, character, track, zero black frame.
2. Across slope view toward sun: sparse sparkle on lit sand faces.
3. Downward view at footprint track: matte sand, track walls clear.
4. Mid distance dune field: zero shimmer carpet, zero glitter field.
5. Short W downhill run: track forms, camera follows, HUD live.
Record overlay GPU ms, median and p99, beside the prior green.
Pass means sparkle reads as sand grain catching sun.
Fail signs: glitter carpet, sparkle looking straight down,
bloom halo growth around glints, any black frame.

## Risks

- Glitter: loosening either value past this diff turns sand to glitter.
  Tilt range and disc radius stay untouched for that reason.
- Bloom coupling: glint peaks feed the bloom knee at 3.0 exposed units.
  This diff lowers peaks first, so the later exposure gate reads clean.
- Gate collision: 4b, 7a, 7b, 7c, 8 gates are pending per PROGRESS.md.
  Landing max work on ungated heads mixes verdicts. Wait for green.
- Uniform drift: zero names change here, so drift risk stays near zero.
- WarmUp: terrain material already gates behind loading. Value change
  only, so boot flow stays exactly as proven.
- Stock materials: zero added. Scene keeps zero stock lights.

## Revert point

Revert to the last screenshot green commit recorded in PROGRESS.md
at the time this diff lands, expected Step 10 green head.
This diff lands as its own single commit.
Revert is one commit undo, or by hand restore 0.55 and 0.72
at settings.js lines 47 and 48. Zero wiring residue remains.
