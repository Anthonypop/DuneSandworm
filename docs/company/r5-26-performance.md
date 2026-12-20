# R5-26 Performance, settings, shadows: teach-back

Scope: pristine `src/core/settings.js`, `src/render/shadows.js`,
`src/render/depthPass.js`, `src/shaders/lib/shadowLookup.wgsl` in
`~/workspace/snowflow-reference`, plus prior notes `26-performance.md` and
`r3-26-settings-debug.md`. Read only apart from this note.

## 1. Teach-back: the defaults as shipped

`S` is one flat plain object. Systems read it directly every frame. There are
no getters, no proxies, no allocation in the read path. `SCHEMA` is only
widget metadata for the overlay. `onChange` exists for the few edits that need
work done, such as rebuilding a target. Everything else is simply sampled on
the next frame. `set(k, v)` writes and notifies, and returns early when the
value is unchanged. `set` is called from the overlay and from preset
application only, never from the render loop.

Boot state is the top tier. `preset: "ultra"`, `resolutionScale: 1.0`. There
is no medium boot, no stored quality pick, no downscale on first load.

Sun and sky defaults:

| Key | Value | Why it sits there |
| --- | --- | --- |
| sunAzimuth | 118 deg | Compass bearing of the sun |
| sunElevation | 13.0 deg | Long raking shadows, still real beam energy |
| sunIntensity | 4.2 | |
| sunTempWarm | 1.0 | Full warm low sun tint |
| ambientIntensity | 1.0 | |
| ambientBlue | 1.0 | Full cool shadow shift |
| fogDensity | 0.0072 | |
| fogHeightFalloff | 0.045 | |
| fogStart | 24 m | |
| aerialStrength | 1.0 | |
| windDirection | 42 deg | Held 70 to 80 deg away from sunAzimuth |
| windStrength | 1.0 | |
| showMountains / mountainHeight | true / 2150 m | Far range on the skybox |
| shaftStrength | 0.30 | Volumetric shafts past crests |

Surface and systems defaults: glintIntensity 0.55, glintGrazing 0.72,
sssStrength 1.0, sssRadius 1.0, detailNormalStrength 1.0, macroHeightScale
1.0, sastrugiStrength 1.0. Deformation: deformDepth, deformBerm and
refillRate all 1.0, deformResolution 2048. Wake and spells: wakeHeight 1.0,
wakeSpray 1.0, windStreaks true, streakStrength 1.0, showSpells true,
spellLight 1.0, spellSpray 1.0, waterDepthTint 1.0.

Post defaults: taa, ssr, dof, bloom, grain and sharpen all true. Tonemap
"agx". Exposure 0.105, contrast 1.14, bloomStrength 0.22, grainStrength
0.022, sharpenStrength 0.55. Systems: showTerrain, showCharacter, showWake
and showLightShafts true, wireframe false, freezeTime false. Debug view
"beauty".

The preset table is tiny, and that smallness is the design:

```js
export const PRESETS = {
    ultra: {},
    high: { deformResolution: 2048, resolutionScale: 1.0, ssr: true, dof: true },
    balanced: { deformResolution: 1024, resolutionScale: 0.85, ssr: false, dof: false },
};
```

Only four keys ever move: deformResolution, resolutionScale, ssr, dof. Ultra
is the empty delta because the `S` defaults already are ultra. A preset is a
cost knob. It never touches sun, exposure, fog, shadow size, spray or glint,
so every tier shows the same scene with the same light.

One flaw to know before copying it: `applyPreset` only writes the keys listed
in the chosen preset. Going balanced then ultra restores nothing, because
ultra lists nothing. The scene stays at scale 0.85 with ssr and dof off while
calling itself ultra. Going balanced then high does restore, because high
lists all four keys. Any safe version of this table needs either a full key
set per preset or a restore step, covered in section 5.

## 2. Cascade rules

Why hand rolled: terrain vertices are grid indices displaced in the clipmap
vertex shader. A generic depth pass renders the undisplaced lattice, a flat
sheet at y=0, and the terrain then shadows against a surface that does not
exist. The depth pass must run the same displacement code, so the pass is
owned. The same argument owns the scene depth prepass in `depthPass.js`.

Shape of the system:

- Three cascades. A fourth would cover past 320 m, where aerial perspective
  has already compressed contrast until no shadow there is legible.
- Every cascade is 2048 by 2048, fixed in code as `RESOLUTION`. It is not a
  settings key. No preset can change it.
- Splits are 26, 95 and 330 m. `splits` is a vec4 whose fourth component
  repeats 330 so shader code can read it without a special case.
