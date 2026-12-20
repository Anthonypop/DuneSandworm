# R6 orig-24: Step 6 spells rename and recolour to sand and spice

Scope read: SNOWFLOW_NOTES.md, PROGRESS.md, r4-21-spells.md,
r5-14-abilities1.md, r5-15-abilities2.md, plus live grep checks in the clean
tree and in ~/workspace/snowflow-reference. Verdict: ready to land as one
small numeric and label diff. Source edits in this note: none.

## Teach-back: original code

Five spells share one dispatch. spellSystem.js builds one ctx object, hands
it to every spell, clears the light pool, dispatches keys 1 to 5, updates
spells in array order, pushes lights to outside materials, then uploads the
strand body and crystal field. Brushes land before terrain simulation in the
same frame, so frame order stays frozen in Step 6.

Key 1 Sweep: tap cast, flat camera aim, one sheet strand, 48 columns,
2.4 s life, plough brushes, crest spray, one crest light.
Key 2 Ribbon: hold cast, one tube strand from a 46 sample tip history ring,
release throws the body, splash on ground contact, zero lights by design.
Key 3 Bloom: tap cast at aim point, one tube column, crater brushes,
fallout curtain, two lights (crater plus head).
Key 4 Crystallise: tap cast at aim point, 34 prisms planted into a 96 prism
pool in crystals.js, glaze brush at trigger, one formation light.
Key 5 Vortex: tap cast centred on the player, three helix tube strands,
grain spray, strip ring brushes, one column light.

Spells 1, 2, 3, 5 share waterBody.js: one mesh, one material named
spellWater, 8 strands, 64 spine samples per strand, one draw. Full overlap
uses 6 of 8 strands. Spell 4 uses crystals.js: one mesh, material named
iceCrystal, depth materials, prepass material, shadow casting.

Colour lives in few places. JS spell files hold light RGB values and a
milkiness value per strand spell. Milkiness mixes the clear body toward the
opaque albedo in the shader, so it acts as a sand load dial.
water.fragment.wgsl holds absorption, scatter tint, slush albedo, foam
albedo, and spell light surface albedo for spells 1, 2, 3, 5.
crystal.fragment.wgsl holds absorption, deep tint, frost albedo, and spell
light surface albedo for spell 4. Vertex shaders and lib/water.wgsl plus
lib/crystal.wgsl hold geometry only, zero colour constants.
lib/spellLights.wgsl holds attenuation and lighting response, zero colour
constants. Colour arrives through the 4 slot light pool in spellLights.js.

Absorption does the heavy lifting. transmit equals exp(-ABSORB * path).
Original water absorbs red first (3.40, 0.72, 0.34) and leaves blue teal.
Spice values absorb blue first and leave amber orange. Thin parts stay pale,
thick parts go deep, with zero geometry change.

Player facing names today: zero spell names reach the screen. Names live in
code comments and README.md. Settings labels live in src/core/settings.js
lines 175 to 180: group Spells, labels Spells, Spell light, Spell spray,
Water depth. Settings keys showSpells, spellLight, spellSpray,
waterDepthTint stay frozen. Keys bloom and bloomStrength at lines 88 and 98
belong to post processing and stay frozen, labels included.

Clean tree check Dec 20: src/spells/ matches snowflow-reference byte for
byte (diff silent), and both fragment shaders match too. Every old value
below was grepped live in the clean tree at the line shown.

## Proposed small diff

Palette choice: land the r4-21 set as one coherent set. r5 notes propose a
stronger set (deeper absorption, milkiness 0.80 and 0.52, extra Ribbon
light). Mixing sets gives muddy bodies or oversaturated bodies. Pick r4-21
for Step 6, judge by screenshot, tune one number at a time after the gate.
Ribbon keeps zero lights, matching the original design comment at
ribbon.js lines 625 to 631. Light pool stays at 4 slots. Full overlap
already declares 5 lights against 4 slots, and Vortex loses last. Adding a
Ribbon light makes 6 declarations and worsens that loss.

Five display names, for HUD text in the UI step and comment tokens here:
1 Crescent Surge, 2 Spice Lash, 3 Spice Blow, 4 Spice Shards, 5 Dust Devil.
Internal class names, file names, uniform names, material names, registry
names stay frozen. Renaming internals buys zero screen gain and adds import
and shader store risk.

### Label diff (settings.js, text only, keys frozen)

