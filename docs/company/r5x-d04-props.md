# D4 Props design: safe prop plan and material rules

Dept D, World and Art. Proposal only. This note changes no source.
Owner for any code diff: Employee 22 for `src/game/props.js`, CEO for
wiring in `src/main.js`. Sources read: `COMPANY.md`, `22-props.md`,
`r2-22-props.md`, `r5-22-props.md`, and the current `src/game/props.js`.

## Design intent

Props give the dunes scale, speed read, and landmarks. Four kinds only:

| Kind | Count | Job in frame | Read target |
|---|---:|---|---|
| Rocks | 48 | Dark mass against pale sand, near field speed | Silhouette at 30 to 80 m |
| Dead trees | 20 | Vertical accent on crest lines | Branch shape at 60 to 120 m |
| Marker stones | 28 | Pale shaft, spice band, far landmark | Band and cap at 100 m plus |
| Spice patches | 24 | Warm glow pool on the sand surface | Core and halo at 40 to 100 m |

Fixed pool stays 120 props from 10 source meshes. The other 110 props
are instances. Source geometry stays near the current 1708 vertices.
No new prop kind, no Tripo prop, and no custom prop shader enters
before the full set passes a ride POV screenshot gate.

## Safe re-entry sequence

Step 1 snow scene renders and Step 2 palette work comes first.
Props return after that base holds, one slice at a time. Each slice
gets a player POV screenshot in Anthony Chrome, a props off shot from
the same spot through the F2 toggle, and a short bug list from what
the images actually show. A slice passes only when both shots render
and the slice reads at its target distance.

1. Gate 0, baseline: props hidden. Confirm sand, sky, rider, and
   camera still match the green base. This shot is the control.
2. Gate 1, solids: rocks and marker stones only. These carry the
   scale read and use plain opaque material. Check base sink on
   crests, cap and band read, and corridor clearance while riding.
3. Gate 2, trees: add dead trees. Check branch silhouettes against
   sky, trunk base sink, and lean angles on slip faces.
4. Gate 3, spice: add spice patches last. Alpha, vertex alpha,
   depth offset, and bloom all meet here, so this slice carries the
   highest visual risk. Check halo rim clipping on crests, core
   blowout under tonemapping, and patches hidden correctly behind
   dune crests.
5. Gate 4, full ride: all 120 props, boost run with turns. Check
   recycle pop in at the 155 to 222 m annulus, frame cost feel on
   Medium, and prop density at speed.

Slicing needs one small owner diff before Gate 1: a per kind
visibility switch, or a debug flag that shows one kind set at a time.
The pool, counts, and placement stay untouched. Hiding a kind sets
mesh visibility only. Nothing rebuilds mid run.

Stop rule for every gate: a black frame, black prop silhouettes, or
props drawing through dunes halts the sequence. Props go back off,
the last slice gets isolated, and no later slice starts until the
cause is named. Palette tuning waits for a passing gate.

## Placement rules

Keep the shipped scattering recipe. It already fits the engine.

- Sample `terrain.heightAt(x, z)` for every placement. The CPU mirror
  matches the drawn surface by construction. Analytic dune maths in
  JS would drift from the GPU bake, so it stays banned for props.
- Construct props after `terrain.build()` resolves. Before readback,
  `heightAt` returns 0 and the first scatter would sit at y 0.
- Set `y = heightAt(x, z) + lift * scaleY`. Lift sinks each base into
  the sand so ripples and crests never show a floating rim.
- Reject steep ground by slope sample, at most 4 tries, then accept
  the last candidate. Cost stays bounded in every frame.
- Keep the riding corridor clear: 8 m half width for solids, 6 m for
  spice, from 15 m behind to 125 m ahead. Candidates inside the
  corridor slide sideways to its edge.
- Minimum spawn distance stays 15 m, and 11 m for spice. Recycle
  radius stays 238 m. Recycled props land 155 to 222 m out in a
  forward sector of about 115 degrees either side of facing, at
  most 8 per frame.
- Spice patches tilt to the sampled slope, clamped, lifted 0.16 m.
  Wide flat discs need the tilt most, since a crest can clip a rim.
- `update` allocates nothing. Pool entries and material colours get
  rewritten in place. The spice pulse writes into existing colours.

Small hardening for the owner, in order, before or with Gate 1:

1. Return early from `update` on a non finite rider position.
2. Defer the first seed until terrain heights are real, through a
   readiness check or a written construction order contract.
3. Make slope rejection symmetric with central differences at 2.5 to
   3 m. The current forward difference can miss a face falling away
   toward minus x or minus z, leaving a prop perched on a crest.
4. Align spice tilt by quaternion from the sampled normal, then yaw
   around that normal. Euler tilt plus yaw lets tilt direction drift
   from the true slope as yaw varies.

## Material rules

The scene holds no stock Babylon lights and ambient stays black.
Every pristine surface shades itself in WGSL. Props stay on the safe
stock route that objectives already use.

Hard rules:

1. `StandardMaterial` only. No new `ShaderMaterial`, no new WGSL, no
   shader registry entry for props.
2. `disableLighting = true` on every prop material. A diffuse only
   stock material renders black in this scene, since nothing lights
   it.
3. Emissive colour carries the visible colour. Diffuse holds the
   same value, ready for a future lit pass. Specular stays zero.
