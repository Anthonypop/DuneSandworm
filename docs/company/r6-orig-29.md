# R6 Orig 29: Max Shaders Preparation

Scope: prep only. Source files stay untouched in this round.
Max means the current ultra preset at full cost. Settings line 14 sets
preset ultra. Lines 218 to 224 show ultra as an empty delta object, so
ultra inherits every default: resolutionScale 1.0, deformResolution 2048,
taa, ssr, dof, bloom, grain and sharpen all true.

## Teach-back: relevant original code

### Sand glints
`src/shaders/lib/shading.wgsl` lines 108 to 201 hold two world-space hash
octaves. Fine cell 0.052 m, sharpness 780. Coarse cell 0.185 m, sharpness
1500, weight 1.35. Occupancy gate `r2.x > 0.62` returns zero. Facet tilt
runs 0.10 to 0.36. Grazing gate uses `pow(1.0 - NdotV, mix(1.5, 5.0,
grazeGate))`. Sun gate fades in from NdotL 0.02 to 0.35, then cuts up to
55 percent by NdotL 0.95. Each octave fades as pixel footprint grows from
0.55 cell to 2.2 cell. Call site: `snow.fragment.wgsl` lines 478 to 488,
guarded by glintIntensity above 0.001 and rockExposed below 0.5.
Defaults: glintIntensity 0.55, glintGrazing 0.72, settings lines 47 to 48.
Glints sit fixed in world space, so TAA integrates them cleanly. Bloom
Karis averaging keeps one hot pixel from flickering. Source notes:
r5x-b09-glints, r5-02-sand-shader.

### Sky dust
Original code has zero dedicated dust system. Dust read comes from three
existing terms. One: Mie scatter in `lib/atmosphere.wgsl`, H_MIE 1200,
MIE_G 0.76, baked into the 512 by 256 sky LUT with SH irradiance. Two:
aureole in `sky.fragment.wgsl` line 172, `pow(mu, 1400) * 5.5 +
pow(mu, 64) * 0.28`, scaled 0.5 by sun colour and intensity. Three:
cirrus lines 175 to 200, 4-octave fbm, cloudAmount 0.35 set in
`src/render/sky.js` line 357, warm cloud colour already in Step 2.
Aerial inscatter in atmosphere.wgsl reuses the same LUT, so sky, fog,
ambient and reflections stay in agreement. Source notes: r5x-b02-sky-shader,
r5-04-sky.

### Post grade
Chain: depth prepass, SSR, TAA, shafts, bloom, DoF, tonemap composite,
sharpen. Tonemap file lines 177 to 236: exposure multiply, bloom add in
exposed units, contrast in linear about 0.18 middle grey, AgX curve,
agxLook saturation 1.14, vignette, grain after encode. Frozen values:
exposure 0.105, contrast 1.14, bloomStrength 0.22, grainStrength 0.022,
sharpenStrength 0.55, settings lines 86 to 101 area. Sun azimuth 118,
elevation 13.0, intensity 4.2 stay frozen with the grade. Source notes:
r5x-b03-post-grade, r5-05-post.

### Worm skin
Original code has zero worm. Nearest donor is `char.fragment.wgsl`, 328
lines: wrap diffuse 0.18, backScatter transmission, anisotropic GGX,
Charlie sheen with grazing gate, SH ambient plus ground bounce 0.40,
ambient sheen rim, sky LUT reflection at roughness mip, spell lights,
aerial perspective. Material slots: matAlbedo and matParams, 8 slots of
vec4, character.js lines 58 to 88, setters lines 476 to 477, uniform list
line 203. Worm skin reuses this lighting stack with new slot values.
A fresh worm material needs the full registration path from r5x-b04:
uniform list, onApply setters, depth and prepass twins, warmUp entry.

### Scarf translucency
Cloth shares char.fragment.wgsl. Transmission term lines 232 to 237:
`backScatter(N, L, V, 0.4, 4.0, 1.0)` times sun, albedo, transmit value,
sssStrength, shadow mix 0.35 to 1.0. Slot 5 trim and scarf: albedo
0.120, 0.195, 0.310, roughness 0.70, character.js line 65. Params line 85:
sheen 0.25, anisotropy 0.60, transmission 0.12, weave 1.00. Verlet panels
feed cloth.vertex.wgsl through lib/charSkin.wgsl sampleCloth. Texture rows
and panel slots stay frozen. Source notes: r5x-b05-scarf-shader, r5-09-scarf.

## Cost per feature at Max

Estimates from r5x-b10-shader-perf, 1920 by 1080, ultra defaults.
Units: percent of one frame GPU cost. Ranking tool only. Real numbers
come from the overlay GPU timer in Anthony Chrome.

