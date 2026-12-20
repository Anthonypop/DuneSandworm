# Employee 12, Sky and IBL, Round 4

Scope per COMPANY.md row 12: step 2 desert sky colours only, sun values frozen, gate is the step 2 screenshot, revert point 25e6800. No code edited in this report. The exact proposed diff is at the end as text.

Files read line by line:

- `src/render/sky.js`, 387 lines
- `src/shaders/sky.vertex.wgsl`, 21 lines
- `src/shaders/sky.fragment.wgsl`, 202 lines
- `src/shaders/skyBake.fragment.wgsl`, 21 lines
- `src/shaders/lib/atmosphere.wgsl`, 404 lines, registered as include `snowAtmosphere`
- `src/shaders/lib/ridge.wgsl`, 268 lines, registered as include `snowRidge`
- Cross checked only: `src/core/settings.js` sun and atmosphere defaults, `src/shaders/registry.js` include names, and the list of shaders calling `applyAerial`.

## Sky map

### One line summary

There is no sky colour palette in the usual sense. The sky is a physical Nishita single scattering integral baked into an equirectangular LUT. Skybox pixels, ambient spherical harmonics, specular sky reflections, and aerial inscatter all read that one LUT. A desert sky in step 2 therefore comes from three colour inputs only: the ground bounce albedo fed into the bake, the horizon pale tint inside the integral, and the explicit ridge and cirrus colours drawn over the LUT. Everything else stays frozen.

### Data flow

```text
settings S (sunAzimuth, sunElevation, sunIntensity, sunTempWarm)
  -> Sky.syncFromSettings()          sunDir, sunScale, sunRadiance, sunColor
  -> Sky.solve()                     3 rounds of bake + SH project + ground bounce, then final bake + project
       bake()                        skyBake fragment -> nishitaSky() in lib/atmosphere.wgsl
                                     writes skyLUT 512x256 half float, skySH 64x32 float
       projectSH()                   CPU readback of skySH -> 9 SH coefficients, 36 floats
       _updateGroundBounce()         sun plus SH sky irradiance, times ground albedo over PI
  -> Sky.render(rig, time)           per frame uniforms into the skybox material
  -> sky.fragment main()             LUT sample, ridge march and shade, solar disc, aureole, cirrus
  -> other materials                 skyLUT for reflections, shR for ambient, applyAerial() for haze
```

### src/render/sky.js

