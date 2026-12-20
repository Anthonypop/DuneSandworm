# R7-024: Step 6 spells, WGSL reserved-word audit

Role: WGSL reserved-word auditor. Verdict: PASS, apply the r6 consensus diff
(r6-a-04, r6-c-04) as one commit. Zero new identifiers anywhere. Every
proposed name lives in a comment or a display string. Source files untouched
by this note.

## Teach-back: original code

Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-04, r6-c-04, r6-d-04, plus
live src/spells, water and crystal shaders, lib/water.wgsl, lib/crystal.wgsl,
settings.js. Gate state per PROGRESS.md: Step 2b plus Step 3 PASSED in Anthony
Chrome, Step 4a stillsuit pushing (commit c0f3038), Step 5 wake pushing.

- spellSystem.js lines 89 to 95 build five spells in key order: Sweep, Ribbon,
  Bloom, Crystallize, Vortex. Key 2 is hold and release. Keys 1, 3, 4, 5 tap.
- Spells 1, 2, 3, 5 share one waterBody.js mesh: 8 strands, 64 spine samples,
  tube profile and sheet profile, one material from water.fragment.wgsl.
  Spell 4 uses crystals.js: pool of 96 prisms, 34 per cast, crystal.fragment.wgsl.
- spellLights.js pools 4 lights. Five declaration sites carry RGB triples.
  Ribbon declares zero lights by design (ribbon.js lines 625 to 631).
- Colour mechanism: transmit equals exp(-ABSORB times path). Water absorbs red
  first, WATER_ABSORB vec3f(3.40, 0.72, 0.34) at water.fragment.wgsl:106, so
  thick bellies go teal and thin edges stay pale. Ice absorbs red first,
  ICE_ABSORB vec3f(2.35, 0.60, 0.24) at crystal.fragment.wgsl:90. The recolour
  flips each triple so blue dies first and amber survives. Path maths, alpha,
  Fresnel bases 0.02 and 0.021, scatter gains, glint terms all stay frozen.
- Milkiness feeds two places in water.fragment.wgsl: slush mix at line 255
  area (vMilk times 0.85) and scatter gain (0.55 plus 1.3 times vMilk) at
  line 228 area. A milkiness lift raises brightness as well as opacity.
- warmUp: spellSystem.js lines 311 to 313 await water.warmUp and
  crystals.warmUp. waterBody.js:362 and crystals.js:322 to 327 call whenReady
  on every spell material behind the loading screen.
- Player screen today shows zero spell names. Settings group Spells at
  settings.js lines 175 to 180 shows Spells, Spell light, Spell spray, Water
  depth. Names live in comments and README.
- Spray already recoloured in the Step 5 working tree: spray.fragment.wgsl:111
  albedo vec3f(0.70, 0.49, 0.29). The r6 spray row drops out of Step 6.
  Verify that value at apply time before deleting the row from the checklist.

## Reserved-word audit, method and result

Method: stripped comments from water.vertex, water.fragment, crystal.vertex,
crystal.fragment, crystalDepth.vertex, crystalPrepass.vertex, lib/water.wgsl,
lib/crystal.wgsl, lib/spellLights.wgsl, then word-boundary matched the banned
list from SNOWFLOW_NOTES (patch, filter, pass, sample, type, match, move,
final, common, varying outside Babylon dialect) plus the wider WGSL reserved
set (ref, struct, enum, union, typedef, static, extern, namespace, template,
concept, trait, impl, crate, macro, async, await, yield, and peers).

Result: zero banned identifiers in code. Hits found, all legitimate Babylon
dialect declarations: varying (9 water fragment, 6 crystal fragment), uniform,
attribute, vertex, fragment stage markers. lib/water.wgsl, lib/crystal.wgsl,
lib/spellLights.wgsl: zero hits of any kind.

