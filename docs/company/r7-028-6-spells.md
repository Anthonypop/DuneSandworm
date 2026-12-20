# R7-028 Step 6 spells: revert plan

Role: revert planner. Proposal only, zero source edits in this note.
Gate state taken from task brief plus PROGRESS.md: Step 2b palette trim and Step 3 UI reskin passed in Anthony Chrome, sand dunes, golden ridges, hooded character, footprint track, no black scene. Step 4a stillsuit palette pushing, commit c0f3038 per PROGRESS.md. Step 5 wake recolour pushing, hash still to record.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r4-21-spells.md, r6-orig-04, r6-orig-14, r6-orig-24, r6-a-04, r6-b-04, r6-c-04, r6-d-04. Code read in current tree: src/spells/ all ten files skimmed with light and setParams lines checked exact, water.fragment.wgsl, crystal.fragment.wgsl, spray.fragment.wgsl lines 100 to 145, settings.js, index.html hint, tonemap settings.
Consensus pick: r6-a-04 / r6-c-04 / r6-orig-24 shader values, r6-orig-04 light values and settings labels. One gap fixed here: r6-orig-04 omitted ICE_ABSORB, so crystal transmit would have stayed cyan. This plan includes crystal.fragment.wgsl line 90.

## Teach-back of original code

- spellSystem.js owns five spells, keys 1 to 5, key 2 hold and release, keys 1, 3, 4, 5 tap. Update order per frame: clear light pool, dispatch input, update spells, upload water and crystals. Order is load-bearing per spellSystem.js lines 5 to 16.
- Key 1 Sweep: one sheet strand, crest wave, plough brushes, crest spray, one light radius 9.5 strength 13.0 times envelope, milkiness 0.48 at sweep.js:184.
- Key 2 Ribbon: one tube strand held from hand, thrown on release, milkiness 0.14 at ribbon.js:622, zero lights by design at ribbon.js:625 to 631. Sun alone sells it. Keep zero lights.
- Key 3 Bloom: one tube column at aim point, crater plus fallout, milkiness 0.42 at bloom.js:179, two lights, crater radius 11.0 strength 22.0, head radius 7.5 strength 9.0.
- Key 4 Crystallise: crystal pool, 34 prisms per cast, long lived, one light radius 7.5 at crystallize.js:97, strength from form and ember terms.
- Key 5 Vortex: three helix tube strands round player, milkiness 0.88 at vortex.js:191, one light radius 9.0 strength 9.0.
- Keys 1, 2, 3, 5 share one water body, eight strands, one ShaderMaterial in waterBody.js. Colour for all four lives in water.fragment.wgsl: WATER_ABSORB line 106, scatterTint line 226, slushAlbedo line 243, foamAlbedo line 262, own-light albedo mix line 320. One palette recolours all four. Per-spell split needs new uniforms, setters and warmUp checks, so it waits for a later step.
- Key 4 colour lives in crystal.fragment.wgsl: ICE_ABSORB line 90, deepTint line 164, frost albedo fa line 175, own-light albedo mix line 207.
- Absorption logic: transmit equals exp(-ABSORB * path). Old triples eat red first, blue survives, body reads teal or blue. Flipped triples eat blue first, red survives, body reads amber. Path maths, radius taper, alpha, Fresnel cap 0.72 all stay frozen.
- Milkiness mixes clear body toward opaque slushAlbedo. Foam mixes toward foamAlbedo. Warm values in those same slots give sand mass and pale dust crest with zero logic change.
- Spell lights pool at four in spellLights.js. Each spell declares position, radius, RGB, strength per frame. This plan changes RGB triples only. Radius, strength, envelope, position stay frozen.
- Spray already reads warm in current tree: spray.fragment.wgsl:111 albedo vec3f(0.70, 0.49, 0.29), landed with Step 5 work. Step 6 leaves spray untouched. One less file in the revert surface.
- warmUp: main.js:181 awaits spells.warmUp behind loading screen. spellSystem.js:311 to 313 awaits water.warmUp and crystals.warmUp. waterBody.js:362 and crystals.js:322 to 327 call whenReady on real geometry, both water profiles plus crystal, depth and prepass materials. finishWarmUp runs after warm-up frames at main.js:201.
- Display labels today: settings.js:175 to 180 group Spells, labels Spells, Spell light, Spell spray, Water depth. index.html:178 hint lists click, WASD, F1 only. Ability names appear on screen nowhere yet. README lines 149 to 163 still name the old five. README sits outside the game gate, update in same commit or leave for docs pass, either way record the choice in commit message.
- Frozen frame values: sun azimuth 118, elevation 13.0, intensity 4.2, exposure 0.105 at settings.js:23 and settings.js:96, AgX tonemap. Step 6 touches zero of these.

## Exact proposed diff