- Lines 1 to 41: header rationale, imports, constants. `LUT_W` 512, `LUT_H` 256, `SH_W` 64, `SH_H` 32, `SUN_SCALE_BASE` 5.5. The header states the design bet: a sun 5 to 15 degrees up, analytic model, elevation slider drags horizon warmth, zenith gradient, and ambient tint together.
- Lines 43 to 148, constructor: state fields `sunDir`, `sunColor`, `sunRadiance`, `sunScale`, `groundBounce`, `sh` (36 floats), `_dirty`. Two procedural textures running the `skyBake` shader: `lut` half float with mipmaps and trilinear sampling, wrap U and clamp V, manual refresh; `shLut` float, no mipmaps, bilinear, manual refresh. Skybox is a size 2 box, `infiniteDistance` false, always active, not pickable, rendering group 0. Material `skyMat` lists 17 uniforms and the `skyLUT` sampler, back face culling off, depth write off.
- Lines 154 to 196, `syncFromSettings()`: azimuth and elevation to a unit `sunDir` pointing toward the sun. Marks `_dirty` only when a component moves more than 1e-6. `sunScale = S.sunIntensity * SUN_SCALE_BASE`. Air mass by Kasten-Young, capped at 40. Per channel transmittance `exp(-(tauR * sunTempWarm + tauM) * airMass)` with `tauR` 0.0464, 0.108, 0.265 and `tauM` 0.0252. `sunRadiance` is transmittance times `sunScale`. `sunColor` is transmittance normalised by its max channel. This one shared scale for direct sun and baked sky is the whole warm light and cool shadow balance.
- Lines 203 to 213, `update()`: per frame entry. Syncs settings, returns false when the sun has not moved or the bake shaders are still compiling, otherwise calls `solve()` without awaiting it.
- Lines 225 to 242, `solve()`: waits for both LUT shaders, zeroes `groundBounce`, then three rounds of bake, project SH, update ground bounce, then a final bake and final projection so the SH matches the LUT it samples. Convergence rests on each round trip being multiplied by the ground albedo. Lower sand albedo converges faster, so the iteration count stays safe.
- Lines 244 to 260, `_updateGroundBounce()`: irradiance on horizontal ground equals `sunRadiance * max(0, sunDir.y)` plus SH up irradiance. Re-emission is albedo times irradiance over PI. Line 387 `SNOW_ALBEDO` is the only ground colour in this file, and it is the single biggest desert lever in my scope: it sets the below horizon LUT colour, a large share of the SH ambient, and therefore shadow fill colour everywhere.
- Lines 263 to 275, `_irradianceUp()`: SH irradiance for an up normal, using bands 0, 1, 6, 8 with constants 0.886227, 0.511664, -0.247708, -0.429043.
- Lines 277 to 286, `bake()`: sets `sunDir`, `sunIntensity` (the scaled value), and `groundBounce` on both LUTs and renders each. Comment warns `setColor3` is required, `setVector3` would write NaN.
- Lines 295 to 342, `projectSH()`: CPU readback of the 64x32 LUT, 2048 texels. Per texel solid angle weight `sin(theta) * (2 PI / W) * (PI / H)`, direction from lat-long, real SH basis bands 0 to 2, accumulate RGB into `sh[c * 4 + channel]`. The solar disc is kept out of the bake shader, so no spike enters this fit.
- Lines 345 to 371, `render(rig, time)`: wind direction to a vec2, then skybox uniforms. `skyScale` is camera maxZ times 0.5. `cloudAmount` is hardcoded 0.55 at line 357, the only hardcoded look value in the render path. Ridge uniforms: `sunRadiance`, `shR`, `ambientIntensity`, `ridgeAmp` from `S.showMountains ? S.mountainHeight : 0`. Fog uniforms pass straight from settings: `fogDensity`, `fogHeightFalloff`, `fogStart`, `aerialStrength`.
- Lines 374 to 387: `dispose()`, module temps `_shBasis`, `_irrTmp`, `_wind`, and `SNOW_ALBEDO = [0.83, 0.86, 0.91]` with its comment.

### src/shaders/skyBake.fragment.wgsl

21 lines. Includes noise and atmosphere, takes `vUV`, uniforms `sunDir`, `sunIntensity`, `groundBounce`. Converts UV to a direction with `latLongToDir`, calls `nishitaSky`, writes RGBA with alpha 1. No colour constants. No step 2 change.

### src/shaders/sky.vertex.wgsl

21 lines. Scales box position by `skyScale`, adds camera position, passes raw position as `vDir`, forces clip z to `clip.w * 0.999999` so the sky sits at the far plane. No colour constants. No step 2 change.

### src/shaders/lib/atmosphere.wgsl

