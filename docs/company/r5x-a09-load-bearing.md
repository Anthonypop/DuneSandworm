# Dept A9: Load-bearing registry

Sources: all 30 r4 maps in `~/workspace/DuneSandworm-clean/docs/company/`
(r4-01 to r4-30) and the pristine settings in
`~/workspace/DuneSandworm-clean/src/core/settings.js`, cross-checked against
the pristine constants in the clean tree. Read-only collection. No code changed.

How to read this registry:

- Frozen means: do not change in a palette, reskin, or feature diff. A change
  needs its own commit, its own screenshot gate, one variable at a time, and
  revert to last green on any render break (r4-29 diff guard, r4-01).
- FROZEN-COLOUR (r4-03 term) means the value affects colour or light and stays
  untouched until the step 2 screenshot is green, so a dull frame can be
  blamed on exactly one cause. After green these move one at a time only.
- File column gives the pristine source file first, then the r4 map that
  froze it. Paths are relative to the clean tree root unless stated.
- Values are copied exactly as shipped in the pristine tree. Where a map
  proposed a later trial value, the pristine value is registered and the
  proposal is not registered.

## 1. Boot, frame loop, loading

| Value | File | Why frozen |
|---|---|---|
| WebGPU engine options: antialias false, stencil false, high-performance, enableAllFeatures, setMaximumLimits | src/main.js (r4-01) | Each feeds a downstream assumption: TAA handles edges, timestamp-query and float filtering depend on the feature and limit flags |
| registerShaders() after engine init, before first material constructor (Sky onward) | src/main.js (r4-01) | Materials built before registration have no WGSL to compile |
| Rendering groups sky 0, terrain 1, alpha systems 2; setRenderingAutoClearDepthStencil false for groups 1 and 2 | src/main.js (r4-01) | Restoring Babylon default depth clearing breaks water and spray depth testing against the opaque scene |
| await sky.solve() before Terrain, Character, SprayField, SurfWake, SpellSystem | src/main.js (r4-01) | All of them consume sky lighting at construction |
| await terrain.build() before spawn height sample, SnowContact, SurfWake, SpellSystem, rig.groundAt closure | src/main.js (r4-01) | All read terrain heights or terrain.deform |
| DepthPass constructed after ShadowSystem, before casters register; constructor order rig before spells and post, figure before contact and spells, spray before contact, wake and spells, overlay before initInput | src/main.js (r4-01, r4-13) | Registration order is the pass schedule |
| spells.addConsumers lists every spell-lit material; every prepass drawable registers with depthPass in the same diff that adds it | src/main.js (r4-01) | A missing consumer stays unlit by spells; a missing caster shows post-chain artifacts (SSR, DOF, shafts) |
| Warm-up order and awaits; three warm frames with nextFrame yields; loading.done() after runRenderLoop registration; resetSpikes timeout after done | src/main.js (r4-01, r4-02) | Cutting warm frames pushes render target allocation into the first visible frames |
| _vel single module-scope allocation | src/main.js (r4-01) | Per-frame allocation is a perf regression the original deliberately avoids |
| Frame dt cap 100 ms, applied before perf sample and checkSpike | src/main.js, src/core/perf.js (r4-02) | Simulation protection and stats honesty share one variable; a 500 ms stall records as 100 ms. Frozen quirk until green |
| Frame order: pollInput first, character then clamp then figure then contact, rig before post.update, shadow refit before spells and figure.sync, deform writers before terrain.update, emitters before spray.update, scene.render() before stats and overlay, input endFrame last | src/main.js (r4-02) | Order invariants; new systems get one construction line, one update line, optional warm-up and mark. No new loop, no reorder, no timestep rewrite |
| Perf stats and systemMs mutated in place, never reassigned; CAP 512 ring | src/core/perf.js (r4-02, r4-30) | Overlay and SNOWFLOW.perfStats hold live references; segment labels stay stable so before and after numbers stay comparable |
| DOM ids boot, boot-bar, boot-phase, hint, nogpu; classes gone, show | src/core/loading.js, index.html (r4-06) | Frozen DOM contract; every lookup is null-guarded, so a rename silently breaks bar, fade, or failure screen |
| Loading phase fractions monotonic in step order; terrain build owns 0.34 to 0.62, warm-up owns 0.78 to 0.92 | src/main.js, src/core/loading.js (r4-01, r4-06) | Weights are honest about cost; step 3a changes label text only |
| done() hold 360 ms; hint and boot removal timer 6000 ms | src/core/loading.js (r4-06) | Frozen timings; hint stays a fixed 6 seconds with no early dismiss |
| whenReady timeout 25000 ms; bindMatrixArray private _matrixArrays slot write | src/core/gpuUtil.js (r4-06) | Frozen timings and private-slot write; a Babylon upgrade is the moment to recheck |
| Failure behaviour: missing WebGPU or failed device init shows one message and stops | src/main.js (r4-01) | No fallback branch, no retry loop, no partial boot |

## 2. Pristine settings defaults (all 55 keys)

Source for every row: `src/core/settings.js` pristine defaults, verdicts from
r4-03, confirmed in r4-12 (sun list), r4-14 (post keys), r4-30 (defaults
table). Count check from r4-03: 55 defaults, 2 STEP2, 20 FROZEN-COLOUR,
33 FROZEN. The 2 STEP2 exceptions are listed after the table.

