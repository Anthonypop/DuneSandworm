# R5 Employee 3: Deformation Engineer study

Scope: pristine `src/terrain/deformation.js`,
`src/shaders/deformSim.fragment.wgsl`, `src/shaders/lib/deform.wgsl` and
`src/character/snowContact.js` in `~/workspace/snowflow-reference`, prior map
`docs/company/03-deformation.md`, cross-checked against the terrain pair
(01 terrain, 02 sand shader, plus r2-01, r2-02 and r3-02) and against the
current broken tree in `~/workspace/DuneSandworm`. Read-only study. One diff
is proposed at the end, nothing was applied.

## Teach-back: how the system works

Think of it as a small patch of ground that remembers being touched. It is
a square window of terrain state that follows the player, stored in a GPU
texture, written by brushes, and read back by the terrain shaders every
frame. Four pieces, one loop:

1. Writers queue brushes. `snowContact.js` turns locomotion into brush
   stamps: one elongated stamp per foot plant, a shallow scuff while
   walking, and a three-brush surf groove (centre cut plus one berm brush
   each side, weighted by carve so the outside of a turn throws the heavier
   wall). Spells write through the same door. Nobody touches the texture
   directly.
2. `DeformationField.update()` runs one full-screen pass per frame
   (`deformSim.fragment.wgsl`) into the other of two ping-pong targets.
   That single pass does four jobs in order: scroll (texels that just
   wrapped into the window are zeroed), relax (diffusion, wind infill,
   berm slump, slow decay, so trails soften and heal), splat (every queued
   brush added in), clamp (depth and berm caps).
3. Readers sample the result. `lib/deform.wgsl` gives the beauty, depth
   and prepass vertex shaders one shared `deformHeight()` so the drawn
   surface, its shadow and its prepass agree to the centimetre. The snow
   fragment shader samples the same texture for normals and surface state
   (compression darkening, ice, berm brightening, cavity occlusion).
4. The window never copies. Addressing is toroidal: a texel UV is
   `fract(worldXZ / size)`, the centre snaps to texel boundaries so the
   field does not swim, and a falloff fades authority to zero between 80
   and 96 percent of the half-window so the wrap seam sits where nobody
   can see it.

Two details carry more weight than they look:

- Relaxation time is banked on the CPU and spent in steps of about 0.4 s.
  The decay constants run to hundreds of seconds, and a per-frame multiply
  that small falls under one half-float ULP, which rounds into a decay
  roughly thirty times faster than the constant written in the shader.
  Banking is what makes the written constants true.
- `deformHeight()` band-limits with a 3x3 binomial filter whose taps sit
  one clipmap spacing apart. Without it, a groove narrower than the local
  vertex spacing aliases into triangular peaks that swim as the camera
  moves. The filter width follows the CDLOD morph, so ring boundaries
  stay crack-free.

## Load-bearing facts

### Buffer formats

| Buffer | Format | Shape | Notes |
|---|---|---|---|
| State targets x2 | RGBA16F (`TEXTURETYPE_HALF_FLOAT`, RGBA) | res x res, bilinear, wrap both axes, no mipmaps, `autoClear` false | Ping-ponged every frame. Half float resolves well under 0.1 mm at metre scale; full float would double the bandwidth of an every-frame pass |
| Brush texture | RGBA float32 (`TEXTURETYPE_FLOAT`) | 96 wide x 3 rows, nearest, clamp | One 3 KB upload per frame, sized once, written in place. A texture sidesteps uniform-array packing limits |

Channel meanings in the state buffer, fixed by both the sim shader and
every reader:

- R: depression depth, metres, positive pushed down. Clamp `maxDepth`.
- G: displaced berm mass, metres, positive piled up. Clamp `maxBerm`.
  Vertex height is G minus R.
- B: compression 0..1, additive. Darker, tighter specular, less scatter.
- A: ice 0..1, written as a max, never added. Smooth and reflective.
  Decays slowest (900 s) on purpose.

Warm-up matters: both targets start as uninitialised VRAM, and
`warmUp()` zeroes them by running two passes with the previous centre a
million metres away, so every texel reads as just scrolled in and writes
zero through the normal code path. `terrain.js` awaits it before binding.

### Coverage

