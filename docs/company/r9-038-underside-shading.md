# R9-038 Underside shading

## Verdict

The belly slab is a value-stack problem. Four small multipliers crush the underside into the AgX toe at exposure 0.105, and every rescue term (wrap diffuse, specular, rim) is gated off exactly where the belly faces the camera. Fix the stack in the worm material only. Keep global exposure 0.105 and global ambientIntensity 1.0 untouched, since the sand and character already sit correctly on those values. Shading also cannot fix the spawn visibility or the camera clip. Current code already surf-gates emergence (`src/worm/worm.js:43`, update path near line 215 onward), so the shading values below assume the worm appears only while right-click surf is held, per Anthony order, and they land inside the same single commit.

## Evidence

- Hide albedo slot 0 is `(0.170, 0.112, 0.070)`, roughness 0.86 (`src/worm/worm.js:20`). Head slot 1 is `(0.250, 0.158, 0.095)` at line 21. Mouth slot 2 and teeth slot 3 sit at lines 22-23.
- Groove darkening multiplies slot 0 by `0.55 + 0.45 * groove` (`src/shaders/worm.fragment.wgsl:60`). Groove trough belly green lands at `0.112 * 0.55 * 0.90 = 0.055`. That matches the brief figure of 0.055.
- Dust applies only to up-facing hide: `dust = clamp(N.y, 0, 1)` and mix factor `dust * 0.45` toward `(0.30, 0.20, 0.11)` (lines 62-63). Belly receives zero dust lift.
- Belly darkening `0.90 + 0.10 * clamp(N.y * 0.5 + 0.5)` (line 64) spans only 0.90 at belly centre to 0.95 at the flank. That 5 percent gradient carries almost no form reading across the curved underside.
- Vertex AO is `0.85 + 0.15 * cy` (`src/worm/wormGeometry.js:43`), so belly centre AO is 0.70 and top AO is 1.00. Ambient at line 84 multiplies by this AO, adding a further 30 percent belly cut.
- Sun elevation is 13 degrees (`src/core/settings.js:22`), so `sunDir.y = 0.225` and belly centre `NdotL = -0.225`. Wrap diffuse with w 0.22 (line 74) gives `max(0, (-0.225 + 0.22) / 1.488) = 0`. Direct sun contribution at belly centre is exactly zero.
- Specular requires `NdotL > 0` (line 75). Belly specular is zero.
- Shadow lookup runs while `NdotL > -0.4` (lines 69-71), so the self-shadowed underside samples shadow near 0. Rim at lines 86-87 multiplies by that shadow value, and its `clamp(NdotL * 0.5 + 0.5)` gate gives 0.39 at belly centre. Rim also needs `pow(1 - NdotV, 3)`, which is near 0 across the flat interior of the slab facing the camera. Interior pixels get no rim at all, and silhouette pixels get rim multiplied by self-shadow.
- Ambient is the only surviving belly term: SH irradiance plus an up-facing SH sample scaled by `0.85 * upBounce` (lines 81-84), where upBounce reaches 1.0 at belly centre (line 82). The 0.85 coefficient already exceeds the character bounce coefficient of 0.40 in `src/shaders/char.fragment.wgsl` near line 283. Raising ambient further lifts a flat field and preserves the slab look. The missing piece is warm sand bounce with a gradient, plus a brighter albedo for ambient to act on.
- Backface normal flip at line 48 plus `backFaceCulling = false` (`src/worm/worm.js` material setup) means a camera inside the tube shades interior walls with flipped normals. That interior view will still read flat after this fix. Camera collision belongs to the camera employee scope.
- Exposure is 0.105 with contrast 1.14 (`src/core/settings.js:96-97`). Contrast about middle grey pushes belly values deeper into the toe. Estimated belly plate red sits near 0.20 linear before exposure, roughly 0.021 after exposure, while sunlit sand sits near 1.5 linear. The belly runs about 2.9 stops under sand, and groove troughs run a further 0.86 stops under plates. Both land in the crushed toe, so plate and groove merge into one black mass.

## Exact proposed change

All values land in three files inside the single commit. Global settings stay unchanged.

### 1. `src/worm/worm.js` lines 20-21, albedo table

```js
0.300, 0.205, 0.130, 0.80,   // slot 0 hide, was 0.170, 0.112, 0.070, 0.86
0.380, 0.250, 0.155, 0.70,   // slot 1 head, was 0.250, 0.158, 0.095, 0.72
```

