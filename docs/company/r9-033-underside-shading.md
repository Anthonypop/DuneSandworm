# r9-033 underside shading

## Verdict

The belly reads as a flat black slab because five small cuts stack on the one
surface that gets almost zero direct sun. Lift the hide albedo, soften the
groove and AO cuts, raise the sand bounce term, and give the rim a shadow
floor. Keep global exposure at 0.105 and ambientIntensity at 1.0, since both
are tuned for the whole scene. Target result: belly plate luminance near 55
percent of the dusted top, groove floor near 68 percent of the plate beside
it, rim visible along the silhouette. Shading values alone carry this fix.
Spawn visibility, camera clipping, and scarf shape stay with their own lanes.

## Evidence

- Hide albedo slot 0 is `0.170, 0.112, 0.070`, roughness 0.86
  (src/worm/worm.js:20). Luminance is about 0.121 before any cut. The brief
  value 0.055 matches the effective belly value after the stack below, since
  no literal 0.055 exists in the worm files.
- Groove darkening multiplies albedo by `0.55 + 0.45 * groove`
  (src/shaders/worm.fragment.wgsl:60). A groove centre keeps 55 percent.
- Dust mixes toward `vec3f(0.30, 0.20, 0.11)` with weight `dust * 0.45`,
  where `dust = clamp(N.y, 0.0, 1.0)` (worm.fragment.wgsl:62-63). The belly
  gets zero dust. The top gets the full lift.
- Belly darkening multiplies albedo by 0.90 at `N.y = -1` and 1.00 at the top
  (worm.fragment.wgsl:64).
- Vertex AO is `0.85 + 0.15 * cy` (src/worm/wormGeometry.js:43), so belly AO
  is 0.70 and top AO is 1.00. Ambient colour multiplies by AO
  (worm.fragment.wgsl:84).
- Stacked belly factor at a groove centre: 0.55 groove x 0.90 belly x 0.70 AO
  = 0.347. Effective albedo luminance lands near 0.042. Plate centres land
  near 0.076. Both sit deep in the AgX toe at exposure 0.105
  (src/core/settings.js:96), with contrast 1.14 (settings.js:97) crushing
  the toe further.
- Direct sun on the belly is near zero. Sun elevation is 13 degrees
  (settings.js:22), so a down facing normal gives `NdotL` near -0.225.
  `wrapDiffuse(NdotL, 0.22)` at line 74 returns about 0. Specular requires
  `NdotL > 0.0` (worm.fragment.wgsl:75). Ambient carries the whole belly.
- Ambient is SH irradiance plus a bounce term at 0.85 strength weighted by
  `upBounce` (worm.fragment.wgsl:81-83), scaled by ambientIntensity 1.0
  (settings.js:25). This term is the only belly light source, and it then
  takes the 0.70 AO cut.
- The rim term multiplies by `shadow` (worm.fragment.wgsl:87). The belly
  self shadows, so the rim dies exactly where the silhouette needs it. The
  rim gate `clamp(NdotL * 0.5 + 0.5, 0.0, 1.0)` also caps belly rim at 0.39
  (worm.fragment.wgsl:86), and exponent 3.0 keeps the band very thin.

## Exact proposed change

Apply all six values together in the single commit. Each value alone reads
as noise at exposure 0.105.

1. src/worm/worm.js:20, slot 0 albedo `0.170, 0.112, 0.070, 0.86` becomes
   `0.240, 0.165, 0.108, 0.82`. Luminance rises 0.121 to 0.176, a 1.45x
   lift, hue preserved. Roughness 0.82 widens the flank specular slightly.
   Slots 1 to 3 stay untouched.
2. worm.fragment.wgsl:60, groove floor `0.55 + 0.45 * groove` becomes
   `0.68 + 0.32 * groove`. Groove contrast stays readable at 32 percent
   while the absolute floor rises 1.24x.
3. worm.fragment.wgsl:62-64, dust and belly terms become:
   `let dust = 0.18 + 0.82 * pow(clamp(N.y * 0.5 + 0.5, 0.0, 1.0), 1.5);`
   with mix weight `dust * 0.38`, and the belly line becomes
   `albedo *= mix(1.18, 1.0, clamp(N.y * 0.5 + 0.5, 0.0, 1.0)) * f32(slot == 0) + f32(slot != 0);`
   The 1.18 belly factor stands in for sand bounce onto the underside. The
   dust floor gives the belly a 7 percent mix toward sand colour, so the
   underside reads as dusty hide.
4. src/worm/wormGeometry.js:43, AO `0.85 + 0.15 * cy` becomes
   `0.92 + 0.08 * cy`. Belly AO rises 0.70 to 0.84, top stays 1.00.
5. worm.fragment.wgsl:83, bounce coefficient 0.85 becomes 1.35, tinted warm:
   `irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * 1.35 * upBounce * vec3f(1.15, 0.95, 0.75);`
6. worm.fragment.wgsl:74 and 86-87, add a shadow floor for underside diffuse
   and rim, keep specular on raw shadow:
   `let shadowFloor = max(shadow, 0.25 * clamp(-N.y, 0.0, 1.0));`
   Line 74 uses `wrapDiffuse(NdotL, 0.38) * shadowFloor`. Wrap 0.38 gives
   the belly a wrap value near 0.08, and the floor lets a quarter of it
   through. Rim becomes
   `let rim = pow(1.0 - NdotV, 2.2) * (0.35 + 0.65 * clamp(NdotL * 0.5 + 0.5, 0.0, 1.0));`
   with strength 0.85 and `shadowFloor` in place of `shadow`.

Combined belly lift: 1.45 albedo x 1.31 belly factor ratio x 1.20 AO ratio
x about 1.15 bounce ratio gives about 2.7x on plate centres and about 3.3x
at groove centres. The top rises about 1.3x from albedo and dust changes.
Belly to top ratio moves from about 0.25 to about 0.55. Groove to plate
ratio moves from 0.55 to 0.68, visible at the higher absolute level.

## Top risk

The 1.18 belly factor plus 1.35 warm bounce can flatten the cylinder read
and make the underside glow against shadowed sand at close range, especially
with the rim shadow floor adding edge light through self shadow. Watch the
flank gradient in the test capture. If the belly matches the flank, drop the
belly factor to 1.08 first and keep every other value.

## Test

Hold right click surf, ride until the body is overhead, capture three frames:
belly centre filling frame, flank with groove rings, silhouette against sky.
Pass criteria at exposure 0.105: groove rings visible across the belly,
belly clearly darker than the dusted top in the flank frame, warm rim line
along the silhouette, zero blown areas on the top. Repeat one capture with
the sun azimuth rotated 180 degrees in settings to confirm the rim floor
holds on the shadow side.
