# r9-032 Underside shading: flat black slab

## Verdict

The belly reads as a flat black slab because four multipliers stack on the
one face that receives zero direct sun. Effective groove albedo including
AO is 0.059, matching the brief figure of 0.055. The fix raises hide
albedo, lifts the groove floor and belly AO, adds a warm sand bounce term,
gives the belly a shadow floor for wrapped diffuse, and frees the rim
from full shadow gating. All values below target exposure 0.105 with
AgX and contrast 1.14, and all edits sit inside the worm material and
worm geometry, ready for the single planned commit. Surf gating stays a
separate lane; this note covers readability once the worm is up and the
camera sits low or underneath.

## Evidence

- `src/core/settings.js:22-25,96-97`: sun elevation 13 degrees,
  sunIntensity 4.2, ambientIntensity 1.0, exposure 0.105, contrast 1.14.
  A belly normal of (0,-1,0) gives NdotL = -sin(13 deg) = -0.225.
- `src/worm/worm.js:19-24`: slot 0 hide albedo (0.170, 0.112, 0.070),
  roughness 0.86. Slot 1 head rim (0.250, 0.158, 0.095). Slot 2 mouth
  (0.105, 0.038, 0.028). Slot 3 teeth (0.320, 0.290, 0.240).
- `src/shaders/worm.fragment.wgsl:60`: groove multiplier floor 0.55 at
  groove centre, footprint faded by line 59.
- `src/shaders/worm.fragment.wgsl:62-64`: dust mixes toward
  (0.30, 0.20, 0.11) by clamp(N.y) * 0.45, so belly dust weight is 0.
  Line 64 belly factor is 0.90. This term costs only 10 percent; the
  larger losses sit in groove, AO, wrap, and shadow gating.
- `src/worm/wormGeometry.js:42-43`: body AO is 0.85 + 0.15 * cy, so the
  belly vertex AO is 0.70 and the crown AO is 1.00.
- Effective belly groove albedo: 0.170 * 0.55 * 0.90 * 0.70 = 0.059.
  Effective belly plate albedo: 0.170 * 1.00 * 0.90 * 0.70 = 0.107.
- `src/shaders/worm.fragment.wgsl:74` with
  `src/shaders/lib/shading.wgsl:51-54`: wrapDiffuse(NdotL, 0.22) equals
  max(0, (-0.225 + 0.22) / 1.22^2) = 0 on the belly. Direct sun
  contributes exactly zero there. Specular at lines 75-80 also requires
  NdotL above 0, so the belly gets zero spec as well.
- `src/shaders/worm.fragment.wgsl:81-84`: ambient is the sole belly
  source. The bounce term reuses sky SH irradiance for an up normal at
  0.85 weight, giving a cool grey fill. Sunlit sand bounce is warm, with
  sand albedo (0.62, 0.43, 0.24) at `src/render/sky.js:387`. A cool fill
  on dark brown hide reads as grey black at exposure 0.105.
- `src/shaders/worm.fragment.wgsl:86-87`: rim carries three gates.
  pow(1 - NdotV, 3) zeroes the rim at belly centre, the NdotL gate leaves
  0.387 on the belly silhouette, and the shadow multiplier drives the
  self-shadowed underside rim toward zero. The silhouette edge therefore
  vanishes exactly where the slab needs separation from dark sand.
- `src/shaders/worm.fragment.wgsl:48`: backface normals flip toward the
  camera, and `src/worm/worm.js:62` sets backFaceCulling false. During a
  camera clip inside the tube, N.y flips sign, so dust, belly factor, and
  upBounce all invert. Shading values below assume the camera stays
  outside the tube; the clip fix belongs to the camera lane.

## Exact proposed change

### 1. Hide albedo, `src/worm/worm.js:20-21`

```js
0.300, 0.205, 0.135, 0.82,   // slot 0 hide, was 0.170, 0.112, 0.070, 0.86
0.360, 0.240, 0.150, 0.70,   // slot 1 head rim, was 0.250, 0.158, 0.095, 0.72
```

Slots 2 and 3 stay unchanged. Roughness 0.82 keeps the flank spec broad
under the existing specPow curve at `worm.fragment.wgsl:78-79`.

### 2. Belly AO, `src/worm/wormGeometry.js:43`

Change `0.85 + 0.15 * cy` to `0.92 + 0.08 * cy`. Belly AO rises from
0.70 to 0.84, crown AO stays 1.00.

### 3. Groove, dust, belly factor, `src/shaders/worm.fragment.wgsl:60-64`

```wgsl
if (slot == 0) { albedo *= mix(1.0, 0.68 + 0.32 * groove, grooveFade); }
let dust = clamp(N.y, 0.0, 1.0);
let belly = clamp(-N.y, 0.0, 1.0);
albedo = mix(albedo, vec3f(0.34, 0.24, 0.14), dust * 0.40 * f32(slot == 0));
albedo = mix(albedo, vec3f(0.34, 0.235, 0.14), belly * 0.28 * f32(slot == 0));
albedo *= 0.96 + 0.04 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
```