4. No stock light gets added for props. One light would change every
   stock material in the scene and hide the real cause of a dark
   frame.
5. Shading depth comes from vertex colours baked at construction.
   Vertex colour multiplies emissive in the stock shader, and
   instances share source geometry, so shading costs zero per frame.
6. Bake terms key off local up and facet normals: up facing facets
   brighten and warm, undersides cool and darken. A baked world sun
   direction would rotate with each instance yaw and read wrong half
   the time.
7. After any `MergeMeshes` change, verify each source mesh still
   carries a colour buffer at 4 floats per vertex. A merge that
   drops vertex colours flattens or darkens every instance at once.
8. Solids draw in rendering group 1 with the terrain, fully opaque,
   alpha 1. Spice draws in group 2 with spray and water. Depth clear
   settings for groups 1 and 2 stay untouched, since spice must
   depth test against the dunes.
9. Spice keeps alpha near 0.85, `zOffset` minus 2, and
   `hasVertexAlpha = true` on source and instance meshes alike. The
   halo fades to a clear rim through vertex alpha. Missing the flag
   on instances breaks the falloff across most of the set.
10. Props cast and receive no shadows, register with no depth
    prepass, and take no picking. Contact grounding and depth effect
    accuracy stay parked until the full set passes Gate 4.
11. Keep the side effect import of `Meshes/instancedMesh`. Tree
    shaken Babylon needs it for `createInstance`.
12. Spice pulse stays inside the three shared spice materials.
    Per prop materials would break instancing batches and add draw
    calls for a phase effect three materials already cover.

Palette, as shipped, in linear colour values before vertex tint:

| Material | RGB | Use |
|---|---|---|
| propRockDark | 0.17, 0.13, 0.11 | Deep basalt rock |
| propRockBrown | 0.40, 0.25, 0.15 | Red brown strata rock |
| propRockGrey | 0.31, 0.28, 0.25 | Warm grey rock |
| propTreeWood | 0.27, 0.19, 0.13 | Dark dead wood |
| propTreePale | 0.45, 0.34, 0.22 | Sun dried dead wood |
| propMarkerStone | 0.64, 0.49, 0.32 | Sandstone marker |
| propMarkerPale | 0.72, 0.57, 0.38 | Pale marker |
| propSpice 0 to 2 | 0.90, 0.38, 0.07 | Spice patch, three phases |

Palette guardrails:

- Value spread does the work. Dark rocks and pale markers bracket
  the sand value so props read before hue registers.
- Spice orange stays reserved for spice patches and the marker
  band. Wider use would dilute the collect and landmark signals.
- Spice core emissive may peak past 1.3 in red so cores cross the
  bloom threshold. Judge blowout from the Gate 3 screenshot, then
  tune the core tint in `makeSpicePatch` or the pulse in `update`.
- Rock strata tints step from cool dark base to warm bleached cap.
  Marker shafts keep alternating bands with dark seams, a pale cap,
  and a spice band proud of the shaft.
- Tune one knob per screenshot round: layer tints in `makeRock`,
  `markerPartTint`, or the spice pulse. Record the shot path with
  each change so cause and effect stay paired.

## Failure signatures

- Black prop silhouettes on lit sand: lighting got re-enabled,
  emissive got zeroed, or vertex colours died in a merge. The fault
  stays inside prop shapes. Sky and terrain keep rendering.
- Spice patches visible through a dune: rendering group or depth
  clear settings changed. Check group ids first, then the scene
  depth clear calls in main.
- Props floating or buried in a flat plane: terrain heights were
  not ready at construction, or lift values changed. Check
  construction order before touching lift.
- Hard spice rim on a crest: tilt or lift too small for that slope.
  Fix through the quaternion tilt item, then re-shoot the same spot.
- Pop in near the rider: recycle annulus or spawn minimum changed.
  Recycled props belong at 155 m plus, where haze covers arrival.
- Whole frame black with props on and off alike: props are clear.
  Walk the boot chain light path instead, per the A1 reader note.

## Quality scaling

Medium keeps all 120 props. If Low needs relief later, hide a fixed
share of instances per kind through visibility flags chosen at
construction. The pool size, source meshes, and recycle logic stay
identical across presets, so a preset switch never rebuilds geometry
or reseeds scatter. Spice count holds longest, since patches carry
gameplay read. Trees thin first, then rocks, then markers.

## Acceptance checklist

- Build passes and `node --check src/game/props.js` passes.
- Pool reads 120, kinds read 48, 20, 28, 24, sources read 10,
  materials read 10.
- Headless run: minimum prop distance at least 11 m, farthest prop
  inside 238 m after a long simulated ride, zero corridor
  violations, teleport settles within 15 frames.
- Gate screenshots saved under `screenshots/` with stage names,
  viewed, with visual bugs listed from the images.
- Props off and props on shots from one spot both render. Any black
  frame stops the sequence under the stop rule.
- No em dashes and no banned phrasing in touched files.

## Parked

Shadow and prepass registration, collision, footprint corner
sampling for wide rocks, a custom shader with a live sun uniform,
new prop kinds, and Tripo props. Each waits until Gate 4 passes and
the CEO assigns it to an owner. None of these blocks play, and none
relates to the black frame.