Rule per SNOWFLOW_NOTES safe diff rules: labels plus numeric literals only, zero new identifiers, zero logic change. Class names Sweep, Ribbon, Bloom, Crystallise, Vortex stay. File names stay. Uniform names stay, including waterDepthTint. Settings keys showSpells, spellLight, spellSpray, waterDepthTint stay. DOM id hint stays. Material names stay.

### Names

| Key | Old | New display name |
|---|---|---|
| 1 | Sweep | Crescent Surge |
| 2 | Ribbon | Spice Lash |
| 3 | Bloom | Spice Blow |
| 4 | Crystallise | Spice Shards |
| 5 | Vortex | Dust Devil |

### Label rows, 11 edits

| File:line | Old | New |
|---|---|---|
| index.html:178 | click to look · wasd to move · f1 for settings | click to look · wasd · 1 Crescent Surge · 2 Spice Lash hold · 3 Spice Blow · 4 Spice Shards · 5 Dust Devil · f1 |
| src/core/settings.js:175 | group: "Spells" | group: "Abilities" |
| src/core/settings.js:177 | l: "Spells" | l: "Abilities" |
| src/core/settings.js:178 | l: "Spell light" | l: "Ability light" |
| src/core/settings.js:179 | l: "Spell spray" | l: "Sand spray" |
| src/core/settings.js:180 | l: "Water depth" | l: "Sand depth" |
| src/spells/sweep.js:2 | Spell 1, Sweep (comment) | Spell 1, Crescent Surge (comment) |
| src/spells/ribbon.js:2 | Spell 2, Ribbon (comment) | Spell 2, Spice Lash (comment) |
| src/spells/bloom.js:2 | Spell 3, Bloom (comment) | Spell 3, Spice Blow (comment) |
| src/spells/crystallize.js:2 | Spell 4, Crystallise (comment) | Spell 4, Spice Shards (comment) |
| src/spells/vortex.js:2 | Spell 5, Vortex (comment) | Spell 5, Dust Devil (comment) |

Hint length risk: 10px font, 0.24em letter spacing, uppercase transform. New hint runs near 110 characters, roughly 900px wide, fine on desktop Chrome gate, tight on narrow windows. Gate shot checks overflow. Fallback row ready: click to look · wasd to move · 1-5 sand and spice · f1 for settings. Swapping to fallback counts as a label-only follow-up commit.

### Water shader rows, keys 1, 2, 3, 5

File src/shaders/water.fragment.wgsl.

| Line | Old literal | New literal |
|---|---|---|
| 106 WATER_ABSORB | vec3f(3.40, 0.72, 0.34) | vec3f(0.34, 0.85, 2.60) |
| 226 scatterTint | mix(vec3f(0.40, 0.80, 1.0), vec3f(0.72, 0.94, 1.0), exp(-path * 1.6)) | mix(vec3f(1.0, 0.62, 0.28), vec3f(1.0, 0.85, 0.58), exp(-path * 1.6)) |
| 243 slushAlbedo | vec3f(0.86, 0.90, 0.96) | vec3f(0.78, 0.55, 0.30) |
| 262 foamAlbedo | vec3f(0.93, 0.955, 0.99) | vec3f(0.96, 0.80, 0.55) |
| 320 own-light albedo | mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), input.vMilk) | mix(vec3f(1.0, 0.62, 0.25), vec3f(0.95, 0.80, 0.55), input.vMilk) |

Transmit check with new WATER_ABSORB: path 0.2 gives (0.934, 0.844, 0.595), pale warm edge. Path 0.5 gives (0.844, 0.654, 0.273), clear amber. Path 1.0 gives (0.712, 0.427, 0.074), deep spice core. Gradient runs pale edge to deep core, same shape as original teal gradient, hue flipped.

### Crystal shader rows, key 4

File src/shaders/crystal.fragment.wgsl.

| Line | Old literal | New literal |
|---|---|---|
| 90 ICE_ABSORB | vec3f(2.35, 0.60, 0.24) | vec3f(0.28, 0.75, 2.20) |
| 164 deepTint | mix(vec3f(0.42, 0.74, 1.0), vec3f(0.86, 0.95, 1.0), exp(-path * 2.5)) | mix(vec3f(1.0, 0.58, 0.20), vec3f(1.0, 0.84, 0.52), exp(-path * 2.5)) |
| 175 fa | vec3f(0.88, 0.915, 0.965) | vec3f(0.92, 0.72, 0.42) |
| 207 own-light albedo | mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost) | mix(vec3f(1.0, 0.55, 0.18), vec3f(0.95, 0.78, 0.50), frost) |

Transmit check with new ICE_ABSORB: path 0.4 gives (0.894, 0.741, 0.415), honey. Path 0.8 gives (0.799, 0.549, 0.172), amber. Path 1.4 gives (0.676, 0.350, 0.046), deep spice at thick base seen edge-on.

