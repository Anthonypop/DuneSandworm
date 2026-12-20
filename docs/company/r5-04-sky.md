# R5-04 Sky and Atmosphere Study

Scope: pristine `src/render/sky.js`, `src/shaders/sky.vertex.wgsl`,
`src/shaders/sky.fragment.wgsl`, `src/shaders/skyBake.fragment.wgsl`, and
`src/shaders/lib/atmosphere.wgsl` in `~/workspace/snowflow-reference`, read
against prior maps `04-sky.md`, `r2-04-sky.md`, and `r3-04-sky-debug.md`, plus
the post pair in `05-post.md`, `r2-05-post.md`, and `r3-05-post-debug.md`.
Study only. No game code edited.

Baseline for Step 2 below: the pristine tree. Sun elevation stays 13.0
degrees and exposure stays 0.105. Every Step 2 change is a value change in
code that already exists. No new uniforms, no new layers, no new passes.

## 1. Teach-back: how the sky LUT bake works

One analytic sky feeds everything. There is no HDRI. A Nishita
single-scattering integral is far too heavy per pixel per frame, so it bakes
into an equirectangular LUT once at load and again only when the sun
direction moves. Skybox, ambient SH, specular reflection, ridge lighting, and
aerial inscatter all read that one texture or numbers derived from it. That
single source is why the horizon, the shadow fill, and the far-field haze
agree with each other.

The flow, in order:

1. `Sky.syncFromSettings()` builds `sunDir` toward the sun from azimuth and
   elevation, computes `sunScale`, then derives `sunRadiance` and the
   normalised `sunColor` from an air-mass extinction model. Section 2 has
   the numbers.
2. `Sky.solve()` waits for both bake textures to compile, zeroes
   `groundBounce`, then iterates three rounds of bake, project to SH, and
   recompute ground bounce. One final bake and projection follow, so the SH
   the shaders use matches the LUT they sample. Four bakes and four
   projections in total.
3. Each bake renders the same `skyBake` fragment shader into two procedural
   textures: the display LUT at 512 by 256, half float, trilinear, with
   mipmaps, wrapping in U and clamping in V; and a small copy at 64 by 32,
   full float, no mipmaps, kept only so the CPU can read it back for the SH
   projection. Both have `refreshRate = 0`, meaning manual render only.
4. The bake shader itself is three lines of substance. It converts the texel
   UV back to a direction with `latLongToDir`, calls `nishitaSky`, and writes
   the result. It takes exactly three uniforms: `sunDir`, `sunIntensity`
   (which carries `sunScale`), and `groundBounce`.
5. `nishitaSky` marches 32 view steps with 8 light steps each, from a point
   800 m above a 6,360 km Earth, inside a 6,420 km atmosphere. View samples
   follow a `t^2.5` power law so they cluster near the eye where the air is
   dense. Rays heading into the planet clip at the surface. Samples in the
   planet shadow skip direct sun and feed only the multiple-scattering pass
   at half weight. Below the horizon the result mixes to `groundBounce`
   across a fast band, `smoothstep(-0.030, -0.005, rayDir.y)`. Near the
   horizon the colour pulls toward its own luminance times a pale tint, the
   stand-in for high-order scattering in a path hundreds of kilometres long.
6. The skybox is a unit cube pinned to the camera in the vertex shader,
   scaled to half the far plane, with clip depth forced to `0.999999` of w.
   The fragment shader samples the LUT at mip 0, marches the far ridge when
   the view direction sits in its band, then adds the solar disc, the
   aureole, and cirrus on top. Disc and aureole live only here. They stay
   out of the bake on purpose, so the SH fit and the aerial inscatter never
   see a disc-sized spike.
7. Runtime aerial perspective in `atmosphere.wgsl` is the cheap half.
   `aerialTransmittance` integrates height-falloff extinction in closed
   form. `aerialInscatterSky` crossfades a short-path colour (LUT lookup
   tilted up by 0.42, read at mip 3, plus a forward-scatter lobe) onto the
   exact mip 0 sky sample as extinction approaches 1. At full extinction a
   hazed surface and the sky pixel beside it hold the same number, so the
   far field dissolves with no seam. `applyAerial` folds the pair into any
   shaded colour, and seven materials share it.

