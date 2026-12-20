# r9-040 Underside shading

## Verdict

The flat black slab is a lighting budget problem on the belly. Direct sun contributes zero there, the rim term gets multiplied by self shadow, dust contributes zero there, and ambient alone lands deep in the AgX toe at exposure 0.105. Lift belly albedo, groove floor, baked AO, and sand bounce together by roughly 5x in linear terms. Keep exposure at 0.105 and keep the top hide close to its current value, so sand brightness and sky balance stay untouched.

Note on the brief value: current code already carries slot 0 albedo 0.170, 0.112, 0.070. A value near 0.055 describes the crushed effective result after groove, belly, and AO multipliers. Lowering albedo further goes the wrong way.

## Evidence

- `src/worm/worm.js:19-20` slot 0 hide albedo is 0.170, 0.112, 0.070 with roughness 0.86. Slot 1 head is 0.250, 0.158, 0.095.
- `src/shaders/worm.fragment.wgsl:60` groove multiplier reaches 0.55 at groove centre, giving red channel 0.094 before later terms.
- `src/shaders/worm.fragment.wgsl:62-63` dust uses `clamp(N.y, 0.0, 1.0)`, so a downward belly normal receives zero sand dusting. Up facing hide mixes 45 percent toward 0.30, 0.20, 0.11.
- `src/shaders/worm.fragment.wgsl:64` belly factor is 0.90 at N.y = -1 and 1.00 at N.y = 1. Small on its own, and it stacks with every other belly penalty.
- `src/worm/wormGeometry.js:43` baked AO is `0.85 + 0.15 * cy`, giving 0.70 at the belly and 1.00 at the top. `src/shaders/worm.fragment.wgsl:84` multiplies the full ambient term by this AO.
- `src/core/settings.js:22-25` sun elevation is 13.0 degrees, sun intensity 4.2, ambient intensity 1.0. A downward normal gives NdotL near -0.225.
- `src/shaders/worm.fragment.wgsl:74` direct diffuse uses wrap 0.22. The wrap term at NdotL -0.225 is negative and clamps to zero. Specular at line 79 also requires NdotL above zero.
- `src/shaders/worm.fragment.wgsl:81-84` ambient is the only belly light: SH irradiance for the downward normal plus 0.85 times up irradiance, scaled by albedo over pi and by AO 0.70.
- `src/shaders/worm.fragment.wgsl:86-87` rim carries a 0.39 sun facing factor at the belly, then multiplies by shadow. Self shadowing on the underside drives that shadow term toward zero, so the silhouette edge loses its warm separation exactly where the camera sits under the worm.
- `src/core/settings.js:96` exposure is 0.105. Estimated belly plate red radiance near 0.14 linear becomes roughly 0.015 after exposure, before contrast and AgX. Groove centre sits near 0.008 exposed. The groove ratio exists in linear space and still reads as one black mass after the toe curve and grain.
- Surf gating already exists in `src/worm/worm.js` through `_emerge`, `surfActive`, and `mesh.isVisible`. Shading values here apply once the worm rises during right click surf.

## Exact proposed change

Apply all five edits in the single planned commit. Values are tuned as a set.

1. `src/worm/worm.js:20` slot 0 albedo and roughness:
   `0.300, 0.205, 0.130, 0.78`
   Slot 1, 2, and 3 stay unchanged. Top hide rises only modestly because dust already mixes the top toward 0.30, 0.20, 0.11.

2. `src/shaders/worm.fragment.wgsl:60` groove floor:
   `albedo *= mix(1.0, 0.68 + 0.32 * groove, grooveFade);`
   Plate to groove ratio becomes 1.47 to 1. The groove stays legible at close range and stops crushing into the toe.

3. `src/shaders/worm.fragment.wgsl:62-64` dust reach and belly lift:
   ```wgsl
   let dust = clamp(N.y, 0.0, 1.0);
   albedo = mix(albedo, vec3f(0.34, 0.23, 0.13), (0.10 + 0.35 * dust) * f32(slot == 0));
   albedo *= 1.25 - 0.25 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
   ```
   Belly receives 10 percent sand dusting and a 1.25 lift. Top receives 45 percent dusting and a 1.00 factor. Flank sits between those values with a smooth gradient.

4. `src/worm/wormGeometry.js:43` baked AO:
   `0.92 + 0.08 * cy`
   Belly AO becomes 0.84. Top AO stays 1.00.

5. `src/shaders/worm.fragment.wgsl:74, 83, 86-87` wrap, bounce, and rim:
   ```wgsl
   var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, 0.38) * shadow;
   irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
       * uniforms.ambientIntensity * 1.60 * upBounce * vec3f(1.15, 0.95, 0.72);
   let rim = pow(1.0 - NdotV, 2.2) * max(clamp(NdotL * 0.5 + 0.5, 0.0, 1.0), 0.35);
   color += sun * vec3f(0.30, 0.13, 0.04) * rim * 0.90 * mix(0.35, 1.0, shadow) * f32(slot == 0);
   ```
   Warm bounce tint imitates sand reflection from below. Rim keeps 35 percent strength inside self shadow, so the underside silhouette separates from sky and dune. Wrap 0.38 softens the flank terminator. Direct belly light still depends on the shadow lookup, so ambient and rim carry the underside fix.

Combined belly plate gain: albedo and lift give about 2.45x, bounce gives about 1.7x on the ambient share, AO gives 1.2x. Total lands near 5x linear. Exposed belly plate red moves from roughly 0.015 toward roughly 0.07, and groove centre moves toward roughly 0.048. That range reads as dark brown hide with visible rings under AgX at exposure 0.105.

## Top risk

Overcorrection turns menace into a pale grey brown tube and flattens the flank gradient, especially with rim at 0.90 and bounce at 1.60 stacking on the silhouette. Watch the flank first during review. If the flank glows, cut rim to 0.70 before touching albedo, since rim is the only term with a shadow floor.

## Test

1. Lock exposure 0.105, ambient 1.0, sun elevation 13.0. Hold right click surf from spawn and capture three frames: belly from below at 4 m, flank at 8 m, top hide at 8 m.
2. Sample belly plate and groove centre pixels in the below frame. Pass range: plate sRGB roughly 35 to 55 in red, groove roughly 22 to 38, plate to groove ratio at least 1.25 in display values.
3. Check silhouette edge against sky in the flank frame. Pass condition: a continuous warm rim line along the underside edge with no halo band wider than a few pixels.
4. Check top hide against lit sand in the same frame. Pass condition: hide stays clearly darker than sand and keeps a brown hue, with dust visible on up facing plates.
5. Release surf and confirm the worm sinks and hides. Shading edits must leave emergence behaviour unchanged.
