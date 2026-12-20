# Round 5b, Employee 14: Cross-check of r5-15 Abilities II

Scope: independent check of `r5-15-abilities2.md` against pristine source in
`~/workspace/snowflow-reference`: `src/spells/bloom.js`, `crystallize.js`,
`crystals.js`, `vortex.js`, `spellLights.js`, `spellSystem.js`,
`src/shaders/water.fragment.wgsl`, `crystal.fragment.wgsl`,
`lib/spellLights.wgsl`, `lib/water.wgsl`, and `lib/crystal.wgsl`.
Prior maps `15-abilities2.md` and `r2-15-abilities2.md` checked for palette
provenance. Read-only study. This note is the only file written.

## Verdict

r5-15 is sound. Its teach-back, light pool analysis, black-scene verdict, and
13-line Step 6 diff all hold against pristine source. Every minus line in the
proposed diff exists verbatim exactly once in its target file. The corrections
below are precision fixes and two omitted colour dependencies. None of them
changes the Step 6 plan, the diff, or the black-scene conclusion.

## Confirmed

- File sizes: bloom 312, crystallize 184, crystals 392, vortex 311,
  water fragment 358, crystal fragment 238. All match.
- Shared shape: Bloom acquires one strand, Vortex three, both write
  `water.column(...)` samples and finish with `setParams(strand,
  PROFILE_TUBE, milk, alpha, cols)`. Milk 0.42 Bloom (`bloom.js:179`), 0.88
  Vortex (`vortex.js:191`). Crystallize plants into `CrystalField` and the
  crystals age on their own clock. Column 0 is the leading edge in both
  strand spells, `u` runs downward (`bloom.js:136-140`, `vortex.js:126-129`).
- Bloom clocks: burst at t = 0.10 (`bloom.js:94`), rise 0.10 to 0.44, collapse
  0.95 to 1.75 by height (`bloom.js:120-122`), HEIGHT 5.6, GIRTH 0.66,
  COLS 34, LIFE 1.75, FALLOUT 3.4, total 5.15 s. Crater brush radius 1.15,
  depression 0.52, rim 0.40, packed 0.72, glaze 0.30, oval 1.15, plus four
  outer brushes and `rig.addTrauma(0.28)` (`bloom.js:198-222`). Curtain disc
  radius 3.6, height 2.2 to 6.4, rate 360/s, drag 4.6 (`bloom.js:275-297`).
  Burst throw 430 grains scaled by sprayScale, 26 percent clods
  (`bloom.js:230-238`).
- Bloom light catch is real. Both lights sit inside `_column()` after the
  envelope early return (`bloom.js:123-126`, `185-192`), so the fallout tail
  runs unlit by its own spell. See correction 2 for the exact span.
- Crystallize: glaze brush at full strength 1.0 in `trigger()` before
  planting (`crystallize.js:61`), decay constant 900 s in the deform sim,
  matching the fifteen-minute claim. COUNT 34, PLANT_TIME 0.85, golden angle
  2.39996323, radius 0.18 to 2.23, grow 0.45 to 1.0, life 34 to 42
  (`crystallize.js:27-31`, `118-146`). Every second planting brushes snow
  (`crystallize.js:149-154`). Frost spray until t = 1.25, spell deactivates
  at t = 2.45 (`crystallize.js:100-104`). Light catch is real: the ember
  comment at `crystallize.js:89-93` promises formation-length light, the code
  stops declaring at 2.45 s while crystals stand for tens of seconds.
- CrystalField: pool 96, about 2.8 formations of 34. Texture 96 by 3 RGBA
  float, rows as described, tint channel written 0 and read by nothing
  (`crystals.js:57-64`, `211-212`). Static lattice of (crystal, vertex, 0),
  13 vertices, 18 triangles per prism (`crystals.js:352-391`). Growth shoots
  up first and thickens after (`lib/crystal.wgsl:63-66`). Sinking is a linear
  6 s retreat (`crystals.js:248-255`). Material blends and writes depth,
  `ALPHA_COMBINE`, `forceDepthWrite`, backface culling off, rendering group
  1, 2 shadow cascades, prepass specular mask (`crystals.js:84-91`,
  `120-128`, `164-179`). Warm-up plants and leaves a crystal standing,
  `finishWarmUp()` clears the pool, 156 ms hitch figure matches the source
  comment (`crystals.js:306-342`).
- Vortex: follows the player (`vortex.js:90-91`), life 4.65 s from RAMP 0.55,
  HOLD 3.0, FADE 1.1, spin 5.2 plus 2.4 times envelope with no ease-out
  (`vortex.js:93-97`). Three helices, 64 samples, 1.35 turns, TOP 4.8, tube
  radius coefficient 0.125 (`vortex.js:32-42`, `165-167`). Grains 2600/s at
  full envelope, capped 260 per frame, life 0.30 to 0.56, birth height
  `random * random` (`vortex.js:255-266`, `289`). Strip ring 9 brushes at
  45 Hz, ring 0.9 to 3.1 holding, retreats fading, sign flip on depression
  (`vortex.js:206-238`).
