# R5-01 Terrain teach-back (Employee 1)

Sources read line by line: pristine `snowflow-reference` terrain files
(`heightfield.js` 247 lines, `clipmapMesh.js` 135, `terrain.js` 391,
`heightBake` 32, `auxBake` 61, `detailBake` 94, `lib/ridge.wgsl` 268,
`lib/clipmap.wgsl` 107), prior map `01-terrain.md`, debug `r3-02`, plus
`03-deformation.md` for the cross-check pair. Broken tree means
`~/workspace/DuneSandworm-broken`, diffed against pristine below.

## How terrain works

One static mesh, one draw call, zero per-frame CPU geometry work. The mesh
carries no positions. Each vertex stores `(gridI, ringLevel, gridJ)` in the
position attribute, and the vertex shader (`lib/clipmap.wgsl`,
`placeClipmapVertex`) turns that into a world XZ every frame from
`lodCenter`, which `terrain.js` sets to the player focus. Height comes from
a baked texture, sampled bicubically in the vertex shader. Fine surface
detail (sastrugi ripples, grain) is analytic in the fragment stage via
`lib/terrain.wgsl`, plus a tiled detail normal map. The far horizon is a
separate raymarch on the skybox (`lib/ridge.wgsl`); it shares no geometry
with the clipmap and sits at 5.5 to 45 km, far beyond the 870 m clipmap
edge, so the two can never intersect.

Three materials draw the same clipmap with the same placement code through
shared includes: beauty (`snow`), camera depth prepass (`terrainPrepass`),
and one shadow depth material per cascade (`terrainDepth`, forced distinct
by a `SNOW_CASCADE n` define so each holds its own light matrix). Beauty
uses back-face culling; prepass and depth disable it. If the three ever
disagree on placement parameters, terrain shadows acne against itself and
the prepass depth stops matching the beauty surface.

## Data flow

Load, in `Terrain.build()` then `warmUp()`, all behind the loading screen:

1. `detailBake` renders once into `detailTex` (uniforms `resolution`,
   `grainScale`).
2. `heightBake` renders once into `heightTex`: world XZ from
   `worldOrigin + vUV * worldSize`, height from `terrainMacro` plus
   `rockField` displacement, rock mask in G.
3. `auxBake` renders once into `auxTex`, differentiating the baked
   `heightTex` (central difference for slope XY, wide-stencil Laplacian
   for exposure, rock mask copied to B). Order matters: aux reads the
   height bake, so it runs after it.
4. CPU readback of `heightTex`, downsampled 2x2 box to a 2048 squared
   `Float32Array` mirror. `heightAt` reconstructs with the same cubic
   B-spline weights the vertex shader uses, so grounding matches the drawn
   surface by construction. Measured `minHeight`/`maxHeight` feed
   `shadows.setHeightBounds(min - 4, max + 6)`.
5. `warmUp()` clears the deformation targets first (uninitialised VRAM read
   as height can put NaN in a vertex), then forces compile of beauty,
   prepass and depth materials. `whenReady` rejects after 25 s, which is
   how a WGSL compile error presents: loading stalls or aborts.

Per frame, `Terrain.update(cameraPos, focus, dt)` does three things:
steps the deformation sim and rebinds `deformTex` on all four materials if
the ping-pong flipped; pushes uniforms to the beauty material (camera,
`lodCenter` = player focus, wind, sun, SH, cascades, fog, detail, glint,
SSS, deform window); then pushes the identical clipmap subset to prepass
and depth materials. Nothing allocates, nothing re-uploads geometry.

## Load-bearing values and formats

