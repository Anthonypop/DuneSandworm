# R5-13 Wake study: pristine spine, mesh, black scene, Step 5 recolour

Employee 13, round 5 study. Read only apart from this note. Sources: pristine
`~/workspace/snowflow-reference/src/vfx/surfWake.js`, `wake.vertex.wgsl`,
`wake.fragment.wgsl`, `wakeDepth.*`, `wakePrepass.*`, `lib/wake.wgsl`,
`src/vfx/particles.js` plus `spray.fragment.wgsl` for the pair check, and prior
maps `13-wake.md` and `r2-13-wake.md` in this folder. No source was edited and
no build or screenshot was run for this study.

## Teach-back: one spine, three consumers

The wake is one system with three outputs sharing one spine: the swept wall
mesh, the spray plume, and the bow where both walls converge ahead of the
rider. The plume reads the same resolved amplitudes the mesh draws, so spray
leaves the drawn crest and stays in register through a carve.

### CPU spine (`surfWake.js`)

1. `update(dt, cameraPos)` runs after the controller integrates. The gate is
   `ch.surf > 0.06 && ch.speed > 1.6`. Below that, no new samples are laid and
   the existing wall ages out.
2. `_writeHead()` writes a live bow sample at `position + facing * BOW_LEAD`,
   with ground height from `terrain.heightAt`, a right vector from facing,
   odometer travel, clock time, strength, and signed carve. The head sample is
   rewritten every frame until the bow has moved `SPINE_STEP` from the last
   committed sample; then it freezes and a fresh live sample is seeded from it.
   The spine is a ring buffer, newest at `_head`, capped at `SPINE_MAX`.
3. Restart guard: if the wake was inactive and the head sample is older than
   0.25 s, `_maybeRestart()` drops the count to zero. A new run never sweeps a
   wall across the gap from the old run.
4. `_retire()` drops tail samples older than `LIFE`.
5. `_resolve()` walks newest to oldest and decides everything per side on the
   CPU: distance behind bow, age01, rise shape, fall envelope, left and right
   amplitude, left and right curl. Which side is the outside of the turn is a
   carve fact, so it is resolved once here and shipped as numbers. The shader
   never reinterprets carve.
6. Results upload as one 96 by 3 RGBA float data texture, nearest sampling,
   clamped. Row 0 is `(x, y, z, distBehindBow)`. Row 1 is
   `(rightX, rightZ, ampL, ampR)`. Row 2 is `(curlL, curlR, age01, 0)`.
   Upload and uniform push happen only when the mesh is visible:
   enabled, count at least 2, and max amplitude above 0.01 m.

### Static lattice mesh

`buildLattice()` builds a fixed grid with no real geometry in the buffer.
`position` is `(column, row, side)`: 128 columns along the spine, 18 rows up
the section, 2 sides. That is 4,608 vertices and 8,636 triangles, constant
whether the wake is 2 m or 19 m long. `alwaysSelectAsActiveMesh` is set,
picking is off, the world matrix is frozen, bounding info sync is off, and
rendering group is 1. Visibility is the only on and off switch.

### Vertex placement (`wake.vertex.wgsl` plus `lib/wake.wgsl`)

Column becomes `u` in 0..1 (bow to tail), row becomes `q` in 0..1 (base to
lip), side is -1 or +1. `wakePoint(tex, count, u, q, side, t)` places the
vertex:

- `wakeSpine()` reads spine position by Catmull-Rom through four samples, so
  the tangent is smooth and the crest highlight does not band at sample pitch.
- `wakeScalars()` reads amplitude, curl, distance, and age with a smoothstep
  blend between samples, so differenced normals stay C1.
- `wakeSection(q, curl)` integrates a turning tangent in 20 midpoint steps.
  The tangent angle sweeps from -0.24 rad at the base to `1.65 + curl * 3.30`
  rad at the tip, with a 1.65 exponent concentrating arc length in the face
  and compressing the hook into the last fifth. Segment length thins by
  `1.0 - 0.40 * t` toward the lip. Output is `(lateral, up)` scaled by
  `WAKE_LATERAL` across and `WAKE_NORM` overall, so amplitude reads in metres
  of crest height.
- Base offset `l0` spreads from 0.24 m at the bow to 0.68 m behind it, which
  makes the pair read as a bow wave splitting around the board and clears the
  berm the groove brush throws.
- A three-octave drifting lump field displaces along the section normal,
  weighted toward the crest by `smoothstep(0.12, 0.72, q)`, amplitude 0.085 in
  unit section space. Because it lives inside `wakePoint`, normals and shadows
  pick it up with no extra code.
- Backward shear `-q * q * 0.34 * amp` makes the lip trail the bow.
- Base is sunk 0.10 m so the wall meets trench floor and berm crest.

