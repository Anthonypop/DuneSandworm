# R5X D02 Mesas and Rocks: palette and shape plan

Dept D, World and Art. Proposal only. No source file edited.
Owners for any change: Employee 1 for mesa form in
`src/shaders/heightBake.fragment.wgsl`, Employee 2 for rock colour in
`src/shaders/snow.fragment.wgsl`, Employee 22 for prop rocks in
`src/game/props.js`, CEO for wiring and gates.

Sources read: `COMPANY.md`, `01-terrain.md`, `r2-01-terrain.md`,
`22-props.md`, `r2-22-props.md`, `r5-01-terrain.md`,
`r5-22-props.md`, current `heightBake.fragment.wgsl`,
`snow.fragment.wgsl` rock block, and `src/game/props.js`.

## Art read

Mesas are the landmarks. Rocks are the scale cue. Sand stays the
bright field, rock stays the dark warm mass, spice orange stays
reserved for spice and marker bands. One geology across all three
scales: flat cap, horizontal strata, steep riser, sand bench, talus
foot. A player should read the same stone in a 3 m prop rock, a
15 m mesa, and the far horizon ridge.

## Current anchors

- Sand base albedo: `vec3f(0.62, 0.44, 0.24)`. Loose pale sand:
  `vec3f(0.72, 0.54, 0.32)`. Spice tint sits near
  `vec3f(0.66, 0.32, 0.10)`.
- Terrain rock today: one noise mix from `vec3f(0.10, 0.07, 0.05)`
  to `vec3f(0.22, 0.15, 0.10)`, gated by rock mask and slope
  through `rockExposed`, roughness 0.92, subsurface and glints
  already suppressed on rock. Good bones. The gap is strata colour:
  geometry benches exist, colour bands do not yet.
- Mesa form today: one candidate per 300 m cell, about 30 percent
  kept, roughly four inside the play disc. Half length 45 to 90 m
  along the wind, half width 18 to 34 m across it, nominal height
  5 to 12 m scaled by width and burial. Flat top, ridged rim break,
  3 to 5 terraced flank bands at 0.45 blend. Burial runs from full
  height on gravel to about half height in deep sand.
- Prop rocks today: 48 of the 120 prop pool, three source variants,
  each three flattened polyhedron layers with offsets, layer tints
  from cool dark base to warm cap, baked sky shading in vertex
  colours, emissive flat materials because the scene has no stock
  lights. Materials: dark `0.17, 0.13, 0.11`, brown
  `0.40, 0.25, 0.15`, warm grey `0.31, 0.28, 0.25`. Largest rock
  reads about 3.4 m across. Corridor, slope rejection, sink lift,
  and recycling already work. Keep all of that.

## Palette plan

Rules first, values second:

1. Warm only. Every rock colour keeps red above green above blue,
   with a clear gap. Grey rock means warm grey. Cool blue grey
   belongs to the old snow scene and stays out.
2. Value does the work. Rock luminance sits at one quarter to one
   half of sand luminance on risers, so mesas read at 300 m plus
   through dust haze. Benches and caps sit near sand value, so the
   silhouette carries a light top edge against the sky.
3. Saturation stays below spice. Rust bands may approach spice hue
   at half its saturation. Full spice orange on rock would steal
   the collect signal.
4. Strata bands step in value first, hue second. A band change
   should survive fog, tonemapping, and a small screen.

### Terrain mesa strata, proposed albedo values

| Role | Proposed RGB | Job |
| --- | --- | --- |
| Caprock rim | 0.16, 0.10, 0.07 | Darkest band, hard rim line under the flat top |
| Upper rust band | 0.34, 0.20, 0.12 | Warm mid band, first strata read on the flank |
| Mid sandstone band | 0.44, 0.29, 0.17 | Lighter band, alternates with rust |
| Lower shadow band | 0.22, 0.14, 0.09 | Dark band above the talus, grounds the mass |
| Sand bench | 0.58, 0.40, 0.24 | Near sand value, sand resting on the ledge |
| Talus apron | 0.45, 0.30, 0.18 | Broken stone mixed with sand at the foot |
| Dusty cap top | 0.55, 0.40, 0.25 | Flat top with wind blown sand dusting |