| Item | Value | Why it is load-bearing |
| --- | --- | --- |
| `WORLD_SIZE` / `HEIGHT_RES` | 2048 m / 4096, 0.5 m per texel | Origin is (-1024, -1024). Every UV conversion divides by these. |
| `heightTex` format | RG float, bilinear, clamp, no mips, `refreshRate 0` | R height in metres, G rock mask. Header comment in pristine says R32F; the code is RG. Four channels would waste 134 MB. |
| `AUX_RES` / `auxTex` | 2048, RGBA half float, clamp, no mips | RG slope in m/m, B rock mask, A exposure 0..1. Half float is enough for slope; height needs full float. |
| `detailTex` | 1024, RGBA8, trilinear, wrap, mips on | RG normal XY, B cavity, A height. Wrap plus exact tiling periods (26/61/137 cells) make it seamless. |
| CPU mirror | 2048 squared, 1 m spacing, 2x2 box average | Point sampling shifts the sample a quarter texel and sinks the character on steep faces. Readback stride is derived from array length because backends widen channels differently; assuming stride shears the grounding field silently. |
| `PLAY_RADIUS` | 620 m | Keeps the player inside the field with margin for far rings, and inside the ridge bowl exclusion (7 km disc). |
| `GRID_N` / `LEVELS` / `BASE_SPACING` | 160 / 8 / 0.085 m | Must stay divisible by 4. Inner extent 6.8 m, outer extent 870.4 m. Spacing doubles per ring: 0.085 m to 10.88 m. |
| `HOLE_SHRINK` | 3 cells | Each annulus hole is cut smaller than the ring inside it, guaranteeing overlap. Overlap is invisible only because morph completes before the band. |
| Ring snap | origin floored to 2x spacing | 1x snap flips morph parity between frames and the surface shimmers. |
| Morph band | Chebyshev 0.70 to 0.86 of ring extent | Completes before the overlap band. Vertices land exactly on the coarser lattice, killing T-junction cracks and re-snap popping. |
| Bicubic weights | B-spline, four bilinear taps, `textureSampleLevel` LOD 0 | Identical polynomial in `clipmap.wgsl` and `heightfield.js` `bsplineWeights`. Bilinear alone leaves diamond creases per texel. |
| `grainScale` | 0.013 | Tilts detail grain flanks to about 30 degrees. The bake divides by sample spacing first; dropping that division makes slopes scale with resolution (about 25 at 1024) and normals lie flat. |
| Exposure scale | `clamp(0.5 - lap * 2.2)` | Tuned to pristine curvature (15 m relief, 58 m wavelength). Larger saturates to a hard mask and kills the sastrugi cross-fade. Wider desert forms soften exposure contrast, as flagged in `01-terrain.md`. |
| `shadowBias` / `shadowSoftness` | 0.022 m / 1.8 | Small bias is safe because terrain has no thin geometry. Larger bias detaches contact shadows. |
| `heightRes` uniform | literal 4096, set in three places in `terrain.js` | Hardcoded, separate from `HEIGHT_RES`. Changing `HEIGHT_RES` without these three literals breaks bicubic sampling silently. |
| Ridge march | 5.5 to 45 km, 18 geometric steps, ceiling `amp * 1.05`, bowl 7 to 13 km, floor term 0.06 | Ceiling must stay a true bound or peaks clip. Bowl keeps the march start empty; without it rays start inside rock and draw flat-topped slabs. Floor at 0.22 built a continuous wall; 0.06 opens the gaps. |
| Winding | alternating diagonal per quad, clockwise front in Babylon left-handed space | Uniform diagonal leaves corduroy shading seams. Flipped winding plus beauty back-face culling makes terrain invisible from above. |

Uniform and sampler surface: beauty declares 36 uniforms (including the
spell-light trio) and 8 samplers (`heightTex`, `auxTex`, `detailTex`,
`skyLUT`, `cascade0..2`, `deformTex`). All are listed in
`_makeSnowMaterial` and set per frame except `viewProjection` (Babylon
binds it, carrying temporal jitter) and the spell trio (spell system
owns it). `macroAmp` is declared and set yet unread in the vertex body in
pristine too; a dead uniform, harmless.

## What breaks if touched wrong

- Channel or format change on `heightTex`/`auxTex`: aux rock mask, vertex
  height and CPU stride all read fixed channels. Failures are silent:
  sheared grounding, rock everywhere, or flat terrain.
- Editing bake maths in one place only: anything that changes drawn height
  must go through `heightBake` so the CPU mirror inherits it. Adding
  analytic height in the vertex shader breaks `heightAt` agreement and the
  rider floats or sinks by that amount.
- `GRID_N`, `LEVELS`, `BASE_SPACING` changed in JS without the shader
  uniforms (`baseSpacing`, `gridHalfN` come from the same constants, so
  they track; `INNER_EXTENT` sizes the deformation area and
  `OUTER_EXTENT` must stay beyond view distance and inside the height
  field, or ring edges sample clamped edge texels as a stretched skirt).
