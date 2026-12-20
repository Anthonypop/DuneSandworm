# R5X A03 Sky Reader: LUT Bake Teach-Back and Frozen Sun Values

Dept A3 Reading Academy. Read-only study of the pristine reference in
`~/workspace/snowflow-reference`. No reference file was changed.

## 1. Files read line by line

| File | Lines | Job |
|---|---:|---|
| `src/render/sky.js` | 387 | Sun state, LUT ownership, bake trigger, ground bounce solve, SH projection, skybox uniforms |
| `src/shaders/lib/atmosphere.wgsl` | 404 | Nishita sky integral, lat-long mapping, aerial perspective |
| `src/shaders/skyBake.fragment.wgsl` | 21 | One texel of LUT bake: UV to direction to `nishitaSky` |
| `src/shaders/sky.fragment.wgsl` | 202 | Skybox pixel: LUT, far ridge, solar disc, aureole, cirrus |
| `src/shaders/sky.vertex.wgsl` | 21 | Camera-pinned cube, direction varying, far-plane depth |
| `src/core/settings.js` | 269 | Sun and atmosphere defaults plus slider ranges |

Cross-checks only: `src/shaders/registry.js` registers `atmosphere.wgsl` as
`#include<snowAtmosphere>` and `skyBake.fragment.wgsl` as
`skyBakePixelShader`. `src/shaders/lib/shading.wgsl` lines 323 to 340 hold the
`shIrradiance` consumer that the SH ordering in `sky.js` must match.
`src/shaders/lib/noise.wgsl` line 15 supplies `PI = 3.14159265359`, which
`atmosphere.wgsl` uses without defining it.

Two stale comments to ignore when porting. The header of `atmosphere.wgsl`
says 16 view steps by 8 light steps and a cubemap. The code runs 32 view steps
by 8 light steps into an equirectangular 2D LUT. The comment in
`skyBake.fragment.wgsl` mentions the solar disc. The bake shader adds no disc.
The disc lives only in `sky.fragment.wgsl`, after the LUT sample. That split
is deliberate: a disc spike inside the LUT would wreck the SH fit and every
specular reflection sample.

## 2. Frozen sun values

### 2.1 Settings defaults, exactly as shipped

Source: `src/core/settings.js` lines 17 to 44. These are the values to freeze
for a first faithful port. Change them only as a deliberate art decision with
a before and after screenshot.

| Key | Frozen value | Slider range and step | Meaning |
|---|---:|---|---|
| `sunAzimuth` | 118 | 0 to 360, step 1 | Degrees, compass bearing of the sun |
| `sunElevation` | 13.0 | 0.5 to 45, step 0.1 | Degrees above horizon |
| `sunIntensity` | 4.2 | 0 to 10, step 0.05 | Slider units, scaled by 5.5 before use |
| `sunTempWarm` | 1.0 | 0 to 1, step 0.01 | 0 neutral white, 1 full warm low-sun tint |
| `ambientIntensity` | 1.0 | 0 to 3, step 0.01 | SH ambient multiplier downstream |
| `ambientBlue` | 1.0 | 0 to 2, step 0.01 | Cool shadow shift strength downstream |
| `fogDensity` | 0.0072 | 0 to 0.03, step 0.0001 | Aerial extinction density |
| `fogHeightFalloff` | 0.045 | 0 to 0.3, step 0.001 | Per metre, about 22 m scale height |
| `fogStart` | 24 | No slider in schema | Metres before extinction starts |
| `aerialStrength` | 1.0 | 0 to 2, step 0.01 | Exponent on transmittance |
| `windDirection` | 42 | 0 to 360, step 1 | Degrees, drives cirrus drift and dune shear |
| `windStrength` | 1.0 | 0 to 2, step 0.01 | Not read by the sky files |
| `showMountains` | true | Toggle | Far ridge on the skybox |
| `mountainHeight` | 2150 | 0 to 2500, step 10 | Ridge peak height, metres |
| `shaftStrength` | 0.30 | 0 to 2, step 0.01 | Post shafts, outside the sky files |
| `exposure` | 0.105 | 0.01 to 0.6, step 0.005 | Tonemap exposure the sun scale was tuned against |

