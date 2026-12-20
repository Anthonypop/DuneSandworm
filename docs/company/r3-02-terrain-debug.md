# R3-02 Terrain and Sand Shader Debug (Auditor D)

Scope: read-only diff of `src/terrain/*`, `src/shaders/snow.fragment.wgsl`,
`snow.vertex.wgsl`, `heightBake`, `auxBake`, `detailBake`,
`lib/terrain.wgsl`, `lib/ridge.wgsl`, `lib/clipmap.wgsl` in
`~/workspace/DuneSandworm` against `~/workspace/snowflow-reference`.
Supporting files read where the hunt required it: `lib/atmosphere.wgsl`
(fog inscatter), `lib/shading.wgsl`, `lib/shadowLookup.wgsl` (shadow term),
`src/core/settings.js`, `src/core/gpuUtil.js`, `src/main.js` (spawn grounding).
No code was changed. One fix is proposed, not applied.

## Verdict

Terrain has a certain compile breaker, ranked first below. Everything else
in the hunt list checks out clean: albedo is healthy, no uniform mismatch,
shadow cannot zero the frame, height scale cannot bury the camera at spawn,
and no new NaN path was found. If the scene is still black after the rank 1
fix, the next suspect sits outside terrain, in the sky LUT that fog
inscatter samples (rank 2).

## Diff map

| File | vs reference |
| --- | --- |
| `src/terrain/terrain.js` | identical, 391 lines |
| `src/terrain/clipmapMesh.js` | identical |
| `src/terrain/heightfield.js` | comments plus meanHeight and maxSlope stats only; texture format RG float and all bake uniforms unchanged |
| `src/terrain/deformation.js` | coverage 80 to 112 m, maxDepth 0.55 to 1.65, maxBerm 0.34 to 0.95, comments |
| `src/shaders/snow.vertex.wgsl` | identical |
| `src/shaders/snow.fragment.wgsl` | 597 to 862 lines, sand albedo, ripples, glints, spice. Contains rank 1 |
| `src/shaders/heightBake.fragment.wgsl` | 32 to 216 lines, dune train plus mesa field |
| `src/shaders/auxBake.fragment.wgsl` | identical |
| `src/shaders/detailBake.fragment.wgsl` | identical |
| `src/shaders/lib/terrain.wgsl` | ripple crest sharpening in terrainFine and its filtered twin, both consistent |
| `src/shaders/lib/ridge.wgsl` | lower, broader desert horizon, ceiling factor 1.05 to 0.56 |
| `src/shaders/lib/clipmap.wgsl` | identical |

## Ranked findings

### 1. CERTAIN: reserved WGSL keyword `patch` breaks snow material compile

Evidence:

- `src/shaders/snow.fragment.wgsl:480` declares
  `let patch = noise2(world.xz * 0.045) * 0.5 + 0.5;` and line 482 uses it.
  This is new sand code; the reference has no such identifier.
- The codebase itself documents the trap at
  `src/shaders/lib/terrain.wgsl:226`: "`scour`, not `patch`, the latter is
  a reserved keyword in WGSL." `patch` is on the WGSL reserved keyword list,
  so the shader fails validation before any pixel runs.
- Mechanism to black scene: `Terrain.warmUp()` awaits
  `whenReady(this.material, "snow material", ...)` in `src/terrain/terrain.js`,
  and `whenReady` in `src/core/gpuUtil.js:36-42` rejects after 25 s with
  "almost always a WGSL compile error". `src/main.js:253` awaits
  `terrain.warmUp()` during load, so a failed snow compile stalls or aborts
  loading and the player sees black, not merely dark sand.
- A reserved-word scan over every declaration and parameter in the changed
  shaders (snow fragment, heightBake, terrain, ridge, atmosphere, shading,
  shadowLookup) found exactly one hit: this `patch`. New helper names
  (`sandRipples`, `sandGrainGlint`, `spiceFleck`, `duneProfile`,
  `transverseDunes`, `mesaField`, `RippleField`) are each defined once and
  collide with nothing.

Fix (one rename, two lines): `patch` to `patchTone` at
`snow.fragment.wgsl:480` and `:482`. Then confirm in the browser console
that no WGSL validation error remains and the loading screen completes.
Note that `npm run build` cannot catch this, since WGSL bundles as strings
and compiles at runtime in Babylon.

### 2. POSSIBLE, outside terrain: fog inscatter is the sky LUT

