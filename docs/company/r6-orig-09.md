# R6 Orig-09: Max shaders preparation

Scope: prep only. No source file was edited. Clean tree sits at Step 2
palette, gate still pending per PROGRESS.md. Max here means the ultra
preset path in `src/core/settings.js` line 14, with every feature staged
as its own small diff, own commit, own screenshot gate.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, prior notes r5x-b01, r5x-b03,
r5x-b04, r5x-b05, r5x-b09, r5x-b10, r5-09, plus original code in
`~/workspace/snowflow-reference` and the clean tree copies.

## Teach-back: original code per feature

### Sand glints
Original `lib/shading.wgsl` lines 108 to 201: `glintOctave` hashes a
world-space cell, 62 percent of cells hold one jittered facet, tilt
0.10 to 0.36 off the normal, disc radius 0.17 cell. `snowGlints` runs
two octaves, cell 0.052 m at sharpness 780 and cell 0.185 m at 1500,
each faded out as pixel footprint grows past the cell. A grazing gate
`pow(1 - NdotV, mix(1.5, 5.0, grazeGate))` keeps sparkle across the
surface and matte looking down. A sun gate fades sparkle in from
NdotL 0.02 and cuts 55 percent by NdotL 0.95. Call site
`snow.fragment.wgsl` lines 482 to 488 adds raw sun radiance times
shadow, scaled 0.55, before occlusion and aerial perspective. World
anchoring lets TAA integrate each glint. Sand is darker than snow, so
the same glint energy reads stronger against it. Loosening gates
multiplies fast, per r5x-b09.

### Sky dust
Original `sky.fragment.wgsl` reads one equirect sky LUT, marches the
far ridge inside a thin horizon band, adds solar disc plus aureole,
then cirrus: 4-octave `fbmd` on a high plane, wind stretched, faded at
horizon and zenith, mixed at `cloud * 0.62` line 198. Step 2 already
set `cloudAmount` 0.35 in `src/render/sky.js` line 357 and warmed the
cloud colour. Dust prep reuses this cirrus path with warmer, lower,
thinner values. A true horizon dust band needs new logic and waits
for its own step after the numeric probe.

### Post grade
Original `post/tonemap.fragment.wgsl` order: radial smear, shafts in
scene radiance, exposure multiply, bloom add, speed strands, contrast
about the 0.18 pivot in linear, AgX with `agxLook(v, 1.14)`
saturation restore, vignette, sRGB encode, grain last. Defaults in
settings lines 88 to 100: AgX, exposure 0.105, contrast 1.14,
bloomStrength 0.22, grainStrength 0.022. Exposure 0.105 was measured
for bright snow. Prior note r5x-b03 puts lit sand near scene red 4.0,
so the frame reads dim at snow exposure. Bloom knee sits in exposed
units, so exposure and bloom move as a coupled pair across two gates.

### Worm skin
Clean tree has no worm files yet. Prep contract comes from original
`char.fragment.wgsl` plus r5x-b04: one custom WGSL material, slot id
in `aux.x`, baked occlusion in `aux.y`, wrapped diffuse, back-scatter
transmission, Charlie sheen, `envBRDFApprox` with a roughness-mip
sky LUT tap, shared shadow lookup, shared aerial perspective last.
Ring plates, dust in grooves, wet throat and tooth translucency ride
on that skeleton. Skin lands only with the worm geometry step.

### Scarf translucency
Original cloth vertex work is a pass-through. Lighting lives in
`char.fragment.wgsl` lines 232 to 237: `backScatter(N, L, V, 0.4,
4.0, 1.0)` times albedo, sun, slot transmission and `sssStrength`.
Slot 5 trim and scarf carries transmission 0.12 in `PARAMS`,
`src/character/character.js` line 85. Sheen and anisotropic GGX sit
beside it, gated on NdotL above 0, so a backlit scarf glows through
transmission plus ambient rim. One numeric lift is enough for prep.

## Cost per feature (estimates, confirm on Anthony Chrome)

Reference frame and shares from r5x-b10: 1080p, ultra, terrain beauty
28 to 40 percent of GPU frame, post chain 15 to 25 percent, shadow
cascades 8 to 14 percent. VM has no WebGPU adapter, so all figures
below are structure estimates for ranking.

