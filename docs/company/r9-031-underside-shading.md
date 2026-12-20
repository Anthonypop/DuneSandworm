# R9-031 Underside shading

## Verdict

The black slab is a stacked-multiplier problem in the worm shader. Five separate terms each take a cut from the belly, and the one term meant to save the silhouette gets multiplied by the shadow map. Fix the stack in the worm material only. Leave exposure, global ambient, sun, and sand values untouched. This change rides in the single surf-gate commit Anthony ordered, and it only matters once the worm appears under held right-click surf.

## Evidence

1. Base hide albedo is already dark against sand. `src/worm/worm.js:20` sets slot 0 hide to `0.170, 0.112, 0.070` with roughness `0.86`. Sand albedo sits at `0.62, 0.42, 0.24` in `src/shaders/snow.fragment.wgsl:320`. Hide red channel starts at 27 percent of sand red channel.
2. Groove darkening covers most of the hide and leaves the groove itself bright. `src/shaders/worm.fragment.wgsl:57` builds `groove` as a narrow pulse, mean value 0.22 across one 1.35 m ring period. Line 60 then multiplies albedo by `0.55 + 0.45 * groove`. Plate body away from the pulse gets 0.55. Pulse core gets 1.00. Mean factor across a ring is 0.649. The visual result is a dark tube with a thin bright stripe every 1.35 m, plus a 35 percent mean albedo loss.
3. Dust lifts the top and skips the belly. Line 62 sets `dust = clamp(N.y, 0.0, 1.0)`, and line 63 mixes toward `vec3f(0.30, 0.20, 0.11)` at strength `dust * 0.45`. Belly normal `N.y = -1` receives zero dust. Top receives a 45 percent mix toward a colour brighter than the hide itself. The dorsal to belly gap widens from both ends.
4. Belly darkening and baked AO take two more cuts. Line 64 multiplies albedo by `0.90` at the belly and `1.00` at the top. `src/worm/wormGeometry.js:43` bakes AO as `0.85 + 0.15 * cy`, so belly AO is 0.70 and top AO is 1.00. AO multiplies the ambient term at `worm.fragment.wgsl:84`, and ambient is the only light source reaching the belly. See point 5.
5. Direct sun, specular, and rim all vanish on the underside. Sun elevation is 13 degrees (`src/core/settings.js:22`), so a belly normal gives `NdotL` near `-0.225`. `wrapDiffuse(NdotL, 0.22)` at line 74 returns 0 at that angle. Specular at line 75 requires `NdotL > 0.0`. Rim at lines 86 to 87 carries a `clamp(NdotL * 0.5 + 0.5)` gate worth 0.39 at the belly, then multiplies by `shadow`, and the belly sits inside its own shadow lookup from lines 69 to 71. Rim contribution at the underside silhouette lands at or near zero exactly where edge separation matters most.
6. Ambient is generous on paper and still loses. Lines 81 to 84 add SH irradiance for the surface normal plus `0.85 * upBounce` of up-facing SH irradiance, with `upBounce = 1` at the belly. That sum then multiplies albedo over PI and AO 0.70. Effective belly albedo after groove mean, belly factor, and AO has luminance near 0.050, matching the 0.055 figure in the brief. At exposure `0.105` (`src/core/settings.js:96`) with contrast `1.14` (line 97) and the AgX curve, that luminance renders as flat black with groove contrast crushed inside it.
7. Smooth radial normals finish the slab look. `wormGeometry.js:42` gives pure tube normals with zero groove relief, so albedo bands carry all ring structure. Once albedo contrast crushes at the toe of the curve, the underside holds zero readable structure.

## Exact proposed change

Four files stay untouched. Two files change: `src/worm/worm.js` and `src/shaders/worm.fragment.wgsl`, plus one AO value in `src/worm/wormGeometry.js`.

### `src/worm/worm.js` line 20 to 21

```js
0.340, 0.225, 0.140, 0.82,   // slot 0 hide, was 0.170, 0.112, 0.070, 0.86
0.360, 0.240, 0.145, 0.72,   // slot 1 head band, was 0.250, 0.158, 0.095, 0.72
```

Slots 2 and 3 keep current values. Mouth interior stays dark. Teeth stay pale.

### `src/shaders/worm.fragment.wgsl` lines 60 to 64

