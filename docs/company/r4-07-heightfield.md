# Employee 7, Heightfield, Round 4 Map

Scope from COMPANY.md: read src/terrain/heightfield.js plus the height, aux and detail bake shaders line by line. Palette step diff for this employee: none. Dune scale work stays a later proposal. Gate: step 2 screenshot. Revert point: 25e6800.

Files read for this map:

- COMPANY.md
- src/terrain/heightfield.js
- src/shaders/heightBake.fragment.wgsl
- src/shaders/auxBake.fragment.wgsl
- src/shaders/detailBake.fragment.wgsl
- Supporting reads for values and ownership only: src/shaders/lib/terrain.wgsl (included by heightBake), src/core/settings.js (bake inputs), src/terrain/terrain.js (detail bake owner and heightAt pass-through), src/shaders/registry.js (shader names).

No code edits in this report. The diff blocks near the end are proposal text for a later step.

## 1. Bake map

Bake order at load, from Terrain.build() in terrain.js, then Heightfield.bake():

1. detailBake into detailTex, owned by Terrain.
2. heightBake into heightTex, owned by Heightfield.
3. auxBake into auxTex, owned by Heightfield, after heightBake because it differentiates heightTex.
4. CPU readback of heightTex into heightCPU, inside Heightfield.bake() after auxBake.

All three textures use refreshRate 0, so each bake runs once through bakeOnce. Changing a bake input in settings after load leaves the baked textures and the CPU mirror at their load-time values. A rebake call is the only path that moves heightTex, auxTex and heightCPU together.

### 1a. heightBake, heightTex

Owner and setup, heightfield.js constructor:

- ProceduralTexture named heightTex, shader name heightBake, WGSL.
- Size 4096 x 4096 over WORLD_SIZE 2048 m, so 0.5 m per texel. Origin is (-1024, -1024), stored as a Vector2 where y carries world z.
- Format RG float. The file header says R32F, the constructor allocates two channels, and the constructor comment gives the reason: R holds height, G holds the rock mask, and two spare channels at this size would cost about 134 MB of VRAM. Trust the constructor over the header line.
- Bilinear sampling, clamp wrap on both axes, no mipmaps.

Uniforms set in bake():

- worldOrigin: this.origin, (-1024, -1024).
- worldSize: 2048.
- windAngle: S.windDirection converted from degrees to radians. Default 42 degrees.
- heightAmp: S.macroHeightScale. Default 1.0, settings slider range 0 to 2, label "Dune height".

Shader body, heightBake.fragment.wgsl:

- Includes snowNoise and snowTerrain, so the bake compiles the same terrain text the runtime material uses.
- p = worldOrigin + vUV * worldSize maps each texel to world metres.
- h = terrainMacro(p, windAngle, heightAmp) gives the macro landform in metres.
- rock = rockField(p, windAngle) returns height contribution in x and mask in y. h += rock.x.
- Output vec4f(h, rock.y, 0.0, 1.0). R is total height in metres, G is rock mask 0 to 1, B and A are unused.

terrainMacro layers, lib/terrain.wgsl, since heightBake is only a wrapper around it:

- Broad dunes: windMat(w, 2.1, 1.0, 58.0), fbmDamped 5 octaves, amplitude 15.5 m. Compression along the wind makes ridge lines run across the wind.
- Swell: windMat(w, 1.35, 1.0, 210.0), fbmDamped 3 octaves, amplitude 26.0 m. This long roll stops the field reading as one repeating wavelength and shapes the horizon.
- Medium drifts: windMat(w, 1.55, 1.0, 13.5), fbmDamped 4 octaves, amplitude 2.9 m times a shelter factor clamp(0.5 - broad.x * 0.75, 0.15, 1.0). The domain shears by q2.x += broad.x * 2.4, which steepens lee faces and flattens windward faces.
- Return value is h * amp, so heightAmp scales all three macro layers together.

rockField, same lib file:

- Jittered grid, cell 165 m, 3 x 3 neighbourhood so outcrops cross cell borders cleanly.
- Cells with r2.x above 0.34 are culled, so roughly a third of cells keep an outcrop.
- Radius 7 to 18 m, smoothstep dome, ridged noise breakup at 5.5 m scale, height 3.5 to 9.5 m times dome times (0.62 + 0.55 * rough). Mask is dome squared.
- Rock height is added after terrainMacro returns, so heightAmp never scales rock. Raising dune height makes rock relatively smaller. Lowering dune height makes rock stand proud.

### 1b. auxBake, auxTex

Owner and setup, heightfield.js constructor:

