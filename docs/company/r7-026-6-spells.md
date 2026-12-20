# R7-026 Step 6 spells: performance cost estimate

Role: performance cost estimator. Verdict: ship as one labels plus numeric literals diff. Estimated frame cost delta: zero measurable change. Every cost driver stays at its current count.

Gate state read from PROGRESS.md: Step 2b palette trim plus Step 3 UI reskin PASSED in Anthony Chrome, sand dunes, golden ridges, hooded character, footprint track, zero black scene. Step 4a stillsuit palette pushing, commit c0f3038. Step 5 wake recolour pushing. Step 6 waits behind those two gates.

Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-04, r6-orig-04, current src/spells/*.js, src/shaders/water.fragment.wgsl, src/shaders/crystal.fragment.wgsl, src/shaders/spray.fragment.wgsl line 111, src/core/settings.js lines 88 to 98 and 175 to 180.

## Teach-back: original code

- spellSystem.js lines 89 to 95 build five spells in key order: Sweep, Ribbon, Bloom, Crystallize, Vortex. Key 2 is hold and release. Keys 1, 3, 4, 5 are taps.
- Keys 1, 2, 3, 5 share one waterBody.js mesh: STRAND_MAX 8 strands, STRAND_COLS 64 spine samples, one material, one draw. Released strands collapse to zero area triangles, so draw count and vertex count stay fixed regardless of live spells (waterBody.js lines 2 and 12 to 14).
- Key 4 uses crystals.js: CRYSTAL_MAX 96 prism pool, one draw, 34 prisms per cast (crystallize.js line 29).
- spellLights.js pools 4 lights. Sweep declares 1, Bloom declares 2, Crystallize declares 1, Vortex declares 1, Ribbon declares zero by design (ribbon.js lines 625 to 631).
- Colour sites: WATER_ABSORB plus tint literals in water.fragment.wgsl, ICE_ABSORB plus tint literals in crystal.fragment.wgsl, light RGB at five declaration sites, milkiness in setParams calls, spray albedo at spray.fragment.wgsl line 111.
- Spray albedo already reads vec3f(0.70, 0.49, 0.29) in the current tree. Step 5 wake recolour landed that warm value. Step 6 drops the spray row from the r6 tables and leaves the file untouched.
- Player screen shows zero spell names today. settings.js lines 175 to 180 show Spells, Spell light, Spell spray, Water depth. Names live in comments.
- warmUp: spellSystem.js lines 311 to 313 await water.warmUp and crystals.warmUp. waterBody.js line 336 and crystals.js lines 316 to 327 call whenReady on every spell material behind the loading screen.

New labels: key 1 Crescent Surge, key 2 Spice Lash, key 3 Spice Blow, key 4 Spice Shards, key 5 Dust Devil.

## Performance estimate

| Cost driver | Today | After Step 6 | Delta |
|---|---|---|---|
| Draw calls, water body | 1 | 1 | 0 |
| Draw calls, crystals | 1 | 1 | 0 |
| Strands / spine samples | 8 / 64 | 8 / 64 | 0 |
| Crystal pool / per cast | 96 / 34 | 96 / 34 | 0 |
| Pooled spell lights | 4 | 4 | 0 |
| Sky LUT samples, water fragment | 4 (3 dispersion, 1 reflection) | 4 | 0 |
| Sky LUT samples, crystal fragment | 4 (3 dispersion, 1 reflection) | 4 | 0 |
| exp() calls, absorption plus tint mix | same sites, lines 183 and 226 water, 136 and 164 crystal | same sites | 0 |
| Fragment branches | milkiness branch at water line 242, frost branch at crystal line 174 | same branches, same thresholds | 0 |
| Uniforms, textures, uploads per frame | current lists | current lists | 0 |
| CPU work per cast and per frame | current loops | current loops | 0 |
| Shader compile at warmUp | current source size | same size within a few characters | 0 |
| Bloom pass | fullscreen, fixed cost | fullscreen, fixed cost | 0 |

Three second order checks, all clear:

1. Milkiness lifts (0.48 to 0.60, 0.14 to 0.34, 0.42 to 0.54) keep every value far above the 0.002 branch threshold at water.fragment.wgsl line 242. The slush branch already runs today. Zero new branch cost, zero new overdraw, geometry and alpha envelopes stay frozen.
2. Amber luminance runs lower than the blue values it replaces, Rec.709 weights. Sweep light 0.691 to 0.676, Bloom crater 0.724 to 0.620, shards light 0.755 to 0.689, scatter deep tint 0.729 to 0.676, slush 0.896 to 0.581, foam 0.952 to 0.816. Vortex light is the sole rise, 0.699 to 0.708, plus 1.2 percent. Bloom pixel count holds or falls. Bloom pass cost stays fixed either way.
3. Label strings change length in comments plus one settings label. Zero runtime cost. Zero bundle size concern.

Conclusion: any frame time change measured after Step 6 points at machine variance or at Step 4a and Step 5 landing in the same build. Step 6 alone carries zero perf budget.

## Exact proposed diff

Rule from SNOWFLOW_NOTES.md safe diff rules: numeric literals and label text only, zero new identifiers, zero logic change. Class names, file names, uniform names, material names, settings keys stay frozen. Settings keys bloom and bloomStrength belong to post and stay untouched.

Labels, comment token swaps, rest of line byte identical: sweep.js:2 Sweep to Crescent Surge. ribbon.js:2 Ribbon to Spice Lash. bloom.js:2 Bloom to Spice Blow. bloom.js:70 Blooms to Spice Blows. crystallize.js:2 and :16 Crystallise to Spice Shards. vortex.js:2 Vortex to Dust Devil. spellSystem.js:116 and :196 Ribbon to Spice Lash. spellSystem.js:240 Bloom to Spice Blow. waterBody.js:46 Vortex to Dust Devil. ribbon.js:480 Bloom to Spice Blow. crystals.js:2 and :160 Crystallise to Spice Shards. crystal.vertex.wgsl:1, crystal.fragment.wgsl:2, crystalPrepass.vertex.wgsl:7 Crystallise to Spice Shards. water.fragment.wgsl:316 Bloom's to Spice Blow's.

Player visible label: src/core/settings.js:180, old l: "Water depth", new l: "Spice depth". Key waterDepthTint and default stay frozen.

Colours, adopted from r6-a-04 with the spray row removed per the teach-back above:

| Site | Old | New |
|---|---|---|
| sweep.js:184 milkiness | 0.48 | 0.60 |
| sweep.js:190 light RGB | 0.42, 0.74, 1.0 | 1.0, 0.62, 0.28 |
| ribbon.js:622 milkiness | 0.14 | 0.34 |
| bloom.js:179 milkiness | 0.42 | 0.54 |
| bloom.js:187 light RGB | 0.44, 0.78, 1.0 | 1.0, 0.55, 0.20 |
| bloom.js:191 light RGB | 0.55, 0.82, 1.0 | 1.0, 0.72, 0.38 |
| crystallize.js:97 light RGB | 0.52, 0.80, 1.0 | 1.0, 0.64, 0.26 |
| vortex.js:105 light RGB | 0.46, 0.74, 1.0 | 1.0, 0.66, 0.32 |
| vortex.js:191 milkiness | 0.88 | 0.88 unchanged |
| water.fragment.wgsl:106 WATER_ABSORB | vec3f(3.40, 0.72, 0.34) | vec3f(0.34, 0.85, 2.60) |
| water.fragment.wgsl:226 scatterTint | vec3f(0.40, 0.80, 1.0) to vec3f(0.72, 0.94, 1.0) | vec3f(1.0, 0.62, 0.28) to vec3f(1.0, 0.85, 0.58) |
| water.fragment.wgsl:243 slushAlbedo | vec3f(0.86, 0.90, 0.96) | vec3f(0.78, 0.55, 0.30) |
| water.fragment.wgsl:262 foamAlbedo | vec3f(0.93, 0.955, 0.99) | vec3f(0.96, 0.80, 0.55) |
| water.fragment.wgsl:320 light albedo | mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), vMilk) | mix(vec3f(0.85, 0.50, 0.22), vec3f(0.92, 0.74, 0.48), vMilk) |
| crystal.fragment.wgsl:90 ICE_ABSORB | vec3f(2.35, 0.60, 0.24) | vec3f(0.28, 0.75, 2.20) |
| crystal.fragment.wgsl:164 deepTint | vec3f(0.42, 0.74, 1.0) to vec3f(0.86, 0.95, 1.0) | vec3f(1.0, 0.58, 0.20) to vec3f(1.0, 0.84, 0.52) |
| crystal.fragment.wgsl:175 fa | vec3f(0.88, 0.915, 0.965) | vec3f(0.80, 0.60, 0.36) |
| crystal.fragment.wgsl:207 light albedo | mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost) | mix(vec3f(0.90, 0.52, 0.20), vec3f(0.88, 0.68, 0.42), frost) |

Absorption logic: blue channel absorbs fastest in new values, red slowest. Thick bodies read amber and burnt orange. Thin edges read pale sand. Intensities, radii, alpha, foam amounts, brush values, timings stay at original values.

## Amber clipping risk at frozen exposure

Exposure stays 0.105 (settings.js line 96). Sun azimuth 118, elevation 13.0, intensity 4.2 stay frozen per SNOWFLOW_NOTES.md load-bearing values.

Luminance clipping risk reads low: the luminance table above shows amber values at or below the blue values they replace, so AgX shoulder entry points hold. Hue clipping risk reads higher: red channel jumps from 0.40 to 0.55 range up to 1.0 at scatter, deep tint, and light sites. Sunlit crests and the Bloom crater core can push red into the shoulder first, washing amber toward pale cream at the hottest pixels. Watch key 3 crater core and key 1 crest in gate shots. First fix lever, one literal in a follow-up commit: scatterTint deep red 1.0 to 0.85 at water.fragment.wgsl line 226. Second lever: Bloom crater light red 1.0 to 0.9 at bloom.js line 187, intensity frozen.

## Risks

- NaN dt: this diff touches zero dt code. SNOWFLOW_NOTES.md records dt 0 feeding damp and division gave NaN camera roll and a black canvas with live HUD. Keep cast timing, envelopes, and spin on original dt flow. The dt guard at commit 4ebf2bc stays as is.
- Reserved WGSL words: banned as identifiers: patch, filter, pass, sample, type, match, move, final, common. This diff adds zero identifiers, so risk stays near zero. WGSL edits stay at literals plus the three comment tokens listed. New names stay in JS comments, one settings string, and zero WGSL code names.
- warmUp: keep spellSystem warmUp order and whenReady calls frozen. A shader compile typo surfaces at warmUp behind the loading screen. Loading screen stuck past normal time equals compile failure until proven otherwise. Check console before screenshot claims.
- Stock materials: add zero StandardMaterial. Scene holds zero stock lights. New stock material compiles inside render frames and breaks the warmUp pattern from the black scene round.
- Milkiness lift may read muddy over Step 2 sand. First revert knob: drop the three milkiness rows, keep RGB rows. Perf stays zero either way.
- Key 4 glaze brush may still read as ice slick. Gate shot 4 checks the ground patch round prisms.
- Grazing edges sample the sky LUT. Leftover blue there points at sky palette, a separate step.
- Shared body: keys 1, 2, 3, 5 share one palette. Spice Lash and Dust Devil read the same amber family. Per-spell split needs new uniforms plus setters plus warmUp checks, a later step with its own perf line.

## Screenshot gate criteria

Player POV in Anthony Chrome, desert palette live, one shot per key plus F1 overlay shot.

1. Key 1 Crescent Surge: amber crescent, pale crest, channel and berms visible, warm light pool on ground, crest hue holds amber with zero cream washout.
2. Key 2 Spice Lash hold then release: stream reads sand and spice, shape legible, throw and splash land clean, zero light pool under it.
3. Key 3 Spice Blow at open ground: column and crater burnt orange, fallout warm, rim separates from terrain, crater core hue holds.
4. Key 4 Spice Shards at open ground: prisms amber, sandy bases, formation separates from terrain, glaze ground free of ice blue.
5. Key 5 Dust Devil: helices and grains read lifted sand, stripped ring and returned ring visible across fade.
6. Spray matches body colour in every shot, spray albedo already warm from Step 5.
7. Zero blue in bodies, lights, light pools. Sky colour at grazing edges gets a pass.
8. F1 overlay shows Spice depth. Console shows zero shader errors. First cast of each key runs smooth, warmUp did its job.
9. Terrain, character, camera, shadows match the Step 2b plus Step 3 green shot. HUD alone proves nothing.
10. Frame time spot check during key 3 plus key 5 overlap matches pre-Step 6 feel. Any hitch points at compile or at Step 4a and Step 5, since Step 6 adds zero work.

Fail path: revert, redo smaller. First redo drops milkiness rows. Second redo splits water rows and crystal rows into two commits, screenshot each.

## Revert point

Last green gate: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8, PASSED in Anthony Chrome per PROGRESS.md. Step 4a commit c0f3038 and Step 5 wake recolour push ahead of Step 6 and supersede that base once their gates pass. Record the Step 5 commit hash at apply time as the Step 6 base. Revert is one git revert of the Step 6 commit, labels and literals together, zero perf state to unwind.
