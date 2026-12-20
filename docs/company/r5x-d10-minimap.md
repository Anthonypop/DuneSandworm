# R5X D10 Minimap research

Scope: read-only study of the current DuneSandworm tree. No code changed.
This note is the only file written.

## Verdict

Feasible and cheap as a small local spice radar. Weak value as a full world
minimap. Recommendation: prototype the radar only, default it on for desktop,
keep it small or hidden on touch, and judge it from player POV screenshots
before adding terrain shading.

The game already solves nearest-target navigation three ways. The compass in
`src/game/compass.js` shows heading, nearest bloom bearing, and distance.
Objectives draw a 42 m beacon, halo, and ground ring on every bloom. Blooms
spawn in a forward cone, so the player is rarely lost. A minimap earns its
screen space only by showing all five blooms at once, which helps route
choice during the 120 second run to collect 12 spice. That is a real gain,
but a modest one.

## Facts the design must fit

- No minimap exists today. Navigation UI is the top centre compass strip,
  wired in `src/main.js` as
  `compass.update(character.facing, objectives.nearestBearing, objectives.nearestDistance)`.
- `src/game/objectives.js` keeps five active blooms. First scatter sits at
  45, 72, 100, 128, and 156 m. Respawns land 95 to 175 m ahead inside a
  plus or minus 0.55 rad cone. A bloom left beyond 280 m recycles ahead.
  Only `nearestBearing` and `nearestDistance` are public. The five marker
  positions live in the private `_markers` array, each with plain `x` and
  `z` fields. Exposing them needs one small accessor, ideally a preallocated
  array the minimap reads without per-frame allocation.
- The world is finite but large relative to play. `src/terrain/heightfield.js`
  bakes a 2048 m field and clamps the rider to `PLAY_RADIUS` 620 m. A full
  world map would show a tiny rider dot in mostly empty sand, since blooms
  always respawn near the rider. Local range is the right scale: 300 m
  radius covers every bloom that can exist near the rider, including one
  about to recycle at 280 m.
- Terrain data is already on the CPU. `heightfield.heightCPU` is a 2048 by
  2048 Float32Array at 1 m spacing, with `minHeight`, `maxHeight`, and
  `meanHeight` measured at load. `terrain.heightAt(x, z)` wraps it. A shaded
  relief backdrop can be baked once from this data with no GPU readback and
  no new bake pass.
- Props are not landmarks. `src/game/props.js` recycles its 120 rocks, trees,
  markers, and spice patches around the rider, so prop dots on a map would
  move for reasons the player cannot read. Leave props off the map.
- Angle convention matches the compass. Facing 0 is +Z and labelled North,
  facing +PI/2 is +X and labelled East, forward is `(sin(facing), cos(facing))`
  in XZ, and target bearing is `Math.atan2(dx, dz)`. A heading-up radar is a
  rotation by minus facing on the offset, with no new convention to invent.
- Screen space is contested. HUD spice sits top left, timer top centre,
  speed top right, abilities bottom left. The compass also sits top centre.
  Touch clusters occupy both bottom corners on coarse pointers. The only
  free corner is bottom right on desktop, and that corner holds touch
  ability buttons on phones.

## Options and cost

Cost units: one employee round is one focused build plus screenshot check.
Runtime figures are arithmetic estimates, not measurements. The VM has no
WebGPU adapter, so frame cost must be confirmed on a real device.

### Option A: Canvas 2D spice radar, no terrain

One new file, `src/game/minimap.js`, in the compass style: fixed DOM, ink
wash, spice orange, `pointer-events: none`, safe-area insets, reduced-motion
respect. A 150 to 170 px circular canvas, heading-up, 300 m radius. Rider
wedge fixed at centre pointing up. Five bloom diamonds, nearest larger and
brighter, edge-clamped with a hollow style when beyond range. North tick on
the rim. Range rings at 100 and 200 m. Redraw at 10 to 15 Hz, or every frame
if profiling allows, since five dots and two rings are trivial paths.

- Build cost: about 180 to 260 lines, one employee round including wiring in
  `src/main.js` and the objectives accessor.
- Runtime cost: negligible. No GPU pass, no render target, no texture. A
  15 Hz redraw of a small canvas is far under 0.1 ms of CPU per redraw.
  Avoid `backdrop-filter` blur on the panel, since that is the one cost that
  could show up on phones. The HUD already pays it on four blocks.
