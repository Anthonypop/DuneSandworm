# Employee 19, Surf Wake, Round 4

Scope per COMPANY.md roster row 19: read `src/vfx/surfWake.js`, the wake shaders, and `src/shaders/lib/wake.wgsl` line by line, then propose the exact step 3c sand trench colour diff. No code edits in this report. Gate is the step 3c screenshot. Revert point is the last green commit before step 3c.

Files read in full:

- `src/vfx/surfWake.js` (764 lines)
- `src/shaders/lib/wake.wgsl` (241 lines)
- `src/shaders/wake.vertex.wgsl` (88 lines)
- `src/shaders/wake.fragment.wgsl` (310 lines)
- `src/shaders/wakeDepth.vertex.wgsl` (44 lines) and `src/shaders/wakeDepth.fragment.wgsl` (16 lines)
- `src/shaders/wakePrepass.vertex.wgsl` (42 lines) and `src/shaders/wakePrepass.fragment.wgsl` (16 lines)

Boundary checks read around the edges: the colour lines of `src/shaders/snow.fragment.wgsl` and `src/shaders/lib/shading.wgsl`, the surf brush in `src/character/snowContact.js`, and the wake references in `src/main.js`, `src/core/settings.js`, and `src/shaders/registry.js`.

## Wake map

### What the system is

One spine drives three outputs, and the file header at `surfWake.js:1` to `surfWake.js:27` states why they stay one system:

1. The wave: a swept mesh of two walls rising behind the bow, curling over, and collapsing after about 0.88 seconds.
2. The plume: spray emitted from the crest position the mesh is drawing, so it stays in register through a carve.
3. The crest and bow: the two walls converge ahead of the boots, reading as material splitting around the board.

The trench floor itself lives outside this module. `snowContact.js` `_surf` stamps the groove and the two berms into the deformation buffer, and `snow.fragment.wgsl` shades that ground. Employee 19 owns the thrown walls beside the trench. Employees 9, 10, and 11 own the ground palette, the deformation buffer, and the contact stamp. Step 3c colour work splits along exactly that line.

### src/vfx/surfWake.js

Constants, lines 43 to 79:

- `SPINE_MAX = 96` samples, `SPINE_STEP = 0.30` m between committed samples, so capacity covers 28.5 m.
- `LIFE = 0.88` s sets wake length through speed, giving about 16 m at top speed.
- `BOW_LEAD = 0.55` m ahead of the player, `MAX_HEIGHT = 2.4` m at a full speed hard carve.
- Lattice `COLS = 128`, `ROWS = 18`, two sides. `WAKE_CASCADES = 2` shadow cascades.
- Two module scratch objects, `_splits` and `_fwd`. Per frame allocation is zero by design.

Constructor, lines 90 to 160:

- Stores scene, sky, shadows, controller, spray, and terrain references.
- Allocates the spine ring as nine `Float32Array(SPINE_MAX)` fields: position x, y, z, right vector rx and rz, odometer travel, laid clock, strength, signed carve.
- Head index, count, odometer, clock, active flag, and two owed counters for plume and drift emission.
- Per column resolved arrays `_ampL`, `_ampR`, `_dist`, `_col`, kept so the plume emits from the crest the mesh draws.
- GPU side: a 96 by 3 float RGBA `RawTexture`, nearest sampling, clamp wrap. This is the spine texture the shaders read.
- Builds the lattice mesh, creates the beauty material, sets `renderingGroupId = 1`, starts invisible.
- Registers as a shadow caster for two cascades with a per cascade depth material factory.
- `this.debug = 0`, settable from the console as `SNOWFLOW.wake.debug`.

`_makeMaterial`, lines 162 to 193: beauty `ShaderMaterial` named `surfWake`, vertex and fragment both `wake`. Uniform list covers view projection, camera, spine counts, sun, SH ambient, cascades, fog and aerial terms, ambient, SSS, glints, wake time, wake debug, plus `SPELL_LIGHT_UNIFORMS`. Samplers: `wakeTex`, `skyLUT`, `cascade0` to `cascade2`. Back face culling off, since the curled sheet shows both faces in one frame. Binds the spine texture, sky LUT, cascade maps, `wakeCols`, and `wakeRows`.

