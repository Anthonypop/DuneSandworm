# r9-037 underside shading

## Verdict

The flat black slab is a values stack inside the worm material. The belly gets zero direct sun, zero specular, a shadow-killed rim, and ambient multiplied by an effective green albedo of 0.055 at the groove. Lift hide albedo about 0.8 stop, add a sand-caked belly tint, floor body AO at 0.85, raise the bounce term from 0.85 to 1.15 with a warm tint, widen sun wrap for slot 0, and give the rim a shadow floor. Estimated belly plate red moves from sRGB 30/255 to 70/255 at exposure 0.105, groove red from 14/255 to 47/255, with sunlit sand still brighter near 123/255. Shading only here. Surf gating already exists in code, and camera clipping plus scarf behaviour stay with their own topics for the single commit.

## Evidence

- Hide albedo slot 0 is `0.170, 0.112, 0.070`, roughness `0.86`, at `src/worm/worm.js:19-24`. Slot 1 head band is `0.250, 0.158, 0.095`. Mouth slot 2 and teeth slot 3 sit on lines 22-23.
- Groove darkening multiplies slot 0 by `0.55 + 0.45 * groove` at `src/shaders/worm.fragment.wgsl:54-60`. Dust applies through `clamp(N.y, 0.0, 1.0)` on lines 62-63, so the belly receives zero dust. Line 64 then multiplies the belly by `0.90`. Effective groove belly albedo is R `0.170 * 0.55 * 0.90 = 0.084`, G `0.055`, B `0.035`. The brief figure 0.055 matches that green channel result. No literal 0.055 exists in the worm files.
- Body AO is baked as `0.85 + 0.15 * cy` at `src/worm/wormGeometry.js:43`, giving AO `0.70` at the belly and `1.00` at the crown. Ambient multiplies by that AO at `src/shaders/worm.fragment.wgsl:84`, so the ambient path green factor at a belly groove is `0.055 * 0.70 = 0.039` before irradiance and the `1 / pi` term.
- Sun elevation is 13 degrees at `src/core/settings.js:22`, ambient intensity `1.0` on line 25, exposure `0.105` on line 96, contrast `1.14` on line 97. A true belly normal gives `NdotL` near `-0.225`. Wrap diffuse with `w = 0.22` at `src/shaders/worm.fragment.wgsl:74` returns `max(0, (-0.225 + 0.22) / 1.22^2) = 0` per the formula at `src/shaders/lib/shading.wgsl:51-54`. Specular is gated on `NdotL > 0.0` at `src/shaders/worm.fragment.wgsl:75-79`, so specular contributes zero on the belly.
- Ambient on lines 81-84 adds SH irradiance for the surface normal plus `0.85 * upBounce` of up-facing SH irradiance, with `upBounce = 1` at the belly. The term is generous already. It loses against albedo, groove, belly factor, and AO stacked together.
- Rim on lines 86-87 uses `pow(1.0 - NdotV, 3.0)`, a gate of `clamp(NdotL * 0.5 + 0.5, 0.0, 1.0)` worth `0.387` at the belly, strength `0.60`, and a full `shadow` multiplier. The belly centre has `NdotV` near 1, so rim is zero across the slab face. At the silhouette the worm body occludes its own belly, shadow falls toward 0, and the rim dies at the exact edge where it should separate hide from sand.
- Normal flipping at `src/shaders/worm.fragment.wgsl:48` shades interior faces toward the camera, so a camera clipping inside the tube sees the same crushed belly values across the whole frame. Values help that view. Clip prevention belongs to the camera topic.
- Sun radiance works out near `16.9, 12.9, 6.5`: scale `4.2 * 5.5 = 23.1` from `src/core/settings.js:23`, `src/render/sky.js:35`, and `src/render/sky.js:169`, times atmospheric transmittance from `src/render/sky.js:186-192`. Sand albedo is `0.62, 0.42, 0.24` at `src/shaders/snow.fragment.wgsl:320`. Hide at `0.170` red sits 1.87 stops under sand before any belly multipliers.
- Surf gating is present in current code: mesh starts hidden at `src/worm/worm.js:39`, visibility follows `_emerge > 0.015` on line 145, and `_emerge` follows `ch.surfActive` on lines 224-235. This note changes shading values only and bundles into the one ordered commit.

## Estimate at exposure 0.105

Assumptions stated plainly: sky irradiance near 15 percent of direct-normal sun per the comment at `src/shaders/lib/atmosphere.wgsl:33-36`, ground bounce from sand albedo, AgX plus contrast `1.14` from `src/shaders/post/tonemap.fragment.wgsl:177-213`. Red channel only, green and blue land lower.

| Surface | Linear red now | sRGB red now | Linear red proposed | sRGB red proposed |
| --- | ---: | ---: | ---: | ---: |
| Belly plate | 0.208 | 30/255 | 0.558 | 70/255 |
| Belly groove | 0.114 | 14/255 | 0.324 | 47/255 |
| Crown hide | 0.550 | 69/255 | 0.910 | 94/255 |
| Sunlit sand | 1.560 | 123/255 | 1.560 | 123/255 |

