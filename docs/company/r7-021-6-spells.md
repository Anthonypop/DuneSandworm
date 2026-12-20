# r7-021 Step 6 spells: line-by-line reader

Verdict: GO as one labels plus numeric literals diff, after Step 4a and Step 5 gates pass. Zero new identifiers. Zero logic change. Edit no source in this note.

Gate context: Step 2b plus Step 3 PASSED in Anthony Chrome, sand dunes, golden ridges, hooded character, footprint track, no black scene. Step 4a stillsuit palette pushing now. Step 5 wake recolour pushing, and spray already reads sand in the current tree, so Step 6 leaves spray alone.

## Teach-back of original code

Read: SNOWFLOW_NOTES.md, PROGRESS.md, r6 spell notes a-04, b-04, c-04, d-04, e-04, f-04, g-04, orig-04, orig-14, orig-24, plus current src/spells, water and crystal shaders, settings, index hint.

- spellSystem.js:89-95 builds five spells in key order: Sweep, Ribbon, Bloom, Crystallize, Vortex. update() at 155-193 clears the light pool first, dispatches input, updates all five, applies lights to outside consumers, then uploads water and crystals. Order is load-bearing per the file header.
- cast() at 211-260: key 1 Sweep takes flat ground aim, key 2 Ribbon is a hold polled in _dispatch(), keys 3 and 4 share an aim ray capped at 22 m, key 5 Vortex centres on the player.
- Spells 1, 2, 3, 5 share one WaterBody mesh, eight strands, tube profile plus sheet profile. Sweep uses PROFILE_SHEET at sweep.js:184. Ribbon, Bloom, Vortex use PROFILE_TUBE. Spell 4 uses CrystalField, 34 prisms per cast per crystallize.js COUNT.
- spellLights.js holds four pooled slots. add(x, y, z, radius, r, g, b, intensity) stores RGB plus intensity times scale. Five declaration sites exist: sweep.js:188, bloom.js:185, bloom.js:189, crystallize.js:97, vortex.js:103. Ribbon declares zero lights. Full overlap declares five lights into four slots, and Vortex declares last, so Vortex loses its slot first. Step 6 adds zero lights and keeps that cost.
- Colour lives in few places. Water body: WATER_ABSORB water.fragment.wgsl:106, scatterTint :226, slushAlbedo :243, foamAlbedo :262, spell-light albedo mix :320. Crystal body: ICE_ABSORB crystal.fragment.wgsl:90, deepTint :164, frost albedo fa :175, spell-light albedo mix :207. JS holds five light RGB triples and milkiness in setParams calls: sweep 0.48, ribbon 0.14, bloom 0.42, vortex 0.88.
- Absorption does the deep colour work. transmit = exp(-WATER_ABSORB * path) at water.fragment.wgsl:191, path clamped 0.01 to 3.0 at :187-190. Current coefficients absorb red fastest, so thick bodies read blue. Inverting the channel order makes thick bodies read amber through the same maths.
- Player screen today shows zero spell names. index.html:178 hint covers click, WASD, F1. settings.js:174-182 Spells group shows Spells, Spell light, Spell spray, Water depth. Names live in header comments. A HUD name list needs new DOM, so it belongs to a UI step. Step 6 fixes names in comments plus the one player-visible settings label.
- warmUp: spellSystem.js:311-314 awaits water.warmUp then crystals.warmUp. waterBody.js:336 and crystals.js:316 exercise real geometry and call whenReady behind the loading screen. finishWarmUp clears that geometry after warm-up frames.
- Frozen frame values: sun azimuth 118, elevation 13.0, intensity 4.2, exposure 0.105 at settings.js:96, AgX tonemap, bloomStrength 0.22. settings.js:92-95 records sunlit snow near 12 linear, landing near AgX normalised 0.79 at this exposure, slope 0.09 per stop.

Name map for Step 6:

| Key | Old | New label | Body |
|---|---|---|---|
| 1 | Sweep | Crescent Surge | sheet crescent, one crest light |
| 2 | Ribbon | Spice Lash | held tube stream, zero lights |
| 3 | Bloom | Spice Blow | column plus crater, two lights |
| 4 | Crystallise | Spice Shards | 34 prisms, one light |
| 5 | Vortex | Dust Devil | three helices round player, one light |

