# 01 Terrain Architect report

## What changed

Desert landform, all inside the height bake, so the drawn surface and
heightAt stay in agreement by construction. The clipmap vertex shader reads
macro height from heightTex, and heightAt reads the CPU mirror of the same
bake. New layers only change what the bake writes.

- Transverse dune train across the wind. Primary wavelength 205 m, crest to
  trough up to 25 m in the deep sand zones. Windward side rises gently over
  79 percent of the run and steepens toward a sharp crest. Lee side drops
  the full height in a 43 m slip face run, steepest slope near 0.62, the
  repose angle of dry sand. Secondary dunes at 70 m wavelength and 4 m
  height give smaller carve and launch faces between the big crests.
- Crest lines wander with slow noise. Crest height swells and sags along
  each crest, so saddles open where crossing is easy.
- Deep sand zones and flat gravel zones alternate at about 600 m scale.
  Dunes run at full height in the sand zones and at 30 percent height on
  the gravel zones.
- Mesa outcrops. One candidate per 300 m cell, about 30 percent kept, so
  roughly four mesas stand inside the play disc. Flat tops, steep flanks,
  ridged noise breaking the rim, stretched along the wind. Height 4 m to
  15 m before burial. Mesas stand tall on gravel and sit half buried in
  deep sand. The small rock domes from rockField stay, and the rock mask
  in output G now covers mesas too, sharpened by 1.15 and clamped to 1.
- Base roll. The old macro field is sampled at 0.45x and 0.60 height, so
  its broad wavelength stretches from 58 m to about 129 m and its swell to
  about 467 m. It lifts whole dune groups and stays clear of slip faces.
- Calm spawn disc. Dune and rock height fades in from 35 m to 130 m out
  from the origin. The base roll stays everywhere.
- Rock height follows the dune height slider at half strength, so a flat
  dune setting still leaves outcrops on the plain.
- Far horizon in ridge.wgsl. Wavelengths close to double the old mountain
  scale, broad shoulder shaping, a light six band terrace blend for mesa
  benches, wider gaps between groups, and a 0.55 height scale. Tallest far
  forms stand near 1 km at the default amp, a low desert rim. The ceiling
  bound tightened from 1.05 to 0.56 of amp, still a true bound: the shaped
  field tops out near 0.50 of amp. Shadow march first step reaches 550 m
  for the broader forms. One gradient denominator fixed to match its width.
- heightfield.js gains two measured fields, meanHeight and maxSlope, filled
  in during readback. Additive only. Every existing export, method and
  constant keeps its name and meaning. PLAY_RADIUS stays 620.
- Em dashes removed from all three owned files. Snow and character wording
  in comments now says desert and worm. Include names snowNoise and
  snowTerrain stay, since the registry owns those keys.

## Files touched

- src/shaders/heightBake.fragment.wgsl
- src/shaders/lib/ridge.wgsl
- src/terrain/heightfield.js
- docs/company/01-terrain.md (this report)

## Checks run

- node --check src/terrain/heightfield.js: passes.
- Numeric simulation. The noise, macro field and rock field were ported to
  Python at f64 and the new bake design ran over the play disc at 2 m
  spacing, wind 42 degrees, heightAmp 1. Results for the shipped constants:
  height min -10.6 m, max 19.0 m, 5th to 95th percentile -5.7 m to 9.1 m.
  Slope median 0.15, 95th percentile 0.46, 99th percentile 0.75, max 1.67
  at a rock overlap. Slope over 0.62 covers 2.3 percent of the disc, the
  slip faces and rock flanks. Rock mask over 0.5 covers 1.4 percent.
  Spawn disc inside 30 m: max slope 0.32. Old field on the same grid:
  height -12.5 m to 12.8 m, slope 95th percentile 0.58. The new field has
  wider relief with gentler typical slopes and real slip faces.
- Grep over owned files for em dashes and the banned phrasing: clean.
- Diff review of all three owned files: only the changes above.
- Build and GPU shader compile left to CEO integration, per company plan.
  No WGSL validator sits on this machine, so shader syntax rests on
  matching existing patterns: helper functions before main, continue in
  loops, and calls only into snowNoise and snowTerrain functions that
  already exist (noise2, hash22, ridgedd, windMat, terrainMacro, rockField).

## Risks

- Sharp crests. The 1 m CPU mirror smooths a crest peak by a few
  centimetres against the drawn surface. Fine under a giant worm, worth a
  visual check at the rider feet.
- Steep patches. Mesa flanks plus a slip face plus a small rock dome can
  stack to slope 1.67 in rare spots. The old field peaked at 1.36, same
  class. Movement tuning should confirm the worm climbs or slides there
  without sticking. heightfield.maxSlope now reports the measured bound.
- Bake cost. The bake adds a few noise fields and a 3x3 mesa loop at
  4096 squared, once at load. Expect a small load time rise. Worth timing
  during integration.
- Aux exposure scale. auxBake comments tie its curvature scale to the old
  58 m wavelength. The new field has wider forms, so exposure contrast may
  read softer. Employee 2 owns the sand shading side of that read.

## Requests for CEO

1. Employee 26, settings: mountainHeight default 2150 now yields far forms
   near 1 km through the 0.55 scale. Keeping 2150 works. A label change to
   Range height already exists. Consider a lower slider max near 2500 stays
   fine as is. No change required from terrain.
2. Employee 4, sky: ridge colour and haze should go warm and dusty to match
   the low mesa rim. Terrain changed shape only.
3. Employee 2, sand shader: rock mask now includes mesa tops and flanks at
   full strength. Please check rock colour coverage on mesa tops reads as
   bare rock with sand lapping at the foot.
4. Employee 11, movement: slip faces at slope 0.62 and rare rock stacks to
   1.67. Please confirm climb, carve and breach behaviour on a lee face.
5. Registry owner, later polish: include keys snowNoise, snowTerrain and
   snowRidge still carry snow names. Renaming touches registry.js and every
   include line, so it sits outside my files.
6. Integration: please time the height bake at load and eyeball one crest
   crossing plus one mesa flank in the preview.
