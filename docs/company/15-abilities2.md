# Employee 15: Abilities II

Mission done: spell 3 Spice Bloom, spell 4 Crystal Shards in amber, spell 5
Sand Vortex. Shared stream and crystal shaders recoloured from water and ice
to sand, spice orange, and amber. Spells 1 and 2 share the stream shader, so
Sand Sweep and Spice Ribbon pick up the same warm palette.

## Files touched

- `src/spells/bloom.js`
- `src/spells/crystallize.js`
- `src/spells/crystals.js`
- `src/spells/vortex.js`
- `src/shaders/water.fragment.wgsl`
- `src/shaders/crystal.fragment.wgsl`
- `src/shaders/lib/water.wgsl`
- `docs/company/15-abilities2.md` (this report)

No other files edited.

## What changed

### Spell 3: Spice Bloom (`bloom.js`)

- Header and comments renamed to Spice Bloom: sand and glowing spice column,
  crater with raised rim, spice fallout curtain.
- Sand load on the column raised from 0.42 to 0.54, so the eruption reads as
  a dense sand and spice mass.
- Crater light: spice orange (1.0, 0.42, 0.10), intensity 22 to 26.
- Head light: warm spice (1.0, 0.58, 0.18), intensity 9 to 11.
- Crater brush values kept. The glaze channel now reads as spice crust in
  comments.

### Spell 4: Crystal Shards (`crystallize.js`, `crystals.js`)

- Header and comments renamed to Crystal Shards: amber shards on a spiral,
  spice stained patch left behind, amber dust while planting.
- Formation light: amber orange (1.0, 0.50, 0.12).
- Internal `_frost` renamed `_dust`. Material name `iceCrystal` renamed
  `amberCrystal`. Mesh name `iceCrystals` renamed `amberCrystals`. Both
  names are local to `crystals.js`, checked by grep across `src/`.
- Pool, planting, growth, sinking, warm-up, and shadow behaviour kept.

### Spell 5: Sand Vortex (`vortex.js`)

- Header and comments renamed to Sand Vortex: airborne sand helices, ground
  stripping ring, grain spray along the helices.
- Column light: spice orange (1.0, 0.55, 0.16), intensity 9 to 10.
- Sand load 0.88 kept, so helices stay near opaque lifted sand.

### Shared stream shader (`water.fragment.wgsl`)

This file colours all five abilities, so the palette work lands everywhere:

- Absorption flipped from water blue to spice orange. `WATER_ABSORB`
  (3.40, 0.72, 0.34) became `SPICE_ABSORB` (0.30, 1.05, 3.30): blue dies
  first, then green, red survives. Thin wisps read pale gold, fat columns
  read deep spice orange.
- Internal scatter tint: deep spice (1.0, 0.34, 0.05) to pale gold
  (1.0, 0.70, 0.32).
- Loose sand albedo: warm sand (0.80, 0.53, 0.26).
- Spice froth albedo: bright spice orange (1.0, 0.66, 0.28).
- Fresnel base reflectance warmed to (0.038, 0.030, 0.020) and the grazing
  cap lowered from 0.72 to 0.58, so sky reflection stays a rim and the
  spice body keeps its colour at the silhouette.
- Spell light albedo: spice (0.88, 0.40, 0.10) to sand (0.94, 0.68, 0.40).
- Comments rewritten for sand and spice. Interface names keep their
  spelling: `vMilk` reads as sand load, `vFoam` reads as spice froth,
  `waterTime` and `waterDepthTint` unchanged.

### Crystal shader (`crystal.fragment.wgsl`)

- Absorption flipped from ice blue to amber. `ICE_ABSORB` (2.35, 0.60, 0.24)
  became `AMBER_ABSORB` (0.18, 0.85, 3.10): pale gold tips, deep orange
  bases, driven by path length.
- Internal glow tint: deep amber (1.0, 0.36, 0.05) to pale amber
  (1.0, 0.72, 0.28).
- Frost at the base became sand crust, albedo (0.82, 0.57, 0.30). Local
  variable renamed `frost` to `crust`.
- Fresnel base reflectance warmed to (0.045, 0.034, 0.022).
- Spell light albedo: amber (0.92, 0.44, 0.10) to sandy amber
  (0.88, 0.62, 0.36).
- Blended plus depth-writing behaviour kept, facet normals kept.

### Strand library (`lib/water.wgsl`)

- Comments only. Function names keep the water spelling (`waterPoint`,
  `waterSpine`, `waterRelief`, and friends) so every including shader stays
  untouched. Header now explains the naming and reads milkiness as sand
  load, foam as spice froth.

## APIs and interfaces kept stable

- `Bloom`, `Crystallize`, `Vortex`: constructor, `trigger`, `update`,
  `cancel` signatures unchanged.
- `CrystalField`: `plant`, `update`, `registerPrepass`, `warmUp`,
  `finishWarmUp`, `dispose`, `CRYSTAL_MAX` unchanged.
- Shader varyings, uniforms, samplers, and includes unchanged in both
  fragment shaders. Only local constants and one local variable renamed.
- Mechanics, timings, counts, and brush values unchanged, apart from the
  Bloom sand load and light intensities listed above.

## Checks run

- `node --check` passed on all four JS files.
- Grep for em dashes across all seven owned files: zero hits.
- Grep for snow, ice, glacial, teal, frost, slush, sublimation words across
  owned files: zero prose hits. `snowSubsurface` remains as a call into the
  shared shading library, owned by Employee 2.
- Colour scan of both fragment shaders: no blue-dominant colour values
  remain. Every albedo, tint, and absorption vector is warm.
- Brace and paren balance checked on all three WGSL files.
- Full build left to CEO integration and Employee 27, per company plan.
  WGSL compile still needs a browser or build pass to confirm.

## Risks

- Spice absorption is strong by design. If Spice Ribbon reads too saturated
  at its low sand load of 0.14, soften `SPICE_ABSORB` green from 1.05
  toward 0.85. One number, in `water.fragment.wgsl`.
- The terrain glaze channel still renders through the terrain shader owned
  by Employee 2. Crystal Shards writes that channel at full strength, so
  the stained patch colour depends on that shader reading warm.

## Requests for CEO

1. Confirm the terrain shader renders the glaze channel as packed spice
   stained sand. Crystal Shards and Spice Bloom both write it.
2. HUD and title ability labels live outside my files. Suggested labels:
   Sand Sweep, Spice Ribbon, Spice Bloom, Crystal Shards, Sand Vortex.
3. Visual check at integration: cast spells 3, 4, 5 plus 1 and 2, confirm
   the shared stream reads sand and spice in every case, and amber shards
   glow against the dune.