## Exact proposed diff

Rule: label text in comments and one settings string, plus numeric literals. Class names, file names, uniform names, registry names, material names, settings keys, radii, intensities, alpha, timings, brushes, spray counts stay frozen. Post rows bloom and bloomStrength at settings.js:88,98,189,195 belong to post processing. Leave them alone.

Labels, comment token swaps, rest of each line byte identical:
sweep.js:2 Sweep to Crescent Surge. ribbon.js:2 Ribbon to Spice Lash. bloom.js:2 Bloom to Spice Blow. bloom.js:70 Blooms to Spice Blows. crystallize.js:2 and :16 Crystallise to Spice Shards. vortex.js:2 Vortex to Dust Devil. spellSystem.js:116 and :196 Ribbon to Spice Lash. spellSystem.js:240 Bloom to Spice Blow. waterBody.js:46 Vortex to Dust Devil. ribbon.js:480 Bloom to Spice Blow. crystals.js:2 and :160 Crystallise to Spice Shards. crystal.vertex.wgsl:1, crystal.fragment.wgsl:2, crystalPrepass.vertex.wgsl:7 Crystallise to Spice Shards. water.fragment.wgsl:316 Bloom's to Spice Blow's. input.js:26 Ribbon to Spice Lash.

Player-visible label: settings.js:180, old l: "Water depth", new l: "Spice depth". Key waterDepthTint and default stay frozen.

Colours, exact old to new:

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

Excluded on purpose: spray.fragment.wgsl:111 albedo already reads vec3f(0.70, 0.49, 0.29) in the current tree from Step 5 work. r6 notes proposed a spray row against the old pale value. That row is already spent. Touching it again inside Step 6 mixes two steps in one commit.

## Amber clipping risk at frozen exposure

Headline: luminance falls at almost every site, red channel rises hard. Clipping risk moves from white-out to red shoulder saturation with AgX desaturation toward pale gold at cores.

Luminance check, Rec.709 weights, old to new:
sweep light 0.691 to 0.676, down 2 percent. Bloom crater light 0.724 to 0.620, down 14 percent. Bloom head light 0.776 to 0.755, down 3 percent. Shard light 0.755 to 0.689, down 9 percent. Vortex light 0.699 to 0.708, up 1 percent. Scatter deep tint 0.729 to 0.676, down 7 percent. Slush albedo 0.896 to 0.581, down 35 percent. Foam albedo 0.952 to 0.816, down 14 percent. Crystal deep tint 0.691 to 0.642, down 7 percent. Frost albedo 0.911 to 0.625, down 31 percent.

So bloom feed and overall white clipping should ease versus the blue version, since max channel stays 1.0 and green, the heavy luminance channel, drops at most sites. Milkiness lifts push mix toward the darker slush albedo, which also pulls brightness down, at muddiness cost.

Red channel check: light red rises 1.8x to 2.4x site by site. Scatter deep red rises 2.5x. Crystal deep red rises 2.38x. Absorption red transmission at path 0.5 rises from 0.183 to 0.844, a 4.6x lift, while blue transmission falls from 0.844 to 0.273. At path 1.0 red transmission reaches 0.712 against blue 0.074. Thick bellies will go deep orange fast, and thin edges stay pale sand. That gradient is the desired read, with flat saturation as the failure mode on fat bodies.

Worst single site: bloom.js:187 crater light, intensity 22.0 times env, radius 11.0, sitting low at y plus 0.35 so it grazes the crater it lights. Red output there more than doubles against a warm sand albedo and a warm sun. Expect the crater core to ride the AgX shoulder, where slope is already 0.09 per stop at sunlit-snow level, and read pale gold or near white in the centre while the rim holds orange. Gate shot 3 decides. First trim if it clips: bloom crater RGB to 0.92, 0.50, 0.18, keeping intensity 22.0 frozen. Second trim: scatterTint deep end to vec3f(0.92, 0.55, 0.24). Keep exposure 0.105 and sun intensity 4.2 frozen during judgement, per SNOWFLOW_NOTES load-bearing values.

