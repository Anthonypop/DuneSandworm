# R4-09 Sand Palette

Employee 9, Sand Palette, round 4 SANDWORM.
Gate status: map and proposed diff only. Zero code edits made.
Revert point for step 2: 25e6800.
Scope owned: step 2 albedo and tint constants only, per COMPANY.md roster line 9.

Files read line by line:

- `src/shaders/snow.fragment.wgsl`, 598 lines.
- `src/shaders/lib/terrain.wgsl`, 248 lines.
- `src/shaders/lib/shading.wgsl`, 361 lines.

## 1. Section map

### src/shaders/snow.fragment.wgsl

- Lines 1 to 16: header. Four normal sources: macro, fine, detail, deform. Slopes add first, detail normal folds in last.
- Lines 18 to 23: includes for noise, terrain, deform, shading, spell lights, atmosphere.
- Lines 26 to 29: varyings `vWorld`, `vHeightUV`, `vViewDist`, `vSpacing`. Babylon shader dialect.
- Lines 32 to 45: texture and sampler declarations: aux, detail, sky LUT, three shadow cascades, deform.
- Lines 48 to 92: uniforms. Colour-bearing inputs live here, values arrive from outside this file. See section 3.
- Line 98: shadow lookup include, shared with the character material.
- Lines 102 to 136: `shadowMapDelta`, diagnostic only, feeds debug mode at line 579.
- Lines 138 to 142: `unpackN`, two-channel tangent normal unpack.
- Lines 144 to 175: `detailNormal`, triplanar detail fetch with explicit gradients.
- Lines 177 to 598: fragment `main`.
  - Lines 178 to 202: world position, view vector, sun direction, pixel footprint, narrow footprint axis.
  - Lines 204 to 213: macro gradient, rock mask, exposure from aux texture, fine sastrugi gradient added.
  - Lines 215 to 265: deformation state. Compression, ice amount, deform depth, berm, plus carved gradient.
  - Lines 267 to 314: geometric normal, then three detail normal scales faded by footprint, cavity sample at lines 311 to 314.
  - Lines 316 to 378: material block. Every albedo constant in this file lives here, except the cave tint at line 511.
  - Lines 380 to 391: analytic ambient occlusion term `ao`.
  - Lines 393 to 488: lighting. Wrapped diffuse, subsurface, GGX specular, SH ambient, sky reflection, spell lights, glints.
  - Lines 490 to 512: occlusion applied to finished radiance, with the blue `caveTint` at line 511.
  - Lines 514 to 521: aerial perspective call.
  - Lines 523 to 595: debug views. Colour constants here are diagnostic only.
  - Line 597: final colour write.

### src/shaders/lib/terrain.wgsl

- Lines 1 to 19: header. Macro landform baked once, fine layer evaluated live, one prevailing wind direction.
- Lines 22 to 32: `windMat`, rotate and anisotropic scale matrix for a noise layer.
- Lines 34 to 71: `terrainMacro` and `terrainMacroD`. Broad dunes, long swell, medium drifts, shelter pooling. Height in metres.
- Lines 78 to 118: `rockField`. Sparse rock outcrops. Returns height contribution and rock mask. The mask reaches the snow fragment shader through the aux texture and gates the rock albedo at snow line 338.
- Lines 120 to 248: fine layer. `windLocal` veer and stretch, `terrainFine` for displacement, `terrainFineFiltered` for the fragment normal, sastrugi plus ripples plus grain, each faded by pixel footprint.
- Colour constants in this file: zero. Every constant here is height, wavelength, amplitude, mask, or fade range. Step 2 diff for this file: zero lines.

### src/shaders/lib/shading.wgsl

- Lines 1 to 18: header. Wrapped terminator, thin edge glow, blue shadowed snow, grazing glints.
- Lines 20 to 45: microfacet. GGX distribution, Smith visibility, Schlick Fresnel, roughness Fresnel.
- Lines 47 to 106: subsurface. `wrapDiffuse`, `backScatter`, `snowSubsurface`. The two tint constants live at lines 87 and 88.
- Lines 108 to 202: glints. `glintOctave` plus `snowGlints`, two world-space octaves, grazing gate, low sun gate. Scalar response, sun colour multiplies it in the snow fragment shader at line 487.
- Lines 204 to 316: shadows. Poisson disc at lines 206 to 211, `pcssShadow` with receiver-plane bias, blocker search, penumbra estimate, filter loop. Scalar visibility only.
- Lines 317 to 340: `shIrradiance` at line 323, nine spherical harmonic coefficients, Ramamoorthi and Hanrahan weights at lines 324 to 328.
- Lines 342 to 361: helpers. `blendNormalRNM`, `normalFromGradient`, `luma` with Rec.709 weights at line 359.