- Targets are R32F colour, bilinear, clamp wrap, no mipmaps, with a depth
  buffer. Plain float depth is what lets PCSS run a real blocker search. A
  hardware comparison sampler returns a pre-thresholded answer, which a
  blocker search cannot use.
- Clear colour is white, depth 1, the far plane. Anything unwritten occludes
  nothing. A failed or empty cascade reads as fully lit.
- `refreshRate` renders every frame. `renderList` starts empty and casters
  register themselves.
- One depth material instance per cascade per caster, so each holds its own
  `lightViewProjection` matrix with no mid-frame uniform juggling.
- `registerCaster(mesh, makeMaterial, cascades)` caps how far out a caster
  draws, counted from the near end. Terrain takes all three. A two metre
  character skips cascade 2, where a texel is about 32 cm and the figure is
  two texels wide. Skipping saves a full re-skin and cloth re-solve per frame.

Fitting, per frame in `update(camera, sunDir)`:

- `lightDir` is the negation of the toward-sun vector, normalised.
- Slice near distances overlap: each slice starts at 0.88 times the previous
  split, so the cross-fade band has real data in both cascades.
- Slice corners come from unprojecting the NDC cube through the inverse
  view-projection, then re-cutting each corner edge at the slice distances.
  The re-parameterisation normalises against the camera far plane, because
  the corner edges span minZ to maxZ.
- The fit volume is a bounding sphere. A sphere is rotation invariant, so
  turning the camera does not change the fitted extent, which stops shadow
  edges crawling as you look around.
- Radius is quantised relatively, in steps of about 0.4 percent of itself,
  with a floor of 0.5 m. Unprojection round-trip noise would otherwise cross
  an absolute quantum, rescale the whole map and defeat the snapping.
- The cascade centre is snapped onto the texel lattice in world space, along
  the light right and up axes, before the light view matrix is built.
  Snapping after building the matrix is self-referential and quantises two
  coordinates that are zero by construction, so it would do nothing.
- Light volume depth is solved, not budgeted. At 13 deg elevation the ground
  gains cot(13 deg), about 4.33 m of light-space depth per metre travelled
  across the light view. Across cascade 2 that is thousands of metres, so any
  fixed depth budget clips most of the terrain out of the map, and the
  clipping planes then move as the camera turns. The solve uses the terrain
  height bounds plus the box Y extent, evaluated at all four combinations.
- Height bounds default to -60 to +60 m until the heightfield is baked and
  `setHeightBounds` narrows them. `texelWorldPad` adds 2 m of slack on the Y
  extent for the texel snap. `MARGIN` adds 12 m for berms, the character and
  anything standing proud of the baked heightfield.
- The grazing clamp: `fy = min(lightDir.y, -0.0349)`, a floor of 2 deg
  elevation. Below that cot runs away, the sun carries no useful energy and
  the whole field is in shadow regardless.
- Ortho projection passes `halfZRange: true`. Without it view depth maps to
  NDC z in [-1, 1], WebGPU clips at [0, 1], and half the volume is discarded,
  the half nearest the sun, the half that casts.
- Per cascade params sent to the shader are (depth range in metres, ortho
  width in metres, 0, 0). PCSS works in metres, never in NDC.

Lookup rules in `shadowLookup.wgsl`:

- One shared include for every receiver. The Y-flip convention, receiver
  plane gradient and normal offset are invisible to inspection and wrong in
  ways that only show as swimming shadows, so there is exactly one copy.
- UV is `0.5 + ndc.y * 0.5`, with a plus sign. Babylon flips clip-space Y for
  render targets, so the stored map is already flipped. Applying the usual
  top-down flip as well mirrors every lookup about the middle row. Measured
  against a CPU readback, the wrong sign put map and receiver up to 30 m
  apart, error zero at v = 0.5 and growing either side.
- Outside the cascade extent the lookup returns 1.0, lit, so callers fall
  through to a coarser cascade. Past the last split, 330 m, it returns 1.0.
- Cascade choice is by view distance. The last 12 percent of each slice
  cross-fades into the next cascade, matching the 0.88 overlap on the CPU
  side. The final cascade fades to lit between 0.85 and 1.0 of its split
  instead of cutting.
- Normal offset bias moves the receiver off the surface by 1.5 texels scaled
  by `max(sinL, 0.2)`, where sinL grows as the light meets the surface more
  obliquely. Expressed in the cascade own texels it needs no per-cascade
  multiplier: about 3 cm in cascade 0 where contact shadows must stay
  attached, about 40 cm in cascade 2 where a texel covers that much ground.
