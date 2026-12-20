# R5-12 Particles study

Employee 12, round 5 study. Read only. No source file changed.
Sources: pristine `~/workspace/snowflow-reference/src/vfx/particles.js`,
pristine `spray.vertex.wgsl` and `spray.fragment.wgsl` in the same tree,
prior maps `12-particles.md` and `r2-12-particles.md`, wake pair
`13-wake.md` and `r2-13-wake.md`, plus the round 3 audit
`r3-08-character-debug.md` section 5.

## Teach-back: how the pool works

One pooled system serves every airborne grain in the game: footfalls,
the wake plume, and all five spells. One pipeline, one lighting model,
one place to recolour. Callers only call
`emit(x, y, z, vx, vy, vz, size, life, kind, drag)` in world space.
Kind 0 is powder puff, kind 1 is heavy clod. Kind drives appearance
(edge hardness, opacity, growth) and the default drag. Drag is a
separate argument on purpose: a plume puff has to look soft and fly
like a stone, so thrown grains pass drag near 1 while settling powder
keeps the default 5.2 per second.

Simulation runs on the CPU because counts are small. Each frame
`update(dt, cameraPos)` walks the whole pool once, integrates velocity
with drag toward the wind horizontally and toward a terminal fall
speed of 1.9 m/s vertically, clamps grains onto `terrain.heightAt`,
and writes eight floats per slot into a data texture. The GPU does the
expansion: the mesh is a static grid of quads whose only attribute,
`position`, encodes `(particleIndex, cornerX, cornerY)` and carries no
geometry. The vertex shader fetches the grain state with
`textureLoad`, spins the corner by a seed hash, and places a
camera-facing billboard of the grain radius. The fragment shader
shades the disc as a sphere, with a hashed wobbly edge, shadow cascade
lookup, wrap diffuse, a forward scatter lobe for looking into the sun,
sky irradiance fill, spell lights, and aerial perspective.

Allocation is zero per frame. Every array is sized at construction.
Dead slots recycle through a free ring: `emit` scans forward from
`_next` for a slot where `age >= life`, wraps around, and drops the
emission quietly after a full scan when the pool is full. A dropped
grain is the designed failure. A hitch would be worse.

Death is rendered, not branched. A dead slot writes size 0 and alpha
0, so all four corners collapse onto one point and the rasteriser
produces no fragments. The initial state is dead everywhere because
`age` and `life` both start at 0, so the first frame is clean with no
special case. Warm-up calls `update(0, ...)` safely: the step clamps
to `min(dt, 1/30)`, nothing divides by dt, and the only division,
`age / life`, runs inside the live branch where life is positive.

## Load-bearing counts and formats

| Item | Pristine value | Why it matters |
| --- | --- | --- |
| `CAPACITY` | 5120 (`particles.js:50`) | Single source. Arrays, texture width, quad mesh, and the `SPRAY_CAPACITY` export all derive from it. |
| Data texture | 5120 x 2, RGBA float, nearest, clamp, no mipmaps | Row 0 is `(x, y, z, size)`, row 1 is `(age01, seed, kind, alpha)`. 40960 floats, 160 KB, re-uploaded whole every frame, about 9.6 MB/s at 60 fps. |
| Texture format | `TEXTURETYPE_FLOAT` | World positions need full float precision far from the origin. Half float would quantise grain positions into visible steps. |
| Texture width headroom | 5120 of the 8192 WebGPU guaranteed limit | The prior map raised capacity to 8192, which sits exactly on the guaranteed maximum width. Legal, with zero headroom. 5120 keeps margin. |
| Quad mesh | 20480 verts, 10240 tris, `Uint32Array` indices | Static forever. Per-frame bus traffic is the texture only. |
| CPU arrays | `pos` and `vel` at 3 per slot, six scalars per slot | 61440 floats total. One pass per frame, a dozen flops per slot. |
| Material | rendering group 2, alpha combine, depth write off, backface culling off | Draws after opaque, blends over the scene, never occludes. No per-particle sort, which soft alpha makes acceptable. |
| Mesh flags | `alwaysSelectAsActiveMesh`, frozen world matrix, bounding sync off, not pickable | Load-bearing. The attribute holds indices and corners, so real bounding volumes are meaningless and frustum culling would kill the whole system. |
| Uniforms | 21 declared, 5 samplers | 18 scene uniforms plus 3 spell light uniforms. Samplers: `sprayTex`, `skyLUT`, `cascade0` to `cascade2`. `viewProjection` comes from Babylon. |
| Shader includes | `snowNoise`, `snowShading`, `snowSpellLights`, `snowAtmosphere`, `snowShadowLookup` | Registry names. Renaming touches the registry, so the snow prefix stays. |
| Alpha caps | 0.36 powder, 0.55 clod, times edge and age fade | One grain is always translucent. Density comes from overlap, by design. |
| Age fade | fade in over first eighth of life, out as `(1 - age01)` squared | Caller life values are tuned against this curve. Changing it retunes every emitter at once. |

Two quiet contracts deserve respect. First, `size` is a radius in
metres, and powder grows to 2.3x radius by death while clods hold
size. Second, the vertex shader rotates the corner for placement and
passes the unrotated corner to the fragment stage, so the spherical
normal and edge wobble stay stable while the quad footprint spins.

## Black-scene verdict

Cleared. The spray system cannot produce a uniform near-black frame
with a live HUD, in pristine form or in the prior Dune form.

- It draws in group 2 with normal alpha blending and no depth write.
  Everything opaque is already on screen underneath it.
