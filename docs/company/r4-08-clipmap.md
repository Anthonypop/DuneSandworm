# Employee 8: Clipmap Terrain, Round 4 Map

Scope from COMPANY.md: inspect line by line, own no structural diff, gate is the step 2 screenshot, revert point is 25e6800. Palette work for terrain colour sits with employee 9. This report proposes no code change.

Files read line by line:

- `src/terrain/clipmapMesh.js` (135 lines)
- `src/terrain/terrain.js` (391 lines)
- `src/shaders/snow.vertex.wgsl` (121 lines)
- `src/shaders/lib/clipmap.wgsl` (107 lines, included as `snowClipmap`)

Cross-check only, for the parity invariant in section 5: the displacement gates in `src/shaders/terrainDepth.vertex.wgsl` and `src/shaders/terrainPrepass.vertex.wgsl` match `snow.vertex.wgsl` line for line at the gate thresholds.

## 1. Mesh map: clipmapMesh.js

The mesh is one static Babylon mesh, built once in `buildClipmapMesh(scene)`, with one vertex buffer, one index buffer, and one draw call. Vertices store addressing only. World position is computed in the vertex shader every frame, so the terrain follows the player with zero CPU rebuild and zero re-upload.

Constants (lines 24 to 34):

- `GRID_N = 160` quads per side per ring. The comment requires divisibility by 4.
- `LEVELS = 8` rings.
- `BASE_SPACING = 0.085` metres, the vertex spacing of ring 0.
- `HOLE_SHRINK = 3` cells, private to the file.
- `HALF = 80`, derived from `GRID_N / 2`.

Derived ring table. Spacing doubles per level, half-extent is `80 * spacing`, and snap is `2 * spacing` (section 2):

| Level | Spacing (m) | Half-extent (m) | Snap step (m) |
|---|---|---|---|
| 0 | 0.085 | 6.8 | 0.17 |
| 1 | 0.17 | 13.6 | 0.34 |
| 2 | 0.34 | 27.2 | 0.68 |
| 3 | 0.68 | 54.4 | 1.36 |
| 4 | 1.36 | 108.8 | 2.72 |
| 5 | 2.72 | 217.6 | 5.44 |
| 6 | 5.44 | 435.2 | 10.88 |
| 7 | 10.88 | 870.4 | 21.76 |

Vertex emission (lines 57 to 72): every level emits the full 161 by 161 lattice, so 25,921 vertices per level and 207,368 total. Each vertex packs `(gridI, ringLevel, gridJ)` into the `position` attribute, with grid coordinates in [-80, 80]. Annulus shape comes only from index selection. Interior vertices of rings 1 to 7 stay unreferenced, cost 12 bytes each, and never get shaded.

Index emission (lines 74 to 104): ring 0 is a solid square of 25,600 quads. Rings 1 to 7 skip quads whose four corners all sit within `holeHalf = 37` cells of the centre, which removes 74 by 74 = 5,476 quads per ring and leaves 20,124 quads per annulus. Totals: 166,468 quads, 332,936 triangles, 998,808 indices in a `Uint32Array` sized exactly up front (lines 46 to 52). The final buffer takes a subarray only if the count fell short, which the arithmetic says it does not.

Hole geometry, derived: the hole edge of ring L+1 sits at 37 cells of ring L+1 spacing, equal to 74 cells of ring L spacing. Ring L reaches 80 of its own cells. Consecutive rings therefore overlap across a nominal 6-cell band of the inner ring, before snap drift. That overlap is the gap insurance described in the file header.

Winding and diagonal (lines 88 to 103): triangle order suits Babylon left-handed clockwise front faces, so an upward heightfield faces the camera from above. The quad diagonal alternates with `(i + j) & 1` to break up corduroy shading seams.

Mesh flags (lines 106 to 130): `alwaysSelectAsActiveMesh`, `isPickable = false`, frozen world matrix, and `doNotSyncBoundingInfo`. Culling and bounding data would describe the packed addressing values, so both stay off. Metadata records triangle and vertex counts.

Exports (lines 132 to 135): `INNER_EXTENT = 6.8` m, `OUTER_EXTENT = 870.4` m, `GRID_HALF_N = 80`. `terrain.js` imports `BASE_SPACING`, `GRID_HALF_N`, and `OUTER_EXTENT`. A grep of `src` shows `INNER_EXTENT` has no current consumer and `OUTER_EXTENT` is imported in `terrain.js` with no use in that file. Both stay untouched in this round.

## 2. Placement map: lib/clipmap.wgsl