How to apply, smallest version for Employee 2:

- Keep the current `rockExposed` gate. Risers get rock colour,
  benches keep sand through the slope gate, exactly as the form
  already intends.
- Inside the rock block, pick the band from world height: band
  height 2.2 to 3.0 m, phase warped by low frequency noise at
  about 0.6 m amplitude so bands wobble with the rim break and
  stay clear of perfect contour rings.
- Alternate rust and sandstone by band index, darken the lowest
  visible band toward the shadow tone, and force the topmost band
  under a flat cap toward caprock. A thin seam line at each band
  boundary, darkened by about 25 percent over 0.15 m, sells the
  layer edge. Fade seam and fine band contrast with distance
  footprint so far mesas hold coarse bands only.
- Flat cap tops get the dusty cap tone blended by up facing
  normal inside the rock mask. The rim edge then reads dark
  against pale top, a strong landmark cue from the saddle view.
- Roughness stays 0.92. Subsurface, glints, and spice flecks stay
  suppressed on rock, as they already are.

Expected read: pale dusty top, dark caprock line, alternating rust
and sandstone risers, pale sand benches between them, talus tone
melting into the dune foot. Sand laps against the foot because the
mask and slope gate already feather there.

### Prop rock palette, proposed emissive values

Prop materials are emissive and unlit, so their numbers live in a
different space from terrain albedo. Copying terrain values across
would land too dark. Judge these from the ride POV screenshot and
tune in small steps.

| Variant | Proposed RGB | Share of 48 | Read |
| --- | --- | --- | --- |
| Dark basalt brown | 0.20, 0.14, 0.10 | about 40 percent | Near black warm mass, strongest silhouette |
| Rust strata brown | 0.42, 0.26, 0.15 | about 35 percent | Matches mesa rust band family |
| Warm sandstone grey | 0.38, 0.31, 0.24 | about 25 percent | Pale weathered stone, lifts shadow side scenes |

Keep the baked layer tints and sky shading. Two small tweaks:

- Warm the base layer tint from `0.70, 0.66, 0.68` toward
  `0.72, 0.64, 0.58`, so shaded bases stay warm in shadow.
- Cap tint stays the brightest term. A sun bleached cap on every
  rock ties props to mesa caps at a glance.

Marker stones stay paler than every rock, and their spice band
stays the only saturated orange at prop scale.

### Far horizon

Ridge strata already shade through the terrace derivative. Ask the
sky owner to check ridge rock tone against the mesa table once the
terrain bands land, with haze doing the distance work. Far mesas
should read as the same stone, paler and lower contrast, with
coarse bands only.

## Shape plan

### Mesas

Keep the current field and counts. Shape polish inside it:

- Three size tiers from the existing random draw. Landmark mesas:
  half length 70 to 90 m, height near the top of the range, rare.
  Shoulder mesas: the current middle range, the common read.
  Buried caps: deep erg burial leaves a flat top and one dark rim
  band poking through the dune, a quiet navigation cue.
- Plateau share: flat top covers roughly 35 to 55 percent of the
  footprint length. A wider top reads as a table. A narrower top
  reads as a ridge. The table is the landmark.
- Planform stays elongated along the wind, length about 2.2 to
  2.8 times width, with one blunt end and one tapered end. The
  ridged rim break already breaks the ellipse. One saddle notch
  per landmark mesa gives the eye a entry point and breaks the
  contour ring read.
- Flank rhythm: 3 to 5 benches, bench depth uneven, riser slope
  capped near the current 1.7 times smooth flank. Bands stay
  several texels wide at the 0.5 m bake spacing, so close views
  hold clean edges.
- Talus foot: a low apron skirt at the base, slope easing into
  the dune, talus tone in colour. The apron hides the mask edge
  and gives the worm a readable ramp line around the mass.
- Wind tail: a faint sand ramp on the lee side, sand colour,
  showing wind direction the same way dune slip faces do.
- Grounding guard: every form change goes through the height
  bake, so `heightAt` and the drawn surface stay in agreement.
  No analytic height in the vertex stage.

### Prop rocks

Three variants today share one recipe, three stacked layers. Same
recipe at three sizes risks a repeated stamp read. Vary the recipe
per variant, same pool, same draw count:

- Variant A, slab stack: keep the three layer mesa miniature.
  Wide, flat cap, clear ledges. The hero rock.
- Variant B, wedge: one main mass with a single seam line and a
  chipped shoulder. Taller than wide, leaning read through mass
  placement while strata stay level.
- Variant C, cluster: two offset masses sharing a base, one at
  about 60 percent scale. Reads as fallen blocks at a mesa foot.

Silhouette rules for all three:

- Flat or gently domed cap, steep sides, one undercut shadow line
  under the cap ledge. Rounded boulders belong to a river scene.
  Desert stone here breaks in slabs.
- Strata stay near horizontal in world space. Current random tilt
  reaches about 0.25 rad each way, which tips the layers visibly.
  Cap tilt near 0.10 rad for large rocks and 0.16 rad for small
  ones, yaw stays free.
- Scale spread: many small, few large. Keep the current range,
  bias the draw toward the small end, and cap height growth so
  wide rocks stay slab like. Largest rock stays near 3.4 m, well
  under worm scale, so the worm still owns the scene.
- Base sink stays. A buried foot with a sand lip reads placed by
  geology. A floating rim reads placed by code.

### Placement and composition

Current rules hold: 8 m corridor half width, slope rejection,
15 m minimum distance, recycle annulus ahead. Composition polish
inside those rules:

- Cluster bias: group rocks in loose sets of three to five with
  falling scale, spaced 4 to 10 m apart, with open sand between
  clusters. Uniform sprinkle reads as noise at speed. Clusters
  read as places.
- Density follows ground type in spirit: more rock on gravel and
  near mesa feet, sparse in deep erg. The props system samples
  `heightAt` only and holds no rock mask access, so true mask
  driven density waits for a terrain API addition. Park it. The
  cluster change alone lifts the read.
- Keep rocks out of the spice collect line and clear of marker
  sight lines. Landmarks first, decoration second.

## Build order, one gated step at a time

1. Terrain strata colour only. Values and band pick inside the
   existing rock block. Gate: mesa flank POV plus cap rim against
   sky, near and far. Owner Employee 2.
2. Prop palette and tilt cap. Values only plus the tilt range.
   Gate: rocks at about 15 m, 50 m, and 150 m in one ride POV,
   spice patch in frame for orange separation. Owner Employee 22.
3. Prop shape variants B and C. Gate: same POV set, check the
   three silhouettes read apart at 50 m. Owner Employee 22.
4. Mesa tier and notch polish in the bake, only if step 1 shows
   the form needs it. Gate: landmark mesa from a dune crest, worm
   crossing its talus foot. Owner Employee 1.
5. Far ridge tone match. Gate: horizon shot with a near mesa and
   far mesas in one frame. Owner Employee 4 with Employee 2.

Each step lands alone with its screenshot gate, per the round 5
rule. Colour before form, because the benches already exist and
colour is the missing read.

## Acceptance checklist

- Mesa flank shows alternating rust and sandstone risers with pale
  sand benches, bands wobbling, zero perfect contour rings.
- Cap reads pale and dusty on top with a dark rim line under it.
- Rock shadow side stays warm brown, zero blue grey anywhere.
- Prop rocks read as slab stone with level strata at 50 m, caps
  brightest, bases buried with a sand lip.
- Spice orange still pops first in any frame holding spice, rock,
  and a marker band together.
- Far mesas match near mesa stone through haze, coarse bands only.
- Medium preset cost unchanged: band maths is a few ALU ops inside
  the existing rock branch, props keep ten source meshes and zero
  per frame allocation.

## Risks

- Contour ring banding if the height warp runs too weak, or
  melted bands if it runs too strong. Tune warp at the gate shot.
- Rock going too dark under the warm grade and reading as holes
  in the sand. The caprock floor in the table guards this. Judge
  on Anthony desktop Chrome, since the VM holds no WebGPU adapter
  for ride POV.
- Emissive props drifting apart from lit terrain rock as grades
  change. Recheck prop values at every post grade change.
- Fine strata aliasing at distance. The footprint fade in step 1
  covers it. Coarse bands carry the far read.