- Morph band widened past 0.86, snap cut to 1x, or `HOLE_SHRINK` cut to 0:
  cracks, shimmer, or popping at ring boundaries.
- Clipmap parameters diverging between beauty, prepass and depth updates
  in `terrain.js`: shadow acne and prepass mismatch. The three update
  blocks are copy-shaped on purpose; edit all three or none.
- `lodCenter` switched to camera position: rings follow the viewer, fine
  detail slides under the player, deformation marks detach visually. The
  deform window follows the player for the same reason.
- Deform texture rebound on beauty only: depth and prepass draw last
  frame's trench. `setDeformTexture` exists to prevent exactly that.
- Reserved WGSL words as identifiers (`patch`, `sample`, `filter`): shader
  validation fails, `warmUp` times out at 25 s, loading never completes.
  The bundler cannot catch this; WGSL compiles at runtime.
- NaN into the height bake: aux gradients and vertex positions propagate
  it, terrain vanishes in patches. Readback `minHeight`/`maxHeight` in the
  console is the one-line check.
- Ridge ceiling cut below the true field maximum: early-out discards real
  peaks, horizon clips flat. Ridge shape changes must re-derive the bound.

## Could terrain cause the HUD-live, scene-black symptom?

Short answer: terrain shading could black the ground; terrain structure
cannot black the whole scene while the HUD lives, and the broken-tree diff
clears the terrain lane as prime suspect.

Evidence from `diff` pristine against `DuneSandworm-broken`:

- Byte-identical: `terrain.js`, `clipmapMesh.js`, `auxBake`,
  `detailBake`, `lib/clipmap.wgsl`, `snow.vertex.wgsl`. The whole
  placement, material-wiring and uniform path is pristine.
- `heightfield.js`: comments plus additive `meanHeight`/`maxSlope` stats
  in readback. Formats, bake uniforms, mirror maths unchanged.
- `deformation.js`: values only, `COVERAGE` 80 to 112, `maxDepth` 0.55 to
  1.65, `maxBerm` 0.34 to 0.95 (see cross-check below).
- Changed for real: `heightBake` 32 to 216 lines (dune train plus mesas),
  `lib/ridge.wgsl` (lower broader horizon, ceiling 1.05 to 0.56),
  `lib/terrain.wgsl` (ripple crest sharpening, both twins consistent),
  `snow.fragment.wgsl` 597 to 862 lines (sand material).

Reasoning by mechanism:

1. Compile failure in any terrain shader stalls `terrain.build()` or
   `warmUp()` behind the loading screen (25 s `whenReady` reject). A live
   HUD over a running scene means loading completed, so every terrain
   pipeline compiled. The r3 rank 1 culprit, reserved word `patch`, is
   already renamed `patchMask` at `snow.fragment.wgsl:480` in the broken
   tree. That fix is in; the symptom persisted past it.
2. Height scale burying the camera is cleared in r3 and still holds:
   spawn fade 35 to 130 m in `heightBake:210`, spawn grounded by
   `heightAt(0, 0)`, relief in the tens of metres, shadow bounds measured
   from the bake.
3. Albedo zeroing is cleared: base sand `vec3f(0.62, 0.44, 0.24)`, every
   mix target in a sane band, AO floor about 0.43, shadow cannot zero
   ambient or SSS. Worst terrain-only outcome is dark flat sand with sky,
   worm and props still lit.
4. The one terrain-adjacent path to a near-black frame is fog inscatter
   sampling a dead sky LUT: extinction reaches about 0.93 at 332 m with
   broken-tree settings (`fogDensity 0.0088`, `fogStart 32`,
   `aerialStrength 1.1`), so mid and far ground goes black while near sand
   inside 32 m stays lit. Uniform black including near ground rules even
   that out and points at sky, post, or camera, outside this lane.
5. NaN heights would delete terrain patches and leave sky visible. The
   new bake code has no unguarded `pow` or division (r3 section 7), and a
   whole-frame black needs a full-screen term, which terrain does not own.

Verdict: keep terrain on the list only for the fog/LUT test (albedo debug
mode 10 bypasses fog). Prime suspect sits outside terrain.

## Cross-check: deformation lane claims (Employee 3)

