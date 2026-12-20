# R2 22 World Props

Employee 22, round 2. Files touched: `src/game/props.js`, this report.
No other files edited. API, pool size, and recycling logic stay as
round 1 shipped them: `new Props(scene, terrain)`, `update(dt,
controller)`, `setVisible(v)`, `dispose()`, `count` 120, `radius` 220,
`recycleRadius` 238.

## Approach

The scene holds no stock Babylon lights, so round 1 props showed flat
unlit colour with zero facet depth. Round 2 bakes shading into vertex
colours on the ten source meshes at construction. Vertex colour
multiplies emissive colour in the stock StandardMaterial shader, and
instances share source geometry, so the shading costs nothing per
frame and adds zero draw calls. Baked terms key off the local up axis
and facet normals, so random instance yaw keeps the shading believable
from every approach angle. A fixed world sun direction baked into
local space would rotate with each instance and read wrong half the
time, so the bake uses sky-facing lift plus warmth shift instead:
up-facing facets brighten and warm, undersides cool and darken.

## What changed

- Rock strata: each rock is now three flattened polyhedron layers
  stacked with small offsets and yaw steps, merged into one source
  mesh. Layer tints step from a cool dark base through a mid band to
  a warm sun-bleached cap, with per-facet jitter from the facet
  normal. Ledges give the strata read in silhouette and in colour.
  Lift values rose slightly for the taller stack.
- Marker stones readable: both shapes gained a pale cap stone, a
  spice-orange band proud of the shaft, and a dark plinth or foot.
  Shafts carry alternating strata bands with dark seam lines. The
  band tint multiplies the pale sandstone material to saturated
  spice orange, about (0.87, 0.31, 0.06) on side faces. Markers
  also scale larger (0.95 to 1.6, was 0.85 to 1.45) and tilt less,
  so cap and band read as landmarks from far off.
- Spice patch glow: each patch merges a wide halo disc fading to a
  clear rim through vertex alpha, a raised hot core disc, and six
  tiny spice grains. The pulse deepened: peak red emissive passes
  1.3 before the core vertex multiplier, so cores cross the bloom
  threshold the post pass tunes for, alpha breathes with the phase,
  and colour warms toward amber at the crest. Three phases kept.
- Palette depth: material values spread wider, deep basalt and
  red-brown and warm grey rocks, darker and paler dead wood, two
  brighter sandstones. Dead trees gained a baked gradient from dark
  shaded base to pale sun-dried tips.
- `hasVertexAlpha` set on every spice pool mesh, source and instance
  alike, so the halo falloff applies across the whole set.

## Cost

Pool stays bounded at 120 props (48 rocks, 20 trees, 28 markers, 24
spice patches), ten source meshes, ten materials, about ten instanced
batches. Source geometry grew from 754 to 1708 vertices total, shared
by all instances. `update()` still allocates nothing; the pulse writes
into existing material colours and alpha.

## Checks run

- `node --check src/game/props.js` passes.
- Headless Babylon run through Vite SSR with NullEngine and fake
  rolling terrain, harness kept in `/tmp`: pool 120, scene meshes 120,
  kinds 48/20/28/24, materials 10.
- Every source mesh carries a colour buffer at exactly 4 floats per
  vertex after merging, confirming vertex colours survive
  `MergeMeshes` on rocks, markers, and spice patches. Spice alpha
  spans 0.00 to 1.00, solid props stay at 1.00.
- Seeded around a rider at (40, -25) facing 0.6 rad: minimum prop
  distance 11.1 m, maximum 217.8 m, same as round 1.
- Simulated ride of 3000 m with turns: farthest prop 237.7 m, inside
  the 238 m recycle radius, pool and mesh counts unchanged.
- Teleport of 5000 m settles in 15 frames, matching the recycle cap.
- Null controller and bad dt pass safely. `setVisible` and `dispose`
  verified, scene mesh and material counts return to 0.
- Grep confirms zero em dashes and zero banned phrasing in the
  touched files.

## Risks and requests for CEO

- Ride POV screenshot still needs Anthony desktop Chrome, per the
  screenshot gates. Judge there: rock cap brightness against the sand
  grade, spice core strength against the round 2 bloom threshold, and
  marker band saturation at distance. Knobs live in the layer tints
  in `makeRock`, `markerPartTint`, and the pulse in `update`.
- Spice cores peak near 2.0 in red after vertex multiplication, so a
  small white-hot centre is expected under tonemapping. Lower the
  core tint in `makeSpicePatch` if the centre blows out.
- Baked shading ignores the live sun azimuth setting by design, since
  instance yaw would scramble a baked world direction. A future lit
  pass or a custom shader with a sun uniform is the upgrade path if
  Anthony wants true sun-side shading on props.
