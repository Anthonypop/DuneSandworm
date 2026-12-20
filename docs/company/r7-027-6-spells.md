# R7-027 Step 6 spells: screenshot gate design

Role: screenshot gate designer. Scope: rename and recolour five spells to Crescent Surge, Spice Lash, Spice Blow, Spice Shards, Dust Devil. Labels plus numeric literals only. Zero new identifiers. Zero source edits in this note.

Gate context: Step 2b palette trim plus Step 3 UI reskin PASSED in Anthony Chrome (sand dunes, golden ridges, hooded character, footprint track, lit scene). Step 4a stillsuit palette pushing now, commit c0f3038 per PROGRESS.md. Step 5 wake recolour pushing. Step 6 waits behind those gates and takes its own commit, push, and screenshot gate.

Verdict: ready to land as one diff once Step 4a and Step 5 gates pass, using the r6 consensus values below, with the spray row dropped because the current tree already carries sandy spray.

## Teach-back: original code

Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, docs/company/r6-a-04.md, r6-c-04.md, plus current src/spells/*.js, src/shaders/water.fragment.wgsl, crystal.fragment.wgsl, spray.fragment.wgsl, src/core/settings.js, src/post/postChain.js, index.html. Every old value in the table below was rechecked against the live tree on Dec 20.

- spellSystem.js builds five spells in key order: Sweep, Ribbon, Bloom, Crystallize, Vortex. Keys 1, 3, 4, 5 fire on tap. Key 2 holds and releases. Frame order: clear lights, dispatch keys, update spells, upload. Brushes land before terrain simulation, so a mark cut this frame deforms this frame.
- Spells 1, 2, 3, 5 share one waterBody.js mesh: 8 strands, 64 spine samples, tube profile plus sheet profile. Spell 4 uses crystals.js: pool of 96 prisms, 34 planted per cast.
- spellLights.js pools 4 lights. Declarations per frame: Sweep 1, Ribbon 0 by design (ribbon.js lines 625 to 631), Bloom 2, Crystallize 1, Vortex 1. Full overlap asks for 5 lights against a cap of 4, and Vortex declares last, so its light drops first. Accepted, unchanged.
- Colour lives in five places: WATER_ABSORB plus tint literals in water.fragment.wgsl, ICE_ABSORB plus tint literals in crystal.fragment.wgsl, light RGB at five JS declaration sites, milkiness in setParams calls, spray albedo in spray.fragment.wgsl.
- The recolour trick is the absorption flip. Transmit equals exp(-ABSORB times path). Original water absorbs red first, vec3f(3.40, 0.72, 0.34), and leaves teal. Spice absorbs blue first and leaves amber. Thin edges stay pale sand, thick cores go burnt orange, from the same path maths.
- Player screen today shows zero spell names. index.html line 178 hint covers movement plus settings. settings.js lines 175 to 180 show group Spells with labels Spells, Spell light, Spell spray, Water depth. Names live in comments today. HUD wiring of the five new names belongs to a later UI step.
- warmUp: spellSystem.js lines 311 to 313 await water.warmUp and crystals.warmUp. waterBody.js line 362 and crystals.js lines 322 to 327 gate every spell material with whenReady behind the loading screen. Both strand profiles stand through warm-up frames.
- Spray check: spray.fragment.wgsl line 111 already reads vec3f(0.70, 0.49, 0.29) in the current tree. The r6 spray row is already satisfied by the Step 5 wake work. Step 6 leaves that line alone and the gate verifies spray colour on screen.

Five abilities, keys frozen:

| Key | Old | New label | Body |
|---|---|---|---|
| 1 | Sweep | Crescent Surge | sheet strand, crest light, LIFE 2.4 s |
| 2 | Ribbon | Spice Lash | held tube stream, zero light |
| 3 | Bloom | Spice Blow | column plus crater, two lights, LIFE 1.75 s |
| 4 | Crystallise | Spice Shards | 34 prisms, one light, PLANT_TIME 0.85 s |
| 5 | Vortex | Dust Devil | three helices round player, one light, RAMP 0.55 s, HOLD 3.0 s, FADE 1.1 s |

## Exact proposed diff

Rule from SNOWFLOW_NOTES.md safe diff rules: numeric literals and label text only. Class names, file names, uniform names, registry names, material names, settings keys stay frozen. Settings keys bloom and bloomStrength belong to post processing. Leave them alone. Sun azimuth 118, elevation 13.0, intensity 4.2, exposure 0.105 stay frozen.

Labels, comment token swaps, rest of each line byte identical:
sweep.js:2 Sweep to Crescent Surge. ribbon.js:2 Ribbon to Spice Lash. bloom.js:2 Bloom to Spice Blow. bloom.js:70 Blooms to Spice Blows. crystallize.js:2 and :16 Crystallise to Spice Shards. vortex.js:2 Vortex to Dust Devil. spellSystem.js:116 and :196 Ribbon to Spice Lash. spellSystem.js:240 Bloom to Spice Blow. waterBody.js:46 Vortex to Dust Devil. ribbon.js:480 Bloom to Spice Blow. crystals.js:2 and :160 Crystallise to Spice Shards. crystal.vertex.wgsl:1, crystal.fragment.wgsl:2, crystalPrepass.vertex.wgsl:7 Crystallise to Spice Shards. water.fragment.wgsl:316 Bloom's to Spice Blow's.

Labels, player visible, settings.js label text only, keys frozen:

| File, line | Old | New |
|---|---|---|
| settings.js:177 | l: "Spells" | l: "Abilities" |
| settings.js:178 | l: "Spell light" | l: "Spice light" |
| settings.js:179 | l: "Spell spray" | l: "Sand spray" |
| settings.js:180 | l: "Water depth" | l: "Spice depth" |

Group label at settings.js:175 moves from "Spells" to "Abilities" in the same commit so the panel reads consistently. Key waterDepthTint and default 1.0 stay frozen.

Colours, JS, RGB and milkiness only. Radius, intensity, alpha, timing frozen:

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

Colours, WGSL, numeric literals only, identifiers frozen:

| Site | Old | New |
|---|---|---|
| water.fragment.wgsl:106 WATER_ABSORB | vec3f(3.40, 0.72, 0.34) | vec3f(0.34, 0.85, 2.60) |
| water.fragment.wgsl:226 scatterTint | vec3f(0.40, 0.80, 1.0) to vec3f(0.72, 0.94, 1.0) | vec3f(1.0, 0.62, 0.28) to vec3f(1.0, 0.85, 0.58) |
| water.fragment.wgsl:243 slushAlbedo | vec3f(0.86, 0.90, 0.96) | vec3f(0.78, 0.55, 0.30) |
| water.fragment.wgsl:262 foamAlbedo | vec3f(0.93, 0.955, 0.99) | vec3f(0.96, 0.80, 0.55) |
| water.fragment.wgsl:320 light albedo | mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), input.vMilk) | mix(vec3f(0.85, 0.50, 0.22), vec3f(0.92, 0.74, 0.48), input.vMilk) |
| crystal.fragment.wgsl:90 ICE_ABSORB | vec3f(2.35, 0.60, 0.24) | vec3f(0.28, 0.75, 2.20) |
| crystal.fragment.wgsl:164 deepTint | vec3f(0.42, 0.74, 1.0) to vec3f(0.86, 0.95, 1.0) | vec3f(1.0, 0.58, 0.20) to vec3f(1.0, 0.84, 0.52) |
| crystal.fragment.wgsl:175 fa | vec3f(0.88, 0.915, 0.965) | vec3f(0.80, 0.60, 0.36) |
| crystal.fragment.wgsl:207 light albedo | mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost) | mix(vec3f(0.90, 0.52, 0.20), vec3f(0.88, 0.68, 0.42), frost) |

Totals: 18 comment swaps, 5 label swaps, 17 numeric lines across 8 files. Zero logic, zero timing, zero geometry, zero brush values, zero new identifiers.

## Amber clipping risk at frozen exposure

Exposure stays 0.105 with AgX tonemap and contrast 1.14 (settings.js lines 92 to 98). The settings comment records sunlit snow near 12 linear, landing near AgX normalised 0.79 at this exposure, slope 0.09 per stop. Lit sand already sits high on the shoulder. Headroom above sunlit terrain is thin, and Step 6 pushes red energy upward in three stacked ways:

1. Light RGB red channel rises from 0.42 to 0.55 range up to 1.0 at all five declaration sites. Red light energy roughly doubles while blue falls to 0.20 to 0.38. Intensities stay at original values, peak 22.0 times env in the Spice Blow crater (bloom.js:187), 13.0 times env at the Crescent Surge crest (sweep.js:190).
2. scatterTint red rises 0.40 to 1.0, a 2.5x multiplier on the through-scatter term, and milkiness lifts (0.48 to 0.60, 0.14 to 0.34, 0.42 to 0.54) raise the (0.55 + 1.3 times vMilk) factor plus the slush mix weight vMilk times 0.85.
3. foamAlbedo red stays near 0.96, so foam and crest edges start close to the shoulder before spell light adds on top.

Expected failure shape: red channel saturates first, crest and column head flatten toward pale yellow-white, amber hue separation from golden dunes collapses, and the body reads as bright sand glare. Blue clipping risk is gone by construction. Bloom risk stays low: postChain.js line 393 sets the bloom knee threshold at 3.0 exposed units, roughly 28.6 linear before exposure, reached by sun disc, glints, and lit spray. Amber bodies reach that knee only at glint pixels and at the crater light pool centre. A wide bloom halo in a gate shot signals red runaway, and the fix route is milkiness first, light RGB second, exposure never.

Highest risk shots in order: Spice Blow crater pool (intensity 22.0), Crescent Surge crest (sheet plus foam plus crest light), Spice Shards tips (deepTint red 1.0 plus ember light). Dust Devil carries the lowest risk: milkiness already 0.88, light intensity 9.0, body reads lifted sand by design. Spice Lash carries zero light, so its risk is muddiness against sand, the opposite failure.

First revert knob if clipping or mud shows: drop the three milkiness rows, keep every RGB row. Second knob: scale light RGB red from 1.0 down to 0.85 at bloom.js:187 and sweep.js:190 only. Exposure, sun, and tonemap stay frozen through both knobs.

## Risks

- NaN dt: this diff touches zero dt code. Keep it that way. SNOWFLOW_NOTES.md root cause 1: dt 0 fed into controller division gave NaN camera roll, a black canvas, and a live HUD. NaN guard commit 4ebf2bc already clamps the one dt division. A black gate shot with live HUD points at dt handling first, ahead of spell colours. HUD alone proves nothing.
- Reserved WGSL words: banned as identifiers: patch, filter, pass, sample, type, match, move, final, common, varying outside Babylon dialect. This diff adds zero identifiers, so risk sits near zero. Current grep hits sit inside comments and compile fine. Keep WGSL edits to literals plus the three crystal comment tokens plus water.fragment.wgsl:316. One reserved name kills terrain compile and warmUp rejects, per root cause 2.
- warmUp: keep spellSystem warmUp order and every whenReady call frozen. A WGSL typo in either fragment shader surfaces as a loading screen stuck past normal time, since whenReady rejects behind the boot screen. Build success proves zero shader validity. Console check comes before screenshot claims. Casts stay out of the warm-up window, since warm-up frames draw synthetic strand profiles.
- Stock materials: add zero Babylon StandardMaterial. The scene carries zero stock lights, and a stock material first compiles inside a render frame, repeating root cause 3. Spell bodies keep custom WGSL with whenReady gates.
- Shared includes: lib/spellLights.wgsl and lib/shading.wgsl feed terrain too. This diff leaves includes, uniforms, and varyings byte identical. Any edit there widens blast radius to terrain. Frozen.
- Leftover blue sources outside this diff: the glaze brush channel under Spice Shards renders through the terrain shader, and grazing Fresnel rims sample the sky LUT. Gate shots check both. Fixes route to terrain and sky owners in their own steps.
- Shared body: keys 1, 2, 3, 5 share one palette, so Spice Lash and Dust Devil read the same amber family. Accepted for Step 6. Splitting palettes needs uniforms plus setters plus warmUp checks, a later step.
- Separation risk: amber bodies over golden dunes can vanish by hue match. Saturation and value contrast carry the read: thick cores darker and more saturated than adjacent sand, pale crest lighter. The gate pixel checks below test exactly this.

## Screenshot gate criteria

Venue: Anthony Chrome, player POV, Step 4a and Step 5 palette live. Anthony Windows browser serves screenshot gates only. One session, fixed sequence, shots labelled step6-key1 through step6-key5 plus step6-f1 plus step6-baseline.

Setup, before any cast:
1. Fresh load. Loading screen completes at normal pace. Console shows zero shader errors. Scene lit from spawn, character centre, dunes and golden ridges match the Step 2b plus Step 3 green shot.
2. F1 panel shot first: group Abilities, labels Spice light, Sand spray, Spice depth visible. Post labels Bloom and Bloom amt unchanged. Exposure reads 0.105, tonemap agx. Close panel, defaults untouched.
3. Baseline shot on open flat sand facing downhill with sunlit slope in frame, before casting. This frame anchors terrain colour for separation checks.

Cast shots, same open ground, camera behind character, spell body filling centre third of frame:
1. Key 1 Crescent Surge: shoot near 0.6 to 1.0 s after tap, env at peak before fall starts at life01 0.55. Pass: amber crescent, pale crest with visible foam breakup, warm light pool on ground, channel and berms behind. Fail: crest flat white across the full arc, blue anywhere in body or pool, crescent lost against dune hue.
2. Key 2 Spice Lash: hold near 1 s, shoot held stream, release, shoot throw plus splash. Pass: sand and spice stream legible in air, figure shape readable against sky and sand, splash warm, score lines on ground. Fail: stream reads clear glass or pale blue, stream invisible against sand.
3. Key 3 Spice Blow: shoot near 0.5 to 0.9 s, env peak between rise end 0.44 s and drop start 0.95 s. Pass: burnt orange column, crater rim separates from terrain, fallout curtain warm, crater pool amber with gradient falloff. Fail: column head or crater centre flat white over a wide area, wide bloom halo, blue fallout.
4. Key 4 Spice Shards: shoot near 1.2 to 1.6 s, after PLANT_TIME 0.85 s with prisms at full height. Pass: amber prisms, pale gold tips, sandy bases, formation separates from terrain, glaze ground patch warm. Fail: ice blue prisms, ice blue glaze patch, tips clipped flat white across the whole cluster.
5. Key 5 Dust Devil: shoot during HOLD, 1.0 to 3.0 s after tap, plus one frame in FADE. Pass: lifted sand helices and grains round player, strip ring and return ring visible across fade. Fail: blue helices, rings invisible, body reads smoke grey.

Pixel checks on each cast shot, sampled with an eyedropper on the saved PNG:
- Body core pixel: R greater than G greater than B, with R minus B at least 60 on an 0 to 255 scale. This proves amber hue with saturation headroom.
- Crest or tip pixel: R below 250, or clipped pixels cover under 5 percent of the body silhouette. This proves the shoulder kept texture.
- Adjacent sand pixel beside the body: body core differs from sand by at least 25 in R minus B, or by at least 30 in value. This proves separation from golden dunes.
- Light pool pixel on ground: R greater than G greater than B. Any pool pixel with B above R fails the shot and points at a missed light RGB row.
- Spray pixels match body hue family: R greater than B. Pale blue grains mean spray regressed and the shot fails.

Global pass conditions: all five keys pass, spray warm in every shot, zero blue in bodies, lights, and pools, grazing sky rims allowed, first cast of each key runs smooth with zero hitch, terrain and character and camera and shadows match the baseline frame, console clean.

Fail handling: revert, redo smaller. First redo drops the three milkiness rows. Second redo splits water rows and crystal rows into two commits with one screenshot round each. Clipping-only failure applies the red scale knob at bloom.js:187 and sweep.js:190 before any wider redo.

## Revert point

Last green commit before Step 6 lands, meaning the Step 5 wake gate green, with Step 4a commit c0f3038 already in history. Step 6 takes its own commit and push after Step 4a and Step 5 gates pass. Any break: revert to the pre-Step-6 green and redo smaller per the fail handling above. Record the pre-Step-6 commit hash in PROGRESS.md at push time so the revert target stays unambiguous.
