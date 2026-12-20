# R5X-C02 Mouth and Teeth: Geometry Plan

Dept C, Worm Division, employee C2. Design note only. No source files
changed. Implementation routes through the worm owners (geometry tables:
employee 6, live animation: employee 7) and the CEO for any preset wiring
in main.js. Sources read: `src/worm/worm.js`, `src/worm/wormGeometry.js`,
`src/shaders/worm.fragment.wgsl`, `docs/company/r5-06-worm-geometry.md`,
`docs/company/r2-06-worm-skin.md`, `docs/company/r2-07-worm-body.md`.
Counts below were computed from the tables in code on Dec 20, 2026.

## Where the mouth stands today

Two mouths exist and only one ships.

Live mouth, in `worm.js`, built into the animated tube:

- 59 body rings at RADIAL 24, lip radius 1.85 m at the head station,
  scaled per frame by `mouthScale = 0.8 + 0.35 * mouth01`.
- Throat: 5 rings folding straight back from the lip plane, depths
  0, 0.8, 1.7, 2.7, 3.8 m, radius scales 1, 0.86, 0.64, 0.38, 0.10,
  plus a floor centre at 4.4 m. There is no rolled lip. The funnel
  starts at the lip plane and only narrows, so the silhouette from the
  side is a plain tube end.
- Teeth: 3 rows, counts 20, 16, 12, total 48. Four sided cones with
  duplicated vertices, 12 verts and 4 triangles per tooth, flat faces.
  Lengths 0.85, 0.65, 0.45 m. Every row shares one axis recipe, inward
  0.78 plus toward the throat 0.62, about 38 degrees back from radial.
- Baked occlusion: throat rows 0.72 down to 0.19, floor 0.06, tooth
  root 0.45, tip 0.95. The fragment shader keys tooth tipness on
  `smoothstep(0.45, 0.95, ao)`, so the root and tip values are a shader
  contract. Keep them.

Builder mouth, in `wormGeometry.js`, currently imported by nothing:

- 11 profile rows: a rolled lip swelling to 1.03 of rim radius and
  rolling 0.62 m forward of the rim plane, then a funnel down to
  0.15 of rim radius at 3.95 m deep, cap centre at 4.55 m.
- Teeth: 5 concentric rings, counts 38, 34, 28, 22, 16, total 138.
  Six sided cones, shared base ring plus tip, 7 verts and 6 triangles
  per tooth, smooth area weighted normals. Front ring tilts forward
  toward the viewer, deeper rings tilt back, so the mouth reads as a
  one way funnel. Deterministic hash jitter on angle, length, tilt.
- Scale mismatch blocks a wholesale swap: builder length 42 m, rim
  radius 2.44 m; live worm length 63 m, lip radius 1.85 m, rider back
  radius 1.2 m. The proportions transfer. The absolute metres scale by
  k = 1.85 / 2.44 = 0.76.

Player POV reality check: the rider stands 15 m behind the lip and the
mouth faces away. Teeth show during breach arcs, hard carves, and any
title or hero framing. The lip silhouette shows every frame. Budget
follows that order: lip first, front tooth ring second, deep rings last.

## Plan: one mesh, builder proportions, live scale

Keep the current architecture. One mesh, one draw, world space positions
rewritten per frame, material slots in aux.x (1 lip, 2 throat, 3 teeth),
`backFaceCulling = false`, uv and wormData contract unchanged
(uv.x = -depth / 1.35, uv.y = angle / 2pi - 0.25, wormData spineT 0,
arc = -z, angle = pi/2 - a, radius in metres). Zero shader changes.

### Lip and funnel profile

Eleven rows at RADIAL 24, radius as a fraction of lipR, z in metres from
the rim plane, positive forward. Values are the builder profile scaled
by k = 0.76, occlusion from the round 2 deepened set.

| Row | Radius frac | z (m) | Slot | AO |
|-----|-------------|-------|------|----|
| 0 join | 1.00 | 0.00 | lip | 0.95 |
| 1 swell | 1.03 | +0.17 | lip | 0.98 |
| 2 crest | 1.01 | +0.36 | lip | 1.00 |
| 3 inner roll | 0.94 | +0.47 | lip | 0.92 |
| 4 funnel mouth | 0.85 | +0.36 | throat | 0.62 |
| 5 | 0.76 | +0.08 | throat | 0.44 |
| 6 | 0.66 | -0.42 | throat | 0.32 |
| 7 | 0.54 | -1.02 | throat | 0.23 |
| 8 | 0.41 | -1.71 | throat | 0.16 |
| 9 | 0.28 | -2.39 | throat | 0.11 |
| 10 | 0.15 | -3.00 | throat | 0.07 |
| cap | 0.00 | -3.45 | throat | 0.04 |

Notes for the owner:

- Row 0 duplicates body ring 0 on purpose. Positions match, normals
  differ, and the roll needs its own normal direction. The 25 extra
  verts buy a clean lip highlight.
- Winding stays reversed against the body, same as the current funnel,
  so visible faces point toward the axis and out of the mouth.
- Normals come from the profile slope per row, precomputed once:
  normal = normalize(-radial * cos(slope) + tangent * sin(slope)),
  where slope is the profile derivative at that row. This replaces the
  current fixed -0.85 radial plus 0.5 tangent blend, which over lights
  the deep funnel.
- Body rings 0 and 1 already carry slot 1. Keep that. The hide to lip
  transition then sits 0.75 m behind the rim, hidden under the roll.

### Teeth rings

Five rings, counts scaled to live circumference so tooth spacing stays
near 0.40 m at the seat, matching builder density. Seat radius is a
fraction of lipR. Tilt leans the tip forward when positive, down the
throat when negative, axis recipe from the builder: radial component
0.85, tangent component tilt, normalised.

| Ring | z (m) | Seat frac | Count | Length (m) | Tilt |
|------|-------|-----------|-------|------------|------|
| A front | +0.27 | 0.88 | 30 | 0.65 | +0.30 |
| B | -0.27 | 0.70 | 26 | 0.61 | -0.15 |
| C | -0.95 | 0.55 | 22 | 0.53 | -0.35 |
| D | -1.63 | 0.42 | 17 | 0.44 | -0.45 |
| E deep | -2.28 | 0.30 | 12 | 0.34 | -0.50 |

Total 107 teeth. Six sides per tooth, shared base ring plus tip,
7 verts and 6 triangles per tooth, smooth normals. Base radius from
spacing: `2 * pi * seatR / count * 0.34`, which gives 0.12 m at ring A,
close to the current 0.13 m. Root centre pushed into the funnel wall by
0.9 * baseR so roots stay buried when the head bends. Alternate rings
stagger half a tooth. Deterministic hash jitter, same seeds family as
the builder: angle plus or minus 0.02 rad, length 0.85 to 1.15,
tilt plus or minus 0.06.

Tip clearance check at mouth01 mid range, lipR about 1.94 m: ring A tips
sit about 1.09 m from the axis, leaving a 2.2 m clear opening framed by
forward leaning fangs. Ring E tips sit about 0.29 m from the axis,
leaving a 0.58 m dark hole at the back. The throat stays open at every
mouth01 value because tooth length scale and lip radius scale share the
same 0.8 + 0.35 * mouth01 factor.

Smooth six sided cones over flat four sided cones is a deliberate trade.
Silhouette carries teeth at gameplay distance, and shared verts cut the
per frame write and upload by more than half against duplicated flat
verts (749 verts against 1926 for the same 107 teeth at six sides).
Enamel shading already comes from the occlusion ramp and grain in the
fragment shader.

### Animation hooks, all scalar, all existing state

- `mouth01` keeps driving lip radius and tooth length through the
  current scale factors. Depth scale `0.85 + 0.3 * mouth01` applies to
  negative z rows and tooth seat z. Forward lip rows scale z by
  `0.7 + 0.45 * mouth01`, so the roll pushes out as the mouth opens.
- Breach flare: lip rows 0 to 3 gain radial factor
  `1 + 0.05 * breachLift * rowWeight`, rowWeight 1 at the crest fading
  to 0 at row 4. Ring A tilt gains `+0.18 * breachLift`, fangs splay
  at breach peak. `breachLift` already exists in update.
- The mouth stays rigid in the ring 0 head frame. Funnel depth is
  3.45 m against a head bend radius far larger than that, so rigid
  placement holds. Revisit only if screenshots show wall clipping in
  hard carves.

### Precompute, then transform

Build two static local tables in the constructor. Per mouth or tooth
vertex store: right coefficient, up coefficient (cos and sin of its
angle, folded with radius fraction or tooth frame offsets), z, and the
same three coefficients for its normal. Per frame each vertex is one
frame transform:

```
pos = centre + (right * cx + up * cy) * lipR * flare + tangent * z * zScale
```

Trig per frame drops to zero for the mouth. Current code runs sin and
cos for 125 throat verts and 48 teeth every frame, plus cross products
per tooth face. The new path is multiply and add over 1025 verts with
one normalise each. No per frame allocation, same rule as the rest of
update. Nonuniform radial and depth scale skew normals slightly;
renormalising after the transform keeps the error invisible at this
scale, and the baked occlusion does the heavy lifting in the funnel.

## Counts

Live today, computed from code: 59 rings, RADIAL 24.

| Part | Verts | Triangles |
|------|-------|-----------|
| Body tube | 1475 | 2784 |
| Throat 5 rings plus floor | 126 | 216 |
| Tail cap | 1 | 24 |
| Teeth 48, flat duplicated | 576 | 192 |
| Total | 2178 | 3216 |