Rebake triggers in the pristine code deserve a plain statement. Only a
`sunDir` change larger than `1e-6` sets the dirty flag. Dragging sun
intensity or warmth updates `sunRadiance`, `sunColor`, the disc, and the
aureole at once, while the baked LUT keeps the old scale until the sun
direction moves. The broken tree added intensity and warmth triggers in
round 2. That fix is real, and it still belongs in a later step, since
Step 2 holds code shape fixed.

## 2. Sun values

One radiometric scale ties the direct beam to the baked sky:
`sunScale = S.sunIntensity * SUN_SCALE_BASE`, with `SUN_SCALE_BASE = 5.5`.
The bake receives `sunScale` as its `sunIntensity` uniform, and the CPU beam
is `sunRadiance = transmittance * sunScale` per channel. Exposure then sets
overall brightness for both together. Splitting that scale is the fastest
way to break the warm-light and cool-shadow balance, because the sun to sky
ratio stops meaning anything.

Beam reddening comes from Kasten-Young air mass. At 13 degrees elevation the
zenith angle is 77 degrees and air mass is 4.37. Vertical optical depths are
`tauR = [0.0464, 0.108, 0.265]` for Rayleigh, scaled by `S.sunTempWarm`, plus
`tauM = 0.0252` for aerosol. Those match the shader constants:
`BETA_R * H_RAYLEIGH` gives `[0.0464, 0.108, 0.2648]` and
`BETA_M * H_MIE` gives `21e-6 * 1200 = 0.0252`. Beam and sky agree on how
much air sits overhead because both sides carry the same product.

Computed values at defaults, from the shipped formulas:

| Case | Elevation | Intensity | Warmth | sunScale | sunDir | sunColor | sunRadiance |
|---|---|---|---|---|---|---|---|
| Pristine | 13.0 | 4.2 | 1.0 | 23.1 | (0.860, 0.225, -0.457) | (1.00, 0.76, 0.39) | (16.9, 12.9, 6.5) |
| Broken tree | 17.0 | 4.6 | 0.95 | 25.3 | (0.844, 0.292, -0.449) | (1.00, 0.83, 0.51) | (19.3, 16.0, 9.8) |
| Step 2 proposal | 13.0 | 4.2 | 1.0 | 23.1 | (0.860, 0.225, -0.457) | (1.00, 0.78, 0.40) | (16.1, 12.5, 6.5) |

The Step 2 row changes only the aerosol optical depth, to a warm triple
matched to the new dust coefficients. The beam gets slightly deeper gold at
the same elevation, same intensity, same exposure. Azimuth stays 118
degrees in all three rows, and `sunDir` points toward the sun everywhere:
disc, aureole, ridge shadow, and shafts projection all consume it with that
sign. The one negation in the codebase is the shadow camera light direction,
which is a travel direction and correct as written.

Disc and aureole scale check, pristine: disc peak is
`sunColor * sunScale * 42`, about 970 in red before exposure. Aureole at
`mu = 1` is `sunColor * sunScale * (5.5 + 0.28) * 0.5`, about 67 in red.
Both bloom hard by design in either post version. Section 7 covers the pair.

## 3. SH ambient

`projectSH()` reads back the 64 by 32 float LUT, 2048 texels, and projects
onto 9 real spherical-harmonic coefficients per channel, stored as 36 floats
in vec4 slots with the w component left at zero for the shader UBO. Each
texel carries solid-angle weight `sin(theta) * (2 * PI / 64) * (PI / 32)`,
the standard equirect term, so pole texels count for less than equator
texels. Texel direction mapping mirrors `latLongToDir`, so the projection
and the bake agree on azimuth and polar angle.

Basis ordering is the part to copy exactly, since it differs from some
textbook layouts:

| Slot | Basis | Slot | Basis |
|---|---|---|---|
| Y[0] | 0.282095 | Y[5] | 1.092548 * dy * dz |
| Y[1] | 0.488603 * dy | Y[6] | 0.315392 * (3 * dz * dz - 1) |
| Y[2] | 0.488603 * dz | Y[7] | 1.092548 * dx * dz |
| Y[3] | 0.488603 * dx | Y[8] | 0.546274 * (dx * dx - dy * dy) |
| Y[4] | 1.092548 * dx * dy | | |