- Lines 19 to 32, constants: `EARTH_R` 6360000, `ATMOS_R` 6420000, `H_RAYLEIGH` 8000, `H_MIE` 1200, `BETA_R` vec3f(5.8e-6, 13.5e-6, 33.1e-6), `BETA_M` vec3f(21e-6) grey, `MIE_G` 0.76, `MS_BOOST` 1.5. These set sky hue, sun forward scatter, and the sun to sky ratio. All frozen in step 2, see the frozen list.
- Lines 36 to 53: `raySphereFar`, `phaseRayleigh`, `phaseMie` (Henyey-Greenstein form).
- Lines 57 to 259, `nishitaSky(rayDir, sunDir, sunIntensity, groundBounce)`: origin 800 m above the surface. March length is atmosphere exit, clipped at the planet surface for downward rays. 32 view steps distributed by `t^2.5` (`DIST_POWER` 2.5) with true step widths, 8 light steps per view sample. Samples in planet shadow accumulate into `shadR` and `shadM` with view path attenuation only. Single scattering colour is `sunIntensity * (sumR * BETA_R * pr + sumM * BETA_M * pm)`. Multiple scattering adds an isotropic pass, `MS_BOOST` on Rayleigh, 0.4 on Mie, shadowed samples at `SHADOW_FILL` 0.5 weight, phase `1 / (4 PI)`. Below horizon handover mixes to `groundBounce` with `downT = 1 - smoothstep(-0.030, -0.005, rayDir.y)`. Final horizon treatment at lines 253 to 255: `grazing = 1 - smoothstep(0.0, 0.26, abs(rayDir.y))`, luminance weights vec3f(0.30, 0.42, 0.28), mix toward `pale * vec3f(0.97, 1.0, 1.06)` at `grazing * 0.82`. That tint vec3 is the second desert lever: today it pushes the grazing band pale and slightly cool. The sun warmth survives because disc, aureole, and forward lobe are added after the LUT.
- Lines 266 to 278: `dirToLatLong` and `latLongToDir`, the equirectangular projection pair. Bake, skybox, reflections, and aerial all share these, which is why fully hazed surfaces can match sky pixels exactly.
- Lines 284 to 306, `aerialTransmittance`: height falloff extinction integrated in closed form along the segment, `fogStart` subtracted from distance first, returns transmittance 0 to 1.
- Lines 323 to 327, `aerialNearSky`: short path inscatter colour. View direction tilted up by 0.42, LUT sampled at mip 3. Keeps short haze on the cool dome colour.
- Lines 358 to 373, `aerialInscatterSky`: exact mip 0 LUT sample in the view direction, near colour plus forward lobe `phaseMie(mu, 0.62) * 5.5`, lobe added at 0.16 times `sunColor`, whole inscatter crossfaded by `smoothstep(0.55, 0.995, ext)`. At full extinction a hazed surface equals the sky pixel beside it. No colour constants to change here: inscatter warms automatically when the LUT warms, so haze, far terrain, and ridge feet all follow the two LUT levers with zero extra edits.
- Lines 386 to 404, `applyAerial`: transmittance to extinction `ext = clamp(1 - pow(t, strength), 0, 1)`, inscatter from the function above, mix. Callers found by grep: snow, char, crystal, fur, spray, wake, water fragment shaders, plus `shadeRidge` using the two halves directly.

### src/shaders/lib/ridge.wgsl

Geometry and shadow only. Zero colour constants in the whole file, so step 2 touches nothing here. Ridge colour lives in `shadeRidge` in the sky fragment shader.

- Lines 35 to 37, `ridgeCeiling(amp)`: `amp * 1.05`, the march early out bound.
- Lines 46 to 137, `ridgeField(p, amp)`: height plus analytic gradient at a world XZ, authored in kilometres. Bowl excludes a 7 km disc, smoothstep to 13 km, so the march never starts inside rock. Massif envelope from 2 octave `fbmd` decides where a range exists at all, with gaps and saddles. Domain warp by two `noised` fields at 1.35 strength, gradient ignores the warp Jacobian by design. Peaks from two `ridgedd` stacks, 4 octaves at 0.30 scale weighted 0.78, 3 octaves at 1.05 scale weighted 0.22. Crest sharpening `raw^3 * 0.55 + raw * 0.45`. Envelope floor `e = 0.06 + 0.94 * env` keeps low foothills in the gaps. Returns height and gradient scaled by bowl and amp.
- Lines 140 to 142, `ridgeDrop(d)`: earth curvature drop `d * d / 12742000`, about 50 m at 25 km.
- Lines 144 to 150, `RidgeHit` struct: hit flag, horizontal distance, world height, normal, world XZ.
- Lines 157 to 241, `ridgeMarch(camPos, dir, amp)`: horizontal step direction and slope from the view ray. `D_NEAR` 5500, `D_FAR` 45000, 18 geometric steps. Ceiling early out for climbing rays. Crossing state primed from a real sample at `D_NEAR`, starting inside a near face returns a hit at `D_NEAR`. Crossing distance interpolated between steps. Normal from the field gradient at the hit.
- Lines 254 to 268, `ridgeShadow(pos, height, sunDir, amp)`: 4 steps toward the sun starting at 420 m, step times 2.6 each round, hard 0 or 1 result. Guards flat sun and sun below horizon by returning 1.

