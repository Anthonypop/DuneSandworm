# R8-083 max shaders: terrain glint restraint, one literal

Employee 83 of 100, round 8. Topic max-shaders. Max shaders stay last,
after worm slices, riding, spice loop, and audio gates pass. This note
proposes the first max-shader diff only. Zero source files edited here.

Gate state read from PROGRESS.md: steps 4a, 5, 6 passed screenshot gate
Dec 20 19:19 to 19:22 HKT. Step 4b scarf pushing, gate pending speed
plus carve shots. Worm 7a, 7b, 7c and step 8 riding pushing, gates
pending. R7 max-shader notes 091 to 100 staged glints first, exposure
held for a solo gate. This note keeps that order and narrows the blast
radius. Reason sits in the teach-back below.

## Teach-back of original mechanism

Files read line by line: src/shaders/lib/shading.wgsl glint block,
src/shaders/snow.fragment.wgsl lines 478 to 488 call site,
src/core/settings.js lines 18 to 23, 47 to 48, 96 to 98, plus every
JS setter for the two glint uniforms.

- glintOctave, shading.wgsl lines 116 to 145: world-space cell hash.
  62 percent of cells hold one jittered facet. Disc radius 0.17 cell.
  Facet tilt 0.10 to 0.36 off the normal. Return disc times
  pow(clamp(dot(facet, H), 0, 1), sharpness). World anchoring keeps
  each glint fixed to the ground, so TAA can integrate it.
- snowGlints, lines 156 to 201: two octaves, cell 0.052 m sharpness
  780, cell 0.185 m sharpness 1500 scaled 1.35. Each octave fades as
  pixel footprint grows past its cell. Grazing gate is
  pow(1 minus NdotV, mix(1.5, 5.0, grazeGate)). Sun gate fades in from
  NdotL 0.02, cuts 55 percent by NdotL 0.95. Early-outs at intensity
  zero and gate at or under 0.001. Return sum times gate times
  intensity.
- Terrain call site, snow.fragment.wgsl line 487: color gains
  sunRadiance times g times shadow times (1.0 minus iceAmount times
  0.6) times 0.55. Glints add raw sun radiance past the BRDF, gated
  on rockExposed under 0.5, damped by ice. Occlusion and aerial
  perspective apply after.
- Settings: glintIntensity 0.55 line 47, glintGrazing 0.72 line 48,
  exposure 0.105 line 96, sun azimuth 118, elevation 13.0, intensity
  4.2 lines 18 to 23. Exposure and sun stay frozen per
  SNOWFLOW_NOTES.md load-bearing values.
- Key wiring fact: glintIntensity and glintGrazing are shared
  uniforms. Setters live in terrain.js lines 309 to 310, waterBody.js
  lines 305 to 306, crystals.js lines 296 to 297, surfWake.js lines
  640 to 641. Call sites: terrain scale 0.55, water scale 0.7
  water.fragment.wgsl line 312, wake scale 0.5 wake.fragment.wgsl
  line 270, crystal scale 0.6 crystal.fragment.wgsl line 202.
  Editing settings.js therefore retunes terrain, spells, wake, and
  shards in one move. Steps 5 and 6 just passed gate with amber
  spells and warm trench. A shared edit puts passed work back in
  play. The terrain-only literal on line 487 gives the same sand
  restraint with zero spell or wake change. Sand albedo sits far
  under snow albedo, so equal glint energy reads stronger on sand.
  Restraint stays the right direction, scoped to terrain.

## Exact smallest next diff proposal

One file, one numeric literal, zero new identifiers, zero logic
change, zero uniform change. Apply only when max shaders reach the
front of the queue.

File: src/shaders/snow.fragment.wgsl line 487.

```diff
-        color += sunRadiance * g * shadow * (1.0 - iceAmount * 0.6) * 0.55;
+        color += sunRadiance * g * shadow * (1.0 - iceAmount * 0.6) * 0.40;
```

Effect: terrain glint energy drops about 27 percent. Settings stay
glintIntensity 0.55 and glintGrazing 0.72, so water, wake, and
crystal glints keep passed-gate values. Exposure stays 0.105. Sun
stays azimuth 118, elevation 13.0, intensity 4.2. Later rows, each
own commit and own gate: grazing gate, dust haze, scarf backlight,
contrast, exposure solo last. CEO picks order from gate shots.

## NaN guards

- Diff adds no division, no normalize, no pow, no dt. One finite
  literal scales a finite term. NaN risk from this diff: none new.
- Existing guards stay untouched: clamp on dot products lines 143,
  175, 180, early-outs lines 165 and 184, footprint fades lines 189
  and 195, intensity check line 482.
- H equals normalize(V plus L) line 167. V and L oppose only at exact
  antisolar alignment, and original code ships this path proven.
  Leave it alone in this diff. Any guard there needs its own gate.
- Reserved WGSL words: diff adds zero identifiers, so zero exposure.
  Banned list from SNOWFLOW_NOTES.md stays in force for later rows.
- Warm-up: no new material, no new uniform, so no new whenReady or
  setter work. Existing terrain warmUp path covers the edit.

## Gate screenshot needed

Player POV in Anthony Chrome, live link, after steps 7 to 10 gates
pass and this diff pushes alone.

1. Spawn view across a sunlit slope at grazing angle: sparse warm
   sparkle on sand, crest detail intact, sky gradient intact.
2. Look down at feet and trench: sparse sparkle, track still reads,
   character centred, stillsuit dark with burnt-orange sash.
3. Mid-distance dune field: zero shimmer carpet, zero flat white
   slope, shadowed faces clear of blue-grey teal.
4. Cast Surge and Shards once: amber spell glints match passed
   step 6 gate, proving shared uniforms stayed put.
5. Ride downhill with W: trench forms, camera follows, no black
   scene, HUD live.

Fail signs: sparkle gone at grazing angle, sparkle reads as glitter
carpet, spell look shifted, any black frame. Build success alone
never passes. Screenshot decides.

## Risks

- 0.40 may read too quiet on sand at grazing angle. Fix path: one
  literal step back toward 0.47, own gate. Never jump to settings.
- Terrain sparkle and wake sparkle may diverge in feel, since wake
  keeps scale 0.5. Gate shot 5 judges the seam at the trench.
- TAA integration hides weak glints in stills and shows them in
  motion, or the reverse. Judge from a moving ride plus stills.
- Exposure gate later will lift every glint again. Keep exposure
  solo and last, then re-judge this literal from that shot.
- Queue risk: applying max shaders early mixes with worm, riding,
  spice, and audio gates. Hold this diff until its turn.

## Revert point

Last proven green for passed work: step 6 commit 5040c4a with steps
4a c0f3038 and 5 eb53fd1, gate passed Dec 20 19:19 to 19:22 HKT.
Newer greens land as 4b, worm, riding, spice, and audio gates pass.
This diff reverts alone: restore 0.55 on snow.fragment.wgsl line
487, one literal, zero other files. Revert trigger: any fail sign in
the gate list above.

## Top recommendation

When max shaders start, cut terrain glint scale 0.55 to 0.40 on
snow.fragment.wgsl line 487 and leave shared settings untouched.