`_makeDepthMaterial`, lines 195 to 214: one material per cascade, `wakeDepth` shaders, a `WAKE_CASCADE` define per cascade so each holds its own light matrix. Back face culling off, same spine texture.

`registerPrepass`, lines 235 to 254: `wakePrepass` material registered with the depth pass. The comment records two reasons: temporal reprojection needs the depth of the largest moving object, and the wall should occlude the trench beside it. The wake receives no screen space occlusion. Its only occlusion is the analytic barrel term in the fragment shader.

`setEnabled`, lines 256 to 259: settings toggle, hides the mesh at once when off.

`update`, lines 270 to 303: advances the clock and odometer from controller velocity. Active means `ch.surf > 0.06` and `ch.speed > 1.6`. On becoming active it may restart the spine, then writes the head sample every frame. It retires old samples, resolves amplitudes, sets visibility from enabled flag, count at least 2, and max amplitude over 0.01. Visible frames upload the spine texture and push uniforms. The plume runs whenever a spray field exists, visible or hidden.

`_maybeRestart`, lines 310 to 314: a gap over 0.25 s since the last head sample resets count to 0, so a new run never sweeps a wall across the ground between stop and start points.

`_writeHead`, lines 317 to 361: writes the live bow sample 0.55 m ahead of the controller facing, ground height from `terrain.heightAt`, right vector from facing, travel, clock, strength as `ch.surf * clamp01((ch.speed - 2.2) / 9.0)`, and carve copied from the controller. Once the bow has moved one `SPINE_STEP` from the last fixed sample, the head freezes, the ring advances, and the new live sample is seeded from the frozen one.

`_retire`, lines 364 to 371: drops tail samples older than `LIFE`.

`_resolve`, lines 383 to 440: the CPU decision point for side weighting. For each column newest first it computes distance behind the bow and age 0 to 1. Shape rises from 0.34 at the bow to full by about 1.6 m behind it. Envelope is `(1 - a01)` squared, reaching exactly zero at end of life so the tail degenerates onto its spine. Base amplitude is `MAX_HEIGHT * S.wakeHeight * strength * shape * env`. Carve clamps to -1 to 1, left bias takes the carve sign, right bias takes the opposite, so the outside of the turn receives the mass. Amplitude per side is `base * clampRange(0.45 + 0.55 * bias, 0.05, 1.0)`. Curl per side is `clampRange(0.42 + 0.58 * bias, 0.26, 1.0)`. Results land in `_ampL`, `_ampR`, `_dist`, `_col`, and in the spine texture rows: row 0 is x, y, z, distance; row 1 is rightX, rightZ, ampL, ampR; row 2 is curlL, curlR, age, 0. Returns max amplitude for the visibility test. One cosmetic note: the curl comment at lines 419 to 422 is duplicated verbatim. Leave it alone in step 3c.

`_plume`, lines 447 to 610: spray off the lip, rate per metre travelled so frame rate cannot thin it. Guards: count at least 3, surf at least 0.15, speed at least 3.0. Main stream is `88 * S.wakeSpray` per metre, capped at 150 per frame, sampled fractionally over the first 15 columns so grains spread along a continuous crest line. Side choice is weighted by resolved amplitude, position mirrors the shader section with base offset `0.24 + 0.44 * smoothstep01((dist - 0.3) / 2.3)` and lateral band `l0 + (0.35 + random * 0.55) * amp`, height biased toward the lip with a square root draw. Two populations: curtain at 72 percent, large slow high drag puffs, size 0.055 to 0.14, life 0.34 to 0.74 s, drag 4.5; throw at 28 percent, ballistic grains and 18 percent clods, drag 0.7 to 1.8. A second drift stream at `7 * S.wakeSpray` per metre, capped at 14, hangs low over the trench with drag 4.5 and life 1.5 to 3.1 s. Every `sp.emit` call passes position, velocity, size, life, clod flag, and drag. No colour argument exists here. Plume colour belongs to the spray material, employee 20, step 3d.