| Value | File | Why frozen |
|---|---|---|
| preset = "ultra" | src/core/settings.js (r4-03) | FROZEN. Quality tier name; ultra preset is empty, so it restores nothing (r4-30 trap 1) |
| resolutionScale = 1.0 | src/core/settings.js (r4-03, r4-30) | FROZEN. Render resolution, performance lane; a silent change invalidates the perf baseline |
| sunAzimuth = 118 | src/core/settings.js (r4-03, r4-12, r4-13) | FROZEN-COLOUR. Sun position, frozen per COMPANY step 2; windDirection offset is tied to it |
| sunElevation = 13.0 | src/core/settings.js (r4-03, r4-12, r4-13) | FROZEN-COLOUR. Below 10 degrees the scene goes flat; drives air mass, warm tint, and the whole shadow depth solve |
| sunIntensity = 4.2 | src/core/settings.js (r4-03, r4-12) | FROZEN-COLOUR. Beam energy; changing it confounds the palette read and breaks the sun to sky ratio |
| sunTempWarm = 1.0 | src/core/settings.js (r4-03, r4-12) | FROZEN-COLOUR. Already at max warm; scales Rayleigh optical depth in sky.js |
| ambientIntensity = 1.0 | src/core/settings.js (r4-03, r4-12) | FROZEN-COLOUR. Ambient level shared by terrain, character, wake, spells, particles |
| ambientBlue = 1.0 | src/core/settings.js (r4-03, r4-12) | FROZEN-COLOUR. Dead knob, no consumer in src; leave alone, removing it is churn with no visual gain |
| fogDensity = 0.0072 | src/core/settings.js (r4-03, r4-12) | FROZEN-COLOUR. Haze amount; fog colour itself lives in the atmosphere shader |
| fogHeightFalloff = 0.045 | src/core/settings.js (r4-03, r4-12) | FROZEN-COLOUR. Haze shape with height |
| fogStart = 24 | src/core/settings.js (r4-03, r4-12) | FROZEN-COLOUR. Haze start distance, no widget |
| aerialStrength = 1.0 | src/core/settings.js (r4-03, r4-12) | FROZEN-COLOUR. Aerial perspective strength; its colour comes from the sky solve |
| windDirection = 42 | src/core/settings.js (r4-03, r4-12) | FROZEN. Dune and sastrugi orientation; held 70 to 80 degrees from sunAzimuth or ridge structure reads flat. Feeds the bake once at load |
| windStrength = 1.0 | src/core/settings.js (r4-03, r4-12) | FROZEN. Wind amount for cloth, particles, cirrus drift |
| showMountains = true | src/core/settings.js (r4-03, r4-12) | FROZEN. Far range visibility toggle |
| mountainHeight = 2150 | src/core/settings.js (r4-03, r4-12) | FROZEN. Far range height in metres; its colour is sky territory |
| shaftStrength = 0.30 | src/core/settings.js (r4-03, r4-14) | FROZEN-COLOUR. Volumetric shaft brightness, post chain |
| glintGrazing = 0.72 | src/core/settings.js (r4-03) | FROZEN-COLOUR. Grazing gate shape; keep while glintIntensity moves, one variable at a time |
| sssRadius = 1.0 | src/core/settings.js (r4-03) | FROZEN-COLOUR. Scatter radius; revisit only if the step 2 shot shows a halo problem |
| detailNormalStrength = 1.0 | src/core/settings.js (r4-03) | FROZEN. Surface detail relief |
| macroHeightScale = 1.0 | src/core/settings.js (r4-03, r4-07) | FROZEN. Dune height scale; feeds the bake once at load, live slider changes desync heightTex, auxTex and heightCPU |
| sastrugiStrength = 1.0 | src/core/settings.js (r4-03) | FROZEN. Wind ridge relief amount |
| deformDepth = 1.0 | src/core/settings.js (r4-03, r4-10) | FROZEN. Trench depth scale; read height scales berm with it too, so caps read as metres only at 1.0 |
| deformBerm = 1.0 | src/core/settings.js (r4-03, r4-10) | FROZEN. Berm mass scale on write |
| refillRate = 1.0 | src/core/settings.js (r4-03, r4-10) | FROZEN. Trench refill speed; sets all four channel decay times (400 s, 250 s, 300 s, 900 s) |
| deformResolution = 2048 | src/core/settings.js (r4-03, r4-10, r4-30) | FROZEN. Deformation buffer size, preset controlled, no widget; never rebuilds live, preset A/B needs a reload |
| wakeHeight = 1.0 | src/core/settings.js (r4-03, r4-19) | FROZEN. Wake wall height multiple of 1.45 m, geometry value in a colour step |
| wakeSpray = 1.0 | src/core/settings.js (r4-03, r4-19) | FROZEN. Wake plume density |
| windStreaks = true | src/core/settings.js (r4-03, r4-14) | FROZEN. Speed streak toggle |
| streakStrength = 1.0 | src/core/settings.js (r4-03, r4-14) | FROZEN-COLOUR. Streak brightness, UI feel |
| showSpells = true | src/core/settings.js (r4-03) | FROZEN. Spell master toggle; off cancels everything in flight |
| spellLight = 1.0 | src/core/settings.js (r4-03, r4-21) | FROZEN-COLOUR. Spell light brightness |
| spellSpray = 1.0 | src/core/settings.js (r4-03) | FROZEN. Spell spray density |
| waterDepthTint = 1.0 | src/core/settings.js (r4-03, r4-21) | FROZEN-COLOUR. Water absorption tint scale; right value depends on sun elevation |
| taa = true | src/core/settings.js (r4-03, r4-14) | FROZEN. Antialiasing toggle; engine antialias is false because TAA handles edges |
| ssr = true | src/core/settings.js (r4-03, r4-14) | FROZEN. Ice reflection toggle, preset controlled |
| dof = true | src/core/settings.js (r4-03, r4-14) | FROZEN. Depth of field toggle, preset controlled |
| bloom = true | src/core/settings.js (r4-03, r4-14, r4-21) | FROZEN. Bloom toggle; name collides with the bloom spell, labels stay untouched |
| grain = true | src/core/settings.js (r4-03, r4-14) | FROZEN. Film grain toggle |
| sharpen = true | src/core/settings.js (r4-03, r4-14) | FROZEN. Sharpen toggle |
| tonemap = "agx" | src/core/settings.js (r4-03, r4-15) | FROZEN-COLOUR. Curve choice; mode map agx 0, aces 1, none 2, fallback 0 |
| exposure = 0.105 | src/core/settings.js (r4-03, r4-15) | FROZEN-COLOUR. Measured: sunlit snow near 12 linear lands at AgX 0.79; revisited after the step 2 shot, never in the same diff |
| contrast = 1.14 | src/core/settings.js (r4-03, r4-15) | FROZEN-COLOUR. Grade about middle grey 0.18 |
| bloomStrength = 0.22 | src/core/settings.js (r4-03, r4-15) | FROZEN-COLOUR. Bloom amount, snow glare tuning |
| grainStrength = 0.022 | src/core/settings.js (r4-03, r4-15) | FROZEN. Grain amount |
| sharpenStrength = 0.55 | src/core/settings.js (r4-03, r4-14) | FROZEN. Sharpen amount |
| showTerrain = true | src/core/settings.js (r4-03) | FROZEN. Visibility toggle, wiring in boot is load-bearing |
| showCharacter = true | src/core/settings.js (r4-03) | FROZEN. Visibility toggle, wiring in boot is load-bearing |
| showWake = true | src/core/settings.js (r4-03, r4-19) | FROZEN. Visibility toggle, wiring in boot is load-bearing |
| showLightShafts = true | src/core/settings.js (r4-03, r4-14) | FROZEN. Shaft pass toggle |
| wireframe = false | src/core/settings.js (r4-03) | FROZEN. Debug render mode |
| freezeTime = false | src/core/settings.js (r4-03, r4-02, r4-24) | FROZEN. Animation freeze; zeroes dt and time growth while rendering and input keep running |
| debugView = "beauty" | src/core/settings.js (r4-03) | FROZEN. Debug view selector |

