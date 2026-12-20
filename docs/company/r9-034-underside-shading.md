# R9-034 Underside shading

## Verdict
The flat black slab is a values problem inside the worm shader. The belly receives zero direct sun, zero specular, a shadow-killed rim, and ambient multiplied by an effective albedo near 0.055 in the green channel. Raising hide albedo one stop, strengthening the sand bounce term, lifting belly AO, and freeing the rim from full shadow gives a readable dark brown underside at exposure 0.105 while keeping the worm darker than sunlit sand. This note covers shading only. Spawn gating, camera clipping, and scarf behaviour belong to their own topics and stay untouched here.

## Evidence
- Hide albedo slot 0 is `0.170, 0.112, 0.070, roughness 0.86` at `src/worm/worm.js:20`. Head slot 1 is `0.250, 0.158, 0.095, 0.72` at `src/worm/worm.js:21`.
- Groove darkening multiplies slot 0 by `0.55 + 0.45 * groove` at `src/shaders/worm.fragment.wgsl:60`. Groove centres therefore keep 55 percent of albedo.
- Belly darkening multiplies by `0.90 + 0.10 * clamp(N.y * 0.5 + 0.5)` at `src/shaders/worm.fragment.wgsl:64`. A straight-down normal keeps 0.90.
- Vertex AO is `0.85 + 0.15 * cy` at `src/worm/wormGeometry.js:43`. The belly vertex gets AO 0.70, the crown gets 1.00.
- Effective belly groove albedo: R `0.170 * 0.55 * 0.90 = 0.084`, G `0.112 * 0.55 * 0.90 = 0.055`, B `0.070 * 0.55 * 0.90 = 0.035`. Ambient then multiplies by AO 0.70 at `src/shaders/worm.fragment.wgsl:84`, giving an ambient-path green factor of 0.039 before irradiance and the `1 / pi` term.
- Sun elevation is 13 degrees at `src/core/settings.js:21` and exposure is 0.105 at `src/core/settings.js:96`. A down-facing belly normal gives NdotL near -0.225. Wrap diffuse with w 0.22 at `src/shaders/worm.fragment.wgsl:74` returns `max(0, (-0.225 + 0.22) / 1.22^2) = 0`. Direct sun contributes exactly zero on the belly.
- Specular requires NdotL above 0 at `src/shaders/worm.fragment.wgsl:75`, so the belly gets zero specular as well.
- Rim uses `pow(1.0 - NdotV, 3.0)`, a sun-facing gate, coefficient 0.60, and a full `shadow` multiplier at `src/shaders/worm.fragment.wgsl:86-87`. The belly self-shadows, so shadow near 0 erases the rim exactly where the silhouette needs separation from dark ground shadow.
- Ambient is SH irradiance plus an up-facing bounce at 0.85 strength at `src/shaders/worm.fragment.wgsl:81-84`. This term carries the whole belly image. Its input albedo sits 4 to 5 stops under sand albedo `0.62, 0.43, 0.24` at `src/render/sky.js:387`, and exposure 0.105 plus the AgX toe compresses the groove, dust, and plate differences into one black mass.
- Dust mixes up-facing hide toward `vec3f(0.30, 0.20, 0.11)` at 0.45 strength at `src/shaders/worm.fragment.wgsl:62-63`. Dust helps the crown only. The belly gets none of it.
- Global ambient intensity is 1.0 at `src/core/settings.js:25`. Raising it globally would wash snow, character, and terrain, so the fix stays local to worm values.

## Exact proposed change
Apply all six value edits together in the single planned commit. Each edit keeps its current line structure.

1. `src/worm/worm.js:20-21` albedo table:
   - Slot 0: `0.170, 0.112, 0.070, 0.86` becomes `0.340, 0.228, 0.140, 0.82`
   - Slot 1: `0.250, 0.158, 0.095, 0.72` becomes `0.430, 0.285, 0.170, 0.70`
   - Slots 2 and 3 stay unchanged.
2. `src/shaders/worm.fragment.wgsl:60` groove floor: `0.55 + 0.45 * groove` becomes `0.62 + 0.38 * groove`. Groove centres keep 62 percent, a 38 percent dip that survives the AgX toe once the base albedo doubles.
3. `src/shaders/worm.fragment.wgsl:63` dust: `vec3f(0.30, 0.20, 0.11)` with factor `0.45` becomes `vec3f(0.46, 0.33, 0.19)` with factor `0.38`. Crown reads pale and sandy against the darker flank.
4. `src/shaders/worm.fragment.wgsl:64` belly factor: `0.90 + 0.10 * clamp(...)` becomes `0.88 + 0.12 * clamp(...)`. Belly keeps a clear value step under the flank while the doubled albedo carries absolute brightness.
5. `src/shaders/worm.fragment.wgsl:83` sand bounce: coefficient `0.85` becomes `1.60`, with a warm tint on the bounce term:
   `irradiance += shIrradiance(vec3f(0.0, 1.0, 0.0), uniforms.shR) * uniforms.ambientIntensity * 1.60 * upBounce * vec3f(1.15, 0.95, 0.75);`
6. `src/shaders/worm.fragment.wgsl:86-87` rim: exponent `3.0` becomes `2.2`, gate `NdotL * 0.5 + 0.5` becomes `NdotL * 0.5 + 0.65`, colour `vec3f(0.30, 0.13, 0.04)` becomes `vec3f(0.34, 0.16, 0.06)`, coefficient `0.60` becomes `0.85`, and `shadow` becomes `mix(0.45, 1.0, shadow)`.
7. `src/worm/wormGeometry.js:43` vertex AO: `0.85 + 0.15 * cy` becomes `0.92 + 0.08 * cy`. Belly AO rises from 0.70 to 0.84, crown stays 1.00.

Expected belly lift: albedo 2.0x, AO 1.2x, bounce term roughly 1.4x on total ambient, groove floor 1.13x. Combined groove-centre belly brightness rises about 3.8x, close to 1.9 stops. The underside lands as dark warm brown with visible ring grooves, still well under sunlit sand value.

## Top risk
The doubled albedo plus stronger bounce could make the sunlit flank and crown read pale and washed at grazing angles, especially with dust at 0.46 red. Watch the crown against bright sand in the test frames. If the crown washes out, trim slot 0 to `0.300, 0.200, 0.122` first and keep every other value, since the belly lift depends mostly on bounce, AO, and rim.

## Test
1. Hold right-click surf until the worm fully emerges, then release and re-press once. Confirm shading values apply in both emergence and steady riding.
2. Screenshot three angles at default settings, exposure 0.105: belly from low front-left, flank at eye level, crown from above behind. Pass criteria: ring grooves visible on the belly, belly colour reads brown, rim separates the silhouette from ground shadow, crown dust reads sandy, flank stays darker than adjacent sunlit sand.
3. Repeat the belly screenshot with the worm crossing its own shadow and with sun azimuth rotated 180 degrees in settings. Rim and groove readability must hold in both.
4. Check mouth interior and teeth in the same frames. Slots 2 and 3 changed zero values, so any shift there signals an accidental edit.