Only relevant if black persists after rank 1, and only for mid and far
terrain, never the near field.

- `applyAerial` at `snow.fragment.wgsl:780` mixes colour toward
  `aerialInscatterSky`, which samples `skyLUT` (`lib/atmosphere.wgsl`,
  `aerialNearSky` and the exact-sky sample). Inscatter has no constant
  floor: a black or unbound LUT makes extinguished terrain black.
- Settings make extinction strong: `fogDensity 0.0088`, `fogStart 32`,
  `aerialStrength 1.1` (`src/core/settings.js:53-56`, reference 0.0072,
  24, 1.0). At ground level, extinction reaches about 0.62 at 132 m and
  about 0.93 at 332 m. So a dead LUT blacks everything past roughly 150 m
  while sand inside `fogStart` stays lit. A uniformly black frame including
  near sand rules this out and points back to rank 1 or to post.
- The atmosphere changes themselves add light, not remove it: dust layer,
  warmer grazing tint, extra forward lobe. No zeroing term found.

Test: set debug view to albedo (mode 10). Albedo view bypasses fog. Lit
albedo with black beauty view at distance convicts the LUT or sun terms,
which belong to the sky auditor.

### 3. CLEARED: albedo near zero

- Base sand albedo is `vec3f(0.62, 0.44, 0.24)` at
  `snow.fragment.wgsl:473`, down from snow 0.855/0.885/0.945 but nowhere
  near zero. Every mix target stays in a sane band: patch drift
  0.56/0.36/0.18, crest 0.70/0.52/0.31, trough 0.50/0.32/0.16, spice
  trench 0.66/0.32/0.10, deep trench 0.47/0.23/0.085, fused sand
  0.45/0.26/0.10, berm 0.72/0.54/0.32.
- Darkest surface is exposed rock, 0.10/0.07/0.05 to 0.22/0.15/0.10,
  gated by `rockMask * smoothstep(0.32, 0.66, 1.0 - N.y)`. It cannot cover
  the field, and it is brighter than the reference rock.
- Multiplicative terms are bounded: mottle 0.94 to 1.06, fine lift plus or
  minus 4.5 percent, speckle plus or minus 6.5 percent, berm chunk at most
  10 percent, ao floor about 0.43 (cavity mix at most 0.35 weight, deform
  term at most 0.38) applied at line 777 with a warm tint whose channels
  are all positive.

### 4. CLEARED: shadow term zeroing

- `shadow` starts at 1.0 (line 583) and `sunShadow` returns 1.0 beyond the
  last cascade split and at 0.99 of it (`lib/shadowLookup.wgsl:127-131`).
  The only shadowLookup change is a per-cascade texel select with fallback
  to the uniform, plus that early lit return. Both brighten or preserve.
- Even with shadow forced to 0 everywhere, the frame cannot go black:
  direct diffuse and specular die (line 597), but subsurface keeps
  `mix(0.42, 1.0, shadow)` (line 607), crest glow keeps 0.35, and ambient
  (SH irradiance times `ambientIntensity 1.05`, plus a 0.55 sand bounce and
  sky reflection) never reads shadow at all. Worst case is flat shaded
  sand, not black.
- Settings help, not hurt: sun elevation 17 degrees and intensity 4.6,
  up from reference 13 and 4.2 (`settings.js:44-45`).

### 5. CLEARED: uniform name mismatches vs terrain.js

Cross-checked every `uniform` and texture declaration in snow vertex,
snow fragment and their includes (noise, terrain, deform, shading,
spellLights, atmosphere, shadowLookup, clipmap) against the material
setup in `terrain.js` `_makeSnowMaterial` and the setters in `update()`:

- All 36 declared uniforms are listed, either directly or through
  `SPELL_LIGHT_UNIFORMS` (`spellLightPos`, `spellLightCol`,
  `spellLightCount`), and all are set per frame except `viewProjection`,
  which Babylon binds, and the spell trio, which the spell system owns.
- All 8 samplers (`heightTex`, `auxTex`, `detailTex`, `skyLUT`,
  `cascade0..2`, `deformTex`) are listed and bound. `terrain.js` is
  byte-identical to the reference, so this surface never changed.
- Bake uniforms match their setters: heightBake `worldOrigin`, `worldSize`,
  `windAngle`, `heightAmp` set in `heightfield.js` `bake()`; auxBake
  `texelWorld`, `invHeightRes` set after the height bake; detailBake
  `resolution`, `grainScale` set in `terrain.js` `build()`.
