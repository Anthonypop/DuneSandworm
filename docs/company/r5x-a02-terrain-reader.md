# R5X A02 Terrain Reader: pristine snow terrain shaders

Dept A2 Reading Academy. Read line by line, read-only except this note.

Scope read in full:

| File | Lines | Role |
| --- | ---: | --- |
| `~/workspace/snowflow-reference/src/shaders/lib/terrain.wgsl` | 247 | Landform definition: macro dunes, rocks, fine sastrugi, filtered fine twin |
| `~/workspace/snowflow-reference/src/shaders/heightBake.fragment.wgsl` | 32 | Bakes macro height plus rock mask into a texture |
| `~/workspace/snowflow-reference/src/shaders/snow.vertex.wgsl` | 121 | Clipmap vertex placement and height displacement |
| `~/workspace/snowflow-reference/src/shaders/snow.fragment.wgsl` | 597 | Snow material, normal assembly, lighting, debug views |
| `~/workspace/snowflow-reference/src/shaders/lib/ridge.wgsl` | 268 | Far-field raymarched mountain range for the sky |

Not read here, so their contracts below are only what the call sites and comments prove: `lib/noise.wgsl`, `lib/clipmap.wgsl`, `lib/deform.wgsl`, `lib/shading.wgsl`, `lib/spellLights.wgsl`, `lib/atmosphere.wgsl`, `lib/shadowLookup.wgsl`, and the aux bake that fills `auxTex`. Uniform values such as `windAngle`, `heightAmp`, `sastrugiAmp`, `detailStrength`, fog, SSS and ridge amplitude are supplied from outside these five files. No default for them exists in the files read. Do not invent one from this note.

## 1. The whole system in one breath

Terrain is split by scale and by who needs the answer.

1. Macro landform, tens of metres down to about a metre, is defined once in `terrainMacro()` plus `rockField()`, then baked by `heightBake` into a texture covering the playable field. The stated reason is CPU and GPU agreement: character grounding, footfalls and spell hit points read back the same bake instead of re-implementing noise in JS and drifting on f32 versus f64 rounding.
2. Fine landform, sastrugi at about 2.3 m wavelength down to grain at 0.115 m, is evaluated live from analytic noise with analytic derivatives. It is too fine to bake at a sane resolution and cheap enough to run per vertex and per pixel.
3. The vertex shader places clipmap vertices around the character, samples macro height bicubically, adds fine height only where ring spacing can resolve it, then adds real deformation displacement over a wider spacing range.
4. The fragment shader rebuilds the surface as slopes first. Macro gradient from the aux texture, plus filtered fine gradient, plus deformation gradient, all added as world-space heightfield slopes. Only after that sum becomes a normal does the tiled detail normal map get folded in, last, with reoriented normal mapping. The header calls adding normals instead of slopes the classic way to lose the landform under the detail. That ordering is the material.
5. Lighting is snow-specific: high blue albedo that never reaches 1.0, wrapped diffuse, subsurface that is only partly shadowed, GGX specular, blue SH ambient plus a snow bounce term, sky reflection, spell lights with the same transmission lobe, crystal glints added as radiance, then analytic occlusion applied to the finished radiance with a blue cave tint, then aerial perspective.
6. Far mountains are not geometry and not a sky sticker. `lib/ridge.wgsl` raymarches a real 2D heightfield on the skybox from 5.5 km out, with analytic normals, a 4-step march toward the sun for self-shadowing, and Earth curvature drop. A 7 km empty bowl around the origin is what makes the march correct.

One wind direction organises everything near the player. Broad dune ridges run transverse to the wind. Fine sastrugi streaks run parallel to it. Local veer and stretch fields break the uniformity so it does not read as corduroy.

## 2. `lib/terrain.wgsl` teach-back

### 2.1 `windMat(angle, sx, sy, scale)`, lines 25 to 33

Builds one 2x2 matrix that rotates into wind space and anisotropically scales. `sx` stretches along the wind, `sy` across it, `scale` is the nominal wavelength. Code: rotation `mat2x2f(c, -s, s, c)`, diagonal `mat2x2f(sx / scale, 0, 0, sy / scale)`, returns `d * r`.

Load-bearing detail: a layer derivative maps back to world space as `dHdq * M`, a row vector times the matrix. Every fine layer uses exactly that form, for example `(sas.yz * m3) * sasAmp`. If a port transposes this, heights still look plausible while normals point wrong. That is a silent failure class.

### 2.2 `terrainMacro(p, w, amp)`, lines 37 to 65

Three damped fbm layers. Returns metres, multiplied by `amp` at the end.

| Layer | Matrix | Noise call | Height coefficient | Job |
| --- | --- | --- | ---: | --- |
| Broad dunes | `windMat(w, 2.1, 1.0, 58.0)` | `fbmDamped(m1 * p, 5, 2.03, 0.5, 0.9)` | `broad.x * 15.5` | Main dune form. Compressed along wind, so crests run across it. Derivative damping 0.9 keeps crests smooth and pools detail in troughs |
| Swell | `windMat(w, 1.35, 1.0, 210.0)` | `fbmDamped(m0 * p, 3, 2.11, 0.55, 0.3)` | `swell.x * 26.0` | Much larger, gentler roll so the field is not one repeating dune wavelength. This gives the horizon its long roll |
| Medium drifts | `windMat(w, 1.55, 1.0, 13.5)` | `fbmDamped(q2, 4, 2.07, 0.48, 1.7)` | `med.x * 2.9 * shelter` | Drifts and wind lobes at 13.5 m nominal scale |

Two couplings matter more than the coefficients:

- Shear: `q2 = m2 * p`, then `q2.x += broad.x * 2.4`. The medium domain is sheared along the wind by broad height. Comment: this steepens lee faces and flattens windward faces, dune asymmetry near enough. Remove the shear and drifts become symmetric bumps.
- Shelter: `shelter = clamp(0.5 - broad.x * 0.75, 0.15, 1.0)`. Drifts pile up where broad form is concave and get scoured off crests. Floor is 0.15, never zero, so crests keep a little medium detail.

Coefficients 15.5, 26.0 and 2.9 are not peak heights. The output range of `fbmDamped` lives in the noise library, outside this read. Anyone quoting total relief from these three numbers alone is guessing.

### 2.3 `terrainMacroD(p, w, amp)`, lines 69 to 75

Comment says analytic macro derivative, only the bake uses it, kept so the two can be diffed. Code is a central difference with `e = 0.35` m: four extra `terrainMacro` evaluations, divided by `2e`. So the comment word analytic is wrong for this function. A search of `src` found no caller of `terrainMacroD` in the shaders. Treat it as a diffing reference, not a live path, until a caller is shown.

