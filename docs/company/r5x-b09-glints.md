# R5X B9 Glints: sand grain glint tuning plan

Scope: read-only study. Only this note was written. No shader, setting or
preset was edited. Sources: pristine `snowflow-reference/src/shaders/lib/
shading.wgsl` lines 108 to 201 and `snow.fragment.wgsl` lines 479 to 488,
current `DuneSandworm/src/shaders/lib/shading.wgsl` glint block,
`src/shaders/snow.fragment.wgsl` lines 251 to 330 and 681 to 770,
`src/core/settings.js` sand keys and quality presets, plus the wake, water
and crystal call sites and the TAA and bloom headers.

## 1. How pristine glints work

One idea, held tight: a glint is a specular hit off one crystal facet that
the shading normal does not represent, so it is added as raw radiance after
the BRDF, never modulated into it. Everything else is a gate keeping that
idea from turning into glitter.

- Cell field. Two world-space hash octaves, cell 0.052 m and 0.185 m. Each
  cell holds at most one facet, jittered inside the cell, drawn as a disc of
  radius 0.17 cell. Position and orientation hash off the cell index only,
  so a glint is nailed to the ground and TAA can integrate it.
- Occupancy. 62 percent of cells hold a facet (`r2.x > 0.62` returns 0).
  Density works out near 229 candidates per square metre on the fine octave
  and 18 on the coarse one.
- Facet tilt. Random direction, tilt 0.10 to 0.36 off the normal. Small on
  purpose. The pristine comment is blunt: wider tilts make every facet fire
  at once and the read becomes glitter.
- Sharpness. `pow(dot(facet, H), 780)` fine, `1500` coarse, coarse weighted
  1.35. Very tight lobes, so only a facet almost exactly on the half vector
  lights up. Sparkle is sparse in angle even where cells are dense in space.
- Grazing gate. `pow(1 - NdotV, mix(1.5, 5.0, grazeGate))`. At the default
  `glintGrazing` 0.72 the exponent is 4.02. Looking down at NdotV 0.8 the
  gate is 0.0016, effectively off. At NdotV 0.5 it is 0.062. At NdotV 0.2,
  looking across the surface, it is 0.41. Snow sparkles across, stays matte
  down. Losing this gate is named in the code as the glitter failure.
- Sun gate. `smoothstep(0.02, 0.35, NdotL)` fades sparkle in as the sun
  clears the surface, then a high-sun rolloff cuts up to 55 percent between
  NdotL 0.55 and 0.95. At NdotL 0.9 about 48 percent survives. Low sun is
  the sparkle case, noon is damped hard.
- Footprint fade. Each octave fades out as pixel footprint grows from
  0.55 cell to 2.2 cell. Cells never resize, so nothing crawls. The cost is
  a hard range limit: the fine octave is gone once a pixel covers about
  0.11 m, the coarse once a pixel covers about 0.41 m.
- Call site. `sunRadiance * g * shadow * (1 - iceAmount * 0.6) * 0.55`,
  skipped on rock, added before occlusion and aerial perspective, so trench
  occlusion and fog still act on it. Default `glintIntensity` 0.55.
- Post contract. TAA and bloom are built around this field. TAA assumes
  sub-pixel discrete glints nailed to world space. Bloom uses a Karis
  average so one hot glint pixel cannot dominate its 2x2 group and flicker.

## 2. What the current sand build changed

The sand version kept the skeleton and loosened every gate at once, then
stacked two more sparkle layers on top. Each change is defensible alone.
Together they multiply.