The elevation comment carries the art rule: low enough for long raking
shadows, high enough that the beam still carries energy. Below about
10 degrees the air mass eats the beam and the scene goes flat and sky-lit.
The design band in both sky headers is a sun 5 to 15 degrees up, with 13 as
the shipped point inside it.

Wind direction 42 sits 76 degrees away from sun azimuth 118. The settings
comment asks for a 70 to 80 degree separation so sastrugi ridges do not align
with the sun and flatten. Keep that separation if either angle moves.

### 2.2 Derived sun state at the frozen defaults

Computed from `syncFromSettings` in `src/render/sky.js` lines 154 to 196.
These numbers are the acceptance check for a port. If a reimplementation
prints different values at the defaults, the port is wrong before any pixel
comparison starts.

| Derived value | Formula | Frozen result |
|---|---|---:|
| `sunScale` | `sunIntensity * SUN_SCALE_BASE` = 4.2 * 5.5 | 23.1 |
| `sunDir.x` | sin(118 deg) * cos(13 deg) | 0.860318 |
| `sunDir.y` | sin(13 deg) | 0.224951 |
| `sunDir.z` | cos(118 deg) * cos(13 deg) | -0.457439 |
| Zenith angle | acos(`sunDir.y`) in degrees | 77.0 deg |
| Kasten-Young air mass | 1 / (cos(77 deg) + 0.50572 * (96.07995 - 77)^-1.6364) | 4.366629 |
| Beam transmittance R | exp(-(0.0464 * 1.0 + 0.0252) * 4.366629) | 0.731505 |
| Beam transmittance G | exp(-(0.108 * 1.0 + 0.0252) * 4.366629) | 0.558984 |
| Beam transmittance B | exp(-(0.265 * 1.0 + 0.0252) * 4.366629) | 0.281620 |
| `sunRadiance` | transmittance * 23.1 per channel | (16.8978, 12.9125, 6.5054) |
| `sunColor` | transmittance divided by its max channel | (1.0, 0.764155, 0.384987) |

Read the shape of that result. Blue keeps only 28 percent of its beam while
red keeps 73 percent. That gap is the whole warm-light and cool-shadow split,
and it falls out of the physics constants with no hand-picked tint. The
`sunTempWarm` slider only scales the Rayleigh optical depths `tauR` before
the exponential. At warmth 0 the beam still loses the flat Mie term
`tauM = 0.0252` on every channel, so it dims evenly and stays white.

Consistency check worth keeping: `tauR` equals `BETA_R * H_RAYLEIGH` from the
shader, channel by channel. 5.8e-6 * 8000 = 0.0464. 13.5e-6 * 8000 = 0.108.
33.1e-6 * 8000 = 0.2648, rounded to 0.265 in `sky.js`. The CPU sun colour
and the GPU sky integral therefore describe the same atmosphere. The Mie side
is close with a deliberate gap: `BETA_M * H_MIE` = 21e-6 * 1200 = 0.0252,
which matches `tauM`, while the shader integral multiplies Mie optical depth
by an extra 1.1 extinction factor. Port both numbers as written.

### 2.3 Constructor placeholders, replaced before first use

`Sky` construction seeds `sunDir = (0, 0.2, 1)`, `sunColor = (1, 0.85, 0.66)`,
`sunRadiance = (1, 1, 1)`, `sunScale = 1`, `groundBounce = (0, 0, 0)`, a
zeroed 36-float `sh` array, and `_dirty = true`. `syncFromSettings` runs at
the top of both `update` and `solve`, so the placeholders only matter if some
consumer reads the sun before either call. The seed `sunDir` is not unit
length either. Never sample it raw.

### 2.4 Hard constants inside the sky files