## 2. Every snow colour constant, with line numbers

### Albedo constants, snow.fragment.wgsl material block

| Line | Constant | Current value | Role |
|------|----------|---------------|------|
| 320 | base `albedo` | `vec3f(0.855, 0.885, 0.945)` | untouched snow, high and slightly blue |
| 326 | compressed albedo | `vec3f(0.62, 0.665, 0.755)` | trodden snow, mixed by `compression * 0.85` |
| 331 | ice albedo | `vec3f(0.42, 0.56, 0.70)` | refrozen ice, mixed by `iceAmount * 0.8` |
| 341 | rock albedo, dark end | `vec3f(0.055, 0.058, 0.068)` | exposed rock, noise-mixed pair |
| 341 | rock albedo, light end | `vec3f(0.115, 0.112, 0.118)` | exposed rock, noise-mixed pair |
| 371 | loose albedo | `vec3f(0.895, 0.920, 0.965)` | freshly displaced berm mass, mixed by `loose * 0.55` |
| 377 | chunk darkening | `albedo *= 1.0 - loose * 0.10 * chunk` | scalar grain variation on berms, hue unchanged, keep as is |

### Tint constants

| File and line | Constant | Current value | Role |
|---------------|----------|---------------|------|
| snow.fragment.wgsl 511 | `caveTint` endpoint | `vec3f(0.55, 0.72, 1.0)` | blue shift in occluded hollows, mixed from `vec3f(1.0)` by `(1.0 - ao) * 0.95`, applied at line 512 |
| lib/shading.wgsl 87 | `shallowTint` | `vec3f(0.94, 0.965, 1.0)` | subsurface tint, thin edge |
| lib/shading.wgsl 88 | `deepTint` | `vec3f(0.55, 0.72, 1.0)` | subsurface tint, deep drift |

Tie to preserve: snow line 511 and shading line 88 hold the identical triple today, and the comment at snow lines 505 to 510 says the two stay tied. The proposed diff keeps them identical to each other.

### Specular tint constants, keep unchanged

| Line | Constant | Current value | Reason to keep |
|------|----------|---------------|----------------|
| snow 322 | base `f0` | `vec3f(0.028)` | neutral dielectric reflectance, sand grains share this behaviour |
| snow 333 | ice `f0` | `vec3f(0.045)` | neutral, pairs with the packed-sand reading of the ice channel |
| shading 39 | Fresnel white | `vec3f(1.0)` | grazing reflectance limit, material independent |
| shading 44 | roughness Fresnel cap | `vec3f(1.0 - roughness)` | same limit, roughness aware |

### Other colour-shaped constants, keep unchanged

- shading line 359: `luma` weights `vec3f(0.2126, 0.7152, 0.0722)`, Rec.709, a measurement standard.
- snow line 408: `INV_PI`, a scalar.
- snow lines 528 to 587: debug view colours. Verified literal examples: line 559 `vec3f(0.35, 0.06, 0.06)` back-lit marker, line 581 `vec3f(0.0, 0.15, 0.6)` outside-cascade marker, lines 585 to 586 depth agreement channels. Diagnostic hues stay readable across the palette change, so step 2 leaves them alone. Debug mode 10 at line 571 shows raw albedo, which makes it the fastest palette check after the gate screenshot.

### Scalars that shape colour response, frozen in step 2

These sit beside the albedo constants and step 2 leaves every one untouched, per the palette-only rule:

- Roughness: snow lines 321, 327, 332, 343, 372.
- Thickness: snow lines 323, 328, 334, 344, 373.
- Mix weights: `compression * 0.85` line 326, `iceAmount * 0.8` line 331, `loose * 0.55` line 371.
- Wrap amount: snow line 414. Bounce strength `0.28`: snow line 448. Glint scale `0.55`: snow line 487. Ambient specular ice boost `mix(1.0, 2.6, iceAmount)`: snow line 457.

Screenshot risk to judge at the gate: the ice channel keeps roughness `0.07` at line 332, so packed sand may read glossy and wet. The palette diff gives that channel a dark damp-sand albedo to match the gloss. A roughness change belongs to a later small diff with its own screenshot, outside step 2 scope.

## 3. Colour inputs owned outside these files

No constant here, values arrive per frame. Listed so the palette picture stays complete and ownership stays clear:

- snow line 52: `sunRadiance` uniform. Sun colour and strength, sky and settings employees own the values.
- snow line 54: `shR` uniform, nine SH coefficients. Ambient sky colour, baked from the sky.
- snow line 91: `spellLightCol` uniform. Spell light colours, step 3d territory.
- snow lines 452 to 457: sky LUT reflection sample. Desert sky colours land through employee 12, and this term picks them up with zero change here.
- snow lines 514 to 521: aerial perspective. Fog and horizon colour arrive through uniforms and the sky LUT.

Consequence for the gate screenshot: sand albedo under a still-blue sky will read cooler in shadow than the final desert look. Judge the albedo ordering and the warm tint direction at step 2, then judge final shadow hue once employee 12 lands the desert sky in the same step.

## 4. Exact step 2 palette diff, as text

Eight changed lines. Six in snow.fragment.wgsl, two in lib/shading.wgsl, zero in lib/terrain.wgsl. Numeric literals only. Zero new identifiers, zero logic change, zero mix weight change, zero roughness change.

```diff
--- a/src/shaders/snow.fragment.wgsl
+++ b/src/shaders/snow.fragment.wgsl
@@ -317,13 +317,13 @@
     // Snow albedo sits in a narrow, high, slightly blue band. It is never 1.0:
     // pushing albedo to white is what produces the blown-out clipped highlights
     // that read as "untextured white blob" rather than as snow.
-    var albedo = vec3f(0.855, 0.885, 0.945);
+    var albedo = vec3f(0.62, 0.42, 0.24);
     var roughness = 0.62;
     var f0 = vec3f(0.028);
     var thickness = 1.0; // 1 = deep drift, 0 = thin crust
 
     // Compressed snow: denser, darker, tighter specular, scatters less.
-    albedo = mix(albedo, vec3f(0.62, 0.665, 0.755), compression * 0.85);
+    albedo = mix(albedo, vec3f(0.46, 0.30, 0.165), compression * 0.85);
     roughness = mix(roughness, 0.34, compression);
     thickness = mix(thickness, 0.35, compression);
 
     // Refrozen ice: smooth and genuinely reflective.
-    albedo = mix(albedo, vec3f(0.42, 0.56, 0.70), iceAmount * 0.8);
+    albedo = mix(albedo, vec3f(0.34, 0.22, 0.13), iceAmount * 0.8);
     roughness = mix(roughness, 0.07, iceAmount);
     f0 = mix(f0, vec3f(0.045), iceAmount);
     thickness = mix(thickness, 0.15, iceAmount);
@@ -338,7 +338,7 @@
     let rockExposed = rockMask * smoothstep(0.32, 0.66, 1.0 - N.y);
     if (rockExposed > 0.001) {
         let rn = noise2(world.xz * 2.3) * 0.5 + 0.5;
-        let rockCol = mix(vec3f(0.055, 0.058, 0.068), vec3f(0.115, 0.112, 0.118), rn);
+        let rockCol = mix(vec3f(0.045, 0.035, 0.028), vec3f(0.11, 0.085, 0.065), rn);
         albedo = mix(albedo, rockCol, rockExposed);
         roughness = mix(roughness, 0.85, rockExposed);
         thickness = mix(thickness, 0.0, rockExposed);
@@ -368,7 +368,7 @@
     if (deformBerm > 0.002) {
         let loose = clamp(deformBerm * 5.0, 0.0, 1.0);
-        albedo = mix(albedo, vec3f(0.895, 0.920, 0.965), loose * 0.55);
+        albedo = mix(albedo, vec3f(0.70, 0.49, 0.29), loose * 0.55);
         roughness = mix(roughness, 0.78, loose * 0.7);
         thickness = mix(thickness, 1.0, loose * 0.6);
         // Broken snow has crystal faces pointing everywhere, which is where the
@@ -508,7 +508,7 @@
     //     term uses, and tying it to the darkening rather than to `deformDepth`
     //     means the two can never drift apart.
-    let caveTint = mix(vec3f(1.0), vec3f(0.55, 0.72, 1.0), (1.0 - ao) * 0.95);
+    let caveTint = mix(vec3f(1.0), vec3f(0.98, 0.66, 0.42), (1.0 - ao) * 0.95);
     color *= ao * caveTint;
 
     // ------------------------------------------------------- aerial perspective
--- a/src/shaders/lib/shading.wgsl
+++ b/src/shaders/lib/shading.wgsl
@@ -84,8 +84,8 @@
     // Deeper snow scatters longer and comes back bluer, because red is absorbed
     // first over any appreciable path length. This is the entire reason snow
     // shadows are blue rather than merely dark.
-    let shallowTint = vec3f(0.94, 0.965, 1.0);
-    let deepTint = vec3f(0.55, 0.72, 1.0);
+    let shallowTint = vec3f(1.0, 0.90, 0.76);
+    let deepTint = vec3f(0.98, 0.66, 0.42);
     let tint = mix(shallowTint, deepTint, clamp(thickness * radius, 0.0, 1.0));
```