### src/shaders/sky.fragment.wgsl

- Lines 1 to 31: includes noise, atmosphere, shading, ridge. Varying `vDir`, `skyLUT` sampler, 13 uniforms. Note the ridge inscatter call at line 126 passes `sunRadiance` into the `sunColor` parameter of `aerialInscatterSky`. Ground materials pass a normalised sun colour through `applyAerial`. The ridge lobe therefore runs hotter than the ground lobe. Existing behaviour, frozen in step 2, flagged for a later look.
- Lines 40 to 131, `shadeRidge(hit, dir)`: slope mask `snowMask` from `1 - N.y`, smoothstep 0.46 to 0.80. Albedo mixes rock vec3f(0.052, 0.055, 0.066) at line 52 and snow vec3f(0.855, 0.885, 0.945) at line 53. Wrapped diffuse `wrapDiffuse(dot(N, L), mix(0.15, 0.62, snowMask))`, direct term albedo over PI times `sunRadiance` times diffuse times `ridgeShadow`. Subsurface from shared `snowSubsurface` at strength 0.45, scaled by albedo and `mix(0.5, 1.0, shadow)`. Sky fill from `shIrradiance(N, shR)` times `ambientIntensity`. Own bounce term at 0.30 weight, up facing SH, gated by `snowMask`. Aerial: same `aerialTransmittance` and `aerialInscatterSky` the ground uses, hit position rebuilt as vec3f(pos.x, height, pos.y). Lines 52 and 53 are the third desert lever. The wrap value 0.62 and the subsurface call encode snow translucency; both stay frozen in step 2, so a backlit range will still glow like snow until a later step retunes material behaviour. If employee 9 retunes `snowSubsurface` tint in lib/shading, the ridge follows automatically because the function is shared.
- Lines 133 to 202, `main`: direction normalised, LUT sampled at mip 0. Ridge march only when `ridgeAmp > 1.0` and `dir.y` between -0.050 and 0.230, painting below the horizon so near terrain occludes the range feet. Solar disc: `mu > cos(0.0046)`, limb darkening `pow(max(0, 1 - r*r*0.72), 0.42)`, added at `sunColor * sunIntensity * 42.0 * limb`. Aureole: `pow(max(0, mu), 1400) * 5.5 + pow(max(0, mu), 64) * 0.28`, added at `sunColor * sunIntensity * aureole * 0.5`. Cirrus lines 179 to 199: high plane projection `1 / max(0.06, dir.y)`, wind drift `time * 0.004`, rotation into wind frame, x stretched 0.28, 4 octave `fbmd`, smoothstep 0.06 to 0.34, horizon and zenith fades, times `cloudAmount`. Cloud colour line 197 mixes vec3f(0.52, 0.60, 0.74) toward `sunColor * 1.35` by `sunLit * 0.75` where `sunLit = pow(max(0, mu * 0.5 + 0.5), 3)`. Final mix at `cloud * 0.62`, cloud colour scaled by `0.55 + sunIntensity * 0.06`. Line 197 base colour is the fourth desert lever.

### Colour bearing constants in scope, complete list

| Location | Constant | Role |
|---|---|---|
| sky.js line 387 | `SNOW_ALBEDO [0.83, 0.86, 0.91]` | Ground bounce into LUT and SH |
| atmosphere.wgsl line 255 | `vec3f(0.97, 1.0, 1.06)` | Grazing horizon pale tint |
| sky.fragment line 52 | rock `vec3f(0.052, 0.055, 0.066)` | Ridge steep faces |
| sky.fragment line 53 | snow `vec3f(0.855, 0.885, 0.945)` | Ridge gentle faces |
| sky.fragment line 197 | cirrus base `vec3f(0.52, 0.60, 0.74)` | Cloud colour away from sun |
| sky.js line 357 | `cloudAmount 0.55` | Cirrus coverage, hardcoded |