Checked `03-deformation.md` against the broken tree and r3 docs:

- Coverage 80 to 112 m: confirmed in diff. Texel maths checks: 112/2048 =
  5.5 cm, 112/1024 = 10.9 cm, about 25 texels across a 2.7 m trench floor
  at medium. `terrain.js` reads `deform.size`, `deform.center`,
  `deform.texel` per frame, so the resize propagates with zero terrain
  edits, as claimed.
- Clamps `maxDepth 1.65`, `maxBerm 0.95`, scaled by `S.deformDepth` /
  `S.deformBerm` (both default 1.0): confirmed in diff, and warm-up clear
  passes use the same values. r3-02 diff map agrees.
- `lib/deform.wgsl` byte-identical between trees (r3-03), so the read
  path in snow vertex/fragment is pristine; only sim-side rates and brush
  sizes changed. Trench depth claims (1.38 m at 7 m/s to 1.65 m clamp)
  rest on Employee 3 simulation, consistent with the clamp values.
- One structural caveat for the CEO: `heightAt` reads the macro bake only.
  Deformation is visual. The worm grounds on undeformed height while the
  drawn trench floor sits up to 1.65 m lower and berms 0.95 m higher.
  Pristine design, larger numbers now. Ride feel over an old trench is
  the place this shows.
- Compression saturating along the trench floor and crust channel as
  spice-darkened packed crust: terrain side honours it, since
  `snow.fragment` keys spice tint to compression and fused-sand colour to
  the ice/crust channel. No terrain change needed.

## Proposed Step 2 palette diff (values only, smallest)

Scope: literal colour and roughness values in the pristine
`snow.fragment.wgsl` material block only. Zero structural change, zero new
identifiers, zero uniform changes, zero settings changes. Fog and aerial
values stay pristine in this step, since r3 rank 2 makes them a suspect
until the LUT test passes. Landform (`heightBake`, ridge) is a later step.
Values are the broken tree's proven sand palette, which r3 cleared as
healthy albedo.

```diff
-    var albedo = vec3f(0.855, 0.885, 0.945);
-    var roughness = 0.62;
-    var f0 = vec3f(0.028);
+    var albedo = vec3f(0.62, 0.44, 0.24);
+    var roughness = 0.86;
+    var f0 = vec3f(0.032, 0.028, 0.022);

-    albedo = mix(albedo, vec3f(0.62, 0.665, 0.755), compression * 0.85);
-    roughness = mix(roughness, 0.34, compression);
+    albedo = mix(albedo, vec3f(0.66, 0.32, 0.10), compression * 0.85);
+    roughness = mix(roughness, 0.68, compression);

-    albedo = mix(albedo, vec3f(0.42, 0.56, 0.70), iceAmount * 0.8);
-    roughness = mix(roughness, 0.07, iceAmount);
-    f0 = mix(f0, vec3f(0.045), iceAmount);
+    albedo = mix(albedo, vec3f(0.45, 0.26, 0.10), iceAmount * 0.8);
+    roughness = mix(roughness, 0.18, iceAmount);
+    f0 = mix(f0, vec3f(0.05, 0.035, 0.02), iceAmount);

-        let rockCol = mix(vec3f(0.055, 0.058, 0.068), vec3f(0.115, 0.112, 0.118), rn);
+        let rockCol = mix(vec3f(0.10, 0.07, 0.05), vec3f(0.22, 0.15, 0.10), rn);
-        roughness = mix(roughness, 0.85, rockExposed);
+        roughness = mix(roughness, 0.92, rockExposed);

-        albedo = mix(albedo, vec3f(0.895, 0.920, 0.965), loose * 0.55);
-        roughness = mix(roughness, 0.78, loose * 0.7);
+        albedo = mix(albedo, vec3f(0.72, 0.54, 0.32), loose * 0.55);
+        roughness = mix(roughness, 0.95, loose * 0.7);
```

That is 12 literal swaps in one block. Expected result: warm gold ground,
spice-orange compressed trench, amber fused crust, warm sandstone rock,
pale loose berms, with pristine lighting, fog, sky and post untouched, so
any black frame after this step convicts a lane other than terrain
palette. Screenshot check: spawn view plus one trench crossing, near sand
and far field both visible.