- The receiver plane gradient extrapolates depth across the PCSS kernel,
  clamped to a slope of 6, about 80 deg. Past that, extrapolation detaches
  real shadows from their casters instead of preventing acne.
- `geoN` must be the surface the depth pass rendered, the geometric normal,
  never the shading normal.
- Constant bias stays small and per material, set by each consumer:
  shadowBias 0.012 character and crystals, 0.018 wake, 0.022 terrain, 0.03
  water, 0.05 spray. Slope scaling and texel footprint are already handled
  exactly inside the lookup. Stacking more bias only peter-pans shadows off
  their casters.
- shadowSoftness is also per material: 1.3 crystals, 1.4 character and
  water, 1.5 wake, 1.6 spray, 1.8 terrain.
- `shadowTexel` is 1/2048 for every receiver, matching the one fixed map
  size. This is a coupling, not a coincidence: the shader derives texel world
  size as orthoWidth times shadowTexel. Change map size anywhere and this
  uniform must change with it, per cascade if sizes ever differ.

Depth prepass rules in `depthPass.js`:

- RGBA16F at render size. Red is linear view depth in metres, carried as clip
  w through a varying. Green is a specular mask, 0 matte snow, 1 mirror ice.
  Blue and alpha are spare.
- Half float is enough: relative precision 2^-11, five millimetres at ten
  metres, fifteen centimetres at three hundred. Every consumer works in
  fractions of the distance to the pixel.
- Sampling is nearest, deliberately. A bilinear tap across a silhouette
  returns a depth belonging to neither surface, which shows as a halo of
  wrong occlusion around every edge.
- Clear value is `DEPTH_FAR`, 9000, beyond the far plane, so sky reads as
  nothing here to every consumer with no separate mask.
- Registration order puts it after the shadow cascades and before the main
  pass. It resizes itself from `engine.onResizeObservable`, comparing against
  its stored size first.
- Casters register the vertex program they are actually drawn with, for the
  same undisplaced lattice reason as the shadows. The material declares
  `viewProjection`, and Babylon binds the jittered camera the beauty pass
  will use, so depth and colour line up to the subpixel.
- `warmUp()` compiles every registered prepass pipeline behind the loading
  screen.

## 3. Load-bearing values

Change these and the look or the correctness breaks, each for a stated
reason in the code:

1. sunElevation 13.0. Below about 10 deg the air mass eats the beam and the
   scene goes flat and sky-lit. The shadow depth solve and its 2 deg clamp
   also assume a low sun.
2. windDirection 42 against sunAzimuth 118, a 76 deg separation. Sastrugi
   ridges run along the wind. Align wind with sun and the sun rakes down
   every ridge, lights both flanks identically and fine structure reads as
   flat ground. Move one and the other must move to keep 70 to 80 deg apart.
3. exposure 0.105. Measured: sunlit snow sits near 12 in linear and lands
   near AgX normalised 0.79 at this exposure, where the curve slope is 0.09
   per stop. Higher exposure pushes lit slopes into the shoulder, where the
   slope collapses and every lit slope resolves to the same flat white.
4. Splits 26 / 95 / 330 with the 0.88 overlap and 12 percent cross-fade. The
   CPU overlap and the shader blend band are the same number seen from two
   sides. Change one without the other and the fade samples a cascade that
   was never fitted for that range.
5. RESOLUTION 2048 paired with shadowTexel 1/2048 in every receiver
   material. The normal offset, the PCSS kernel and contact attachment all
   derive from it.
6. halfZRange true in the ortho projection. False discards the casting half
   of every cascade volume on WebGPU.
7. The plus sign in `0.5 + ndc.y * 0.5`. The minus sign mirrors lookups
   about the cascade centre and shadows slide with camera angle and zoom.
8. Texel snapping in world space before the view matrix, plus relative
   radius quantisation. Together they are the anti-crawl, anti-shimmer pair.
   TAA smears crawling edges rather than fixing them.
9. Clear colours: shadow maps white (far depth, lit), depth prepass 9000
   (nothing here). Both are fail-open choices. Every failure in this lane
   degrades toward lit and empty, never toward black.
10. Nearest sampling on the depth prepass, bilinear on the shadow maps. The
    two choices are opposite on purpose: depth reconstruction hates blended
    silhouettes, PCSS wants smooth depth taps.
11. deformResolution 2048 at boot, read once when the deformation system is
    constructed. It is a construction-time size, so a preset applied after
    construction changes the stored number while the buffer keeps its boot
    size.
