# Employee 20, Particles, Round 4

Scope per COMPANY.md: step 3d sand spray colours only. Gate: step 3d screenshot. Revert point: last green commit. This report proposes the diff as text. No code was edited.

Files read line by line: `src/vfx/particles.js` (341 lines), `src/shaders/spray.vertex.wgsl` (51 lines), `src/shaders/spray.fragment.wgsl` (149 lines). Emit call sites were grepped only to map who feeds the pool.

## Pool map: src/vfx/particles.js

One shared system, `SprayField`, serves every airborne grain in the game: footfalls, the surf plume, and spell spray. There is one pipeline and one lighting model by design (lines 1 to 20). Simulation runs on the CPU. The GPU only expands billboards from a data texture. Nothing allocates per frame.

### Constants and storage (lines 35 to 57)

- `CAPACITY = 5120` (line 50). Hard cap. An emission into a full pool is dropped.
- `TERMINAL = 1.9` m/s (line 53). Terminal fall speed the drag model lands on.
- Module scratch vectors `_right`, `_up`, `_splits` (lines 55 to 57), reused every frame.

### Constructor (lines 66 to 114)

- Stores scene, terrain, sky, shadows (lines 67 to 70). Terrain is used for ground settle, sky for sun and ambient, shadows for cascades.
- CPU pool arrays, all sized once: `pos` and `vel` at 3 floats per slot (15360 floats each), then `age`, `life`, `size`, `seed`, `kind`, `drag` at 1 float per slot (5120 each) (lines 72 to 90).
- `kind` is appearance only: 0 powder puff, 1 heavy clod. It drives edge hardness and opacity (line 78).
- `drag` is separate from `kind` on purpose, so a plume can look like powder and fly like a stone (lines 80 to 90).
- `_next` is the ring cursor for slot search. `liveCount` is the public live total (lines 91 to 93).
- GPU data texture `_texData`, 5120 by 2 RGBA float, 160 KB (lines 95 to 104). Row 0 is (x, y, z, size). Row 1 is (age01, seed, kind, alpha). Nearest sampling, clamp wrap.
- Mesh from `buildQuadMesh`, material from `_makeMaterial`, `renderingGroupId = 2` so it draws after the opaque pass (lines 106 to 110).

### Material (lines 116 to 147)

- Babylon `ShaderMaterial` named "spray", WGSL vertex and fragment both named "spray" (lines 117 to 134). One attribute: `position`.
- Uniforms: view projection, camera position and billboard basis, sun direction and radiance, sky SH (`shR`), shadow cascade matrices, splits and params, shadow texel, softness and bias, fog and aerial terms, ambient intensity, plus the shared spell light uniforms (lines 121 to 129).
- Samplers: `sprayTex`, `skyLUT`, `cascade0` to `cascade2` (line 130).
- Alpha blending on, depth write off, back face culling off, `ALPHA_COMBINE` (lines 135 to 140). Textures bound once here (lines 141 to 145).

### Emit (lines 160 to 182)

- Signature: `emit(x, y, z, vx, vy, vz, size, life, kind, drag)`, all world space. There is no colour parameter. Every emitter shares the one fragment albedo.
- Slot search scans forward from `_next` for a slot where `age >= life`, wrapping around. After 5120 tries the emission is dropped silently (lines 165 to 171).
- Writes position, velocity, age 0, life, size, kind (lines 173 to 179).
- Drag defaults when omitted: 1.1 for clods, 5.2 for powder (line 180). Callers throwing grains pass a low drag explicitly.
- Seed is a hash of slot index and spawn x/z (line 181), used for billboard spin and edge wobble.

### Update (lines 189 to 260)

- `dt` clamps to 1/30 s for physics (line 193). Wind vector comes from settings direction and strength, scaled 2.4 (lines 194 to 196).
- Full pass over all 5120 slots every frame (line 201). Dead slots write zero size and zero alpha so last frame's quad collapses, then skip (lines 206 to 212).
- Live slots age, then velocity relaxes toward wind horizontally and toward terminal fall vertically, with gravity 9.81 in the vertical term (lines 214 to 224). Position integrates (lines 226 to 228).
- Ground settle: below terrain height, the grain pins to the surface, horizontal velocity scales by 0.2, vertical velocity zeroes, and ageing speeds up by 2.5x the step so it fades fast (lines 232 to 238). No bounce.
- Powder puffs grow with age (`1.0 + a01 * 1.3`), clods keep size (line 241).
- Alpha fades in fast and out slowly: `min(1, a01 * 8) * (1 - a01)^2` (lines 243 to 244).
- Writes both texture rows, counts live slots, uploads the whole texture, pushes uniforms (lines 246 to 259).

### Uniform push, warm-up, dispose (lines 262 to 303)

- Billboard basis comes straight from the view matrix rows (lines 268 to 271).
- Camera, sun, SH, cascade data, fog, aerial and ambient values copy from sky, shadows and settings each frame (lines 273 to 292). Shadow softness 1.6 and bias 0.05 are hardcoded here (lines 285 to 286).
- `warmUp` waits for the material to compile against the mesh (lines 295 to 297). `dispose` frees mesh, material, texture (lines 299 to 303).

### Quad mesh (lines 310 to 341)

