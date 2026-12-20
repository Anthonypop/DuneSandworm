# R5-02 Sand Shader Artist: pristine teach-back and Step 2 palette diff

Scope: read-only study. Sources read line by line: pristine
`snowflow-reference/src/shaders/snow.fragment.wgsl` (597 lines),
`snow.vertex.wgsl` (121 lines), `lib/shading.wgsl` (360 lines), plus prior maps
`docs/company/02-sand-shader.md`, `r2-02-sand-shader.md`, `r2-03-shading-lib.md`
and `r3-02-terrain-debug.md`. Broken tree checked at
`~/workspace/DuneSandworm-broken`. Only this note was written. No shader edited.

## 1. Teach-back: how the snow shading works

### Vertex stage: place, displace, hand over four varyings

`snow.vertex.wgsl` does zero colour work. It turns clipmap addressing into a
world position and passes `vWorld`, `vHeightUV`, `vViewDist`, `vSpacing` to
the fragment stage.

1. `position` packs `(gridI, ringLevel, gridJ)`. `placeClipmapVertex` (from
   `snowClipmap`) snaps that to world XZ around `lodCenter`, which is the
   character position. Camera orbit therefore cannot re-sample the ground
   under the player at a different ring spacing.
2. Macro height comes from `heightTex` with bicubic sampling at
   `worldToHeightUV(worldXZ, worldOrigin, worldSize)`.
3. Fine sastrugi displacement (`terrainFine`) applies only where ring spacing
   is under 0.42 m, faded across 0.16 to 0.42 m. Coarser rings carry that
   detail in the fragment normal instead, since the triangles cannot resolve it.
4. Deformation displacement (`deformHeight`) applies under 1.0 m spacing,
   faded across 0.5 to 1.0 m, band-limited by spacing inside the helper. This
   gate must match `terrainDepth.vertex.wgsl` exactly, or the shadow depth
   pass describes a different surface from the beauty pass.
5. Output is `viewProjection * vec4f(world, 1.0)`. The fragment stage rebuilds
   everything else from `vWorld`, so the vertex stage stays a placement stage.

### Fragment stage: slopes first, material second, light third

The order in `snow.fragment.wgsl` is the whole design. Reordering it breaks
the read even with every value kept.

1. Footprint. `dpdx(world)` and `dpdy(world)` give pixel world size.
   `footprint` (long axis) fades natural detail. `footprintMin` (narrow axis)
   keys deformation, so tilting the camera toward the horizon cannot shrink
   the trail. Derivatives are taken once, in uniform control flow, and passed
   down, because WGSL forbids implicit-derivative sampling under non-uniform
   branches.
2. Slope sum. Macro gradient comes from `auxTex.xy`, with `auxTex.z` as rock
   mask and `auxTex.w` as wind exposure. Analytic fine relief
   (`terrainFineFiltered`) adds its gradient. Deformation adds a central
   difference gradient of (berm minus depression) from `deformTex`, with the
   difference step widening as `max(deformTexel * 2, footprintMin * 1.4)`.
   All three add as slopes, then `normalFromGradient` makes one normal.
   Adding normals directly would let fine detail erase the landform.
3. `geoN` snapshot. The normal before grain detail is kept for shadow bias,
   because the depth map holds macro plus fine plus deform, and grain-scale
   bias directions would jitter per pixel.
4. Grain detail. Three tiled detail-normal scales (7.5, 1.7, 0.31) fade in by
   footprint, blend with reoriented normal mapping (`blendNormalRNM`), go
   triplanar on steep faces, and lift onto the geometric normal scaled by
   `detailStrength * mix(1.0, 0.45, compression)`. Packed ground keeps less
   grain. The detail texture blue channel doubles as cavity occlusion.
5. Material state. One `albedo`, `roughness`, `f0`, `thickness` quadruple is
   mixed through four states in fixed order: base snow, compression
   (deform blue channel), ice (deform alpha), slope-gated rock, then loose
   berm (deform green). Later states win where channels overlap. `thickness`
   feeds only the subsurface term: 1 is deep drift, 0 is thin crust.
