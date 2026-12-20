# Round 5, Employee 15: Abilities II study

Scope: pristine `src/spells/bloom.js`, `crystallize.js`, `crystals.js`,
`vortex.js`, the water and crystal shaders, and `lib/spellLights.wgsl` in
`~/workspace/snowflow-reference`, read against prior maps `15-abilities2.md`
and `r2-15-abilities2.md`. Read-only study. This note is the only file written.

## 1. Teach-back

### Shared shape

Spells 3 and 5 are strand writers. Bloom acquires one strand from
`ctx.water`, Vortex acquires three, and each frame they write spine samples
with `water.column(...)` and finish with `water.setParams(strand, PROFILE_TUBE,
milk, alpha, cols)`. The `milk` value is the sand load dial in the recolour:
0.42 for Bloom, 0.88 for Vortex. Spell 4 is different. Crystallize plants
geometry into the `CrystalField` pool in `crystals.js` and then walks away;
the crystals age on their own clock. All three spells also write terrain
through `ctx.deform.brush(...)`, emit grains through `ctx.spray`, and declare
lights through `ctx.lights.add(...)`. Nothing here owns a pass, a framebuffer,
or the camera.

One convention runs through every strand: column 0 is the leading edge and
`u` measures distance behind it. Bloom column 0 is the head, Vortex column 0
is the top of the helix, so `u` runs downward in both and the relief field in
`lib/water.wgsl` drifts the same way for every spell.

### Spell 3: Bloom (`bloom.js`, 312 lines)

Three clocks, and the header is right that this is the whole design.

- Column: fast. Burst fires once at t = 0.10 s. Rise runs 0.10 to 0.44 s,
  hold, then collapse 0.95 to 1.75 s by running the height back down rather
  than fading alpha, so the mass withdraws into the crater. Height 5.6 m,
  girth 0.66 m, 34 columns. Radius shape is broad foot, waisted middle,
  flared head, with a random lean per cast plus sway, because a vertical
  cylinder reads as a primitive. Foam peaks at head and foot.
- Crater: instant and permanent. One brush at the burst frame (radius 1.15,
  depression 0.52, rim 0.40, packed 0.72, glaze 0.30, slightly oval) plus
  four smaller broken outer brushes, and `rig.addTrauma(0.28)`.
- Fallout: slow. A curtain of fine high-drag grains (drag 4.6) emitted over
  a disc of radius 3.6 m at 2.2 to 6.4 m up, rate 360/s scaled by an envelope
  that decays across the 3.4 s fallout window. Total spell life 5.15 s. The
  burst also throws about 430 ballistic grains, 26 percent of them clods.

Catch worth knowing: both Bloom lights live inside `_column()`, which returns
early once the envelope dies. So the fallout tail falls through unlit air for
roughly the last half of the spell, even though the curtain comment describes
grains lit by the crater light from below. That comment is true only while
the column stands. Round 2 fixed this with an ember light; pristine does not
have it.

### Spell 4: Crystallize (`crystallize.js`, 184 lines) and the pool (`crystals.js`, 392 lines)

Two mechanisms. The formation is geometry; the glaze is the terrain state
channel, written at full strength (1.0) in `trigger()` before the first prism
is tall enough to see, decaying on a fifteen-minute constant. The glaze is
the permanent surface change and its final colour belongs to the terrain
shader, outside this scope.

Planting spreads 34 crystals over 0.85 s along a golden-angle spiral
(2.39996323 rad per step, radius 0.18 to about 2.23 m), tall in the middle,
leaning outward more with distance, grow time 0.45 to 1.0 s, stand time 34 to
42 s. Every second planting also brushes a small snow displacement. Frost
spray runs until t = 1.25 s. The spell object itself deactivates at
t = 2.45 s.

Catch worth knowing: the formation light comment promises a low ember lasting
as long as the formation does. The code stops declaring it at t = 2.45 s
because `update()` returns once the spell is inactive. Standing crystals are
unlit by their own spell for almost their whole life. Round 2 added an ember
tail; pristine does not have it.

