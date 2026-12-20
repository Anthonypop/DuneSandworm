# R9-039 Underside shading

## Verdict

The flat black slab is a lighting stack problem on the belly, and the surf gating plus camera work from the other lanes still has to land for the spawn view. Shading alone can make the underside read as hide with plates, dust on the flanks, and a warm silhouette edge at exposure 0.105. The fix lifts the belly about 2.6x in linear radiance while keeping the worm darker than sunlit sand, and it frees the rim from the self-shadow term that currently kills it exactly where the eye needs separation.

## Evidence

- Hide albedo slot 0 is `0.170, 0.112, 0.070` with roughness `0.86` in `src/worm/worm.js:20`. Sand albedo is `0.62, 0.42, 0.24` in `src/shaders/snow.fragment.wgsl:320`, so the hide starts at roughly one quarter of sand reflectance.
- Groove darkening multiplies albedo down to `0.55` at groove centre in `src/shaders/worm.fragment.wgsl:60`. Belly groove albedo lands near `0.084, 0.055, 0.035` after the belly factor at line 64. The brief figure of 0.055 matches the green channel at groove centre.
- Sun elevation is 13 degrees in `src/core/settings.js:22`. A true underside normal gives NdotL near -0.225. Wrapped diffuse with wrap 0.22 at `src/shaders/worm.fragment.wgsl:74` evaluates to zero there, using the formula in `src/shaders/lib/shading.wgsl:51-54`. Direct sun contributes nothing to the belly.
- Specular is gated on NdotL above zero at `src/shaders/worm.fragment.wgsl:75`, so the belly gets zero specular too.
- Ambient is the only belly light, from lines 81-84 of the same shader. Vertex AO at the belly is `0.85 + 0.15 * (-1) = 0.70` from `src/worm/wormGeometry.js:43`, and AO multiplies the ambient term only, so the ambient-only belly takes the full AO hit while the sunlit top barely notices it.
- Dust keys on `clamp(N.y, 0, 1)` at line 62, so the whole lower flank and belly receive zero dust. The belly factor at line 64 spans only 0.90 to 1.00, too weak to model form across the tube.
- Rim at lines 86-87 multiplies by `shadow`. The underside sits in its own shadow, so the rim term collapses on the silhouette that faces the camera during an overhead pass. The NdotL gate also cuts the rim to about 0.39 of full strength on the belly before shadow applies.
- Exposure is `0.105` with contrast `1.14` in `src/core/settings.js:96-97`, tuned so sunlit sand near 12 linear lands at AgX 0.79. Belly radiance sits far down the AgX toe, and the contrast power about middle grey pushes it further toward black. Groove contrast survives as a ratio while its absolute step falls under visible threshold.
- Back faces render with flipped normals via line 48 and `backFaceCulling = false` at `src/worm/worm.js:62`. During camera clipping the far inner wall can pick up dust and belly terms from the flipped normal, which adds to the slab read. Camera collision remains the primary fix for that view.

## Exact proposed change

Apply all values together in the single commit. Each value assumes the others.

1. `src/worm/worm.js:20-21` albedo table:
   - Slot 0 hide: `0.260, 0.175, 0.110, 0.78` (was `0.170, 0.112, 0.070, 0.86`). Roughness 0.78 widens the flank specular a little for form.
   - Slot 1 head: `0.340, 0.220, 0.135, 0.68` (was `0.250, 0.158, 0.095, 0.72`), keeping the head readable against the body.
   - Slots 2 and 3 stay unchanged.
2. `src/shaders/worm.fragment.wgsl:60` groove floor: `0.68 + 0.32 * groove` (was `0.55 + 0.45 * groove`). Plate to groove ratio becomes 1.47, and the absolute groove step grows because the whole belly lifts.
3. `src/shaders/worm.fragment.wgsl:62-64` dust and belly gradient:
   - `let dust = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);`
   - `albedo = mix(albedo, vec3f(0.38, 0.26, 0.14), dust * dust * 0.38 * f32(slot == 0));` Dust now reaches the flanks at about 0.095 mix weight and stays at zero on the belly centre.
   - `albedo *= 0.78 + 0.22 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);` Belly keeps a clear value step under the flank while the albedo lift carries absolute brightness.
4. `src/worm/wormGeometry.js:43` vertex AO: `0.92 + 0.08 * cy` (was `0.85 + 0.15 * cy`). Belly AO rises from 0.70 to 0.84.
5. `src/shaders/worm.fragment.wgsl:74` wrapped diffuse: wrap `0.38` (was `0.22`), plus a diffuse shadow floor for slot 0 only:
   - `let diffShadow = mix(shadow, max(shadow, 0.22), f32(slot == 0));`
   - `var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, 0.38) * diffShadow;`
   - Belly direct leak becomes small and warm, about 5 percent of top direct, enough to separate plate faces by angle.
6. `src/shaders/worm.fragment.wgsl:82-83` sand bounce ambient:
   - `let upBounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);`
   - `irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * vec3f(1.84, 1.36, 0.88) * upBounce * upBounce;`
   - The vector replaces the scalar `0.85`. Magnitude at the belly is about 1.6x with a warm sand tint, and the squared falloff confines the lift to downward normals so the top keeps its current balance.
7. `src/shaders/worm.fragment.wgsl:86-87` rim freed from self-shadow:
   - `let rim = pow(1.0 - NdotV, 2.2) * (0.35 + 0.65 * clamp(NdotL * 0.5 + 0.5, 0.0, 1.0));`
   - `color += sun * vec3f(0.34, 0.16, 0.06) * rim * 0.85 * f32(slot == 0);`
   - Shadow factor removed. Belly silhouette rim rises from near zero to a visible warm edge, and the sun side keeps the stronger rim.

Combined belly lift estimate: albedo 1.53x, belly gradient 0.87x, AO 1.20x, bounce ambient about 1.65x, giving roughly 2.6x linear on plate faces and about 3.2x at groove centres. Top of the tube lifts mainly through albedo and dust, roughly 1.4x, preserving the top to belly value order.

## Top risk

The unshadowed rim plus the diffuse shadow floor can halo against bright sand and read as a glowing outline during a close overhead pass, especially with bloom at 0.22 in `src/core/settings.js:98`. If the halo shows, cut rim strength from 0.85 to 0.55 first and keep the ambient lift, since ambient carries the hide read and rim only carries separation.

## Test

Hold right-click surf, ride one straight run, and capture three frames at exposure 0.105 with default sun: belly overhead pass, flank three-quarter view, head ahead view. Pass criteria: groove rings visible on the belly at 5 to 15 m, flank dust gradient visible, warm rim separates the silhouette from sand, top stays darker than sunlit sand, head reads lighter than body. Repeat with the camera pitched up from under the body during emergence. Sample belly plate and groove pixels in the capture; groove should sit 25 to 35 percent under plate value in display space, and belly plate should clear pure black by a wide margin with a warm tint.
