# R3-04 Sky and IBL Debug Audit

Scope: `src/render/sky.js`, `src/shaders/sky.fragment.wgsl`,
`src/shaders/skyBake.fragment.wgsl`, `src/shaders/lib/atmosphere.wgsl`,
`src/shaders/post/shafts.fragment.wgsl`, each diffed against the pristine
Snow Flow reference at `~/workspace/snowflow-reference`. Read-only audit,
no game code edited. Symptom under hunt: live scene black in Chrome from
the title onward, HUD fine, faint reddish vignette.

## Verdict up front

The sky and IBL chain reads clean on paper. Every uniform name matches,
the sun sign convention matches the reference, dustAmount is fully wired,
the SH basis matches its consumer, and a numeric port of the bake integral
produces radiance at or above reference levels in every direction sampled.
Nothing in these five files can, by itself, turn the whole frame black:
direct sunlight reaches the terrain through a CPU path
(`sky.sunRadiance`) that owes nothing to the LUT, the SH, or the skybox.
A black sky plus dead ambient plus black far field fits a sky-chain
failure. Black near terrain on top of that points outside this scope, or
at a value arriving from settings that poisons several chains at once.
Ranked suspects below, with the evidence and the limits of each.

## Ranked suspects

### 1. WGSL compile or validation failure in a new sky shader (highest in scope)

The desert edits added fresh WGSL to four shaders, and none of it has ever
been compiled. The round 2 report says so plainly:
`docs/company/r2-04-sky.md` records "No WGSL compiler available on the VM
(no naga or tint), and the VM has no WebGPU adapter, so shader compile and
ride POV screenshots still need Anthony desktop Chrome." A Vite build
passing proves nothing about WGSL; the sources ship as raw strings
(`src/shaders/registry.js`, `?raw` imports).

New code surface, by file:

- `sky.fragment.wgsl:141-228` dust veils, ridge-occluded disc, layered
  aureole, `select(1.0, 0.35, ridgeHit)` at line 228.
- `skyBake.fragment.wgsl:20-34` baked dust shelves.
- `atmosphere.wgsl:41-43, 125-126, 149-194, 299-310` second aerosol layer
  plus baked dust glow. This include feeds the bake and every material
  that calls `applyAerial`, so a failure here spreads widest.
- `shafts.fragment.wgsl:52-84` `marchShaft` now returns `vec2f`.

Static reading found no syntax error, no undeclared identifier, and no
type mismatch in the new code. `fbmd` exists with the called signature at
`src/shaders/lib/noise.wgsl:127`, and the reference sky already calls it
the same way. So this suspect rests on "never compiled" rather than on a
spotted defect. Chrome console is the arbiter: the first WGSL error names
the shader.

What it explains: if `skyBake` fails, the LUT stays at its initial black,
the SH readback returns zeros, ambient fill dies, aerial inscatter
converges the far field onto black (`atmosphere.wgsl:422, 437`), and the
skybox draws black with only disc, aureole, veils, and cirrus added on
top (`sky.fragment.wgsl:205-259`). If `sky.fragment` fails, the skybox
vanishes and the clear colour shows behind the terrain.
What it fails to explain: near terrain lit by `sunRadiance` should still
render. Full-frame black needs a second failure, or a validation error
severe enough to drop whole command submissions in Chrome.

### 2. NaN arriving through settings, amplified by the new dust path

`dustAmount` derives from the fog slider with no NaN guard:
`src/render/sky.js:190` computes `clamp(S.fogDensity / 0.0088, 0.25, 1.6)`,
and the local `clamp` at `sky.js:40-42` passes NaN straight through
(comparisons against NaN are false, so it returns the NaN input).
In the shader, the veil block is gated by `uniforms.dustAmount > 0.01`
(`sky.fragment.wgsl:150`), and a NaN fails that test, so veils skip
safely. The horizon halo has no such gate:
`sky.fragment.wgsl:220-228` multiplies `clamp(uniforms.dustAmount, 0.0, 1.6)`
into `horizonHalo`, folds it into `aureole`, and adds the result to every
sky pixel. One NaN there blacks the entire skybox through the tonemap.

The same bad `fogDensity` value reaches further. Every material calling
`applyAerial` (`atmosphere.wgsl:442-466`) gets a NaN transmittance, a NaN
extinction, and a NaN final colour at any distance past `fogStart`.
That combination, sky black plus terrain black plus HUD alive, matches
the reported symptom closely. Root cause would sit in settings
persistence or a slider write, which belongs to the settings auditor.
Sky scope contributes the unguarded amplifier. Defaults themselves are
sane: `src/core/settings.js:44-53` has sunElevation 17.0, sunIntensity
4.6, fogDensity 0.0088, giving dustAmount exactly 1.