`CrystalField` is a fixed pool of 96 prisms, about 2.8 formations, in one
data-driven mesh. One draw, one upload. State lives in a 96 by 3 RGBA float
texture: row 0 base position and height, row 1 growth axis and radius, row 2
growth, seed, tint, spare. The tint channel is written as 0 in pristine and
read by nothing. The mesh is a static lattice where `position` is just
(crystal index, vertex index, 0); `lib/crystal.wgsl` builds the real prism
(two rings of six plus apex, 13 vertices, 18 triangles) from the texture.
Dead crystals have zero growth and collapse onto their base point. Growth
shoots up first and thickens after. Sinking is a linear 6 s retreat of the
same growth value, so nothing pops.

Allocation is round-robin from `_next`; a full pool silently drops the new
crystal. Age, life, and grow times stay CPU-side so ageing needs no extra
upload beyond the growth row. The whole texture uploads whenever the mesh is
visible or dirty. The material blends and writes depth at the same time
(`ALPHA_COMBINE`, `forceDepthWrite`), backface culling off, rendering group
1. It casts into 2 shadow cascades and registers a depth prepass material
whose specular mask exists only for this spell. `warmUp()` plants a crystal
and leaves it standing through the warm-up frames so the WebGPU pipeline
compiles behind the loading screen; `finishWarmUp()` clears the pool so the
first player frame is clean. Skipping that pair moves a measured 156 ms hitch
onto the first cast.

### Spell 5: Vortex (`vortex.js`, 311 lines)

The column follows the player, because walking out of your own vortex is the
most effect-like thing it could do. Total life 4.65 s: ramp 0.55, hold 3.0,
fade 1.1. Spin rate is 5.2 plus 2.4 times envelope and never eases out, so
the last frame is a fading column still turning.

The airborne mass is two systems from one description. Three helices of thin
tube (radius about 0.125 m, 64 samples each, 1.35 turns, top at 4.8 m) give
the column a readable spiral shape. Grains, 2600/s at full envelope capped
at 260 per frame, are born on those same helices with the helix tangential
velocity and a short 0.30 to 0.56 s life, so straight-line integration never
visibly leaves the curve. Birth height is `random * random`, weighted to the
base where snow is picked up. Milk 0.88 keeps the helices near opaque, with
just enough transparency for the far side to show through the near side.

The stripping is the point. A ring of 9 brushes at 45 Hz, rotating with the
column, grows from 0.9 m to 3.1 m while holding and retreats while fading.
Holding takes snow away (depression up, almost no berm, mass is in the air);
fading gives it back as negative depression plus loose berm. This is the
only spell that runs the terrain buffer backwards, and it is the same brush
code path with a sign on it.

### The two fragment shaders

`water.fragment.wgsl` (358 lines) colours every strand spell, including
Sweep and Ribbon from Abilities I. The order of operations is the material:

1. Discard on tiny alpha or radius. Ripple the normal with two counter-drifting
   noise octaves plus a fine octave, footprint-faded.
2. Path length from radius and view angle:
   `radius * (1.25 + 1.9 * (1 - NdotV)) * waterDepthTint`, clamped 0.01 to
   3.0. The constant term colours the whole body; a pure grazing term would
   put all colour at the silhouette where Fresnel then replaces it with sky.
3. `transmit = exp(-WATER_ABSORB * path)`. Colour is what absorption left
   behind, so thin wisps are pale and fat columns are deep. This single line
   is where the recolour happens.
4. Refraction with dispersion: three indices (1.3300, 1.3330, 1.3400), three
   sky LUT fetches along the bent rays. No scene copy, because the LUT holds
   sky above the horizon and solved snow bounce below it. Total internal
   reflection falls back to the mirror direction.
5. Internal scatter and sky fill, tinted by `scatterTint`, scaled by milk.
6. Milk slush: an opaque diffuse population mixed in at `milk * 0.85`, with
   its own albedo, sun, sky, and subsurface terms. At Vortex milk 0.88 this
   layer is most of what you see, which is why its albedo must recolour too.
7. Foam: noise-broken opaque froth with its own albedo.
8. Fresnel sky reflection, base 0.02, capped at 0.72, scaled down by foam and
   milk so a snow mass does not come out polished.