### 2.4 `rockField(p, w)`, lines 81 to 113

Sparse exposed rock. Returns `vec2f(height contribution, rock mask 0..1)`.

- Grid cell 165 m. A 3x3 neighbourhood is checked so blobs straddle cell borders.
- Two hashes per cell: `hash22(id)` for position jitter, `hash22(id + 71.3)` for cull and size.
- Cull: `if (r2.x > 0.34) continue`. About 34 percent of cells keep an outcrop. The field stays just snow and the player.
- Centre: `(id + 0.15 + r * 0.7) * cell`, so jitter stays inside the middle 70 percent of the cell with a 0.15 margin.
- Radius: `7.0 + r2.y * 11.0`, so 7 to 18 m. Early out beyond `radius * 1.6`.
- Shape: `t = clamp(1 - d / radius, 0, 1)`, `dome = t * t * (3 - 2t)`, a smoothstep dome.
- Breakup: `ridgedd(windMat(w, 1.0, 1.0, 5.5) * (p - centre), 3, 2.17, 0.55).x`. Isotropic here, no wind stretch. Noise rides the dome so it never detaches from the silhouette.
- Height: `hgt = 3.5 + r2.y * 6.0`, 3.5 to 9.5 m before shaping. Contribution `dome * hgt * (0.62 + 0.55 * rough)`, summed over neighbours, so overlapping outcrops stack.
- Mask: `max(mask, dome * dome)`. Mask ignores roughness and height. It is pure dome falloff squared.

Reader notes: beyond `radius` the dome is already zero, so the `1.6 * radius` early-out band still pays for the ridged noise call and adds zero. Wasteful, harmless. Also `w` only reaches the isotropic rock noise matrix, where `sx` equals `sy`, so wind angle rotates the rock breakup pattern and nothing else.

### 2.5 `windLocal(p)`, lines 140 to 145

Local departure from prevailing wind, plus local sastrugi anisotropy. Returns `vec2f(veer radians, stretch)`.

- `veer = noise2(p * 0.0083 + vec2f(31.7, 12.3)) * 0.42`. Nominal wavelength about 120 m. If `noise2` spans -1 to 1, veer spans about plus or minus 0.42 rad, about 24 degrees. The noise range itself is outside this read.
- `stretch = 2.3 + 2.4 * (noise2(p * 0.0126 + vec2f(7.1, 41.9)) * 0.5 + 0.5)`, so 2.3 to 4.7, nominal wavelength about 79 m.

Why it exists: one global bearing reads as corduroy, a woven texture over the landform. Two slow fields break the field into patches at slightly different angles, streakier in some places. Both fine layers read it, and the filtered twin must read it identically, because one is vertex displacement and the other is fragment normal. The derivative ignores the chain-rule term from veer varying with position. Justification in comment: veer wavelength is about fifty times the sastrugi wavelength, so the error is a couple of percent of a normal.

### 2.6 `terrainFine(p, w, exposure, amp)`, lines 151 to 191

Returns `vec3f(height metres, dH/dx, dH/dz)`. `exposure` 0..1 comes from the baked curvature channel in `auxTex.a`. Wind scours crests into hard sastrugi and leaves hollows smooth, so layers cross-fade by exposure instead of applying uniformly.

| Layer | Matrix | Noise | Amplitude at `amp = 1` | Exposure behaviour |
| --- | --- | --- | --- | --- |
| Sastrugi | `windMat(w + wl.x, 1.0, wl.y, 2.3)` | `ridgedd(..., 3, 2.11, 0.52)` | `0.125 * mix(0.45, 1.0, exposure) * scour` | Stronger on exposed crests |
| Wind ripples | `windMat(w + wl.x * 0.5, 2.9, 1.0, 0.42)` | `noised(...)` | `0.024 * mix(1.0, 0.45, exposure)` | Stronger in sheltered flats, opposite phase to sastrugi |
| Grain | `windMat(w, 1.0, 1.0, 0.115)` | `noised(...)` | `0.0075` | No exposure term, no veer, global wind only |

Details that carry the look:

- Sastrugi is compressed across the wind, `sy = wl.y` which is 2.3 to 4.7, so ridges streak along the wind. Ridged noise gives hard scalloped crest and soft trough.
- Height is `(sas.x - 0.35) * sasAmp`. The -0.35 recentres the ridged field so crests rise and troughs dip around the macro surface instead of only adding bumps.
- `scour = 0.45 + 0.55 * smoothstep(-0.25, 0.35, noise2(p * 0.021))`, a roughly 48 m patch field, range 0.45 to 1.0. Scoured patches and smooth patches, not uniform corduroy. Note the name: `patch` is a reserved WGSL keyword, per the twin's comment.
- Ripples get half the veer, `wl.x * 0.5`. Comment: ripples follow local flow more closely, but equal veer makes both layers move together and the field reads as one woven sheet again.
- Grain at 0.115 m and 7.5 mm amplitude is too small to displace geometry usefully. It keeps the normal field alive right under the camera.
- Amplitude ranges at `amp = 1`: sastrugi coefficient about 0.025 to 0.125 m before the noise value, ripples 0.0108 to 0.024 m, grain 0.0075 m. Real sastrugi stands 10 to 30 cm proud per the filtered twin comment. Underscaling it is named as what makes snow look like poured icing.

### 2.7 `terrainFineFiltered(p, w, exposure, amp, fp)`, lines 202 to 247

Fragment twin of `terrainFine`. Same layers, same matrices, same amplitudes, same scour, same veer. Only addition: each layer fades out once its wavelength nears pixel size. `fp` is world-space pixel size from `fwidth` on world position, computed in the fragment shader.

| Layer | Fade | Fully on | Fully off |
| --- | --- | --- | --- |
| Sastrugi | `1 - smoothstep(0.35, 1.6, fp)` | `fp` at or below 0.35 m | `fp` at or above 1.6 m |
| Ripples | `1 - smoothstep(0.06, 0.3, fp)` | `fp` at or below 0.06 m | `fp` at or above 0.3 m |
| Grain | `1 - smoothstep(0.016, 0.08, fp)` | `fp` at or below 0.016 m | `fp` at or above 0.08 m |

Each layer is skipped when its fade is at or below 0.001, so distant pixels pay for none of the fine noise. The comment is explicit that fading is the filter, not a quality compromise: without it sastrugi becomes crawling moire at mid-distance, and TAA cannot rescue normal aliasing because the signal is wrong before sampling.