- Risk: low. Pure DOM and canvas, same failure profile as the compass. It
  cannot black out the scene. Worst case is a misplaced or mirrored radar,
  caught by one screenshot with a bloom due East.

### Option B: Radar over baked shaded relief

Option A plus a terrain backdrop. Bake a 512 by 512 offscreen canvas once at
load from `heightCPU`, hillshaded with a fixed light direction, tinted to
the sand palette. Each redraw draws the rotated, translated slice under the
dots with `drawImage`. At 300 m radius on a 160 px disc, one screen pixel
covers about 3.75 m, so a 512 bake over the 2048 m field at 4 m per pixel is
already at display resolution. A 1024 bake buys sharpness nobody can see.

- Build cost: about 120 to 200 extra lines and a second round for palette
  and legibility tuning. Total two employee rounds.
- Runtime cost: one-time bake of 262,144 samples, a few tens of milliseconds
  at load by arithmetic estimate, plus 1 MB of canvas memory. Per redraw,
  one rotated `drawImage` of a 160 px disc, still cheap, but rotation forces
  resampling every redraw. Keep redraw at 10 Hz.
- Risk: medium. Orientation bugs are easy here. Canvas y grows downward,
  world +Z is North and must map up, and `heightCPU` rows run along z. Get
  one flip wrong and the relief disagrees with the dunes while the dots stay
  right, which is worse than no relief. Needs a screenshot test against a
  known crest. Value is also doubtful: dunes carry no route information, no
  roads, no named places, and the rider crosses crests freely. Relief would
  be decoration that competes with the dots for attention.

### Option C: Babylon top-down render target

A second orthographic camera rendering the scene into a render target shown
in a corner viewport or GUI texture.

- Build cost: three or more rounds. The terrain clipmap shader is built
  around the main camera, deformation and shadow systems assume one view,
  and the post chain would need exclusion rules for the map pass.
- Runtime cost: a second scene render every frame or every few frames. Even
  at 256 by 256 with most systems hidden, the clipmap vertex cost repeats.
  This is the only option that can hurt frame rate on a phone.
- Risk: high, value low. The result looks like sand from above, which the
  player already sees. Reject.

## Placement

- Desktop: bottom right, 160 px disc, clear of the speed block. Add a toggle
  key, M, and remember nothing across sessions unless settings gain a field.
- Touch: the bottom right corner holds ability buttons. Either hide the
  radar on coarse pointers or shrink it to about 104 px and lift it above
  the right cluster. Hiding is cleaner. Touch players keep the compass,
  which already answers the steering question.
- Title and loading: hide with the compass. `setVisible(false)` until start,
  matching the compass contract.
- Do not stack it under the compass. Top centre already carries the timer
  and the strip, and a third element there crowds the horizon line the
  player steers by.

## Recommendation

Build Option A as a prototype in one round. Skip terrain relief until a
screenshot proves the plain radar reads as empty rather than clean. Skip
Option C entirely.

Prototype spec:

1. `src/game/minimap.js` exporting `Minimap` with `update(x, z, facing,
   markers, nearestIndex)`, `setVisible(visible)`, and `destroy()`, mirroring
   the compass API shape.
2. `Objectives` gains a public read of the five marker positions and the
   nearest index. Preallocated, no per-frame allocation, documented in the
   header comment beside `nearestBearing`.
3. Heading-up, 300 m radius, edge clamp with hollow diamonds beyond range,
   nearest bloom brightest, North tick on the rim, rider wedge at centre.
4. Bottom right on fine pointers, hidden on coarse pointers, M toggles,
   hidden until the run starts.
5. Redraw throttled to 15 Hz. No backdrop blur. Ink wash panel in the HUD
   palette so bright noon sand cannot wash out the dots.

Acceptance checks, all from player POV screenshots viewed before calling it
done:

- Bloom due East of the rider facing North sits on the right rim area.
  Bloom dead ahead sits above centre. Bloom astern sits below centre.
- Turning right rotates the dots left around the centre, matching the
  compass strip slide direction.
- Collecting a bloom moves its dot to the respawn point ahead with no stale
  dot left behind.
- Bright noon sand, desktop and narrow phone widths, no overlap with speed,
  abilities, or touch clusters.
- Frame time unchanged within noise on a real device, radar on versus off.

If the prototype screenshots show players still steering by compass and
beacon alone, cut the radar and spend the round elsewhere. The compass plus
beacons already carry navigation. The radar must prove it adds route choice,
not just decoration.
