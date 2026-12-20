# R7-023 Step 6 spells: NaN guard audit

Verdict: approve one label plus numeric literal diff. Zero new identifiers. Zero logic change. Milkiness, intensity, radius, timing, geometry, brushes and alpha stay frozen, so the gate judges colour alone.

## Teach-back: original code

Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-04, r6-orig-14, current src/spells/*.js, water.fragment.wgsl, crystal.fragment.wgsl, spray.fragment.wgsl, settings.js, index.html. Line numbers verified against the working tree Dec 20 2026. Step 2b plus Step 3 gate passed. Step 4a commit c0f3038 and Step 5 wake recolour sit ahead of this slice in the queue.

- spellSystem.js:89-95 builds five spells in key order: Sweep, Ribbon, Bloom, Crystallize, Vortex. Key 2 holds and releases through holdRibbon at spellSystem.js:263. Keys 1, 3, 4, 5 fire on press through cast at spellSystem.js:205-257.
- Spells 1, 2, 3, 5 share one waterBody.js mesh, eight strands swept along spines in the vertex shader. Sweep uses PROFILE_SHEET. Ribbon, Bloom and Vortex use PROFILE_TUBE. Each spell sets milkiness and alpha through water.setParams.
- Spell 4 uses crystals.js, a pooled prism field with its own ageing clock. crystallize.js plants prisms and writes a glaze brush under them.
- spellLights.js pools four lights. Call shape: lights.add(x, y, z, radius, r, g, b, intensity). Radius sits before RGB. Ribbon declares zero lights by design. Sweep, Bloom, Crystallize and Vortex declare one, two, one and one.
- Colour enters through absorption. water.fragment.wgsl:183 computes transmit = exp(-WATER_ABSORB * path), path clamped 0.01 to 3.0 at line 179-182. crystal.fragment.wgsl:136 does the same with ICE_ABSORB, path clamped 0.02 to 1.4. Old coefficients kill red first, so thick bodies read teal. Swapped coefficients kill blue first, so thick bodies read amber and thin edges stay pale gold.
- Scatter tint, slush albedo, foam albedo and spell-light albedo in water.fragment.wgsl lines 226, 243, 262, 320 carry the rest of the water hue. deepTint, frost albedo and spell-light albedo in crystal.fragment.wgsl lines 164, 175, 207 carry the crystal hue.
- Spray already reads sand: spray.fragment.wgsl:111 albedo vec3f(0.70, 0.49, 0.29). Zero spray edit needed in this slice.
- Player screen shows zero spell names today. index.html hint covers movement and settings. settings.js:174-180 labels read Spells, Spell light, Spell spray, Water depth. Class names, file names, uniform names and settings keys stay frozen under the safe diff rules in SNOWFLOW_NOTES.md.

## Exact proposed diff

Labels, display text and comment tokens only, rest of each line byte identical:

| Site | Old | New |
|---|---|---|
| index.html hint div | click to look · wasd to move · f1 for settings | click to look · wasd to move · 1 surge · 2 lash · 3 blow · 4 shards · 5 devil · f1 settings |
| src/core/settings.js:180 | l: "Water depth" | l: "Spice depth" |
| sweep.js:2 comment | Sweep | Crescent Surge |
| ribbon.js:2 comment | Ribbon | Spice Lash |
| bloom.js:2 comment | Bloom | Spice Blow |
| crystallize.js:2 comment | Crystallise | Spice Shards |
| vortex.js:2 comment | Vortex | Dust Devil |

Settings key waterDepthTint and default 1.0 stay frozen. Saved settings keep working.

Colours, numeric literals only:

| Site | Old | New |
|---|---|---|
| sweep.js:190 light RGB | 0.42, 0.74, 1.0 | 1.0, 0.62, 0.28 |
| bloom.js:187 light RGB | 0.44, 0.78, 1.0 | 1.0, 0.55, 0.20 |
| bloom.js:191 light RGB | 0.55, 0.82, 1.0 | 1.0, 0.72, 0.38 |
| crystallize.js:97 light RGB | 0.52, 0.80, 1.0 | 1.0, 0.64, 0.26 |
| vortex.js:105 light RGB | 0.46, 0.74, 1.0 | 1.0, 0.66, 0.32 |
| water.fragment.wgsl:106 WATER_ABSORB | vec3f(3.40, 0.72, 0.34) | vec3f(0.34, 0.85, 2.60) |
| water.fragment.wgsl:226 scatterTint | vec3f(0.40, 0.80, 1.0) to vec3f(0.72, 0.94, 1.0) | vec3f(1.0, 0.62, 0.28) to vec3f(1.0, 0.85, 0.58) |
| water.fragment.wgsl:243 slushAlbedo | vec3f(0.86, 0.90, 0.96) | vec3f(0.78, 0.55, 0.30) |
| water.fragment.wgsl:262 foamAlbedo | vec3f(0.93, 0.955, 0.99) | vec3f(0.96, 0.80, 0.55) |
| water.fragment.wgsl:320 light albedo | mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), vMilk) | mix(vec3f(0.85, 0.50, 0.22), vec3f(0.92, 0.74, 0.48), vMilk) |
| crystal.fragment.wgsl:90 ICE_ABSORB | vec3f(2.35, 0.60, 0.24) | vec3f(0.28, 0.75, 2.20) |
| crystal.fragment.wgsl:164 deepTint | vec3f(0.42, 0.74, 1.0) to vec3f(0.86, 0.95, 1.0) | vec3f(1.0, 0.58, 0.20) to vec3f(1.0, 0.84, 0.52) |
| crystal.fragment.wgsl:175 fa | vec3f(0.88, 0.915, 0.965) | vec3f(0.80, 0.60, 0.36) |
| crystal.fragment.wgsl:207 light albedo | mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost) | mix(vec3f(0.90, 0.52, 0.20), vec3f(0.88, 0.68, 0.42), frost) |

Total: 7 label lines, 5 light lines, 9 shader lines. Milkiness values 0.48, 0.14, 0.42, 0.88 stay frozen, against r6-a-04 which lifted three of them. One variable per gate wins.

## Amber clipping risk at frozen exposure

Exposure 0.105, sun azimuth 118, elevation 13.0, intensity 4.2 stay frozen per SNOWFLOW_NOTES.md. Luminance check, Rec.709 weights, old against new:

- Lights: Sweep 0.69 to 0.68, Bloom crater 0.72 to 0.62, Bloom head 0.78 to 0.76, Shards 0.75 to 0.69, Vortex 0.70 to 0.71. Peak channel stays 1.0, moving from blue to red.
- Scatter deep tint 0.73 to 0.68. Slush 0.90 to 0.58. Foam 0.95 to 0.82. Crystal deep tint 0.69 to 0.64. Frost 0.91 to 0.63.
- Absorption transmit with new WATER_ABSORB: path 0.3 gives RGB 0.90, 0.78, 0.46. Path 1.0 gives 0.71, 0.43, 0.07. Path 3.0 gives 0.36, 0.08, 0.00. Crystal path 0.6 gives 0.85, 0.64, 0.27.

Verdict on clipping: every new term carries equal or lower luminance than the blue term it replaces, so total radiance into AgX holds or drops. Red saturates first by design. The shoulder eats red detail in the Bloom crater light pool first, intensity 22.0 at bloom.js:187, the strongest emitter in the set. Foam red 0.96 plus sun plus subsurface plus spell light stacks highest on the body itself. Expect pale gold crests, deep orange cores, zero flat white slabs. A flat white slab at gate means a value landed wrong, since the maths gives headroom. First tuning knob if red clips: bloom.js:187 green 0.55 toward 0.48, one number, second commit.

## Risks

- NaN, this diff: every new literal is finite and positive. exp(-ABSORB * path) stays inside 0 to 1 for clamped path. Zero new division, pow, sqrt, log or normalize enters the tree. Colour literals cannot mint NaN on their own.
- NaN, pre-existing paths this diff must leave untouched: clamp01 in bending.js:12-14 passes NaN through, since both comparisons read false. expDamp in bending.js:41-43 and camera.js poisons permanently from a NaN current value or NaN dt, matching the black scene lesson in SNOWFLOW_NOTES.md. water.fragment.wgsl:111 discard guard reads false for NaN alpha or NaN radius, so a NaN vertex sails past the guard into colour. All three traps predate this slice and belong to their own guarded step.
- dt audit for spells: spell updates multiply dt or feed expDamp. dt 0 gives identity in expDamp and zero travel elsewhere. main.js:212 feeds dt 0 under freezeTime and caps dtMs at 100 with zero lower clamp. Spell code holds zero dt division, so title frames and freeze frames stay safe here. The controller division site already carries the 4ebf2bc guard.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move, final, common stay banned as identifiers. This diff adds zero identifiers, so compile risk stays at the green baseline. Renaming WATER_ABSORB, ICE_ABSORB, slushAlbedo or foamAlbedo reopens the patch failure class for zero player gain. Leave every code name frozen.
- warmUp: spellSystem.js:311-313 awaits water.warmUp and crystals.warmUp. waterBody.js:362 and crystals.js:322-327 call whenReady on every spell material behind the loading screen. Keep order and calls frozen. A WGSL typo rejects warmUp and stalls boot, so a stuck loading screen reads as compile failure until console proves otherwise.
- Stock materials: zero StandardMaterial enters this slice. Scene holds zero stock lights. Custom WGSL plus warmUp stays the rule.
- Light argument order: radius precedes RGB in every lights.add call. A swapped edit turns radius into a colour channel and hue plus range break together. Diff review checks all five lines against the table.
- Leftover cold reads: crystallize glaze brush, sky LUT reflection at grazing angles and terrain ice channel sit outside this slice. Blue at a grazing rim points at sky palette. Blue on the ground patch under shards points at the glaze channel. Both get logged at gate, fixed in their own steps.
- Hint length: five key labels lengthen the hint line. Gate shot checks fit at desktop width. A wrap fix belongs to a UI step.

## Screenshot gate criteria

Player POV in Anthony Chrome, Step 4a and Step 5 palette live, one shot per key plus one F1 overlay shot.

1. Key 1 Crescent Surge: amber crescent, pale gold crest, channel and berms visible, warm light pool on sand.
2. Key 2 Spice Lash hold then release: stream reads spice orange, thin edges pale gold, throw and splash land clean, spray matches body.
3. Key 3 Spice Blow at open ground: column burnt orange, crater rim separates from terrain, fallout warm, red detail survives in the crater pool.
4. Key 4 Spice Shards at open ground: prisms amber, thick bases deep orange, tips pale, formation separates from terrain, ground glaze logged if blue.
5. Key 5 Dust Devil: helices read lifted sand, grains warm, stripped ring visible across fade.
6. Hint line shows all five key labels with zero clipping. F1 overlay shows Spice depth.
7. Zero blue or teal body colour, zero black canvas, zero stuck loading screen, console clean of shader errors.
8. Terrain, character, camera and shadows match the Step 2b plus Step 3 green shot. First cast of each key runs smooth, warmUp did its job.

Fail path: revert whole commit, redo smaller. First redo splits water rows and crystal rows into two commits with a screenshot each. Second redo drops foam and slush rows and judges absorption plus lights alone.

## Revert point

Step 6 lands as its own commit after Step 4a and Step 5 gates pass. Revert point is the last gate passed commit before Step 6, recorded in PROGRESS.md at push time. Current recorded green: Step 2b plus Step 3 gate passed Dec 20 2026, Step 4a commit c0f3038 pushing, Step 5 pushing. Revert the Step 6 commit as one unit. Label lines and colour lines travel together.