Invariant: any change to a fine layer value must land in both `terrainFine` and `terrainFineFiltered`, or vertex silhouette and fragment normal describe different surfaces. The duplication is deliberate and is the main maintenance hazard in this file.

## 3. `heightBake.fragment.wgsl` teach-back, 32 lines

Includes `snowNoise` and `snowTerrain`. Uniforms: `worldOrigin`, `worldSize`, `windAngle`, `heightAmp`. Varying `vUV`.

Main, lines 21 to 31:

```text
p = worldOrigin + vUV * worldSize
h = terrainMacro(p, windAngle, heightAmp)
rock = rockField(p, windAngle)
h += rock.x
color = vec4f(h, rock.y, 0.0, 1.0)
```

Load-bearing points:

- World mapping is a plain affine UV to world XZ. Origin and size must match every consumer, including `worldToHeightUV` in the vertex shader and whatever the CPU readback assumes. A half-texel disagreement here is a grounding offset everywhere.
- Rock height is added after `terrainMacro` applied `heightAmp`, and `rockField` takes no amp. So `heightAmp` scales dunes and swell but never scales rock. Turning terrain amplitude down leaves 3.5 to 9.5 m outcrops standing proud of flattened dunes. That may be intended. It is not commented.
- Header says single-channel float texture. Code writes four channels: R height, G rock mask, B zero, A one. The snow fragment shader does not read rock mask from this texture. It reads `auxTex.z` for rock mask, `auxTex.xy` for macro gradient and `auxTex.a` for exposure. So there are two bakes: height bake for height, aux bake for gradient, rock mask and exposure. The G channel here is either for CPU use, debug, or dead. From these five files alone, no shader consumer of height texture G is visible.
- Comment: rock displaces snow upward, snow re-accumulates on flatter faces, resolved by the snow material from the aux mask. That resolution is the slope-gated `rockExposed` term in the fragment shader, section 5.5.

## 4. `snow.vertex.wgsl` teach-back, 121 lines

Includes noise, terrain, deform, clipmap. Attribute `position: vec3f` packs clipmap addressing as `(gridI, ringLevel, gridJ)`. There is no authored terrain mesh position. XZ comes from `placeClipmapVertex(grid, level, lodCenter, baseSpacing, gridHalfN)`, which returns `worldXZ` and `spacing`.

### 4.1 `lodCenter` is the character, lines 15 to 27

The longest comment in the file, and it is a correctness rule. Rings centre on the character, not the camera. Ring 0 half-extent 6.8 m, spring arm 3 to 11 m behind the character, so camera centring put snow under the player on the ring 0 and ring 1 boundary. Orbiting re-sampled the trail between 0.085 m and 0.17 m spacing and the trail visibly changed shape. Character centring makes vertex placement a function of world and player position only. Cost accepted: ground under a zoomed-out camera is one ring coarser. Camera never leaves ring 1 and looks away from that ground.

For a sand port this transfers directly. Anything carved near the rider must not swim when the camera orbits.

### 4.2 Height assembly, lines 68 to 110

1. `hUV = worldToHeightUV(worldXZ, worldOrigin, worldSize)`.
2. Macro: `h = sampleHeightBicubic(heightTex, ..., hUV, heightRes)`. Bicubic, not bilinear, so the baked landform does not facet at texel scale. Implementation is in the clipmap library, outside this read.
3. Exposure: `textureSampleLevel(auxTex, ..., hUV, 0.0).a`, fetched unconditionally, used only inside the fine gate.
4. Fine displacement, only if `cv.spacing < 0.42`: fade `1 - smoothstep(0.16, 0.42, spacing)`, add `terrainFine(worldXZ, windAngle, exposure, sastrugiAmp).x * fade`. Past about 40 cm spacing sastrugi is smaller than a triangle. Displacement drops out, fragment normal keeps carrying it. Only `.x` height is used here. The gradient half is fragment work.
5. Deformation, only if `cv.spacing < 1.0`: fade `1 - smoothstep(0.5, 1.0, spacing)`, add `deformHeight(deformTex, ..., worldXZ, deformCenter, deformSize, deformDepthScale, cv.spacing) * dfade`. Real displacement, trench far wall and berms break the silhouette. It reaches further than fine detail on purpose: a trail is half a metre wide and up to half a metre deep, worth displacing past lattice resolution if band-limited on the way in. `deformHeight` does that filtering from `spacing`. The fade only cleans the tail.
6. Mirror rule, stated in comment: this gate and filter argument must be mirrored exactly in `terrainDepth.vertex.wgsl`, or terrain shadows against a surface it is not drawing. A search also showed `terrainPrepass.vertex.wgsl` calling `terrainFine` the same way. Three vertex paths, one surface definition. Change one, change all.

Output: `world = vec3f(worldXZ.x, h, worldXZ.y)`, varyings `vWorld`, `vHeightUV`, `vViewDist` as distance to camera, `vSpacing`, and clip position from `viewProjection`.

Reader notes: uniform `macroAmp` at line 35 is declared and never referenced in this file. Macro amplitude was already baked in through `heightAmp`. Either dead uniform or a trap for someone expecting live macro scaling. `vSpacing` is written here and declared in the fragment shader, but the fragment body never reads it. Fragment filtering keys off pixel footprint instead.

## 5. `snow.fragment.wgsl` teach-back, 597 lines

Includes noise, terrain, deform, shading, spell lights, atmosphere at the top, and shadow lookup at line 98 after the cascade uniforms, because the character material must run the byte-identical lookup. Y-flip convention and receiver-plane gradient are named as exactly what two copies would disagree about.

Textures: `auxTex`, `detailTex`, `skyLUT`, three shadow cascades, `deformTex`. Uniform groups: camera and sun, SH ambient `shR` 9 vec4, cascades, wind and material knobs, fog and aerial, world mapping, deform mapping, ambient and debug, spell lights as 4 position and 4 colour vec4 plus count.

### 5.1 Two helper functions

`shadowMapDelta(world, geoN, viewDist)`, lines 110 to 136. Diagnostic only. Projects exactly as the real cascade lookup, same normal offset and cascade selection, single centre tap, returns stored minus receiver depth scaled to world metres by `cascadeParams.x`. Near zero means depth pass and receiver agree. Hundreds of metres means they describe different surfaces and bias tuning will not help. Returns `1e9` outside the cascade. Cascade choice by view distance against `cascadeSplits.x` then `.y`, else cascade 2. Normal offset: `geoN * (params.y * shadowTexel * 1.5 * max(sinL, 0.2))`, where `sinL` comes from the normal in light space. UV Y is `0.5 + ndc.y * 0.5`, the convention the shared include exists to protect.