Exceptions, the only 2 STEP2 settings (r4-03): `glintIntensity = 0.55` and
`sssStrength = 1.0` encode snow material behaviour (crystal sparkle,
translucent scatter) and are the sanctioned palette-step moves. Everything
else in the table stays until the step 2 screenshot is green.

Presets and store mechanics:

| Value | File | Why frozen |
|---|---|---|
| PRESETS: ultra {}, high {deformResolution 2048, resolutionScale 1.0, ssr true, dof true}, balanced {deformResolution 1024, resolutionScale 0.85, ssr false, dof false} | src/core/settings.js (r4-03, r4-30) | No preset touches any colour value, so a step 2 default change survives preset switching. Ultra restores nothing and set() never clears S.preset, so preset A/B needs a reload |
| S is one flat plain object read directly every frame; no getters, proxies, or allocation; listener map, onChange, set, applyPreset carry zero colour logic | src/core/settings.js (r4-03, r4-30) | Frozen store contract; set is called only from overlay and presets, never from the render loop |
| SCHEMA ranges, including glintIntensity 0 to 2 and sssStrength 0 to 3 | src/core/settings.js (r4-03) | Widget metadata; step 2 moves stay inside existing ranges and revert by restoring two numbers |
| Settings holds no RGB value anywhere | src/core/settings.js (r4-03) | Palette lives in shader albedo and tint constants; settings colour entries are scalar multipliers only |

## 3. Terrain, heightfield, clipmap

