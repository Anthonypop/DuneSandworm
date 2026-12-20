# R5x B07: Spells Shader, Sand and Spice Recolour Values

Dept B, Shader Lab. Read-only study. This note proposes values only.
Owners or CEO apply them.

Scope studied, pristine Snow Flow reference at
`~/workspace/snowflow-reference` (commit 5450397 per COMPANY.md):

- `src/shaders/water.fragment.wgsl` plus `src/shaders/lib/water.wgsl`
- `src/shaders/crystal.fragment.wgsl` plus `src/shaders/lib/crystal.wgsl`
- Light declarations in `src/spells/sweep.js`, `ribbon.js`, `bloom.js`,
  `crystallize.js`, `vortex.js`
- Cross-checks: `docs/company/r5-14-abilities1.md`,
  `docs/company/r5-15-abilities2.md`, and the current Dune tree values,
  which already carry the round 2 polish set.

## Core finding: flip the absorption channel order

Both pristine shaders colour the body by absorption:
`transmit = exp(-ABSORB * path)`. Path grows at grazing angles and with
body radius or crystal thickness, so the silhouette and the thick base
carry the deepest colour while thin wisps stay pale. That geometry is
free and correct. Recolour means reversing which channel dies first.

- Pristine water absorbs red first: `(3.40, 0.72, 0.34)`. Result: teal.
- Spice absorbs blue first: `(0.30, 1.05, 3.30)`. Result: orange.
- Pristine ice absorbs red first: `(2.35, 0.60, 0.24)`. Result: blue.
- Amber absorbs blue first: `(0.18, 0.85, 3.10)`. Result: amber.

Absorption alone leaves blue survivors. Milk slush, foam, frost, scatter
tint, spell-light albedo, and the four spell light colours are separate
colour sources. Each one needs a warm value in the same step. Vortex at
milk 0.88 is mostly the slush layer, so a shader with only the absorption
flip still shows a blue-white vortex.

## Transmit checkpoints (computed)

`exp(-ABSORB * path)` at representative path lengths. Water path clamps
to 0.01 to 3.0 and scales with radius. Crystal path clamps to 0.02 to 1.4.

| Path | Pristine water | Spice | Pristine ice | Amber |
|---|---|---|---|---|
| 0.05 | (0.84, 0.97, 0.98) | (0.99, 0.95, 0.85) | (0.89, 0.97, 0.99) | (0.99, 0.96, 0.86) |
| 0.16 | (0.58, 0.89, 0.95) | (0.95, 0.85, 0.59) | (0.69, 0.91, 0.96) | (0.97, 0.87, 0.61) |
| 0.30 | (0.36, 0.81, 0.90) | (0.91, 0.73, 0.37) | (0.49, 0.84, 0.93) | (0.95, 0.78, 0.40) |
| 0.58 | (0.14, 0.66, 0.82) | (0.84, 0.54, 0.15) | (0.26, 0.71, 0.87) | (0.90, 0.61, 0.17) |
| 1.00 | (0.03, 0.49, 0.71) | (0.74, 0.35, 0.04) | (0.10, 0.55, 0.79) | (0.84, 0.43, 0.05) |

Reading: thin spice stays pale gold, a fat belly lands deep orange, and
red survives at every depth so the body never goes black. Amber keeps
more red than spice at equal path, which suits a solid shard standing in
sun. Both sets keep the pristine contrast spacing, so existing radius,
milk, and alpha tuning still reads.

## Water shader values (`water.fragment.wgsl`)

Shared by all five abilities. Sweep and Ribbon pick this palette up
through the same material, so one edit recolours every spell body.