Near misses already in the tree, all safe, all frozen by this diff:
- ref2 in lib/crystal.wgsl (ref alone is reserved; ref2 compiles today).
- seed, ring, fa, fc, F, V, L, N, H: short names, none reserved.
- sampler types and skyLUTSampler style names: sampler is a type, legal.
- patch, pass, sample, samples appear inside comments only
  (water.fragment.wgsl lines 25, 26, 39; water.vertex.wgsl line 78;
  crystallize.js comment near line 16). Comments never reach the compiler.
- terrain.wgsl line 219 carries the original warning: scour, with patch named
  as the reserved word to avoid. That warning stays untouched.

Proposed label words checked against the same list: crescent, surge, spice,
lash, blow, shards, dust, devil, sand, amber. Zero reserved hits. Even so,
they enter comments and display strings only. Class names Sweep, Ribbon,
Bloom, Crystallize, Vortex, file names, uniform names (waterDepthTint,
spellLightPos, spellLightCol, spellLightCount), material names, registry
names snowWater and snowCrystal, settings keys showSpells, spellLight,
spellSpray, waterDepthTint all stay frozen. Settings keys bloom and
bloomStrength belong to post processing. Leave them alone.

Audit rule for whoever applies the diff: any urge to rename a WGSL variable
toward spicePatch, sandFilter, spiceSample, dustPass, or shardType reopens
root cause 2 from SNOWFLOW_NOTES, the compile failure that rejected warmUp
and blacked the scene. Internal names carry zero player value. Freeze them.

## Exact proposed diff

Labels, comment token swaps, rest of each line byte identical:
sweep.js:2 Sweep to Crescent Surge. ribbon.js:2 Ribbon to Spice Lash.
bloom.js:2 Bloom to Spice Blow. bloom.js:70 Blooms to Spice Blows.
crystallize.js:2 and :16 Crystallise to Spice Shards. vortex.js:2 Vortex to
Dust Devil. spellSystem.js:116 and :196 Ribbon to Spice Lash.
spellSystem.js:240 Bloom to Spice Blow. waterBody.js:46 Vortex to Dust Devil.
ribbon.js:480 Bloom to Spice Blow. crystals.js:2 and :160 Crystallise to
Spice Shards. crystal.vertex.wgsl:1, crystal.fragment.wgsl:2,
crystalPrepass.vertex.wgsl:7 Crystallise to Spice Shards.
water.fragment.wgsl:316 Bloom's to Spice Blow's.

Labels, player visible, settings.js, label text only, keys frozen:

| Line | Old | New |
|---|---|---|
| 175 group | "Spells" | "Abilities" |
| 177 | l: "Spells" | l: "Abilities" |
| 178 | l: "Spell light" | l: "Spice light" |
| 179 | l: "Spell spray" | l: "Sand spray" |
| 180 | l: "Water depth" | l: "Spice depth" |

Hint line in index.html stays for the HUD step. The r6-d-04 long hint risks
wrapping on a narrow window. Names reach the player through settings this
step, through the HUD in its own step with its own gate.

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
| water.fragment.wgsl:320 light albedo | mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), vMilk) | mix(vec3f(0.85, 0.50, 0.22), vec3f(0.92, 0.74, 0.48), vMilk) |
| crystal.fragment.wgsl:90 ICE_ABSORB | vec3f(2.35, 0.60, 0.24) | vec3f(0.28, 0.75, 2.20) |
| crystal.fragment.wgsl:164 deepTint | vec3f(0.42, 0.74, 1.0) to vec3f(0.86, 0.95, 1.0) | vec3f(1.0, 0.58, 0.20) to vec3f(1.0, 0.84, 0.52) |
| crystal.fragment.wgsl:175 fa | vec3f(0.88, 0.915, 0.965) | vec3f(0.80, 0.60, 0.36) |
| crystal.fragment.wgsl:207 light albedo | mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost) | mix(vec3f(0.90, 0.52, 0.20), vec3f(0.88, 0.68, 0.42), frost) |