Three pieces: a height fetch, a UV conversion, and vertex placement.

`sampleHeightBicubic` (lines 25 to 51): bicubic B-spline height sampling through four bilinear taps at mip level 0 via `textureSampleLevel`. B-spline weights come from the fractional texel position, tap offsets fold the outer weights into the sample positions, and two mixes combine the four taps. The header gives the reason: plain bilinear leaves diamond creases per texel, and the approximating B-spline also low-passes the bake slightly. It reads the red channel only.

`worldToHeightUV` (lines 54 to 56): `(p - origin) / size`. No clamping or wrapping logic lives here, so behaviour outside the heightfield extent depends on texture sampler state set by the heightfield owner (employee 7).

`placeClipmapVertex(grid, level, camXZ, baseSpacing, gridHalfN)` (lines 70 to 107) returns `worldXZ`, effective `spacing`, and `morph`:

1. `spacing = baseSpacing * exp2(level)`.
2. Ring origin snaps to `floor(camXZ / snap) * snap` with `snap = 2 * spacing`. The 2x factor keeps lattice parity stable, so morph targets hold still between frames and the surface avoids swimming and shimmer.
3. `local = grid * spacing`.
4. Morph factor from Chebyshev distance, matching the square rings: `cheb = max(abs(local.x), abs(local.y)) / extent`, then `morph = clamp((cheb - 0.70) / 0.16, 0, 1)`. Morph runs across the outer band from 70 percent to 86 percent of ring extent, completing at 68.8 inner cells, inside the overlap band that starts at 74 inner cells (section 1). By the overlap, inner vertices sit fully on the coarser lattice.
5. Coarse target is every second vertex: `coarseGrid = floor(grid * 0.5) * 2`, then `local = mix(local, coarseLocal, morph)`. This is the CDLOD morph. It removes T-junctions and hides ring re-snap pops.
6. Outputs: `worldXZ = origin + local`, `spacing = spacing * (1 + morph)` so downstream fades and filters see post-morph sample spacing, plus raw `morph`.

Each ring snaps independently, so origins drift relative to each other as the centre moves. Overlap plus completed morph keeps the shared band describing one identical surface.

## 3. Displacement map: snow.vertex.wgsl

Includes (lines 1 to 4): `snowNoise`, `snowTerrain`, `snowDeform`, `snowClipmap`. The single attribute is `position`, carrying the packed addressing from section 1.

Uniforms that matter here: `viewProjection`, `cameraPos`, `lodCenter`, `baseSpacing`, `gridHalfN`, `worldOrigin`, `worldSize`, `heightRes`, `windAngle`, `macroAmp`, `sastrugiAmp`, `deformCenter`, `deformSize`, `deformDepthScale`, plus samplers `heightTex`, `auxTex`, `deformTex`.

`lodCenter` carries the long comment at lines 13 to 26 and it is the key design choice. Rings centre on the character, supplied as `focus` from `terrain.js`. Ring 0 half-extent is 6.8 m and the camera arm sits 3 to 11 m behind the character, so camera-centring put the ground under the player on the ring 0/1 boundary and orbiting re-sampled the trail between 0.085 m and 0.17 m spacing. Character-centring makes placement a function of world position and player position only. Cost accepted in the comment: ground under a fully zoomed-out camera sits one ring coarser.

`main` (lines 54 to 121) runs in a fixed order:

1. Unpack `grid` from `position.xz` and `level` from `position.y`, call `placeClipmapVertex` with `lodCenter`, `baseSpacing`, `gridHalfN`.
2. Convert `worldXZ` to height UV.
3. Macro height: `h = sampleHeightBicubic(heightTex, ..., heightRes)`. Always applied, every ring.
4. Fine height (lines 77 to 82): exposure comes from `auxTex` alpha. Gate `cv.spacing < 0.42`, fade `1 - smoothstep(0.16, 0.42, cv.spacing)`, contribution `terrainFine(worldXZ, windAngle, exposure, sastrugiAmp).x * fade`. Sastrugi wavelength is about 2 m at plus or minus 12 cm per the comment at line 93, so past roughly 0.42 m spacing it falls under triangle size and the fragment shader carries it in the normal instead.
5. Deformation (lines 104 to 113): gate `cv.spacing < 1.0`, fade `1 - smoothstep(0.5, 1.0, cv.spacing)`, contribution `deformHeight(deformTex, ..., deformCenter, deformSize, deformDepthScale, cv.spacing) * dfade`. Real geometric displacement, so trench walls and berms hold a silhouette. `deformHeight` band-limits using `cv.spacing`, which keeps the groove smooth as a ring boundary sweeps across it. The comment at lines 101 to 103 requires this gate and filter argument to mirror `terrainDepth.vertex.wgsl` exactly.
6. Assemble `world = vec3f(worldXZ.x, h, worldXZ.y)`, write varyings `vWorld`, `vHeightUV`, `vViewDist` (distance to `cameraPos`, the one camera-dependent value in the shader), `vSpacing`, and clip position from `viewProjection`.

