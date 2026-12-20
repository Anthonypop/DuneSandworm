# r7-025 Step 6 spells: warmUp and uniform auditor

Scope: audit only. Zero source files edited by this note.
Gate state read from PROGRESS.md: Step 2b plus Step 3 PASSED in Anthony
Chrome. Step 4a stillsuit pushing, Step 5 wake pushing. Step 6 values
already sit in the working tree, hotter than the r6 proposal. This note
audits those applied values plus the r6 plan.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r6-orig-04 plus r6-a..g-04,
src/spells/spellSystem.js, waterBody.js, crystals.js, spellLights.js,
sweep.js, ribbon.js, bloom.js, crystallize.js, vortex.js,
src/shaders/water.fragment.wgsl, crystal.fragment.wgsl,
lib/spellLights.wgsl, spray.fragment.wgsl, src/core/settings.js,
src/core/gpuUtil.js, src/main.js warm-up block, index.html hint.

## Teach-back: original code

- spellSystem.js owns five spells, one WaterBody, one CrystalField, one
  SpellLights pool. Keys: 1 Sweep sheet, 2 Ribbon tube held and thrown,
  3 Bloom tube column, 4 Crystallize crystal pool, 5 Vortex three helix
  tubes. Four spells share one water mesh, eight strands, one material.
  Colour for keys 1, 2, 3, 5 lives in water.fragment.wgsl alone.
  Key 4 colour lives in crystal.fragment.wgsl alone.
- Frame order in spellSystem.update: lights.begin clears the pool,
  dispatch, every spell updates and declares lights, consumers receive
  lights.apply, then water.update and crystals.update upload and push
  uniforms. Consumers registered in main.js line 154: terrain material,
  figure bodyMat, clothMat, wake material, spray material.
- SpellLights: four slots, pos array (xyz, radius), col array (rgb,
  intensity), count. apply pushes spellLightPos, spellLightCol,
  spellLightCount into one material. Ribbon declares zero lights by
  design. Sweep declares one, Bloom two, Crystallize one, Vortex one.
  Pool total at overlap: Bloom plus Sweep plus Vortex plus Crystallize
  equals five declarations into four slots, fifth drops silently.
- Water shading: transmit equals exp(-WATER_ABSORB * path), path clamped
  0.01 to 3.0. scatterTint mixes deep to pale by exp(-path * 1.6).
  slushAlbedo fills the milkiness slot, foamAlbedo fills the foam slot.
  Fresnel sky reflection mixes over the body after those terms.
- Crystal shading: transmit equals exp(-ICE_ABSORB * path), path clamped
  0.02 to 1.4. deepTint mixes by exp(-path * 2.5). Frost skin albedo fa
  mixes at the base. Blended with depth write on, renderingGroupId 1.
- warmUp chain: main.js lines 173 to 201 await terrain, figure, spray,
  wake, spells.warmUp at character position plus 3, sky, depthPass, post
  passes, then three real scene.render frames, then
  spells.finishWarmUp. spellSystem.warmUp awaits water.warmUp then
  crystals.warmUp. Water lays two synthetic strands, tube profile strand
  0 and sheet profile strand 1, leaves both standing through the three
  frames, awaits whenReady on the water material. Crystals plant one
  warm-up prism, leave it standing, await whenReady on crystal material,
  both depth materials, and the prepass material. registerPrepass runs
  in main.js before warmUp, so prepassMat exists when crystals.warmUp
  checks it. whenReady polls isReady per animation frame, rejects at
  25 s with the material label in the message.
- Why standing geometry matters, per waterBody.js lines 325 to 335:
  isReady compiles shader modules. The WebGPU render pipeline builds
  only when a triangle draws through the blend, depth, and cull state.
  The three main.js frames draw the standing strands and prism, so
  first-cast pipeline cost lands behind the loading screen.

## Uniform audit: PASS, zero drift