| Value | File | Why frozen |
|---|---|---|
| WORLD_SIZE = 2048, HEIGHT_RES = 4096, AUX_RES = 2048, PLAY_RADIUS = 620 | src/terrain/heightfield.js (r4-07) | Resizing the field touches clipmap rings, shadow cascades, deformation window and every UV mapping at once. That is a rewrite |
| Origin corner (-1024, -1024), field spans 2048 m, centre (0, 0); heightAt returns metres, edge-clamped, 0 before bake or after failed readback | src/terrain/heightfield.js (r4-07) | heightAt contract shared by grounding, camera, wake, cloth hem, objectives; silent flat ground is the failure mode |
| CPU mirror 2048 by 2048 at 1 m spacing, 2 by 2 box average, R only; fx formula with -0.5 sample-centre offset; bicubic B-spline weights | src/terrain/heightfield.js (r4-07) | Box filter centres the sample where heightAt assumes it sits; point sampling shifts the field a quarter texel and sinks the character on steep faces. CPU and GPU reconstruction must agree |
| Readback stride derived from src.length / (4096 * 4096) | src/terrain/heightfield.js (r4-07) | Backend may return RG or widened RGBA; hardcoding the stride shears the grounding field |
| Shadow height bounds minHeight - 4, maxHeight + 6 from the measured bake | src/terrain/terrain.js, src/terrain/heightfield.js (r4-07) | Cascade depth range follows the actual bake; amplitude changes need no shadow constant edit |
| rockField cell size, cull rate and height; detailBake grain counts and grainScale; DETAIL_RES = 1024 | src/terrain/heightfield.js, src/terrain/terrain.js (r4-07) | Rock mask drives material blending; grain tuning belongs with palette work and material screenshots |
| auxBake exposure factor 2.2 in clamp(0.5 - lap * 2.2, 0.0, 1.0) | src/shaders/auxBake.fragment.wgsl (r4-07) | Calibrated to current dune amplitude and wavelength; every dune scale trial must name its exposure expectation |
| GRID_N = 160 (divisible by 4), LEVELS = 8, BASE_SPACING = 0.085, HOLE_SHRINK = 3, HALF = 80 | src/terrain/clipmapMesh.js (r4-08) | Constants move together; changing one in isolation desyncs CPU geometry from GPU placement |
| INNER_EXTENT = 6.8 m, OUTER_EXTENT = 870.4 m, GRID_HALF_N = 80 | src/terrain/clipmapMesh.js (r4-08) | Exports stay untouched this round, including the two with no current consumer |
| Morph band Chebyshev 0.70 to 0.86, morph = clamp((cheb - 0.70) / 0.16, 0, 1); HOLE_SHRINK 3 gives 6-cell nominal overlap | src/shaders/lib/terrain.wgsl, src/terrain/clipmapMesh.js (r4-08) | Morph completes before the overlap band starts; shrinking overlap or delaying morph opens gaps or T-junctions |
| Ring origin snap = 2 * spacing with floor; effective spacing = spacing * (1 + morph) feeds fades and displacement gates | src/shaders/lib/terrain.wgsl (r4-08) | 1x snap flips morph targets between frames and the surface shimmers; nominal spacing reintroduces aliasing in the morph band |
| Clipmap mesh flags: alwaysSelectAsActiveMesh, isPickable false, frozen world matrix, doNotSyncBoundingInfo | src/terrain/clipmapMesh.js (r4-08) | Packed values are addressing, so engine culling and bounding logic must stay out. Same static discipline on wake and spray meshes (r4-19, r4-20) |
| Fine detail amplitudes ignored by grounding: sastrugi about 0.125 m, ripples about 0.024 m, grain about 0.0075 m | src/shaders/lib/terrain.wgsl (r4-07) | Feet sit centimetres into or above fine relief by design; worm scale recheck belongs to step 3e and 3f screenshots |

## 4. Sand palette scalars, sky, shadows, post, tonemap

Palette albedo constants are the step 2 change surface (r4-09, r4-12). The
scalars around them are frozen so the gate shot tests colour only.

