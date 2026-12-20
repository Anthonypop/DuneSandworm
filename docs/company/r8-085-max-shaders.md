# R8-085 max shaders: sand glint restraint

Scope: note only. Zero source files edited. Max shaders stay last,
after Step 8 riding, Step 9 spice loop and Step 10 audio pass gates.
Steps 4a, 5 and 6 passed 19:19 to 19:22 HKT on Dec 20, 2026.
PROGRESS.md shows 7a, 7b, 7c and 8 pushing with gates pending.
This note proposes the first max shader slice only.

## Teach-back of original mechanism

Read line by line for this note: src/shaders/lib/shading.wgsl,
src/shaders/snow.fragment.wgsl, src/terrain/terrain.js and
src/core/settings.js. R7 notes r7-091 to r7-100 set the staging.
Live values still match those notes.

- Glints live in shading.wgsl lines 108 to 202. glintOctave hashes
  a world space cell. 62 percent of cells hold one jittered facet.
  Disc radius is 0.17 cell. Facet tilt runs 0.10 to 0.36 off the
  normal. World anchoring pins each glint to the ground. TAA can
  then hold it steady across frames.
- snowGlints runs two octaves. Cell A is 0.052 m at sharpness 780.
  Cell B is 0.185 m at sharpness 1500, scaled 1.35. Each octave
  fades out as pixel footprint grows past its cell. That fade
  stops mid distance shimmer.
- Grazing gate: pow(1.0 minus NdotV, mix(1.5, 5.0, grazeGate)).
  Sparkle peaks looking across the slope. Looking down stays matte.
- Sun gate: smoothstep(0.02, 0.35, NdotL), then a cut of up to
  55 percent by NdotL 0.95. Early outs return 0.0 when intensity
  is at or under 0.0, and when gate is at or under 0.001.
- Call site: snow.fragment.wgsl lines 478 to 488. Guard is
  glintIntensity over 0.001 and rockExposed under 0.5. Result adds
  sunRadiance times g times shadow times ice damp times 0.55.
  Occlusion and aerial perspective apply after the add.
- Key fact: the glint add skips albedo. Sand albedo now sits at
  vec3f(0.62, 0.42, 0.24), snow.fragment.wgsl line 320.
  Snow albedo in the original sat far higher. Same glint energy
  against darker sand reads stronger. Restraint fits sand.
- Shared setting trap: settings.js lines 47 and 48 hold
  glintIntensity 0.55 and glintGrazing 0.72. Four systems read
  them: terrain.js line 309, waterBody.js line 305,
  crystals.js line 296 and surfWake.js line 640. A settings edit
  dims sand, spells, shards and wake in one move. Step 6 just
  passed its amber gate. Touching the shared value muddies that
  result and breaks one system per gate.

## Exact smallest next diff proposal

One line. File: src/terrain/terrain.js, line 309.

Current:

    m.setFloat("glintIntensity", S.glintIntensity);

Proposed:

    m.setFloat("glintIntensity", S.glintIntensity * 0.73);

- Effective sand value: 0.55 times 0.73 equals 0.4015.
- Sand glint energy drops 27 percent. Spells, shards and wake
  keep 0.55. Their passed look stays untouched.
- glintGrazing stays 0.72. One variable per gate. A grazing move
  can follow as its own slice if the shot still shows glitter
  looking down the slope.
- Exposure stays 0.105. Sun azimuth 118, elevation 13.0 and
  intensity 4.2 stay frozen. Bloom 0.22, contrast 1.14, grain
  0.022 and sharpen 0.55 stay frozen. Each earns a later slice.
- Zero new uniforms. Zero new identifiers. Zero WGSL edits.
  Uniform list at terrain.js line 104 stays as is. Warm-up gate
  stays as is, since the material already exists.

## NaN guards

- The diff adds one finite constant, 0.73. No division. No dt.
  No damp call. SNOWFLOW_NOTES.md dt rule stays untouched.
- Existing guards hold: intensity early out in snowGlints,
  gate early out at 0.001, clamped dot products, and max(1e-7)
  floors in the GGX terms in shading.wgsl lines 20 to 33.
- Slider range in settings.js line 147 is 0 to 2. Scaled value
  stays inside 0 to 1.46. Sign stays positive. Early out logic
  keeps working at slider 0.
- CEO check before push: grep the diff for reserved WGSL words.
  This diff has none, since it touches JS only.

## Gate screenshot needed

Player POV in Anthony Chrome, live link, after Steps 8, 9 and 10
gates pass. Capture a before shot at the same pose first.

1. Spawn view looking across the slope toward the sun. Pass:
   sparse sparkle on lit sand, crest detail intact, sky gradient
   intact, character centred, zero black scene.
2. Look down at near sand. Pass: matte surface, sparse sparkle
   at most, zero glitter carpet.
3. Mid distance dune face. Pass: zero shimmer carpet, ridge
   lines clean.
4. Press W and ride downhill. Pass: trench forms, camera
   follows, sparkle stays pinned to ground during motion.
5. Cast Surge once. Pass: amber look matches the Step 6 gate
   shot. This proves the shared setting stayed untouched.

Still shots hide TAA behaviour. Shot 4 covers motion. Build
success alone never passes the gate.

## Risks

- Sand may read dull if 27 percent overshoots. Fix path: raise
  the scale toward 0.85 in a follow slice, same one line.
- Overlay slider will read 0.55 while sand runs 0.4015. Label
  mismatch can confuse later tuning. Note the scale in the
  commit message. A later UI slice can rename the slider.
- Glint strength also feeds bloom. Dimmer glints may shrink
  bloom halos near the sun. Judge from shot 1 before any bloom
  slice. Keep bloom frozen during this gate.
- Spice shards and wake keep snow strength glints. Against sand
  they may read hot. That is a separate slice with its own shot,
  after this gate passes.

## Revert point

Revert to the commit right before this slice, once Steps 8, 9
and 10 set the new green. One line revert: restore
S.glintIntensity with no scale at terrain.js line 309. Settings,
WGSL and post values need zero restore work, since this slice
never touched them.

Top recommendation: ship the terrain only 0.73 glint scale as
the first max shader slice, hold every other value, and judge
from the five shots above.