Secondary watch: grazing silhouettes mix sky LUT reflection through Fresnel capped at 0.72, water.fragment.wgsl:288-292. Desert sky reflection there reads pale warm, which suits sand. Any leftover blue at rims points at sky palette, a separate step.

## Risks

- NaN: this diff touches zero dt code, zero division, zero damp calls. SNOWFLOW_NOTES records dt 0 feeding acceleration division, giving NaN camera roll and a black canvas with live HUD. Keep Step 6 clear of controller, camera, and main loop timing. The NaN guard commit 4ebf2bc stays untouched.
- Reserved WGSL words: banned identifiers include patch, filter, pass, sample, type, match, move, final, common. This diff adds zero identifiers. WGSL edits are numeric literals plus three comment tokens. A rename touching WGSL code names would reopen the patch compile failure from the black scene round.
- warmUp: keep spellSystem warmUp order and every whenReady call frozen. A shader compile error surfaces behind the loading screen. Loading screen stuck past normal time counts as compile failure until console proves otherwise.
- Stock materials: add zero StandardMaterial. Scene carries zero stock lights, and stock material first compile lands inside render frames, breaking the warmUp pattern from SNOWFLOW_NOTES root cause 3.
- Milkiness lift may read muddy over golden sand, ribbon most of all since its stream is thin and fast. First revert knob: drop the three milkiness rows, keep RGB and absorption rows, screenshot again.
- Spell 4 glaze brush writes the terrain ice channel. Terrain shader owns that ground colour. Warm shards over a cold slick patch would show in gate shot 4 and point at a terrain step outside this diff.
- Light pool stays four slots. Overlapping casts still drop the fifth declared light. Colour change leaves that behaviour identical.
- Settings label swap is string only. Renaming keys such as waterDepthTint, spellLight, or post bloom would break saved settings and uniform wiring for zero player gain.

## Screenshot gate criteria

Player POV in Anthony Chrome, desert palette live, Step 4a and Step 5 already gated. One shot per key plus F1 overlay shot.

1. Key 1 Crescent Surge: amber crescent, pale crest, channel and berms visible, warm light pool on sand, red core holds hue with zero flat white band.
2. Key 2 Spice Lash hold then release: stream reads sand and spice through the figure-eight, throw and splash land clean, score lines visible, body separates from dunes at distance.
3. Key 3 Spice Blow on open ground: burnt orange column, crater rim separates from terrain, fallout warm, crater core pale gold at worst with orange rim intact. Flat white core fails the shot and triggers the crater RGB trim above.
4. Key 4 Spice Shards on open ground: amber prisms, sandy bases, pale tips, formation separates from terrain, glaze ground free of ice blue.
5. Key 5 Dust Devil: helices and grains read lifted sand, stripped ring and returned ring visible across fade, character legible inside the column.
6. Spray colour matches body colour in every shot, confirming Step 5 spray value carries Step 6 bodies.
7. Zero blue inside bodies, light pools, and fallout. Sky reflection at grazing rims gets a pass.
8. F1 overlay shows Spice depth in the Spells group, Post rows still read Bloom and Bloom amt. Console shows zero shader errors. First cast of each key runs smooth, proving warmUp covered both materials.
9. Terrain, character, camera, shadows, footprint track match the Step 2b plus Step 3 green shot. HUD alone proves nothing.

Fail path: revert to the point below, redo smaller. First redo drops milkiness rows. Second redo splits water rows and crystal rows into two commits with a screenshot each. Third redo applies the crater RGB trim before any exposure talk.

## Revert point

Last green commit before Step 6, recorded at push time. Known chain from PROGRESS.md: Step 2b cbfb94a, Step 3 86ed9a8, Step 3b d9bf293, NaN guard 4ebf2bc, Step 4a c0f3038, Step 5 wake commit pending gate. Step 6 lands as its own commit and push only after Step 4a and Step 5 gates pass, so the revert target is the gated Step 5 head. Revert means restoring that head whole, since every Step 6 row is a literal or label with zero state migration.