6. Occlusion value. `ao` mixes cavity at 0.35 weight near the camera and
   multiplies by a deform-depth term capped at 0.38 darkening. It applies at
   the very end, to finished radiance, with a blue `caveTint`. Applying it to
   ambient alone would re-weight blue sky against warm sun and turn trench
   floors brown.
7. Direct light. Wrapped diffuse (`wrapDiffuse`, wrap 0.62 open snow falling
   to 0.15 packed or rock) times `albedo / PI * sunRadiance * shadow`.
   Subsurface adds on top with shadow softened to `mix(0.42, 1.0, shadow)`,
   so shadowed drift lips still glow. GGX specular (distribution, correlated
   Smith visibility, Schlick fresnel) runs only where `NdotL > 0`.
8. Ambient. SH irradiance (`shIrradiance(N, shR) * ambientIntensity`), plus a
   ground bounce term at 0.28 weight keyed to downward-facing normals and
   tinted by albedo, plus sky reflection from `skyLUT` at a roughness-chosen
   mip with roughness-aware fresnel, boosted 2.6x on ice. This ambient stack
   is why shadowed snow reads blue and lifted, never black.
9. Extras in order: spell lights (same wrap and subsurface as the sun),
   glints added as raw radiance, occlusion with tint, aerial perspective
   (`applyAerial`, fog toward sky LUT inscatter), then debug views.
   `debugMode` above 9.5 shows raw albedo, which is the fastest split between
   wrong colour and wrong lighting.

### Shared library: `lib/shading.wgsl`

- Microfacet trio: `distributionGGX`, `visSmithGGXCorrelated`,
  `fresnelSchlick`, `fresnelSchlickRough`. Standard forms, epsilon-guarded.
- `wrapDiffuse(NdotL, w)`: `max(0, (NdotL + w) / (1 + w)^2)`. Snow wrap
  0.5 to 0.7 pushes the terminator far around a drift.
- `backScatter`: transmission lobe built from `normalize(L + N * distortion)`
  measured against its negation, so it peaks looking into the sun through a
  thin edge. Sign here is load-bearing; flipping it kills translucency in
  exactly the view direction where snow should glow.
- `snowSubsurface`: tint mixes shallow `(0.94, 0.965, 1.0)` to deep
  `(0.55, 0.72, 1.0)` by `thickness * radius`. Thin edges get a wide bright
  lobe (power 3, amplitude 1.0), deep snow a narrow dim one (power 9,
  amplitude 0.30). This term plus blue ambient is the snow identity.
- `snowGlints`: two world-space hash-cell octaves (0.052 m and 0.185 m),
  62 percent of cells hold a facet, facet tilt 0.10 to 0.36, sharpness 780
  and 1500, hard grazing gate `pow(1 - NdotV, mix(1.5, 5.0, grazeGate))`,
  low-sun gate, footprint fade per octave. World-space cells keep glints
  nailed to the ground for TAA.
- `pcssShadow`: blocker search (8 taps) then PCF filter (12 taps), Poisson
  disc rotated per pixel, penumbra sized in world metres, receiver-plane
  depth extrapolation. Without the plane correction, a 13 degree sun makes
  level snow occlude itself and cascades flood black. That flood is
  camera-distance dependent, which is the classic false lead in black-scene
  hunts.
- `shIrradiance`: 9-coefficient Ramamoorthi and Hanrahan convolution.
- Helpers: `blendNormalRNM`, `normalFromGradient`, `luma`.

## 2. Load-bearing uniforms and values

Set per frame in pristine `src/terrain/terrain.js` `update()`; defaults from
pristine `src/core/settings.js`. Changing any row marked critical changes the
whole frame, so Step 2 touches none of them.