- ProceduralTexture named auxTex, shader name auxBake, WGSL.
- Size 2048 x 2048 over the same 2048 m field, so 1 m per texel.
- Format RGBA half float, bilinear sampling, clamp wrap, no mipmaps.

Uniforms set in bake(), after heightBake completes:

- heightTex: the baked height texture.
- texelWorld: 0.5, world metres per height texel.
- invHeightRes: 1 / 4096.

Shader body, auxBake.fragment.wgsl:

- Five taps at the centre and one height texel out on each axis, so the slope stencil spans 1 m even though auxTex texels sit 1 m apart.
- dHdx = (hR.x - hL.x) / (2 * 0.5) and dHdz likewise. R and G hold slope in metres per metre.
- Exposure uses a wide stencil, 6 height texels out on each axis, a 3 m offset. lap = (lL + lR + lD + lU - 4 * hC.x) / 9. exposure = clamp(0.5 - lap * 2.2, 0, 1). Convex crests come out near 1, concave hollows near 0.
- The 2.2 factor is calibrated in the shader comment against about 15 m of relief at about 58 m wavelength, a second derivative near 0.18 per metre. Any dune amplitude or wavelength change moves lap, and 2.2 then needs a matching rescale or exposure saturates into a hard 0/1 mask. This is the main coupling to watch in the dune scale proposal below.
- Output vec4f(dHdx, dHdz, hC.y, exposure). B passes the rock mask through from heightTex G. A is exposure.
- Differentiating the baked texture keeps lighting normals aligned with the displaced silhouette. Re-evaluating the analytic function here would risk phantom shading seams, per the shader header.

### 1c. detailBake, detailTex

Owner and setup, terrain.js constructor and build(). Heightfield does not own this texture. Terrain creates it, bakes it first, and binds it into the snow material.

- ProceduralTexture named detailTex, shader name detailBake, WGSL.
- Size 1024 x 1024, RGBA unsigned byte, trilinear sampling, wrap repeat on both axes, mipmaps generated. Repeat wrap plus the tileable shader field gives exact tiling.
- Uniforms: resolution 1024, grainScale 0.013. The terrain.js comment says 0.013 tilts a grain dome flank to roughly 30 degrees. Higher reads as gravel, lower stops registering.

Shader body, detailBake.fragment.wgsl:

- Includes snowNoise only. No terrain lib, no world position. The field lives in UV space and tiles.
- hashTile wraps cell indices at the layer period before hashing, which makes each grain layer seamless.
- grainHeight runs a 3 x 3 cell search. Each cell holds one grain: centre jittered inside the cell, radius 0.30 to 0.56 cell units, spherical cap profile sqrt(1 - d * d) scaled by 0.55 to 1.0. Height takes the max over grains, cavity takes the min of 1 - (1 - d) * 0.5.
- detailHeight stacks three grain sizes: 26, 61 and 137 cells per tile, each with its own period and a UV offset. Height weights 1.0, 0.42, 0.17. Cavity weights 0.55, 0.30, 0.15.
- main() takes a central difference of detailHeight with e = 1 / resolution, divides by 2 * e to get a true UV-space slope, then builds n = normalize(vec3f(-dx * grainScale, -dz * grainScale, 1.0)). The comment warns that skipping the division scales slope with resolution and flattens every normal into the tangent plane.
- Output vec4f(n.x * 0.5 + 0.5, n.y * 0.5 + 0.5, cavity, height). R and G hold tangent-space normal XY encoded to 0..1, Z is rebuilt in the material. B is cavity occlusion. A is grain height for contact parallax. Height is a weighted sum, so its range runs past 1.0 in theory, up to about 1.59 before byte clamping.

Detail bake role for sand: grain scale and cavity carry over to sand with palette work in the material. Nothing in detailBake knows about snow specifically beyond comments. No heightfield-side change needed for step 2.

### 1d. CPU readback, heightCPU

_readback() in heightfield.js, after auxBake:

- readPixels on heightTex. On failure it logs a warning and returns, leaving heightCPU null and grounding flat at 0. That failure mode is silent in gameplay terms, so a flat-ground screenshot after a bake change should trigger a console check first.
- Stride is derived from src.length / (4096 * 4096), because readPixels may return RG data or a widened RGBA copy depending on backend. Hardcoding the stride would shear the grounding field on the other backend.
- Downsample to 2048 x 2048, 1 m spacing, keeping R only. Each CPU sample is a 2 x 2 box average of height texels. The box filter centres the sample where heightAt assumes it sits. Point sampling would shift the field by a quarter texel and sink the character on steep faces.
- minHeight and maxHeight are measured from the downsampled mirror. Terrain.build() passes minHeight - 4 and maxHeight + 6 to shadows.setHeightBounds, so shadow cascade depth range follows the actual bake. A dune amplitude change needs no shadow constant edit, the bounds remeasure themselves.
- Memory held: 2048 * 2048 * 4 bytes, about 16.8 MB resident. The full-res mirror would be about 67 MB, per the code comment.