Which rings displace what, derived from post-morph spacing `spacing * (1 + morph)`:

- Fine layer: ring 0 spans 0.085 to 0.17 m effective, ring 1 spans 0.17 to 0.34 m, ring 2 starts at 0.34 m and crosses the 0.42 m gate inside its morph band. Rings 3 and up get no fine displacement.
- Deformation: rings 0 to 2 sit mostly inside the full-strength zone, ring 3 spans 0.68 to 1.36 m effective and crosses both the 0.5 to 1.0 fade and the 1.0 gate. Rings 4 and up get no deformation displacement.

Observation, no action: `macroAmp` is declared at line 35 and set every frame in `terrain.js`, with no use inside this vertex file. Leave it. Removing a uniform touches material setup and shader together, which counts as structural for this employee.

## 4. Ownership and wiring map: terrain.js

The `Terrain` class owns the heightfield, the deformation field, the detail texture, the clipmap mesh, the beauty material, the prepass material, and one depth material per shadow cascade. Per frame it uploads uniforms only. Module-level temporaries `_splits`, `_lod`, `_screen` (lines 32 to 34) keep `update` allocation-free.

Constructor (lines 58 to 96): builds `Heightfield`, `DeformationField`, a 1024 by 1024 procedural `detailTex` with mipmaps, trilinear sampling, wrap on both axes, and `refreshRate = 0` for bake-once behaviour. Then `buildClipmapMesh(scene)`, the snow material, shadow caster registration with a per-cascade depth material factory, and initial deform texture binding.

Materials:

- `_makeSnowMaterial` (lines 98 to 131): vertex and fragment both named `snow`, attribute list `["position"]` only, a long uniform list covering clipmap, heightfield, wind, sun, cascades, detail, glint, subsurface, fog, deformation, debug, screen, and spell lights. Samplers: `heightTex`, `auxTex`, `detailTex`, `skyLUT`, `cascade0` to `cascade2`, `deformTex`. `backFaceCulling = true`. Textures bound once here, except `deformTex`, which rebinds on ping-pong flips.
- `makePrepassMaterial` (lines 142 to 167): vertex `terrainPrepass`, fragment `prepass`, clipmap plus displacement uniforms only, `backFaceCulling = false`. It takes `viewProjection` from the active camera, including temporal jitter, per the comment.
- `_makeDepthMaterial(cascade)` (lines 169 to 193): vertex and fragment `terrainDepth`, `lightViewProjection` in place of `viewProjection`, define `SNOW_CASCADE <n>` forcing a distinct effect per cascade, `backFaceCulling = false`. One material per cascade avoids mid-frame uniform buffer swapping.

`build()` (lines 195 to 211): sets detail bake uniforms (`resolution`, `grainScale = 0.013`), bakes detail, bakes the heightfield, then hands shadow height bounds to the shadow system as `minHeight - 4` to `maxHeight + 6`.

`warmUp()` (lines 217 to 231): compiles every terrain pipeline behind the loading screen. Order matters. `deform.warmUp()` runs first and the deform texture rebinds, because a first snow compile reading uninitialised deformation VRAM could put NaN into a vertex position. Then snow, prepass, and each depth material compile via `whenReady`.

`setDeformTexture(tex)` (lines 238 to 247): points beauty, depth, and prepass materials at one deformation target. Called once per ping-pong flip, so all pipelines read the same frame state.

`update(cameraPos, focus, dt)` (lines 261 to 372), in order:

1. Deformation simulates first, then binds if the target flipped, so marks land in the frame they were made (lines 271 to 278).
2. `_lod` takes `focus.x, focus.z`. Rings follow the player. No snapping on the CPU, since `placeClipmapVertex` snaps per ring.
3. Beauty uniforms: camera, lod centre, `baseSpacing`, `gridHalfN`, heightfield origin and size, `heightRes` as the literal 4096, wind angle from settings degrees, macro and sastrugi amplitudes, sun, spherical harmonics, cascade matrices, splits, params, shadow texel, softness 1.8, bias 0.022 m, detail, glint, subsurface, fog, ambient, deformation centre, size, texel, depth scale, debug mode mapped through `DEBUG_MODES`, screen size, wireframe flag.
4. Prepass uniforms: the clipmap and displacement subset, identical values.
5. Depth uniforms per cascade: the same subset again, identical values. The comment at lines 353 to 355 states the reason plainly. Divergent clipmap parameters would place depth vertices away from beauty vertices.