| Uniform | Pristine value / source | Role | Risk if wrong |
| --- | --- | --- | --- |
| `sunDir`, `sunRadiance` | sky system; sun elevation 13 deg, intensity 4.2 | direct light direction and colour | zero radiance kills direct, SSS and glints; ambient survives |
| `shR` (9 x vec4) | sky SH bake | all ambient diffuse | zero SH plus zero sun is a true black path |
| `ambientIntensity` | 1.0 | scales SH, bounce, sky reflection | 0 removes the shadow lift |
| `sssStrength`, `sssRadius` | 1.0, 1.0 | subsurface amplitude and tint mix | 0 flattens drifts and trench walls |
| `glintIntensity`, `glintGrazing` | 0.55, 0.72 | sparkle amount and gate hardness | cosmetic only |
| `detailStrength` | 1.0 | grain normal lift | 0 leaves smooth macro shading, still lit |
| `windAngle`, `sastrugiAmp` | wind 42 deg, strength 1.0 | fine relief orientation and height | shape only |
| `cascadeMatrices/Splits/Params`, `shadowTexel` | shadow system | PCSS lookup | bad matrices flood or erase shadows; ambient survives |
| `shadowSoftness`, `shadowBias` | 1.8, 0.022 m, hardcoded in terrain.js | penumbra size, acne control | bias errors acne or peter-pan, never full black alone |
| `fogDensity`, `fogHeightFalloff`, `fogStart`, `aerialStrength` | 0.0072, 0.045, 24, 1.0 | aerial perspective toward sky LUT | dead LUT blacks far field only; near field inside fogStart stays lit |
| `deformCenter/Size/Texel/DepthScale` | deformation system, depth scale 1.0 | trail gradient and state channels | wrong centre loses the trail, open field unaffected |
| `lodCenter`, `baseSpacing`, `gridHalfN` | character XZ, 0.085, clipmap HALF | vertex placement | wrong centre swims geometry under orbit |
| `worldOrigin`, `worldSize`, `heightRes` | heightfield, 4096 | height and aux UV mapping | wrong values sample wrong terrain |
| `cameraPos`, `viewProjection` | camera, Babylon | view vector, clip position | standard |
| `spellLightPos/Col/Count` | spell system, count 0 most frames | point-light wrap plus SSS | gated by count, safe at zero |
| `debugMode`, `screenSize` | settings, render size | debug views; screenSize declared and set, unread in fragment body | debugMode left on replaces the beauty view |
| `macroAmp` | settings macroHeightScale | declared in vertex, set every frame, never read in vertex body | dead uniform, harmless, present in pristine too |

Material constants that carry the look, all inside the fragment body:
base albedo `(0.855, 0.885, 0.945)`, roughness 0.62, f0 0.028, wrap 0.62,
bounce weight 0.28, SSS shadow floor 0.42, glint scale 0.55, ao caps 0.35
and 0.38. Exposure 0.105 in settings is tuned for snow albedo near 0.88;
sand albedo near 0.5 luminance will read darker until post raises exposure.
That is a brightness debt, separate from any black-scene bug.

## 3. Shading include pair cross-check

Registry mapping, identical in pristine, DuneSandworm and broken trees:
`snowNoise` loads `lib/noise.wgsl`, `snowShading` loads `lib/shading.wgsl`,
`snowSpellLights` loads `lib/spellLights.wgsl`, `snowShadowLookup` loads
`lib/shadowLookup.wgsl`. Babylon expands includes as text, so order is a
compile dependency, and the pair rules are:

1. `snowNoise` before `snowShading`. Shading uses `PI` (noise.wgsl line 15)
   and `hash22` (noise.wgsl line 32) inside `distributionGGX` and
   `glintOctave`. Shading declares neither.
2. `snowShading` before `snowSpellLights` and before `snowShadowLookup`.
   Spell lights call `wrapDiffuse` and `snowSubsurface`; shadow lookup calls
   `pcssShadow`. Both lib headers state this requirement in comments.

All eight pristine consumers obey both rules: char, crystal, fur, sky, snow,
spray, wake, water fragment shaders. Snow fragment order is lines 19 to 24
(noise, terrain, deform, shading, spellLights, atmosphere) with shadowLookup
at line 98, after the uniform block it reads. Snow vertex includes noise,
terrain, deform, clipmap and never shading, which is correct since the
vertex stage does no lighting.