| Value | File | Why frozen |
|---|---|---|
| Roughness values at snow lines 321, 327, 332, 343, 372 (base 0.62, compressed mix to 0.34, ice 0.07); thickness at lines 323, 328, 334, 344, 373 | src/shaders/snow.fragment.wgsl (r4-09) | Palette-only rule; glossy packed sand is a later small diff with its own screenshot |
| Mix weights compression * 0.85, iceAmount * 0.8, loose * 0.55 | src/shaders/snow.fragment.wgsl (r4-09) | Zero mix weight change in step 2 |
| Wrap amount line 414, bounce strength 0.28 line 448, glint scale 0.55 line 487, ambient specular ice boost mix(1.0, 2.6, iceAmount) line 457 | src/shaders/snow.fragment.wgsl (r4-09) | Scalars that shape colour response, frozen in step 2 |
| SUN_SCALE_BASE = 5.5; derived at defaults sunScale 23.1, sunRadiance about (16.90, 12.91, 6.51), sunColor about (1.0, 0.7642, 0.3850), air mass about 4.367 | src/render/sky.js (r4-12) | Sun chain; raising sunIntensity to compensate a darker desert frame breaks the frozen sun rule |
| Kasten-Young 0.50572, 96.07995, exponent -1.6364, air mass cap 40, floor 1e-3; tauR [0.0464, 0.108, 0.265], tauM 0.0252; dirty threshold 1e-6 | src/render/sky.js (r4-12) | Frozen sun linked constants |
| LUT 512 by 256, SH copy 64 by 32, 9 SH coefficients, solve rounds 3 plus final bake | src/render/sky.js (r4-12) | One LUT feeds skybox, ambient SH, specular reflections and aerial inscatter; sizes are load-bearing for all four |
| EARTH_R 6360000, ATMOS_R 6420000, origin height 800, H_RAYLEIGH 8000, H_MIE 1200, BETA_R vec3f(5.8e-6, 13.5e-6, 33.1e-6), BETA_M vec3f(21e-6), Mie extinction factor 1.1, MIE_G 0.76, MS_BOOST 1.5, multiple scattering Mie weight 0.4, SHADOW_FILL 0.5 | src/shaders/lib/atmosphere.wgsl (r4-12) | These set sky hue, sun forward scatter, and the sun to sky ratio. All frozen in step 2 |
| STEPS 32, LIGHT_STEPS 8, DIST_POWER 2.5; below-horizon smoothstep -0.030 to -0.005; grazing band 0.0 to 0.26, desaturation 0.82, luminance weights vec3f(0.30, 0.42, 0.28) | src/shaders/lib/atmosphere.wgsl (r4-12) | Only the tint vec3 beside these changes in step 2 |
| Aerial: near sky tilt 0.42, mip 3.0, forward lobe phaseMie(mu, 0.62) * 5.5, lobe weight 0.16, crossfade smoothstep 0.55 to 0.995 | src/shaders/lib/atmosphere.wgsl (r4-12) | Haze needs no edit when the LUT warms; far terrain, ridge feet and sky stay on one colour |
| Solar disc radius 0.0046 rad, limb 0.72 and 0.42, disc gain 42.0; aureole powers 1400 and 64, gains 5.5 and 0.28, factor 0.5 | src/shaders/sky.fragment.wgsl (r4-12) | Disc, aureole and forward haze unchanged in strength at the gate |
| Ridge gate dir.y -0.050 to 0.230, ridgeAmp above 1.0; slope smoothstep 0.46 to 0.80, wrap mix 0.15 to 0.62, subsurface 0.45, shadow mix 0.5 to 1.0, bounce 0.30 | src/shaders/sky.fragment.wgsl (r4-12) | Wrap and subsurface encode snow translucency; frozen in step 2, backlit range glows snow-like until a later material step |
| Cirrus shape numbers: plane clamp 0.06, drift 0.004, x stretch 0.28, smoothstep 0.06 to 0.34, fades 0.0 to 0.22 and 0.55 to 1.0 at 0.45, sunlit power 3, sun gain 1.35, mix 0.75, brightness 0.55 plus sunIntensity * 0.06, final mix 0.62 | src/shaders/sky.fragment.wgsl (r4-12) | Only the base colour vec3 changes in step 2 |
| Ridge geometry: ceiling 1.05, bowl 7000 to 13000 m, massif 0.10, warp 0.26 at 1.35, peaks 0.30 and 1.05, weights 0.78 and 0.22, crest 0.55 and 0.45, envelope floor 0.06; march D_NEAR 5500, D_FAR 45000, 18 steps, curvature divisor 12742000; shadow march start 420 m, 4 steps, growth 2.6 | src/shaders/lib/ridge.wgsl (r4-12) | Frozen geometry chain behind the ridge colours |
| CASCADE_COUNT = 3, RESOLUTION = 2048, SPLITS = [26, 95, 330] | src/render/shadows.js (r4-13) | No structural change to cascades, splits, resolution, or fitting in step 2 |
| Same displacement code in beauty, shadow depth and prepass from a shared include; only the projection matrix differs; fragment discard parity including wake vTime varying | src/render/shadows.js, src/render/depthPass.js, shader includes (r4-13) | Same surface in every pass, or shadows sit on a different surface with no error anywhere |
| One depth material instance per cascade per caster; per-cascade defines SNOW_CASCADE, CHAR_CASCADE, WAKE_CASCADE, CRYSTAL_CASCADE | src/render/shadows.js (r4-13) | Distinct Babylon Effect per cascade so uniforms never swap mid-frame |
| Depth materials declare lightViewProjection, prepass materials declare viewProjection; every non-matrix uniform synced with the beauty value every frame | src/render/shadows.js, src/render/depthPass.js (r4-13) | Stale values produce lagging shadows silently |
| Cascade maps R32F colour clear 1.0; prepass RGBA16F nearest clear depth 9000; DEPTH_FAR = 9000; POST_FAR 9000.0 | src/render/shadows.js, src/render/depthPass.js, src/post/postChain.js (r4-13, r4-14) | Channel meanings frozen: depth r is linear view depth in metres, g is the SSR ice mask. POST_FAR must match the depth clear value |
| Receivers use the one snowShadowLookup include, geometric normal, view distance, plus-sign Y flip | src/shaders/lib (r4-13) | No local copies |
| Post pass order ssr, taa, shafts, bloomA, bloomB, bloomC, dof, composite, sharpen; ratios 1.0, 1.0, 1.0, 0.25, 0.25, 0.0625, 0.0625, 1.0, 1.0; half float everywhere, unsigned byte for sharpen input only | src/post/postChain.js (r4-14) | All nine passes attached at all times, toggles early-out in shader, no detach ever; backwards Babylon sizing rule intact |
| shafts._forcedOutputTexture = history[k].renderTarget private field assignment; history ping-pong taa reads history[1 - k], writes history[k], bloomA and dof read history[k] | src/post/postChain.js (r4-14) | Private Babylon field; upgrade is the recheck moment. depthTex captured once in _bind() goes stale if the depth pass swaps its target |
| Halton(2,3) eight jitter positions, index frame mod 8, zero when TAA off; jitter in projection m[8] and m[9], matrix frozen for the frame; _prevViewProj and _curViewProj stay unjittered | src/post/postChain.js (r4-14) | Both halves of the reprojection agreement move together or not at all |
| _historyValid increments of 0.5, shader acceptance threshold 0.5 | src/post/postChain.js (r4-14) | Resolve uses history from the second rendered frame; comment and code gap recorded, frozen either way |
| SSR strength 1.0, TAA feedback 0.90, vignette 0.22, bloom threshold 3.0, knee 1.4, maxCoc scale 0.0024 of render height, focus initial 6.2 m, ease rate 4.0 per second, sun projection distance 2000, on-screen dot threshold 0.05 | src/post/postChain.js (r4-14, r4-15) | Hardcoded post values; bloom knee sits above sunlit snow exposing near 1.26, so only disc, glints and lit spray bloom |
| SSR shader: 28 steps, 5 refine, thickness 0.55, mask gate 0.02, R.z gate 0.02, stride max(0.06, z * 0.035), growth 0.16, edge fade 0 to 0.10, Schlick base 0.045 | src/shaders/post (r4-14) | Frozen shader constants; Schlick 0.045 is ice, distinct from snow F0 0.028 |
| TAA shader: Catmull-Rom history fetch zero floor, variance clip 1.35 sigma, motion fade 64 pixels at 0.35, clip fade factor 4 at 0.45, feedback clamp 0.97, NaN guard, alpha forced 1 | src/shaders/post (r4-14) | Frozen shader constants |
| Shafts shader: 24 steps, reach 0.82, decay 0.955, radial smoothstep 0.03 to 0.68, squared accumulation, fixed IGN dither | src/shaders/post (r4-14) | Frozen shader constants |
| Dof shader: 16 golden angle taps, far ramp 130 to 620 m, near ramp focus * 0.55 to 0.16, gather threshold 1.5 pixels | src/shaders/post (r4-14) | Far ramp ends at PLAY_RADIUS 620; retune only against final dune scale after green |
| Sharpen shader: amount gate 0.001, k scale 0.32, centre plus cross taps, lo and hi clamp | src/shaders/post (r4-14) | Five taps despite the 3x3 header comment; recorded, frozen |
| Tonemap chain: exposure 0.105, contrast 1.14 about 0.18, AgX EV clamp [-12.47393, 4.026069] over 16.5 EV, vignette 0.22, grain 0.022, bloom strength 0.22 | src/shaders/post/tonemap.fragment.wgsl, src/shaders/lib/postCommon.wgsl (r4-15) | Frozen until green; middle grey scene 1.714 mapping is the exposure receipt. Warm grade never rides with the palette diff |
| Karis tonemapWeight and tonemapUnweight pair c / (1 + luma) and inverse | src/shaders/lib/postCommon.wgsl (r4-15) | TAA and bloomDown share the compress and expand agreement |
| Shafts textureSampler declared and never sampled; dof declares none | src/post/postChain.js (r4-14) | Both rely on Babylon chain allocation; editing either risks reshuffling render targets |