Slots 2 and 3 keep current values. Mouth darkness preserves head contrast against the lifted hide.

### 2. `src/worm/wormGeometry.js` line 43, vertex AO

```js
0.92 + 0.08 * cy   // was 0.85 + 0.15 * cy
```

Belly centre AO rises from 0.70 to 0.84. Top AO stays 1.00.

### 3. `src/shaders/worm.fragment.wgsl`

Groove floor, line 60. Plate to groove ratio drops from 1.82 to 1.47, and absolute groove brightness rises with the new albedo:

```wgsl
if (slot == 0) { albedo *= mix(1.0, 0.68 + 0.32 * groove, grooveFade); }
```

Dust and belly gradient, lines 63-64. Dust colour brightens, dust mix eases so hide colour still shows on top, and the belly gradient widens from 5 percent to 18 percent across the underside curve:

```wgsl
albedo = mix(albedo, vec3f(0.38, 0.27, 0.15), dust * 0.38 * f32(slot == 0));
albedo *= 0.82 + 0.18 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
```

Wrap and shadow floor, lines 68-74. Move the upBounce definition above the direct term, widen wrap to 0.35, and give the diffuse term a shadow floor that fades in only on down-facing hide. Specular keeps full shadow:

```wgsl
let upBounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
let diffuseShadow = mix(shadow, max(shadow, 0.30), upBounce);
var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, 0.35) * diffuseShadow;
```

Warm sand bounce, after line 83. Squared upBounce concentrates bounce at belly centre and falls off toward the flanks, which restores curvature reading. Tint follows the sand albedo ratio `(0.62, 0.43, 0.24)` scaled into sun units:

```wgsl
irradiance += sun * vec3f(0.045, 0.028, 0.012) * upBounce * upBounce;
```

Rim, lines 86-87. Wider lobe, softer shadow dependence, higher gate floor, lower peak coefficient so the top silhouette stays under bloom threshold:

```wgsl
let rim = pow(1.0 - NdotV, 2.5) * clamp(NdotL * 0.5 + 0.65, 0.0, 1.0);
color += sun * vec3f(0.30, 0.13, 0.04) * rim * 0.34 * mix(0.40, 1.0, shadow) * f32(slot == 0);
```

### Expected result at exposure 0.105

Belly plate lift stacks to roughly 2.2x: albedo 1.76x, belly factor 0.91x, AO 1.20x, warm bounce about 1.13x, plus a small wrap contribution through the shadow floor. Belly plate red moves from near 0.20 linear to near 0.44 linear, about 0.046 after exposure. Groove trough red moves from near 0.11 linear to near 0.30 linear. Plate to groove separation holds at 1.47x, roughly 0.55 stops, visible in the AgX mid-toe. Top hide red albedo after dust moves from 0.229 to 0.330, keeping the back clearly brighter than the belly and clearly darker than sunlit sand. Belly silhouette rim red lands near 0.37 linear, close to belly plate value, so the edge separates from sky and sand through hue and value together.

## Top risk

Double-counted bounce. The SH ambient already contains baked ground bounce from the sky solve, and the new warm term adds a second bounce layer on top of the existing 0.85 up-facing SH sample. If the baked SH ground term is stronger than estimated here, the belly could wash out toward sand colour and lose separation from the dune behind it, especially at grazing angles during surf. Mitigation inside the test below: sample belly pixels against adjacent sand and cut the warm term to `(0.030, 0.019, 0.008)` if belly red exceeds 55 percent of neighbouring sand red.

## Test

1. Spawn with no surf input. Confirm zero worm pixels on screen. This checks the surf gate stays intact inside the same commit.
2. Hold right-click surf, ride 5 seconds, capture a screenshot with the worm overhead and belly facing camera. Sample pixels: belly plate, groove trough, top hide, adjacent sunlit sand. Pass criteria: groove to plate ratio between 0.60 and 0.75 in display values, belly plate display red at least 3x the pre-fix capture, belly red under 55 percent of sand red, top hide brighter than belly plate.
3. Orbit to a flank view during surf. Confirm a visible brightness gradient from belly centre to flank and a warm rim line along the lower silhouette, with no bloom halo on the top silhouette.
4. Release surf and confirm the worm sinks and disappears. Re-press surf and confirm emergence shading matches the first capture, with no brightness pop between presses.
5. Regression check on character and sand in the same frame. Their values must match the pre-fix capture within screenshot noise, since global exposure and ambient stay unchanged.