## 2. heightAt contract

heightAt(x, z) on Heightfield, passed through unchanged by Terrain.heightAt(x, z). normalAt and clampToPlayArea sit beside it and share the contract.

Inputs and output:

- x and z are world metres. Origin corner is (-1024, -1024), field spans 2048 m, centre is (0, 0).
- Return value is ground height in metres, same units and datum as heightTex R. Macro dunes, swell, medium drifts and rock height are all inside the number.
- Before bake completes, or after a failed readback, heightCPU is null and heightAt returns 0 for every input. Callers get flat ground with no error. Boot order has to finish bake before grounding matters.
- Outside the field, sample indices clamp to the edge row and column. The return value blends toward edge heights and stays finite. There is no extrapolation and no out-of-bounds signal. Callers that need a hard boundary use clampToPlayArea first.

Reconstruction:

- fx = ((x - origin.x) / size) * cpuRes - 0.5, same shape for fz with origin.y carrying world z. The -0.5 puts integer coordinates on CPU sample centres, matching the 2 x 2 box filter centre from readback.
- Bicubic B-spline over a 4 x 4 tap grid, weights from bsplineWeights: (1 - 3t + 3t2 - t3) / 6, (4 - 6t2 + 3t3) / 6, (1 + 3t + 3t2 - 3t3) / 6, t3 / 6. Weights sum to 1 for any t.
- B-spline smoothing means heightAt passes near sample values and softens sharp peaks. The doc comment states this matches the clipmap vertex shader reconstruction, so the ground the character stands on is the ground that is drawn. CPU spacing is 1 m against GPU spacing 0.5 m, so agreement is close by design, with the box filter keeping the two centred on each other.
- Scratch weight arrays _w and _w2 live at module level and are reused every call. heightAt allocates nothing. It also never calls itself, and JavaScript runs it to completion before any other call starts, so the shared scratch is safe. normalAt calls heightAt four times in sequence and reuses the same scratch each time.

What heightAt leaves out, by design:

- terrainFine detail: sastrugi, wind ripples and grain, evaluated live in the vertex and fragment shaders. Sastrugi amplitude is about 0.125 m, ripples about 0.024 m, grain about 0.0075 m. Grounding ignores all of it, so feet can sit a few centimetres into or above the finest visible relief.
- Deformation: footprints, surf trench and spell marks live in the deformation buffer and change heights at runtime. heightAt knows nothing about them. Any system that needs trench depth reads the deformation field separately.
- Detail grain from detailTex: normal and cavity only, no geometry height.

Later worm work inherits this contract. A worm body riding heightAt follows macro dunes and rock, and floats or sinks by centimetres against fine relief and by trench depth against deformation. That gap is small at character scale and worth rechecking at worm scale during step 3e and 3f screenshots.

normalAt(x, z, out):

- Central difference with e = cpuTexel, which is 1 m after readback, fallback 1 before readback.
- Four heightAt calls, out set to (-hx / (2e), 1, -hz / (2e)), then normalized. Y stays positive. The caller owns the Vector3 and gets it back as the return value. No allocation.
- Slope resolution is 1 m. Rock edges and drift crests read smoother here than in auxTex, where the stencil spans 1 m across 0.5 m texels.

clampToPlayArea(v):

- PLAY_RADIUS is 620 m. Positions inside the radius pass through untouched. Positions outside scale x and z down to the radius, direction preserved, y untouched, mutation in place.
- 620 m leaves margin inside the 1024 m half-extent for far clipmap rings, per the constant comment. Dune scale changes do not touch this value.

dispose() releases heightTex and auxTex and drops the CPU mirror. detailTex disposal belongs to Terrain.

## 3. Later dune scale proposal, small diff text only

Status: proposal for after a green playable game, per COMPANY.md step order. Palette step takes no heightfield diff. Each trial below is its own commit with its own screenshot gate, reverting to the last green commit if the shot breaks. Trials stay separate so a screenshot change has one cause.

Current dune scale, for reference: broad wavelength 58 m at 15.5 m amplitude, swell 210 m at 26.0 m, medium drifts 13.5 m at 2.9 m, macroHeightScale 1.0, wind 42 degrees, play radius 620 m.

### Trial A, height only, one line, try first

```diff
--- a/src/core/settings.js
+++ b/src/core/settings.js
@@
-    macroHeightScale: 1.0,
+    macroHeightScale: 1.3,
```