Water material, waterBody.js _makeMaterial list vs WGSL union of
water.vertex.wgsl plus water.fragment.wgsl: 27 uniforms, exact match.
viewProjection, cameraPos, waterCols, waterRings, waterTime,
strandParams, sunDir, sunRadiance, shR, cascadeMatrices,
cascadeSplits, cascadeParams, shadowTexel, shadowSoftness, shadowBias,
fogDensity, fogHeightFalloff, fogStart, aerialStrength,
ambientIntensity, sssStrength, glintIntensity, glintGrazing,
waterDepthTint, spellLightPos, spellLightCol, spellLightCount.
Samplers: waterTex, skyLUT, cascade0, cascade1, cascade2, exact match.
Setters: waterCols and waterRings set once in _makeMaterial, textures
set once, _pushUniforms sets the rest every visible frame,
lights.apply sets the three spell light uniforms, viewProjection comes
from Babylon. strandParams is array vec4f 8 in WGSL, Float32Array 32 in
JS. spellLight arrays are vec4f 4 in WGSL, MAX_SPELL_LIGHTS 4 in JS.

Crystal material, crystals.js _makeMaterial list vs WGSL union of
crystal.vertex.wgsl plus crystal.fragment.wgsl: 22 uniforms, exact
match. Same list as water minus waterCols, waterRings, waterTime,
strandParams, waterDepthTint. Samplers: crystalTex, skyLUT, cascade0,
cascade1, cascade2. Depth materials: lightViewProjection plus
crystalTex, matching crystalDepth.vertex.wgsl. Prepass material:
viewProjection plus crystalTex, matching crystalPrepass.vertex.wgsl.
Consumer materials in terrain.js, character.js, surfWake.js,
particles.js each spread SPELL_LIGHT_UNIFORMS into their lists, so the
pool reaches sand, robe, wake, and spray through one description.

Step 6 applied diff touches zero uniform names, zero uniform lists, zero
setters, zero samplers. The audit surface stays frozen. Any future
per-spell colour split needs a new uniform plus JS list entry plus
setter plus warmUp recheck, per SNOWFLOW_NOTES safe diff rules. That
split stays out of Step 6.

## Exact diff table: original, r6 proposal, applied, auditor trim

Labels first. Settings group already reads Abilities with Ability
light, Ability spray, Spice depth. Hint at index.html line 178 reads
short forms: 1 surge, 2 lash, 3 blow, 4 shards, 5 devil. Full names
Crescent Surge, Spice Lash, Spice Blow, Spice Shards, Dust Devil show
nowhere on screen yet. Auditor call: keep the short hint for width,
record full names as the Step 6 display names in PROGRESS.md, add a
name plate surface in a later UI step with its own gate. Settings keys
showSpells, spellLight, spellSpray, waterDepthTint stay frozen.

| File:line | Original | Applied now | Auditor trim if gate clips |
|---|---|---|---|
| water.fragment.wgsl:106 WATER_ABSORB | 3.40, 0.72, 0.34 | 0.30, 1.05, 3.30 | keep |
| water.fragment.wgsl:226 scatterTint deep | 0.40, 0.80, 1.0 | 1.0, 0.34, 0.05 | 0.85, 0.30, 0.05 |
| water.fragment.wgsl:226 scatterTint pale | 0.72, 0.94, 1.0 | 1.0, 0.70, 0.32 | 0.92, 0.64, 0.30 |
| water.fragment.wgsl:243 slushAlbedo | 0.86, 0.90, 0.96 | 0.80, 0.53, 0.26 | keep |
| water.fragment.wgsl:262 foamAlbedo | 0.93, 0.955, 0.99 | 1.0, 0.66, 0.28 | 0.92, 0.60, 0.26 |
| water.fragment.wgsl:320 own-light mix | 0.35, 0.62, 0.78 to 0.9 grey | 0.88, 0.40, 0.10 to 0.94, 0.68, 0.40 | keep |
| crystal.fragment.wgsl:90 ICE_ABSORB | 2.35, 0.60, 0.24 | 0.18, 0.85, 3.10 | keep |
| crystal.fragment.wgsl:164 deepTint | 0.42, 0.74, 1.0 to 0.86, 0.95, 1.0 | 1.0, 0.36, 0.05 to 1.0, 0.72, 0.28 | 0.88, 0.32, 0.05 to 0.94, 0.66, 0.26 |
| crystal.fragment.wgsl:175 fa | 0.88, 0.915, 0.965 | 0.82, 0.57, 0.30 | keep |
| crystal.fragment.wgsl:207 own-light mix | 0.3, 0.6, 0.85 to 0.88 grey | 0.92, 0.44, 0.10 to 0.88, 0.62, 0.36 | keep |
| spray.fragment.wgsl:111 albedo | 0.92, 0.94, 0.98 | 0.70, 0.49, 0.29 | keep, shared with wake |
| sweep.js:190 light rgb, radius 9.5, 13.0 env | 0.42, 0.74, 1.0 | 1.0, 0.55, 0.22 | 0.88, 0.48, 0.20 |
| bloom.js:187 crater rgb, radius 11.0, 22.0 env | 0.44, 0.78, 1.0 | 1.0, 0.42, 0.10 | 0.85, 0.36, 0.09 |
| bloom.js:191 head rgb, radius 7.5, 9.0 env | 0.55, 0.82, 1.0 | 1.0, 0.58, 0.18 | 0.90, 0.52, 0.16 |
| crystallize.js:97 rgb, radius 7.5, k ember | 0.52, 0.80, 1.0 | 1.0, 0.50, 0.12 | 0.88, 0.44, 0.11 |
| vortex.js:105 rgb, radius 9.0, 9.0 env | 0.46, 0.74, 1.0 | 1.0, 0.55, 0.16 | 0.88, 0.48, 0.14 |
| ribbon.js lights | zero | zero | zero, keep |