Blast radius warning: `snowSubsurface` also feeds crystal, wake, water, sky
distant terrain and spell lights. `snowGlints` also feeds crystal, wake and
water. Any tint change inside `lib/shading.wgsl` recolours all of those in
the same commit. Step 2 accepts that, since every caller wants the desert
palette, and it keeps signatures byte-identical so no caller edit is needed.

## 4. Black-scene verdict from the broken tree

Verdict: the r3 compile breaker is already gone from the broken tree as it
stands today, and no palette value in the broken tree can produce black.
If the scene still renders black from this tree, the cause sits outside the
sand material values, and the browser console WGSL validation log is the
next evidence to collect. Details:

- r3-02 convicted `let patch = ...` at broken `snow.fragment.wgsl:480` of
  that era. `patch` is a WGSL reserved keyword, the codebase warns about it
  at `lib/terrain.wgsl:226`, and a failed snow compile stalls
  `Terrain.warmUp()` into a black loading screen. That diagnosis stands for
  the tree r3 examined.
- Today the broken tree reads `let patchMask = noise2(world.xz * 0.045)...`
  at `snow.fragment.wgsl:480` and `let patchAmp` at line 219. The reserved
  identifier is renamed. A fresh reserved-word scan over every `let`, `var`,
  `const`, `fn` and `struct` declaration in all broken-tree shaders found
  zero `patch`, `sample`, `filter`, `smooth`, `flat` or `target`
  declarations. The only scan hits are three `var out:` declarations
  (`lib/charSkin.wgsl:130`, `lib/clipmap.wgsl:102`, `lib/ridge.wgsl:193`),
  and all three exist identically in the pristine tree, so they are cleared
  as a regression delta: whatever Babylon accepts in pristine, it accepts here.
- Broken `src/` is byte-identical to current `DuneSandworm/src/` (recursive
  diff empty at check time). Broken snow fragment is 862 lines against
  pristine 597; broken shading lib is 427 against pristine 360. The extra
  code is the r1 plus r2 sand work: ripples, grain glints, spice flecks,
  fresnel rim, wrap tail. None of it zeroes colour: base albedo
  `(0.62, 0.44, 0.24)`, every mix target stays in a sane warm band, ao floor
  sits near 0.43, ambient and SSS keep shadow floors. Full clearance list is
  in r3-02 sections 3 to 8 and still holds.
- Remaining suspects, in order: (1) a WGSL validation error in a different
  shader from the same wave, visible only in the browser console since the
  bundler treats WGSL as strings; (2) dead sky LUT feeding aerial inscatter,
  which blacks far field past roughly 150 m while near sand stays lit, so a
  uniformly black near field rules it out; (3) post chain exposure or
  tonemap, outside this lane. Test that splits them: `debugMode` albedo view
  (mode 10) bypasses fog and lighting. Lit albedo with black beauty view
  convicts lighting, LUT or post. Black albedo view convicts compile or
  geometry placement.

## 5. Exact smallest Step 2 palette-only diff

Rules honoured: values on existing lines only, zero new lines, zero new
functions, branches, uniforms, textures or includes. Two files. Twenty-one
lines change. Everything else, including ripples, glint gates, PCSS, slope
order and debug views, stays pristine. Values reuse the r1 palette from
`02-sand-shader.md`, which was already blue-scanned.

### `src/shaders/snow.fragment.wgsl` (pristine line numbers)

