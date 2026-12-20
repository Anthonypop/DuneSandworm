# R5X C01 Worm Body Geometry: smallest safe Step 7 plan

Dept C, Worm Division, seat 1. Read-only study. Sources: broken
`src/worm/worm.js` and `src/worm/wormGeometry.js`, pristine
`~/workspace/snowflow-reference/src/character/build.js`, current
`src/shaders/worm.vertex.wgsl` and `worm.fragment.wgsl`, prior notes
`06-worm-geometry.md`, `r2-07-worm-body.md`, `r5-06-worm-geometry.md`,
`r5-07-worm-animation.md`. Only this note was written.

## Verdict in one paragraph

Step 7 should ship one body tube, built by one builder, at the live
`worm.js` dimensions. Mouth funnel, teeth, vertex relief and breathing
wait for later slices. The tube already has a proven size relationship
with the rider: 15 m ahead of the rider, 48 m behind, radius 1.85 m at
the lip ring, radius exactly 1.2 m at the rider station so the back
sits `RIDER_BACK_OFFSET` above `controller.position`. The prettier
builder in `wormGeometry.js` carries a different animal: 42 m long,
max radius 2.65 m, no rider station. Swapping builders wholesale
changes the animal, the rider contact height and the shader envelope
tuning in one move. That is three risks wearing one diff. Keep the
live dimensions as canonical, adopt the pristine builder discipline,
and prove the tube on screen before any mouth work lands.

## What is actually broken

Two builders honour one attribute contract and drift apart, exactly as
`r2-07` recorded: `wormGeometry.js` has no importer, and the live mesh
is built inside `worm.js` beside the spine solver.

| Property | Live `worm.js` | Unused `wormGeometry.js` |
|---|---|---|
| Length | 63 m (15 ahead, 48 behind) | 42 m mouth to tail |
| Head radius | 1.85 m, mouth scaled per frame | rim 2.44 m, max 2.65 m |
| Rider station | radius pinned to 1.2 m | none; arc 15 m gives radius about 2.33 m, back about 2.08 m over the spine |
| Rings | 59 stations, spacing 0.75 m at head to 2 m at tail | 241 rows, uniform 0.175 m |
| Radial | 24 plus seam duplicate | 28 plus seam duplicate |
| Section | circle | flattened oval, top at about 0.89 of radius |
| Mouth | 5 rings, depth to 3.8 m | 11 profile rows, cap at 4.55 m |
| Teeth | 48 cones, 4 sides, flat faces, duplicated verts | 138 cones, 6 sides, shared verts, smooth normals |
| Normals | analytic per frame, slope term included | area weighted smooth pass, seam pairs welded |
| Baked AO | groove base 0.80, throat floor 0.06, tooth root 0.45 | groove base 0.74, throat floor 0.04, tooth root 0.38 |
| Counts | 2,178 verts, 3,216 tris (whole worm) | 8,276 verts, 14,884 tris |

Attribute semantics agree in name and mostly in meaning, with three
quiet mismatches a swap would trip on:

1. `wormData.x` spineT divides arc by 63 in the live builder and by
   42 in the unused builder. The vertex shader tail fade
   `smoothstep(0.88, 0.99, spineT)` and breathing envelope
   `smoothstep(38.0, 54.0, arc)` are tuned to the 63 m animal.
2. `wormData.w` radius is the unmodulated base radius live, and the
   true section distance including oval flattening, plate modulation
   and jitter in the unused builder. Relief amplitude scales with
   this value, so a swap retunes relief silently.
3. `uv.y` runs -0.25 to 0.75 live (0 at the top of the back, seam at
   the right flank) and 0 to 1 in the unused builder (seam at the
   top). The fragment shader reads angle from `wormData.z` for its
   seamless noise, so both work today. Any future `fract(uv.y)` use
   must pick one convention first.

Uniform rescaling cannot reconcile the two animals. Scaling the
42 m geometry to 63 m long makes the rider section enormous.
Scaling radius so the back at arc 15 m equals 1.2 m needs
maxRadius near 1.47 m, which shrinks the rim to about 1.35 m and
loses the head presence the live profile was tuned for. The profiles
themselves differ, so the fix is a profile decision, and Step 7 is
the wrong step to spend it on.

## Pristine build.js patterns worth copying

From `snowflow-reference/src/character/build.js`, in order of value
for the worm:

1. One `Builder` accumulates every attribute array. One `vert()` call
   pushes position, uv, aux and the skinning data together, so
   attribute rows can never fall out of step. The live worm instead
   fills positions, static attributes and indices in three separate
   loops that must agree on vertex ordering by hand, and
   `_fillStaticAttribs` even allocates tooth scratch as a side
   effect. That hand agreement is the drift surface.