## 5. Deformation, contact, wake, particles

| Value | File | Why frozen |
|---|---|---|
| COVERAGE = 80 m, deformResolution 2048, MAX_BRUSHES = 96, BRUSH_ROWS = 3, RELAX_STEP = 0.4 | src/terrain/deformation.js (r4-10) | Falloff fades marks past 32 m, gone at 38.4 m; growing coverage to 160 m doubles texel size to 7.8 cm and kills boot print detail |
| Channel order R depression, G displaced mass, B compression, A ice, with caps 0.55 m and 0.34 m at defaults and decays 400 s, 250 s, 300 s, 900 s | src/terrain/deformation.js, src/shaders/deformSim.fragment.wgsl (r4-10) | Channel order and meaning are load-bearing across five shader files; renaming a meaning needs one coordinated diff |
| Toroidal addressing, ping-pong targets, relax banking, brush texture layout, binomial read filter, falloff shape | src/terrain/deformation.js (r4-10) | Carry the no-swim, no-tear, same-frame guarantees the terrain depends on |
| BOOT_WIDTH = 0.10, BOOT_ELONG = 1.7, boot depth 0.17 + 0.14 * impact, berm 0.10 + 0.08 * impact, edge 1.0 | src/character/snowContact.js (r4-11) | Boot values suit deep snow; shallower sand prints are a separate later diff. Comment versus arithmetic mismatch recorded, untouched |
| SURF_WIDTH = 0.30, SURF_ELONG = 2.6, groove depth stamp 1.20 * k, berm stamp 0.30 * k, compression 4.0 * k, groove edge 0.55, side berm offset 0.30 * (1.5 + 0.5 * fast) radius 0.285 | src/character/snowContact.js (r4-10, r4-11) | Stamps accumulate per metre travelled and saturate the caps; caps are the trench depth control. Trial values in r4-10 and r4-11 are proposals, not registered |
| Distance scaling k caps, carve sign agreement with surfWake, walk compression below saturation, speed guards walk 0.25, kick 0.4, surf speedK 0.05, figure-first footfall, ice 0 on all five stamps | src/character/snowContact.js (r4-11) | Invariants: flip carve sign on one side and spray and scar split; guards stop pits under a stopped character |
| Kick grain counts and clod ratio; _sinceSplat dead state | src/character/snowContact.js (r4-11) | Frozen; dead state removal is churn with zero visual payoff |
| SPINE_MAX = 96, SPINE_STEP = 0.30, LIFE = 0.88, BOW_LEAD = 0.55, MAX_HEIGHT = 2.4, COLS = 128, ROWS = 18, WAKE_CASCADES = 2 | src/vfx/surfWake.js (r4-19) | Whole file frozen for step 3c: spine, resolve, plume rates, lattice, uniforms, warm-up |
| Bow strength ch.surf * clamp01((ch.speed - 2.2) / 9.0); lattice two grids 128 by 18 | src/vfx/surfWake.js (r4-19) | Frozen wake construction |
| lib/wake.wgsl section integral, spine interpolation, lump field, erosion; wake vertex, depth and prepass shaders | src/shaders/lib/wake.wgsl and wake shaders (r4-19) | Spell sweep shares lib/wake.wgsl through water.vertex.wgsl, so any edit there is also a spell edit |
| Wake fragment roughness, f0, thickness gradient, SSS strength and radius, shadow coupling, bounce scale, barrel occlusion occ = mix(1.0, 0.30, barrel), glint scale 0.5, grain perturbation, debug modes | src/shaders/wake.fragment.wgsl (r4-19) | Frozen list for step 3c; only hue changes, occlusion curve stays |
| CAPACITY = 5120 exported as SPRAY_CAPACITY, TERMINAL = 1.9 m/s, static grid 20480 vertices, 10240 triangles, 30720 indices | src/vfx/particles.js (r4-20) | Hard cap, emission into a full pool is dropped; alpha, edge, growth, drag, capacity and lighting coefficients frozen in the colour step |
| Particle dt clamp 1/30 s, wind scale 2.4, kind 0 powder and 1 clod appearance only, drag separate from kind | src/vfx/particles.js (r4-20) | Appearance and flight stay decoupled on purpose |