Normals come from differencing `wakePoint` itself: three evaluations per
vertex, offsets flipped near patch edges to avoid clamped zero tangents, and
`cross(Pq, Pu) * side` to fix mirror handedness so barrel occlusion lands on
the concave face of both walls. Degenerate tail vertices fall back to up.

### Fragment (`wake.fragment.wgsl`)

1. `wakeEroded(alongDist, q, age01, t)` discards first. Two counter-drifting
   sheared noise octaves tear the top band lightly and dissolve the whole wall
   late in life. Mid-face holes are deliberately absent; breakup belongs to
   the plume.
2. The normal is turned toward the eye, since the sheet is open and both faces
   show. `inside` records whether the eye is in the curl, which drives barrel
   occlusion: floor 0.30, scaled by q and curl, applied to finished radiance
   with a blue cave tint tied to the darkening.
3. Two footprint-faded grain octaves perturb the normal through oblique world
   projections, so grain varies on the near-vertical face.
4. Lighting reuses the snow field includes: wrap diffuse, GGX spec, SH ambient
   plus ground bounce, sky LUT reflection, spell lights, glints, aerial
   perspective, and the same cascade shadow lookup. Subsurface thickness runs
   0.92 at the base to 0.32 at the lip, so the thin crest transmits and glows
   backlit. Debug modes 1 to 10 isolate each term via `SNOWFLOW.wake.debug`.

### Depth and prepass

`wakeDepth` and `wakePrepass` call the identical `wakePoint` and discard the
identical `wakeEroded` texels. The shadow and the occluder are the drawn
surface, eroded crest included. The wake casts into 2 cascades. It receives
no ambient occlusion term; the analytic barrel term is its only occlusion.
Any geometry change inside `lib/wake.wgsl` moves beauty, shadow, and prepass
together. Any fragment-only colour change moves none of them.

## Load-bearing constants (pristine values)

| Constant | Value | What breaks if it moves alone |
| --- | --- | --- |
| `SPINE_MAX` | 96 | Texture width, ring size, and per-column arrays all derive from it. Spine reach is 96 samples. |
| `SPINE_STEP` | 0.30 m | Spine reach about 28.5 m. Coarser steps kink tight carves; finer steps shorten reach at fixed `SPINE_MAX`. |
| `LIFE` | 0.88 s | Wake length is `LIFE * speed`: about 16 m at 19.5 m/s, 4 m at a jog. Also drives age01, envelope, and erosion timing. |
| `BOW_LEAD` | 0.55 m | Bow sits ahead of the boots. Distance behind bow includes it, so rise shape and `l0` spread key off it. |
| `MAX_HEIGHT` | 2.4 m | Peak amplitude at full strength, times `S.wakeHeight` (default 1.0, settings range 0 to 2). |
| `COLS` / `ROWS` | 128 / 18 | Lattice density. Columns oversample the 96 spine samples; rows set section resolution and normal quality. Shaders read both as uniforms. |
| `WAKE_STEPS` | 20 | Section integral resolution. Cheap; lowering it facets the curl. |
| `WAKE_NORM` | 3.35 | Makes amplitude read as crest metres. Coupled to the section integral and curl range; retune only with a numeric check. |
| `WAKE_LATERAL` | 0.70 | Section squash across. Raising it widens the wall toward a ramp; lowering it steepens toward a tube. |
| Gate | surf over 0.06, speed over 1.6 | Wake exists only while surfing. Strength is `surf * clamp01((speed - 2.2) / 9)`, full at 11.2 m/s. |
| Rise shape | `0.34 + 0.66 * smoothstep((dist - 0.3) / 1.3)` | Wall is a third height at the bow, full by about 1.6 m behind it. |
| Fall envelope | `(1 - age01)^2` | Tail degenerates onto its own spine at end of life, so no cut edge. |
| Side share | `0.45 + 0.55 * bias`, clamped 0.05 to 1.0 | Straight running throws 0.45 each side; hard carve puts 1.0 outside and 0.05 inside. |
| Curl | `0.42 + 0.58 * bias`, clamped 0.26 to 1.0 | Tip sweep 95 degrees (heap) to 284 degrees (plunging overhang). |
| `l0` | 0.24 to 0.68 m | Wall base clearance from centre line. Plume emission mirrors this formula exactly. |
| Sink / shear / lump | 0.10 m / 0.34 / 0.085 | Ground contact, lip trail, gathered-mass breakup. All scale or sit inside `wakePoint`. |
| Erosion | crest band q 0.84 to 1.06, dissolve from age 0.68 | Lip softening plus end-of-life powder dissolve. Shared by beauty, depth, prepass. |
| Albedo / roughness | (0.895, 0.920, 0.965) / 0.80 | Blue-white fresh snow. The Step 5 target. |
| Thickness / SSS | 0.92 to 0.32, factor 0.45 | Backlit lip glow. Snow values; sand needs both ends raised and the factor cut. |
| Wrap / barrel floor / cave tint | 0.66 / 0.30 / (0.55, 0.72, 1.0) | Soft terminator, curl darkness, blue cave. All three read as snow. |