| Knob | Pristine | Current | Direction |
| --- | --- | --- | --- |
| Fine cell | 0.052 m | 0.035 m | denser |
| Coarse cell | 0.185 m | 0.12 m | denser |
| Occupancy | 62 percent | 45 percent | sparser per cell |
| Fine candidates | 229 per m2 | 367 per m2 | 1.6x |
| Coarse candidates | 18 per m2 | 31 per m2 | 1.7x |
| Facet tilt | 0.10 to 0.36 | 0.14 to 0.52 | wider, more fire |
| Sharpness | 780 / 1500 | 420 / 800 | wider lobes |
| Grazing exponent at 0.72 | 4.02 | 2.80 | softer gate |
| Gate at NdotV 0.8 / 0.5 / 0.2 | 0.0016 / 0.062 / 0.41 | 0.011 / 0.144 / 0.54 | 7x / 2.3x / 1.3x |
| High-sun cut | 55 percent from 0.55 | 35 percent from 0.70 | noon survives |
| Sun gate at NdotL 0.9 | 0.48 | 0.74 | 1.5x |
| Call-site scale | 0.55 flat | 0.7 times (0.8 + 1.15 graze3) | up to 1.37 at grazing |
| Tint | sun colour | sun times (1.0, 0.82, 0.55) | warm gold, good |
| Extra damping | ice 0.6 | ice 0.6, compression 0.5 | packed sand calmer, good |

Then the two stacked layers in `snow.fragment.wgsl`:

1. `sandGrainGlint`, two more octaves at 0.022 m and 0.06 m, 52 percent
   occupancy, tilt 0.10 to 0.54, sharpness 520 and 700, per-grain warm tint
   with a rare deep amber grain. Candidate density near 1074 plus 144 per
   square metre before gating. Gated by `graze3 > 0.015`, footprint under
   0.09 m, shadow, ripple crest boost up to 1.65, final scale 1.6 times
   `glintIntensity`. This layer alone is denser than the whole pristine
   field.
2. `spiceFleck` sparkle in the trench, cells 0.05 m and 0.14 m, one cell in
   five, compression gated, scale 0.9. Separate job, trench identity, keep
   it out of open-dune tuning.

Settings moved the other way: default `glintIntensity` dropped 0.55 to
0.42, presets run 0.22 low, 0.42 medium, 0.6 high. `glintGrazing` stayed
0.72, but the exponent range under it changed, so the same slider value now
means a softer gate. Anyone comparing slider numbers across versions is
comparing different curves.

Blast radius: `snowGlints` is shared. Wake adds it at 0.35, water at 0.7
with a foam boost, crystal at 0.6 with a crust boost. Any constant changed
in `lib/shading.wgsl` retunes all four surfaces in one commit. The local
`sandGrainGlint` layer is terrain-only and is therefore the safe first dial.

## 3. Diagnosis to test, in order of suspicion

1. Double counting. Open dune at grazing angle now sums shared glints plus
   two grain octaves. If the field reads as glitter or noise carpet, this
   stack is suspect one, ahead of any single constant.
2. Gate softening compounding. Grazing gate up 2.3x at mid angles, sun gate
   up 1.5x at noon, call-site boost up to 1.37, wider tilts and lobes on
   top. Mid-angle noon views are where pristine was nearly off and current
   is fully on. That is the view most likely to look wrong.
3. Footprint handover. Fine shared octave dies near 0.077 m footprint,
   grain mid octave near 0.09 m, coarse shared near 0.26 m. Bands where one
   layer fades and another holds can read as a visible sparkle ring moving
   with the camera. Watch for it in motion, stills will miss it.
4. Bloom and TAA load. More, wider, hotter single pixels raise bloom
   flicker risk and TAA rejection. If sparkle crawls or pulses while the
   camera is still, suspect post interaction before adding intensity.

## 4. Tuning plan

Rule for every step: one variable per step, same four test views, screenshot
plus a 5 second slow orbit clip per view. No step ships on a still alone.

Test views, fixed sun and exposure, medium preset unless stated:
V1 grazing across a dune face into the sun, camera low. V2 mid-angle down a
slip face, sun to the side. V3 top-down trench and open sand. V4 high sun
noon, mid distance, the pristine-off case. Record for each: glintIntensity,
glintGrazing, preset, and a rough count of blown white pixels in a cropped
sand region, so steps compare by number and not by mood.