The consumer, `shIrradiance` in `shading.wgsl`, reads the same slots with
the Ramamoorthi and Hanrahan convolution constants: 0.886227 on slot 0,
`2 * 0.511664` on the linear band, 0.743125 and 0.247708 inside slot 6, and
0.429043 on the rest of band 2. Projection and consumer match term for term.
The CPU shortcut `_irradianceUp()` is `shIrradiance` evaluated at
`n = (0, 1, 0)`, keeping only slots 0, 1, 6, and 8. That up-facing
irradiance feeds the ground bounce solve: total irradiance on horizontal
ground is `sunRadiance * max(sunDir.y, 0)` plus the SH up term, and the
ground re-emits `albedo * E / PI`. Snow albedo `[0.83, 0.86, 0.91]` makes
that bounce a major light source, which is why the solve iterates. Each
round trip multiplies by the albedo, so three rounds converge.

Two consequences matter for Step 2. First, SH coefficients are
positive-weighted sums of LUT texels, so ambient can only go black if the
LUT goes black first. Second, swapping snow albedo for sand albedo lowers
and warms the whole ambient floor through the solve, with no other code
change. Shadow fill follows the palette for free.

## 4. Load-bearing values

Values where a small edit breaks the picture in a way that looks like a bug
elsewhere:

| Value | Where | Why it carries weight |
|---|---|---|
| `SUN_SCALE_BASE = 5.5` | sky.js | One scale for beam and bake. Touch it and the sun to sky ratio moves everywhere at once. |
| `setColor3("groundBounce", ...)` | sky.js bake | `setVector3` reads x, y, z off a Color3, finds undefined, and writes NaN into the uniform buffer. The comment in the code flags this. Keep the setter type. |
| `refreshRate = 0` plus dirty flag | sky.js | Manual bake only. The LUT is stale by design between sun moves, and fresh only after `solve()` runs. |
| `DIST_POWER = 2.5`, 32 by 8 steps | atmosphere.wgsl | Clusters march samples near the eye. Uniform steps under-integrate the grazing ray and cut a dark notch one to two degrees wide around the horizon. |
| `SHADOW_FILL = 0.5` | atmosphere.wgsl | Shadowed samples feed multiple scattering only. Dropping them draws a dark band above the anti-sun horizon. |
| `MS_BOOST = 1.5`, Mie term 0.4 | atmosphere.wgsl | Single scattering alone leaves the sky about three times too dim, blue most of all. This pair sets the shadow fill colour. |
| Grazing pull, edge 0.26, strength 0.82 | atmosphere.wgsl | Kills the saturated olive band a thick path would otherwise leave, and sets the colour the far field dissolves into. |
| Below-horizon mix band | atmosphere.wgsl | Fast handover to ground bounce. A wider band leaves a dark stripe exactly where ground meets sky. |
| Near-sky tilt 0.42, mip 3 | atmosphere.wgsl | Short paths fill with dome colour. Borrowing the horizon band paints the middle distance with a sunset it has not earned. |
| Exact mip 0 sample at full extinction | atmosphere.wgsl | Has to match the skybox lookup number for number, or fully hazed ground and sky split into two colours with a visible edge. |
| Disc kept out of the bake | skyBake, sky fragment | A disc spike in the LUT would blow out the SH fit and the aerial inscatter. |
| Wrap U, clamp V, half float, mipmaps | sky.js LUT setup | Azimuth seam, pole smear, and the mip chain the near-sky lookup reads all depend on this setup. |
| `tauR` and `tauM` matching `BETA * H` | sky.js, atmosphere.wgsl | Beam extinction and sky scattering must describe the same air, or sun colour and horizon colour drift apart. |
| Ground albedo in the bounce solve | sky.js | Sets ambient level and tint through iteration. Snow to sand is the single biggest palette lever in this file. |

## 5. Black-scene verdict against the broken tree