- Pristine: `COVERAGE = 80` m. At the pristine default 2048 resolution
  that is 3.9 cm texels; at 1024 it is 7.8 cm.
- Broken tree (prior map 03): 112 m, so 5.5 cm at 2048, 10.9 cm at the
  1024 Medium preset, 21.9 cm at the 512 Low preset. The 2.7 m trench
  floor still spans about 25 texels at Medium and about 12 at Low.
- Resolution is read once at construction from `S.deformResolution`
  (floor 512), so preset changes only bite on reload. Coverage is a code
  constant, and `terrain.js` reads `deform.size` and `deform.texel` every
  frame and feeds `deformSize`, `deformTexel`, `deformCenter` and
  `deformDepthScale` to all three terrain pipelines. That is why the
  80 to 112 change needed no other edits.
- Falloff geometry at 112 m: full authority to 44.8 m from centre, zero
  at 53.8 m. The trench fade starts near 45 m behind the rider, as map
  03 claimed. At pristine 80 m the same fractions give 32 m and 38.4 m.

### Brush API

`field.brush(x, z, radius, depth, berm, compression, ice, yaw,
elongation, edge)`. Positions are absolute world metres; the shader wraps
them into the toroid, so callers never think about the window. Guards:
silently dropped past 96 brushes in one frame, at radius zero or below,
or when fully outside the window plus two radii. The seed for rim wobble
derives from position, so repeat stamps at one spot share a silhouette.

Brush texture rows, which must match `deformSim.fragment.wgsl` exactly
(`BRUSH_ROWS = 3` on the CPU side):

- Row 0: worldX, worldZ, radius, elongation
- Row 1: cos yaw, sin yaw, depression amount, berm amount
- Row 2: compression, ice, edge roughness, seed

Splat profile in the sim shader: depression is a flat floor
(`1 - smoothstep(0.42, 1.0, dn)`), berm is a Gaussian ring centred at
1.04 radii, rim radius wobbles with angular noise scaled by the edge
parameter, berm gets grain noise. Continuous writers scale stamp amounts
by distance travelled, capped per frame, so groove depth per metre is
independent of speed and frame rate. Fifteen brush call sites exist in
pristine code: five in `snowContact.js`, ten across the spells. The API
is the contract; map 03 kept it byte-stable and only changed amounts.

One compounding fact worth knowing before touching sliders:
`S.deformDepth` scales the clamp in `deformation.js` and also rides into
the shaders as `deformDepthScale` for vertex displacement and fragment
gradient. A slider value of 2 therefore deepens stored depth and doubles
drawn displacement on top. Pristine code has the same structure; the worm
clamps (1.65 m depth, 0.95 m berm) just make the product bigger.

## Black-scene verdict: deformation is cleared

Checked the four owned files in the broken tree against pristine, line by
line. `lib/deform.wgsl` is byte-identical. The other three carry exactly
the map 03 retune and nothing else: coverage 80 to 112, clamps 0.55/0.34
to 1.65/0.95, faster relax constants, one added angle-of-repose term,
wider brush profile constants, worm-scale stamps plus spray in
`snowContact.js`, and comment rewording. No new uniforms, no new
samplers, no new includes, no renamed bindings, no reserved WGSL words
introduced. Every added term is bounded and clamped at the end of the
pass, so the buffer cannot hold NaN or runaway values from sane brush
input, and brush amounts are finite products of speed and distance.

The structural argument is stronger than the diff. Deformation is an
additive offset on a terrain that renders without it:

- A black or zero deform texture reads as depth 0, berm 0, compression
  0, ice 0. Vertex height offset is zero, fragment state terms all sit
  at their neutral values, and the dune field shades exactly as baked.
  Flat and unmarked, fully lit.
- The falloff already zeroes deformation authority across most of the
  visible field, since the window covers 112 m of an 870 m clipmap.
  Even a corrupt buffer can only misplace vertices and tint albedo
  inside that window; sky, far terrain and HUD never read it.
- A compile failure in `deformSim` would stall loading at the terrain
  warm-up await, the same mechanism r3-02 named for the snow material.
  The reported symptom (HUD live, timer and speed running, scene black
  from the title backdrop) means boot completed and the loop runs, so
  every warm-up await resolved. That clears this pass along with the
  terrain material.