Total: 18 comment swaps, 5 label swaps, 17 numeric lines across 8 files.
Zero logic, zero timing, zero geometry, zero brush values, zero identifiers.

## Amber clipping risk at frozen exposure

Frozen: sun azimuth 118, elevation 13.0, intensity 4.2 (settings.js:23),
exposure 0.105 (settings.js:96), AgX curve tuned to those values. The shader
comments record the original failure mode: scatter without its 1/PI factor
clipped the whole body to flat white under this sun. Headroom is thin by
design, so the audit checked luminance, Rec709 weights, old against new.

Light RGB luminance: sweep 0.691 to 0.676, bloom crater 0.724 to 0.620,
bloom head 0.776 to 0.755, crystallize 0.755 to 0.689, vortex 0.699 to
0.708. Four of five drop. Vortex rises 1 percent. Light pools hold exposure.

Tint luminance: scatter deep 0.729 to 0.676, scatter thin 0.898 to 0.862,
slush 0.896 to 0.581, foam 0.952 to 0.816, deepTint 0.691 to 0.642. Every
surface term drops. Slush and foam drop hardest, which buys headroom over
bright Step 2b sand.

Red channel is the clipping watch item. Scatter red rises 0.40 to 1.0, a 2.5x
gain on that channel inside the backscatter peak, while green falls 0.80 to
0.62 and blue falls 1.0 to 0.28. Total luminance falls, hue rotates. Expect
red to reach the AgX shoulder first when looking into the sun through a
spell body. Shoulder roll-off reads as hot amber core. Flat white across the
whole body reads as failure. The r6-d-04 hotter values (scatter red 1.0 with
green 0.34, absorption blue 3.30) push further into that shoulder. This note
keeps the gentler r6-a-04 and r6-c-04 values for exactly that reason.

Milkiness is the second watch item, through scatter gain 0.55 plus 1.3 times
milk: sweep 1.174 to 1.330 (+13 percent), ribbon 0.732 to 0.992
(+36 percent), bloom 1.096 to 1.252 (+14 percent). Ribbon combines the
largest gain lift with the thinnest body, so Spice Lash carries the highest
clipping and muddy risk of the five. First tuning knob if the gate shows a
hot or flat Lash: ribbon milkiness 0.34 down to 0.26, one line, fresh shot.
Second knob: drop all three milkiness rows, keep every RGB row.

Transmit check, new water absorption: path 0.1 m gives (0.967, 0.919, 0.771)
pale sand edge; path 0.3 m gives (0.903, 0.775, 0.458) amber; path 0.6 m
gives (0.815, 0.600, 0.210) deep orange belly; path 1.0 m gives
(0.712, 0.427, 0.074) burnt core with red still alive. Crystal absorption
tracks close behind: path 0.6 m gives (0.845, 0.638, 0.267). No channel
crushes to zero at spell scale, so bodies keep internal gradient.

## Risks

- NaN dt: this diff touches zero dt code. SNOWFLOW_NOTES root cause 1 stands:
  dt 0 into damp or division gave NaN camera roll and a black canvas with a
  live HUD. Keep main.js and spellSystem.js update order out of this commit.
  A black gate shot with live HUD points at dt first, ahead of spell colours.
- Reserved WGSL words: audit result above. Risk stays near zero while the
  diff adds zero identifiers. One renamed variable can kill compile and
  reject warmUp, per root cause 2. Grep the final diff for let, var, const,
  fn lines: count must stay zero.
- warmUp: pipeline shapes stay identical, so existing whenReady coverage
  holds. A WGSL typo still rejects warmUp and sticks the loading screen.
  Build success proves bundling only. Browser boot plus casts prove shaders.
  Loading screen stuck past normal time equals compile failure until the
  console says otherwise.