Groove separation grows from 16 code values inside the AgX toe to 23 code values at a readable level. Belly plate stays about 1.5 stops under sunlit sand, so the worm keeps a dark read against the field.

## Exact proposed change

Two files. `src/worm/worm.js:19-24`, albedo table:

```js
const ALBEDO = new Float32Array([
  0.300, 0.198, 0.122, 0.80,
  0.360, 0.230, 0.135, 0.72,
  0.105, 0.038, 0.028, 0.95,
  0.320, 0.290, 0.240, 0.55,
]);
```

Slot 0 rises 1.76x, about 0.82 stop, and stays near half of sand albedo. Slot 1 rises with it so the head band keeps separation from the body. Mouth and teeth values stay fixed.

`src/shaders/worm.fragment.wgsl`, replace lines 60-64 with:

```wgsl
    let belly = clamp(-N.y, 0.0, 1.0) * f32(slot == 0);
    if (slot == 0) { albedo *= mix(1.0, 0.58 + 0.42 * groove, grooveFade); }
    // sand dusting reaches the flanks, caked sand lightens the belly
    let dust = pow(clamp(N.y * 0.5 + 0.5, 0.0, 1.0), 2.0);
    albedo = mix(albedo, vec3f(0.46, 0.32, 0.18), dust * 0.40 * f32(slot == 0));
    albedo = mix(albedo, vec3f(0.34, 0.225, 0.13), belly * 0.35);
    albedo *= 0.96 + 0.04 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
```

Dust target rises to `0.46, 0.32, 0.18` because the old target `0.30, 0.20, 0.11` would sit at or under the new hide albedo and vanish. Dust weight eases from `0.45` to `0.40` and reaches flanks at `0.25` weight through the squared term. Belly tint mixes 35 percent toward caked sand `0.34, 0.225, 0.13`. Belly darkening softens from `0.90` to `0.96`.

Line 65, AO floor for body hide only, mouth interior keeps its deep AO:

```wgsl
    var ao = clamp(input.vAux.y, 0.0, 1.0);
    if (slot == 0) { ao = max(ao, 0.85); }
```

Line 74, wider wrap plus a diffuse shadow floor for slot 0, so wrapped sun survives self-shadow at 25 percent:

```wgsl
    let wrap = select(0.22, 0.38, slot == 0);
    let diffShadow = select(shadow, mix(0.25, 1.0, shadow), slot == 0);
    var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, wrap) * diffShadow;
```

Wrap `0.38` gives belly diffuse factor `0.081` in place of zero, worth about `0.03` linear red after the shadow floor. Flank terminator softens with it.

Lines 82-83, bounce strength and warm sand tint:

```wgsl
    irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
        * uniforms.ambientIntensity * 1.15 * upBounce * vec3f(1.12, 0.96, 0.74);
```

Bounce rises from `0.85` to `1.15`. Tint `1.12, 0.96, 0.74` pushes the extra term toward sand bounce colour and away from sky blue, so the belly reads warm brown in shade.

Lines 86-87, rim width, gate, strength, and shadow floor:

```wgsl
    let rim = pow(1.0 - NdotV, 2.2) * clamp(NdotL * 0.5 + 0.65, 0.15, 1.0);
    color += sun * vec3f(0.30, 0.13, 0.04) * rim * 0.85 * mix(0.35, 1.0, shadow) * f32(slot == 0);
```

At a belly silhouette the rim adds about `0.81` linear red before tonemapping, falling to about `0.18` at `NdotV = 0.5`. Edge separation appears without a full-face veil.

Exposure, ambient intensity, sun settings, groove spacing `1.35` m, and groove fade stay untouched.

## Top risk

Combined lift could wash the crown and flanks toward sand value at distance, especially with aerial perspective adding haze on top. Crown estimate `94/255` against sand `123/255` leaves 29 code values of separation in red, and belly separation is larger. Rim shadow floor `0.35` could also draw a visible warm halo along the lower silhouette against bright sand. Both risks show in one screenshot and tune through two numbers, rim strength `0.85` and slot 0 albedo, with no structural change.

## Test

1. Load the game, confirm exposure reads `0.105` in settings, hold right-click surf until the worm fully emerges, and screenshot three views: belly overhead at spawn framing, flank side view, crown from behind the rider.
2. Sample pixels in each screenshot. Pass marks: belly plate red 60 to 80, belly groove red 40 to 55 with at least 15 code values between plate and groove, crown red 85 to 105, adjacent sunlit sand red above 110, rim visible as a 2 to 4 px warm edge along the lower silhouette.
3. Release surf and confirm the worm sinks and hides, then press again and confirm the head band reads lighter than the body and the mouth interior stays dark red with teeth unchanged.
4. Check a backlit flank against the sun for rim halo width. Halo wider than about 6 px or belly plate red above 90 means trim rim strength to `0.65` first, then slot 0 red to `0.270` if wash persists.