Verdict: the sky palette values in the broken tree are innocent. The broken
tree runs a higher sun (17.0 degrees), stronger intensity (4.6), a larger
scale (25.3), brighter beam radiance (19.3, 16.0, 9.8), and higher exposure
(0.15 against pristine 0.105). The r3 numeric port of the broken bake puts
LUT radiance at or above reference levels in every direction sampled:
zenith near identical, sun-azimuth horizon brighter and warmer, anti-sun
horizon near equal, below-horizon bounce brighter. No value in the sky
chain multiplies a healthy frame toward black, and several values push the
other way.

What a sky-chain failure would look like, for contrast: a `skyBake` compile
failure leaves the LUT at initial black, SH readback returns zeros, ambient
fill dies, aerial inscatter converges the far field onto black, and the
skybox draws black with disc, aureole, veils, and cirrus still added on top.
Near terrain lit by `sunRadiance` through the CPU path would still render,
since that path owes nothing to the LUT, the SH, or the skybox. The reported
symptom is full-frame near-black from the title onward with HUD alive and a
faint reddish vignette. That shape needs a second failure beyond the sky, or
a validation error dropping whole command submissions, or a poisoned value
arriving from settings.

The suspects that survive, ranked by the r3 evidence:

1. New WGSL code shape, never compiled before the black frame. Round 2 added
   a second dust layer to the bake integral, dust shelves to `skyBake`,
   animated veils and a `dustAmount` uniform to the sky fragment, and a
   two-layer shafts march. Static reading found no syntax error. A Vite
   build passing proves nothing about WGSL, since sources ship as raw
   strings. Chrome console names the failing shader in one look.
2. NaN through settings, amplified by sky code. `dustAmount` derives from
   `fogDensity` with a clamp that passes NaN through, and the horizon halo
   multiplies it into every sky pixel with no gate. The same bad
   `fogDensity` reaches every `applyAerial` caller and NaNs terrain colour
   past `fogStart`. Sky black plus terrain black plus HUD alive matches
   that combination. Defaults are sane, so the poison would come from
   persisted state or a slider write.
3. Post history texture never written, from the r3-05 audit. The composite
   reads the dof output, dof and bloom read `history[k]`, and history is
   written through a forced output texture on the shafts pass. If that write
   stops landing, the composite reads black while grain, lift, and vignette
   still draw. The mechanism is byte-identical to the reference, so this
   needs a live pixel readback to settle.

Cleared in r3 and still cleared here: sun sign convention, uniform name
matching across sky, bake, and shafts materials, SH basis against its
consumer, bake timing races (worst case is a stale sky, values stay positive
and bounded), and the dead warmth rebake wiring (cosmetic, warmth reaches
only the CPU beam colour). The Step 2 diff below therefore reuses only
round 1 palette values inside pristine code shape, and leaves every round 2
code addition out until the scene renders and a screenshot gate can judge it.

## 6. Smallest Step 2 desert sky palette diff

Values only, three sky files, plus two paired settings values owned outside
this lane. Sun elevation 13.0, azimuth 118, intensity 4.2, warmth 1.0, and
exposure 0.105 all stay. Contrast, bloom strength, shaft strength, ambient
intensity, fog start, fog height falloff, aerial strength, and mountain
height also stay at pristine values, so the screenshot after Step 2 isolates
the palette change.

### `src/shaders/lib/atmosphere.wgsl`

| Constant | Pristine | Step 2 | Effect |
|---|---|---|---|
| `H_MIE` | 1200.0 | 950.0 | Dust hugs the ground, zenith stays blue |
| `BETA_M` | vec3f(21, 21, 21)e-6 | vec3f(38, 34, 28)e-6 | Roughly double aerosol, warm channel falloff, amber long paths |
| `MIE_G` | 0.76 | 0.80 | Stronger forward glow around the sun |
| `MS_BOOST` | 1.5 | 1.05 | Less blue shadow fill |
| Mie multiple-scattering term | 0.4 | 0.65 | Warm dust fill carries the shadows instead |
| Grazing band edge | 0.26 | 0.34 | Warm horizon band reaches higher |
| Grazing tint | vec3f(0.97, 1.0, 1.06) | vec3f(1.12, 0.98, 0.80) | Pale cool horizon becomes warm tan |
| Grazing strength | 0.82 | 0.78 | Slightly more of the baked colour survives the pull |
| Near-sky tilt | 0.42 | 0.30 | Short-path haze samples the low warm band |