- Stock materials: zero new materials. Scene holds zero stock lights.
  A Babylon StandardMaterial added for a marker or label prop repeats root
  cause 3, first compile inside a render frame. New visuals wait for a step
  with custom WGSL and a whenReady gate.
- Shared includes: lib/spellLights.wgsl and lib/shading.wgsl feed terrain
  too. This diff leaves includes, uniforms, varyings byte identical.
- Leftover blue: glaze channel under Spice Shards renders through the
  terrain shader, outside this diff. Grazing rims sample the sky LUT.
  Gate shots check both. Fixes route to terrain and sky owners.
- Light pool cap: full overlap declares 5 lights against a cap of 4, Vortex
  loses its light first. Known, accepted, unchanged. Ribbon keeps zero
  lights. Adding a Lash light is a logic change with its own step.

## Screenshot gate criteria

Player POV in Anthony Chrome, Step 2b sand and Step 4a stillsuit live, one
shot per key plus one F1 overlay shot. Sun ahead for keys 1 to 3 where
possible, since backscatter is the clipping case.

1. Key 1 Crescent Surge: amber crescent, pale crest, channel and berms
   visible, warm light pool on sand, crest foam pale gold with texture left.
2. Key 2 Spice Lash, hold then release: stream reads sand and spice, shape
   legible, throw and splash land clean, score lines visible, body keeps
   gradient with zero flat white length. This shot judges the milkiness lift.
3. Key 3 Spice Blow on open ground: burnt orange column and crater, warm
   fallout, rim separates from terrain, hot core stays amber.
4. Key 4 Spice Shards on open ground: amber prisms, sandy bases, pale tips,
   glaze ground patch checked for ice blue leftovers.
5. Key 5 Dust Devil: helices and grains read lifted sand, strip ring and
   return ring visible across the fade.
6. Spray grains match body colour in every shot. Pale blue grains mean the
   Step 5 spray value regressed.
7. Zero blue inside bodies, lights, light pools. Sky colour at grazing rims
   gets a pass and routes to the sky owner.
8. F1 overlay shows Abilities, Spice light, Sand spray, Spice depth. Post
   Bloom labels unchanged. Console shows zero shader errors.
9. Loading completes at normal speed, first cast of each key runs smooth,
   terrain, character, camera, shadows match the Step 2b plus Step 3 green
   shot. HUD alone proves nothing.

Fail path: revert, redo smaller. First redo drops the three milkiness rows.
Second redo splits water rows and crystal rows into two commits, one
screenshot gate each.

## Revert point

Last green commit before Step 6 lands, after Step 4a and Step 5 gates pass.
PROGRESS.md names Step 4a as c0f3038. Record the exact HEAD hash in the
Step 6 commit message at apply time, since Steps 4a and 5 are still pushing.
Step 6 takes its own commit, own push, own screenshot gate. Any gate fail:
revert that one commit whole, then redo smaller per the fail path above.

## In-flight working tree, observed during this audit

While this note was written, the working tree gained spell colour edits from
a parallel push: water.fragment.wgsl WATER_ABSORB vec3f(0.30, 1.05, 3.30),
scatterTint vec3f(1.0, 0.34, 0.05) to vec3f(1.0, 0.70, 0.32), slushAlbedo
vec3f(0.80, 0.53, 0.26), foamAlbedo vec3f(1.0, 0.66, 0.28), plus crystal
and JS light edits across 6 files. Those are the hotter r6-d-04 values.
Reserved-word verdict holds either way: literals only, zero identifiers.
Clipping verdict tightens: scatter green 0.34 with red 1.0 pushes the red
channel harder into the AgX shoulder at exposure 0.105, and absorption blue
3.30 crushes blue to 0.14 at 0.6 m path. Gate shot 2 and the sun-ahead
shots decide. If bodies read flat hot orange, first correction swaps the
five water rows and four crystal rows to the gentler table above, one
commit, fresh gate. Milkiness rows stay out until that judgement lands.