Prior maps 13 and r2-13 scaled this system for the worm: `MAX_HEIGHT` 4.8,
`LIFE` 2.6 then 3.0, `SPINE_MAX` 160, `SPINE_STEP` 0.55, `COLS` 192,
`BOW_LEAD` 2.2, `WAKE_LATERAL` 0.95, curl cut to a berm lean, gate on speed
alone. Those are later-step decisions. Step 5 recolour should land on the
pristine geometry first, so colour can be judged with shape held constant.

## Black-scene verdict: wake exonerated

The pristine wake cannot paint a black fullscreen frame. Evidence:

- It starts hidden (`isVisible = false`) and shows only when enabled, count at
  least 2, and max amplitude above 0.01 m. At spawn, speed is zero, the gate
  fails, count stays 0, and the mesh never draws.
- Geometry is bounded by construction. Vertices sit on the spine plus a lateral
  offset of `l0` (max 0.68 m) plus a section share of amplitude (max 2.4 m at
  default settings, 4.8 m at the settings ceiling). There is no fullscreen
  quad, no clip-space trick, and no unbounded term. The wall stands beside the
  rider, metres wide at most.
- Fragment output is opaque (`alpha = 1.0`) lit radiance from a near-white
  albedo. The darkest designed term is barrel occlusion at 0.30 with a blue
  tint, applied only inside the curl. Even a fully shadowed wall keeps ambient
  and sky terms. Black output needs sun, ambient, and sky inputs to arrive
  black from outside this system.
- NaN inputs hide it rather than blacken the frame. A NaN carve makes amplitude
  NaN, the `amp > maxAmp` comparisons stay false, `maxAmp` stays 0, and the
  visibility gate keeps the mesh off. NaN positions produce NaN clip vertices,
  which rasterise nothing. Depth and prepass share `wakePoint`, so they inherit
  the same behaviour and write no poisoned fullscreen depth.
- Erosion only discards. Discard can remove wall pixels; it cannot darken
  pixels belonging to other systems.

Two honest caveats, neither a black-scene cause:

- `warmUp()` lays a synthetic 24-sample spine and sets the mesh visible so
  pipelines compile with real triangles. There is no finish step; the first
  real `update()` resolves amplitude from ring arrays the synthetic spine never
  wrote, strength reads 0, and the mesh hides. If update never runs, a small
  straight wall segment sits behind spawn. Bounded, lit, and beside the rider.
- A camera placed inside the curl would see mostly barrel-occluded wall. That
  is a camera placement fact, and the wall would still read dark blue-grey with
  ambient light, at 0.30 floor, rather than black.

Verdict: look elsewhere for the black scene. The wake is a symptom surface at
most; it vanishes under bad inputs and stays a bounded lit sheet under good
ones.

## Cross-check: particles pair (`particles.js`, Employee 12)

- Interface: `SurfWake` receives the `SprayField` as its `spray` constructor
  argument and calls only `spray.emit(x, y, z, vx, vy, vz, size, life, kind,
  drag)`. The signature matches `particles.js` exactly, including the separate
  `kind` (appearance) and `drag` (flight) parameters. No other coupling exists.
- Plume gate is stricter than the mesh gate: count at least 3, surf at least
  0.15, speed at least 3.0. Owed emission resets when the gate fails, so no
  burst debt builds up.
- Rate is per metre travelled: 88 per metre times `S.wakeSpray`, capped at 150
  per frame. Sampling spans the first 15 columns (about 4.5 m) with fractional
  interpolation along the spine, so grains spread over a continuous crest line
  rather than 15 clumps. Side choice is weighted by resolved amplitude.
- Emission position mirrors the mesh: same `l0` formula, lateral band
  `l0 + (0.35 to 0.90) * amp`, height `(0.30 + 0.82 * sqrt(random)) * amp`
  biased toward the lip. If `l0` or the section ever changes, this mirror must
  change in the same diff or the plume leaves the crest.
- Three populations: curtain puffs (72 percent, size 0.055 to 0.14 m, life 0.34
  to 0.74 s, kind 0, drag 4.5), thrown grains and clods (28 percent, clods 18
  percent of those, drag 0.7 to 1.8 for ballistic flight), and low drift dust
  (7 per metre, cap 14 per frame, columns 2 to about 24, lateral spread 1.6 m,
  life 1.5 to 3.1 s, drag 4.5).