Kept fixed in this file: `BETA_R`, `H_RAYLEIGH`, `DIST_POWER`, step counts,
`SHADOW_FILL`, the below-horizon band, the forward lobe `phaseMie(mu, 0.62)
* 5.5` and its 0.16 weight, and the exact mip 0 convergence. The seam
behaviour stays pristine while the colours inside it change.

### `src/render/sky.js`

| Value | Pristine | Step 2 | Effect |
|---|---|---|---|
| `tauM` | 0.0252 scalar | [0.036, 0.032, 0.027] | Matches new `BETA_M * H_MIE` per channel, beam gold deepens to (1.00, 0.78, 0.40) |
| Ground albedo | [0.83, 0.86, 0.91] | [0.55, 0.41, 0.27] | Sand bounce, lower and warmer ambient through the solve |
| `cloudAmount` | 0.55 | 0.32 | Sparse desert cirrus streaks |

The albedo constant keeps its pristine identifier in Step 2. Renaming is
cosmetic and can ride a later cleanup. Initial `sunColor` also stays,
since `syncFromSettings()` overwrites it before first render.

### `src/shaders/sky.fragment.wgsl`

| Value | Pristine | Step 2 | Effect |
|---|---|---|---|
| Ridge rock albedo | vec3f(0.052, 0.055, 0.066) | vec3f(0.105, 0.068, 0.046) | Warm dark rock on steep faces |
| Ridge snow albedo | vec3f(0.855, 0.885, 0.945) | vec3f(0.55, 0.41, 0.27) | Sand aprons matching the bounce albedo |
| Snow mask edges | smoothstep(0.46, 0.80) | smoothstep(0.30, 0.62) | Rock reads on real faces |
| Wrap diffuse, sand end | mix(0.15, 0.62, snowMask) | mix(0.15, 0.45, snowMask) | Sand wraps less light than snow |
| Subsurface strength | 0.45 | 0.30 | Back-lit sand glows less than back-lit snow |
| Disc radius | 0.0046 rad, both uses | 0.0060 rad, both uses | Dust-swollen disc |
| Disc peak | 42.0 | 34.0 | Softer disc, bloom headroom held |
| Aureole | pow(mu,1400)*5.5 + pow(mu,64)*0.28, scale 0.5 | pow(mu,700)*4.5 + pow(mu,24)*0.55, scale 0.55 | Broader glow, peak held near pristine |
| Cirrus shadow colour | vec3f(0.52, 0.60, 0.74) | vec3f(0.58, 0.52, 0.50) | Dusty mauve-grey in place of blue-grey |
| Cirrus alpha | cloud * 0.62 | cloud * 0.50 | Thinner cover |

### Paired settings values, for the CEO or employee 26

| Setting | Pristine | Step 2 | Note |
|---|---|---|---|
| `fogDensity` | 0.0072 | 0.0088 | Dustier aerial perspective, far dunes dissolve sooner |
| `ambientBlue` | 1.0 | 0.55 | Cool shadow shift softened so warm fill can read |

Both values already exist in the broken tree at these levels. The core sky
diff works without them. They are listed here so the palette lands as one
judged picture. `ambientIntensity` stays 1.0 for the first screenshot. If
shadows crush under the lower sand bounce, the first compensation knob is
`ambientIntensity` toward 1.15, ahead of any exposure move.

### Explicitly left out of Step 2

Round 2 code additions stay out: the second dust sheet (`H_DUST`,
`BETA_DUST`, `DUST_G`), baked dust shelves and glow lobes in the bake,
animated veils, the `dustAmount` uniform, the two-lobe aerial forward term,
and the shafts rewrite. Each one is new WGSL shape that has never compiled
in a rendering frame. They can return one at a time after Step 2 passes a
screenshot gate, with a shot after each addition.

## 7. Post pair cross-check

Sky and post meet at four points: exposure, bloom knee, shafts colour, and
the warm grade. The Step 2 values were sized to survive either post
version, pristine or the employee 5 desert grade.