```wgsl
if (slot <= 1) { albedo *= mix(1.0, 1.0 - 0.42 * groove, grooveFade); }
let dust = 0.16 + 0.84 * clamp(N.y, 0.0, 1.0);
albedo = mix(albedo, vec3f(0.46, 0.32, 0.18), dust * 0.38 * f32(slot <= 1));
albedo *= mix(1.15, 0.95, clamp(N.y * 0.5 + 0.5, 0.0, 1.0));
```

Groove core factor becomes 0.58 against plate factor 1.00, a 0.79 stop groove dip with correct polarity. Mean ring factor rises from 0.649 to 0.908. Dust reaches the belly at a 6 percent mix, flank near 22 percent, top at 38 percent, toward a sand tone close to terrain albedo. The vertical gradient flips sign: belly albedo gains 15 percent, top gives back 5 percent, a pale-belly countershade that compensates for zero direct sun underneath. Slot 1 joins groove and dust so the head band at arc under 1.4 m (`wormGeometry.js:41`) matches hide shading with zero seam.

### `src/worm/wormGeometry.js` line 43

```js
mat, 0.92 + 0.08 * cy, arc, a, r
```

Belly AO rises from 0.70 to 0.84. Top AO stays 1.00. Mouth and teeth AO values stay as authored.

### `src/shaders/worm.fragment.wgsl` lines 74, 84, 86, 87

```wgsl
var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, 0.30) * shadow;
color += albedo * INV_PI * irradiance * ao * mix(1.0, 1.15, f32(slot <= 1));
let rim = pow(1.0 - NdotV, 3.0) * (0.35 + 0.65 * clamp(NdotL * 0.5 + 0.5, 0.0, 1.0));
color += sun * vec3f(0.30, 0.13, 0.04) * rim * 0.22 * mix(0.35, 1.0, shadow) * f32(slot <= 1);
```

Wrap rises 0.22 to 0.30 for a softer flank terminator. Ambient gains a worm-local 1.15 multiplier on hide and head slots; global `ambientIntensity` at `settings.js:25` stays 1.0, so terrain, character, and sky keep their current balance. Rim gets a 0.35 floor on both its sun gate and its shadow factor, with coefficient trimmed 0.60 to 0.22 so lit silhouette edges stay controlled. Estimated belly rim red radiance at the silhouette is near 0.23 linear, comparable to belly ambient, giving a warm edge line against bright sand.

### Predicted result at exposure 0.105

Effective belly albedo luminance rises from near 0.050 to near 0.26 before AO, a gain near 2.3 stops after AO and ambient multiplier. Belly ambient red radiance estimates near 0.59 linear against sunlit sand red near 1.46 linear, so the underside reads as dark warm hide at roughly 40 percent of sand brightness. Groove cores sit 0.79 stops under plate body, visible through the AgX toe. Top hide keeps a similar albedo to belly after dust and gradient, then direct sun separates it upward. Sun-facing flank stays the brightest hide region through wrap diffuse.

## Top risk

Overshoot into a pale, washed worm. The combined lift is large because five stacked cuts unwind at once, and the SH irradiance magnitude under the belly carries estimation error in the numbers above. A belly landing brighter than shadowed sand would break the creature read and flatten the head against terrain. Mitigation order if screenshots show washout: drop the ambient multiplier 1.15 to 1.00 first, then trim slot 0 albedo red 0.340 to 0.300, holding groove depth 0.42 and rim values steady so structure survives the trim.

## Test

1. Hold right-click surf, ride until the worm fully emerges, then capture three frames at exposure 0.105 with default sun: camera low looking up at the belly against sand, camera side-on at flank height showing head and first 15 m of body, camera above showing dorsal dust and grooves.
2. Sample pixels in the belly frame. Pass marks: belly plate luminance between 25 and 50 percent of adjacent sunlit sand luminance, groove core at least 25 percent darker than neighbouring plate, rim edge visible along the lower silhouette across the full body length in frame.
3. Check the head frame for a shading seam at arc 1.4 m and for mouth interior staying dark against the lifted head band.
4. Release surf and confirm the worm submerges and hides, then re-press and confirm shading values hold across a second emergence. Shading change must ship inside the same single commit as the surf gate.