`unpackN(rg)`, lines 139 to 142. Two-channel tangent normal: `xy = rg * 2 - 1`, `z = sqrt(max(0, 1 - dot(xy, xy)))`.

`detailNormal(world, N, scale, blendSteep, ddxW, ddyW)`, lines 152 to 175. Triplanar detail fetch. Base plane is XZ. When `blendSteep > 0.01`, also fetch XY and ZY planes and blend by absolute normal components: XY weighted by `w.z`, ZY by `w.x`, XZ by `w.y`, normalised by the sum, then mixed in by `blendSteep`. Reason: snow on a steep rock face has no sensible planar projection, and stretched grain up a 60 degree slope reads as smear. Gradients are passed in because call sites sit behind footprint tests and WGSL forbids implicit-derivative sampling under non-uniform control flow. Explicit gradients keep mip filtering, which the fade-in depends on.

### 5.2 Footprint, lines 184 to 202

`V` is view direction, `L` is `sunDir` taken as-is, so the uniform must arrive normalised. `ddxW` and `ddyW` are screen derivatives of world position, taken once in uniform control flow and threaded down.

- `footprint = max(length(vec2f(length(ddxW.xz), length(ddyW.xz))), 1e-4)`. Note the exact form: it is the length of the pair, so when both axes are equal it reads about 1.41 times either axis. Every detail fade threshold in this shader is tuned against this definition. Changing it to a plain max shifts every fade distance.
- `footprintMin = max(min(length(ddxW.xz), length(ddyW.xz)), 1e-4)`, the narrow axis. At grazing incidence a pixel footprint is a long thin sliver. Keying carved snow off the wide measure makes the trail change shape when the camera tilts, which reads as a bug. Natural detail layers use `footprint` and fade with tilt deliberately. Deformation uses `footprintMin`. This split is load-bearing.

### 5.3 Slope assembly, lines 204 to 278

Order is the design:

1. `aux = textureSampleLevel(auxTex, ..., vHeightUV, 0)`. `grad = aux.xy` macro gradient, `rockMask = aux.z`, `exposure = aux.w`. Aux packing is a contract with the aux bake, outside this read.
2. `fine = terrainFineFiltered(world.xz, windAngle, exposure, sastrugiAmp, footprint)`, `grad += fine.yz`. Fine height `.x` is kept for the debug view at mode 6 and otherwise unused in shading.
3. Deformation, if `deformFalloff(world.xz, deformCenter, deformSize) > 0.001`:
   - Sample centre `c` from `deformTex`. Channels: R depression, G berm, B compression, A ice, as used below.
   - Gradient of berm minus depression by central difference. Step widens with the pixel: `step = max(deformTexel * 2.0, footprintMin * 1.4)`. Widening the baseline is the low-pass filter. A fixed two-texel difference aliases at distance, and fading it out kills the trail at about fifteen metres. Widened, the gradient rolls off smoothly and the trail survives as a tonal line after it stops being a shape.
   - Four neighbours are reused to blend state channels: `wide = clamp(footprintMin / (deformTexel * 4.0), 0, 1) * 0.8`, `df = mix(c, (c + dxA + dxB + dzA + dzB) * 0.2, wide)`. Stops a distant trail breaking into a dotted line, at zero extra fetch cost.
   - `deformDepth = df.r * dWeight`, `deformBerm = df.g * dWeight`, `compression` and `iceAmount` clamped 0..1 then weighted.
   - `grad += vec2f(sx, sz) / (2 * step) * deformDepthScale * dWeight`.
4. `N = normalFromGradient(grad)`, then `geoN = N` before detail detail is added. `geoN` is the surface the depth pass rendered: macro, fine, carved. Shadow bias uses `geoN`. Biasing against the detail-perturbed normal would offset in a different direction every pixel and reintroduce the noise the offset exists to remove.

### 5.4 Detail normals, lines 280 to 312

`steep = smoothstep(0.55, 0.9, 1 - N.y)`, computed from the pre-detail normal. If `detailStrength > 0.001`, three tiling scales accumulate through `blendNormalRNM` starting from flat `(0, 0, 1)`:

| Scale | Footprint fade | Weight |
| ---: | --- | ---: |
| 7.5 | `1 - smoothstep(0.004, 0.02, footprint)` | `f0` |
| 1.7 | `1 - smoothstep(0.02, 0.12, footprint)` | `f1 * 0.85` |
| 0.31 | `1 - smoothstep(0.1, 0.7, footprint)` | `f2 * 0.6` |

Each scale is mixed toward flat by its fade before blending, so no scale pops. The tangent result is lifted onto `N` with a tangent frame whose up vector flips to X when `abs(N.y) > 0.99`. Strength is `detailStrength * mix(1.0, 0.45, compression)`, so compressed snow keeps less than half the grain relief. Final: `N = normalize(N + (T * acc.x + B * acc.y) * s)`. Note `acc.z` is not used in the lift. This is a perturbation, not a full frame rotation.

`cavity` is sampled after, from `detailTex.z` at scale 1.7 with explicit gradients, unconditionally. It feeds occlusion in section 5.6.

### 5.5 Material state, lines 316 to 386

Base snow: albedo `(0.855, 0.885, 0.945)`, roughness 0.62, `f0` 0.028, thickness 1.0 where 1 is deep drift and 0 is thin crust. Albedo never reaches 1.0, because white albedo clips into an untextured blob. Blue channel is highest. That blue bias is the material identity and later terms protect it.

State is applied in a fixed order. Later terms override earlier ones where they overlap:

| Order | State | Gate | Albedo target | Roughness | Other |
| ---: | --- | --- | --- | --- | --- |
| 1 | Compressed | `compression * 0.85` for albedo, full `compression` elsewhere | `(0.62, 0.665, 0.755)` | to 0.34 | Thickness to 0.35 |
| 2 | Refrozen ice | `iceAmount * 0.8` albedo, full elsewhere | `(0.42, 0.56, 0.70)` | to 0.07 | `f0` to 0.045, thickness to 0.15 |
| 3 | Exposed rock | `rockMask * smoothstep(0.32, 0.66, 1 - N.y)` | `(0.055, 0.058, 0.068)` to `(0.115, 0.112, 0.118)` by `noise2(world.xz * 2.3)` | to 0.85 | Thickness to 0 |
| 4 | Loose berm | `deformBerm > 0.002`, `loose = clamp(deformBerm * 5, 0, 1)` | `(0.895, 0.920, 0.965)` at `loose * 0.55` | to 0.78 at `loose * 0.7` | Thickness to 1.0 at `loose * 0.6`, chunk darkening below |