### 3. LUT bake timing: unawaited solve and a dirty flag cleared late

`sky.js:231-235`: `update()` clears `_dirty`, then calls `this.solve()`
without awaiting it. `solve()` re-syncs settings, awaits shader readiness,
and clears `_dirty` again at `sky.js:253`, after the await. A slider move
landing during that await sets `_dirty` through `update()`, and the
in-flight solve then clears it, leaving a stale LUT until the next move.
Concurrent solves can also interleave `bake()`, `projectSH()`, and
`groundBounce` writes. The reference carries the same pattern; the new
intensity and warmth triggers at `sky.js:178-186` simply fire it more
often. Worst case is a stale or briefly inconsistent sky. Values stay
positive and bounded throughout, so this cannot produce black. First-load
black is also covered: `src/main.js:146` awaits `sky.solve()` before
terrain construction.

### 4. Warmth rebake is dead wiring (correctness, cosmetic)

`sky.js:176-186` marks the LUT dirty when `S.sunTempWarm` moves, with a
comment claiming warmth feeds the bake. It does not. `bake()` at
`sky.js:301-309` sets exactly three uniforms, and
`skyBake.fragment.wgsl:8-10` declares exactly those three: `sunDir`,
`sunIntensity`, `groundBounce`. Warmth reaches only the CPU sun colour
at `sky.js:206-214`. Dragging the warmth slider rebakes an identical LUT
while the direct beam changes colour around it. Harmless, worth fixing
for honesty, unrelated to the black frame.

### 5. Shafts broad wash (cleared as a blackening cause)

`shafts.fragment.wgsl:52-115` only adds light:
`fragmentOutputs.color = vec4f(beamCol * v.x + dustCol * v.y, 1.0)` at
line 114, with both terms non-negative. `pow(accBroad, 1.5)` at line 82
takes a sum of non-negative taps, so no NaN from that call. Uniform names
match the post chain exactly: declaration list at
`src/post/postChain.js:162-164`, setters at `postChain.js:273-283`,
WGSL declarations at `shafts.fragment.wgsl:30-39`. The `sunColor` uniform
carries `sky.sunRadiance` (`postChain.js:422`), roughly (19.3, 16.0, 9.8) at defaults, so the wash adds up to
about 1.2 red near the sun at strength 0.30. Bright, bounded, additive.

## Cleared items, with evidence

### Sun direction sign

One convention everywhere: `sunDir` points toward the sun.
`sky.js:160-163` builds it as
`(sin(az) * cos(el), sin(el), cos(az) * cos(el))`, identical to the
reference. Consumers agree: `dot(dir, uniforms.sunDir)` for disc and
aureole (`sky.fragment.wgsl:141, 205`), `ridgeShadow` light vector
(`sky.fragment.wgsl:56-57`), shafts sun projection
(`postChain.js:414-419`, world point at camera plus `sunDir * 2000`,
on-screen test `fwdDot > 0.05`). The single negation in the codebase is
`src/render/shadows.js:231`, `lightDir` for the shadow camera, present
identically in the reference and correct for a light travel direction.
Elevation 17 degrees at `settings.js:44` keeps the sun well above the
horizon. A flipped sign would also leave a bright anti-sun sky and lit
terrain, a wrong picture rather than a black one.

### dustAmount wiring

Complete end to end. Field initialised at `sky.js:72`, derived from fog
density at `sky.js:190`, declared in the material uniform list at
`sky.js:140`, set every frame at `sky.js:398`, declared in WGSL at
`sky.fragment.wgsl:34`, consumed at lines 150, 163, and 222. Even a
stuck zero would only remove veils and the horizon halo; the LUT sample
at `sky.fragment.wgsl:140` carries the sky regardless.

### Uniform name mismatches

None found across all three materials in scope.

- Sky material: JS list `sky.js:122-142` against WGSL declarations
  `sky.fragment.wgsl:11-34` plus `sky.vertex.wgsl:6-8`. All 18 uniforms
  and the `skyLUT` sampler match by name. Every listed uniform also has a
  setter in `render()` (`sky.js:374-398`), with matching types:
  `setColor3` for the two Color3 values, `setArray4` for `shR`,
  `setVector2` for `windDir`. `viewProjection` has no explicit setter and
  rides Babylon's built-in binding, same as the reference.
- Bake material: `sky.js:303-307` against `skyBake.fragment.wgsl:8-10`.
  Types line up, including `setColor3("groundBounce", ...)` for a Color3,
  which the comment at `sky.js:305-306` correctly flags as load-bearing.