| File, line area | Old value | New value |
|---|---|---|
| src/core/settings.js:175 | group: "Spells" | group: "Abilities" |
| src/core/settings.js:177 | l: "Spells" | l: "Abilities" |
| src/core/settings.js:178 | l: "Spell light" | l: "Spice light" |
| src/core/settings.js:179 | l: "Spell spray" | l: "Sand spray" |
| src/core/settings.js:180 | l: "Water depth" | l: "Spice depth" |

Comment token renames, optional in the same commit, token for token:
sweep.js:2 Sweep to Crescent Surge; ribbon.js:2 Ribbon to Spice Lash;
bloom.js:2 Bloom to Spice Blow; crystallize.js:2 and :16 Crystallise to
Spice Shards; vortex.js:2 Vortex to Dust Devil; spellSystem.js:116 and :196
Ribbon to Spice Lash; spellSystem.js:240 Bloom to Spice Blow;
waterBody.js:46 Vortex to Dust Devil; crystals.js:2 and :160 Crystallise to
Spice Shards. Skip comment prose about blue water and ice in this step.

### Colour diff (numeric literals only)

| File, line area | Old value | New value |
|---|---|---|
| src/spells/sweep.js:184 milkiness | 0.48 | 0.60 |
| src/spells/sweep.js:190 light RGB | 0.42, 0.74, 1.0 | 1.0, 0.62, 0.28 |
| src/spells/ribbon.js:622 milkiness | 0.14 | 0.34 |
| src/spells/bloom.js:179 milkiness | 0.42 | 0.54 |
| src/spells/bloom.js:187 crater light RGB | 0.44, 0.78, 1.0 | 1.0, 0.55, 0.20 |
| src/spells/bloom.js:191 head light RGB | 0.55, 0.82, 1.0 | 1.0, 0.72, 0.38 |
| src/spells/crystallize.js:97 light RGB | 0.52, 0.80, 1.0 | 1.0, 0.64, 0.26 |
| src/spells/vortex.js:105 light RGB | 0.46, 0.74, 1.0 | 1.0, 0.66, 0.32 |
| src/spells/vortex.js:191 milkiness | 0.88 | 0.88, unchanged |
| src/shaders/water.fragment.wgsl:106 WATER_ABSORB | vec3f(3.40, 0.72, 0.34) | vec3f(0.34, 0.85, 2.60) |
| src/shaders/water.fragment.wgsl:226 scatterTint | mix(vec3f(0.40, 0.80, 1.0), vec3f(0.72, 0.94, 1.0), ...) | mix(vec3f(1.0, 0.62, 0.28), vec3f(1.0, 0.85, 0.58), ...) |
| src/shaders/water.fragment.wgsl:243 slushAlbedo | vec3f(0.86, 0.90, 0.96) | vec3f(0.78, 0.55, 0.30) |
| src/shaders/water.fragment.wgsl:262 foamAlbedo | vec3f(0.93, 0.955, 0.99) | vec3f(0.96, 0.80, 0.55) |
| src/shaders/water.fragment.wgsl:320 light surface albedo | mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), input.vMilk) | mix(vec3f(0.85, 0.50, 0.22), vec3f(0.92, 0.74, 0.48), input.vMilk) |
| src/shaders/crystal.fragment.wgsl:90 ICE_ABSORB | vec3f(2.35, 0.60, 0.24) | vec3f(0.28, 0.75, 2.20) |
| src/shaders/crystal.fragment.wgsl:164 deepTint | mix(vec3f(0.42, 0.74, 1.0), vec3f(0.86, 0.95, 1.0), ...) | mix(vec3f(1.0, 0.58, 0.20), vec3f(1.0, 0.84, 0.52), ...) |
| src/shaders/crystal.fragment.wgsl:175 fa | vec3f(0.88, 0.915, 0.965) | vec3f(0.80, 0.60, 0.36) |
| src/shaders/crystal.fragment.wgsl:207 light surface albedo | mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost) | mix(vec3f(0.90, 0.52, 0.20), vec3f(0.88, 0.68, 0.42), frost) |

Total: 5 label lines, 17 colour lines across 7 files, zero new identifiers,
zero logic change. Light radius, intensity, alpha, brush values, timings,
counts stay at original values. Constant names WATER_ABSORB and ICE_ABSORB
stay as spelled. Fresnel base 0.02 and 0.021 stay neutral. Sky reflection
reads the Step 2 desert sky LUT, so grazing edges warm up with zero lines
here. waterDepthTint default stays 1.0.