Points a porter must not flatten:

- Rock is slope-gated, not flat. Snow keeps its grip on flatter faces. Gate uses the detail-perturbed `N`, since this block runs after detail. `steep` for triplanar used pre-detail `N` with different thresholds, 0.55 to 0.9 versus rock 0.32 to 0.66. Two different steepness definitions, both deliberate.
- Berm snow is the opposite of trodden snow: loose, bright, rough. Without it berms shade like the trench and the trail flattens into one grey smear.
- The long berm comment is a hue rule. Carved snow must not become less blue. A previous loose colour had B/R 1.078 against snow 1.105 and desaturated the patch into warm grey that read as bare ground. Current loose colour is brighter in every channel and slightly bluer. Second failure: roughness 0.78 cut ambient sky specular, one of the bluest terms in frame. Current code mixes toward 0.78 at only `loose * 0.7`, so full loose reaches about 0.73 from base 0.62, not a flat 0.78. Comment and code agree once the mix weight is read.
- Chunk: `chunk = noise2(world.xz * 34.0) * 0.5 + 0.5`, `albedo *= 1 - loose * 0.10 * chunk`. Granular breakup at trail edges, up to 10 percent darkening.
- Because berm runs last, a berm over ice or rock brightens albedo and raises thickness back toward snow. Order is behaviour.

### 5.6 Occlusion term, lines 388 to 392

```text
ao = mix(1.0, cavity, 0.35 * (1 - smoothstep(0.02, 0.25, footprint)))
   * (1 - clamp(deformDepth * 1.9, 0, 1) * 0.38)
```

Micro-occlusion in grain crevices, fading out by footprint 0.25 m, plus up to 38 percent darkening at full deform depth. Analytic only, deliberately. Comment argues screen-space occlusion on an open smooth high-albedo field at grazing angles returns mostly view-dependent bias that slides across the ground when the camera moves. Application is deferred to the end, section 5.8. Do not move it into ambient.

### 5.7 Lighting, lines 394 to 505

- `NdotL = dot(N, L)` unclamped. `NdotV` clamped to 1e-4..1.
- Shadow rotation: `ign(position.xy) * 6.28318530718`, stable per-pixel rotation for the shadow filter, noise TAA is built to resolve.
- Shadow sampled only if `NdotL > -0.35`, else `shadow = 1.0`. Back-facing pixels skip the cascade lookup. Note SSS and glints still consume `shadow` below, so the gate also decides their shadow factor on back faces.
- Wrapped diffuse: `wrapAmount = mix(0.62, 0.15, max(compression, rockExposed))`. Loose snow wraps 0.62 past the terminator, compressed snow and rock only 0.15. `direct = albedo * INV_PI * sunRadiance * wrapDiffuse(NdotL, wrapAmount) * shadow`, with `INV_PI = 0.31830988618`. Snow mean free path is millimetres, so shadow edges stay soft even where the shadow map is sharp.
- Subsurface: `snowSubsurface(N, L, V, sunRadiance, thickness, sssStrength * (1 - rockExposed), sssRadius)`, added as `sss * albedo * mix(0.42, 1.0, shadow)`. Only partly shadowed, because scattered light arrives through the snow and a shadowed drift lip still glows. Full shadowing here is named as what makes shadowed snow flat and grey. Rock kills SSS strength. Ice does not, it lowers thickness instead.
- Direct specular, only if `NdotL > 0`: GGX distribution, Smith correlated visibility, Schlick Fresnel from `f0`, times `sunRadiance * NdotL * shadow`. No `INV_PI` on this term, standard for the D, Vis, F form where Vis carries the denominator.
- Ambient irradiance: `shIrradiance(N, shR) * ambientIntensity`, strongly blue by construction. Warm sun against cool shadow is the split that sells snow.
- Snow bounce: `bounceUp = clamp(-N.y * 0.5 + 0.5, 0, 1)`, adds up-facing SH irradiance times `ambientIntensity * 0.28 * bounceUp * albedo`. Without it troughs go too dark for 0.85 albedo. Down-facing and steep faces get the most bounce, flat up faces get none from this term because they already see sky.
- Ambient specular: reflect view, mip `sqrt(roughness) * 6.0` into `skyLUT` via `dirToLatLong`, roughness-aware Fresnel, times `ambientIntensity * mix(1.0, 2.6, iceAmount)`. Ice gets up to 2.6 times sky reflection. This is the blue term the berm roughness comment protects.
- Spell lights, if count above 0.5: `spellLighting(world, N, V, albedo, thickness, sssStrength * (1 - rockExposed), sssRadius, positions, colours, count)`. Same wrapped diffuse and transmission lobe as the sun, so lit water glows through a berm crest instead of only brightening the near face.
- Glints, if `glintIntensity > 0.001` and `rockExposed < 0.5`: `color += sunRadiance * snowGlints(world.xz, N, V, L, footprint, glintIntensity, glintGrazing) * shadow * (1 - iceAmount * 0.6) * 0.55`. Added last as radiance, not folded into the BRDF, because a glint is a crystal facet the shading normal does not represent. Ice suppresses glints by up to 60 percent. Rock above half exposure disables them outright, a hard gate that can pop at the boundary.

### 5.8 Occlusion applied last, aerial, debug

Occlusion, lines 507 to 512: `caveTint = mix(vec3f(1), vec3f(0.55, 0.72, 1.0), (1 - ao) * 0.95)`, then `color *= ao * caveTint`. Two rules, both about hue. One, it scales finished radiance including spell light, not ambient alone. Ambient holds the blue, sun is warm, attenuating one re-weights cool against warm and a trench floor turns brown, with AgX named in the comment. Two, darkening goes blue in proportion, same tint family as subsurface, because light in a snow hollow has scattered through snow which absorbs red. Tying tint to `1 - ao` rather than deform depth keeps the two from drifting apart.

Aerial perspective, lines 514 to 519: `applyAerial(color, cameraPos, world, -V, L, skyLUT, ..., sunRadiance, fogDensity, fogHeightFalloff, fogStart, aerialStrength)`. Applied after occlusion, before debug override. Debug views therefore show raw terms with no fog, except the cascade tint mode which mixes over the fogged colour.

Debug modes, `debugMode > 0.5`, lines 522 to 594. Exact mapping, including ordering quirks:

| Mode value | View |
| --- | --- |
| 0.5 to 1.5 | Deform channels: depth times 2.5, berm times 5.0, compression times 0.6 |
| 1.5 to 2.5 | Shading normal `N * 0.5 + 0.5` |
| 2.5 to 3.5 | `viewDist / 400` grey |
| 3.5 to 4.5 | Fallthrough else: fogged colour times 0.6 plus cascade membership tint 0.25 per split |
| 4.5 to 5.5 | Log footprint: green about 1 cm, yellow about 10 cm, red about 1 m |
| 5.5 to 6.5 | Fine-only normal, macro removed |
| 6.5 to 7.5 | Shadow term grey, red `(0.35, 0.06, 0.06)` where `NdotL <= 0` |
| 7.5 to 8.5 | Lambert `max(NdotL, 0)` alone |
| 8.5 to 9.5 | Shadow map delta: blue outside cascade, grey agree within 0.5 m, red occluder in front, green behind, magnitude over 12 m |
| Above 9.5 | Albedo alone, checked before the 8.5 branch |

Mode 4 has no explicit branch. It lands in the final else. Anyone adding a mode must respect that the above-9.5 albedo test sits before the above-8.5 delta test.

Reader notes: `worldOrigin`, `worldSize` and `screenSize` uniforms are declared at lines 77, 78 and 87 and never referenced in the fragment body. `shadowSoftness` and `shadowBias` are also unreferenced in the body, but the shadow lookup include is spliced after their declarations and is the likely consumer. Do not delete uniforms on body evidence alone. Check the includes first.

## 6. `lib/ridge.wgsl` teach-back, 268 lines

Far-field mountains raymarched on the skybox in world space. The header rejects the two cheap answers: a sky silhouette reads as a sticker, azimuth-gradient noise reads as corrugated cardboard, because ridge form comes from slopes facing toward and away from the sun and a 1D profile has no such slopes. A real 2D heightfield gives ridge occluding ridge, analytic normals against the low sun, cast shadow from a second short march, and per-pixel extinction over true distance. Confined to a narrow horizon band with an early-out above the tallest peak, a few percent of frame.

Distances are metres. Header says range sits 9 km to 45 km, beyond the 870 m clipmap. Code marches from 5.5 km. See mismatch list, section 8.

### 6.1 `ridgeCeiling(amp)`, lines 35 to 37

Returns `amp * 1.05`. Tallest possible peak. The march early-out depends on this being a true bound, so it is derived from amplitude. Bound holds if ridged noise stays within 0..1: raw peaks at 1, sharpened peaks at `0.55 + 0.45 = 1`, envelope factor at most 1, bowl at most 1, so height at most `amp`, ceiling gives 5 percent headroom. Noise range is in the noise library, outside this read. If a port swaps noise, re-prove this bound or the early-out will clip peaks.

### 6.2 `ridgeField(p, amp)`, lines 46 to 135

Returns `vec3f(height, dH/dx, dH/dz)` at world XZ, analytic gradient carried through every layer. Authored in kilometres: `q = p * 0.001`, `kq = 0.001` chains derivatives back to per-metre.

Bowl, lines 58 to 69. Range excluded from a 7 km disc on the origin, smoothstep ramp 7 km to 13 km: `bt = clamp((rad - 7000) / 6000, 0, 1)`, `bowl = bt * bt * (3 - 2bt)`. Early return zero when bowl is zero. Player confined to 620 m play radius inside it, so the field is empty where the march begins. Comment is blunt: without it a massif can start inside the near plane, rays begin inside rock, clamp to one distance, and draw flat-topped vertical slabs that looked like buildings. Bowl derivative `dbowl` uses smoothstep derivative `6bt(1-bt)/6000` along radial direction, zero outside the ramp.

Massif envelope, lines 71 to 83. Decides where a range exists at all, so the horizon gets massifs, gaps and low saddles instead of an unbroken row of triangles. `massif = fbmd(q * 0.10 + vec2f(11.3, 4.7), 2, 2.13, 0.52)`, nominal 10 km scale, 2 octaves. `t = clamp((massif.x + 0.34) / 0.70, 0, 1)`, `env` is smoothstep of `t`. Envelope derivative chains massif slope through smoothstep. Flag: derivative divides by 0.62 while `t` divides by 0.70. Section 8.

Domain warp, lines 85 to 98. `w1` and `w2` are `noised` at `q * 0.26` with offsets `(2.7, 8.1)` and `(19.4, 3.6)`, warp `qw = q + vec2f(w1.x, w2.x) * 1.35` km. Called the single largest difference between ridged noise and mountains. Unwarped crests run straight and parallel off the lattice. Warped ridgelines curve, fork and run out into spurs. Gradient ignores the warp Jacobian, so normals rotate slightly against the true surface. Accepted because matte shading at 10 to 45 km cannot resolve it and the chain rule through two more fields costs more than the error.

Peaks, lines 100 to 119. Two ridged stacks on warped domain:

| Stack | Call | Weight |
| --- | --- | ---: |
| Main | `ridgedd(qw * 0.30, 4, 2.09, 0.50)` | 0.78 |
| Fine | `ridgedd(qw * 1.05 + vec2f(31.0, 17.0), 3, 2.11, 0.50)` | 0.22 |

Four octaves, not three. At three the lowest octave dominates and the range reads as smooth meringue with no crest line, and a mountain without a crest line has no scale. Second stack at incommensurate scale and different phase stops every peak sharing one profile. `raw = r.x * 0.78 + s.x * 0.22`, derivative weighted by `0.78 * 0.30 * kq` and `0.22 * 1.05 * kq` respectively. Crest sharpening: `peaks = raw^3 * 0.55 + raw * 0.45`, derivative factor `3 * raw^2 * 0.55 + 0.45`, chain-ruled. Ridged noise squares its ridge term and rounds the top, right for sastrugi, wrong bias for mountains. Cubic sharpens crests and widens valleys.

Envelope floor, lines 121 to 135. `e = 0.06 + 0.94 * env`, `h = peaks * e`, full derivative `dh = dpeaks * e + peaks * denv * 0.94`, then height and gradient scaled by bowl and amp: `vec3f(h * bowl * amp, (dh * bowl + h * dbowl) * amp)`. Floor 0.06 gives low foothills in gaps instead of cut-out nothing. Comment records the failure at 0.22: a continuous roughly 400 m barrier at the near edge, every horizon ray hits it immediately, flat-topped wall around the field, no depth. Gaps must genuinely open or rays never reach massifs behind.

### 6.3 `ridgeDrop(d)`, lines 137 to 142

Earth curvature drop `d * d / 12742000`, metres. Values: 2.4 m at 5.5 km, 6.4 m at 9 km, 49 m at 25 km, 159 m at 45 km. Comment rounds 25 km to 50 m. Sinks far massif feet below the horizon so near ones stand in front.

