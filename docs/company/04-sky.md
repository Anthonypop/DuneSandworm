# Employee 4: Sky and Atmosphere

Mission: desert sun, dust haze, warm horizon, golden atmosphere.

## Files touched

- `src/render/sky.js`
- `src/shaders/sky.fragment.wgsl`
- `src/shaders/skyBake.fragment.wgsl` (comment only)
- `src/shaders/lib/atmosphere.wgsl`
- This report.

API kept stable: `Sky` class with `solve`, `render`, `update`, `sunDir`,
`mesh`, `material`, plus `sunColor`, `sunRadiance`, `sh`, `groundBounce`.
Shader interfaces kept stable: same uniforms, same include names
(`snowAtmosphere` and friends), same function signatures in
`atmosphere.wgsl` (`nishitaSky`, `aerialTransmittance`,
`aerialInscatterSky`, `applyAerial`, lat-long helpers). The
`snowSubsurface` call in the ridge shader keeps its name and argument order,
with a lower strength value.

## What changed

### Dusty air (`atmosphere.wgsl`)

- Mie (dust) scattering roughly doubled and warm-tinted:
  `BETA_M` from grey `21e-6` to `vec3(38, 34, 28)e-6`. Dust absorbs at the
  blue end, so long paths through it come out amber.
- Dust scale height `H_MIE` 1200 m to 950 m: haze hugs the ground, zenith
  stays blue.
- Forward-scatter `MIE_G` 0.76 to 0.80: stronger glow around the sun.
- Multiple scattering rebalanced for warm shadow fill: Rayleigh boost
  `MS_BOOST` 1.5 to 1.05 (less blue fill), Mie term 0.4 to 0.65 (more warm
  dust fill).
- Horizon band: the grazing-angle desaturation now lands on warm tan
  `vec3(1.12, 0.98, 0.80)` in place of the old cool `vec3(0.97, 1.0, 1.06)`,
  and the band reaches higher (smoothstep edge 0.26 to 0.34).
- New baked dust forward glow in `nishitaSky`: broad amber wash
  `vec3(1.0, 0.60, 0.32)` around the sun azimuth near the horizon, baked
  into the LUT so sky, SH ambient and aerial inscatter all share it.
- Short-path inscatter (`aerialNearSky`): lookup tilt 0.42 to 0.30 so near
  haze samples the low warm dust band, plus a slight warm multiply
  `vec3(1.04, 0.99, 0.92)`.

### Sun and ground bounce (`sky.js`)

- Dust optical depth per channel `tauM = [0.036, 0.032, 0.027]`, matched to
  `BETA_M x H_MIE` in the shader, so beam and sky agree on dust load.
  Computed sun colour at the default 13 degree elevation:
  `(1.00, 0.78, 0.40)`, golden amber. Sun radiance about
  `(16.1, 12.5, 6.5)` at default intensity.
- Ground bounce albedo: snow `[0.83, 0.86, 0.91]` replaced with desert sand
  `SAND_ALBEDO = [0.55, 0.41, 0.27]` (linear). The iterated sky/sand bounce
  solve is unchanged in shape, warm in colour, lower in total energy.
- Initial `sunColor` warmed to `(1, 0.78, 0.52)`.
- Cirrus amount 0.55 to 0.32: sparse desert streaks.

### Sky material and far range (`sky.fragment.wgsl`)

- Far range is now a desert range: sand aprons `vec3(0.55, 0.41, 0.27)`
  (matching the bounce albedo) on gentle slopes, warm dark rock
  `vec3(0.105, 0.068, 0.046)` on steep faces, mask edges tightened
  (0.30 to 0.62) so rock reads on real faces.
- Wrap diffuse 0.62 to 0.45 on sand, subsurface strength 0.45 to 0.30:
  sand glows less than snow when back-lit.
- Solar disc swollen by dust: radius 0.0046 to 0.0060 rad, peak 42 to 34.
  Aureole broader and stronger: `pow(mu,700)*4.5 + pow(mu,24)*0.55`,
  scaled 0.55.
- Cirrus shadow colour dusty mauve-grey `vec3(0.58, 0.52, 0.50)` in place
  of blue-grey, coverage alpha 0.62 to 0.50.
- Snow wording in comments across my files rewritten as sand and dust.
  Em dashes removed from all four owned files.

## Colours, summary

- Zenith: still blue, slightly deeper against the warm horizon.
- Horizon away from sun: warm tan haze band, taller than before.
- Horizon toward sun: amber dust glow plus broad aureole, big soft disc.
- Shadow fill: warm amber from dust and sand bounce, cool edge from dome.
- Far range: tan sand aprons, dark warm rock, hazed into the same sky.

## Checks run

- `node --check src/render/sky.js`: pass.
- Grep for em dashes in the four owned files: zero.
- Grep for the banned "not X but Y" pattern in the four owned files: zero.
- Sun colour and radiance computed in Python from the same formulas at
  default settings (13 degrees, intensity 4.2): values above.
- Diff reviewed file by file. No uniform, include or signature changes.
- WGSL compile and visual check: left to CEO integration build, since the
  full build touches every employee's files at once.

## Risks

- Sand bounce carries less energy than snow bounce, so ambient light drops
  overall. Settings compensation requested below.
- Dust glow and stronger Mie raise horizon brightness toward the sun.
  Bloom (employee 5) may need a threshold check looking into the sun.
- If employee 2 renames `snowSubsurface` in `shading.wgsl`, my ridge call
  needs the same rename at integration. Flagging here so it gets caught.
- Cirrus at 0.32 with thinner alpha is a taste call. Easy to raise in
  `sky.js` render if the sky reads too empty.

## Requests for CEO (settings defaults, `src/core/settings.js`)

- `ambientIntensity` 1.0 to 1.15: compensates the lower sand bounce.
- `ambientBlue` 1.0 to 0.35: the cool shadow shift fights the warm dust
  fill. Keep a little for contrast against the amber.
- `fogDensity` 0.0072 to 0.0095 and `aerialStrength` 1.0 to 1.15:
  dustier aerial perspective, dunes dissolve into tan haze sooner.
- `sunElevation` 13.0 keep. Golden already, shadows still readable.
  15.0 is the fallback if the scene reads too dark after integration.
- `sunTempWarm` 1.0 keep, `showMountains` true keep,
  `mountainHeight` 2150 keep.