9. Sun glint, snow glints, then spell light through `spellLightingSurface`.
10. Alpha near opaque on purpose. The refracted lookup already carries the
    background; a transparent alpha would count it twice and wash out. Alpha
    only closes the tube ends through the radius taper.

`crystal.fragment.wgsl` (238 lines) is the same construction on flat facets.
The normal comes from screen-space derivatives of world position, so facet
edges are exactly hard and adjacent facets return wildly different sky. That
jump is the look. Path length keys off height and view angle, so bases are
deep and tips are pale. `ICE_ABSORB` does the tinting, refraction indices sit
near 1.31, backlit through-scatter lights the whole prism, frost in the
bottom fifth attaches it to the drift, Fresnel base 0.021, and alpha floors
at 0.46 so a crystal never disappears against the field. Blended plus
depth-writing means the first surface at a pixel blends over terrain and
every crystal behind it is depth-rejected, so prisms never blend over each
other.

`lib/water.wgsl` and `lib/crystal.wgsl` are pure geometry: spine sampling,
relief field, section points, prism construction. They contain no colour at
all. A recolour never needs to touch them, and neither do the vertex shaders.

## 2. The light pool is load-bearing

Four slots. `MAX_SPELL_LIGHTS = 4` in `spellLights.js` must match
`SPELL_LIGHT_MAX` in `lib/spellLights.wgsl`, and every consumer shader
declares `array<vec4f, 4>` uniforms. The pool is immediate-mode: `begin()`
zeroes the count, spells declare lights during `update()`, `apply()` pushes
both arrays plus count into each material after the last declaration and
before anything renders. Nothing is retained between frames, so a spell that
stops updating stops lighting with no teardown. A fifth light in one frame
is dropped silently, by design, because the alternative is a shader loop the
whole terrain pays for on every pixel.

Why it carries weight:

- Spells have no emissive term of their own. The column and the crystals get
  sun and sky terms in their fragment shaders, but the light they throw onto
  the world, and onto themselves, comes only from this pool. Delete the pool
  and Bloom is a bright column standing on dark ground, fallout grains go
  unlit, crystals look pasted on, and the vortex centre stops glowing. The
  header in `spellLights.wgsl` says it plainly: dropping the transmission
  term is the difference between a spell that lights the snow and a decal of
  light under it.
- One description lights everything. Terrain and wake use `spellLighting`
  (wrapped diffuse plus the same `snowSubsurface` transmission lobe the sun
  drives, so the far side of a crest glows through). Water, crystal, and
  character use `spellLightingSurface` (wrapped diffuse plus GGX). Spray
  uses `spellLightingParticle` (one wide wrap term, cheap for thousands of
  grains). Same attenuation everywhere: windowed inverse square with a 0.25
  soft core, exactly zero at the radius, so a cast never washes the whole
  clipmap or burns a clipped disc at the emitter.
- Declaration order is priority. Spells update in list order: Sweep, Ribbon,
  Bloom, Crystallize, Vortex. Bloom takes two slots, Crystallize one, Vortex
  one, Sweep one, Ribbon none. Bloom plus Crystallize plus Vortex is exactly
  four. Add Sweep on the same frame and Vortex, declaring last, loses its
  light silently. Any future feature that adds a light (the round 2 ember
  tail, burst flash, caustic glow) spends from this same budget and must say
  which frame it peaks on.
- The count gate is the performance story. `spellLightCount` at zero skips
  the loop in every consumer, so idle frames pay nothing. Raising the pool
  size is not a one-line change: it touches the JS constant, the WGSL
  constant, and the uniform array declarations in every including shader.

Pristine declarations in this scope, radius and intensity envelope included
because the recolour must keep both:

| Spell | Position | Radius | Colour (pristine) | Intensity |
|---|---|---|---|---|
| Bloom crater | target + 0.35 m | 11.0 | (0.44, 0.78, 1.0) | 22.0 * env |
| Bloom head | column head | 7.5 | (0.55, 0.82, 1.0) | 9.0 * env |
| Crystallize | target + 0.55 m | 7.5 | (0.52, 0.80, 1.0) | (0.35 + 12.0 * form) * wobble |
| Vortex | player + 1.3 m | 9.0 | (0.46, 0.74, 1.0) | 9.0 * env |