- Static grid: 20480 vertices, 10240 triangles, 30720 indices. `position` carries (particleIndex, cornerX, cornerY) and no geometry (lines 311 to 326).
- Mesh is always active, unpickable, world matrix frozen, bounding info sync off (lines 328 to 337).
- `CAPACITY` is exported as `SPRAY_CAPACITY` (line 341).

### Who emits into the pool

- `src/character/snowContact.js:154` footfall kick.
- `src/vfx/surfWake.js:542`, `:560`, `:594` surf plume, the heaviest consumer.
- Spells: `bloom.js:240` and `:285`, `crystallize.js:166`, `ribbon.js:175`, `:469`, `:706`, `sweep.js:300`, `vortex.js:281`.
- `src/main.js` constructs the field, warms it up, and calls `update` per frame.
- Consequence for colour: one albedo change recolours footfall, plume and spell spray together. A separate tint per source would need a new per-particle field or uniform, which is structural and out of step 3d scope. Employee 21 should plan spell recolour knowing spell spray grains turn sand coloured by this diff, while spell lights still tint them through the spell lighting term.

## Spray shaders map

### Vertex, spray.vertex.wgsl

- Reads both data texture rows by particle index with `textureLoad` (lines 25 to 29).
- Dead grains have size 0, so all four corners collapse to one point and rasterise nothing (lines 31 to 34).
- Corner spins by a seed hash plus age drift, so a burst is not identical discs (lines 39 to 42).
- World position is centre plus camera right/up times rotated corner times radius (line 44). Varyings pass world position, unrotated corner, state row, and view distance (lines 46 to 50).
- No colour anywhere in the vertex shader.

### Fragment, spray.fragment.wgsl

- Discard outside the unit disc, then a hashed radial wobble breaks the circular edge (lines 69 to 80).
- Edge falloff mixes soft powder against harder clod by `kind` (lines 83 to 87). Alpha is state alpha times edge times 0.36 for powder rising to 0.55 for clod (line 91). Discard under 0.004 (line 92).
- Spherical normal reconstructed from billboard coordinates, giving a lit side and a dark side (lines 94 to 101).
- Cascade shadow lookup with interleaved gradient noise rotation (lines 103 to 104).
- Colour build, lines 106 to 146. The single particle colour constant is the albedo at line 111: `vec3f(0.92, 0.94, 0.98)`, a bright blue-white snow value. Every lighting term multiplies it:
  - Wrap diffuse sun term (lines 112 to 113).
  - Forward scatter Mie phase term, the warm glow looking into the sun, scaled down for clods (lines 123 to 125).
  - Sky SH ambient fill (line 128).
  - Spell light term when any spell light is active (lines 134 to 139).
- Aerial perspective and fog apply last, over the finished colour (lines 141 to 146). Output is colour plus alpha (line 148).
- Sun radiance, sky SH, spell light colour and fog colour all arrive as uniforms owned by sky, spells and settings. Those are step 2 and employee 21 territory. This employee touches none of them.

## Exact step 3d diff, as text

One line in one file. The current spray albedo sits brighter than the terrain snow albedo (0.855, 0.885, 0.945 in `snow.fragment.wgsl:320`), because airborne grains catch more light than the ground. The sand value keeps that relationship: warm, red over green over blue, and bright enough to read against sunlit sand while staying clearly darker and warmer than snow. Alpha, edge, growth, drag, capacity and every lighting coefficient stay frozen.

```diff
--- a/src/shaders/spray.fragment.wgsl
+++ b/src/shaders/spray.fragment.wgsl
@@ -108,7 +108,7 @@ fn main(input: FragmentInputs) -> FragmentOutputs {
 
     // Snow crystals in air scatter almost isotropically at the surface and very
     // strongly forward through the volume, so both terms are needed.
-    let albedo = vec3f(0.92, 0.94, 0.98);
+    let albedo = vec3f(0.84, 0.66, 0.44);
     let diff = wrapDiffuse(dot(N, L), 0.75);
     var color = albedo * INV_PI * sun * diff * shadow;
```

That is the whole diff. `particles.js` and `spray.vertex.wgsl` contain no colour constants, so they need no edit. Comments mentioning snow stay as they are in this step, since the step is colours only and comment churn enlarges the diff for zero render change.

## Coordination and gate notes

- Step 2 dependency: employee 9 sets the ground sand albedo. If that value lands far from the brightness assumed here, retune this one constant so spray stays slightly brighter than loose ground sand, same warm ordering. One constant, same diff shape.
- Expected look: footfall puffs and the surf plume read as warm tan dust. Looking into the sun, forward scatter keeps the plume brighter than the ground behind it. In shadow, grains go dark through the existing cascade term. Spell spray grains take the sand base and still pick up spell light colour on top.
- Watch item for the screenshot: sand albedo is darker than snow albedo, so the plume may read thinner at unchanged alpha. Judge from the step 3d shot first. Any alpha change is a separate small diff after that shot, with its own gate.
- Screenshot gate, step 3d: surf plume at speed, one footfall puff, one spell burst, each seen looking toward the sun and away from it, plus spray inside the character shadow. Parent screenshot in Anthony Chrome is the render proof.
- Revert: restore line 111 to `vec3f(0.92, 0.94, 0.98)`, or revert to the last green commit.
