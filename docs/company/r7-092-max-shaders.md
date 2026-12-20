# R7-092: Max shaders staging, diff author

Scope: staging plan only. Zero source files edited in this slice.
Gate state read from PROGRESS.md: Step 2b palette trim plus Step 3 UI
reskin PASSED in Anthony Chrome Dec 20 19:01 HKT, sand dunes, golden
ridges, hooded character, deep footprint track, zero black scene.
Step 4a stillsuit palette commit c0f3038 pushing, gate pending.
Step 5 wake commit eb53fd1 and Step 6 spells pushing, gates pending.
Max shaders stay last in the step order. Every diff below waits for
the 4a, 5 and 6 screenshot gates, then lands alone, own commit, own
push, own player POV screenshot gate, per SNOWFLOW_NOTES.md safe diff
rules. Exposure stays frozen at 0.105 until its own gate, M11 below.
This reorders r6-orig-09, which put the exposure probe first.

## Teach-back: original code

### Shading, src/shaders/lib/shading.wgsl plus snow.fragment.wgsl
- Wrapped diffuse: wrapDiffuse pushes light past the terminator.
  snow.fragment.wgsl line 414 sets wrapAmount from 0.62 down to 0.15
  as compression or rock exposure rises. Sand grains scatter far less
  than packed snow, so this term is a candidate for later restraint.
- Subsurface: snowSubsurface lines 69 to 101. Shallow tint
  vec3f(1.0, 0.90, 0.76), deep tint vec3f(1.0, 0.62, 0.36), already
  warmed in the palette steps. Thin edges transmit wide and bright,
  deep areas transmit narrow and dim. Call sites snow.fragment.wgsl
  lines 419 to 426 and 473 scale by sssStrength, keep 42 percent of
  the term inside shadow, multiply by sand albedo vec3f(0.62, 0.42,
  0.24) at line 320. Footprint walls and berm crests glow through
  this path, which protects track readability seen at the last gate.
- Glints: glintOctave lines 113 to 140. 62 percent of world cells
  hold one jittered facet, tilt 0.10 to 0.36 off the normal, disc
  radius 0.17 cell. snowGlints lines 152 to 201 runs cell 0.052 m at
  sharpness 780 plus cell 0.185 m at sharpness 1500 scaled 1.35,
  each faded by pixel footprint. Grazing gate pow(1 - NdotV,
  mix(1.5, 5.0, grazeGate)). Sun gate smoothstep(0.02, 0.35, NdotL)
  times a 55 percent cut by NdotL 0.95. Call site lines 482 to 488
  adds sunRadiance times glint times shadow times 0.55. World
  anchoring lets TAA integrate each sparkle. Darker sand albedo
  raises glint contrast against the surface, so snow values read
  hot on sand. Settings today: glintIntensity 0.55 line 47,
  glintGrazing 0.72 line 48.
- Ambient: SH irradiance plus a 0.28 bounce term plus sky LUT
  reflection at roughness mip, snow.fragment.wgsl lines 443 to 457.
  Shadowed faces take their hue from this sky path. Step 2 watch
  item stands: shadowed faces and distant ridges read blue-grey
  teal, sky reads deep blue.

### Sky, src/render/sky.js plus src/shaders/sky.fragment.wgsl
- One Nishita equirect LUT feeds skybox, SH ambient, reflections and
  aerial inscatter. Sun azimuth 118, elevation 13.0, intensity 4.2
  stay frozen with the bake.
- Solar disc plus aureole lines 163 to 173: disc gain 42.0, aureole
  pow(mu, 1400) * 5.5 plus pow(mu, 64) * 0.28, halved.
- Cirrus lines 179 to 198: 4-octave fbmd on a high plane, wind
  stretched cp.x *= 0.28, smoothstep(0.06, 0.34, n), horizon and
  zenith fades, cloudAmount 0.35 set in sky.js line 357, warm cloud
  colour mix, final mix factor cloud * 0.62 line 198. Effective peak
  mix today: 0.35 * 0.62 = 0.217. Dust staging reuses this path with
  thinner values. A true horizon dust band needs new logic and a
  later step of its own.

### Post, src/post/postChain.js plus shaders/post/tonemap.fragment.wgsl
- Order in tonemap main: radial smear, shafts added in scene
  radiance, exposure multiply line 177, bloom add lines 182 to 187
  weighted near 0.35 plus far 0.65, speed strands, contrast about
  the 0.18 pivot in linear lines 199 to 200, AgX with
  agxLook(v, 1.14) line 212, vignette, sRGB encode, grain last.
