# r7-022 Step 6 spells: diff author note

Verdict: ready as one labels plus numeric literals diff, zero new identifiers, zero logic change. Palette choice: the muted r6 set from r6-a-04 (plurality values for WATER_ABSORB and milkiness across r6 spell notes), chosen over the saturated r6-b-04 and r6-g-04 set for clipping headroom at frozen exposure. One r6 row drops out: spray albedo already changed in Step 5 (see below).

Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-04, r6-b-04, r6-g-04, plus live src/spells, water and crystal fragment shaders, spray fragment shader, settings.js. Every old value below verified against the live tree Dec 20 2026. Gate state per task brief and PROGRESS.md: Step 2b plus Step 3 PASSED in Anthony Chrome, Step 4a stillsuit pushing (commit c0f3038), Step 5 wake pushing.

## Teach-back: original code

- spellSystem.js lines 89 to 95 build five spells in key order: Sweep, Ribbon, Bloom, Crystallize, Vortex. Update order per frame: clear lights, dispatch keys, update all five, push lights to consumer materials, upload strand and crystal data. Key 2 is hold and release (spellSystem.js lines 196 to 199). Keys 1, 3, 4, 5 are taps.
- Spells 1, 2, 3, 5 share one waterBody.js mesh: 8 strands, 64 spine samples, tube profile and sheet profile. Spell 4 uses crystals.js: pool of 96 prisms, 34 per cast.
- spellLights.js holds 4 pooled lights, filled fresh each frame. Each spell declares RGB plus radius plus intensity through ctx.lights.add(x, y, z, radius, r, g, b, intensity). Ribbon declares zero lights by design (ribbon.js lines 625 to 631). Full overlap declares 5 lights against 4 slots; Vortex declares last and loses its light first. Accepted original behaviour, frozen here.
- Colour lives in few places: WATER_ABSORB plus tint literals in water.fragment.wgsl, ICE_ABSORB plus tint literals in crystal.fragment.wgsl, light RGB at five declaration sites, milkiness in setParams calls. Milkiness mixes the clear body toward the opaque body colour. Absorption gives thin parts a pale tint and thick parts a deep tint through transmit equals exp of minus ABSORB times path. Flipping absorption channel order flips blue water to amber spice with identical geometry.
- Player screen today shows zero spell names. Settings panel (settings.js lines 175 to 180) shows group Spells plus labels Spells, Spell light, Spell spray, Water depth. Spell names live in file header comments and README. Post rows bloom and bloomStrength (settings.js lines 189 and 195 area) belong to post processing and stay untouched.
- warmUp: spellSystem.js lines 311 to 313 await water.warmUp and crystals.warmUp, called from main.js line 181 behind the loading screen. waterBody.js line 362 and crystals.js lines 322 to 327 call whenReady on every spell material. A WGSL typo fails at the loading screen, before play.
- Step 5 already landed in the working tree: spray.fragment.wgsl line 111 albedo now reads vec3f(0.70, 0.49, 0.29), wake albedo matches. The r6 spray companion row is therefore spent. Step 6 touches zero spray lines.

Five abilities, new labels:

| Key | Old | New label | Body |
|---|---|---|---|
| 1 | Sweep | Crescent Surge | sheet strand, crest light |
| 2 | Ribbon | Spice Lash | held tube stream, zero light |
| 3 | Bloom | Spice Blow | column plus crater, two lights |
| 4 | Crystallise | Spice Shards | 34 amber prisms, one light |
| 5 | Vortex | Dust Devil | three helices round player, one light |

## Exact proposed diff

Rule: numeric literals and label text only. Class names, file names, uniform names, registry names, material names, settings keys stay frozen byte for byte. Intensities, radii, alpha, foam, brush values, timings, spray counts stay at original values.

Labels, comment token swaps, rest of line byte identical:
sweep.js:2 Sweep to Crescent Surge. ribbon.js:2 Ribbon to Spice Lash. bloom.js:2 Bloom to Spice Blow. bloom.js:70 Blooms to Spice Blows. crystallize.js:2 and :16 Crystallise to Spice Shards. vortex.js:2 Vortex to Dust Devil. spellSystem.js:116 and :196 Ribbon to Spice Lash. spellSystem.js:240 Bloom to Spice Blow. waterBody.js:46 Vortex to Dust Devil. ribbon.js:480 Bloom to Spice Blow. crystals.js:2 and :160 Crystallise to Spice Shards. crystal.vertex.wgsl:1, crystal.fragment.wgsl:2, crystalPrepass.vertex.wgsl:7 Crystallise to Spice Shards. water.fragment.wgsl:316 Bloom's to Spice Blow's. All sites verified present in the live tree.

Label, player visible: src/core/settings.js:180 old `l: "Water depth"` new `l: "Spice depth"`. Key waterDepthTint and default 1.0 stay frozen.

Colours, file and line, old value, new value:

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

Total: 18 label token swaps plus 1 player visible label plus 17 numeric rows (8 JS, 9 WGSL) across 12 files. Zero files added. Zero identifiers added.

Absorption check, new WATER_ABSORB transmit at path 0.1 m: (0.967, 0.919, 0.771), pale sand edge. Path 0.4 m: (0.873, 0.712, 0.353), amber body. Path 1.0 m: (0.712, 0.427, 0.074), burnt orange core. Gradient direction correct, thin edges stay legible against dunes.

## Amber clipping risk at frozen exposure

Frozen values: sun azimuth 118, elevation 13.0, intensity 4.2, exposure 0.105, AgX tonemap (settings.js lines 19 to 23 and 96). Settings comment records sunlit snow near 12 in linear, landing near AgX normalised 0.79 with curve slope 0.09 per stop. Highlights already sit in the shoulder, so added red energy buys hue shift toward pale peach and white, with little added brightness.