12. resolutionScale 1.0 with its onChange listener applying hardware scaling
    as 1 / scale. This is the one preset key that is fully live.

## 4. Black-scene verdict

This lane is innocent, and the pristine code shows why the failure direction
is structurally lit:

- Every shadow failure path returns lit. Unwritten map texels clear to far
  depth. Lookups outside a cascade return 1.0. Past 330 m the term is 1.0.
  The last cascade fades to lit at its edge. A black frame from shadows
  needs casters writing near depth across whole maps, which is a caster
  material bug in another lane, never a settings value.
- The defaults are bright. Sun intensity 4.2 at 13 deg, ambient 1.0,
  exposure measured for snow at 12 linear. No preset lowers any lighting
  value, because no preset contains a lighting key.
- The depth prepass fails empty. Sky clears to 9000, so TAA, shafts, depth
  of field and SSR all read nothing here rather than a black surface at zero
  distance.
- Round 3 already diffed our build against this reference: exposure, sun
  intensity, sun elevation and ambient all moved up, contrast moved down,
  the shadow lookup diffs point toward lit, and `depthPass.js` was byte
  identical. The only real shadow change, halved far cascades at medium,
  enlarges the normal offset and moves receivers toward lit. It costs edge
  quality and cannot flood a cascade.
- If the whole frame is black including sky, shadows cannot be the cause at
  all. The shadow term multiplies sun light on receivers. Sky, fog and post
  sit outside it.

Discriminating tests stay as round 3 left them: fresh load on the top tier
clears shadow sizes and render scale together, the shadow and cascades debug
views show the term directly, and a white shadow view beside a black beauty
pass ends the shadow hunt on the spot.

## 5. Quality preset safe plan, original defaults kept

Goal: add quality tiers while the shipped defaults stay byte for byte the
pristine ones. Boot remains ultra at scale 1.0 with every value in section 1.

Rules:

1. Never edit an `S` default to make a tier work. Tiers are deltas applied
   over the defaults, exactly as the pristine table does. If a desert retune
   is wanted later, it is a separate reviewed change to defaults, never
   smuggled into a preset.
2. Presets may only carry cost keys: resolutionScale, deformResolution, ssr,
   dof, and by extension taa, bloom, grain, sharpen and spray density if a
   lower tier needs them. Sun, exposure, fog, ambient and tonemap stay out
   of every preset, so tiers differ in cost and sharpness, never in light.
3. Fix the restore flaw. Every preset lists the full cost key set, so
   switching up restores what switching down lowered. Ultra stops being the
   empty object and instead lists the default value of every cost key:
   resolutionScale 1.0, deformResolution 2048, ssr true, dof true, plus the
   defaults of any added cost keys. The values equal the `S` defaults, so
   boot behaviour is unchanged, and ultra becomes a real restore point.
4. Apply the chosen preset before constructing engine-sized systems. Order:
   read the stored pick, applyPreset, then build engine, terrain,
   deformation, shadows, depth pass and post chain. deformResolution is read
   once at construction, and the depth prepass sizes itself from the render
   size at construction. Applied late, both keep boot sizes while the stored
   numbers claim otherwise.
5. Keep resolutionScale live through its existing onChange listener, and
   apply the scale once unconditionally at boot. `set` returns early on an
   unchanged value, so applying ultra at boot fires no event. Nothing may
   depend on that event firing.
6. Validate the stored pick against the known preset names and fall back to
   ultra on anything unknown. Unknown names leave settings untouched. The
   pristine applyPreset already no-ops on an unknown name; keep that and add
   the fallback at the call site so the stored value heals.
7. Shadow map size stays out of presets until the plumbing exists. It is a
   code constant today, and shadowTexel 1/2048 is baked into every receiver
   material. A tier that halves far cascades must first move texel size into
   cascadeParams per cascade, update the lookup to read it from there, and
   resize targets before materials bind or through a tested live path.
   Splits stay 26 / 95 / 330 at every tier; the 0.88 overlap and shader
   cross-fade are coupled to them.
8. Verify each tier the same way: fresh load per tier, shadow debug view and
   cascades debug view clean, switch down then up in the overlay and confirm
   every cost key returns to its default, and confirm the beauty pass light
   is identical across tiers apart from sharpness.

What this plan deliberately leaves alone: all sun, fog and exposure values,
cascade count, splits, map size, bias and softness per material, the Y-flip
sign, halfZRange, clear colours, and depth prepass format and sampling. Those
are the load-bearing set from section 3, and a quality tier has no reason to
touch any of them.