| Feature | Added cost | Why |
|---|---|---|
| Sand glints, value tune | ~0 | Same two hash octaves, same taps. Tighter gate exits earlier. |
| Sky dust, value tune | ~0 | Same 4-octave fbmd, sky pixels only. |
| Sky dust, new horizon band later | Low | One extra noise read on sky pixels, gated by view height. |
| Post grade values | ~0 | Same 9 passes. Exposure and contrast are scalars. |
| Worm skin | Coverage bound | One sky tap plus shadow taps per worm pixel. Small screen share at distance, large share in a close breach shot. Plus depth and prepass draws if it casts. |
| Scarf transmission lift | ~0 | Term already runs. Scalar change only. |

Budget rule: each feature note states coverage, tap count and tier
behaviour. Balanced preset already drops SSR and DoF and halves
deform resolution, per settings lines 218 to 226.

## Exact proposed small diffs, staged in order

Each diff lands alone after the Step 2 gate passes. Values only.
Zero new identifiers. Zero logic change.

Diff A, post grade probe, `src/core/settings.js`:
- Line 96: `exposure: 0.105` to `exposure: 0.14`
- Line 97: `contrast: 1.14` to `contrast: 1.12`
Hold bloomStrength 0.22 for this gate so bloom shift stays readable.

Diff B, sand glints, `src/core/settings.js`:
- Line 47: `glintIntensity: 0.55` to `glintIntensity: 0.40`
- Line 48: `glintGrazing: 0.72` to `glintGrazing: 0.80`

Diff C, sky dust probe, `src/render/sky.js` plus sky shader:
- `src/render/sky.js` line 357: `cloudAmount` 0.35 to 0.28
- `src/shaders/sky.fragment.wgsl` line 198: `cloud * 0.62` to
  `cloud * 0.45`

Diff D, scarf translucency, `src/character/character.js`:
- Line 85 slot 5: `[0.25, 0.60, 0.12, 1.00]` to
  `[0.25, 0.60, 0.22, 1.00]`

Diff E, worm skin: review verdict only. Build waits for worm
geometry. When built, copy the char material contract above, custom
WGSL, warmUp gate included from day one.

## Risks

- NaN dt: title or pause frames feeding dt 0 poison damp and
  division, then camera roll, then every vertex. Guard dt before any
  Max feature work touches the loop. Shader values here carry no dt.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common stay banned as identifiers. Diffs A to D add
  zero identifiers, so compile risk stays near zero.
- Stock materials: zero stock lights exist in this scene. Worm and
  any new prop use custom WGSL with the shared sky and shadow path.
- warmUp: every new material gets a `whenReady` gate behind the
  loading screen, matching `src/main.js` lines 173 to 189. A compile
  failure must surface at boot, during loading.
- Exposure and bloom coupling: Diff A lifts exposed values into the
  bloom knee. Judge glow at the gate before touching bloomStrength.
- Glint glitter: wider tilt or softer gate turns sand into glitter.
  Diff B moves both knobs toward restraint.
- Uniform wiring: any later new uniform needs a JS list entry plus
  an onApply setter, names matching WGSL exactly.

## Screenshot gate criteria

Player POV in Anthony Chrome, same viewpoint each diff, ultra preset.
1. Scene renders: terrain, sky, character, shadows all visible.
2. Diff A: lit sand holds crest detail, shadows keep warm hue, sky
   keeps gradient, bloom stays a soft halo around sun and glints.
3. Diff B: glints sparkle looking across the slope, stay sparse
   looking down, zero shimmer carpet in the mid-distance.
4. Diff C: horizon reads dusty and warm, ridge feet melt into haze,
   zenith stays clean.
5. Diff D: backlit scarf edge glows warm, robe silhouette holds.
6. Ride downhill with W: track forms, camera follows, HUD live.
7. Overlay GPU ms recorded per diff, median and p99 noted.

## Revert point

Last green: Step 1 exact copy commit 25e6800, gate passed. Step 2
palette commit 538e17a703ab8973c19e855560089c2146c9404b, gate pending.
Each Max diff reverts alone to the prior green commit on any break.