`S.spellLight` scales the whole pool for A/B testing through `lights.scale`.

## 3. Black-scene verdict

Verdict: nothing in this scope can explain a fresh-load black scene with a
live HUD, as long as the pristine logic is what ships.

- Inert at spawn. All three spells start `active = false`. Bloom and Vortex
  hold strand index -1 until `trigger()`. The crystal mesh starts
  `isVisible = false` with `liveCount = 0`, and `update()` keeps it hidden
  until a crystal is alive. A black first frame happens before any of this
  code draws a pixel.
- Bounded geometry. Bloom is a 5.6 m column at the aim point. Vortex is a
  ring of radius under 3 m around the player. A crystal formation spans
  about 4.5 m. None of these cover the camera or the screen, all are alpha
  blended, water discards below alpha 0.004, and crystal alpha is clamped to
  at most 1.0. Worst case is a local blob, never a fullscreen cover.
- No frame ownership. This scope writes no clear colour, no post pass, no
  view or projection matrix. The only camera-adjacent call is
  `rig.addTrauma(0.28)` at the Bloom burst, a bounded shake input.
- Lights only add. Attenuation is finite everywhere thanks to the soft core,
  the window forces zero at the radius, count is capped at 4, and every
  intensity is a finite envelope product. The pool can blow out highlights
  locally. It cannot subtract light or paint black.
- Numerics are fenced. Path length is clamped before `exp()`, refraction
  zero-vectors fall back to mirror, attenuation returns early outside the
  radius, and the light loop breaks at the declared count. A degenerate
  facet normal or a camera inside a column costs local pixels, not the frame.

The one real path from this scope to a big black area is a broken shader
contract, and it runs through sharing, not geometry. `snowSpellLights` and
`snowShading` are included by the terrain shader too. If a recolour edit
renames a uniform, changes the array size, or breaks WGSL syntax in a shared
include, the terrain material can fail with it. A compile failure inside
`water.fragment.wgsl` or `crystal.fragment.wgsl` alone kills only those
materials, and a crystal warm-up stall presents as stuck loading, not a live
HUD over black. Step 6 therefore touches colour constants only and leaves
includes, varyings, uniforms, and samplers byte-identical.

## 4. Smallest Step 6 recolour diff

Goal: sand, spice orange, and amber, reusing the palette values from prior
map 15, with zero mechanics, timing, count, radius, intensity, or interface
change. Thirteen lines across five files. `crystals.js`, both geometry libs,
both vertex shaders, and `lib/spellLights.wgsl` need zero lines.

The trick is the absorption flip. `transmit = exp(-ABSORB * path)` means the
channel order of the absorption vector is the colour story. Pristine water
absorbs red first (3.40, 0.72, 0.34) and leaves teal. Spice absorbs blue
first (0.30, 1.05, 3.30) and leaves orange, with the same path-length
geometry giving pale gold wisps and deep orange bellies for free. The
remaining lines exist because absorption is not the only colour source: milk
slush, foam, and frost are opaque mixes that override the transmitted colour
(Vortex at milk 0.88 is mostly slush layer), scatter tint feeds sun and sky
terms, spell-light albedo decides how the pool paints the body, and the four
light colours decide how the pool paints terrain, spray, robe, and wake.
Skip any one and a blue or blue-white source survives in the frame.