| Term | Pristine | Proposed | Why |
|---|---|---|---|
| `WATER_ABSORB` | `(3.40, 0.72, 0.34)` | `(0.30, 1.05, 3.30)` | Blue dies first, green second, red survives |
| `scatterTint` deep | `(0.40, 0.80, 1.0)` | `(1.0, 0.34, 0.05)` | Backlit glow goes deep spice orange |
| `scatterTint` thin | `(0.72, 0.94, 1.0)` | `(1.0, 0.70, 0.32)` | Thin edges glow pale gold |
| `slushAlbedo` (milk layer) | `(0.86, 0.90, 0.96)` | `(0.80, 0.53, 0.26)` | Sand load reads as airborne sand |
| `foamAlbedo` | `(0.93, 0.955, 0.99)` | `(1.0, 0.66, 0.28)` | Froth reads as bright spice |
| Spell-light albedo | `mix((0.35, 0.62, 0.78), vec3f(0.9), vMilk)` | `mix((0.88, 0.40, 0.10), (0.94, 0.68, 0.40), vMilk)` | Pool light paints the body warm at every milk level |

Keep unchanged in the recolour step:

- Path formula: `vRadius * (1.25 + 1.9 * (1.0 - NdotV)) * waterDepthTint`,
  clamped 0.01 to 3.0. `waterDepthTint` default stays 1.0.
- Refraction indices 1.3300 / 1.3330 / 1.3400 and sky LUT mip 1.6.
  Dispersion fringe stays. The LUT hue does the desert work.
- Fresnel base `vec3f(0.02)`, grazing cap 0.72, rough mix 0.055 to 0.68.
  Reflection colour comes from the sky LUT, so a desert sky recolours
  the rim with zero lines here.
- Alpha: taper over radius 0.055, clear alpha 0.74 to 0.97 by view
  angle, discard under 0.004. High alpha keeps the refracted background
  as the single background path. Lowering it washes the body out.
- Scatter gains, `INV_PI` factors, glint terms, aerial fog call.

Optional polish, later step, values already proven in the current tree:
warmed Fresnel base `vec3f(0.038, 0.030, 0.020)` with grazing cap 0.58.
It warms the rim against a pale sky and protects the silhouette colour.
Judge it from a screenshot, separate from the base recolour.

## Crystal shader values (`crystal.fragment.wgsl`)

| Term | Pristine | Proposed | Why |
|---|---|---|---|
| `ICE_ABSORB` | `(2.35, 0.60, 0.24)` | `(0.18, 0.85, 3.10)` | Thick base goes deep amber, tip stays pale |
| `deepTint` deep | `(0.42, 0.74, 1.0)` | `(1.0, 0.36, 0.05)` | Backlit shard glows orange along its length |
| `deepTint` thin | `(0.86, 0.95, 1.0)` | `(1.0, 0.72, 0.28)` | Thin facets glow pale gold |
| Frost albedo `fa` | `(0.88, 0.915, 0.965)` | `(0.82, 0.57, 0.30)` | Base crust reads as sand stuck to the shard |
| Spell-light albedo | `mix((0.3, 0.6, 0.85), vec3f(0.88), frost)` | `mix((0.92, 0.44, 0.10), (0.88, 0.62, 0.36), frost)` | Formation light paints facets warm |

Keep unchanged in the recolour step:

- Path formula: `(0.16 + 0.42 * (1.0 - vHeight01)) * (0.7 + 2.0 *
  (1.0 - NdotV))`, clamped 0.02 to 1.4. Base thicker and deeper than tip.
- Frost gradient over the bottom fifth, grain noise, mix weight 0.9.
- Refraction indices 1.3050 / 1.3090 / 1.3170, sky LUT mip 0.9.
- Fresnel base `vec3f(0.021)`, rough mix 0.045 to 0.42 by frost.
- Back-scatter gain `sssStrength * 1.6`, sky fill 0.9, glint terms,
  alpha clamp, aerial fog call.

Optional polish, later step, values already in the current tree:
refraction indices 1.3380 / 1.3560 / 1.3780 for a wider dispersion
fringe against bright sand, warmed Fresnel base
`vec3f(0.045, 0.034, 0.022)`, per-shard tint factor
`0.78 + 0.55 * fract(vSeed * 7.31)` multiplying path, plus inclusion
bands and growth tip glow. Each one wants its own screenshot verdict.