That is the whole list. Every other number in scope is sun, scattering physics, geometry, or sampling.

## Sun values frozen list

Step 2 changes none of these. Values are the defaults in `src/core/settings.js` plus every sun linked constant in my files.

### Settings defaults, employee 3 owns the file, listed here as frozen inputs

- `sunAzimuth` 118 degrees
- `sunElevation` 13.0 degrees
- `sunIntensity` 4.2
- `sunTempWarm` 1.0
- `ambientIntensity` 1.0
- `ambientBlue` 1.0, note: grep finds no consumer in src, only the settings entry and its schema row. Dead value today. Leave it alone in step 2.
- `fogDensity` 0.0072, `fogHeightFalloff` 0.045, `fogStart` 24, `aerialStrength` 1.0
- `windDirection` 42, `windStrength` 1.0, `showMountains` true, `mountainHeight` 2150

### sky.js sun chain

- `SUN_SCALE_BASE` 5.5, line 35
- Initial placeholders, overwritten by `syncFromSettings()` before solve and render: `sunDir` (0, 0.2, 1), `sunColor` (1, 0.85, 0.66), `sunRadiance` (1, 1, 1), `sunScale` 1
- Dirty threshold 1e-6 per component
- Kasten-Young coefficients 0.50572, 96.07995, exponent -1.6364, air mass cap 40, floor term 1e-3
- `tauR` [0.0464, 0.108, 0.265], `tauM` 0.0252
- LUT sizes 512x256 and 64x32, SH 9 coefficients, solve rounds 3 plus final bake
- Derived at defaults, computed from the code above: `sunDir` about (0.8603, 0.2250, -0.4574), zenith angle 77.0 degrees, air mass about 4.367, transmittance about (0.7315, 0.5590, 0.2816), `sunScale` 23.1, `sunRadiance` about (16.90, 12.91, 6.51), `sunColor` about (1.0, 0.7642, 0.3850)

### atmosphere.wgsl scattering chain

- `EARTH_R` 6360000, `ATMOS_R` 6420000, origin height 800
- `H_RAYLEIGH` 8000, `H_MIE` 1200
- `BETA_R` vec3f(5.8e-6, 13.5e-6, 33.1e-6), `BETA_M` vec3f(21e-6, 21e-6, 21e-6), Mie extinction factor 1.1 in both tau terms
- `MIE_G` 0.76, `MS_BOOST` 1.5, multiple scattering Mie weight 0.4, `SHADOW_FILL` 0.5, isotropic phase `1 / (4 PI)`
- `STEPS` 32, `LIGHT_STEPS` 8, `DIST_POWER` 2.5
- Below horizon handover smoothstep edges -0.030 and -0.005
- Grazing band smoothstep edges 0.0 and 0.26, desaturation weight 0.82, luminance weights vec3f(0.30, 0.42, 0.28). Only the tint vec3 beside these changes in step 2.
- Aerial: near sky tilt 0.42, mip 3.0, forward lobe `phaseMie(mu, 0.62) * 5.5`, lobe weight 0.16, crossfade smoothstep 0.55 to 0.995

### sky.fragment sun drawing and ridge shading

- Disc angular radius 0.0046 rad, limb coefficients 0.72 and 0.42, disc gain 42.0
- Aureole powers 1400 and 64, gains 5.5 and 0.28, overall factor 0.5
- Ridge band gate `dir.y` -0.050 to 0.230, `ridgeAmp > 1.0`
- Ridge slope smoothstep 0.46 to 0.80, wrap diffuse mix 0.15 to 0.62, subsurface strength 0.45, shadow mix 0.5 to 1.0, bounce weight 0.30
- Cirrus shape numbers: plane clamp 0.06, drift 0.004, x stretch 0.28, smoothstep 0.06 to 0.34, fades 0.0 to 0.22 and 0.55 to 1.0 at 0.45, sunlit power 3, sun colour gain 1.35, mix 0.75, brightness 0.55 plus `sunIntensity * 0.06`, final mix 0.62. Only the base colour vec3 changes in step 2.