```diff
# src/spells/bloom.js, crater light then head light (rgb only)
-            11.0, 0.44, 0.78, 1.0, 22.0 * env
+            11.0, 1.0, 0.42, 0.10, 22.0 * env
-            7.5, 0.55, 0.82, 1.0, 9.0 * env
+            7.5, 1.0, 0.58, 0.18, 9.0 * env

# src/spells/crystallize.js, formation light (rgb only)
-        ctx.lights.add(this.x, this.y + 0.55, this.z, 7.5, 0.52, 0.80, 1.0, k * (1 + ember));
+        ctx.lights.add(this.x, this.y + 0.55, this.z, 7.5, 1.0, 0.50, 0.12, k * (1 + ember));

# src/spells/vortex.js, column light (rgb only)
-            9.0, 0.46, 0.74, 1.0, 9.0 * env
+            9.0, 1.0, 0.55, 0.16, 9.0 * env

# src/shaders/water.fragment.wgsl (5 lines, names kept)
-const WATER_ABSORB: vec3f = vec3f(3.40, 0.72, 0.34);
+const WATER_ABSORB: vec3f = vec3f(0.30, 1.05, 3.30);
-    let scatterTint = mix(vec3f(0.40, 0.80, 1.0), vec3f(0.72, 0.94, 1.0), exp(-path * 1.6));
+    let scatterTint = mix(vec3f(1.0, 0.34, 0.05), vec3f(1.0, 0.70, 0.32), exp(-path * 1.6));
-        let slushAlbedo = vec3f(0.86, 0.90, 0.96);
+        let slushAlbedo = vec3f(0.80, 0.53, 0.26);
-        let foamAlbedo = vec3f(0.93, 0.955, 0.99);
+        let foamAlbedo = vec3f(1.0, 0.66, 0.28);
-            world, N, V, mix(vec3f(0.35, 0.62, 0.78), vec3f(0.9), input.vMilk),
+            world, N, V, mix(vec3f(0.88, 0.40, 0.10), vec3f(0.94, 0.68, 0.40), input.vMilk),

# src/shaders/crystal.fragment.wgsl (4 lines, names kept)
-const ICE_ABSORB: vec3f = vec3f(2.35, 0.60, 0.24);
+const ICE_ABSORB: vec3f = vec3f(0.18, 0.85, 3.10);
-    let deepTint = mix(vec3f(0.42, 0.74, 1.0), vec3f(0.86, 0.95, 1.0), exp(-path * 2.5));
+    let deepTint = mix(vec3f(1.0, 0.36, 0.05), vec3f(1.0, 0.72, 0.28), exp(-path * 2.5));
-        let fa = vec3f(0.88, 0.915, 0.965);
+        let fa = vec3f(0.82, 0.57, 0.30);
-            world, N, V, mix(vec3f(0.3, 0.6, 0.85), vec3f(0.88), frost),
+            world, N, V, mix(vec3f(0.92, 0.44, 0.10), vec3f(0.88, 0.62, 0.36), frost),
```

Deliberately excluded from the smallest diff, all of it polish for a later
step: renames (`WATER_ABSORB`, `ICE_ABSORB`, `iceCrystal`, `_frost`, comment
sweeps), Bloom milk 0.42 to 0.54, light intensity bumps, warmed Fresnel base
reflectance and the 0.72 to 0.58 grazing cap, refraction index changes, and
every round 2 feature (burst flash, ember tail, crystal inclusions, vortex
skirt). Fresnel base 0.02 and 0.021 stay neutral on purpose: reflection
colour comes from the sky LUT, so a desert sky recolours the rim with no
line here. Each excluded item is either cosmetic churn or a tuning judgement
that needs a screenshot, and bundling it into Step 6 would blur which change
caused which pixel.

Dependencies outside this scope, flagged so Step 6 is not judged alone:

- Terrain glaze channel. Crystallize writes it at 1.0 and Bloom at 0.30. If
  the terrain shader still renders it as ice, the patch under amber shards
  stays cold no matter what this diff does.
- Sky LUT hue. Refraction and reflection sample it directly. Warm transmit
  filters what comes through, but a blue sky still shows at grazing angles.
- Spray grain albedo. Grains are lit by the pool, so they pick up spice
  orange light, but their base colour lives in the spray shader.
- Ability labels in HUD and title. Suggested in prior map 15: Spice Bloom,
  Crystal Shards, Sand Vortex. The shared water shader also recolours Sweep
  and Ribbon, so cast all five at the visual check.

Verification for Step 6 when it lands: `node --check` on the three JS files,
grep both fragment shaders for blue-dominant vec3 values (expect zero),
confirm includes and uniform blocks are byte-identical to pristine, then a
ride POV screenshot casting spells 3, 4, and 5 plus 1 and 2. WGSL compile
still needs the browser pass; a bundling build proves nothing about shader
validity. If Spice Ribbon reads too saturated at low milk, soften the green
channel of the water absorption from 1.05 toward 0.85. One number, one line.