`heightAt` and `normalAt` (lines 375 to 382) pass through to the heightfield. CPU queries therefore see macro height only, with fine detail and deformation excluded. Any gameplay grounding that needs trench depth must account for that gap elsewhere.

`dispose()` (lines 384 to 390): disposes mesh, beauty material, detail texture, deformation, and heightfield. Prepass and depth materials have no dispose call here. Observation only, no diff owned.

## 5. Invariants

Breaking any line below risks cracks, swimming, shadow acne, or a black frame. Step 2 palette work must leave every one intact.

1. Packing contract: `position` holds `(gridI, ringLevel, gridJ)` and stays the only vertex attribute in all three terrain materials. Any extra attribute needs mesh, material, and shader changes together.
2. Constants move together: `GRID_N` divisible by 4, `LEVELS`, and `BASE_SPACING` feed mesh size, `GRID_HALF_N`, extents, and the `baseSpacing` and `gridHalfN` uniforms. Changing one in isolation desyncs CPU geometry from GPU placement.
3. Static mesh discipline: one build, no per-frame geometry work, culling and picking off, world matrix frozen, bounding sync off. The packed values are addressing, so engine spatial logic must stay out.
4. Overlap plus morph: `HOLE_SHRINK = 3` gives the 6-cell nominal overlap, and morph completes at Chebyshev 0.86, before the overlap band starts. Shrinking overlap or pushing morph completion later opens gaps or T-junctions when ring origins drift.
5. Snap parity: origin snap stays at `2 * spacing` with `floor`. A 1x snap flips morph targets between frames and the surface shimmers.
6. Centre on the player: `lodCenter` always receives `focus`, never `cameraPos`. Camera motion must stay unable to move terrain vertices. `cameraPos` feeds view distance and lighting only.
7. Effective spacing drives fades: displacement gates read post-morph `cv.spacing`. Feeding nominal ring spacing instead reintroduces aliasing in the morph band and faceting where a ring boundary crosses a trench.
8. Displacement order and gates: macro, then fine under 0.42 m with the 0.16 to 0.42 fade, then deformation under 1.0 m with the 0.5 to 1.0 fade. Beauty, depth, and prepass shaders keep identical gates, fades, and `deformHeight` arguments, sharing placement through the `snowClipmap` include. Divergence makes the terrain shadow against a surface it never draws.
9. Uniform parity per frame: beauty, prepass, and every depth material receive identical `lodCenter`, `baseSpacing`, `gridHalfN`, `worldOrigin`, `worldSize`, `heightRes`, `windAngle`, `sastrugiAmp`, `deformCenter`, `deformSize`, and `deformDepthScale` in `update`. The literal `heightRes = 4096` appears three times and must keep matching the heightfield bake resolution owned by employee 7.
10. Deform ordering: simulate, then bind on flip, then render. Binding the previous target puts every mark one frame late. All materials always share one deform texture through `setDeformTexture`.
11. Warm-up ordering: deformation warms up and rebinds before the snow material compiles, keeping uninitialised VRAM and possible NaN heights out of vertex positions.
12. Winding and culling: alternating diagonal and current triangle order stay paired with `backFaceCulling = true` on the beauty material. Depth and prepass keep culling off, since shadow and depth views can see the surface from below-horizon angles.
13. Height fetch: bicubic B-spline at mip level 0, red channel. A switch to bilinear or mip sampling changes macro surface shape everywhere at once and counts as structural.
14. CPU height queries stay macro-only through `heightfield.heightAt`. Callers must never assume trench or sastrugi depth appears in that result.

## 6. Diff owned

None. COMPANY.md assigns employee 8 no structural diff, with the step 2 screenshot as gate and 25e6800 as revert point. Sand colour lives in the fragment path owned by employee 9. Values that would change terrain shape or reach, such as `BASE_SPACING`, `LEVELS`, `GRID_N`, `HOLE_SHRINK`, morph band edges, displacement gates, and settings amplitudes, stay frozen until a later step assigns them with a screenshot gate of their own.