Exposure and AgX. Pristine post runs AgX with saturation recovery 1.14,
contrast 1.14, exposure 0.105, bloom strength 0.22, vignette 0.22, grain
0.022. Sunlit snow sits near radiance 12 and lands near AgX normalised 0.79.
Step 2 keeps exposure and elevation, so sky radiance keeps its pristine
order of magnitude: the r3 port puts sun-azimuth horizon near 11 in red for
the fuller broken bake, and Step 2 carries a subset of that dust, so expect
the same neighbourhood. Exposed, that horizon sits near 1.0 to 1.2 in red.
Bright, inside the AgX shoulder, gradation intact. Zenith stays near
(0.17, 0.31, 0.54) radiance, exposed near (0.02, 0.03, 0.06), deep blue
against the warm horizon. The sand bounce lowers ambient, so shadowed
ground darkens while the sky holds. That split is the desert read, and the
screenshot gate judges whether it goes too far.

Bloom. Pristine prefilter thresholds in scene units at 3.0 with knee 1.4,
whatever its comment claims, and the composite adds bloom after exposure at
strength 0.22. Employee 5 fixed the units: prefilter applies exposure,
threshold 0.95 exposed, knee 0.40, soft ramp from 0.55, composite mix
0.45 near and 0.55 far. Under the desert knee, sun-side horizon haze
exposed near 1.0 to 1.2 blooms softly, anti-sun horizon exposed near 0.18
stays clean, and lit sand stays under the ramp. Aureole peak is the value
to watch. Pristine peak factor is `(5.5 + 0.28) * 0.5 = 2.89` times
`sunColor * sunScale`. Step 2 peak factor is `(4.5 + 0.55) * 0.55 = 2.78`.
Peak holds, spread widens. Disc peak drops from 42 to 34 while radius
grows, so disc area rises and peak falls. If the sun shot blooms too wide,
first trim is disc peak 34 toward 28, ahead of any bloom threshold move.

Shafts. The shafts pass receives `sky.sunRadiance` in a uniform named
`sunColor`, strength from `S.shaftStrength` at 0.30 in both trees. Step 2
beam radiance (16.1, 12.5, 6.5) sits slightly under pristine
(16.9, 12.9, 6.5), so shaft energy holds or dips a touch. Shafts only add
light. Nothing in this path can darken a frame, which matches the r3-04 and
r3-05 findings.

Warm grade stacking. Employee 5 grade adds white balance red times 1.06 and
blue times 0.90 at full warmth, split tone, and saturation recovery up to
1.24 in midtones in round 2. Stacked on the Step 2 warm horizon tint, the
anti-sun horizon is the saturation risk. First trim if it goes orange:
grazing tint blue 0.80 toward 0.86, or grazing strength 0.78 toward 0.70.
Sun warmth stays 1.0 either way, since it also drives beam colour, and
cooling the grade through `S.sunTempWarm` would cool the beam with it.
Vignette and grain need no sky-side change. Grain dithers the sky gradient,
which helps the taller warm band.

## 8. Gate for Step 2

One screenshot set, real player POV, four framings: toward the sun at ridge
height, anti-sun horizon, zenith to horizon sweep, and ridge feet where far
field meets sky. Pass signs: blue zenith, warm tan horizon band taller than
pristine, amber glow around a soft disc, sand aprons and dark rock on the
range, no seam line at the ridge feet, shadows warm with a cool edge.
Fail signs and first trims: orange anti-sun horizon, trim grazing tint;
crushed shadows, raise `ambientIntensity` toward 1.15; bloom wall toward
the sun, trim disc peak toward 28; grey zenith, check `MS_BOOST` landed at
1.05 and `H_MIE` at 950.

Cheap numeric probes to log beside the shot: `sky.sunDir` near
(0.860, 0.225, -0.457), `sky.sunRadiance` near (16.1, 12.5, 6.5),
`sky.sh[0..2]` positive with blue leading, and LUT max texel near 11 in red
at the sun-azimuth horizon. A zero or NaN in any of those routes the hunt
back to section 5, since Step 2 values cannot produce either.