- Cross-check with the terrain pair agrees. Employee 1 changed only the
  height bake; drawn surface and `heightAt` read the same bake, and
  deformation stacks on top of both. Employee 2 keyed trench colour to
  the compression channel, which map 03 saturates along the trench
  floor, so the two designs compose. r3-02 found the one certain
  compile breaker in the sand fragment (`let patch`, a reserved word);
  the current tree already reads `patchMask` at that line, so that fix
  has landed and the remaining black cause sits outside terrain and
  deformation. The r3-08 camera NaN lead fits the symptom better: it
  blacks every system at once while DOM HUD stays alive.

Verdict: do not spend debug time here. If a future frame shows a flat,
unmarked but lit dune field with no trench, then deformation is the
suspect. A uniformly black frame never is.

## Step 5 proposal: smallest trench recolour diff

Assumption: Step 5 re-applies the sand conversion in small verified
steps on a tree that renders again, and the base sand albedo step has
already landed. The trench recolour then needs three constant changes in
one file, `src/shaders/snow.fragment.wgsl`, at the pristine material
block. No new code, no new uniforms, no helper functions, no emission,
no flecks. Those were round 2 polish and can return one at a time after
this step screenshots clean.

```diff
     // Compressed snow: denser, darker, tighter specular, scatters less.
-    albedo = mix(albedo, vec3f(0.62, 0.665, 0.755), compression * 0.85);
+    albedo = mix(albedo, vec3f(0.66, 0.32, 0.10), compression * 0.85);
     roughness = mix(roughness, 0.34, compression);
     thickness = mix(thickness, 0.35, compression);
 
     // Refrozen ice: smooth and genuinely reflective.
-    albedo = mix(albedo, vec3f(0.42, 0.56, 0.70), iceAmount * 0.8);
+    albedo = mix(albedo, vec3f(0.45, 0.26, 0.10), iceAmount * 0.8);
     roughness = mix(roughness, 0.07, iceAmount);
```

```diff
     if (deformBerm > 0.002) {
         let loose = clamp(deformBerm * 5.0, 0.0, 1.0);
-        albedo = mix(albedo, vec3f(0.895, 0.920, 0.965), loose * 0.55);
+        albedo = mix(albedo, vec3f(0.72, 0.54, 0.32), loose * 0.55);
```

Why these three lines carry the whole effect:

- Compression saturates along the trench floor by construction. The
  surf brush writes compression at 4.0 times distance travelled, clamped
  to 1 in the sim, so the floor takes the full spice-orange mix while
  the walls feather out through the brush profile. Employee 2 already
  validated this exact tint value (0.66, 0.32, 0.10) in map 02.
- The ice channel is the crust channel in sand terms. Its only writers
  are abilities, so recolouring it to fused amber (0.45, 0.26, 0.10)
  keeps ability marks in the same warm family and leaves zero blue in
  the deformation read path. Roughness 0.07 stays: a smooth reflective
  crust is the point of the channel.
- Pale gold berms (0.72, 0.54, 0.32, also from map 02) give the contrast
  pair. Orange floor against pale spoil is what makes the trench read
  at distance; either colour alone reads as a stain.
- Everything downstream already handles these values. Cavity occlusion,
  wrap diffuse and subsurface read compression and depth, never the
  albedo constants, so lighting behaviour is unchanged from pristine.

Acceptance for Step 5: one POV screenshot looking back along a fresh
trench at Medium preset. Pass looks like a spice-orange channel with
pale berm lines, feathered edges, no blue anywhere in the mark, and the
mark fading out near 45 m. The deform debug view (mode 1) confirms the
channel data underneath if colour looks wrong: depth, berm and
compression should draw as a clean three-band ribbon. If the ribbon is
clean and colour is wrong, the fault is in these three constants. If
the ribbon itself is broken, the fault is upstream in brushes or the
sim, and Step 5 should wait.

Deliberately left out of this step, each a candidate for its own later
step with its own screenshot: trench-deep amber gradient, spice fleck
sparkle, berm crest highlight, orange emission, ripple damping in the
trench, and the cavity tint flip. The broken tree has all of them at
once, which is exactly the unverifiable pile Step 5 exists to avoid.