| Constant | Value | Where |
|---|---:|---|
| `LUT_W` x `LUT_H` | 512 x 256 | `sky.js` lines 25 to 26 |
| `SH_W` x `SH_H` | 64 x 32 | `sky.js` lines 27 to 28 |
| `SUN_SCALE_BASE` | 5.5 | `sky.js` line 35 |
| Dirty threshold per sunDir component | 1e-6 | `sky.js` lines 161 to 163 |
| `tauR` | (0.0464, 0.108, 0.265) | `sky.js` line 186 |
| `tauM` | 0.0252 | `sky.js` line 187 |
| Air mass cap | 40 | `sky.js` line 182 |
| `SNOW_ALBEDO` | (0.83, 0.86, 0.91) | `sky.js` line 387 |
| Solve iterations | 3, plus a final bake and projection | `sky.js` lines 234 to 240 |
| `cloudAmount` uniform | 0.55 hardcoded in `render` | `sky.js` line 358 |
| `EARTH_R` | 6360000 m | `atmosphere.wgsl` line 18 |
| `ATMOS_R` | 6420000 m | `atmosphere.wgsl` line 19 |
| `H_RAYLEIGH` | 8000 m | `atmosphere.wgsl` line 20 |
| `H_MIE` | 1200 m | `atmosphere.wgsl` line 21 |
| `BETA_R` | (5.8e-6, 13.5e-6, 33.1e-6) per metre | `atmosphere.wgsl` line 24 |
| `BETA_M` | (21e-6, 21e-6, 21e-6) per metre | `atmosphere.wgsl` line 25 |
| `MIE_G` | 0.76 | `atmosphere.wgsl` line 26 |
| `MS_BOOST` | 1.5 | `atmosphere.wgsl` line 31 |
| View steps `STEPS` | 32 | `atmosphere.wgsl` line 79 |
| Light steps `LIGHT_STEPS` | 8 | `atmosphere.wgsl` line 80 |
| `DIST_POWER` | 2.5 | `atmosphere.wgsl` line 102 |
| Observer height | `EARTH_R + 800` m | `atmosphere.wgsl` line 57 |
| Mie extinction factor | 1.1 on optical depth | `atmosphere.wgsl` lines 150 and 158 |
| `SHADOW_FILL` | 0.5 | `atmosphere.wgsl` line 193 |
| Multiple-scatter Mie weight | 0.4 | `atmosphere.wgsl` line 197 |
| Ground handover smoothstep | -0.030 to -0.005 on `rayDir.y` | `atmosphere.wgsl` line 219 |
| Grazing desaturation | smoothstep 0 to 0.26, mix 0.82, tint (0.97, 1.0, 1.06) | `atmosphere.wgsl` lines 246 to 248 |
| Near-sky upward tilt | +0.42 on Y, mip 3.0 | `atmosphere.wgsl` line 329 |
| Aerial forward lobe | `phaseMie(mu, 0.62) * 5.5`, added at 0.16 | `atmosphere.wgsl` lines 367 to 369 |
| Inscatter crossfade | smoothstep 0.55 to 0.995 on extinction | `atmosphere.wgsl` line 374 |
| Solar disc angular radius | 0.0046 rad, about 0.53 deg diameter | `sky.fragment.wgsl` line 160 |
| Disc brightness | `sunColor * sunIntensity * 42.0 * limb` | `sky.fragment.wgsl` line 163 |
| Limb darkening | pow(max(0, 1 - r^2 * 0.72), 0.42) | `sky.fragment.wgsl` line 162 |
| Aureole | pow(mu, 1400) * 5.5 + pow(mu, 64) * 0.28, then * 0.5 | `sky.fragment.wgsl` lines 165 to 166 |
| Ridge band gate | `ridgeAmp > 1.0`, dir.y between -0.050 and 0.230 | `sky.fragment.wgsl` line 149 |
| Skybox far depth | `clip.z = clip.w * 0.999999` | `sky.vertex.wgsl` line 19 |
| Skybox scale | `camera.maxZ * 0.5` | `sky.js` line 351 |

## 3. Teach-back: how the LUT bake works

### 3.1 Why a bake exists at all

The sky model is a Nishita single-scattering integral: for each view
direction, march through the atmosphere, and at each step march again toward
the sun to find how much sunlight survives to that point. That is 32 view
steps times 8 light steps, 256 inner iterations per direction, before phase
functions and exponentials. Per pixel per frame that cost is absurd. Per
direction once, into a texture, it is trivial, because the sky only changes
when the sun moves.

So the system splits in two. The expensive integral bakes into an
equirectangular LUT. Everything cheap reads the LUT: the skybox pixel, the
ambient SH, specular reflections in snow, water, crystal and character
shaders, and the aerial inscatter colour. One texture is the single source
of sky radiance for the whole frame. That unity is the point. If the skybox
and the fog and the reflections each computed their own sky, they would
disagree at exactly the horizon line where the eye checks for a seam.