- Pool is 5,120 slots, CPU simulated, GPU billboarded from a data texture,
  alpha blended, depth write off, rendering group 2. The wake mesh is opaque
  in group 1, so plume draws after walls and depth-tests against them.
  A full pool drops emissions silently; wake rates sit far below that.
- Colour lives in one place per system: wake albedo in `wake.fragment.wgsl`
  line 139, spray albedo (0.92, 0.94, 0.98) in `spray.fragment.wgsl` line 111.
  Recolouring the wall alone leaves a snow-white plume shedding off a sand
  wall. The pair needs one matching line, listed as optional in the diff below
  because it belongs to Employee 12 files.

## Smallest Step 5 trench recolour diff

One file, seven edited lines, zero geometry, uniform, varying, or API change.
Values are the prior map 13 sand values, which were chosen against this exact
fragment. Depth and prepass need no edit because they carry no colour.

```diff
--- a/src/shaders/wake.fragment.wgsl
+++ b/src/shaders/wake.fragment.wgsl
@@
-    let albedo = vec3f(0.895, 0.920, 0.965);
-    let roughness = 0.80;
+    let albedo = mix(vec3f(0.50, 0.34, 0.19), vec3f(0.80, 0.62, 0.38),
+                     smoothstep(0.05, 0.85, q));
+    let roughness = 0.94;
@@
-    let thickness = mix(0.92, 0.32, smoothstep(0.15, 0.95, q));
+    let thickness = mix(0.98, 0.62, smoothstep(0.15, 0.95, q));
@@
-    let occ = mix(1.0, 0.30, barrel);
+    let occ = mix(1.0, 0.38, barrel);
-    let diff = wrapDiffuse(NdotL, 0.66);
+    let diff = wrapDiffuse(NdotL, 0.30);
@@
-    let sss = snowSubsurface(N, L, V, sun, thickness, uniforms.sssStrength * 0.45, 1.5);
+    let sss = snowSubsurface(N, L, V, sun, thickness, uniforms.sssStrength * 0.22, 1.5);
@@
-            uniforms.sssStrength * 0.45, 1.5,
+            uniforms.sssStrength * 0.22, 1.5,
@@
-    let caveTint = mix(vec3f(1.0), vec3f(0.55, 0.72, 1.0), (1.0 - occ) * 0.95);
+    let caveTint = mix(vec3f(1.0), vec3f(1.05, 0.82, 0.62), (1.0 - occ) * 0.95);
```

Why each line earns its place:

- Albedo gradient: dark compressed sand at the base to pale dry crest. A flat
  swap reads as a painted ribbon; the q gradient is free since q is already a
  varying.
- Roughness 0.94: kills the snow sheen on the GGX lobe and sky reflection.
- Thickness floor 0.62 plus SSS factor 0.22 (both call sites, sun and spell):
  metres of sand pass little light. Keeping snow values makes the crest glow
  warm and translucent, which reads as dirt or amber, the exact failure the
  pristine comments warn about.
- Wrap 0.30: sand terminator is harder than snow. At 0.66 the shaded face
  stays washed and bright.
- Barrel floor 0.38 and amber cave tint: shaded sand stays golden. The blue
  tint is the single strongest snow tell left after albedo.
- Glint factor 0.5 at line 270 stays untouched in the smallest diff; it reads
  as sand sparkle. Cut to 0.35 later only if the screenshot says so.

Optional paired line, Employee 12 file, recommended in the same step so the
plume matches the wall it sheds from:

```diff
--- a/src/shaders/spray.fragment.wgsl
+++ b/src/shaders/spray.fragment.wgsl
@@
-    let albedo = vec3f(0.92, 0.94, 0.98);
+    let albedo = vec3f(0.76, 0.58, 0.36);
```

Explicitly out of Step 5: gate changes, `MAX_HEIGHT`, `LIFE`, spine sizing,
`WAKE_LATERAL`, curl range, `l0`, erosion tuning, spice flecks, strata, and
comment rewrites. Those belong to the scale and shading steps, where prior
maps 13 and r2-13 already hold tuned values. Keeping Step 5 to colour only
means one screenshot can pass or fail the palette with shape held constant.

## Checks for the Step 5 screenshot gate

1. Ride straight at cruise: both walls sand coloured base to crest, plume
   matching if the paired line landed, no blue anywhere on the wall.
2. Hard carve, sun behind the outside wall: crest rim warm and thin, face
   shaded golden rather than blue or black.
3. Stop: wall collapses and erodes away inside about a second, shadow and
   prepass tracking the eroded crest with no solid stripe left behind.
4. Spawn frame before input: no wall visible. This also re-tests the
   black-scene verdict on the wake side.