`_pushUniforms`, lines 612 to 650: camera, count, time, debug; sun direction, sun radiance, SH array from sky; cascade matrices, splits, params, texel size, softness 1.5, bias 0.018 from shadows; fog, aerial, ambient, SSS, and glint values from settings `S`. Depth and prepass materials receive count and time. Spell light uniforms are declared on the material and filled from `main.js`, per the reference at `main.js:156`.

`warmUp`, lines 660 to 674, and `_syntheticSpine`, lines 676 to 694: lays a straight 24 sample spine under the player, uploads it, shows the mesh, pushes uniforms, and compiles beauty, depth, and prepass pipelines behind the loading screen through `whenReady`. The first real update overwrites the synthetic spine.

`dispose`, lines 696 to 702: mesh, beauty material, depth materials, spine texture. The prepass material has no dispose call. Pre-existing, outside step 3c.

`buildLattice`, lines 710 to 748: static position attribute carrying `(column, row, side)` with side -1 and +1, two grids of 128 by 18, index buffer of `(COLS - 1) * (ROWS - 1) * 2 * 6`. Mesh is always active, unpickable, world matrix frozen, bounding info sync off, metadata carries triangle and vertex counts. Helpers `clamp01`, `clampRange`, `smoothstep01` at lines 750 to 762. `WAKE_COLS` and `WAKE_ROWS` exported at line 764.

### src/shaders/lib/wake.wgsl

Registered as the `snowWake` include in `registry.js:79`. Shared by beauty, depth, prepass, and the spell water vertex shader, which reuses `wakeSection` for the sweep spell. Geometry only. Zero colour constants in this file.

- `WAKE_STEPS = 20` integration steps, `WAKE_NORM = 3.35` crest normalisation, `WAKE_LATERAL = 0.70` lateral squash, lines 29 to 42.
- `wakeSection(q, curl)`, lines 60 to 73: integrates a turning tangent from -0.24 rad at the base to `1.65 + curl * 3.30` rad at the tip, 95 degrees for a heap and 284 degrees for a plunging lip. The 1.65 exponent concentrates arc length in the face and compresses the hook into the last fifth. Segment length thins by `1.0 - 0.40 * t` toward the lip.
- `wakeScalars(tex, count, u, side)`, lines 83 to 101: smoothstep weighted interpolation between spine samples, returning amplitude, curl, distance behind bow, and age for the requested side.
- `wakeSpine(tex, count, u)`, lines 109 to 127: Catmull-Rom through four spine positions, keeping the tangent continuous so the crest highlight carries no banding at the 0.3 m sample pitch.
- `wakePoint(tex, count, u, q, side, t)`, lines 133 to 188: the surface definition. Builds right and forward basis from the stored right vector, evaluates the section, spreads the wall base from `l0 = 0.24` at the bow to `0.68` behind it so the base clears the berm the groove brush throws at 0.45 to 0.6 m, adds a three octave lump field along the section normal scaled by `0.085 * smoothstep(0.12, 0.72, q)` and drifting with time, shears the lip backward by `-q * q * 0.34 * amp`, and sinks the whole wall 0.10 m so the base meets the trench floor.
- `wakeEroded(alongDist, q, age01, t)`, lines 205 to 241: discard test with two jobs, softening the top sixth of the section and dissolving the wall across the last third of its life. Two sheared, counter drifting noise octaves make the lip boil and tear. Called identically from beauty, depth, and prepass fragment shaders, so shadow and occlusion match the drawn surface.

### src/shaders/wake.vertex.wgsl

Includes `snowNoise` and `snowWake`. Reads `(column, row, side)` from position, derives `u` along the spine and `q` up the section, places the vertex with `wakePoint`, and differences the surface at offsets `du` and `dq` for the normal. The `* side` on `cross(Pq, Pu)` at line 74 corrects mirror handedness between the two walls, which is what puts barrel occlusion inside the correct curl. Degenerate normals at the collapsed tail fall back to up. Varyings out: world position, normal, q, along distance, age, amplitude, curl, view distance.