Radii, intensities, envelopes, milkiness values, alpha values, brush
values, spray counts all stay at original numbers. Blue scan across
water, crystal, spray fragment shaders plus spell light calls returns
zero blue-dominant literals. The recolour is complete at literal level.

## Amber clipping risk at frozen exposure: HIGH at two spots

Frozen values: exposure 0.105, AgX tonemap, bloomStrength 0.22, sun
azimuth 118, elevation 13.0, intensity 4.2. settings.js records
sunlit snow near 12 linear, landing near AgX 0.79 with slope 0.09 per
stop. The shoulder sits close. Headroom differs per channel, and that
asymmetry is the whole risk. Original spell blue added energy into the
channel where sunlit sand carries least, so blue pools stayed
saturated. Amber adds energy into red, the channel already carrying
the sun, the sand albedo, and the sky bounce. Equal literal magnitude,
far less saturation headroom.

Spot one, Spice Blow crater light. Intensity 22.0 env, radius 11.0,
emitter 0.35 m over the crater floor. spellAttenuation at 0.35 m:
window near 1, divided by dist2 plus 0.25, gives near 2.66. Radiance
red near 22 times 2.66, near 58. Sand diffuse response albedo over PI
times wrapDiffuse times radiance lands near 9 linear red added on top
of sunlit sand near 12. Red total pushes past 20 linear, deep into the
AgX shoulder, hue collapsing toward pale yellow-white at crater
centre. Green adds near 0.42 of that, blue near 0.10, so the centre
desaturates first while the rim keeps orange. Bloom bright pass then
feeds on the clipped centre at bloomStrength 0.22, widening the white
core. Original blue crater had the same geometry with blue headroom,
so this failure mode is new with amber.

Spot two, foam crest and scatter core. foamAlbedo red 1.0 with sun
radiance red near 17 per the water shader comment ratio 17:13:6.
Foam diffuse plus subsurface at wrap 0.72 can exceed sunlit sand red
by a wide margin at crest facing sun. scatterTint deep red 1.0 feeds
sun over PI times inScatter times 0.55 plus 1.3 milk. At milk 0.88
Dust Devil, that factor reaches 1.69, red scatter alone can rival
sunlit sand before slush, foam, reflection, and spell light stack on
top. Crescent Surge crest and Dust Devil helices are the watch shots.

Lower risk: Spice Shards. deepTint red 1.0 feeds a 1.6 strength
through-scatter term, facets break the area into small pieces, alpha
floor 0.46 blends over sand. Expect hot facet cores, readable amber
overall. Spice Lash carries zero lights and milk 0.14, thinnest body,
lowest clipping risk of the five. Absorption flips are safe on energy:
transmit only removes light, blue exp(-3.30 times 3.0) near 5e-5 at
max path, red exp(-0.30 times path) keeps the body amber and luminous
through refraction of the warm sky LUT.