## 6. Character, cloth, camera, input

| Value | File | Why frozen |
|---|---|---|
| WALK_SPEED = 2.5, RUN_SPEED = 5.4, WALK_ACCEL = 26, WALK_DECEL = 30, SURF_MAX = 19.5, SURF_THRUST = 11.0, SURF_DRAG = 0.42, SURF_TURN = 2.35, SURF_GRIP = 7.5, STRIDE_BASE = 1.55 | src/character/controller.js (r4-16, r4-24) | Movement feel baseline; surf momentum 19.5 m/s must never drive a 12 Hz stride, run-out glide above RUN_SPEED * 1.2 = 6.48 |
| Bone ids B_ROOT 0 to B_FOOT_R 17, BONE_COUNT = 18; THIGH_LEN 0.44, SHIN_LEN 0.37, UPPER_LEN 0.28, FORE_LEN 0.26, HIP_HEIGHT 0.95 | src/character/figure.js (r4-16) | Skeleton contract for skinning, cloth capsules and bind pose |
| mat4 column-major layout, rigid transforms only, no scale ever; mul aliasing out with an input forbidden | src/core/mat4.js (r4-05) | invertRigid is correct only because the rig never scales; skinning array uploads verbatim |
| Material slots M_ROBE 0, M_MANTLE 1, M_TUNIC 2, M_LEATHER 3, M_SKIN 4, M_TRIM 5, M_FUR 6; slot 7 spare | src/character/build.js (r4-17, r4-18) | Renaming touches cloth.js imports for zero visual gain; slot 5 is shared by scarf and torso trim, so recolouring moves both |
| PALETTE roughness fourth component and all PARAMS; weaveDensity 210; TEX_W 48, TEX_H 64, CLOTH_ROW0 4, CHAR_CASCADES 2 | src/character/character.js (r4-17) | Sheen, anisotropy, transmission and weave already describe heavy fabric; holding them fixed keeps the screenshot a pure colour test |
| charSkin.wgsl transform math and 16-tap Catmull-Rom sampleCloth | src/shaders/lib/charSkin.wgsl (r4-17) | Zero colour, zero material ids; frozen in step 3b |
| Cloth ITERATIONS = 6, nine CAPSULES, dt clamp 1/30 s with two substeps at 30 Hz and below, drag 0.085 * abs(wind), damping 0.90^(60h), gravity 9.81, bending stiffness 0.22 on last three iterations, hem clamp heightAt + 0.012 | src/character/cloth.js (r4-18) | Solver contract: pin rates in 1/second survive frame rate changes; welded particles take no correction so a hem cannot drag a waistband |
| Garment grids robe 36 by 12, mantle 28 by 7, sleeves 10 by 8, four panels total, no scarf panel | src/character/cloth.js (r4-18) | A simulated scarf tail is structural (fifth panel, transform texture rows, collision) and waits for a green playable game |
| Fur shell counts HOOD_SHELLS 22, CUFF_SHELLS 18, hood band 0.048 m, cuff band 0.032 m, furDroop gravity term -0.018 | src/character/build.js, src/character/character.js (r4-18) | Fur stays frozen in step 3b; removing it is a silhouette decision beyond scarf constants |
| Camera baseFov 1.02 rad, pitch clamp -0.62 to 1.05, DIST_MIN 2.6, DIST_MAX 11.0, default distance 6.2, shoulder 0.85, eye offset up * 0.22, groundClearance 1.35, ARM_SAMPLES 5 | src/core/camera.js (r4-05) | Over-the-shoulder framing baseline; published up points down in world space and downstream code lives with that convention, tune signs against a screenshot never the variable name |
| Camera rates: zoom expDamp 9, pivot springDamp frequency 7.5 damping 1.0 step clamp 1/45 s, FOV speed factor 0.19 rate 3.2, roll -lean * 0.085 rate 5.0, trauma decay 1.15, shake amplitude 0.16, 0.16, 0.10, ground lift rates 26 rising and 4.5 relaxing | src/core/camera.js (r4-05) | Pivot lag is the core feel of the rig; below 45 fps the spring runs in slow motion while expDamp keeps real time |
| LOOK_SCALE = 0.0022 rad per pixel, pointer lock only; surf on right mouse hold started while locked; Esc and window blur clear held keys, surf and spellHeld2 | src/core/input.js (r4-04) | Input contract; a character mid-run stops on unlock, no stuck run or surf after alt-tab |
| Spell keys Digit1 to Digit5, Digit2 held ribbon, F1 and Backquote overlay toggle | src/core/input.js (r4-04, r4-21) | Controls map exactly as the original; objectives restart KeyR lives in its own module so input.js stays untouched (r4-25) |

## 7. Spells, UI, names, deploy, licence

