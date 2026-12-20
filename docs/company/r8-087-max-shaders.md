# R8-087 max shaders: first diff, sand glints

Scope: plan only. Zero source edits. Read SNOWFLOW_NOTES.md,
PROGRESS.md, r7-091, r7-095, r7-100 max-shader notes, then reread
src/core/settings.js lines 44 to 100, src/shaders/lib/shading.wgsl
lines 116 to 203, and the glint call in src/shaders/snow.fragment.wgsl
lines 478 to 488. Values below match the live tree on Dec 20, 2026.
Max shaders stay last. Steps 7a, 7b, 7c, 8, 9, 10 gates come first.

## Teach-back: original mechanism

- snowGlints in shading.wgsl builds sparkle from two world-space
  hash octaves. Cell sizes: 0.052 m and 0.185 m. Sharpness: 780 and
  1500, second octave scaled 1.35.
- Each cell holds a facet with 62 percent chance. Facet tilt runs
  0.10 to 0.36 off the surface normal. World anchoring keeps each
  glint fixed to the ground, so TAA can integrate it across frames.
- Each octave fades out once pixel footprint passes its cell size.
  That fade stops mid-distance shimmer.
- Grazing gate: pow(1 minus NdotV, mix(1.5, 5.0, grazeGate)).
  Looking across the surface gives sparkle. Looking straight down
  gives matte ground. Sun gate fades in from NdotL 0.02 and cuts
  55 percent by NdotL 0.95.
- Early-outs: intensity at zero returns zero. Gate at or under
  0.001 returns zero.
- Terrain call site adds sunRadiance times g times shadow times
  0.55, gated on rockExposed under 0.5, damped by iceAmount.
  Sand albedo sits far under snow albedo, so the same glint energy
  reads stronger against sand. Restraint is the right direction.
- One setting pair feeds four surfaces. Grep proof Dec 20:
  terrain.js lines 309 to 310, surfWake.js lines 640 to 641,
  waterBody.js lines 305 to 306, crystals.js lines 296 to 297.
  Each setter reads S.glintIntensity and S.glintGrazing. A settings
  change moves terrain, wake, spell water, and crystals together.
  The gate shot set must cover all four surfaces.

## Exact smallest next diff

One line. One variable. R7 proposed two lines together. Two lines
confound the gate: a bad shot leaves the cause unclear. Split them.

File: src/core/settings.js line 47.

    glintIntensity: 0.55,  ->  glintIntensity: 0.40,

Hold every other value: glintGrazing 0.72, exposure 0.105,
contrast 1.14, bloomStrength 0.22. Zero new identifiers. Zero logic
change. Zero WGSL edits, so zero reserved-word risk and zero new
uniform wiring. Own commit, own push, own screenshot gate.

Second diff, only after the first gate passes: line 48,
glintGrazing 0.72 to 0.80. Tighter gate, sparkle hugs grazing views.

## NaN guards

- Diff value 0.40 is a finite literal inside the slider range
  0 to 2 at settings.js line 147. No division reads this value.
- Existing guards stay untouched: intensity early-out, gate
  early-out, footprint floor max(..., 1e-4) at snow.fragment.wgsl
  line 189, cell sizes as nonzero constants in glintOctave.
- Tangent frame guard stays: up vector swaps when abs(N.y) passes
  0.95, so cross(up, N) keeps length. normalize(V + L) keeps its
  original form. Sun elevation 13 degrees keeps V + L away from
  zero in normal play. This diff adds zero new normalize calls.
- dt path untouched. Controller dt clamp from commit 4ebf2bc
  stays as the standing guard.

## Gate screenshot needed

Anthony Chrome, live link, ultra preset, same viewpoint each shot.

1. Spawn view across a lit dune face toward the sun. Pass: sparse
   warm sparkle on sand, matte sand looking down, track readable.
2. Carve shot with wake in frame. Pass: wake sparkle present,
   wake shape and trench still read clearly.
3. Cast 1 Surge and cast 4 Shards in frame. Pass: amber spell
   surfaces keep sparkle, zero hard clipping, zero black scene.
4. HUD and title visible in shot 1. Pass: SANDWORM title, hint
   text exact, character centre frame.

Fail signs: glitter carpet at mid-distance, sparkle while looking
straight down, spell surfaces going flat, any black frame.

## Risks

- Shared setting: terrain gain could cost spell sparkle. Shot 3
  guards this. If spells go flat while sand reads right, stop and
  split the setting per surface in a later step with full uniform
  wiring and warmUp checks. That split is a bigger diff. It waits.
- 0.40 could read too weak at the frozen exposure 0.105. The later
  exposure solo gate, 0.105 to 0.14 per r7-100, lifts glints again.
  Judge glints once more at that gate before any further cut.
- Cost: about zero added GPU cost. Same two hash octaves, same
  taps, same passes. Confirm with overlay GPU ms in Chrome.

## Revert point

Revert the single max-shader commit. Restore line 47 to 0.55.
That returns the exact pre-max state with zero other files touched.
Record the pre-max commit hash in PROGRESS.md before pushing, since
steps 7 to 10 land between this note and the max-shader step.