### src/shaders/wake.fragment.wgsl

Includes `snowNoise`, `snowShading`, `snowSpellLights`, `snowAtmosphere`, `snowWake`, and `snowShadowLookup`. Main flow, lines 76 to 310:

1. Erosion discard at line 80, before any lighting cost.
2. View and sun vectors, normal flipped toward the eye for the open sheet, `inside` flag true exactly when the eye sees the concave side of the curl, lines 82 to 99.
3. Grain detail: two oblique projections of world position feed `noised` at scales 26.0 and 5.5, perturbing the normal by 0.15 and 0.10 with footprint fades, lines 101 to 135.
4. Material constants at lines 139 to 152. This is the colour heart of the file, inventoried below.
5. Shadow lookup, wrap diffuse with wrap 0.66, direct term, lines 155 to 194.
6. Subsurface term through shared `snowSubsurface`, coupled to shadow by `mix(0.18, 1.0, shadow)`, lines 205 to 207.
7. GGX specular with the material roughness and f0, lines 209 to 217.
8. SH ambient plus a ground bounce term scaled by 0.30 and albedo, lines 219 to 224.
9. Sky reflection from the LUT at a roughness selected mip, lines 226 to 230.
10. Spell lighting, added before occlusion so the barrel darkens it too, lines 234 to 240.
11. Barrel occlusion and cave tint applied to the finished radiance, lines 262 to 263.
12. Glints through shared `snowGlints`, scaled 0.5, lines 265 to 271.
13. Aerial perspective through shared `applyAerial`, lines 273 to 278.
14. Debug switch, lines 288 to 307: modes 1 direct, 2 subsurface, 3 ambient, 4 sky spec, 5 sun spec, 6 occlusion, 7 shadow, 8 and 9 NdotL, 10 inside or outside face. Driven by `SNOWFLOW.wake.debug`.

### Depth and prepass shaders

`wakeDepth.vertex.wgsl` runs the same `wakePoint` into light space and passes q, along, age, and time. `wakeDepth.fragment.wgsl` applies the same erosion discard and writes depth. `wakePrepass.vertex.wgsl` runs the same `wakePoint` into camera clip space and passes view Z alongside the erosion inputs. `wakePrepass.fragment.wgsl` applies the same discard and writes view Z. No colour constants in any of the four files. Frozen for step 3c.

### Integration points

- `main.js:143` constructs `SurfWake` with scene, sky, shadows, character, spray, terrain. `main.js:144` wires the `showWake` setting. `main.js:145` registers the prepass caster. `main.js:180` awaits warm-up. `main.js:254` updates the wake before spray each frame.
- `settings.js:63` `wakeHeight = 1.0`, `settings.js:65` `wakeSpray = 1.0`, `settings.js:105` `showWake = true`, with UI rows at lines 167, 168, and 171. Geometry and density values, frozen for a colour step.
- `registry.js:22` imports the lib, lines 51 to 54 and 65 to 66 import the six wake shaders, line 79 registers `snowWake`, lines 112 to 115 and 129 to 130 register the shader names. Names stay frozen. Renaming `snowWake` touches the spell water shader too, so it belongs to a later cleanup step with its own gate.

## Colour inventory

Every colour bearing value in the wake files, with a keep or change call for step 3c:

| Location | Value | Role | Step 3c call |
|---|---|---|---|
| `wake.fragment.wgsl:139` | `albedo = vec3f(0.895, 0.920, 0.965)` | Freshly displaced snow, brighter and bluer than the field | Change to sand, see diff |
| `wake.fragment.wgsl:140` | `roughness = 0.80` | Loose granular surface | Keep, dry sand sits in the same range |
| `wake.fragment.wgsl:141` | `f0 = vec3f(0.026)` | Dielectric specular base | Keep, sand grains are dielectric |
| `wake.fragment.wgsl:152` | `thickness = mix(0.92, 0.32, smoothstep(0.15, 0.95, q))` | SSS thickness, deep at base, thin at lip | Keep, the gradient is the backlit lip read |
| `wake.fragment.wgsl:205` | `sssStrength * 0.45`, radius `1.5` | Subsurface strength and tint reach | Keep, tint itself lives in shared lib, see dependencies |
| `wake.fragment.wgsl:206` | `mix(0.18, 1.0, shadow)` | SSS shadow coupling | Keep |
| `wake.fragment.wgsl:222` | bounce `0.30 * ... * albedo` | Ground bounce into the wall | Keep, albedo carries the sand hue into the bounce |
| `wake.fragment.wgsl:237` | `sssStrength * 0.45`, radius `1.5` | Spell light SSS, matched to line 205 | Keep, the pair must stay matched |
| `wake.fragment.wgsl:262` | `caveTint` target `vec3f(0.55, 0.72, 1.0)` | Blue snow cave tint inside the curl | Change to a mild cool shadow tint, see diff |
| `wake.fragment.wgsl:270` | glint scale `0.5` | Sparkle strength on the wall | Keep, glint colour lives in shared lib |
| `surfWake.js` whole file | no colour values | Spine, plume, uniforms only | Frozen |
| `lib/wake.wgsl` whole file | no colour values | Section geometry and erosion only | Frozen |
| depth and prepass shaders | no colour values | Erosion discard and depth write only | Frozen |

Two observations drive the diff:

1. Wake albedo currently equals the loose snow target in `snow.fragment.wgsl:371`, the same triple `(0.895, 0.920, 0.965)`. The wall and the loose material in the trench read as one substance because they share one albedo. Step 3c preserves that identity with sand values.
2. The cave tint is the one place the wake shader hardcodes snow physics. It pushes enclosed areas toward saturated blue, correct for a snow cave where red absorbs over the scattering path. Inside a sand curl the enclosed area should cool slightly under sky bounce while keeping the sand hue from albedo. A saturated blue multiply over warm albedo lands grey violet. The tint target therefore moves close to neutral with a small cool bias.

The AgX warning in the occlusion comment at lines 174 to 191 inverts cleanly for sand. On snow, a half stop of darkening under the warm 13 degree sun reads as tan dirt. On sand, tan is the material. The barrel occlusion curve itself, `occ = mix(1.0, 0.30, barrel)` at line 191, stays untouched. Only the hue it drags toward changes.

## Exact step 3c diff, as text

One file, two lines. Apply only after step 2 has landed and passed its screenshot gate, per the COMPANY.md step order.

```diff
--- a/src/shaders/wake.fragment.wgsl
+++ b/src/shaders/wake.fragment.wgsl
@@ -136,6 +136,6 @@ fn main(input: FragmentInputs) -> FragmentOutputs {
 
     // ------------------------------------------------------------- material
     // Freshly displaced snow: brighter and rougher than the pack it came out of.
-    let albedo = vec3f(0.895, 0.920, 0.965);
+    let albedo = vec3f(0.720, 0.520, 0.300);
     let roughness = 0.80;
     let f0 = vec3f(0.026);
@@ -257,7 +257,7 @@ fn main(input: FragmentInputs) -> FragmentOutputs {
     //     which is why a real snow cave is blue and not grey. Tying the tint to
     //     the darkening rather than to `barrel` directly means the two can never
     //     drift apart.
-    let caveTint = mix(vec3f(1.0), vec3f(0.55, 0.72, 1.0), (1.0 - occ) * 0.95);
+    let caveTint = mix(vec3f(1.0), vec3f(0.80, 0.82, 0.95), (1.0 - occ) * 0.95);
     color *= occ * caveTint;
```

Value reasoning:

- Albedo `(0.720, 0.520, 0.300)` is a warm dry sand in the same linear range the snow values occupy, red dominant, blue at 0.42 of red. Freshly thrown sand reads slightly deeper and more saturated than the settled field, which matches the current relationship where wake albedo sits brighter than the field base at `snow.fragment.wgsl:320`. Roughness 0.80 and f0 0.026 already describe a loose dielectric granular material, so they carry over unchanged.
- Cave tint target `(0.80, 0.82, 0.95)` keeps a small cool bias for sky lit enclosure and drops the saturation that made snow caves blue. At maximum barrel occlusion, `occ` is 0.30 and the mix factor is 0.665, giving an effective multiplier near `(0.867, 0.880, 0.967)` over the finished radiance. The curl interior darkens and cools a touch while staying sand coloured.