- One harmless wart: `macroAmp` is declared in `snow.vertex.wgsl` and set
  every frame but never read in the vertex body. Same in the reference.
  Dead uniform, not a black cause.
- Settings feeding the uniforms are all non-zero: `ambientIntensity 1.05`,
  `glintIntensity 0.42`, `sssStrength 0.9`, `detailNormalStrength 1.0`,
  `macroHeightScale 1.0`, `sastrugiStrength 1.0`, `deformDepth 1.0`.

### 6. CLEARED: height scale burying the camera

- Spawn is protected twice. `heightBake` fades dunes and rock in with
  `spawnFade = smoothstep(35.0, 130.0, length(p))` (line 210), so at the
  origin only the long roll remains, and `src/main.js:169` grounds the
  character with `terrain.heightAt(0, 0)`. The camera rides the same
  heightAt, so absolute height offset cannot bury it.
- Bounds away from spawn, at `macroHeightScale 1.0`: long roll is
  `terrainMacro(p * 0.45, w, amp * 0.60)` (line 198), roughly plus or minus
  10 m typical. Dune crest adds at most about plus 18 m in the erg core
  ((1.0 - 0.36) * 25 * 1.12 along-crest swell), trough about minus 10 m,
  secondary dunes plus 2.6 to minus 1.4 m. Mesas add up to about 15 to
  20 m before burial scaling, rock domes about 11 m. Total relief stays in
  the same tens-of-metres class as the reference macro field, and
  `shadows.setHeightBounds` reads measured `minHeight` and `maxHeight`
  from the readback, so cascades size to the real bake.
- Slip face slope is about 0.59 by construction (25 m over a 49 m lee
  run), steep for riding, irrelevant to blackness. Aux normals come from
  differentiating the same bake, unchanged code, so shading matches the
  displaced surface.

### 7. CLEARED: NaN paths in new code

- heightBake: `pow(t / crest, 1.9)` only runs for t in [0, 0.76);
  `duneProfile` inputs are `fract(...)` outputs in [0, 1). No negative
  base, no division by a variable that can hit zero. Mesa and rock loops
  use bounded hashes, clamped forms and smoothsteps with ascending edges.
- snow fragment helpers: every `pow` base is clamped to [0, 1] first
  (crest, trough, towardSun, graze3 via clamped NdotV). Facet normals
  normalize `N` plus a tilt of at most 0.54 (glint) or 0.32 (spice), so
  the vector cannot cancel to zero. `glintT` picks its up vector by
  `abs(N.y) > 0.95`, keeping the cross product magnitude above 0.31.
  `normalFromGradient` always has a unit Y component.
- clipmap bicubic denominators `s0` and `s1` stay positive for f in
  [0, 1]; file identical to reference anyway. Aux and detail bakes are
  identical to reference, including their sqrt and normalize guards.
- One inherited, unchanged risk worth naming: if the height bake ever
  produced NaN, aux gradients and vertex heights would propagate it and
  the terrain would vanish rather than shade black. No new code path
  feeds it, and the readback stats (`minHeight`, `maxHeight`,
  `meanHeight`, `maxSlope` in heightfield.js) give a one-line console
  check if that is ever suspected.

### 8. CLEARED: ridge horizon

- `ridgeCeiling` drops from amp * 1.05 to amp * 0.56
  (`lib/ridge.wgsl:40-42`), matching the new 0.55 desert height scale in
  `ridgeField`, so the march early-out bound stays a true bound and the
  horizon gets lower, not missing. Terracing slope factors are bounded
  (coarse 0.62 to 2.04, fine 0.86 to 1.27 by the in-code derivation), so
  normals band without flipping. Ridge feeds only the sky material; it
  cannot black the terrain, and a wrong ceiling would clip peaks, not
  darken the frame.

## Recommended order of operations

1. Rename `patch` to `patchTone` at `snow.fragment.wgsl:480` and `:482`.
2. Reload and read the console: expect the WGSL validation error gone and
   loading to complete inside the 25 s warmUp window.
3. If terrain renders but the far field is black while near sand is lit,
   hand rank 2 to the sky auditor with the albedo debug view result.
4. Optional hardening, later: add a reserved-word grep for `let patch`,
   `let sample`, `let filter` and friends to the build checks, since the
   bundler cannot validate WGSL and this class of bug costs a full black
   scene for a two-line rename.