### 3.2 The two textures

`bake()` renders the same `skyBake` shader into two procedural textures with
identical uniforms: `sunDir`, `sunIntensity` set to `sunScale` (23.1 at
defaults, watch the name change), and `groundBounce`.

The main LUT is 512 by 256, half float RGBA, trilinear sampling with mipmaps
generated, wrap on U, clamp on V, manual refresh. Half float matters: sky
radiance at these scales overflows 8-bit and bands in 16-bit fixed. Mipmaps
matter because reflection shaders sample rough mips as a poor man's
prefilter, and the aerial near-sky lookup reads mip 3. Wrap U matters because
azimuth is periodic; clamp V matters because the poles are ends, not loops.

The SH LUT is 64 by 32, full float RGBA, bilinear, no mipmaps. It exists to
be read back to the CPU. Full float keeps the readback exact, and 2048 texels
is small enough that a CPU reduction beats dispatching a GPU one. Both
textures set `refreshRate = 0`, so Babylon never re-renders them on its own
schedule. Only `bake()` triggers a render.

One trap is documented in `bake()` itself: `groundBounce` is a `Color3`, so
it goes through `setColor3`. Passing it to `setVector3` reads `.x/.y/.z`,
finds undefined, and writes NaN into the uniform buffer. A NaN ground bounce
poisons every below-horizon texel and then the SH. Keep the setter matched
to the type in any port.

### 3.3 One texel of bake

`skyBake.fragment.wgsl` is three lines of logic. Convert the texel UV to a
world direction with `latLongToDir`, call `nishitaSky`, write RGBA with alpha
1. The mapping: phi = (u - 0.5) * 2PI, theta = v * PI, direction =
(sin theta sin phi, cos theta, sin theta cos phi). So v = 0 is the zenith,
v = 0.5 is the horizon, v = 1 is straight down, and u = 0.5 faces +Z. The
inverse `dirToLatLong` uses atan2(d.x, d.z) for u and acos(d.y) for v. Bake
and sample use the same pair, so a direction written is the direction read.
Any port that flips a sign here rotates the whole sky against the sun disc,
which is drawn from `sunDir` directly and will expose the error instantly.

### 3.4 Inside `nishitaSky`, step by step

Geometry first. The observer stands at `EARTH_R + 800` metres, 800 m above a
spherical planet of radius 6360 km, inside an atmosphere shell reaching
6420 km, so 60 km of air overhead. `raySphereFar` finds where the view ray
exits the atmosphere. A miss returns black. A ray aimed into the planet gets
clipped at the near surface intersection, which caps the march length and
later triggers the ground bounce blend.

Sample placement is the line the author calls the most important in the
integral. View steps follow a power law: the i-th boundary sits at
`march * ((i+1)/32)^2.5`. Air density falls exponentially with height, so
nearly all scattering happens in the first few kilometres. A uniform march
near the horizon puts its first sample about 14 km out and 15 km up, past the
air that matters, and the LUT dives by over a stop in the last degrees before
the horizon. The measured failure was 1.86 at +3.5 degrees, 0.84 at 0, 1.29
at -0.5 along the anti-sun azimuth: a dark notch wrapped around the horizon.
The power law puts the first of 32 samples about 60 m out on a grazing ray
and still reaches the top of the atmosphere. Each step integrates over its
true width `stepLen`, so the quadrature stays honest. Do not simplify this to
uniform steps in a port. The notch returns, and aerial perspective paints the
far field with it.

Per step, the code computes height `h`, then density-weighted path lengths
`dR = exp(-h/8000) * stepLen` and `dM = exp(-h/1200) * stepLen`, accumulated
into view optical depths `odR` and `odM`. Then the inner march: 8 uniform
steps from the sample toward the sun, accumulating light optical depths `lR`
and `lM`. If any light sample dips below the surface, the sample is occluded:
it sits in the planet shadow.

Occluded samples are kept, in separate sums `shadR` and `shadM`, attenuated
along the view path only. Throwing them away drew a dark brown band a degree
or two above the anti-sun horizon, because at a 13 degree sun most of a
grazing anti-sun path lies in planet shadow. Lit samples accumulate into
`sumR` and `sumM` with full two-path attenuation
`exp(-(BETA_R*(odR+lR) + BETA_M*1.1*(odM+lM)))`. The 1.1 is Mie extinction
exceeding Mie scattering, a small absorption allowance.