| Value | File | Why frozen |
|---|---|---|
| Spell dispatch and update order; brush writers reach terrain simulation in the same frame | src/spells/spellSystem.js (r4-21) | Step 3d keeps every line of dispatch and update order frozen |
| MAX_SPELL_LIGHTS = 4 fixed pool and its three uniform names | src/spells/spellLights.js, src/shaders/lib/spellLights.wgsl (r4-21) | Pool code frozen; recolouring lights means editing the five declaration sites |
| Registry include names snowWake, snowSpellLights, snowWater, snowCrystal and shader names water, crystal, crystalDepth, crystalPrepass; file, class, uniform and material names | src/shaders/registry.js (r4-19, r4-21) | Renaming internals buys zero player visible gain and adds import and shader store risk; snowWake rename touches the spell water shader |
| Spell ground mark brush values: channel, berm, packing and glaze in all five spells; alpha arguments beside milkiness | src/spells/*.js (r4-21) | How packed and glazed ground shades is terrain palette territory |
| CRYSTAL_MAX = 96, CRYSTAL_CASCADES = 2 | src/spells/crystals.js (r4-13, r4-21) | Caster registration pattern capacity |
| SNOWFLOW console global at overlay.js 432; settings labels Bloom and Bloom amt | src/ui/overlay.js, src/core/settings.js (r4-21, r4-22) | Frozen console global survives the reskin; post bloom names stay untouched everywhere |
| Objectives constructor (scene, terrain, character, rig), first scatter in constructor, clock starts on first update, own HUD DOM and style element | src/game/objectives.js proposal (r4-25) | Markers compile behind the loading screen; index.html and overlay.js stay clear of reskin work |
| Package name dunesandworm, version 1.0.0, license MIT, dependencies @babylonjs/core and @babylonjs/materials caret ^9.18.0 | package.json (r4-27) | Version is an untouched original, never a deploy marker; dependency range ships in the bundle |
| LICENSE sha256 b108a76735ab7cc0eab686fc3e85ca668bdb8866977093846d01bac5b6440453; Noniv Snow Flow credit at README top | LICENSE, README.md (r4-29, r4-27) | Any diff touching LICENSE is rejected on sight; removing or burying the credit gets the diff rejected |
| Revert point commit 25e6800; main.js boot half sha256 7a8220127817c00fa02fe5fbc69ce2a35b93607dda359c9068ad76f6cc14a147 at r4 read time | repo (r4-01, r4-13, r4-14, r4-29) | Gate discipline anchor: render break reverts to last green, diff redone smaller |
| WGSL reserved words never usable as identifiers, including patch and varying as code names; existing let step declarations and Babylon dialect tokens stay | src/shaders (r4-09, r4-29) | patch is comment-only today; varying, uniform, var texture and include lines are Babylon dialect that already renders. New code copies the caution, never the pattern |
| Frozen systems until their step arrives: shadows and depth, post chain, camera rig, frame loop, settings values outside the reviewed colour list | repo wide (r4-29) | A diff touching a frozen file before its step gets rejected; structural rewrites, reformatting and whitespace-only changes outside edited lines also rejected |
| Perf pass bar proposal gpu ms under 11.1 at ultra; quote gpu ms primary, p99 for hitches, never fps alone; dash in overlay means unmeasured | src/core/perf.js, src/ui/overlay.js (r4-30) | Baseline comparability; step 2 palette work keeps every defaults-table value frozen except colour-bearing keys |
| Screenshot gate discipline: parent screenshots in Anthony Chrome are the render proof; movement pair, walk pair and colour checks per step | docs/company r4-28 | A black frame, frozen scene, floating body or unchanged HUD is FAIL and reverts to last green |

## 8. Known frozen quirks, recorded not fixed

| Value | File | Why frozen |
|---|---|---|
| First-frame draw count includes warm-up renders; 800 ms spike reset leaves draw counts untouched | src/main.js, src/core/perf.js (r4-02) | Frame two onward is clean; frozen until green |
| Triangle estimate partial: sky, shadow cascades, depth prepass and post contribute nothing; spray counts liveCount * 2 | src/main.js (r4-02) | Labels and sums stay stable for comparability |
| Ridge inscatter passes sunRadiance into the sunColor parameter, ridge lobe runs hotter than ground lobe | src/shaders/sky.fragment.wgsl (r4-12) | Existing behaviour, frozen in step 2, flagged for a later look |
| Bloom comment says both levels arrive in exposed units; code behaviour differs | src/shaders/post (r4-15) | Mismatch flag for the screenshot gate, frozen until then |
| Boot header drift: heightfield.js header says R32F, constructor says RG float | src/terrain/heightfield.js (r4-07) | One-line comment fix rides a later green commit, no behaviour change |
| heightAt ignores deformation and fine detail; hoodYaw linear damp can swing the long way across the PI wrap; footNormal and armPhase dead state | src/terrain/heightfield.js, src/character/figure.js (r4-07, r4-16) | Recorded contracts; worm turning full circles will expose the hood wrap, fix only if a screenshot shows it |
| resetHistory() and dispose() on post chain have no caller; bloom pyramid runs at full cost when bloom is off | src/post/postChain.js (r4-14) | Observations recorded, no action proposed before green |

## Coverage note

Every r4 map contributed: r4-01 boot, r4-02 frame loop, r4-03 settings,
r4-04 input, r4-05 camera, r4-06 loading, r4-07 heightfield, r4-08 clipmap,
r4-09 sand palette, r4-10 deformation, r4-11 contact, r4-12 sky, r4-13
shadows, r4-14 post, r4-15 tonemap, r4-16 skeleton, r4-17 geometry, r4-18
cloth, r4-19 wake, r4-20 particles, r4-21 spells, r4-22 UI, r4-23 worm,
r4-24 riding, r4-25 objectives, r4-26 audio, r4-27 deploy, r4-28
screenshots, r4-29 diff guard, r4-30 performance. Worm (r4-23), riding
(r4-24) and audio (r4-26) are proposal maps with no pristine values to
freeze; their load-bearing content is the rule that figure, controller,
wake, terrain, settings, post chain and input.js stay untouched while those
modules are added, plus the freezeTime and dt-zero guards registered above.
