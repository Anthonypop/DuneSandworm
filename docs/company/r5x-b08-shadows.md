# R5X-B08 Shadows: cascade rules and worm shadow plan

Dept B8, round 5 extra. Read-only study of the pristine reference
(`~/workspace/snowflow-reference/src/render/shadows.js`,
`src/shaders/lib/shadowLookup.wgsl`, plus `pcssShadow` in
`src/shaders/lib/shading.wgsl`), checked against the current build
(`src/render/shadows.js`, `src/shaders/lib/shadowLookup.wgsl`,
`src/worm/worm.js`, `src/shaders/wormDepth.vertex.wgsl`,
`src/shaders/worm.fragment.wgsl`, `src/core/settings.js`, `src/main.js`).
Only this note was written. No code was run.

## Why the pass is hand rolled

Two reasons, both load bearing. First, terrain vertices are grid indices.
The clipmap vertex shader decides where they land, so a generic depth pass
would rasterise a flat sheet at y = 0 and the dunes would shadow against a
surface that does not exist. Every caster depth material must replay the
exact displacement its beauty pass runs. Second, depth is stored as a plain
R32F colour target, cleared to 1.0, clamped, bilinear, no mips. PCSS needs
raw depth values for its blocker search. A hardware comparison sampler only
returns a pre-thresholded result, which the blocker search cannot use.

Rule for new casters: the depth vertex shader is part of the geometry
contract. If beauty vertices move in shader or on CPU, depth vertices must
land in the same world place, same frame.

## Cascade rules, pristine form

1. Three cascades. Pristine splits are 26, 95, 330 m, all maps 2048. A
   fourth cascade past 330 m would sit under aerial perspective thick enough
   to erase shadow contrast, so it buys cost with no visible return.
2. Splits are view distances. Cascade choice keys off distance from camera,
   never off world position or caster size. Slices overlap: each slice starts
   at 0.88 times the previous split, so the cross-fade band holds real data
   in both maps.
3. Fit is a bounding sphere around the frustum slice corners, cut by
   unprojecting the NDC cube (WebGPU z in [0, 1]) and re-parameterising each
   corner edge against camera minZ and maxZ. A sphere is rotation invariant,
   so turning the camera holds the ortho extent steady and edges stop
   crawling.
4. Radius is quantised relatively, about 0.4 percent steps, floor 0.5 m.
   The unprojection carries ULP noise. An absolute quantum lets noise cross
   a step, the map rescales, and snapping dies. Relative steps sit above the
   noise floor and still track a real FOV change from the speed rig.
5. Texel snapping happens in world space, before the light view matrix
   exists. The cascade centre is floored onto the map texel lattice along
   the light right and up axes, with the forward coordinate kept exact.
   Snapping after building the matrix is self-referential and quantises two
   zeros. This one ordering choice is the difference between stable edges
   and sastrugi shimmer under TAA.
6. Light volume depth is solved, never budgeted. At a grazing sun the ground
   gains cot(elevation) metres of light-space depth per metre across the
   view, 4.33 at 13 degrees. The solve evaluates four corners of box Y extent
   against terrain height bounds, clamps the sun slope at 2 degrees, and adds
   a 12 m margin for berms, the rider, and anything standing proud of the
   heightfield. Near plane is half the margin. Height bounds arrive through
   `setHeightBounds`; defaults are plus and minus 60 m until the heightfield
   bake narrows them.
7. Ortho projection passes `halfZRange = true`. Without it Babylon maps
   depth to [-1, 1], WebGPU clips [0, 1], and the half of the volume nearest
   the sun gets thrown away. That half is the half that casts.
8. One depth material instance per cascade per caster, created through
   `registerCaster(mesh, makeMaterial, cascades)`. Each instance holds its
   own `lightViewProjection`, set during the refit. No mid-frame uniform
   juggling. A distinct define per cascade forces distinct effects.
9. `cascades` limits how far out a caster draws, counted from the near end.
   Terrain takes all three. Small casters stop early: in cascade 2 a
   two-metre figure spans about two texels, and skipping it saves a full
   re-skin and cloth re-solve per frame.
10. Per cascade params travel to the shader as (depth range m, ortho width
    m, texel UV, 0). PCSS works in metres. Raw NDC ratios over hundreds of
    metres round the penumbra estimate to nothing and collapse the filter
    to one texel.

## Lookup rules, pristine form

1. One include, one convention. Every receiver declares sunDir (toward the
   sun), cascadeMatrices, cascadeSplits, cascadeParams, shadowTexel,
   shadowSoftness, shadowBias, and cascade0/1/2 with samplers, and includes
   snowShading first for `pcssShadow`. Cascades stay separate bindings
   because WGSL cannot index textures by a runtime value here. The branch is
   view coherent, so it costs almost nothing.