- Defaults settings.js lines 96 to 100: exposure 0.105, contrast
  1.14, bloomStrength 0.22, grainStrength 0.022, sharpenStrength
  0.55. Shaft strength 0.30 line 44.
- Bloom knee lives in postChain.js lines 392 to 403: threshold 3.0,
  knee 1.4, in exposed units. Exposure moves lit sand toward that
  knee, so bloom judgement waits until after the exposure gate.
- Exposure 0.105 was measured for sunlit snow near linear 12. Lit
  sand albedo red 0.62 puts the frame dimmer at the same exposure,
  per r6-orig-09. The lift still waits for gate M11 so every earlier
  diff gets judged at one fixed exposure.

### Character transmission, for the scarf diff
- char.fragment.wgsl lines 232 to 237: backScatter(N, L, V, 0.4,
  4.0, 1.0) times sun, albedo, slot transmission, sssStrength,
  shadow mix 0.35 to 1.0.
- PARAMS in character.js line 85, slot 5 trim and scarf:
  [0.25, 0.60, 0.12, 1.00], fields sheen, anisotropy, transmission,
  weave depth. The comment above PARAMS warns that generous
  transmission desaturates the garment. Step 4a changes the albedo
  under this term, so the scarf diff waits for the 4a gate.

## Ranked diffs in gate order

Values only. Zero new identifiers. Zero logic change. Cost estimates
are structure estimates from r6-orig-09 and r5x-b10 shares: terrain
beauty 28 to 40 percent of GPU frame at 1080p ultra, post chain 15
to 25 percent, shadow cascades 8 to 14 percent. The VM has no WebGPU
adapter. Confirm each diff with overlay GPU ms, median and p99, in
Anthony Chrome at the same viewpoint, ultra preset.

| Gate | Exact diff | Cost | Watch items |
|---|---|---|---|
| M1 glints | settings.js line 47 glintIntensity 0.55 to 0.40; line 48 glintGrazing 0.72 to 0.80 | ~0 ms, same two hash octaves, tighter gate exits earlier | Sparkle across slope yes, sparse looking down, zero shimmer carpet mid-distance, track still readable |
| M2 sky dust probe | sky.js line 357 cloudAmount 0.35 to 0.28 | ~0 ms, same 4-octave fbmd on sky pixels | Horizon warmth, zenith stays clean, ridge feet melt into haze, deep blue sky watch item |
| M3 sky mix, only if M2 still heavy | sky.fragment.wgsl line 198 cloud * 0.62 to cloud * 0.45 | ~0 ms, same taps | Combined peak mix 0.28 * 0.45 = 0.126 versus 0.217 today; skip M3 if M2 passes clean |
| M4 scarf transmission | character.js line 85 slot 5 [0.25, 0.60, 0.12, 1.00] to [0.25, 0.60, 0.18, 1.00] | ~0 ms, term already runs | Backlit scarf edge glows warm, robe silhouette holds, albedo keeps saturation; 0.22 stays a second probe only if 0.18 reads weak |
| M5 sand subsurface restraint | settings.js line 49 sssStrength 1.0 to 0.80 | ~0 ms, scalar on existing term | Footprint wall glow and track depth, berm crest glow, shadowed face hue. Shared uniform: terrain, character, crystals, waterBody and surfWake all read S.sssStrength, so judge scarf and spells in the same shot |
| M6 dust haze | settings.js line 29 fogDensity 0.0072 to 0.0086 | ~0 ms, aerial term already runs per pixel | Distant ridge contrast, blue-grey teal watch item, horizon seam where dunes meet sky, near field stays crisp |
| M7 shafts restraint | settings.js line 44 shaftStrength 0.30 to 0.24 | ~0 ms, same quarter-res shafts pass | Crest spill reads as dust glare, sun halo stays soft, zero milky veil over lit sand |
| M8 grain | settings.js line 99 grainStrength 0.022 to 0.016 | ~0 ms, scalar in composite | Shadow detail survives, sky gradient stays smooth, zero banding steps |
| M9 sharpen | settings.js line 100 sharpenStrength 0.55 to 0.45 | ~0 ms, same full-res pass | Crest edges crisp, glint sparkle stays discrete, zero halo ringing on ridge lines |
| M10 contrast | settings.js line 97 contrast 1.14 to 1.12 | ~0 ms, scalar about 0.18 pivot | Crest detail in lit sand, warm hue in shadows, sky gradient holds. Exposure still 0.105 here |
| M11 exposure, own gate | settings.js line 96 exposure 0.105 to 0.125, every other value held | ~0 ms, scalar multiply line 177 | Lit sand crest detail, bloom halo size, sky shoulder, shadow warmth. Plus 19 percent, about a quarter stop. r6-orig-09 proposed 0.14; stage 0.125 first, then 0.14 as M11b only if the frame still reads dim |
| M12 bloom recheck, only if M11 halo reads milky | settings.js line 98 bloomStrength 0.22 to 0.18 | ~0 ms, same bloom passes | Halo hugs sun disc and glints, lit field stays below the knee at threshold 3.0, zero uniform veil |
| M13 worm skin | Review verdict only in this slice. Build waits for worm geometry step | Coverage bound: one sky tap plus shadow taps per worm pixel, plus depth and prepass draws if it casts | Custom WGSL copying the char contract: slot id, baked occlusion, wrapped diffuse, back-scatter, sheen, envBRDFApprox sky tap, shared shadow lookup, aerial perspective last, warmUp gate from day one |