### Why these values

- Channel order flips from blue-led to red-led on every albedo. Base sand `0.62, 0.42, 0.24` sits near pale dune sand in linear space, well under snow brightness, so highlights keep headroom under the same sun.
- Brightness ordering from the original survives: loose berm brightest, then base, then compressed, then the ice channel darkest among the sand states, rock darkest overall. Trail reading logic depends on that ordering, so the palette keeps it.
- Loose berm `0.70, 0.49, 0.29` beats base in every channel and runs slightly paler in ratio, mirroring the original loose-snow relationship in warm form. Berms stay brighter than the trench they border.
- Compressed `0.46, 0.30, 0.165` and ice channel `0.34, 0.22, 0.13` read as trodden sand and packed damp sand. Darker and warmer, matching a trench floor.
- Rock pair warms from blue-grey to brown-grey and stays dark, so outcrops keep contrast against bright sand on steep faces.
- Tint direction inverts. Snow absorbed red and went blue in hollows; sand absorbs blue and goes warm. `deepTint` and `caveTint` share `0.98, 0.66, 0.42`, preserving the tie the original comment demands. `shallowTint` at `1.0, 0.90, 0.76` keeps thin-edge transmission gentle.
- Double-warm watch item: subsurface radiance multiplies by albedo at snow line 427, so warm tint times warm albedo compounds. If the gate screenshot shows orange blowout on drift lips, the first knob to pull back is the two shading tints, then `caveTint`, keeping snow 511 equal to shading 88. Albedo values stay put during that adjustment.

### Stale comments after this diff, flagged for a comment-only pass

The palette diff touches constants only, so these comments will describe snow physics against sand values until a later comment pass:

- snow lines 316 to 319, material header.
- snow lines 347 to 368, carved-snow blue-cast reasoning.
- snow lines 490 to 510, occlusion hue reasoning.
- shading lines 1 to 18 and 84 to 86, blue shadow reasoning.

A comment-only commit after the step 2 screenshot keeps the diff guard happy and keeps each change reviewable on its own.

## 5. Reserved WGSL word scan

Method: every identifier token in the three files checked against the WGSL keyword list and the 146 reserved words in the W3C WGSL specification, sections 16.1 and 16.2. Comments checked separately, since comment text never reaches the compiler and a plain text search flags it anyway.

Findings:

- Code identifiers: clean. Zero declared names in the three files match a keyword or a reserved word. Checked close calls include `input` at snow line 178, `filterR` in shading, `scour` in terrain, `sum`, `step`, `centre`, `mask`, `rough`, `tint`, `loose`, `chunk`, `cavity`, `exposure`. Each one sits outside the reserved list.
- `patch`: reserved word, present in comments only. Terrain line 219 names the trap directly and the code uses `scour` at terrain line 220. Snow lines 355 and 356 use the word in prose. Zero code use. Future names in these files must avoid `patch`.
- `varying`: reserved word in pure WGSL, present as code at snow lines 26 to 29. This is Babylon shader dialect, converted before WGSL compilation, and the 1:1 copy already renders with it. Pre-existing, untouched by step 2, flagged so nobody reads the scan as pure-WGSL clean.
- Babylon dialect tokens `uniform`, `var` texture declarations, and `#include` lines follow the same story: framework syntax around a WGSL core, pre-existing, untouched.
- Comment-only reserved words appear in prose across all three files, examples: `with`, `from`, `as`, `this`, `where`, `shared` at snow line 94, `smooth` in terrain prose, `filter` and `pass` in shading prose. Harmless in comments, banned as future identifier names.
- Proposed diff: zero new identifiers, numeric literals only, so the diff adds zero reserved-word risk. Any future palette constant extraction must pick names outside the reserved list, with `patch`, `filter`, `pass`, `sample`-style names, `type`, `match`, `move`, `final`, and `common` on the avoid list.

## 6. Gate ask

Approve the eight-line diff in section 4 as the employee 9 slice of step 2, to land with employee 3 colour-bearing settings and employee 12 desert sky, one commit, then the parent screenshot in Anthony Chrome. Revert point stays 25e6800 until that screenshot shows sand rendering with the character moving.