- Shafts: covered under suspect 5.

### SH projection

Basis, ordering, and weights match the consumer. Projection writes
`Y[1]` from `dy`, `Y[2]` from `dz`, `Y[3]` from `dx`, `Y[6]` from
`3 * dz * dz - 1`, `Y[8]` from `dx * dx - dy * dy` (`sky.js:344-352`),
and `shIrradiance` reads them back in the same slots
(`src/shaders/lib/shading.wgsl:397-406`). The CPU up-irradiance shortcut
at `sky.js:295-298` reproduces `shIrradiance(vec3f(0,1,0))` term for
term. Texel direction mapping at `sky.js:336-341` mirrors
`latLongToDir` (`atmosphere.wgsl:327-332`), so azimuth and polar angle
agree with the bake. Solid-angle weight `sin(theta) * dOmega` at
`sky.js:332-333` is the standard equirect term. All unchanged from the
reference. A projection error here would tint or tilt the ambient;
coefficients stay positive-weighted sums of LUT texels, so black ambient
requires a black LUT first.

### NaN and black paths inside the bake

Every new term guards its domain. Dust shelves use
`pow(max(mu, 0.0), 2.5)` (`skyBake.fragment.wgsl:26`) and plain `exp` of
negative arguments. Baked glow uses `pow(max(mu, 0.0), 4.0)` and
`pow(max(mu, 0.0), 10.0)` (`atmosphere.wgsl:299-310`). The steepest
phase function, `phaseMie` with g 0.86 (`atmosphere.wgsl:43, 67-72`),
keeps its pow base at or above `1 + g*g - 2*g = 0.0196` for unit
directions, and both directions are unit by construction. Extinction
grew, with `BETA_M` at (38, 34, 28)e-6 and `BETA_DUST` at (26, 19, 11)e-6
(`atmosphere.wgsl:33, 42`), yet the multiple-scattering and glow terms
grow with it, and the zenith path stays optically thin.

Numeric check: a line-by-line Python port of `nishitaSky` at default
settings (sun azimuth 118, elevation 17, sunIntensity scale 25.3,
groundBounce (0.3, 0.2, 0.12)) against the reference coefficients at
reference defaults (elevation 13, scale 23.1):

| Direction | Desert LUT radiance | Reference LUT radiance |
| --- | --- | --- |
| Zenith | (0.17, 0.31, 0.54) | (0.17, 0.32, 0.55) |
| Horizon, sun azimuth | (11.1, 9.1, 6.6) | (9.6, 9.0, 8.4) |
| Horizon, anti-sun | (1.78, 1.64, 1.34) | (1.76, 1.82, 1.78) |
| 30 degrees up, sun azimuth | (1.62, 1.63, 1.69) | (0.82, 1.10, 1.39) |
| Below horizon, sun azimuth | (0.47, 0.32, 0.20) | (0.28, 0.20, 0.14) |

Every value sits comfortably inside half-float range, so the LUT format
at `sky.js:83` has huge headroom and overflow-to-inf is off the table.
Exposure also moved the right way: 0.15 at `settings.js:119` against
0.105 in the reference, roughly half a stop brighter for darker sand.

### Ground bounce solve

`sky.js:249-263` iterates bake, project, bounce three times plus a final
pair, identical to the reference. Sand albedo (0.55, 0.41, 0.27) at
`sky.js:414` replaces snow (0.83, 0.86, 0.91), so the converged bounce
lands lower and warmer, still strongly positive. A zero or NaN bounce
would darken only the below-horizon band and the ambient floor.

## Probes for the parent, in order

1. Chrome console, first WGSL or WebGPU validation error. It names the
   shader and settles suspect 1 in one look.
2. Log `sky.sunDir`, `sky.sunRadiance`, `sky.dustAmount`, and
   `sky.sh.slice(0, 4)` after load. Expected near (0.84, 0.29, -0.45),
   (19.3, 16.0, 9.8), 1, and a positive `sh[0..2]`. Any NaN here routes
   the hunt to settings per suspect 2.
3. Read back the LUT (`sky.lut.readPixels`) and report the max texel.
   Expected near 11 in red at the sun-azimuth horizon. Zero everywhere
   means the bake never ran or its shader failed; NaN texels mean the
   bake ran with poisoned inputs.
4. Use the existing debug toggle for the sky mesh (`src/main.js:233`).
   Terrain still black with the skybox hidden clears the sky material as
   sole cause and pushes the hunt toward post, terrain, or settings.
