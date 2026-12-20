# R8-081 Max shaders: first gate stays sand glints

Scope: note only. Zero source files edited.
State read Dec 20, 2026: Steps 4a, 5, 6 passed the screenshot gate
19:19 to 19:22 HKT. Step 4b, worm 7a, 7b, 7c, and Step 8 riding sit
in PROGRESS.md with gates pending. Max shaders stay last, after
Step 9 spice loop and Step 10 audio. R7 notes 091, 095, 100 agree on
gate order. Live values still match the original defaults, so the
first max diff needs zero change from the R7 plan.

## Teach-back: original mechanism

Glints live in src/shaders/lib/shading.wgsl, functions glintOctave
and snowGlints. The ground splits into world fixed cells. Each cell
hash gives one jittered facet in 62 percent of cells. Disc radius is
0.17 cell. Facet tilt runs 0.10 to 0.36 off the normal. Two octaves
run together: cell 0.052 m at sharpness 780, cell 0.185 m at
sharpness 1500 scaled 1.35. Each octave fades once pixel footprint
grows past its cell size. That fade stops mid distance shimmer.
World anchoring holds each glint in place, so TAA can steady it.

Two gates shape the look. Grazing gate:
pow(1.0 - NdotV, mix(1.5, 5.0, grazeGate)). Sparkle peaks looking
across a slope and fades looking down. Sun gate fades in from
NdotL 0.02 and cuts 55 percent by NdotL 0.95. Early outs: intensity
at zero returns zero, gate at or under 0.001 returns zero.

Call site: src/shaders/snow.fragment.wgsl, glints block near line
482. Guard: glintIntensity above 0.001 and rockExposed under 0.5.
Add term: sunRadiance times g times shadow times
(1.0 - iceAmount * 0.6) times 0.55. Occlusion and aerial haze apply
after. Sand albedo sits well under snow albedo. Equal glint energy
reads louder on sand. Restraint fits the desert.

Post coupling: src/shaders/post/tonemap.fragment.wgsl multiplies
exposure first, then adds bloom. Bloom prefilter threshold sits in
exposed units. Lower glint peaks give cleaner bloom judgement at the
later exposure gate. Exposure stays 0.105 through this diff.

Wiring check from R7-095: glintIntensity and glintGrazing already
sit in the terrain uniform list, with setters fed from settings.
This diff reuses both. Zero new uniforms. Zero new materials. Zero
warmUp change. Zero new identifiers, so reserved WGSL word risk
stays at zero.

## Exact smallest next diff

Land only after Steps 4b, 7, 8, 9, 10 pass their gates. One commit.
One file. Two numeric lines.

File: src/core/settings.js
- Line 47: glintIntensity: 0.55 becomes glintIntensity: 0.40
- Line 48: glintGrazing: 0.72 becomes glintGrazing: 0.80

Effect maths: intensity drops 27 percent. Grazing exponent moves
from mix(1.5, 5.0, 0.72) = 4.02 to mix(1.5, 5.0, 0.80) = 4.30.
Sparkle hugs grazing views harder. Looking down stays matte.
Schema ranges already allow both values: glint 0 to 2, gate 0 to 1.
Hold every other value: sun azimuth 118, elevation 13.0, intensity
4.2, exposure 0.105, contrast 1.14, bloomStrength 0.22.

Queue after this gate passes, one diff per gate, per R7-091:
sky cloudAmount 0.35 to 0.28, then cloud mix 0.62 to 0.45 only on
evidence, scarf transmission 0.12 to 0.22, contrast 1.14 to 1.12
only on evidence, exposure 0.105 to 0.14 solo, bloom 0.22 to 0.18
only on evidence. Each waits for its own screenshot.

## NaN guards

- Both new values are finite literals inside schema range.
- Diff adds zero division, zero dt use, zero new code paths.
- Existing shader guards stay: NdotV and NdotL clamp to 0..1,
  facet dot clamps to 0..1 before pow, disc clamps to 0..1,
  gate early out at 0.001, BRDF denominators keep max(1e-7, ...)
  floors, tonemap keeps max floors at the dark end.
- Keep the dt guard from commit 4ebf2bc untouched. Title and pause
  frames must never feed dt 0 into controller division. That path
  caused the black scene, per SNOWFLOW_NOTES.md.
- Setter types stay as wired. A wrong setter type can write NaN
  into a uniform buffer in silence, per R7-095 sky.js warning.
  This diff changes literals inside correct setters only.

## Gate screenshot needed

Player POV in Anthony Chrome, ultra preset, boot through loading.
Three shots, same spawn and sun facing slope as the passed gate:
1. Still shot looking across the slope toward the sun. Pass sign:
   sparse sparkle on crest faces, zero glitter carpet mid distance.
2. Shot looking down at the footprint track. Pass sign: matte sand,
   track walls keep definition, sparkle stays sparse.
3. Downhill W run. Pass sign: track forms, camera follows, HUD
   live, stillsuit and trench colours hold, zero black frame.
Record overlay GPU ms, median and p99. Cost should read flat:
same two hash octaves, tighter gate hits the early out sooner.

## Risks

- Too dull: sand loses life at grazing view. Fix path: raise
  intensity one step to 0.45 in a fresh gate. Keep grazing at 0.80.
- Still glitter: mid distance shimmer carpet. Fix path: intensity
  to 0.32 in a fresh gate. Leave tilt and sharpness untouched.
- Stacking: landing this diff on ungated worm or riding work
  muddies blame. Wait for a green head, then land alone.
- Bloom read: glint peaks feed the bloom knee. Judge halo size in
  shot 1 before any bloom diff enters the queue.
- Compile risk stays near zero: numeric literals only, zero new
  identifiers, zero stock materials, zero warmUp change.

## Revert point

Last passed gate: Steps 4a, 5, 6, commits c0f3038, eb53fd1,
5040c4a, passed Dec 20, 2026 19:19 to 19:22 HKT. Newer commits
eda2679, 62bbbad, 4a49a5f, 71655e6 await gates per PROGRESS.md.
At land time, record the last green head hash in the commit note.
Revert equals one commit undo, or restore 0.55 and 0.72 on
settings.js lines 47 and 48. Zero wiring residue remains.