- Dead grains collapse to zero-size points. At spawn, before any
  emission, the whole pool is dead and draws nothing.
- Live grains are capped at 0.36 to 0.55 alpha and shaded bright.
  A grain crossing the camera makes a translucent pale wash. The
  colour math has no path to opaque black from finite inputs.
- A spray shader compile failure removes the spray mesh only. The
  rest of the scene still renders.
- The one way spray joins a black frame is as a victim: NaN inputs.
  Round 3 traced the black scene to NaN lean and carve from a dt 0
  title frame, reaching the camera roll and the view matrix. A NaN
  view matrix projects every vertex of every system to NaN clip
  space, spray included. Fixing the pool cannot fix that, and
  touching the pool while hunting it only adds variables.

Falsification test, one line in a console on a real machine: hide the
spray mesh (`spray.mesh.isVisible = false`) on the black frame. The
prediction from this study is the frame stays black. If it clears,
this verdict is wrong and the pool goes back under suspicion.

The prior Dune version was already cleared on the same grounds in
`r3-08-character-debug.md` section 5, including its 8192 pool, mote
slice, and extra `glintIntensity` uniform. Pristine is safer still:
smaller pool, no motes, no extra uniform, no kind 2.

## Wake pair cross-check

The wake is the heaviest spray consumer, so its contract sets the
pool budget. Pristine `surfWake.js` `_plume` emits three streams,
all with explicit drag, so the default drag values in `emit` never
touch the wake:

| Stream | Share | Size radius | Life | Kind | Drag |
| --- | --- | --- | --- | --- | --- |
| Curtain | 72% of 88 per metre | 0.055 to 0.140 m | 0.34 to 0.74 s | 0 | 4.5 |
| Throw | 28% of 88 per metre | 0.020 to 0.100 m | 0.7 to 2.2 s | 1 at 18%, else 0 | 0.7 clod, 1.0 to 1.8 powder |
| Drift | 7 per metre | 0.026 to 0.062 m | 1.5 to 3.1 s | 0 | 4.5 |

Rates are per metre travelled, capped at 150 plume and 14 drift
emissions per frame. At the pristine top speed of 19.5 m/s and
`wakeSpray` 1.0, mean-life arithmetic gives roughly 1360 live plume
grains plus 314 drift, about 1670 total, one third of the 5120 pool.
The header comment in `particles.js` speaks of 3500 live; the wake
alone does not reach it at default settings, so the rest of the
headroom is for spells, footfalls, and `wakeSpray` up to 2.5. Either
way the cap is generous and the drop-on-full failure is silent.
Raising capacity was never load-bearing.

The wake shader pair shares the spray lighting interface almost
exactly: same sky LUT, same three cascades, same fog and spell
uniforms, same includes. The wake fragment adds subsurface and glint
uniforms of its own. Colour agreement between wall and plume therefore
comes down to albedo choice, which is good news for a one-line
recolour. Map 13 set wake albedo from dark base `(0.50, 0.34, 0.19)`
to pale crest `(0.80, 0.62, 0.38)`. Map 12 set spray dust
`(0.72, 0.53, 0.32)` and grain `(0.60, 0.40, 0.21)`, both inside the
wake range. Those values already agree. Keep them.

One stacking hazard from the prior rounds, worth naming so round 5
avoids it. Map 13 made wake emissions bigger and longer lived inside
`surfWake.js`: curtain radius 0.10 to 0.26 m, life 0.50 to 1.10 s.
Map 12 then scaled again inside `emit`: dust size x1.25, life x1.45.
Combined curtain radius reached 0.125 to 0.325 m with life 0.73 to
1.60 s, over double the pristine visual mass from two owners each
tuning once. Map 12 flagged the opaque tan wall risk in its own
report. A recolour that leaves `emit` alone cannot stack this way,
and wake tuning stays with the wake owner where it belongs.

## Smallest sand recolour diff

One line, in `src/shaders/spray.fragment.wgsl`, line 111. `kind` is
already in scope in `main`.

```diff
-    let albedo = vec3f(0.92, 0.94, 0.98);
+    let albedo = mix(vec3f(0.72, 0.53, 0.32), vec3f(0.60, 0.40, 0.21), kind);
```

Why one line is enough:

- Every colour term in the fragment stage multiplies `albedo`:
  wrap diffuse sun, forward scatter, sky irradiance fill, and spell
  lighting. Recolouring albedo recolours all four paths at once,
  including the backlit glow, which warms automatically because it
  is sun times albedo.
- Aerial perspective applies after, shared with wake and terrain,
  so distance haze stays consistent across systems for free.
- Dust reads pale sun-bleached tan, grains read deeper toward rust,
  and both sit inside the wake wall palette from map 13.
- Nothing else moves. Pool stays 5120, texture format and layout
  stay, uniforms and samplers stay, alpha caps stay, physics stays,
  caller contract stays. The diff is reviewable at a glance and
  reversible in seconds.

Deliberately left for later rounds, each as its own diff after a
player POV screenshot: wrap diffuse 0.75 toward 0.45 for harder
mineral shading, alpha density, seed jitter and spice flecks, dust
hang time, pool growth, motes, breach burst. The prior rounds proved
those ideas compile. Round 5 order is prove the scene renders, land
the one line, screenshot the plume against the trench wall, then
spend complexity where the screenshot asks for it.

Acceptance for the one line: build passes, spray reads tan against
both sky and trench in a ride POV screenshot, `liveCount` behaviour
unchanged at speed, and hiding the spray mesh still leaves a correct
scene underneath.