Phase functions weight the result by scattering angle. `mu` is the dot of
view and sun directions. Rayleigh phase is (3/(16PI)) * (1 + mu^2), gentle
and symmetric. Mie phase is the Henyey-Greenstein form with g = 0.76,
strongly forward peaked: about 2.83 at mu = 1 against about 0.0099 at
mu = 0. That forward lobe is the bright haze around the sun. Single-scatter
colour is `sunIntensity * (sumR * BETA_R * pr + sumM * BETA_M * pm)`, where
`sunIntensity` here is the uniform carrying `sunScale`, 23.1 at defaults.

Multiple scattering is faked with one isotropic pass. Single scattering
underestimates a clear sky by roughly a factor of three, blue most of all,
and uncorrected shadows go beige instead of blue. The correction adds
`sunIntensity * ((sumR + shadR*0.5) * BETA_R * 1.5 + (sumM + shadM*0.5) *
BETA_M * 0.4) / (4PI)`. Shadowed samples enter here at half weight and
nowhere else: scattered light filling the planet shadow from lit air around
it. `MS_BOOST = 1.5` was tuned so diffuse sky irradiance lands near 15
percent of direct-normal solar.

Below the horizon, the sky is snow. When the ray hits the planet, colour
mixes to `groundBounce` with `downT = 1 - smoothstep(-0.030, -0.005,
rayDir.y)`, a fast handover across roughly 1.7 degrees of dir.y. Wide
handovers leave a dark stripe where the clipped march accumulated almost no
scattering, exactly where ground meets sky and where distant surfaces
converge. Fast is correct here because a hundred kilometres of snow at that
path length reads as haze anyway.

Last, the optically thick horizon fix. A horizontal path through this model
extinguishes blue, mostly extinguishes green, and leaves a saturated olive
band no real sky shows. Real thick paths go pale through high-order
scattering. The stand-in pulls the last dozen degrees toward their own
luminance: `grazing = 1 - smoothstep(0, 0.26, abs(rayDir.y))`, luminance
weights (0.30, 0.42, 0.28), mix factor `grazing * 0.82`, target tinted
(0.97, 1.0, 1.06) for a pale slightly cool result. Sun warmth survives
because disc, aureole and forward lobe are added after the LUT. This term
was widened and strengthened once aerial perspective started converging the
far field onto this band. Weakening it brings back a tan wash across the
anti-sun quarter of the frame.

### 3.5 The ground bounce solve: sky and snow lighting each other

The LUT depends on `groundBounce`. The ground bounce depends on the LUT,
through the SH. Snow reflects about 85 percent of what lands on it, so the
bounce is a major light source, and the two must be solved together.
`solve()` iterates:

1. `syncFromSettings`, wait for both bake textures to compile, clear dirty.
2. Reset `groundBounce` to black.
3. Repeat 3 times: `bake()`, `projectSH()`, `_updateGroundBounce()`.
4. Final `bake()`, final `projectSH()`.

That is 4 bakes of each texture, 8 procedural renders, and 4 CPU readbacks
of 2048 texels. Convergence is fast because each round trip multiplies by
albedo below 1. The final pair guarantees the SH the shaders use matches the
LUT they sample, with the converged bounce inside both.

`_updateGroundBounce` computes irradiance on horizontal ground: direct sun
`sunRadiance * max(0, sunDir.y)` plus sky hemisphere irradiance from the SH
for an up normal. Then Lambertian re-emission, `groundBounce = SNOW_ALBEDO *
E / PI` per channel. For a desert port this is the first value to re-derive:
sand albedo is lower and far warmer than (0.83, 0.86, 0.91), so the bounce
term shrinks and warms, shadows lose their blue fill, and the whole ambient
balance shifts. Change the albedo in one place and let the iteration find
the new equilibrium. Do not hand-tune the bounce colour directly.

`_irradianceUp` is `shIrradiance` specialised to n = (0, 1, 0): only
coefficients 0, 1, 6 and 8 survive, with weights 0.886227, 2 * 0.511664,
-0.247708 and -0.429043. It matches the general consumer in `shading.wgsl`
term for term. Keep them in sync if either changes.

