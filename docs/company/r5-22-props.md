# R5 22 Props: safe scattering teach-back

Employee 22, round 5 study. Read only. Sources: pristine
`~/workspace/snowflow-reference/src/terrain/heightfield.js` and
`terrain.js`, current `src/game/props.js`, wiring in `src/main.js`,
prior maps `22-props.md` and `r2-22-props.md`. Syntax check on
`props.js` passes. No source edited.

## How pristine heightAt sampling works

1. The GPU bakes height into a 4096 square texture over a 2048 m field,
   0.5 m per texel. The CPU reads that bake back once and keeps a half
   resolution mirror at 1 m spacing, box averaged 2 by 2 so each sample
   sits on the centre the lookup assumes.
2. `heightAt(x, z)` reconstructs height from that mirror with bicubic
   B-spline weights over a 4 by 4 tap window, matching the vertex
   shader reconstruction. CPU height and drawn surface agree by
   construction. Reimplementing the dune noise in JS would drift from
   the GPU bake, so scattering must always sample `heightAt` and never
   approximate the dunes analytically.
3. Edge taps clamp to the field border, so out of range queries return
   border heights instead of throwing. The rider is clamped to a 620 m
   play radius and props scatter at most 238 m out, well inside the
   1024 m half field, so clamping stays theoretical in normal play.
4. Before readback finishes, `heightCPU` is null and `heightAt`
   returns 0 for every query. That silent flat answer is the one sharp
   edge. Current wiring is safe because `main.js` awaits
   `terrain.build()` before constructing `Props`. The `Props` API
   itself carries no readiness check, and its first `update` locks the
   seeded flag even if every height came back 0. Recycled props would
   heal gradually. The initial field would sit at y 0 meanwhile.
5. `normalAt(x, z, out)` gives the surface normal by central
   difference at the 1 m CPU texel spacing. Pristine callers sample
   height at the exact contact point and add a small sink or lift:
   feet sink a fraction, cloth clamps at height plus 0.012, spell
   impacts sit at height minus 0.06 to plus 0.10. Props follow the
   same recipe with a per shape lift scaled by prop size.

## Safe scattering recipe, as props.js already does it

- Fixed pool, built once: 120 props, 10 source meshes, 110 instances,
  about 10 draw batches. Nothing spawns or despawns during play.
- Sample centre height at placement, then set
  `y = heightAt(x, z) + lift * scaleY`. Lift sinks bases into sand so
  a crest or ripple never shows a floating rim.
- Reject steep ground before accepting a spot: slope from height
  samples 3 m out, threshold 0.85 rise over run for solids and 1.0
  for spice, at most 4 tries, last try accepts so cost stays bounded.
- Keep the riding line clear: corridor 8 m half width, 6 m for spice,
  from 15 m behind to 125 m ahead. Candidates inside slide sideways
  to the corridor edge. Minimum spawn distance is 15 m, 11 m for
  spice, so nothing ever pops in on top of the camera.
- Recycle, never respawn: props past 238 m move into a 155 to 222 m
  annulus inside a forward sector of about 115 degrees either side of
  facing, at most 8 per frame. A teleport settles in 15 frames.
- Spice patches tilt to the slope from central differences at 2.5 m,
  clamped to 0.6, lifted 0.16 m. Wide flat discs need the tilt most.
- `update` allocates nothing. Pool entries and material colours are
  rewritten in place. Each `heightAt` call costs 16 mirror taps, and
  the recycle cap bounds that to roughly a hundred calls in a bad
  frame. The one time seed costs roughly 1500 calls behind loading.

## Material pattern for a lightless scene

Pristine Snow Flow runs zero stock Babylon lights and black ambient.
Every pristine material is a custom WGSL `ShaderMaterial` that
computes its own lighting from the sky solve and shadow cascades. A
stock material fed only through diffuse colour renders black here,
because nothing ever lights it.

Props take the safe stock route, same as objectives:

- `StandardMaterial` with `disableLighting = true`, emissive colour
  carrying the visible colour, diffuse holding the same value for a
  future lit pass, specular at zero.
- Shading depth is baked into vertex colours at construction: sky
  facing facets brighten and warm, undersides cool and darken, rock
  strata step through tints, markers carry a pale cap and spice
  orange band. Vertex colour multiplies emissive in the stock
  shader, and instances share source geometry, so shading costs zero
  per frame. Baked terms key off local up and facet normals, so
  random instance yaw stays believable. A baked world sun direction
  would rotate with each instance and read wrong half the time.
- Spice adds alpha, vertex alpha falloff from hot core to clear rim,
  depth offset minus 2, and rendering group 2 with spray and water.
  Solids draw in group 1 with the terrain. Depth stays uncleared
  between groups, so spice depth tests against the dunes correctly.
- Props register with no shadow cascade and no depth prepass. They
  cast and receive no shadow, and post effects read terrain depth
  behind prop pixels. That costs contact grounding and depth effect
  accuracy. It cannot darken the frame.

## Black scene verdict

Props are exonerated as a whole frame cause, on structure:

- Bounded and small: 120 meshes, largest scale about 3.4 m across,
  minimum 11 m from the rider, recycled spawns at 155 m plus. No
  prop can cover the camera, and there is no fullscreen surface.
- Colour path is emissive and positive. The darkest rock sits near
  0.17 before vertex shading, dark against bright sand, still far
  from frame black. Spice emissive peaks past 1.3 in red by design.
- Own maths introduces no NaN from finite inputs: seeded random in
  [0, 1), clamped dt, guarded facing, clamped spice slope. The two
  unguarded inputs are a NaN rider position and an unbaked terrain
  returning 0. Both misplace props. Neither blacks the scene.
- One variable test already exists: the F2 debug toggle hides props
  alone. A frame that stays black with props off clears this system
  in one click. Safe mode also hides props, alongside the worm, so
  the F2 toggle is the cleaner isolation.

If individual props ever render black while sand stays lit, suspect
the material route first: lighting re-enabled, emissive zeroed, or
vertex colours lost in a merge. That failure stays inside prop
silhouettes and never spreads to sky or terrain.

## Smallest later step plan

One small hardening pass in `props.js`, then one visual check. In
order:

1. Guard the two unguarded inputs in `update`: return early on a
   non finite rider position, and defer the first seed until terrain
   heights are real. The deferral needs a readiness signal, either a
   `heightCPU` check through the terrain object or a documented
   construction order contract in the header. Keep the current
   awaited wiring either way.
2. Make slope rejection symmetric: central differences at 2.5 to 3 m,
   matching the spice tilt sampling and the prop footprint. The
   current forward difference only probes plus x and plus z, so a
   face falling away toward minus x or minus z passes the check and
   the prop can perch on a crest edge. Cost stays bounded by the
   same try cap.
3. Align spice tilt by quaternion from the sampled normal, then yaw
   around that normal. Euler tilt plus yaw composes in a fixed order,
   so tilt direction drifts from the true slope as yaw varies. This
   is a polish fix for rim clipping on crests.
4. Ride POV screenshot on Anthony desktop Chrome: rock cap brightness
   against the sand grade, spice core against the bloom threshold,
   marker band read at distance, base sink on crest placements.
   Tune lift and tints from that shot only.

Parked, larger than one step: shadow and prepass registration for
contact grounding, footprint corner sampling for wide rocks, and a
custom shader with a live sun uniform. None blocks play. None relates
to the black frame.