Step 0, baseline. Capture current build as is. This is the control every
later step diffs against.

Step 1, settings only, no code. Sweep `glintIntensity` 0.42, 0.30, 0.22 at
fixed `glintGrazing` 0.72, then sweep `glintGrazing` 0.72, 0.85, 1.0 at the
best intensity. Note the exponent at 1.0 is 3.5, still softer than pristine
4.02, so the slider alone cannot restore the pristine gate. If V4 noon
cleans up with intensity alone, stop here and bank it.

Step 2, isolate the stack. Temporarily zero the `sandGrainGlint` add (scale
1.6 to 0) and capture. Then restore it and zero the shared add instead.
Whichever single layer looks closer to target owns the open-dune sparkle.
The other layer then gets cut to a supporting role, suggested starting
point 0.4 of its current scale, or removed if one layer wins outright.
Do not tune both layers up. One hero, one accent.

Step 3, gate shape, terrain call site first. Candidate: drop the extra
`(0.8 + 1.15 * graze3)` boost to `(0.85 + 0.5 * graze3)` and keep the 0.7.
This is terrain-only, zero blast radius. Only if V1 still lacks the across-
the-dune payoff after Step 2, raise it back in 0.2 increments.

Step 4, shared constants, only with wake, water and crystal screenshots in
the same review. Candidates, one at a time: grazing exponent range
`mix(1.0, 3.5, grazeGate)` to `mix(1.25, 4.25, grazeGate)`, which puts 0.72
near 3.4; high-sun cut 0.35 back toward 0.45 with the ramp starting at 0.6;
sharpness 420 and 800 up to 560 and 1050. Each candidate is a separate
capture set. Reject any that fixes sand and breaks water or crystal.

Step 5, density last. If sparkle still reads as carpet at V2, cut occupancy
before cutting intensity: shared 0.45 to 0.32, grain 0.52 to 0.38. Fewer,
brighter grains read as sand. Many dim grains read as noise. Keep cell
sizes fixed throughout, since resizing cells moves every glint and breaks
comparison with Step 0.

Step 6, presets. Re-derive low, medium, high from the winning medium value,
keeping roughly the current ratios 0.5x, 1x, 1.4x. Check low preset with
TAA off if that is a supported combination, since unfiltered glints alias
hardest there. Confirm the overlay slider range 0 to 2 still makes sense,
or narrow it so the top half is not unusable glitter.

Step 7, trench check. Spice fleck sparkle at 0.9 plus fleck emission 0.07
gets one pass in V3 only after open dune is settled, judged against the
settled field so the trench stays special without outshining the dune.

## 5. Acceptance checks

- V1 grazing: clear discrete sparkle across the face, grains switch as the
  camera moves, no continuous glitter sheet.
- V2 mid-angle: sparse pinpoints only. This is the pristine-off zone and
  the easiest place to overdo it.
- V3 top-down: near matte, trench flecks visible, open sand quiet.
- V4 noon: faint life at most. If noon sparkles like golden hour, the sun
  gate is still too soft.
- Motion: no sparkle ring travelling with the camera, no pulsing at rest,
  no crawl. Any of those sends the step back, whatever the stills say.
- Shadow: zero glints inside cast shadow on open sand. The shadow multiply
  is already there, this check catches regressions if call sites move.
- Other surfaces: wake, water and crystal captured at every shared-constant
  step, judged unchanged or better.
- Cost: glint hash work stays gated. Top-down and distant views should
  still skip the grain octaves entirely.

## 6. What not to touch

World-space hashing, cell sizes during tuning, footprint fade shape, the
add-as-radiance placement before occlusion and aerial perspective, and the
warm tint direction. Those are the pristine load-bearing choices. Tune
amount, gate and density around them.