Held frozen through M1 to M10: exposure 0.105, sun azimuth 118,
elevation 13.0, intensity 4.2, tonemap AgX, agxLook saturation 1.14,
bloom knee threshold 3.0 and knee 1.4, sky LUT and SH formats,
deformation buffer format and channels.

## Risks

- NaN dt: title or pause frames feeding dt 0 poison damp and
  division, then camera roll, then every vertex, per
  SNOWFLOW_NOTES.md root cause 1. Guard commit 4ebf2bc clamps the
  one dt division in the tree. Shader values in M1 to M12 carry
  zero dt. Any Max work touching the loop rechecks the guard first.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common stay banned as identifiers. M1 to M12 add
  zero identifiers, so compile risk stays near zero. M3 edits one
  numeric literal inside sky.fragment.wgsl; the surrounding names
  stay untouched.
- warmUp: main.js lines 173 to 189 gate terrain, figure, spray,
  wake, spells, sky material, depth pass and every post pass behind
  whenReady during loading. M1 to M12 reuse warmed materials, so
  zero new warmUp entries. M13 worm skin gets its whenReady gate in
  the same diff that creates the material, plus depth and prepass
  materials if it casts.
- Stock materials: the scene carries zero stock lights. Worm skin
  and any new prop use custom WGSL on the shared sky and shadow
  path. Babylon StandardMaterial stays out, per root cause 3.
- Uniform wiring: M1 to M12 change values behind existing uniforms
  with existing JS setters. Any later new uniform needs a JS list
  entry plus an onApply setter, names matching WGSL exactly.
- Shared sssStrength at M5: five systems read one setting. A sand
  win with a scarf or spell regression still fails the gate.
  Fallback if M5 splits that way: revert M5, then scale the two
  terrain call sites in snow.fragment.wgsl lines 421 and 473 by a
  literal 0.8 factor in a fresh gate.
- Glint glitter: loosening tilt or gate values multiplies sparkle
  fast on dark sand. M1 moves both knobs toward restraint.
- Exposure and bloom coupling at M11: judge glow in the M11 shot
  before touching bloomStrength at M12. One variable per gate.
- Attribution: M1 changes two literals inside one term, both toward
  restraint, judged as one glint system. Every other gate changes
  one literal.

## Screenshot gate criteria

Player POV in Anthony Chrome, same viewpoint each gate, ultra
preset, title shot plus click plus W downhill shot.
1. Scene renders: terrain, sky, character, shadows, HUD all live.
   Zero black canvas. Zero compile stall after click.
2. Golden ridges and sand hue hold from the Step 2b plus Step 3
   passed shot. Deep footprint track stays readable after W.
3. Per-gate watch items from the table pass in the same frame.
4. Camera follows downhill, track forms behind the character.
5. Overlay GPU ms recorded per gate, median and p99, same viewpoint.
   A median rise beyond noise fails the gate for review.
6. M11 extra: compare against the M10 shot side by side. Crest
   detail, bloom halo and sky gradient each get a pass or fail call
   before M11b or M12 gets proposed.

## Revert point

Last passed gate: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8
and Step 3b commit d9bf293, passed Dec 20 19:01 HKT. Step 4a commit
c0f3038, Step 5 commit eb53fd1 and Step 6 spells each need their
own passed gate before M1 starts. Each M gate reverts alone to the
prior green commit on any break. Exposure reverts to 0.105 alone,
leaving M1 to M10 values in place.