Coordination rule with step 2, to check before applying: read the landed loose material target in `snow.fragment.wgsl`, currently line 371. If employee 9 lands a sand triple there that differs from `(0.720, 0.520, 0.300)` by more than 0.05 in any channel, substitute that exact triple into the wake albedo line instead, preserving the current identity between wall albedo and loose trench material. Record which triple shipped in the step 3c commit message. The cave tint line ships as written either way.

Comments stay untouched in step 3c. Several comment blocks still say snow, blue, and tan in the snow sense. COMPANY.md step 3c is colours only, and comment rewrites inflate the diff the guard has to review. A later rename and comment pass can sweep wake, contact, and terrain wording in one reviewed change.

## Dependencies owned by other employees

- Subsurface tint: `snowSubsurface` in `src/shaders/lib/shading.wgsl:87` to `lib/shading.wgsl:88` holds `shallowTint (0.94, 0.965, 1.0)` and `deepTint (0.55, 0.72, 1.0)`. Employee 9 owns `lib/shading.wgsl` in step 2. If step 2 leaves those tints blue, the backlit lip at debug mode 2 will read cool against warm albedo. The fix belongs in the shared lib at step 2, since terrain, wake, and spells all sample the same function. Employee 19 does not compensate inside the wake shader.
- Glint colour: `snowGlints` in the same shared lib, employee 9, step 2.
- Trench floor and berm colour: `snow.fragment.wgsl` compression and loose mixes at lines 326 and 371, employee 9 step 2, plus the contact stamp weights, employee 11 step 3c.
- Plume and drift colour: spray material, employee 20, step 3d. At the step 3c screenshot the plume will still render snow white against sand walls. That mismatch is expected at this gate and closes at step 3d. Judge step 3c on the walls and the trench.
- Sky, sun, fog, and aerial values arrive through uniforms from sky and settings, employees 3 and 12, step 2. The wake shader consumes them unchanged.

## Frozen list for step 3c

- All of `src/vfx/surfWake.js`: spine, resolve, plume rates, lattice, uniforms, warm-up.
- All of `src/shaders/lib/wake.wgsl`: section integral, spine interpolation, lump field, erosion. The spell sweep shares this file through `water.vertex.wgsl`, so any edit here is also a spell edit.
- `wake.vertex.wgsl`, both depth shaders, both prepass shaders.
- In `wake.fragment.wgsl`: roughness, f0, thickness gradient, SSS strength and radius at both call sites, shadow coupling, bounce scale, barrel occlusion curve, glint scale, grain perturbation, debug modes.
- Settings `wakeHeight`, `wakeSpray`, `showWake`, and every registry name including `snowWake`.

## Step 3c screenshot gate checklist

Parent screenshots in Anthony Chrome are the render proof, per COMPANY.md. Capture and judge:

1. Straight surf at speed: both walls sand coloured, bow convergence ahead of the boots, wall base meeting the trench berm with no white seam.
2. Hard carve left and hard carve right: outside wall tall and warm, inside wall low, curl interior darkened and mildly cool, zero blue or violet cast inside the barrel.
3. Sun behind the lip: backlit crest glows warm through the thickness gradient. A cool or grey lip points at the shared SSS tint, employee 9 territory, and gets reported rather than patched here.
4. Tail of the wake: erosion dissolves the wall into the field colour with no hard cut edge and no pale fringe.
5. Debug modes if any term looks wrong: `SNOWFLOW.wake.debug = 1` direct, `2` subsurface, `6` occlusion, `10` inside and outside face agreement between the two walls.
6. Known expected mismatch at this gate: white plume and drift spray until step 3d, white character and scarf until step 3b ordering allows, spell colours until step 3d.

Any render break reverts to the last green commit and the diff gets redone smaller, per COMPANY.md. The smallest fallback is the albedo line alone, with the cave tint line following in its own commit and screenshot.