2. `geoN` is the geometric normal of the surface the depth pass rendered.
   Shading detail normals, ring relief, facet tilt: none of these go into
   the lookup. They would bend the receiver plane away from the surface
   that wrote the depth.
3. Receiver-plane gradient. The light basis is rebuilt in shader from
   sunDir, mirroring `LookAtLH` in shadows.js, so basis and matrix cannot
   drift apart. The normal in that basis gives the depth slope per unit UV,
   clamped to slope 6, about 80 degrees. Past the clamp, extrapolation
   detaches real shadows instead of preventing acne. PCSS compares each
   offset tap against the receiver plane extrapolated to that tap. Skip
   this and level sand under a low sun reports itself as its own occluder:
   the cascade floods black, and the flood boundary moves with the camera
   because cascade choice is a camera distance.
4. Normal offset bias. The receiver lifts along geoN by 1.5 texels scaled by
   max(sin of incidence, 0.2), in the cascade own texel size. Contact stays
   attached in cascade 0, the offset grows where texels grow, and no
   per-cascade multiplier exists to tune wrong.
5. Constant bias stays small and alone. Slope scaling and texel footprint
   live in rules 3 and 4, exact and in world units. Stacking more bias on
   top only peter-pans shadows off their casters. Current values: terrain
   0.022 m, worm 0.02 m. Treat these as ceilings, tune down first.
6. UV Y sign is plus: `uv = (0.5 + 0.5 * ndc.x, 0.5 + 0.5 * ndc.y)`. Babylon
   flips clip Y for render targets, so the map is stored flipped and the
   textbook flip would mirror every lookup about the map middle row. This
   was measured against a cascade 0 readback in the pristine build: wrong
   sign put map and receiver up to 30 m apart, error zero at v = 0.5,
   growing either side. Never "fix" this sign from first principles.
7. Outside the ortho box or depth range, a cascade sample returns 1.0, lit.
   Note the consequence in `sunShadow`: there is no fall-through retry into
   a coarser cascade for a point inside its split but outside the fitted
   box. The sphere fit plus margin makes that rare. Any new receiver that
   sits far from the frustum centre, high above ground for example, should
   be checked against this edge before blaming bias.
8. Cross-fade over the last 12 percent of each split, matching the 0.88
   slice overlap. The last cascade fades to lit from 0.85 of its split to
   the split itself, and past the split the lookup returns lit outright.
9. PCSS shape: 8 blocker taps, then 12 filter taps, Poisson disc rotated
   per pixel by noise. Search radius and widest penumbra share one cap,
   min(24 texels, 1.8 m). Penumbra width is blocker distance times 0.0093
   times softness, the sun angular size opened up for sky fill. No blockers
   means fully lit and the filter loop is skipped. Softness is per receiver:
   terrain 1.8, worm 1.5 in the current build.

## Current build deltas from pristine

Keep these, they are deliberate and consistent:

- Splits 30, 105, 330 m at shadowDistance 1.0, scaled by the reach setting,
  clamped 0.4 to 1.5. Presets run reach 0.7 low, 1.0 medium, 1.1 high.
- Map sizes from settings, snapped to powers of two, clamped 256 to 4096.
  Cascade 0 takes shadowResolution, cascades 1 and 2 take
  shadowFarResolution. Medium is 2048 plus 1024 plus 1024, half the texels
  of three 2048 maps. Resize happens in place on preset change, texture
  identity survives, bound materials keep sampling the right target.
- cascadeParams.z now carries the true per cascade texel UV, and the lookup
  prefers it over the shared shadowTexel uniform. This matters the moment
  far cascades shrink: one shared texel would size the normal offset and
  PCSS kernel wrong for two of three cascades.
- Early out at 0.99 of the last split. The far fade reaches about 99
  percent lit there, so the taps buy about 1 percent of shadow term under
  full haze.

One stale comment to correct when code next opens: shadows.js says the worm
is 42 m long. worm.js builds 15 m of head lead plus 48 m of tail, 63 m
total. The split reasoning still holds, the number in the comment does not.

## Worm shadow plan

State today: the plan below is mostly landed. `main.js` calls
`worm.registerShadowCaster()` with no argument, which defaults to 2
cascades. The depth material pairs wormDepth vertex with terrainDepth
fragment, attributes position only, backFaceCulling false, define
WORM_CASCADE per cascade. The worm receiver binds all three cascade maps,
pushes matrices, splits, params, texel, softness 1.5, bias 0.02 inside
`worm.update`, which runs after the shadow refit in the frame. Keep all of
that. The remaining work is verification and one normal fix.

### Casting