Proposed Medium: body unchanged, 11 row profile, 107 teeth.

| Part | Verts | Triangles |
|------|-------|-----------|
| Body tube | 1475 | 2784 |
| Lip and funnel 11 rings plus cap | 276 | 504 |
| Tail cap | 1 | 24 |
| Teeth 107, six sided shared | 749 | 642 |
| Total | 2501 | 3954 |

Delta: plus 323 verts (+15 percent), plus 738 triangles (+23 percent),
all of it inside the mouth. Mouth and teeth together: 1025 verts,
1146 triangles, 29 percent of worm triangles.

Quality tiers, chosen once in the constructor from the boot preset.
Preset switching mid session would need a mesh rebuild, so tiers apply
at boot, same as the stored quality choice. CEO confirms the worm is
constructed after the preset is applied.

- Low: current geometry, 2178 verts, 3216 triangles. Zero risk fallback.
- Medium: table above, 2501 verts, 3954 triangles. Default.
- High: builder counts 38, 34, 28, 22, 16 (138 teeth), two extra funnel
  rows between rows 7 and 9. About 2768 verts, 4236 triangles. Flat
  duplicated tooth verts stay out even here; the upload cost triples
  for a facet look the shader grain already suggests.

## Perf

Honest estimates. The VM has no WebGPU adapter, so frame cost numbers
wait for Anthony desktop Chrome. Sizes below are exact arithmetic.

- Upload: positions plus normals rewrite every frame.
  Current 2178 * 24 bytes = 51.0 KiB per frame, 3.0 MiB/s at 60 fps.
  Proposed 2501 * 24 bytes = 58.6 KiB per frame, 3.4 MiB/s at 60 fps.
  Small against terrain and deformation traffic.
- CPU write: 1025 mouth and tooth verts of multiply-add plus normalise,
  zero trig, zero allocation. Budget target under 0.05 ms in update.
  Measure with the F2 debug panel frame time before and after, same
  scene, same speed. Claim nothing until measured.
- GPU vertex: 3954 triangles in the main pass. Shadow casters replay
  the mesh into up to 2 cascades and the depth prepass replays it once
  more when registered, so worst case about 4 draws of 3954 triangles.
  Still trivial beside the terrain grid.
- GPU fragment: mouth screen area is small from rider POV and grows
  during breach. `backFaceCulling = false` rasterises funnel back
  faces too, so overlapping funnel walls shade twice. Splitting the
  mouth into a second mesh with culling on would save that overdraw
  and cost a second draw plus second shadow and prepass registration.
  Keep one mesh until a profile shows the mouth in the top costs.
- Static memory: uv, aux, wormData, indices about 130 KiB at Medium.
  Negligible.

## Risks and open checks

- Seam: mouth rows carry the duplicated seam vertex at angle 0 and 2pi,
  same as the body. Precomputed normals make both copies identical by
  construction, so no weld pass is needed on the live path.
- Tooth roots against funnel wall during breach flare: flare moves lip
  rows only, tooth seats stay on the unflared funnel. Ring A seats at
  z +0.27 near row 4, which carries rowWeight 0. Check the screenshot
  gate for root gaps at breach peak.
- Spice glow keys on occlusion in the fragment shader
  (`depthGlow = clamp(1 - ao * 2.4)`). Deeper occlusion values widen
  the glowing zone up the funnel. That reads as more spice light,
  probably welcome, and the gate screenshots decide.
- Head frame roll: teeth and funnel inherit ring 0 roll, capped by the
  existing roll weight. No new coupling.

## Acceptance tests for the implementing owner

1. Node count script prints verts and triangles per tier and matches
   this note. All positions finite. Ring E tip radius above 0.2 m and
   ring A tip radius below 0.65 * lipR at mouth01 0.62 and 1.0.
2. `node --check` on touched files, `npm run build` passes.
3. Screenshot gates in Anthony Chrome, player POV: riding straight
   (lip silhouette over the head), breach peak front three quarter
   (roll, ring A splay, funnel darkness, glow), hard carve (mouth
   against dune, root burial). View each PNG, list bugs seen, fix,
   re-shoot. Title and fallback shots alone never pass this feature.
4. F2 panel frame time before and after at Medium, same run. Report
   the delta plainly, including zero if that is the truth.
5. Em dash grep over touched files and UI text: zero hits.

## Build order

1. Occlusion values only, current geometry. One small edit, screenshot.
2. Profile table and precomputed transform, teeth unchanged. Screenshot
   the lip silhouette.
3. Five tooth rings with jitter and stagger. Screenshot breach.
4. Breach flare and ring A splay. Screenshot breach peak.
5. Quality tiers in the constructor, Low kept as the old tables.

Each step ships behind its own gate. Step 1 alone is worth taking even
if the rest waits behind the palette work.