- Water fragment order of operations matches r5-15 step for step: discard,
  ripple, path length formula and clamp, `transmit = exp(-WATER_ABSORB *
  path)`, three refraction indices 1.3300, 1.3330, 1.3400 with mirror
  fallback, scatter tint, milk slush at `milk * 0.85`, foam, Fresnel base
  0.02 capped 0.72 scaled by foam and milk, glint, spell light, near-opaque
  alpha (`water.fragment.wgsl:110-357`).
- Crystal fragment matches: derivative facet normal, path keyed to height
  and view angle, `ICE_ABSORB`, refraction near 1.31 (1.3050, 1.3090,
  1.3170), backlit through-scatter, frost in the bottom fifth, Fresnel base
  0.021, alpha floor 0.46 (`crystal.fragment.wgsl:98-237`). Blended plus
  depth-writing behaviour as described.
- Geometry libs carry no colour. `lib/water.wgsl` and `lib/crystal.wgsl`
  contain spine sampling, relief, section points, and prism construction
  only. A recolour does not need them, and neither do the vertex shaders.
- Light pool: `MAX_SPELL_LIGHTS = 4` matches `SPELL_LIGHT_MAX = 4`
  (`spellLights.js:18`, `lib/spellLights.wgsl:31`). All six consumer fragment
  shaders declare `array<vec4f, 4>` for both arrays: snow, wake, char, spray,
  water, crystal. Immediate-mode declaration, silent drop past four, count
  gate, windowed inverse square with 0.25 soft core reaching exactly zero at
  the radius (`spellLights.js:40-71`, `lib/spellLights.wgsl:44-49`).
  Declaration order follows spell update order Sweep, Ribbon, Bloom,
  Crystallize, Vortex (`spellSystem.js:95`, `172`). Pristine counts Sweep 1,
  Ribbon 0, Bloom 2, Crystallize 1, Vortex 1, total 5 against a cap of 4, so
  Vortex loses its light when all five run together. `S.spellLight` scales
  the pool through `lights.scale` (`spellSystem.js:161`, `spellLights.js:66`).
- Light table positions, radii, and colours all match source: Bloom crater
  target plus 0.35, radius 11.0, (0.44, 0.78, 1.0), 22.0 times env; Bloom
  head radius 7.5, (0.55, 0.82, 1.0), 9.0 times env; Crystallize target plus
  0.55, radius 7.5, (0.52, 0.80, 1.0); Vortex player plus 1.3 over terrain,
  radius 9.0, (0.46, 0.74, 1.0), 9.0 times env. One intensity cell needs the
  fix in correction 1.
- Diff audit: 13 lines across 5 files, count correct. Each minus line occurs
  exactly once in pristine source, checked by exact string count. Palette
  values match prior map 15 line for line: absorption flips, scatter and deep
  tints, slush, foam, and frost albedos, spell-light albedos, and all four
  light colours. Excluded items (renames, Bloom milk 0.42 to 0.54, intensity
  bumps, Fresnel warming, round 2 features) match the deltas between map 15
  and the r5-15 diff. `crystals.js`, both geometry libs, both vertex shaders,
  and `lib/spellLights.wgsl` need zero lines for the recolour as scoped.
- Black-scene verdict holds. All three spells start inactive, Bloom and
  Vortex hold strand -1 until trigger, crystal mesh starts invisible with
  liveCount 0. Geometry is bounded and local: Bloom column radius peaks near
  0.77 m, Vortex helix centres stay within about 2.36 m of the player,
  crystal formation spans about 4.5 m. No clear colour, post pass, or matrix
  writes in scope. Lights only add: `add()` drops non-positive intensity,
  attenuation is finite and windowed, count caps at 4. The shared-include
  compile path is the one real route to a big black area, as r5-15 says.

## Corrections

1. Crystallize intensity in the light table. r5-15 writes
   `(0.35 + 12.0 * form) * wobble`. Source is `k * (1 + ember)` with
   `k = 0.35 + 12.0 * form` and `ember = 0.10 + 0.06 * sin(t * 1.7)`
   (`crystallize.js:94-97`). The multiplier runs 1.04 to 1.16, so the resting
   ember intensity is about 0.36 to 0.41, never 0.35. The diff line itself
   preserves the exact expression, so Step 6 is unaffected.
2. Bloom unlit span is longer than "roughly the last half". The envelope
   crosses the 0.002 early-return threshold at about t = 1.73 s. Curtain
   emission continues until the envelope term falls to 0.01 at about
   t = 3.78 s, grains live 1.6 to 3.5 s, and the spell ends at 5.15 s. About
   two thirds of the spell life runs with no Bloom light, including about two
   seconds of active curtain emission.
3. Crystal allocation scans, it does not simply round-robin into a drop.
   `plant()` starts at `_next` and walks forward to the first dead slot,
   dropping the new crystal only when all 96 slots are alive
   (`crystals.js:191-202`). Recasting into a half-dead pool reuses freed
   slots ahead of the cursor.
4. Crystal stand time wording. Life 34 to 42 s is measured from planting and
   includes grow time. Full-size standing runs about 33 to 41.5 s, then the
   6 s sink, so one crystal exists for about 40 to 48 s from planting, plus
   the 0.85 s planting stagger across the formation.