## Spell light colours (JS declarations)

Colour order in `ctx.lights.add(x, y, z, radius, r, g, b, intensity)`.
Radius and intensity stay pristine in the recolour step. Only rgb moves.

| Spell light | Radius | Pristine rgb | Proposed rgb |
|---|---|---|---|
| Sweep crest | 9.5 | (0.42, 0.74, 1.0) | (1.0, 0.55, 0.22) |
| Bloom crater | 11.0 | (0.44, 0.78, 1.0) | (1.0, 0.42, 0.10) |
| Bloom head | 7.5 | (0.55, 0.82, 1.0) | (1.0, 0.58, 0.18) |
| Crystallize formation | 7.5 | (0.52, 0.80, 1.0) | (1.0, 0.50, 0.12) |
| Vortex column | 9.0 | (0.46, 0.74, 1.0) | (1.0, 0.55, 0.16) |

Ribbon declares no light in pristine. Adding one spends from the shared
pool of four and can starve Vortex on a full-overlap frame. The current
tree Ribbon light `(1.0, 0.42, 0.10)` at radius 7.0 belongs to the polish
step with that budget call stated in its commit.

Milk values pair with the shader set. Round 1 coherent set: Sweep milk
0.80, Ribbon milk 0.52. Pristine Ribbon milk 0.14 reads over saturated
under spice absorption. Round 2 densities (Sweep 0.86, Ribbon 0.38) pair
with round 2 shader gates. Pick one set per step and name it in the
commit, per r5-14.

## Dependencies outside this dept

- Sky LUT hue. Refraction and reflection sample it directly. A blue sky
  still shows at grazing angles through warm transmit.
- Terrain glaze channel. Crystallize writes 1.0, Bloom writes 0.30. The
  patch under amber shards stays cold while terrain renders it as ice.
- Spray grain albedo lives in the spray shader. Pool light warms grains,
  base colour is Dept B spray territory.
- Settings keys stay: `waterDepthTint`, `spellLight`, `sssStrength`,
  `glintIntensity`. Labels may read Spice depth, Ability light, Sand
  bounce, Grain glint. Keys keep pristine spelling.

## Tuning knobs, one at a time

- Ribbon or Sweep too saturated: water absorption green 1.05 toward 0.85.
- Bellies too dark against bright sand: blue 3.30 toward 2.80, or
  `waterDepthTint` default 1.0 toward 0.85. One of the two, then shoot.
- Shards read as brown glass: amber green 0.85 toward 0.70, which lifts
  gold in the mid path.
- Froth clips to white in sun: foam albedo green 0.66 toward 0.58.
- Rim looks cold at grazing: check sky LUT first, warmed Fresnel second.

## Acceptance check for the owner

1. Grep both fragment shaders for blue-dominant `vec3f` values. Expect
   zero outside comments.
2. Confirm includes, uniform blocks, varyings, and sampler names match
   pristine byte for byte. Colour constants are the whole diff.
3. `node --check` on each touched spell JS file.
4. Ride POV screenshot in Anthony Chrome casting all five abilities,
   sun ahead and sun behind. Pass signs: pale gold wisps, deep orange
   bellies, amber shard bases with pale tips, warm light pools on sand,
   zero blue or blue-white pixels in spell bodies.
5. WGSL compile proof comes from the browser pass. A bundling build
   proves nothing about shader validity.

## Verdict

Fourteen colour lines across six files carry the full recolour: five in
`water.fragment.wgsl`, four in `crystal.fragment.wgsl`, five light rgb
triples in spell JS. Geometry libs, vertex
shaders, and `lib/spellLights.wgsl` need zero lines. The absorption flip
does the heavy lifting, the opaque layers and light colours close every
blue leak, and pristine path, alpha, and Fresnel tuning keep the volume
reading as a volume.