2. Tables in, geometry out. Ring tables and material slot constants
   sit at the top; builder functions stay dumb. The worm equivalent
   is the station table plus `RADIUS_KEYS`, already table shaped in
   `worm.js`. Keep them, move them beside the builder.
3. Normals derived once by one area weighted smooth pass, never
   analytic, with explicit normals only where the surface demands it
   (fur shells there, flat tooth faces here). Area weighting keeps
   cap fans from dragging pole normals sideways.
4. UVs in physical units. Character UVs are metres of surface so
   shader scales stay physical. Worm `uv.x` already follows this:
   one unit per 1.35 m ring pitch, `fract(uv.x)` is plate phase.
   Keep it exactly.
5. `aux` is `(materialId, bakedOcclusion)` and one fragment shader
   shades every slot. Worm slots 0 hide, 1 lip, 2 mouth, 3 teeth
   already match. One mesh, split by vertex program need, never by
   material.
6. Shared seam vertex where UVs allow it. Character rings wrap with
   `(s + 1) % SEG` because metre UVs interpolate cleanly across the
   wrap. The worm needs a duplicated seam column because `uv.y` is
   normalised around the body; the pristine fur band duplicates its
   seam column for the same reason (`c <= cols`, `ci = c % cols`).
   Duplicate plus seam normal welding, as `wormGeometry.js` already
   does, is the correct local adaptation.
7. Upload contract in `finishSkinned`: VertexData for position,
   normal, uv, indices; `setVerticesData` for custom attributes with
   explicit stride; then `alwaysSelectAsActiveMesh`,
   `isPickable = false`, `freezeWorldMatrix`,
   `doNotSyncBoundingInfo`, and triangle plus vertex counts in
   `mesh.metadata`. The worm mesh is placed in world space by the
   CPU, so the identity quartet applies unchanged.
8. Build time code allocates freely and runs once. Per frame code
   allocates nothing and rewrites preallocated buffers. The live
   worm already honours the second half. The builder extraction
   must honour the first half and stay out of `update`.

One pattern to leave behind: bone indices and weights. The worm
analogue is `wormData` plus a station index per vertex. That index
is CPU side data only and never uploads.

## Step 7 design: body tube only

### Geometry spec, frozen for this step

- Stations: the live 59 ring distances, d from +15 to -48, spacing
  0.75 m ahead of the rider, 0.9 m to -18, 1.4 m to -32, 2 m to the
  tail. Radius from live `RADIUS_KEYS`, rider ring pinned to 1.2 m.
- Radial: 24 segments plus one duplicated seam column, 25 verts per
  ring, seam at the right flank to match live `uv.y` and angle
  conventions. Section stays circular for this step. The oval
  section from `wormGeometry.js` is a later visual slice because it
  moves the back height by the 0.89 factor and rider contact must be
  re-proven after it.
- Caps: one tail cap centre 0.25 m past the last ring, slot 0. One
  head cap centre recessed 0.6 m behind the lip ring, slot 2, dark
  baked AO 0.10. The head cap closes the silhouette and reads as
  mouth shadow at ride distance. Funnel and teeth replace it in a
  later slice, same slot, same material.
- Slots: first two rings slot 1 lip, remaining rings slot 0 hide,
  head cap slot 2. No slot 3 vertices exist yet; the fragment branch
  simply never runs.
- Counts: 59 x 25 + 2 = 1,477 verts. Triangles: 58 x 24 x 2 body
  quads plus 48 cap fan triangles = 2,832. Both numbers go in
  `mesh.metadata` and in the gate report.
- Attributes per vertex, pushed in one `vert()` call:
  `position` local template offset, `uv` as `(arc / 1.35,
  j / 24 - 0.25)`, `aux` as `(slot, bakedAO)` with live groove and
  topness AO values, `wormData` as `(arc / 63, arc, PI / 2 - a,
  baseRadius)`. Plus CPU only `stationIndex` (Uint16) and the local
  offset itself, which is the template position.
- Normals: template normals from the area weighted pass over the
  straight tube, seam pairs welded, stored CPU side. Per frame the
  normal rotates by the spine frame. This drops the live analytic
  slope term; the smooth pass bakes the same slope information from
  the radius profile, so shading should hold. The screenshot gate
  judges this claim, and the analytic path stays one revert away.

### Builder placement

One new pure function, proposed for `src/worm/wormGeometry.js` since
that file already imports nothing and loads in plain node:

```js
buildWormBodyGeometry() -> {
  positions, normals, uvs, indices, aux, wormData,
  stationIndex, stations: [{ d, arc, baseRadius }],
  vertexCount, triangleCount
}
```