| Line | From | To | Why |
| --- | --- | --- | --- |
| 320 | `vec3f(0.855, 0.885, 0.945)` | `vec3f(0.62, 0.44, 0.24)` | base gold sand albedo |
| 321 | roughness `0.62` | `0.86` | dry sand is rough; kills snow sheen |
| 322 | `vec3f(0.028)` | `vec3f(0.032, 0.028, 0.022)` | warm-tinted f0 |
| 326 | `vec3f(0.62, 0.665, 0.755)` | `vec3f(0.66, 0.32, 0.10)` | compressed trench reads spice orange |
| 327 | roughness mix `0.34` | `0.68` | packed sand, still matte |
| 331 | `vec3f(0.42, 0.56, 0.70)` | `vec3f(0.45, 0.26, 0.10)` | ice channel becomes fused amber sand |
| 332 | roughness mix `0.07` | `0.18` | glassy, short of mirror |
| 333 | `vec3f(0.045)` | `vec3f(0.05, 0.035, 0.02)` | warm fused-sand f0 |
| 341 | `vec3f(0.055, 0.058, 0.068)` to `vec3f(0.115, 0.112, 0.118)` | `vec3f(0.10, 0.07, 0.05)` to `vec3f(0.22, 0.15, 0.10)` | warm sandstone to basalt rock |
| 343 | roughness mix `0.85` | `0.92` | rock stays matte |
| 371 | `vec3f(0.895, 0.920, 0.965)` | `vec3f(0.72, 0.54, 0.32)` | loose berm pale gold, brighter than trench |
| 372 | roughness mix `0.78` | `0.95` | thrown sand is the roughest state |
| 414 | wrap `mix(0.62, 0.15, ...)` | `mix(0.28, 0.15, ...)` | slip faces keep a shaded side |
| 442 | `shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity` | same line times `vec3f(1.06, 0.94, 0.80)` | warm filter on sky ambient until sky owner lands desert SH |
| 448 | bounce weight `0.28` | `0.55` | sand bounce carries shadowed faces |
| 457 | `skyRefl * Fr * uniforms.ambientIntensity` | same line with `skyRefl * vec3f(1.0, 0.88, 0.70)` | warm sky specular |
| 487 | glint add scale `0.55` | `vec3f(1.0, 0.82, 0.55) * 0.55` | gold grain sparkle |
| 511 | cave tint `vec3f(0.55, 0.72, 1.0)` | `vec3f(1.0, 0.72, 0.48)` | hollows warm as they darken |

Line 442 and 457 edits append a constant multiply to the existing expression.
That is a value change on an existing line, with no new statement.

### `src/shaders/lib/shading.wgsl` (pristine line numbers)

| Line | From | To | Why |
| --- | --- | --- | --- |
| 87 | shallowTint `vec3f(0.94, 0.965, 1.0)` | `vec3f(1.0, 0.74, 0.44)` | thin-edge glow goes gold |
| 88 | deepTint `vec3f(0.55, 0.72, 1.0)` | `vec3f(0.88, 0.44, 0.16)` | deep bounce goes spice amber |
| 104 | `return lightColor * tint * back * strength;` | same line times `0.7` | sand bounce amplitude, shared callers included |

Count: 18 rows in snow fragment plus 3 rows in shading lib, 21 lines total.

### Deliberately left for later steps

- Ripple normals, grain glint octaves, spice flecks, fresnel rim, wrap tail:
  all r2 code-path additions. Step 2 proves palette on pristine code first,
  so any black frame after Step 2 has a short suspect list.
- Glint cell sizes and gates stay pristine. Desert noon sparkle tuning rides
  on `glintIntensity` and `glintGrazing` settings until a screenshot exists.
- Sky SH, sun colour, fog colour and exposure stay with sky and post owners.
  The two warm filters above are a bridge, and they come out when desert SH
  lands, since double warming would push shadows orange.
- Comments mentioning snow and blue stay untouched in Step 2. Comment edits
  inflate the diff and hide value changes during review. One rename and
  comment pass can follow once the palette is screenshot-approved.

### Verification for whoever applies Step 2

1. Diff shows 21 lines, all value literals, two files, zero added lines.
2. Reserved-word scan over changed files: zero hits. No identifier changes,
   so this should pass by construction.
3. Blue scan: every material vec3 has red ahead of green ahead of blue. The
   one blue literal left is the debug outside-cascade marker
   `vec3f(0.0, 0.15, 0.6)` at line 581, behind `debugMode`, never in play.
4. Browser console: zero WGSL validation errors, loading completes, albedo
   debug view shows warm sand, beauty view shows lit dunes with warm shadow
   floors. Screenshot at grazing angle and top-down before any Step 3 work.
