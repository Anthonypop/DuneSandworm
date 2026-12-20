# r9-035 underside shading

## Verdict

The flat black slab is a shading stack-up. The belly receives zero direct sun, zero dust, the lowest baked AO on the body, and a groove term that darkens most of every ring. Ambient bounce carries the whole underside through a low albedo. Fix the underside terms locally in the worm shader plus slot 0 albedo. Keep exposure at 0.105 and keep global ambient untouched. This note covers shading only. Surf gating, head placement, and camera collision stay with their owners, and the combined change still lands as the single commit Anthony ordered.

## Evidence

- Hide albedo starts low against sand. Slot 0 is `0.170, 0.112, 0.070` with roughness `0.86` at `src/worm/worm.js:20`. Sand albedo is `0.62, 0.42, 0.24` at `src/shaders/snow.fragment.wgsl:320`. Hide red reflectance is 27 percent of sand before any darkening.
- The brief value 0.055 matches the groove floor in the green channel: `0.112 * 0.55 * 0.90 = 0.055`. The groove multiplier is `0.55 + 0.45 * groove` at `src/shaders/worm.fragment.wgsl:60`.
- The groove shape darkens the majority of each 1.35 m ring. `groove` rises over phase 0.00 to 0.16 and falls over phase 0.18 to 0.42 at `src/shaders/worm.fragment.wgsl:56-57`, so phase 0.42 to 1.00 sits at the 0.55 floor. That is 58 percent of the ring at maximum darkening, with a narrow bright crest.
- Dust skips the underside. Dust amount is `clamp(N.y, 0.0, 1.0) * 0.45` at `src/shaders/worm.fragment.wgsl:62-63`, giving 0.45 on top and 0.00 on the belly. Line 64 then scales belly albedo by 0.90 against 1.00 on top.
- Baked AO also bottoms out on the belly. Body AO is `0.85 + 0.15 * cy` at `src/worm/wormGeometry.js:43`, giving 0.70 at the belly, 0.85 at the flank, and 1.00 on top. Ambient multiplies by that AO at `src/shaders/worm.fragment.wgsl:84`.
- Direct sun is exactly zero at the belly. Sun elevation is 13 degrees at `src/core/settings.js:22`, so a down-facing normal gives `NdotL = -0.225`. Wrap is 0.22 at `src/shaders/worm.fragment.wgsl:74`, and `wrapDiffuse` clamps `(NdotL + w) / (1 + w)^2` at zero in `src/shaders/lib/shading.wgsl:51-54`. The sum is -0.005, so the belly sits just past the terminator. Specular also requires `NdotL > 0.0` at `src/shaders/worm.fragment.wgsl:75`.
- Ambient is therefore the only belly light. It combines `shIrradiance(N)` with an up-facing SH sample scaled by `0.85 * upBounce` at `src/shaders/worm.fragment.wgsl:81-84`. The 0.85 coefficient already exceeds the character bounce 0.40 at `src/shaders/char.fragment.wgsl:281-283`, so a global ambient raise is the wrong lever. The lift needs belly weighting.
- Rim exists at the silhouette and dies under self-shadow. Rim is `pow(1.0 - NdotV, 3.0)` gated by `clamp(NdotL * 0.5 + 0.5)` and multiplied by `shadow` and 0.60 at `src/shaders/worm.fragment.wgsl:86-87`. At the belly the gate is 0.39, and the shadow lookup runs because `NdotL > -0.4` at line 69. A self-shadowed underside loses the rim term entirely. Interior pixels away from the silhouette get near-zero rim from the cubic term, which leaves the slab interior featureless.
- Exposure context: `exposure: 0.105` at `src/core/settings.js:96`, applied at `src/shaders/post/tonemap.fragment.wgsl:177`, with contrast 1.14 about middle grey at lines 199-201. Contrast below middle grey crushes the belly further. Sun radiance at the default settings works out near `16.9, 12.9, 6.5` from `sunIntensity 4.2` at `src/core/settings.js:23`, `SUN_SCALE_BASE 5.5` at `src/render/sky.js:35`, and the air-mass attenuation at `src/render/sky.js:179-192`. Sunward flank direct red radiance is about 0.70, exposed 0.073. Belly direct is 0.00. The whole belly signal rides on ambient through effective albedo near `0.084, 0.055, 0.035` in grooves.
- Surf gating already exists in the current tree: `mesh.isVisible = false` at `src/worm/worm.js:39`, `_emerge` driven by `surfActive` at lines 224-228, and hide below 0.015 emergence at lines 231-234. Shading values here assume that gate plus the camera fix, and they target the underside seen during emergence and low-camera riding.

## Exact proposed change

Two files, values only, no new uniforms.

`src/worm/worm.js:20`, slot 0 hide:

```js
0.205, 0.138, 0.086, 0.80,
```

`src/shaders/worm.fragment.wgsl`, replace lines 54-64 groove, dust, and belly scaling with:

```wgsl
    let arc = input.vWorm.y;
    let groovePhase = fract(arc / 1.35);
    let grooveDist = min(groovePhase, 1.0 - groovePhase);
    let grooveDark = 1.0 - smoothstep(0.05, 0.13, grooveDist);
    let foot = max(length(dpdx(world)), length(dpdy(world)));
    let grooveFade = 1.0 - smoothstep(0.25, 1.2, foot);
    if (slot == 0) { albedo *= mix(1.0, 1.0 - 0.34 * grooveDark, grooveFade); }
    let belly = clamp(-N.y, 0.0, 1.0) * f32(slot == 0);
    let dust = clamp(N.y, 0.0, 1.0);
    albedo = mix(albedo, vec3f(0.30, 0.20, 0.11),
        (dust * 0.45 + belly * 0.22) * f32(slot == 0));
    albedo *= 0.96 + 0.04 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
```

Groove floor becomes 0.66 inside a narrow seam band about 0.18 m wide per 1.35 m ring. Plate area returns to full albedo. Plate to groove ratio is 1.52, readable once the absolute belly level rises. Belly dust mix 0.22 lifts belly plate albedo to about `0.217, 0.145, 0.089` after the 0.96 factor, against `0.153, 0.101, 0.063` today. Top dust stays 0.45.

`src/shaders/worm.fragment.wgsl`, replace lines 65-87 AO, direct, ambient, and rim handling with:

```wgsl
    let ao = clamp(input.vAux.y, 0.0, 1.0);
    let aoEff = mix(ao, 1.0, 0.55 * belly);
    let NdotL = dot(N, L);
    let NdotV = clamp(dot(N, V), 1e-4, 1.0);
    var shadow = 1.0;
    if (NdotL > -0.4) {
        shadow = sunShadow(world, geoN, input.vViewDist, ign(input.position.xy) * 6.28318530718);
    }
    let sun = uniforms.sunRadiance;
    let INV_PI = 0.31830988618;
    let shadowEff = mix(shadow, 0.85, 0.80 * belly * belly);
    var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, 0.30) * shadowEff;
    if (NdotL > 0.0) {
        let H = normalize(V + L);
        let NdotH = clamp(dot(N, H), 0.0, 1.0);
        let specPow = mix(90.0, 8.0, roughness);
        color += sun * pow(NdotH, specPow) * mix(0.10, 0.02, roughness) * NdotL * shadow;
    }
    var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
    let upBounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
    irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR)
        * uniforms.ambientIntensity * (0.85 * upBounce + 0.90 * belly * belly);
    color += albedo * INV_PI * irradiance * aoEff;
    let rim = pow(1.0 - NdotV, 3.0) * (0.30 + 0.70 * clamp(NdotL * 0.5 + 0.5, 0.0, 1.0));
    let rimShadow = mix(1.0, shadow, clamp(NdotL * 2.0 + 0.5, 0.0, 1.0));
    color += sun * vec3f(0.30, 0.13, 0.04) * rim * 0.30 * rimShadow * f32(slot == 0);
```

Value summary with intent:

- Wrap 0.22 to 0.30 gives belly wrap 0.044, a small warm terminator bleed. Sunward flank wrap moves 0.802 to 0.754, a 6 percent direct reduction that offsets part of the albedo raise.
- `shadowEff` floors belly direct shadow at 0.85 with weight 0.80, standing in for sand bounce arriving from below. Flank and top keep the real shadow value because belly is 0 there.
- Bounce coefficient at the belly becomes `0.85 + 0.90 = 1.75`, against 0.85 today. Flank stays 0.425 and top stays 0, so the lift lands only where the slab reads.
- `aoEff` lifts belly AO 0.70 to 0.865. Flank and top AO stay as baked.
- Rim coefficient 0.60 to 0.30 with a 0.30 gate floor and shadow decoupling at low `NdotL`. Belly silhouette rim red radiance becomes about 0.87, exposed 0.091, visible against the belly interior and below sunlit sand. Sunward flank rim halves from exposed red 0.315 to about 0.158, cutting halo and bloom risk.
- Combined belly plate ambient lift is roughly 2.2x to 2.6x depending on the SH split between the two irradiance terms. Groove pixels lift about 1.7x from albedo alone, since the narrow seam replaces the broad 0.55 floor.

## Top risk

Double-counted bounce. The SH lower hemisphere already carries ground bounce radiance from the sky bake, and the existing 0.85 term adds a second bounce proxy on top. Raising the belly coefficient to 1.75 plus the shadow floor could make the underside glow against the sky during emergence, reading as a lit ceiling. The belly-squared weighting confines the risk to down-facing hide, and the rim coefficient cut offsets edge brightness. Pixel sampling in the test decides whether 0.90 holds or drops to 0.60.

## Test

1. Spawn with no input. Confirm the worm stays hidden, per the surf gate at `src/worm/worm.js:231-234`.
2. Hold right-click surf, ride 5 seconds, release. Confirm emergence, riding, and sink-away all run with the new shading and no shader compile errors in console.
3. During emergence, screenshot a low camera angle showing underside, flank, top, and adjacent sand in one frame at default settings, exposure 0.105.
4. Sample pixels from the screenshot. Targets: belly plate luminance 35 to 55 percent of adjacent sunlit sand, groove seam 60 to 70 percent of belly plate, rim edge brighter than belly plate and dimmer than sunlit sand, top hide within 25 percent of its pre-change value.
5. Orbit to the anti-sun side and repeat the sample. Belly plate should stay readable through ambient and dust alone.
6. Pull the camera back past 30 m. Groove contrast should fade smoothly through `grooveFade` with no shimmering bands.
7. If belly plate exceeds 55 percent of sand, drop the belly bounce addend 0.90 to 0.60 first, then re-sample before touching albedo.