1. Cast into cascades 0 and 1 only. The body is 63 m long with the camera
   riding about 16 m from the rider, so head, rider station, and most of
   the visible tail live inside the 105 m split as receivers, and their
   shadows land on sand at similar view distances. Cascade 2 texels are
   coarse, the tail there is thin and half buried, and a third draw of the
   full tube buys a grey smudge. This matches the pristine small caster
   rule, scaled up one cascade for body length.
2. Depth vertex stays trivial: positions arrive in world space from the CPU
   spine bend, so wormDepth only applies lightViewProjection. No skinning
   replay, no displacement replay, nothing to drift from the beauty pass.
   The one obligation is frame order: vertex buffers must upload before
   scene.render, which the current update slot guarantees.
3. Keep backFaceCulling false on the depth material. The mouth funnel and
   teeth are interior geometry. With culling on, sun angles looking into
   the mouth would see through the far throat wall and the head shadow
   would leak. The tube is closed, the depth buffer in the target picks the
   sun-nearest surface, and teeth cost almost nothing to include.
4. Height bounds need no worm term. Terrain build sets bounds to heightfield
   min minus 4 and max plus 6, and the fitter adds its 12 m margin along
   the light solve. Head centre lift, mouth radius, breach arc, and rider
   height all sit well inside that slack. Verify once at breach peak with
   a low sun, then leave it.

### Receiving

5. Fix the geoN source. worm.fragment.wgsl flips the normal toward the
   viewer, then sets `geoN = N`. On back faces, throat walls and tooth
   sides, the lookup then offsets along a normal the depth pass never
   rendered, and the receiver plane gradient inverts. Plan: keep the
   unflipped interpolated normal as geoN for `sunShadow`, use the flipped
   normal for shading only. One line, then compare mouth interior shots
   before and after. This is the single most likely source of mouth acne
   or throat light leak.
6. Ring relief and facet tilt stay out of the lookup. They already do:
   geoN is captured before the relief block. Keep it that way in any edit.
7. The `NdotL > -0.4` gate skips the lookup on the dark side. Wrapped
   diffuse still contributes there, unshadowed. That is a cost choice with
   a visible edge case: a dune shadow falling across the worm dark flank
   will not darken the wrap term. Accept for now, revisit only if a
   screenshot shows the flank glowing inside a dune shadow.
8. Bias and softness stay at 0.02 m and 1.5 until screenshots argue
   otherwise. Tube self-shadow at the terminator is where acne would show
   first. If it shows, check rule 5 and the normal offset before touching
   bias, per lookup rule 5.

### Verification shots, in order

1. Low sun side view, straight ride: body shadow attached along the flank,
   no gap at the sand contact line, tail shadow continuous into cascade 1.
2. Camera orbit at fixed position: shadow edges hold still, no crawl, no
   mirror slide. This tests snapping and the UV Y sign together.
3. Carve across the sun azimuth: head shadow sweeps the trench wall without
   stepping at the 30 m blend band.
4. Breach peak, sun behind the head: airborne shadow lands detached and
   softens with height, throat interior stays dark, teeth cast into the
   funnel.
5. Preset switch low to high mid ride: maps resize in place, no black
   cascade, no stale binding, far cascade texel change absorbed by
   cascadeParams.z.
6. Debug view cascades and shadowMap: confirm worm depth present in
   cascades 0 and 1, absent in 2, and the blend bands sit where splits say.

### Open risks

- Receiver outside fitted box returns lit (lookup rule 7). During breach
  the head rises above the frustum slice centre. The sphere radius plus
  margin should cover it. Shot 4 is the test.
- Long shadows past 105 m view distance lose the worm caster, since
  cascade 2 holds terrain only. Receivers near the worm are near the
  camera, so this should stay invisible in normal framing. A future far
  camera mode would need the third cascade switched on, one argument at
  the register call.
- Shadow reach at low preset scales splits to 21, 73.5, 231 m. Tail shadow
  then crosses into cascade 1 sooner and coarser. Expected, preset cost
  trade, confirm it reads as softness rather than a visible seam.

## Summary

- Pristine rules: three cascades, sphere fit, world space texel snap before
  the matrix, solved light depth, halfZRange true, R32F depth, one depth
  material per cascade, caster cascade limits from the near end.
- Lookup rules: geoN only, receiver plane gradient clamped at slope 6,
  normal offset at 1.5 texels, small constant bias alone, UV Y plus sign,
  12 percent cross-fade, PCSS in metres with a 1.8 m cap.
- Worm: cast cascades 0 and 1, trivial world space depth, culling off,
  receive with unflipped geoN, bias 0.02, softness 1.5. Landed already
  except the geoN fix and the six verification shots.