### 6.4 `ridgeMarch(camPos, dir, amp)`, lines 144 to 242

Returns `RidgeHit` with hit flag, horizontal distance, surface world Y, normal, world XZ. Default miss is hit false, normal up.

- Horizontal length `hl = length(dir.xz)`, bail under `1e-4`. Step direction `dir.xz / hl`, slope `dir.y / hl` in metres rise per metre ground. All marching is in horizontal distance, not ray length. Hit dist is horizontal metres. A consumer doing extinction must know which distance it holds.
- Constants: `D_NEAR = 5500`, `D_FAR = 45000`, `STEPS = 18`. Near distance set by angular size: 1.8 km peak at 9 km subtends about 11 degrees, at 3.8 km about 26 and fills the sky. Note the example uses 9 km while code starts at 5.5 km, where bowl is still zero at the origin-centred radius, so first real rock is further out.
- Ceiling early-out: if `camPos.y + slope * D_NEAR > ceiling` and slope is non-negative, miss. This is the branch most of the sky takes.
- Geometric steps: `growth = pow(D_FAR / D_NEAR, 1 / STEPS)`, about 1.12386, about 12.4 percent per step. Right distribution for features subtending constant angle. Sample distances run 5500, 6181, 6947, 7807, 8774, 9861, 11083, 12455, 13998, 15732, 17681, 19871, 22332, 25098, 28207, 31701, 35627, 40040 m. Loop runs `i = 1` to 17 after priming at `D_NEAR`, so 18 samples total and the last sample is about 40.0 km, never 45 km. `D_FAR` sets growth only.
- Priming: `prevGap` is a real sample at `D_NEAR`, ray height minus field height plus drop. Comment records the bug it fixes: a made-up initial gap of 1.0 made first-step interpolation land nowhere in particular and drew vertical striping down the range. If `prevGap < 0`, ray started inside the near face, legitimate hit at `D_NEAR` with normal from field gradient.
- Crossing: gap below zero triggers linear interpolation `t = prevGap / (prevGap - gap)`, clamped 0..1, distance mixed between previous and current sample. Accepting the step end would quantise silhouettes into terraces, since a step is hundreds of metres wide. Then re-sample field at the interpolated position for height and normal `normalize(vec3f(-f.y, 1, -f.z))`. Height subtracts `ridgeDrop(dist)`. Normal does not include drop gradient. Drop slope at 25 km is about 0.004, negligible.
- Climb-out: if ray height above ceiling and still climbing, miss. Rays passing over the range stop paying for the march.
- No hit after the loop returns the default miss. Thin peaks between samples can be stepped over, especially far out where steps exceed 3 km. The field scales, massif 10 km, main ridged nominal 3.3 km, make that unlikely to read. It is still a sampling limit, not an exact intersection.

### 6.5 `ridgeShadow(pos, height, sunDir, amp)`, lines 244 to 268

Binary sun visibility, 0 or 1, marched toward the sun. Bail to lit, 1.0, when sun is near vertical in XZ, `hl < 1e-3`, or sun below horizon, `sunDir.y <= 0`. Four samples at horizontal distances 420, 1092, 2839.2 and 7381.92 m, growth 2.6. If field height at a sample exceeds `height + slope * d`, shadowed. Hard edge on purpose: soft penumbra at 20 km is a fraction of a pixel, and the term exists for large-scale flank shading.

Reader notes: no curvature drop in the shadow march, while the `height` passed in from `ridgeMarch` already has drop subtracted. At long range that mismatch is tens of metres against kilometre-scale slopes. Occluders closer than 420 m, between the four samples, or beyond 7.38 km are invisible to this term. Self-shadowing within one massif flank closer than 420 m is carried by the normal term alone.

## 7. Load-bearing values, quick table

Change these and the surface changes identity or breaks an invariant. Values are copied from the files read.

### Terrain definition

| Value | Where | What it controls |
| --- | --- | --- |
| Broad `windMat(w, 2.1, 1.0, 58.0)`, 5 octaves, 15.5 | terrain 41 to 43 | Dune wavelength, transverse crests, main relief |
| Swell `windMat(w, 1.35, 1.0, 210.0)`, 3 octaves, 26.0 | terrain 47 to 49 | Long horizon roll |
| Medium `windMat(w, 1.55, 1.0, 13.5)`, shear `broad.x * 2.4`, 2.9, shelter `clamp(0.5 - broad.x * 0.75, 0.15, 1.0)` | terrain 54 to 62 | Lee steepening, drift pooling in troughs |
| Rock cell 165, keep 0.34, radius 7 to 18, height 3.5 to 9.5, mask `dome^2` | terrain 82 to 110 | Outcrop sparsity and scale |
| Veer `noise2(p * 0.0083) * 0.42`, stretch 2.3 to 4.7 at 0.0126 | terrain 141 to 143 | Anti-corduroy patch breakup |
| Sastrugi 2.3 m, amp 0.125, centre -0.35, scour 0.45 to 1.0 at 0.021 | terrain 160 to 166 | Crest form and proud height |
| Ripples 0.42 m, amp 0.024, half veer | terrain 175 to 179 | Sheltered flat corrugation |
| Grain 0.115 m, amp 0.0075 | terrain 184 to 188 | Normal life under camera |
| Fine fades 0.35 to 1.6, 0.06 to 0.3, 0.016 to 0.08 footprint | terrain 212, 227, 237 | Moire control per layer |

### Vertex displacement

| Value | Where | What it controls |
| --- | --- | --- |
| `lodCenter` equals character | snow vertex 15 to 27 | Carved snow holds still under orbit |
| Fine gate spacing below 0.42, fade 0.16 to 0.42 | snow vertex 79 to 82 | Sastrugi silhouette near player |
| Deform gate spacing below 1.0, fade 0.5 to 1.0, spacing passed as filter | snow vertex 103 to 110 | Trail displacement range, mirrored in depth pass |

### Fragment material and light