### Light RGB rows, strength and radius frozen

| File:line | Old RGB | New RGB | Frozen beside it |
|---|---|---|---|
| src/spells/sweep.js:190 | 0.42, 0.74, 1.0 | 1.0, 0.70, 0.38 | radius 9.5, strength 13.0 * env |
| src/spells/bloom.js:187 crater | 0.44, 0.78, 1.0 | 1.0, 0.55, 0.16 | radius 11.0, strength 22.0 * env |
| src/spells/bloom.js:191 head | 0.55, 0.82, 1.0 | 1.0, 0.72, 0.32 | radius 7.5, strength 9.0 * env |
| src/spells/crystallize.js:97 | 0.52, 0.80, 1.0 | 1.0, 0.60, 0.20 | radius 7.5, strength k * (1 + ember) |
| src/spells/vortex.js:105 | 0.46, 0.74, 1.0 | 1.0, 0.68, 0.34 | radius 9.0, strength 9.0 * env |
| src/spells/ribbon.js | zero lights | zero lights | whole file untouched |

Total diff surface: 11 label rows, 5 water rows, 4 crystal rows, 5 light rows. 25 rows across 11 files. Every row carries its own inverse in the Old column. Revert equals restoring Old values row by row, or one git revert of the Step 6 commit where history allows.

## Amber clipping risk at frozen exposure

Exposure 0.105, sun intensity 4.2, AgX, all frozen. Settings comment at settings.js:93 to 95: sunlit snow near 12 linear lands near AgX 0.79, slope 0.09 per stop, shoulder close above. Sand albedo already warm and bright after Step 2b, so spell bodies sit against a bright warm field with little headroom in red.

- Peak channel stays 1.0 in every light row, same as original blue peak. Luminance by Rec.709 weights: Sweep light 0.691 to 0.741, plus 7 percent. Bloom crater 0.724 to 0.618, minus 15 percent. Bloom head 0.776 to 0.751, minus 3 percent. Crystallise 0.755 to 0.656, minus 13 percent. Vortex 0.699 to 0.723, plus 3 percent. Light pools gain little total energy. Risk concentrates in red channel saturation, hue washing toward pale yellow-white inside the AgX shoulder.
- scatterTint red jumps 0.40 to 1.0 deep, 0.72 to 1.0 pale. Internal scatter term at water lines 227 to 229 scales with sun times INV_PI times scatterTint times backScatter. Looking into the sun through a thin crest, red scatter runs 2.5 times original red. Green holds near original, blue drops hard. Crest pixels can clip red first and read cream instead of amber, worst on Crescent Surge crest and Spice Blow head where foam, slush and own-light stack on scatter.
- Albedos stay under 1.0: slush 0.78 red, foam 0.96 red, fa 0.92 red. Diffuse sand mass keeps headroom. Foam crest at 0.96 red under direct sun plus subsurface term is the second clipping candidate.
- deepTint red 1.0 with through-scatter multiplier 1.6 at crystal line 165. Backlit Spice Shards tips can blow to pale gold. Facet contrast should survive, flat white facets count as fail.
- Bloom threshold sits at exposed 1.0 per postChain comment. Amber crests crossing threshold add bloom halo, pretty at low amount, soup at high amount. Gate shot judges halo width.
- Mitigation ladder, one literal per follow-up commit, in order: scatterTint deep red 1.0 to 0.85; foamAlbedo red 0.96 to 0.88; deepTint deep red 1.0 to 0.88; Sweep light green 0.70 to 0.62. Exposure and sun stay frozen through every rung. Full revert only after ladder fails or a compile or black-scene break appears.
- Opposite risk, mud: slush 0.78, 0.55, 0.30 against Step 2b sand may read same-value brown, Dust Devil milkiness 0.88 leans hardest on slush. Separation comes from foam crest, light pool and motion. Gate shot at rest plus mid-cast decides.

## Risks