5. Vortex strip pack channel omitted in r5-15. Holding brushes write
   depression 0.95, berm 0.05, pack 0.30, glaze 0, each scaled by k and env.
   Fading writes depression -1.7, berm 0.85, pack -0.6, glaze 0, scaled by k
   alone (`vortex.js:232-235`). Brush radius 0.55, elongation 1.9, ring
   centres reach 3.1 times 1.12, about 3.47 m, so brush footprints reach
   about 4.0 m from the player. The under-3 m bound in the black-scene
   section covers helix geometry, with terrain brushes reaching a little
   further. Still local, still no black-scene path.
6. Light declaration conditions are narrower than the shared-shape summary.
   Bloom declares lights only when its strand acquisition succeeded and the
   envelope is live, because both calls sit below the `s < 0` and envelope
   returns in `_column()`. A failed acquisition still runs crater, throw,
   and curtain with no column and no lights. Vortex declares its light even
   if every helix strand failed, and Crystallize declares even if the crystal
   pool dropped every prism. `add()` also drops zero or negative intensity,
   so a Vortex at envelope zero spends no slot.
7. Light pool upload mechanism is split. `SpellSystem` applies the pool to
   outside consumers (terrain, figure body and cloth, wake, spray) after the
   last declaration (`spellSystem.js:187-189`). Water and crystals apply it
   to themselves inside their own `update()` calls, which run after the
   consumers (`spellSystem.js:191-192`). The outcome r5-15 states is right:
   every material sees the completed pool before rendering.
8. Warm-up exception to the inert-at-spawn claim. `CrystalField.warmUp()`
   forces the mesh visible with one 0.6 m crystal standing at the warm-up
   point (`crystals.js:316-320`). A missed `finishWarmUp()` leaves that one
   crystal standing with life 999 s. Local and visible, still no black frame,
   and r5-15 covers the stall case. Worth one line in the verdict for
   completeness.
9. Verification grep as written will false-positive. "Grep both fragment
   shaders for blue-dominant vec3 values, expect zero" cannot pass after the
   diff lands, because the new absorption vectors (0.30, 1.05, 3.30) and
   (0.18, 0.85, 3.10) are blue-heavy by design, and the ripple direction
   vectors in `water.fragment.wgsl:131-132` are not colours at all. The check
   needs to exclude absorption constants and direction vectors, as prior map
   15 did when it reported no blue-dominant colour values.

## Omitted colour dependencies

r5-15 flags terrain glaze, sky LUT hue, spray albedo, and HUD labels. Two
more shared sources sit outside the 13-line diff and can keep blue in frame:

- `snowSubsurface` in `lib/shading.wgsl` multiplies by a blue tint, shallow
  (0.94, 0.965, 1.0) to deep (0.55, 0.72, 1.0). Water slush, water foam, and
  crystal frost all call it, and `spellLighting` runs it for terrain and
  wake. The 13 lines warm every albedo feeding it, and the tint still cools
  the subsurface term until the shading library owner recolours it.
- `applyAerial` closes both fragment shaders (`water.fragment.wgsl:350-355`,
  `crystal.fragment.wgsl:213-218`). It mixes colour toward sky inscatter by
  distance. A blue sky and fog setup washes distant casts cool no matter what
  the diff does. This is the same dependency family as the sky LUT flag, and
  it deserves naming because it acts after every term the diff touches.

Sun radiance, sky spherical harmonics, and glint colour also arrive from the
scene palette. Those are scene-level inputs, correctly outside this scope,
and the screenshot check in r5-15 will show their combined effect.

## Gaps worth knowing, no action needed

- Recast behaviour goes unmentioned. Bloom retrigger resets the clock and
  reuses its strand, bursting again. Vortex retrigger resets clock and ring,
  keeps spin running. Crystallize retrigger plants a second formation while
  the first still stands, bounded by the 96 pool. Cancel releases Bloom and
  Vortex strands at once, while planted crystals, glaze, craters, and strip
  marks all persist. None of this affects Step 6.
- Crystal facet normal has no degenerate guard: `normalize(cross(dx, dy))`
  (`crystal.fragment.wgsl:99-102`). Dead crystals collapse to zero-area
  triangles and rasterise no fragments, so the risk stays theoretical. The
  r5-15 numerics claim holds in practice.
- `lights.scale` at zero still spends pool slots, because `add()` checks the
  unscaled intensity before applying scale (`spellLights.js:58-66`). A/B
  testing at scale zero keeps declaration order and slot pressure identical,
  which is arguably the right behaviour for comparison.

## Recommendation

Accept r5-15 as the Step 6 basis for Abilities II. Apply corrections 1, 2,
and 9 to any copy that travels further, since those three touch numbers a
reader might quote or a check someone might run. Add `snowSubsurface` tint
and `applyAerial` to the dependency list handed to the shading and sky
owners. Land the 13-line diff exactly as written, then run its verification
with the grep scoped to colour values only, and cast all five spells at the
ride POV check because the shared water shader recolours Sweep and Ribbon in
the same step.