### 3.6 SH projection

`projectSH` reads back the 64 by 32 float LUT and projects it into 9
spherical harmonic coefficients per channel, stored as 36 floats: 9 vec4
slots with RGB in xyz and w unused. Each texel direction comes from the same
lat-long convention as the bake, at texel centres: theta from (y + 0.5)/32 *
PI, phi from ((x + 0.5)/64 - 0.5) * 2PI. Solid angle weight is
`sin(theta) * (2PI/64) * (PI/32)`. The sine factor is the equirectangular
correction: polar texels cover less sky and must count for less.

Basis ordering is the trap for porters. This code uses Y0 constant, then
Y1 = 0.488603 * dy, Y2 = 0.488603 * dz, Y3 = 0.488603 * dx, then band 2 as
dx*dy, dy*dz, (3*dz^2 - 1), dx*dz, (dx^2 - dy^2) with constants 1.092548,
0.315392 and 0.546274. The z axis plays the role many textbooks give to y.
The consumer `shIrradiance` in `shading.wgsl` mirrors this ordering exactly,
including `sh[6]` keyed on n.z and `sh[8]` on n.x^2 - n.y^2. Copying a
standard SH snippet from memory will scramble the ambient direction. Copy
the pair together or neither.

Readback is async. `projectSH` awaits `readPixels`, and `update` fires
`solve()` without awaiting it, so a sun slider drag settles over the next few
frames with no stall. There is no re-entrancy guard: dragging fast can stack
overlapping solves, each resetting `groundBounce` and rebaking. The last
finisher wins, and since every solve reads current settings at its start,
the visible risk is wasted bakes and a brief ambient flicker, not a wrong
final state. A port that adds a guard must preserve the settle behaviour.

### 3.7 When a rebake triggers, and when it silently does not

`update()` is safe to call every frame. It syncs settings, returns false if
not dirty, returns false while either bake texture is still compiling, else
clears dirty, starts `solve()`, returns true.

Dirty is set in exactly two places: construction, and `syncFromSettings` when
any `sunDir` component moves by more than 1e-6. That means azimuth and
elevation changes rebake. Intensity and warmth changes do not. Dragging
`sunIntensity` updates `sunScale`, `sunRadiance` and the disc brightness
immediately, while the LUT keeps the old scale baked in, so sky brightness
and direct sun drift off the shared radiometric scale the design insists on.
Warmth changes `sunColor` and `sunRadiance` with no LUT change at all, which
is mostly harmless because warmth never enters the bake uniforms. Intensity
is the real gap: it is a bake uniform under the name `sunIntensity`. Freeze
intensity at 4.2, or fix the dirty check to include `sunScale`, before
exposing an intensity slider in a port. Calling `solve()` directly, as load
does, always rebakes regardless of dirty.

### 3.8 Runtime reads of the baked sky

The skybox is a size 2 cube, back faces drawn, depth write off, rendering
group 0, always active, not pickable. The vertex shader scales cube position
by `camera.maxZ * 0.5`, adds camera position, passes raw cube position as
the direction varying, and forces clip z to 0.999999 * w so the sky fills
exactly what terrain does not cover. Direction comes from cube position, so
the sky is rotationally correct at any camera translation. Babylon here is
not reversed-Z; the comment warns the depth trick flips if that changes.

The sky fragment samples the LUT at mip 0, then layers in order: far ridge
where the band gate passes, solar disc, aureole, cirrus. Order has visible
consequences. The ridge replaces LUT colour where it hits. Disc and aureole
add on top of ridge and sky alike. Cirrus mixes over everything, including
the disc, at up to 0.62 * cloud amount. `render()` sets uniforms each frame:
camera position, sky scale, sun direction, colour, scale, time, wind
direction as (sin, cos) of wind azimuth, hardcoded cloud amount 0.55, sun
radiance, SH array, ambient intensity, ridge amplitude (mountain height or
0 when mountains are off), and the four fog values so the ridge hazes with
the same atmosphere as the field.