### ridge.wgsl geometry

- Ceiling factor 1.05, bowl 7000 to 13000 m, massif scale 0.10, warp scale 0.26 at strength 1.35, peak scales 0.30 and 1.05, weights 0.78 and 0.22, crest curve 0.55 and 0.45, envelope floor 0.06
- March `D_NEAR` 5500, `D_FAR` 45000, 18 steps, curvature divisor 12742000
- Shadow march start 420 m, 4 steps, growth 2.6

## Exact step 2 desert colour diff, as text

Design intent in one paragraph: keep the blue Rayleigh dome and the frozen low warm sun, warm everything the ground and the horizon contribute. Sand bounce replaces snow bounce, so ambient fill and below horizon LUT go warm tan and darker, strongest in blue. The grazing horizon tint flips from cool pale to warm pale, so the anti-sun horizon reads as dust haze. Ridge faces take the same sand albedo as the terrain target, with warm rock on steep faces. Cirrus base goes warm pale and coverage drops, since desert sky at this sun angle carries less cloud. Haze needs no edit: inscatter reads the warmed LUT, so far terrain, ridge feet, and sky stay on one colour.

Value choices, with reasons:

- Ground bounce `[0.60, 0.44, 0.27]`: original bounce sits at about 0.97 times the terrain snow albedo 0.855, 0.885, 0.945. Keeping that ratio against a terrain sand target of 0.62, 0.45, 0.28 gives 0.60, 0.44, 0.27. Coordination rule: if employee 9 lands a different base sand albedo, scale these three numbers to 0.97 times theirs and use their exact vec3 on the ridge line. One sand albedo across terrain, ridge, and bounce is what keeps the horizon seam invisible.
- Horizon tint `vec3f(1.06, 1.0, 0.90)`: mirror of the current cool tint around 1.0, same magnitude, warm direction. Desaturation weight stays 0.82, so the band stays pale and gains a tan cast.
- Ridge rock `vec3f(0.075, 0.058, 0.042)`: same dark value range as current rock, hue rotated from blue grey to warm brown grey, slightly lifted so steep faces hold detail against bright sand.
- Ridge sand `vec3f(0.62, 0.45, 0.28)`: identical to the terrain sand target above.
- Cirrus base `vec3f(0.62, 0.58, 0.52)`: warm pale grey, close in luminance to the current base, blue lead removed. Sunlit side already mixes toward `sunColor * 1.35`, unchanged.
- `cloudAmount` 0.55 to 0.35: the one coverage value in the diff. It is hardcoded in sky.js, so no settings change. Diff guard may drop this single line and the rest of the diff still stands.

```diff
--- a/src/render/sky.js
+++ b/src/render/sky.js
@@ -255,5 +255,5 @@
         this.groundBounce.set(
-            SNOW_ALBEDO[0] * er * k,
-            SNOW_ALBEDO[1] * eg * k,
-            SNOW_ALBEDO[2] * eb * k
+            SAND_ALBEDO[0] * er * k,
+            SAND_ALBEDO[1] * eg * k,
+            SAND_ALBEDO[2] * eb * k
         );
@@ -356,3 +356,3 @@
         m.setVector2("windDir", _wind);
-        m.setFloat("cloudAmount", 0.55);
+        m.setFloat("cloudAmount", 0.35);
 
@@ -385,3 +385,3 @@
 
-/** Fresh snow reflects most of what hits it, slightly more at the blue end. */
-const SNOW_ALBEDO = [0.83, 0.86, 0.91];
+/** Desert sand reflects far less than snow, strongest at the red end. */
+const SAND_ALBEDO = [0.60, 0.44, 0.27];
--- a/src/shaders/lib/atmosphere.wgsl
+++ b/src/shaders/lib/atmosphere.wgsl
@@ -254,3 +254,3 @@
     let pale = dot(col, vec3f(0.30, 0.42, 0.28));
-    col = mix(col, vec3f(pale) * vec3f(0.97, 1.0, 1.06), grazing * 0.82);
+    col = mix(col, vec3f(pale) * vec3f(1.06, 1.0, 0.90), grazing * 0.82);
 
--- a/src/shaders/sky.fragment.wgsl
+++ b/src/shaders/sky.fragment.wgsl
@@ -51,4 +51,4 @@
 
-    let rock = vec3f(0.052, 0.055, 0.066);
-    let snow = vec3f(0.855, 0.885, 0.945);
+    let rock = vec3f(0.075, 0.058, 0.042);
+    let snow = vec3f(0.62, 0.45, 0.28);
     let albedo = mix(rock, snow, snowMask);
@@ -196,3 +196,3 @@
         let sunLit = pow(max(0.0, mu * 0.5 + 0.5), 3.0);
-        let cloudCol = mix(vec3f(0.52, 0.60, 0.74), uniforms.sunColor * 1.35, sunLit * 0.75);
+        let cloudCol = mix(vec3f(0.62, 0.58, 0.52), uniforms.sunColor * 1.35, sunLit * 0.75);
         col = mix(col, cloudCol * (0.55 + uniforms.sunIntensity * 0.06), cloud * 0.62);
```

