# R8-089 Max shaders: first diff, glint restraint

Scope: note only. Zero source files edited.
State read Dec 20 2026: Steps 4a, 5, 6 passed screenshot gate
19:19 to 19:22 HKT. Step 4b, worm 7a, 7b, 7c, and Step 8 riding
sit pushed with gates pending in PROGRESS.md. Max shaders stay last,
after Step 9 spice loop and Step 10 audio settle.
Sources read line by line: SNOWFLOW_NOTES.md, PROGRESS.md,
r7-091, r7-095, r7-100 max-shaders notes,
src/core/settings.js, src/shaders/lib/shading.wgsl,
snow.fragment.wgsl glint call site, sky.fragment.wgsl cirrus block,
post/tonemap.fragment.wgsl composite main.

## Teach-back: original mechanism

Glints live in src/shaders/lib/shading.wgsl.
glintOctave hashes a world space cell. 62 percent of cells hold one
jittered facet. Disc radius is 0.17 cell. Tilt runs 0.10 to 0.36 off
the normal. World anchoring pins each glint to the ground, so TAA can
steady it across frames.
snowGlints runs two octaves. Cell 0.052 m at sharpness 780.
Cell 0.185 m at sharpness 1500, scaled 1.35. Each octave fades as
pixel footprint grows past its cell size. That fade stops mid
distance shimmer.
Grazing gate: pow(1 minus NdotV, mix(1.5, 5.0, grazeGate)).
Sun gate fades in from NdotL 0.02, then cuts 55 percent by
NdotL 0.95. Early outs: intensity at zero returns zero. Gate at or
under 0.001 returns zero.
Call site in snow.fragment.wgsl: glints add sunRadiance times g
times shadow times (1 minus iceAmount times 0.6) times 0.55.
Gate there: glintIntensity above 0.001, rockExposed under 0.5.
Occlusion and aerial perspective apply after, so glints sit inside
the same haze and cave tint as the rest of the terrain.
Sand albedo sits far under snow albedo. Equal glint energy reads
louder on sand. Restraint fits the desert look.
Settings feed the uniforms. settings.js line 47 glintIntensity 0.55.
Line 48 glintGrazing 0.72. Terrain JS list and setters already carry
both names, per r7-095 audit. Values verified still live today.
Sky and post stay held in this diff. Cirrus mix cloud times 0.62 in
sky.fragment.wgsl and cloudAmount 0.35 stay for a later sky gate.
Tonemap order: smear, shafts, exposure multiply, bloom add,
contrast about 0.18 pivot, AgX, vignette, sRGB, grain last.
Exposure 0.105, contrast 1.14, bloomStrength 0.22 stay frozen.
Exposure gets a solo gate later, since bloom thresholding uses
exposed units and a lift pushes more pixels into the knee.

## Exact smallest next diff proposal

One file, two numeric lines, zero new identifiers, zero logic change.
File: src/core/settings.js
- Line 47: glintIntensity 0.55 to 0.40. Energy drops 27 percent.
- Line 48: glintGrazing 0.72 to 0.80. Gate exponent mix(1.5, 5.0,
  grazeGate) moves 4.02 to 4.30. Sparkle hugs grazing views harder.
  Looking down stays matte.
Hold every other value. Sun azimuth 118, elevation 13.0, intensity
4.2, exposure 0.105, contrast 1.14, bloomStrength 0.22,
grainStrength 0.022, sharpenStrength 0.55, fogDensity 0.0072,
aerialStrength 1.0, sssStrength 1.0, sssRadius 1.0 all hold.
Land this only after Steps 7, 8, 9, 10 gates pass. One system at a
time, own commit, own push, own screenshot gate.
Cost: near zero. Same two hash octaves, same taps. Tighter gate hits
the 0.001 early out sooner.
Later order after this gate passes, one gate each: sky cloudAmount
0.35 to 0.28, then cirrus mix 0.62 to 0.45 only on evidence, scarf
transmission 0.12 to 0.22 after 4b passes, exposure 0.105 to 0.14
solo, contrast and bloom trims only on exposure gate evidence.

## NaN guards

This diff adds zero dt use and zero division. Both values are plain
finite literals inside the slider ranges in SCHEMA: glintIntensity
range 0 to 2, glintGrazing range 0 to 1.
Existing guards stay untouched. Controller dt guard commit 4ebf2bc
clamps the only dt division in the tree. Damp and division pass NaN
through forever, per SNOWFLOW_NOTES.md, so that guard stays ahead
of any loop work.
Shader floors already guard the dark end. BRDF denominators carry
max(1e-7, ...) floors. AgX log input carries a floor. Contrast pow
carries max(c / 0.18, 1e-5). Glint pow inputs stay clamped 0 to 1.
Uniform wiring risk stays near zero. Both names already exist in
WGSL, JS list, and setter. Wrong setter type writes NaN silently,
per sky.js groundBounce lesson in r7-095. This diff changes literal
values inside existing correct setters, so that trap stays closed.
Reserved WGSL words stay banned as identifiers: patch, filter, pass,
sample, type, match, move, final, common. This diff adds zero
identifiers, so compile risk stays near zero. WarmUp chain stays
unchanged. Terrain material already sits behind whenReady.

## Gate screenshot needed

Player POV in Anthony Chrome, ultra preset, live link, boot through
loading screen. Same spawn viewpoint and sun facing slope as the
Step 4a, 5, 6 gate shots, plus one downhill W run.
Pass signs:
1. Scene renders: dunes, golden ridges, sky gradient, stillsuit
   character, scarf, shadows, footprint track. Zero black frame.
2. Glints sparkle looking across the slope toward the sun.
3. Glints stay sparse looking down at the track.
4. Zero shimmer carpet in the mid distance.
5. Crest faces hold detail. Track walls keep definition.
6. Amber abilities from Step 6 still read clean in one cast shot.
   Blow core watch item from the last gate stays in frame if cheap.
7. Overlay GPU ms recorded, median and p99 noted against prior green.
Build success alone fails as evidence. Screenshot decides.

## Risks

- Gate collision: worm, riding, spice, audio gates still pending.
  Stacking max tuning on ungated work muddies blame. Wait for green.
- Glitter: loosening tilt or gate turns sand into glitter. This diff
  moves both knobs toward restraint and leaves tilt, disc radius,
  sharpness 780 and 1500 untouched.
- Over restraint: sparkle may vanish at gameplay distance. Gate shot
  across the slope judges this. Fix is one value step back to 0.45.
- Bloom coupling: lower glint peaks cross the bloom knee less often.
  That keeps later exposure and bloom judgement cleaner.
- Exposure confound: judging glints after an exposure lift hides the
  cause. Glints first, exposure solo later.

## Revert point

Last passed gate: Steps 4a commit c0f3038, 5 commit eb53fd1, 6 commit
5040c4a, passed Dec 20 2026 19:19 to 19:22 HKT.
Pushed with gates pending since then: 4b eda2679, 7a 62bbbad,
7b 4a49a5f, 7c 71655e6, Step 8 riding.
Max diff starts from the newest commit that passed a screenshot gate
when max work begins. Revert is a single commit undo restoring
glintIntensity 0.55 and glintGrazing 0.72 in src/core/settings.js.
Zero wiring residue follows a revert, since values only changed.

Top recommendation: hold max shaders until Steps 7 to 10 pass, then
land glint restraint first, settings.js lines 47 and 48, 0.55 to
0.40 and 0.72 to 0.80, screenshot before touching sky values.
