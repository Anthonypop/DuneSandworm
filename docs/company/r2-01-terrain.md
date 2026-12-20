# R2 Employee 1: Terrain Architect

Mission: slip-face geometry shading, sharper crest lines, mesa strata feel.

## What changed

All shaping bakes into the height texture at load. Per-frame cost stays at
zero added fetches and zero added passes, so Medium preset cost is
unchanged by construction. The aux bake differentiates the same height
texture, so every new form shades through the existing normals, and
heightAt reads the same bake back on the CPU. Drawn surface and grounding
stay in agreement by the existing structure.

### src/shaders/heightBake.fragment.wgsl

- Dune profile rebuilt. Crest moves to 76 percent of the 205 m wavelength.
  Windward exponent rises from 1.55 to 1.9, so the windward side steepens
  harder into the crest. The lee side becomes a true slip face: one planar
  sheet at a constant 0.59 slope, about 31 degrees, over the upper 72
  percent of a 49 m run, then a quadratic apron easing to zero slope at
  the foot. The old curved lee shaded as a smooth hill. The planar sheet
  shades as one flat tone against the windward gradient, and the crest
  reads as a hard tone break. Profile mean stays near 0.36, so the height
  offset and overall relief hold steady.
- Avalanche tongues groove the slip face. Noise stretched 12x along the
  wind, streaks about 7 m wide running down the fall line, 0.22 m peak
  depth, masked to the planar sheet and fading over the apron.
- Crest scallop breaks crest height at a 22 m scale, 0.40 m peak, gated
  tight to the crest by the profile value. Crest lines gain a hand cut
  edge from saddle and side views.
- Mesa flanks gain strata benches. The normalised mesa form blends 45
  percent toward a terraced copy of itself, 3 to 5 bands per mesa, gated
  to the flank so the flat top and the foot hold their shape. Slope
  alternates flat bench and steep riser. The sand shader already gates
  rock exposure by slope, so risers shade as bare rock and benches hold
  sand with no extra channel. Riser slope caps near 1.7x the smooth flank.

### src/shaders/lib/ridge.wgsl

- Far horizon strata now shade. The terrace derivative rides into the
  analytic gradient as a bounded scale factor, so benches flatten their
  normals toward the sky and risers steepen away from it. Bands read as
  alternating light and dark layers on the face itself. Before this pass
  the terracing shaped only the silhouette.
- Two band scales: six coarse benches at 38 percent blend, eighteen fine
  strata at 14 percent blend over them. Slope scale factors stay inside
  0.62 to 2.04 coarse and 0.86 to 1.27 fine.
- Crest shaping curve steepens near the top, raw times 0.55 plus 0.45
  raw, for a crisper far crest line. Peak ceiling bound rechecked: shaped
  field stays under 0.92, times the 0.55 desert scale gives about 0.51 of
  amp, inside the 0.56 early-out bound. Ridge API and march unchanged.
  Added cost is a few ALU ops inside the existing horizon march.

### src/terrain/heightfield.js

- Documentation only. Header and maxSlope notes updated to the new slip
  face geometry: 49 m run, planar 0.59 slope, crest rounding near 10 cm in
  the 1 m CPU mirror. Every export and method signature stays identical.

## Files touched

- src/shaders/heightBake.fragment.wgsl
- src/shaders/lib/ridge.wgsl
- src/terrain/heightfield.js (comments only)
- docs/company/r2-01-terrain.md (this report)

## Checks run

- node --check src/terrain/heightfield.js: pass.
- npm run build: pass, exit 0, built in 27.79 s. Chunk size warning only,
  pre-existing. WGSL ships as bundled strings, so the build proves module
  wiring and leaves shader compile to runtime.
- Profile maths verified in a scratch script: windward slope reaches 0.28
  at the crest approach, planar lee holds 0.591 across the sheet, apron
  eases to zero at the foot, profile mean 0.363 against the 0.36 offset.
- Grep over owned files: zero em dashes, zero banned phrasing.
- Visual QA: the VM has no WebGPU adapter, so ride POV screenshots still
  need Anthony desktop Chrome. No visual pass is claimed here.

## What Anthony should see in desktop Chrome

- Ride across a big crest and look back: the slip face reads as one flat
  shaded sheet with a hard light break along the crest line, plus faint
  streak grooves running down the face.
- Crest lines from the side show small height scallops along their length.
- Mesas show stepped flanks: pale sand benches alternating with darker
  rock risers, 3 to 5 steps per mesa.
- Far horizon mesas and dune seas show layered strata banding on their
  faces, coarse benches with finer lines over them.
- Ride feel holds: crest to trough height, wavelength and spawn calm disc
  are unchanged. Climbing a slip face head-on meets a sustained 31 degree
  sheet where the old face eased off near the top.

## Risks

- Sustained planar slope makes head-on slip face climbs harder than the
  old curved face, which peaked steeper at the lip and eased below. Peak
  slope drops from about 0.74 to 0.59 before the long roll share. Saddles
  and windward approaches stay the easy lines, matching real dune travel.
- Mesa risers reach roughly 1.7x smooth flank slope in narrow bands.
  Worst case patches sit near slope 1.1 for a metre or two. The worm
  crosses them as a bump. Watch for any visible texel stepping on risers
  at close range; band width stays several texels by design.
- Bake load gains two gated noise evaluations in the dune layer. Both sit
  behind masks, and the bake runs once. Load time change should stay
  small; flag it if the boot bar lingers on the height stage.
- Crest scallop plus the 1 m CPU mirror rounds the exact crest peak by
  roughly 10 cm against the drawn surface. Inside the worm body radius.

## Requests for CEO

- Employee 2 or 3 could add a slip-face tone cue in the sand fragment
  path keyed off aux slope and wind alignment. Geometry now gives a clean
  planar normal to key from. Optional; the tone break already reads.
- Aux bake central difference at 0.5 m sets crest normal sharpness. A
  one-sided or narrower stencil would sharpen the crest tone break
  further. That file sits outside my ownership this round.
- Screenshot gate: one side view of a crest line and one mesa flank shot
  from Anthony desktop Chrome would close visual acceptance for this pass.