`worm.js` keeps the spine solver, history, frames, material and
uniform push. Its constructor uploads the builder output, and
`update` rewrites world positions with one generic loop:

```js
world = spine[station] + right * local.x + up * local.y
      + forward * local.z
```

Ring radius modulation (banding, peristaltic pulse, mouth scale)
applies as a per station scale on local x and y, with the rider
station scale pinned so radius stays 1.2 m. Head cap and tail cap
carry local z offsets and scale with their station. This generic
loop later absorbs mouth and teeth vertices unchanged, because they
are template offsets on the head station. That is the payoff: one
rewrite path for the whole animal, proven on the body first.

The old `buildWormGeometry` export stays parked and unimported
during Step 7. Deleting it is a separate cleanup commit after the
body gate passes, so Step 7 never mixes removal with addition.

### Slices, each with a gate

Slice 7a, builder plus node proof, no scene change. Land
`buildWormBodyGeometry` and a node check script run by hand:
counts equal 1,477 and 2,832, every attribute finite, max index
1,476, normals unit length within 1e-4, seam pair positions equal,
rider station radius exactly 1.2, `uv.x` at the tail equals
63 / 1.35. Gate: script output pasted in the report. No screenshot
needed, nothing renders yet.

Slice 7b, tube in scene, beauty pass only. Wire the mesh with the
identity quartet, rendering group 1, `backFaceCulling = false`,
material attributes `position, normal, uv, aux, wormData`, uniforms
and samplers exactly as the live material lists them today including
`wormTime`. Spine update runs in the slot after `figure.sync` and
before `wake.update`, per `r5-07`. No shadow casting, no prepass
yet. Vertex relief and breathing stay in the shader only if they
already compile in the green base; otherwise zero the lift term for
this slice and restore it as its own slice. Gate: real player POV
screenshots, rear three quarter and side, worm visible beside and
under the rider, head cap dark, tail tapering into sand, console
clean, lean and carve finite. Title backdrop shot included, since
the black scene lived there.

Slice 7c, shadow casting. `registerShadowCaster(2)`, vertex
`wormDepth`, fragment `terrainDepth`, attributes `position` only.
Gate: cast shadow on dunes in screenshot, no acne at bias 0.02.
Tune bias before touching anything else.

Slice 7d, prepass. `registerPrepass(depthPass)`, vertex
`wormPrepass`, fragment `prepass`, `vMask 0`. Gate: screenshot with
post on. A black frame appearing here and only here convicts the
prepass slice while 7a to 7c stand proven.

Out of Step 7, named so nobody smuggles them in: mouth funnel,
teeth, oval section, deeper baked AO values from
`wormGeometry.js`, radial count change, spell light consumer
registration, second mesh, new shader includes, deleting the parked
builder. Each is a fine later slice with its own screenshot.

### Rollback

Every slice rolls back by hiding the mesh through the existing
`setVisible` toggle or removing the single `worm.update` line.
Geometry code is additive and unimported until 7b wires it, so a
failed gate never endangers the green base scene from Step 1.

## Risks stated plainly

- Smooth template normals versus live analytic normals is the one
  shading change hiding inside this refactor. Groove banding in the
  fragment shader carries fine relief either way. If the 7b
  screenshot shows washed ring shading, restore the analytic slope
  term in the rewrite loop and keep the builder.
- The head cap is a placeholder and will read as a dark disc in a
  close side view. Acceptable for one step, named in the gate
  report, replaced by the funnel slice.
- Per frame CPU cost: 1,477 verts through one generic loop, below
  the live 2,178 vert path and far below the 8,276 vert parked
  builder. No allocation in `update`; station scales live in a
  preallocated Float32Array.
- Depth and prepass draw the undisplaced tube while the beauty pass
  may displace by relief and breathing, about 4 cm typical at the
  head ring per `r2-07`. Accepted mismatch, revisit only if a
  screenshot shows shadow edge crawl.

## Summary

- Canonical animal: live `worm.js` dimensions, 63 m, rider radius
  1.2 m. Canonical builder shape: pristine `build.js` discipline,
  one Builder, one `vert()` call, tables, smooth normals, physical
  UVs, identity quartet upload.
- Step 7 ships the body tube only: 59 stations, 24 radial plus seam,
  two caps, 1,477 verts, 2,832 tris, slots 0, 1 and 2.
- Four slices, node proof then beauty then shadow then prepass,
  screenshot gate after each rendering slice, rollback by one toggle
  or one line.
- Mouth, teeth, oval section and AO deepening follow as separate
  slices on the same generic rewrite loop this step proves.