- NaN: Step 6 touches zero dt code, zero division, zero damp calls. Cast timing, envelopes, spin, drain keep original dt flow. NaN guard commit 4ebf2bc already clamps the one dt division in controller. Black canvas at gate points at compile failure or title-gate flow, palette literals cleared by inspection first. Gate shots start from clicked, running game, matching Step 2b and Step 3 gate method.
- Reserved WGSL words: banned identifiers patch, filter, pass, sample, type, match, move, final, common, plus varying outside Babylon dialect, per SNOWFLOW_NOTES. This diff adds zero identifiers in WGSL or JS. Existing names WATER_ABSORB, ICE_ABSORB, scatterTint, slushAlbedo, foamAlbedo, deepTint, fa all stay. New display names live in HTML text, JS strings and comments, clear of WGSL. A typo turning a literal row into a new identifier breaks compile, warmUp rejects behind loading screen, loud and early. Diff review greps added lines for banned whole words before push.
- warmUp: zero new materials, zero new uniforms, zero new pipelines. Existing warmUp compiles the exact two shaders this diff recolours, both water profiles plus crystal set. First cast of each key at gate must run hitch-free, proof warmUp coverage held.
- Stock materials: zero Babylon StandardMaterial enters. Water, crystal, spray keep custom WGSL ShaderMaterial with whenReady gates. Scene still holds zero stock lights, spell lights stay uniform arrays.
- Shared palette: keys 1, 2, 3, 5 read one amber family. Spice Lash milkiness 0.14 leans on absorption and scatter, Dust Devil milkiness 0.88 leans on slush, so reads still separate by opacity. Accept for Step 6.
- Sky reflection leftover: Fresnel sky mix at water line 298 caps at 0.72 times (1 - milk * 0.88). Spice Lash milk 0.14 leaves up to 0.63 sky mix at silhouette, blue rim possible at grazing against sky. Crystal Fresnel line 190 similar, smaller area. Gate shots include one grazing-angle frame per key 2 and key 4. Blue rim counts as watch item first, fail only when body reads blue overall. Fix belongs to sky or Fresnel step, outside this diff.
- Glaze leftover: Spice Shards glaze brush writes deformation ice channel, terrain shader renders it. Warm terrain palette from Step 2b should carry it. Gate shot checks ground patch under shards for ice-blue.
- Label overflow: hint row risk covered above with fallback row ready.
- Settings label Sand depth still drives waterDepthTint uniform, absorption scale. Name matches new read, maths unchanged. Slider range 0 to 3 frozen.

## Screenshot gate criteria

Player POV in Anthony Chrome, clicked in, running game, exposure and sun at defaults. Six shots minimum: idle plus one per key, key 2 gets hold and release frames, seven total.

1. Idle: terrain, sky, character, footprint track match Step 2b plus Step 3 green shot. Hint shows five new names, zero overflow, zero wrap clipping.
2. Key 1 Crescent Surge mid-run: amber crest, pale dust foam edge, sand channel and berms behind, warm light pool at crest, crest red holds saturation with visible gradation, zero flat cream band.
3. Key 2 Spice Lash hold plus release: amber stream in hand, thrown arc reads spice against sky and sand, zero light pool under it, grazing rim checked for blue.
4. Key 3 Spice Blow at burst and fallout: burnt orange column, crater rim lit warm, fallout curtain sandy, bloom halo narrow, column head keeps orange gradation.
5. Key 4 Spice Shards full growth: amber prisms, honey edges, sandy bases, warm ember pool, ground patch warm, zero ice blue anywhere, backlit facet keeps gradation.
6. Key 5 Dust Devil hold: sand helices round player, grains sandy, warm light at body, strip ring visible, helices separate from dune value behind.
7. F1 panel: Abilities group, labels Abilities, Ability light, Sand spray, Sand depth. Sliders still move values.
8. Zero black canvas, zero blue spell body, zero white foam crest, zero console shader errors, first cast per key hitch-free.

Pass: all seven frames warm, names visible, gradation alive at crests. Watch: thin blue grazing rim, mild cream at crest centre, hint tight to window edge. Fail: black frame, blue body, flat white crest, missing names, shader error, first-cast hitch. Fail routes to mitigation ladder for colour, fallback row for hint, full revert for compile or black scene.

## Revert point and procedure

- Record before applying: hash of last gated green commit (Step 5 gate hash once parent confirms, Step 4a c0f3038 on record in PROGRESS.md), plus sha256 of the 11 touched files, plus a copy of those 11 files in a dated snapshot folder outside src. Local tree today carries uncommitted Step 2 to 5 work over a single Init commit, so plain git revert may lack a clean target in this checkout. Snapshot copy is the reliable revert point here. Remote history with per-step commits gives git revert as second path.
- Apply Step 6 as one isolated commit, 25 rows, zero other files. Commit message lists gate shots pending. Push only after Step 4a and Step 5 gates pass, per one-system-at-a-time rule.
- Full revert: restore 11 snapshot files, or git revert the Step 6 commit, then rerun idle plus key 1 gate shot to prove green state back. Labels and literals travel together.
- Partial revert tiers, each its own commit: tier A labels only, 11 rows, for hint or settings trouble. Tier B lights only, 5 rows, for light pool colour trouble. Tier C water shader only, 5 rows. Tier D crystal shader only, 4 rows. Tier order keeps a working game at every stop, since every tier restores original literals with zero identifier change.
- Colour tuning before revert: mitigation ladder above, one literal per commit, gate shot after each rung. Revert triggers: compile failure, black scene, blue body surviving ladder, crest clipping surviving two ladder rungs.
- After revert or pass, record outcome hash and gate verdict in PROGRESS.md same day, matching Step 2b and Step 3 log style.