Trim lever order if the gate shows white cores: crater light rgb
first, scatterTint deep second, foamAlbedo third, one literal group
per follow-up commit, exposure and sun stay frozen. Table above gives
exact trim values, hue ratios preserved, red scaled near 0.85 to 0.92.

## Risks

- NaN: Step 6 touches zero dt code, zero division, zero damp calls.
  Every applied literal is finite. Path clamps bound every exp call.
  spellAttenuation guards radius with max(radius squared, 1e-4) and
  dist2 with max(dist2, 1e-8) at the normalize. Colour literals enter
  multiplication only. A black canvas at gate points at compile or dt,
  with palette values cleared by this inspection.
- Reserved WGSL words: banned list patch, filter, pass, sample, type,
  match, move, final, common, varying outside Babylon dialect. Applied
  diff adds zero identifiers in WGSL and zero identifiers in JS. New
  names live in HTML text and settings label strings, clear of WGSL.
  WATER_ABSORB and ICE_ABSORB keep original names, values only.
- warmUp: zero new materials, zero new uniforms, zero new pipelines.
  Existing coverage exercises the exact recoloured shaders: water tube
  plus sheet strands standing through three render frames, crystal
  prism plus both depth materials plus prepass. A WGSL typo in any
  recoloured line rejects warmUp behind the loading screen with the
  material label, loud and early, before first cast. Spray warmUp at
  main.js line 179 covers spray.fragment.wgsl albedo edit.
- Stock materials: zero Babylon StandardMaterial or PBRMaterial in
  src/spells. Water, crystal, depth, prepass all stay ShaderMaterial
  with WGSL. Zero stock light dependency enters this step.
- Shared palette: keys 1, 2, 3, 5 share one amber body. Spice Lash and
  Dust Devil read as one material family. Accept for Step 6 per r6
  consensus. Per-spell split is a later uniform step.
- Light pool overlap: five declarations, four slots, unchanged from
  original. Overlap loser depends on update order in spellSystem:
  sweep, ribbon, bloom, crystallize, vortex. Vortex light drops first
  in a full overlap. Behaviour identical to original, colour aside.
- Warm-up geometry colour: synthetic strands and prism now render
  amber during warm-up frames behind the loading screen. finishWarmUp
  clears strands 0 and 1 and zeroes the crystal texture before the
  run loop. Zero amber residue reaches the first player frame.

## Screenshot gate criteria

Player POV in Anthony Chrome, clicked in, running game, default
settings, exposure 0.105. Five cast shots plus one idle shot.

1. Key 1 Crescent Surge: amber crest, sand channel and berms behind,
   warm pool at crest, crest core keeps orange hue at peak envelope.
2. Key 2 Spice Lash hold and release: amber stream from hand, thrown
   arc reads spice, ground under arc shows zero light pool.
3. Key 3 Spice Blow: orange column at aim point, crater rim lit warm,
   crater centre keeps orange, white core absent or under a quarter of
   crater diameter, fallout curtain sandy.
4. Key 4 Spice Shards: amber prisms standing in sand, warm ember pool,
   facet cores hot yet hue-readable, zero blue or white ice read.
5. Key 5 Dust Devil: sand helices round player, warm pool at body,
   helix cores keep orange through the milk 0.88 body.
6. Idle: dunes, golden ridges, character, footprint track match the
   Step 2b plus Step 3 green shot. Wake spray warm and clean.
7. Hint shows 1 surge through 5 devil. F1 panel shows Abilities group,
   Ability light, Ability spray, Spice depth.
8. Zero black canvas, zero blue spell body, zero console shader
   errors, first cast of each key hitch-free, warmUp held.

Fail on white crater core past the quarter-diameter mark, blue body,
black frame, or first-cast freeze. White core alone routes to the trim
table, one literal group per commit, gate again. Other failures route
to revert.

## Revert point

Last green on record: Step 2b plus Step 3 gate PASSED, commits cbfb94a
and 86ed9a8 per PROGRESS.md, Step 4a commit c0f3038 pushing, Step 5
wake pushing. Step 6 lands as its own commit after Step 4a and Step 5
gates pass, hash recorded at apply time. Revert is one git revert of
the Step 6 commit, labels and literals together, returning spell
colour to original blue with warmUp and uniform wiring untouched at
every point in the chain.