Dependency in the same commit or gate: spray albedo at
src/shaders/spray.fragment.wgsl:111, vec3f(0.92, 0.94, 0.98), owned by the
particles seat. Amber bodies throwing pale blue spray fail the gate look.
Terrain glaze channel shading belongs to terrain palette work. Spell 4 glaze
patch needs a gate look for ice blue leftovers.

## Risks

- NaN dt: Step 6 touches zero dt code, and that is the guard. Spell update
  receives dt from main. Title gate feeding dt 0 caused the black scene via
  controller division and camera roll NaN. Keep the dt guard work in its own
  step. During Step 6 testing, a black frame with live HUD points at dt and
  camera first, spells second. Spells start inactive, strand mesh starts
  hidden, bodies blend alpha and write zero depth, lights only add.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers. This diff adds zero identifiers,
  so risk stays near zero. Live grep shows those words only inside comments
  in water and crystal shaders today. Any later rename of locals such as
  foam or slush must grep the banned list first. A reserved word broke
  terrain compile and warmUp in the old tree.
- Stock materials: spells use custom WGSL materials only. Grep confirms zero
  StandardMaterial in src/spells/. Step 6 adds zero materials. Keep it that
  way. Stock materials in a scene with zero stock lights and zero whenReady
  gate caused first compile inside render frames in the old tree.
- warmUp: waterBody.js:336 and crystals.js:316 warm up both profiles and
  the crystal, depth, prepass materials behind the loading screen, called
  from spellSystem.js:311 and main.js:181. Colour literal edits still force
  shader recompile, and warmUp covers that compile. A WGSL syntax slip
  surfaces as stuck loading or warmUp rejection, so gate includes a cold
  load past the loading screen. Casting during warmUp overwrites synthetic
  strand 0, so casts stay out of the loading window.
- Shared include risk: lib/spellLights.wgsl feeds terrain too. Step 6 leaves
  includes, uniforms, varyings, samplers byte identical. Editing shared
  includes in a colour step can break terrain with the spells.
- Light pool cap: 5 declarations against 4 slots at full overlap, Vortex
  loses its light last. Known, accepted for Step 6, visible only at full
  overlap. Raising the cap touches JS, WGSL, and every consumer uniform
  array. Own step, shader owner present.
- Muddy read: milkiness lifts plus warm albedo can blend into Step 2 sand.
  First revert knob is the three milkiness values. Second knob is green
  channel of WATER_ABSORB.

## Screenshot gate criteria

Player POV in Anthony Chrome, cold load first, then cast keys 1 to 5 on the
Step 2 desert palette. Pass needs every line:

1. Loading screen completes, scene visible, character and sand terrain read
   as the Step 2 gate shot.
2. Key 1 Crescent Surge: amber crescent, pale crest, warm light pool,
   channel and berms visible behind it.
3. Key 2 Spice Lash hold and release: sand and spice stream in the air,
   figure eight legible, throw and splash land cleanly, score lines visible.
4. Key 3 Spice Blow: burnt orange column and crater, fallout curtain warm,
   crater rim separates from terrain.
5. Key 4 Spice Shards: amber prisms, sandy bases, formation separates from
   terrain, glaze patch free of ice blue.
6. Key 5 Dust Devil: lifted sand helices and grains around the player,
   stripped ring and returned ring visible across the fade.
7. Spray colour matches spell bodies in every shot.
8. Zero blue remains in spell bodies, lights, and ground light pools.
   Grazing sky reflection may carry Step 2 sky colour.
9. Settings panel shows Abilities, Spice light, Sand spray, Spice depth.
   Post Bloom labels stay as Bloom and Bloom amt.
10. Overlap cast of all five: frame stays live, only loss is Vortex light.

Fail handling: revert, then redo smaller. First smaller redo keeps RGB rows
and drops milkiness rows. Second smaller redo splits water fragment rows
and crystal fragment rows into two commits with a screenshot each.

## Revert point

Last green before Step 6: Step 2 palette commit
538e17a703ab8973c19e855560089c2146c9404b per PROGRESS.md, gate pending
parent screenshot, with Step 1 commit 25e6800 as the proven green base.
Step 6 lands as its own commit after the Step 2 gate passes. Revert that
one commit on any gate fail. Step 3 UI reskin sits unpushed in index.html,
so Step 6 commit must stage spell, shader, and settings files only.
