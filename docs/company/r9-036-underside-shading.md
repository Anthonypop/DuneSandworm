# R9-036 Underside shading

## Verdict

The flat black slab comes from stacked multipliers on a dark hide, plus zero direct light and a shadow-gated rim on the belly. Fix locally in the worm material. Keep exposure 0.105, sun, and global ambient untouched, since sand already sits correctly at that exposure (`src/core/settings.js:93-96`, `src/core/settings.js:25`).

## Evidence

- Hide albedo slot 0 is `0.170, 0.112, 0.070`, roughness `0.86` (`src/worm/worm.js:19-24`). Sand albedo is `0.62, 0.42, 0.24` (`src/shaders/snow.fragment.wgsl:320`), roughly 3.6x brighter in red before any lighting term runs.
- Groove floor multiplies albedo by `0.55` at groove centre (`src/shaders/worm.fragment.wgsl:55-60`).
- Dust lift applies only to up-facing hide: `dust = clamp(N.y, 0.0, 1.0)`, mix factor `dust * 0.45` toward `vec3f(0.30, 0.20, 0.11)` (`src/shaders/worm.fragment.wgsl:62-63`). Belly receives zero dust lift.
- Belly darkening factor is `0.90` at `N.y = -1` (`src/shaders/worm.fragment.wgsl:64`). Small alone, costly in the stack.
- Baked AO at the belly vertex is `0.85 + 0.15 * cy = 0.70` at `cy = -1` (`src/worm/wormGeometry.js:38-40`), and AO multiplies the whole ambient term (`src/shaders/worm.fragment.wgsl:65`, `src/shaders/worm.fragment.wgsl:84`).
- Effective belly groove red albedo in the ambient term: `0.170 * 0.55 * 0.90 * 0.70 = 0.059`. That matches the reported near-0.055 slab value. Belly plate red is `0.170 * 0.90 * 0.70 = 0.107`.
- Direct sun on a pure belly normal: sun elevation is 13 degrees (`src/core/settings.js:21`), so `NdotL` is about `-0.225`. `wrapDiffuse(NdotL, 0.22)` returns `max(0, (-0.225 + 0.22) / 1.488)`, effectively zero (`src/shaders/worm.fragment.wgsl:74`, `src/shaders/lib/shading.wgsl:51-54`). Specular is gated on `NdotL > 0.0` (`src/shaders/worm.fragment.wgsl:75-79`).
- Ambient is the only belly light: SH irradiance plus an up-facing bounce term at `0.85 * upBounce`, where `upBounce = 1.0` on the belly (`src/shaders/worm.fragment.wgsl:81-84`). The term exists and already runs stronger than the character version at `0.40` (`src/shaders/char.fragment.wgsl:280-285`). Albedo and AO crush its output.
- Rim is multiplied by `shadow` and by `clamp(NdotL * 0.5 + 0.5)`, about `0.39` on the belly, with `pow(1.0 - NdotV, 3.0)` falloff (`src/shaders/worm.fragment.wgsl:86-87`). Self-shadow on the underside drives the silhouette edge to zero, removing the last shape cue.
- Back faces render with flipped normals (`src/worm/worm.js:66`, `src/shaders/worm.fragment.wgsl:47`), so camera-inside views also shade with inverted dust and belly factors. Camera containment belongs to the camera topic; shading values here assume an outside view.

## Exact proposed change

One commit, three files, values only plus two small shader terms.

1. `src/worm/worm.js:20-21` ALBEDO:
   - Slot 0 hide: `0.300, 0.205, 0.130, 0.82` (from `0.170, 0.112, 0.070, 0.86`).
   - Slot 1 head rim: `0.340, 0.220, 0.135, 0.70` (from `0.250, 0.158, 0.095, 0.72`).
   - Slots 2 and 3 unchanged.
2. `src/shaders/worm.fragment.wgsl:60` groove: `0.55 + 0.45 * groove` becomes `0.40 + 0.60 * groove`. Plate to groove ratio rises from 1.8:1 to 2.5:1, and groove belly red stays near its current dark value while plates lift.
3. `src/shaders/worm.fragment.wgsl:63` dust: target `vec3f(0.44, 0.32, 0.19)`, factor `dust * 0.50`. Top hide effective red lands near `0.37`, still well under sand red `0.62`.
4. `src/shaders/worm.fragment.wgsl:64` belly gradient: `0.72 + 0.28 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0)`. Belly factor `0.72`, flank `0.86`, top `1.00`. The stronger gradient reads as roundness once the albedo lift pays for it. Belly plate red before AO: `0.300 * 0.72 = 0.216`, versus current `0.153`.
5. `src/worm/wormGeometry.js:40` baked AO: `0.92 + 0.08 * cy`. Belly AO `0.84`, top AO `1.00`.
6. `src/shaders/worm.fragment.wgsl:82-84` belly ambient lift, slot 0 only:
   - `upBounce` coefficient `0.85` becomes `1.20`.
   - Add before line 84: `let belly = clamp(-N.y, 0.0, 1.0); irradiance *= 1.0 + 0.90 * belly * f32(slot == 0);`
   - Combined belly plate ambient gain: albedo stack `0.216 * 0.84 / 0.107` is about `1.70x`, times irradiance `1.90x`, total about `3.2x` before the upBounce coefficient change. Groove belly gains about `2.3x` and keeps its dark ratio against plates.
7. `src/shaders/worm.fragment.wgsl:74` wrap: `wrapDiffuse(NdotL, mix(0.22, 0.36, f32(slot == 0)))`. Belly wrap value moves from `0` to about `0.073`, giving faint direct modelling on flanks and lower belly wherever shadow permits.
8. `src/shaders/worm.fragment.wgsl:86-87` rim: `pow(1.0 - NdotV, 2.2)`, gate `clamp(NdotL * 0.5 + 0.65, 0.0, 1.0)`, colour `vec3f(0.38, 0.19, 0.07) * 0.90`, shadow factor `mix(0.30, 1.0, shadow)`. Silhouette edge survives self-shadow at 30 percent strength.

Expected read at exposure 0.105: belly plates about 3x current linear value, grooves holding near current darkness with 2.5:1 contrast, top hide up about 0.6 stop with visible dust colour, rim visible around the underside silhouette, sand and sky unchanged.

## Top risk

Belly ambient lift at `1.90x` plus albedo lift can wash the underside into a pale tube and erase the groove read at distance, where `grooveFade` already fades groove contrast by footprint (`src/shaders/worm.fragment.wgsl:58-60`). Mitigation sits in the test thresholds below: tune the `0.90` belly coefficient first, in `0.15` steps, before touching albedo again.

## Test

1. Hold right-click surf at spawn, screenshot from the default camera, then orbit under the body and screenshot the belly, flank, and top in one session. Repeat with the pre-change build for a matched pair.
2. Sample linear pixel values on belly plate and adjacent groove: plate mean should land 2.5x to 3.5x the old value, plate to groove ratio at least 2.2:1 at close range.
3. Sample top hide and nearby sand: top hide gain stays under 0.75 stop, sand values identical between builds, confirming exposure and global ambient stayed fixed.
4. Check the underside silhouette against sand and sky: rim visible along both flanks, head rim slot 1 readable against the mouth interior.
5. Release surf and confirm the worm sinks and hides, then re-press and confirm emergence shading matches the first press. Shading change must stay independent of the surf gate (`src/worm/worm.js:226-243`).