Channel maths, old to new:
- Luminance falls in every tint term: scatterTint deep end 0.729 to 0.676, thin end 0.898 to 0.862, slushAlbedo 0.896 to 0.581, foamAlbedo 0.952 to 0.816. Total energy drops, so whole body whiteout risk stays low.
- Red channel rises hardest in scatterTint: deep end x2.5 (0.40 to 1.0), thin end x1.39 (0.72 to 1.0). The backscatter term carries INV_PI and sun radiance, and the sun itself runs warm at elevation 13. Crest and column head are the washout candidates.
- Light pools keep peak channel 1.0 with identical radius and intensity at all five sites. Peak pool brightness holds steady; hue rotates from blue to amber. Spice Blow crater light intensity 22.0 times env stays the hottest pool.
- Foam red 0.93 to 0.96 and slush red 0.86 to 0.78 roughly cancel. Crest foam over amber body is the screenshot judgement call.
- The saturated r6-b-04 set (foam vec3f(1.0, 0.66, 0.28), scatter green 0.34, milkiness 0.80 and 0.52) stacks red higher and green lower. Rejected here for this gate. It remains the escalation path if the muted set reads washed out over golden dunes.

First dial on washout: scatterTint red 1.0 to 0.85 at water.fragment.wgsl:226, one number, rescreenshot. Second dial: drop the three milkiness rows, keep RGB rows. Exposure and sun stay frozen through every retry.

## Risks

- NaN dt: this diff touches zero dt code. SNOWFLOW_NOTES.md records dt 0 feeding damp and division gave NaN camera roll and a black canvas with live HUD. SpellSystem.update feeds dt to expDamp at spellSystem.js line 178 and to each spell, so the upstream dt guard (commit 4ebf2bc) stays load bearing. Gate casts start from a fresh click, exercising the real dt path.
- Reserved WGSL words: banned as identifiers: patch, filter, pass, sample, type, match, move, final, common, varying outside Babylon dialect. This diff adds zero WGSL identifiers; edits are vec3f literals plus three comment tokens. Existing names WATER_ABSORB, ICE_ABSORB, scatterTint, slushAlbedo, foamAlbedo, deepTint, fa stay as written. A rename touching WGSL code names reopens the patch compile failure from the black scene round and needs the JS uniform list plus setter checked in the same diff.
- warmUp: keep spellSystem warmUp order and every whenReady call frozen. A shader compile error surfaces at warmUp behind the loading screen. Loading screen stuck past normal time equals compile failure until proven otherwise. Check console before screenshot claims. Casts during warmUp can overwrite synthetic strand 0, so gate casts happen after loading completes.
- Stock materials: add zero StandardMaterial. Grep finds zero StandardMaterial in src/spells today. Scene has zero stock lights; a stock material compiles inside render frames and breaks the warmUp pattern from SNOWFLOW_NOTES.md.
- Light pool cap: 5 declarations against 4 slots at full overlap, Dust Devil light drops first. Known original behaviour, accepted for Step 6. Any added light needs its own step.
- Shared shader blast radius: snowSpellLights include reaches terrain. Uniform names, array sizes and includes stay byte identical, so terrain compile stays untouched.
- Leftover blue sources outside this diff: terrain glaze channel shading under Spice Shards, sky LUT reflection at grazing angles. Gate shots name the owner file before any value change here.
- Milkiness lift may read muddy over Step 2b sand. First revert knob: drop the three milkiness rows, keep RGB rows.

## Screenshot gate criteria

Player POV in Anthony Chrome, desert palette live, fresh load, click start, one shot per key plus settings overlay shot. Build success alone proves zero here.

1. Key 1 Crescent Surge: crescent amber, pale crest with foam detail still visible, channel and berms behind it, warm light pool on ground.
2. Key 2 Spice Lash hold then release: stream reads sand and spice in air, shape legible, throw and splash land clean, score lines visible.
3. Key 3 Spice Blow at open ground: column and crater burnt orange, fallout warm, rim separates from terrain, crater pool holds detail at centre.
4. Key 4 Spice Shards at open ground: prisms amber, sandy bases, formation separates from terrain, glaze ground free of ice blue.
5. Key 5 Dust Devil: helices and grains read lifted sand, stripped ring and returned ring visible across fade.
6. Spray matches body colour in every shot (Step 5 spray value 0.70, 0.49, 0.29).
7. Zero blue in bodies, lights, light pools. Sky colour at grazing edges gets a pass and points at sky palette if wrong.
8. Crest and column head hold amber hue with visible detail; flat pale peach or white across the whole crest fails the clipping check.
9. Settings overlay shows Spice depth. Post Bloom rows still read Bloom and Bloom amt. Console shows zero shader errors. First cast of each key runs smooth, warmUp did its job.
10. Terrain, character, camera, shadows match the Step 2b plus Step 3 green shot. HUD alone proves nothing.

Fail path: revert, redo smaller. First redo drops milkiness rows. Second redo splits water rows and crystal rows into two commits, screenshot each.

## Revert point

Last green commit before the Step 6 commit, recorded at apply time. Current chain: Step 4a commit c0f3038 pushing, Step 5 wake pushing with spray and wake albedo changes live in the working tree. Step 6 lands as its own commit and push after Step 4a and Step 5 gates pass. Revert that single Step 6 commit on any gate fail; spell files plus both fragment shaders plus settings.js labels restore from the pre Step 6 green commit.