| Value | Where | What it controls |
| --- | --- | --- |
| Slope sum order: aux, fine, deform, then detail RNM last | snow fragment 204 to 312 | Landform survives detail |
| `footprint` pair length, `footprintMin` narrow axis | snow fragment 189, 202 | Every fade threshold, trail stability under tilt |
| Deform step `max(deformTexel * 2, footprintMin * 1.4)` | snow fragment 245 | Trail normal low-pass with distance |
| `geoN` captured before detail | snow fragment 278 | Shadow bias describes depth surface |
| Detail scales 7.5, 1.7, 0.31, weights 1, 0.85, 0.6 | snow fragment 287 to 300 | Grain hierarchy |
| Base albedo `(0.855, 0.885, 0.945)`, roughness 0.62, f0 0.028 | snow fragment 320 to 322 | Snow identity, blue bias, no clipping |
| Wrap 0.62 loose to 0.15 compressed or rock | snow fragment 414 | Soft terminator |
| SSS shadow floor 0.42 | snow fragment 424 | Shadowed drifts still glow |
| Bounce 0.28 | snow fragment 447 to 448 | Troughs not too dark |
| Sky reflection ice multiplier to 2.6, mip `sqrt(roughness) * 6` | snow fragment 454 to 458 | Ice read, blue ambient specular |
| Glint factor 0.55, ice suppression 0.6, rock gate 0.5 | snow fragment 493 to 501 | Crystal sparkle |
| AO on finished radiance, cave tint `(0.55, 0.72, 1.0)` at `(1 - ao) * 0.95` | snow fragment 511 to 512 | Trench stays blue, never brown |

### Ridge

| Value | Where | What it controls |
| --- | --- | --- |
| Ceiling `amp * 1.05` | ridge 35 to 37 | Early-out correctness bound |
| Bowl empty to 7 km, full at 13 km | ridge 60 to 63 | March never starts inside rock |
| Massif `q * 0.10`, `t = clamp((x + 0.34) / 0.70)` | ridge 72 to 75 | Where range exists, gaps and saddles |
| Warp 0.26 scale, strength 1.35 km | ridge 96 to 98 | Curved, forking ridgelines |
| Ridged stacks 0.30 weight 0.78, 1.05 weight 0.22, cubic sharpen 0.55 and 0.45 | ridge 104 to 118 | Crest line and peak variety |
| Envelope floor 0.06 | ridge 128 | Foothills in gaps without a wall |
| Drop `d^2 / 12742000` | ridge 140 to 142 | Far feet sink below horizon |
| March 5500 to 45000, 18 steps, growth about 1.12386 | ridge 176 to 186 | Sample distribution, last sample about 40 km |
| Shadow 4 steps from 420 m, growth 2.6, binary | ridge 261 to 266 | Flank self-shadowing |

## 8. Mismatches, smells and open questions

Flagged from the code as read. None of these were fixed. This note is read-only apart from itself.

1. Ridge envelope derivative denominator. `t` divides by 0.70 at line 74. `denv` divides by 0.62 at line 79. Derivative is therefore about 13 percent too large, ratio 0.70 over 0.62 equals 1.129, wherever the envelope is mid-ramp. Normals on massif flanks tilt slightly too far. Small at range, still a plain inconsistency. One of the two numbers is stale.
2. Ridge range comment versus code. Header says range sits 9 km to 45 km. `D_NEAR` is 5500 m and the angular-size example argues from 9 km. Bowl keeps field zero inside 7 km from origin, ramping to full at 13 km, so visible rock usually starts beyond 7 km regardless. Comment and constant describe different near edges. A porter copying 5.5 km without the bowl gets the building slabs the bowl comment warns about.
3. `terrainMacroD` comment says analytic. Code is central difference, `e = 0.35`. No shader caller found in a `src` search. Either dead reference code or a CPU-side diff tool expects it.
4. Height bake header says single-channel. Code writes height, rock mask, zero, one. Snow fragment reads rock mask from aux, not from here. Consumer of height G is not visible in the five files.
5. Rock ignores `heightAmp`. Dunes scale, outcrops do not. Intent not commented.
6. Dead-looking declarations. `macroAmp` in snow vertex, `vSpacing` read nowhere in fragment body, `worldOrigin`, `worldSize`, `screenSize` in fragment body. Includes may consume some. Verify against include files before removal.
7. Footprint definition is pair length, about 1.41 times axis length when axes match. Correct as tuned, dangerous if a porter normalises it to max and keeps the thresholds.
8. Shadow gate `NdotL > -0.35` leaves `shadow = 1` on back faces, and SSS plus glints consume that value. Probably intended, since wrapped diffuse and transmission still act past the terminator. Worth a visual check on a back-lit drift lip before copying.
9. Glint rock gate is hard at `rockExposed < 0.5`. A slope crossing half exposure toggles glints per pixel. Detail normal noise on `N` feeds `rockExposed`, so the boundary can sparkle. No fade.
10. Ridge shadow ignores curvature drop and samples only 420 m to 7.38 km. Near self-shadowing and far occluders are absent by design. Binary result can alias on a crest line, accepted in comment as sub-pixel.
11. Ridge march last sample is about 40.0 km, not 45 km, and thin far peaks can fall between geometric steps. Silhouette interpolation fixes crossing position, not missed peaks.
12. Fine layer duplication. `terrainFine` and `terrainFineFiltered` must stay value-identical. Nothing enforces it. This is the easiest silent divergence in a port, especially if one twin gets tuned for sand and the other does not.
13. Aux texture contract is assumed, not defined here. `aux.xy` gradient, `aux.z` rock mask, `aux.w` exposure, sampled at level 0 with no mip. If aux resolution or gradient scale changes, macro normals change with no code change in these files.
14. External values unknown from this read: wind angle, height amp, sastrugi amp, detail strength, glint intensity and grazing, SSS strength and radius, fog and aerial set, ambient intensity, deform size, texel and depth scale, cascade set, ridge amp, sun direction and radiance, SH coefficients. The look cannot be reproduced from these five files alone. Constants above are the in-shader half only.

## 9. What transfers to sand, reader judgement

Mechanisms that are surface-agnostic and worth carrying: wind-anisotropic layers with transverse broad form and parallel fine streaks, local veer and stretch to kill corduroy, shelter and shear couplings between scales, bake macro for CPU agreement, character-centred clipmap, spacing gates for displacement, footprint fades as the anti-moire filter, narrow-axis footprint for carved trails, slope-first normal assembly with detail last, widening difference step for deform gradient, `geoN` for shadow bias, bowl plus geometric raymarch plus binary sun march for far ranges, debug views that isolate one term at a time.

Values that are snow identity and should not copy blind: blue albedo band and its protection rules, wrap 0.62, SSS with 0.42 shadow floor, cave tint, glints, ice and compression state colours, sastrugi centre -0.35 and proud height. Sand needs its own answers there, argued the same way these comments argue: name the failure the value prevents, or the value is decoration.

The comments are the real spec. Almost every constant above sits next to the artefact it fixed: buildings on the horizon, vertical striping, brown trench, woven corduroy, poured icing, trail changing shape under orbit. A port that copies numbers without those failure stories will re-earn each bug in order.