Diff size: 3 files, 10 changed lines, including the rename of `SNOW_ALBEDO` to `SAND_ALBEDO` at its 3 use sites and its declaration. The rename hunk can be dropped by diff guard with the value change kept under the old name; the rename is there so the next reader trusts the constant. Variable names `snow` and `snowMask` in `shadeRidge` stay as they are in step 2 to keep the diff colour only.


## Expected result and risks for the step 2 screenshot

- Overall frame gets darker and warmer. Ground bounce drops about 28 percent in red, 49 percent in green, 70 percent in blue before iteration. Combined with employee 9 terrain albedo dropping from about 0.9 to about 0.5 average, ambient fill falls a lot. Tonemap stays frozen in step 2 per employee 15, so judge hue and seams at this gate. Brightness compensation belongs to a later step with employee 3 and 15. Raising `sunIntensity` to compensate would break the frozen sun rule and the sun to sky ratio.
- Shadow colour: sky fill from the SH still carries blue dome light, ground bounce now adds warm tan from below. Expect warm shadows with a cool top edge. Pure blue shadows would mean the bounce change did not land. Pure brown shadows would mean the dome contribution got swamped.
- Horizon away from the sun: pale tan band under a blue dome. Watch for an olive or green stripe, which would mean the grazing desaturation is fighting the new tint, and watch for a dark notch just above the horizon, which the march distribution was built to prevent and this diff does not touch.
- Far terrain edge and ridge feet: fully hazed pixels should match sky pixels beside them with no visible line, since inscatter and skybox read the same warmed LUT. A visible seam points at employee 9 albedo mismatch against the coordination rule above.
- Looking into the sun: disc, aureole, and forward haze unchanged in strength. Ridge backlit glow stays snow-like because wrap diffuse and subsurface are frozen. Note it in the screenshot review, fix it in a later material step.
- Cirrus: thinner coverage, warm pale away from sun, warm lit toward sun. Watch that clouds still read against the blue dome and have not gone muddy.
- Dustier air is a later step. Raising `BETA_M` or `H_MIE` for desert dust would change sky brightness, horizon warmth, and the balance against the CPU sun extinction `tauM`, so it belongs with step 4 shader work on a green playable game, with its own screenshot gate.

## Coordination notes

- Employee 9, Sand Palette: base sand albedo is the shared number. This report assumes vec3f(0.62, 0.45, 0.28). Confirm or replace, then scale bounce to 0.97 times the agreed value.
- Employee 3, Settings Defaults: no settings change requested from sky. Sun and atmosphere defaults frozen as listed. `ambientBlue` appears to have no consumer.
- Employee 15, Tonemap and Bloom: frozen at step 2. Expect a darker frame at the gate for the reasons above.
- Employee 29, Diff Guard: 3 files, colour constants only, plus the optional rename hunk and the single `cloudAmount` line, each droppable on its own.