Why this first: macroHeightScale already exists as the "Dune height" slider, heightBake already consumes it, and readback carries the new heights into heightAt, normalAt, minHeight and maxHeight with zero code change. Shadow bounds remeasure from the mirror. Rock stays fixed, so outcrops read smaller against taller dunes, which suits a sand sea.

Expected effects to check in the gate screenshot:

- Slopes steepen by 30 percent everywhere. Surf speed gain downhill and climb cost uphill both rise. Controller feel is Employee 16 and 24 territory, flag any change to them with the screenshot.
- Exposure lap values scale by 1.3, so auxBake exposure pushes toward the 0 and 1 clamps. Watch crests and hollows for a hard mask edge where a soft cross-fade sat before.
- Crest height rises, horizon roll grows. Check far rings and fog still read well at play radius.

Companion fix, only if the Trial A screenshot shows exposure saturation, as its own commit:

```diff
--- a/src/shaders/auxBake.fragment.wgsl
+++ b/src/shaders/auxBake.fragment.wgsl
@@
-    let exposure = clamp(0.5 - lap * 2.2, 0.0, 1.0);
+    let exposure = clamp(0.5 - lap * 1.7, 0.0, 1.0);
```

1.7 is 2.2 / 1.3 rounded, which restores the pre-trial exposure gradient at the new amplitude.

### Trial B, wavelength only, separate experiment

Only after Trial A is judged, and only if dunes still feel small at worm scale. Longer wavelength at equal amplitude gives grander dunes with gentler slopes, a different feel from Trial A.

```diff
--- a/src/shaders/lib/terrain.wgsl
+++ b/src/shaders/lib/terrain.wgsl
@@ fn terrainMacro(p: vec2f, w: f32, amp: f32) -> f32 {
-    let m1 = windMat(w, 2.1, 1.0, 58.0);
+    let m1 = windMat(w, 2.1, 1.0, 80.0);
@@
-    let m0 = windMat(w, 1.35, 1.0, 210.0);
+    let m0 = windMat(w, 1.35, 1.0, 280.0);
```

Cautions for Trial B:

- lib/terrain.wgsl is shared text. Employee 9 owns palette constants in that file, Employee 8 owns clipmap sampling. This diff needs their review even though it touches two numbers.
- Medium drifts stay at 13.5 m, so drift texture keeps its scale against larger broad forms.
- Exposure lap drops by roughly (58 / 80) squared, about 0.53, on the broad layer. The 2.2 factor then under-drives exposure and crests read washed. A rescale toward 2.2 / 0.53, about 4.2, is the matching companion, again as its own commit after seeing the screenshot. The swell and drift layers move lap by less, so treat 4.2 as a starting point for the shot, not a derived constant.
- Fewer dune wavelengths fit inside the 620 m play radius, about 15 broad wavelengths across the diameter at 80 m. Check the field still gives varied riding lines.
- terrainFine wavelengths stay fixed. Sastrugi at 2.3 m and ripples at 0.42 m keep their size, which is correct for wind detail on larger dunes.

### Explicitly out of scope for dune scale

- WORLD_SIZE, HEIGHT_RES, AUX_RES and PLAY_RADIUS stay frozen. Resizing the field touches clipmap rings, shadow cascades, deformation window and every UV mapping at once. That is a rewrite, and the diff guard should reject it in this round.
- rockField cell size, cull rate and height stay frozen until a screenshot shows rock reading wrong against sand. Rock mask drives material blending owned by Employee 9.
- detailBake grain counts and grainScale stay frozen. Sand grain tuning belongs with palette work and material screenshots.

## 4. Risks and open questions

- Header drift: heightfield.js header says heightTex is R32F and auxTex is RGBA16F over 2048 squared. Constructor code says RG float for heightTex. The aux line matches code. A one-line comment fix can ride along with a later green commit, owned by whoever touches the file next. No behaviour change.
- Silent flat grounding: readback failure returns 0 heights with one console warning. Screenshot QA should treat a flat-ground shot as a possible bake failure and check the console before judging palette work.
- Settings rebake gap: macroHeightScale and windDirection feed the bake once at load. The overlay sliders for both exist in SCHEMA. Moving them live changes material uniforms such as macroAmp in terrain.js update, while heightTex, auxTex and heightCPU keep load-time values. Whether live slider behaviour matters for the game is a CEO call. For Trial A, the default value change plus a fresh load keeps every consumer in agreement.
- Exposure coupling: auxBake 2.2 is calibrated to current amplitude and wavelength. Every dune scale trial has to name its exposure expectation in the gate screenshot notes, or the cross-fade quietly hardens.
