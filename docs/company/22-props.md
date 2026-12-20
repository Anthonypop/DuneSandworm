# 22 World Props

Employee 22. Files touched: `src/game/props.js` (new), this report.
No other files edited.

## What shipped

Procedural desert props scattered on the dunes, recycled around the rider:

- 48 dark rocks: three flat-shaded polyhedron variants, dark brown and grey.
- 20 dead trees: two merged-cylinder variants, leaning trunk, bare
  branches, small forks, dead-wood browns.
- 28 marker stones: tapered five-sided pillar and standing slab on a foot
  stone, pale sandstone.
- 24 glowing spice patches: flat ellipse discs in spice orange, tilted to
  the local sand slope, pulsing glow in three phases.

Total is a fixed pool of 120 props. Ten source meshes carry the geometry
and the other 110 props are Babylon instances of them, so the set draws as
about ten instanced batches. Source geometry totals 754 vertices.

## API

```js
import { Props } from "./game/props.js";

const props = new Props(scene, terrain); // terrain needs heightAt(x, z)
props.update(dt, controller);            // once per frame
props.setVisible(false);                 // optional
props.dispose();                         // optional teardown
props.count;                             // 120
props.radius;                            // 220, scatter reach in metres
props.recycleRadius;                     // 238
```

`controller` needs `position` with `x` and `z`, plus `facing` in radians
where forward is `(sin(facing), cos(facing))`, matching
`src/character/controller.js`. Velocity stands in when facing is missing.
The first `update` call re-scatters the pool around the real rider
position, so construction order stays flexible.

## Placement rules

- Every prop sits on `terrain.heightAt(x, z)`, sunk by a per-shape lift so
  bases bury into the sand. Spice patches lift 0.16 m and tilt with the
  sampled slope.
- Initial scatter reaches 220 m with density pulled toward the rider.
  Minimum distance from the rider is 15 m, and 11 m for spice patches.
- A clear corridor runs along the rider path centre: 8 m half-width
  (6 m for spice), from 15 m behind to 125 m ahead. Candidates landing
  inside slide sideways to the corridor edge.
- Steep slip faces get rejected by a slope sample, up to 4 tries, then the
  last candidate accepts so placement cost stays bounded.
- Props past 238 m recycle into a 155 to 222 m annulus in a sector about
  115 degrees either side of facing, at most 8 per frame. A teleport
  settles within 15 frames.
- `update` allocates nothing: preallocated pool entries, plain number
  maths, in-place position, rotation, and scaling writes. The spice pulse
  writes into existing material colours.

## Materials

Flat `StandardMaterial` colours from `MeshBuilder` shapes throughout.
Lighting is disabled on these materials and emissive colour carries the
visible flat colour, because the scene holds no stock Babylon lights and
every other system shades itself. Diffuse colour holds the same value, so
a future lit pass only flips `disableLighting`. Spice uses alpha 0.85,
depth offset -2, and rendering group 2 alongside spray and water. Solid
props draw in group 1 with the terrain. Props cast and receive no shadows
and take no picking.

## Checks run

- `node --check src/game/props.js` passes.
- Headless Babylon run (NullEngine, fake rolling terrain, harness kept in
  /tmp): pool 120, scene meshes 120, kinds 48/20/28/24, sources 10,
  materials 10.
- After seeding around a rider at (40, -25) facing 0.6 rad: minimum prop
  distance 11.1 m, maximum 217.8 m, zero corridor violations, every prop
  within the expected height band above `heightAt`.
- Simulated ride of 3000 m with turns: farthest prop 237.5 m, inside the
  238 m recycle radius, pool and scene mesh counts unchanged.
- Teleport of 5000 m: recycling settles in 15 frames, matching the cap of
  8 per frame.
- Null controller and bad dt values pass safely. `setVisible` and
  `dispose` verified, scene mesh count returns to 0 after dispose.
- Grep confirms zero em dashes and zero banned phrasing in the new files.
- The headless run caught one real bug before shipping: tree-shaken
  Babylon needs a side-effect import of `Meshes/instancedMesh` for
  `createInstance`. The import is in place with a comment.

## Requests for CEO

- Wire in main.js after terrain builds:
  `const props = new Props(scene, terrain);` and per frame
  `props.update(dt, character);` using the existing controller.
- Visual check still needed in the real WebGPU scene: prop scale against
  the worm, spice patch brightness against the post grade, and whether
  flat unlit colour sits well beside the custom sand shading. Scale knobs
  live in the `_place` method; palette knobs live in the constructor.
- Quality presets could later hide a share of the pool through
  `setVisible` style per-prop toggles. The pool structure supports that
  with a small addition when the perf pass asks for it.

## Risks

- Flat unlit props ignore sun direction, so they read as stylised shapes
  against the shaded dunes. The palette stays dark and warm to blend.
- Spice discs are flat, so a sharp dune crest can still clip a patch rim
  between slope samples. The tilt plus lift keeps this rare.
- Props have no collision. The corridor keeps the riding line clear, and
  steering into a rock passes through it.
