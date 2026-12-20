# r9-005 surf-state: worm visibility tied to the surf blend

## Verdict

Reuse `controller.surf` as the worm reveal value. Sink the whole spine
underground by `(1 - surf) * 6.0` metres and gate `mesh.isVisible` at
`surf > 0.02`. The worm then rises out of the sand as the surf blend eases
in, and dives back under as it eases out. Spawn shows clean sand. Holding
right-click raises the worm. Releasing it submerges the worm. One value
drives physics, pose, wake, and worm, so every system agrees on the frame
the ride starts.

## Evidence

Input chain, original Snow Flow design:

- `src/core/input.js:21` declares `surf: false` with comment "RMB held".
- `src/core/input.js:68-75` sets `input.surf = true` on mousedown button 2
  while pointer locked, and clears it on mouseup button 2.
- `src/core/input.js:51-57` and `src/core/input.js:108-112` clear
  `input.surf` on pointer-lock loss and on window blur, so a stuck surf
  state cannot survive focus loss.
- `src/character/controller.js:120` copies the raw button into
  `this.surfActive = input.surf` each frame.
- `src/character/controller.js:123` eases the blend:
  `expDamp(this.surf, surfActive ? 1 : 0, surfActive ? 2.6 : 3.4, h)`.
  Rate 2.6 reaches 0.5 in 0.27 s and 0.9 in 0.89 s. Rate 3.4 falls to 0.5
  in 0.20 s and to 0.1 in 0.68 s.
- `src/character/controller.js:128` switches physics at `surf > 0.5`
  between `_surfStep` and `_walkStep`. `controller.js:260` uses the same
  0.5 line for gait stepping.

Wake gates, the pattern to copy:

- `src/vfx/surfWake.js:281` activates the wake at
  `ch.surf > 0.06 && ch.speed > 1.6`.
- `src/vfx/surfWake.js:335` scales wake strength by
  `ch.surf * clamp01((ch.speed - 2.2) / 9.0)`, so the wake fades with the
  blend during entry and exit.
- `src/vfx/surfWake.js:451` gates spray plume emission at
  `ch.surf >= 0.15 && ch.speed >= 3.0`.
- `src/character/snowContact.js:77-78` runs surf groove splats at
  `ch.surf > 0.02` and walk splats at `ch.surf < 0.98`, overlapping during
  the transition.

Current worm code ignores surf entirely:

- `src/worm/worm.js:39` starts `mesh.isVisible = false`.
- `src/worm/worm.js:144` sets `mesh.isVisible = true` inside `_upload()`
  whenever the spine data is finite. No surf check exists anywhere in the
  file.
- `src/worm/worm.js:260-267` `warmUp()` seeds the spine and uploads, which
  flips the mesh visible before the first frame. That is the flat slab
  floating at spawn.
- `src/worm/worm.js:185-191` `_headTarget()` parks the head 11 m ahead of
  the player at terrain height plus 1.05 m, every frame, surf or walk.
- `src/worm/wormGeometry.js:11-13` gives max radius 2.75 m at 1.2 m arc.
  Head centre at plus 1.05 m puts the back near 3.8 m above terrain and
  the belly near 1.7 m under it. A 6.0 m sink puts the back near 2.2 m
  under terrain at full hide, with margin for dune slope and the 0.16 m
  vertical undulation at `src/worm/worm.js:213`.
- `src/shaders/lib/worm.wgsl:19-33` places beauty, depth, and prepass
  vertices from the same spine texture row 0 centre. Sinking row 0 in
  `_writeSpine()` sinks shadow and prepass copies in the same move, with
  zero shader edits.

## Exact proposed change

File: `src/worm/worm.js` only. Three small edits.

Edit 1, in `_writeSpine()` after the undulation lines near
`src/worm/worm.js:211-213`, add the sink before writing row 0:

```js
const sink = (1 - Math.min(Math.max(this.controller.surf ?? 0, 0), 1)) * 6.0;
y -= sink;
```

Declare `sink` once before the station loop. Apply it to every station so
the full 63 m body submerges evenly. History points stay unsunk, so the
spine keeps tracking the player while hidden and emergence happens at the
live head target 11 m ahead.

Edit 2, in `_upload()` at `src/worm/worm.js:144`, replace the unconditional
show with the contact-system gate:

```js
this.mesh.isVisible = (this.controller.surf ?? 0) > 0.02;
```

At `surf = 0.02` the sink is 5.88 m and the back sits roughly 2.1 m under
terrain, so the visibility flip happens fully underground. Pop-in has no
visible frame to occur in. At `surf = 0.5`, where surf physics engages,
sink is 3.0 m and the back breaks the surface near 0.8 m. At `surf = 0.9`,
sink is 0.6 m and the worm reads fully risen. Release reverses the same
curve over roughly 0.7 s.

Edit 3, keep `update()` running while hidden. Current code at
`src/worm/worm.js:218-234` already updates history, mouth, spine, and
upload every frame. Leave that flow untouched. A paused history would
resurface the worm at a stale position and force a second emergence
system.

Warm-up handling: `warmUp()` at `src/worm/worm.js:260-267` uploads with
`surf = 0`, so edit 2 leaves the mesh hidden after warm-up. Pipeline
compilation through `whenReady(this.material, ..., [this.mesh, false])`
still runs. Verify the first right-click hold shows no shader-compile
hitch. If a hitch appears, force one visible warm-up frame before gameplay
starts, then restore the gate.

Values summary: sink depth 6.0 m, visibility gate 0.02, reveal rates
inherited from controller at 2.6 in and 3.4 out, head target unchanged at
11 m ahead and plus 1.05 m.

## Top risk

Shadow and prepass casters may render the mesh through their own caster
lists while `isVisible` is false. The sink covers this case because depth
and prepass vertex shaders read the same sunk spine, so any stray caster
draw lands underground. Residual risk sits in emergence timing feel: the
back breaks surface around 0.27 s after the click, while full rise takes
roughly 0.9 s. A fast camera swing during that window could catch the
half-risen body clipping a dune crest. Mitigation if playtest flags it:
raise sink to 7.0 m and add a squared curve, `(1 - surf) * (1 - surf) *
7.0`, which delays surface break and speeds the final rise.

## Test

1. Load the game, touch nothing. Screenshot spawn. Expect sand, character,
   scarf, zero worm pixels, zero worm shadow.
2. Hold right-click. Capture frames near 0.3 s, 0.6 s, and 1.2 s. Expect
   back breaking surface, then head and body rising, then full ride height
   with head visible ahead.
3. Release right-click at speed. Expect the worm diving under over roughly
   0.7 s while the wake fades on its existing gates.
4. Tap right-click five times quickly. Expect smooth partial rises and
   dives, zero one-frame full-body flashes.
5. Walk for 20 s, turn 180 degrees, hold right-click. Expect emergence
   ahead of current facing, proving history tracked while hidden.
6. Press Escape during a hold to drop pointer lock. Expect surf clearing
   through `input.js:55` and the worm submerging on the release curve.