The ridge shading reuses the snow material logic: wrapped diffuse with wrap
mixing 0.15 rock to 0.62 snow by snow mask, `snowSubsurface` for back-lit
glow, SH ambient, plus a self-bounce term at 0.30 weight. Snow mask comes
from steepness alone, smoothstep 0.46 to 0.80 on 1 - N.y, with rock albedo
(0.052, 0.055, 0.066) and snow albedo (0.855, 0.885, 0.945). No snow line:
polar range, rock only where faces are too steep to hold snow. The ridge
band reaches below the horizon to dir.y -0.050 on purpose, so terrain drawn
after the sky occludes the range feet at their true silhouette instead of a
ruled horizontal fade line.

Cirrus projects view direction onto a high plane, drifts with wind and time
at 0.004, rotates into wind space, stretches x by 0.28 so streaks run with
the wind, and takes 4-octave fbm. Cloud amount fades at horizon and partly
at zenith. Colour mixes cool (0.52, 0.60, 0.74) toward `sunColor * 1.35` by
a sun-facing factor, scaled by 0.55 + sunScale * 0.06, which is 1.936 at
defaults. Restrained by design: clean gradient first, clouds as texture.

### 3.9 Aerial perspective: the runtime half of the atmosphere

`aerialTransmittance` integrates height-falloff extinction analytically
along the camera to surface segment. Distance past `fogStart` (24 m) counts.
The closed form handles sloped rays, with a flat-ray branch when |dy| is
under 0.01, and rescales by the counted fraction of the segment. Result is
transmittance 0 to 1. `applyAerial` turns it into extinction
`ext = clamp(1 - t^aerialStrength)` and mixes shaded colour toward an
inscatter colour by ext.

The inscatter colour is where two earlier versions failed, and the current
design is a crossfade between two lookups. Near paths use `aerialNearSky`:
view direction tilted up by 0.42, mip 3, so short haze takes the cool dome
colour instead of the horizon band colour that belongs to a hundred
kilometre path. Plus a forward-scatter lobe, `phaseMie(mu, 0.62) * 5.5 *
0.16`, times the sun colour argument. Watch that argument: the parameter is
named `sunColor`, and callers including `sky.fragment.wgsl` pass
`sunRadiance`, the full 16.9, 12.9, 6.5 vector. At mu = 1 the lobe factor is
about 0.988, so near inscatter toward the sun gains roughly the full sun
radiance. That is tuned behaviour with the values as passed. Passing
normalised `sunColor` instead would cut sun-facing haze by an order of
magnitude.

Far paths use the exact sky: mip 0, no tilt, the identical lookup the sky
material draws. Crossfade is smoothstep 0.55 to 0.995 on extinction, roughly
100 m to 700 m on shipped fog. The lobe fades out inside the same crossfade,
because over kilometres the LUT already contains the aureole and adding the
lobe again double-counts it into a white wall. At full extinction a hazed
surface and the sky pixel beside it are the same number, so the far edge of
the terrain dissolves with no silhouette. Any port must keep the exact lookup
bit-identical to the skybox lookup, same mip, same mapping, or the seam
returns.

## 4. Port checklist

1. Freeze section 2.1 values first. Verify section 2.2 derived numbers print
   from the port before rendering anything.
2. Bake equirect 512 by 256 half float with mips, wrap U, clamp V, plus the
   64 by 32 float readback copy. Manual refresh only.
3. Keep 32 by 8 steps, `DIST_POWER` 2.5, true step widths. Uniform steps
   reopen the horizon notch.
4. Keep occluded samples for the isotropic pass at half weight. Dropping
   them reopens the anti-sun band.
5. Keep the fast ground handover and the 0.82 grazing desaturation. Both
   protect the horizon line the far field converges onto.
6. Solve ground bounce by iteration, 3 rounds plus final bake and
   projection. Re-derive albedo for sand in `SNOW_ALBEDO` only.
7. Copy SH projection and `shIrradiance` as a matched pair with z-up band
   ordering.
8. Decide the intensity dirty gap on purpose: freeze 4.2 or add `sunScale`
   to the dirty check. Do not inherit it by accident.
9. Keep disc and aureole out of the LUT, added in the sky material after the
   sample, cirrus last.
10. Keep aerial exact lookup identical to the skybox lookup, and pass
    `sunRadiance` into the lobe exactly as current callers do.
11. Match setter types for `Color3` uniforms. The NaN failure mode is silent
    and total.