| Feature | Cost | Driver |
| --- | --- | --- |
| Sand glints | under 1, inside terrain 28 to 40 | two hash octaves, early gate exit, near field only |
| Sky dust terms | sky total 1 to 5 | LUT tap per sky pixel, bake cost at load only |
| Post grade | chain 15 to 25, composite 3 to 5 | five full-res RGBA16F passes, bandwidth floor |
| Worm skin | character class 1 to 3, grows with coverage | PCSS 20 taps, spell loop 4, aerial per pixel |
| Scarf translucency | near zero added | one backScatter call, tiny screen coverage |
| TAA resolver for glints | 4 to 7 | 9 current taps, 5 history taps, RGBA16F history |
| Bloom for glint and sun | 1 to 2 | quarter and sixteenth resolution |

Key scaling facts: resolutionScale moves pixel work with scale squared.
Shadow cascades 3 by 2048 and deform sim 2048 stay fixed at every scale.
Disabled post passes still cost a full screen copy.

## Review verdict and exact proposed small diff

Verdict: prepare five separate numeric diffs, ship one at a time, each
with own commit and own screenshot gate. A combined Max diff hides which
term broke the frame. Order by risk, cheapest first: scarf, glints, sky
dust, post grade, worm skin last since worm needs new material plumbing.

First diff, exact, numeric literal only, zero new identifiers:

File: `src/character/character.js`, line 85, PARAMS slot 5.
Old value: `[0.25, 0.60, 0.12, 1.00],`
New value: `[0.25, 0.60, 0.20, 1.00],`
Effect: scarf transmission 0.12 to 0.20. Backlit edge glows warmer.
Watch grey desaturation, the failure mode named at character.js lines
73 to 77. Roll back to 0.16 if colour washes out.

Queued diffs, each gated alone after the scarf gate passes:

1. Glints: `src/core/settings.js` line 47, glintIntensity 0.55 to 0.70.
   Keep glintGrazing 0.72. Keep cell sizes, tilt, sharpness frozen.
2. Sky dust: `src/shaders/sky.fragment.wgsl` line 172, aureole wide term
   0.28 to 0.40. Keep tight term 5.5 frozen. Sky LUT rebakes on sun move
   only, so check horizon agreement with aerial inscatter in the shot.
3. Post grade: `src/core/settings.js` bloomStrength 0.22 to 0.26 alone.
   Exposure 0.105, contrast 1.14, grain 0.022 stay frozen this step.
4. Worm skin: reuse char slot system, spare slot 7 first. New material
   path only with uniform list, setters, depth twin, prepass twin and
   warmUp entry in the same diff. Values come from r5x-b04 design.

## Risks

- NaN dt: title gate feeding dt 0 caused the black scene. Any Max toggle
  or preset switch must keep dt clamped above zero before damp or divide.
  Shader prep adds zero dt paths. Keep it that way.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers. The patch rename already cost
  one warmUp rejection. Numeric-only diffs dodge this class fully.
- Stock materials: Babylon StandardMaterial with zero stock lights and
  zero warm-up stays banned for worm skin and props. Custom WGSL only,
  matching the char.fragment pattern.
- warmUp: every new material gets whenReady behind the loading screen,
  main.js lines 173 to 189 pattern. Worm skin is the only queued item
  with new material risk. Scarf, glint, sky and post diffs reuse warmed
  materials, so compile risk stays near zero.
- Uniform contract: new uniform needs WGSL declaration, JS list entry and
  onApply setter together. Queued numeric diffs add zero uniforms.
- Glitter risk: loosening glint gates together multiplies. One knob per
  gate keeps the read sparse.
- Grade risk: exposure, contrast and bloom compound. One value per gate.
- Preset restore flaw: ultra empty object means balanced then ultra
  restores nothing, r5x-b10 section 5. Fix before Max becomes a user
  facing toggle: ultra lists every cost key at default value.

## Screenshot gate criteria

Player POV in Anthony Chrome, ultra preset, same spawn and sun each time.

1. Scarf: backlit shot, sun behind rider. Edge glow visible, scarf colour
   still reads blue, silhouette stays clear against sand.
2. Glints: low camera looking across sand into sun. Sparse sparkle near
   field, matte read looking down, zero shimmer carpet at mid distance,
   stable across two frames 1 second apart.
3. Sky dust: horizon shot toward sun. Warm haze band present, ridge line
   still separates from sky, fogged dunes match sky pixel beside them.
4. Post grade: full frame with sun, shadow and sky. Sand holds detail in
   highlight, shadows keep colour, bloom stays tight around sun and
   glints, grain even, zero clipped white field.
5. Worm skin: worm close shot plus rider scale shot. Skin reads dry and
   segmented, rim light present, feet contact shadow grounds the rider,
   frame time overlay recorded with the shot.
6. Every gate: HUD live plus 3D scene live in the same shot. HUD alone
   proves zero. Console clean, warmUp completes behind loading screen.

## Revert point

Last green: Step 1 exact copy commit 25e6800, gate passed. Step 2 palette
commit 538e17a703ab8973c19e855560089c2146c9404b, gate pending parent
screenshot. Each Max diff reverts alone to the prior green commit.
Scarf diff revert: restore line 85 transmission to 0.12, one literal.
