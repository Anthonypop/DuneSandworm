# R8-084 max shaders: first gate, sand glints

Scope: one note only. Zero source files edited.
State: Steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19 to
19:22 HKT. Step 4b scarf, worm 7a, 7b, 7c, and Step 8 riding sit
pushed with gates pending in PROGRESS.md. Max shaders stay last,
after worm, riding, spice loop, and audio gates pass.
Inputs read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-091, r7-095,
r7-100 max shaders notes, src/core/settings.js,
src/shaders/lib/shading.wgsl, plus the glint call site and uniform
wiring lines in src/shaders/snow.fragment.wgsl and
src/terrain/terrain.js. Sky and post lines checked for sequence.

## Teach-back: original mechanism

Glints live in src/shaders/lib/shading.wgsl, functions glintOctave
and snowGlints. The ground splits into world fixed cells. 62 percent
of cells hold one jittered facet. Facet tilt runs 0.10 to 0.36 off
the normal. Disc radius is 0.17 cell. Two octaves run: cell 0.052 m
at sharpness 780, and cell 0.185 m at sharpness 1500 scaled 1.35.
Each octave fades once pixel footprint grows past its cell, which
stops mid distance shimmer. World anchoring keeps each glint fixed
to the ground, so TAA can integrate it across frames.

Two gates shape the look. Grazing gate:
pow(1.0 - NdotV, mix(1.5, 5.0, grazeGate)). Sparkle stays strong
looking across a slope and weak looking down. Sun gate fades in
from NdotL 0.02 and cuts 55 percent by NdotL 0.95. Early outs:
intensity at or under 0 returns 0, gate at or under 0.001 returns 0.

Call site: src/shaders/snow.fragment.wgsl lines 482 to 488. Glints
add raw sun radiance times shadow, gated on rockExposed under 0.5,
damped by ice amount. Occlusion and aerial perspective apply after.
Uniforms glintIntensity and glintGrazing sit declared at lines 67
and 68. Terrain list entry sits in src/terrain/terrain.js line 104.
Setters sit at lines 309 and 310, fed from settings values.
Values today, checked in tree: src/core/settings.js line 47
glintIntensity 0.55, line 48 glintGrazing 0.72. Both still carry
the original snow tuning. Sand albedo sits far under snow albedo,
so equal glint energy reads stronger against sand. Restraint is
the right direction, and r7 notes agree on the same first move.

Wider max sequence, held for later gates: sky cirrus cloudAmount
0.35 in src/render/sky.js line 357, mix cloud * 0.62 in
src/shaders/sky.fragment.wgsl line 198, exposure 0.105 and
contrast 1.14 and bloomStrength 0.22 in settings.js lines 96 to
98. Exposure stays frozen until its own solo gate, because bloom
thresholding uses exposed units in the post chain. Each later knob
gets its own commit and its own screenshot.

## Exact smallest next diff proposal

Land only after the pending 4b, worm, riding, spice, and audio
gates pass, on top of the last green head at that time.

File: src/core/settings.js, two numeric lines, zero new
identifiers, zero logic change.
- Line 47: glintIntensity: 0.55 to glintIntensity: 0.40.
  Energy cut of 27 percent.
- Line 48: glintGrazing: 0.72 to glintGrazing: 0.80.
  Gate exponent mix(1.5, 5.0, grazeGate) moves 4.02 to 4.30.
  Sparkle hugs grazing views harder. Looking down stays matte.

Hold every other value in this gate: sun azimuth 118, elevation
13.0, intensity 4.2, exposure 0.105, contrast 1.14,
bloomStrength 0.22, cloudAmount 0.35. Facet tilt 0.10 to 0.36,
disc radius 0.17, sharpness 780 and 1500 stay untouched in
shading.wgsl. Cost estimate: about zero added GPU time. Same two
hash octaves, same taps. Tighter gate hits the 0.001 early out
sooner. Confirm with overlay GPU ms at the gate.

## NaN guards

- Diff carries zero dt and zero division. Controller dt guard from
  commit 4ebf2bc stays untouched. Title and pause frames must keep
  feeding a clamped dt, per SNOWFLOW_NOTES.md black scene cause 1.
- Values stay finite and inside slider range in settings.js
  SCHEMA: glintIntensity range 0 to 2, glintGrazing range 0 to 1.
  Proposed 0.40 and 0.80 sit well inside both.
- Shader floors already guard the maths: max(1e-7, ...) in the
  microfacet terms, clamp on NdotV and NdotL, gate early out.
  snowGlints divides by cell constants 0.052 and 0.185 only.
- Uniform wiring already exists end to end: WGSL declaration,
  terrain.js list entry, setFloat setters with correct type.
  Wrong setter type writes NaN silently, per the sky groundBounce
  lesson in r7-095. This diff reuses the proven setters.
- Zero new materials, so warmUp chain stays as proven. Zero new
  identifiers, so reserved WGSL words stay clear: patch, filter,
  pass, sample, type, match, move, final, common.

## Gate screenshot needed

Player POV in Anthony Chrome, ultra preset, live link, boot
through loading screen. Same spawn viewpoint and sun facing slope
as the Step 6 passed shots, plus:
1. Across slope shot: glints sparkle as sparse points, crest
   detail holds, zero shimmer carpet in the mid distance.
2. Looking down shot at the footprint track and trench: sparkle
   stays sparse, track walls keep definition.
3. Downhill W run: track forms, camera follows, HUD live, wake
   and amber ability colours from Steps 5 and 6 still read clean,
   worm and scarf still read clean if their gates have passed.
4. Overlay GPU ms recorded, median and p99, against prior green.
Fail signs: glitter carpet, sparkle while looking straight down,
seething bloom halo around glints, black scene at any point.

## Risks

- Gate collision: 4b, worm, and riding gates sit pending. Landing
  glints on ungated work muddies blame. Wait for green heads.
- Glitter: loosening either knob in the wrong direction turns sand
  into glitter. Both proposed moves go toward restraint.
- Bloom coupling: glint peaks feed the bloom knee in exposed
  units. Cutting glint energy first keeps later exposure and
  bloom judgement clean. Keep the order.
- Over restraint: 0.40 could read dead on a dull slope. The across
  slope shot judges this. One step back to 0.45 is the fallback,
  as its own gate.
- TAA shimmer at mid distance if footprint fade interacts with
  the tighter gate. Watch the mid field in shot 1.

## Revert point

Last passed gate: Steps 4a commit c0f3038, 5 commit eb53fd1, and
6 commit 5040c4a, passed Dec 20 19:19 to 19:22 HKT. Later commits
4b eda2679, 7a 62bbbad, 7b 4a49a5f, 7c 71655e6, and Step 8 sit
ahead with gates pending. Max work starts from whichever head
last passed a screenshot gate when its turn comes. This diff
reverts alone by restoring 0.55 and 0.72 on settings.js lines 47
and 48, a two line revert with zero wiring residue.

Top recommendation: hold max shaders until worm, riding, spice,
and audio gates pass, then land the glint restraint diff first,
settings.js 0.55 to 0.40 and 0.72 to 0.80, and judge it with
across slope plus looking down shots before touching sky values.