Groove floor rises from 0.55 to 0.68, keeping a 1.47 to 1 plate to
groove ratio. Belly sand film weight 0.28 gives the underside a warm
dust layer, mirroring the crown dust at weight 0.40. Belly factor rises
from 0.90 to 0.96.

New effective belly albedo including AO: plate 0.300 * 0.96 * 0.84 =
0.242, groove 0.242 * 0.68 = 0.165. Plate gain over current 0.107 is
2.26x, groove gain over current 0.059 is 2.80x.

### 4. Wrapped diffuse plus belly shadow floor, `worm.fragment.wgsl:68-74`

```wgsl
var shadow = 1.0;
if (NdotL > -0.4) {
    shadow = sunShadow(world, geoN, input.vViewDist, ign(input.position.xy) * 6.28318530718);
}
if (slot == 0) { shadow = mix(shadow, max(shadow, 0.35), belly); }
...
var color = albedo * INV_PI * sun * wrapDiffuse(NdotL, 0.42) * shadow;
```

Wrap width 0.42 gives wrapDiffuse(-0.225, 0.42) = 0.097 on the belly.
The 0.35 shadow floor applies through the belly weight only, so crown
and flank shadows keep full strength. With sun radiance near
(16.9, 13.0, 6.5) from sunIntensity 4.2, SUN_SCALE_BASE 5.5 at
`src/render/sky.js:35`, and 13 degree transmittance, belly direct leak
lands near 0.055 linear in red. Crown direct rises from roughly 0.37 to
0.52 linear in red, staying well under sunlit sand.

### 5. Warm sand bounce, `worm.fragment.wgsl:81-84`

```wgsl
var irradiance = shIrradiance(N, uniforms.shR) * uniforms.ambientIntensity;
let upBounce = clamp(-N.y * 0.5 + 0.5, 0.0, 1.0);
irradiance += (shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * 0.55
    + sun * vec3f(0.62, 0.43, 0.24) * 0.16)
    * uniforms.ambientIntensity * upBounce;
color += albedo * INV_PI * irradiance * ao;
```

Sky SH weight drops from 0.85 to 0.55 and a warm sand term joins it.
The sand term alone adds roughly 0.135 linear red on a belly plate
(0.300 / PI * 16.9 * 0.62 * 0.16 * 0.84). Combined belly plate total
sits near 0.20 to 0.28 linear, exposed value 0.021 to 0.029, visible
dark brown through the AgX toe. Groove sits at 0.68 of plate, a clear
ring read at close range, fading through grooveFade at distance.

### 6. Rim, `worm.fragment.wgsl:86-87`

```wgsl
let rim = pow(1.0 - NdotV, 2.5) * (0.35 + 0.65 * clamp(NdotL * 0.5 + 0.5, 0.0, 1.0));
color += sun * vec3f(0.34, 0.16, 0.06) * rim * 0.85 * mix(0.45, 1.0, shadow) * f32(slot == 0);
```

Exponent 2.5 widens the edge band, the gate floor 0.35 keeps belly
silhouette rim alive, and mix(0.45, 1.0, shadow) keeps 45 percent of rim
inside self-shadow. Belly silhouette rim peaks near 1.32 linear red,
exposed 0.139, a warm edge line under the bloom knee. Crown rim gains
modestly through the 0.85 multiplier.

## Top risk

The belly shadow floor plus warm bounce can flatten the tube into a
uniformly lifted cylinder during surf, erasing the roundness cue that
separates belly, flank, and crown. The belly weight confines the floor
to downward normals and groove contrast survives at 1.47 to 1, yet a
low camera looking along the body may still read washed. Mitigation
during the same commit: if the surf screenshot shows a flat underside,
drop the sand bounce coefficient from 0.16 to 0.11 and the shadow floor
from 0.35 to 0.25, keeping albedo, AO, groove, and rim values fixed.

## Test

1. Hold right-click surf until the worm fully emerges, then capture
   player POV screenshots at three angles: low side view of the flank,
   camera under the raised head section looking at the belly, and the
   standard surf chase view. View each screenshot at full size.
2. Sample pixels on belly plate, belly groove, belly silhouette rim,
   crown plate, and adjacent sunlit sand. Pass marks: belly plate
   display value at least 3x the current build, groove visibly darker
   than plate with ratio near 0.68 in linear terms, rim a continuous
   warm line along the underside silhouette, crown still darker than
   sunlit sand.
3. Ride a full surf run across a dune crest into terrain shadow. Pass
   marks: crown and flank shadows keep full depth, belly keeps ring
   readability inside shadow, zero flicker as stations pass overhead.
4. Toggle exposure slider 0.105 to 0.08 and 0.13 in settings. Pass
   marks: belly rings stay readable at 0.08, crown keeps colour at
   0.13, rim stays under bloom blowout at 0.13.
