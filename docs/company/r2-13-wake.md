# R2-13 Trench Wake: wall shading, spice flecks, berm crest, collapse

Round 2 max shaders pass. Wake API unchanged: same SurfWake class, same
constructor, update, setEnabled, registerPrepass, warmUp, dispose, same
uniform list, same spine texture layout. One new varying, vSide, internal
to the wake vertex and fragment pair.

## What changed

### src/shaders/lib/wake.wgsl (shared geometry)
- New wakeChannel(alongDist, q, side) lane field: fast along the spine,
  slow up the face, so avalanche lanes run crest to foot. Geometry,
  erosion and fragment streaks all sample this one field, so shape and
  colour agree lane for lane.
- Avalanche carve in wakePoint: lanes cut inward, deepen with age, peak
  mid-face.
- Crest scallops: the lip sags in bays that deepen with age.
- Slump spread: section widens with age squared (up to +42 percent),
  crest squash trades height for width, crest creeps backward as the
  wall lets go. All inside wakePoint, so beauty, shadow depth and
  prepass collapse together and stay in register.
- Erosion tongues: late in life the upper face opens first along the
  avalanche lanes. Mid-face holes stay out, per the standing rule.

### src/shaders/wake.fragment.wgsl (wall shading)
- Thrown strata: faint warped banding up the face, hint of bedding.
- Avalanche streak shading: dark packed lane floors, pale levee lines
  from the lane field gradient, contrast growing with age.
- Flowing sand: fine grain scrolling down inside the lanes, strongest
  while young, footprint faded. One noise sample, hard masked.
- Spice flecks in the trench floor: sparse hash grains low on the wall,
  thickest at the inside foot, orange albedo tint plus a small ember
  emissive added after occlusion, per-grain twinkle, footprint faded so
  grains hold size instead of aliasing.
- Berm crest highlight: one crest band drives a pale sunlit roll-over, a
  warm fresnel rim at grazing angles, and backlit transmitted glow when
  the sun sits behind the lip. Softens with age as scallops chew the
  edge. Crest roughness eases 0.94 to 0.88 so the lip catches spec.
- Trench floor contact occlusion: inside foot darkens toward the base,
  grounding the wall in the trench.
- Age drying: albedo pales and desaturates toward loose surface sand.
- Debug modes 11 (spice mask) and 12 (lane mask plus flow) added to the
  existing SNOWFLOW.wake.debug switch.

### src/shaders/wake.vertex.wgsl
- Passes vSide so each wall carries its own lanes and flecks.

### src/vfx/surfWake.js (collapse feel, CPU)
- LIFE 2.6s to 3.0s: longer readable trench behind the worm.
- Envelope holds, then slumps: pow(1 - a01^1.7, 1.15) replaces
  pow(1 - a01, 1.35). Half-life keeps about two thirds of height, the
  last third of life does most of the falling. Warm-up synthetic spine
  uses the same curve.
- Curl relaxes with age squared: the overhanging lip eases back toward
  a plain berm profile as the wall collapses.
- Slump dust: half the low drift stream now emits at the spreading foot
  of ageing columns, drifting outward. Same per-frame cap of 18, rate
  9 to 11 per metre. Plume crest emission untouched.

## Cost
Fragment adds roughly 5 noise or hash samples on the wall surface only,
several behind footprint and band masks. No new texture fetches, no new
passes, no new uniforms. Vertex adds 2 noise samples per wakePoint call
(3 calls per vertex for normals, plus depth and prepass). Wake lattice
is 192x18x2 vertices, so the vertex cost stays small. Medium preset
impact should be minor. Frame cost is an estimate: the VM has no WebGPU
adapter, so no frame timing was measured.

## Checks run
- node --check src/vfx/surfWake.js: pass.
- npm run build: exit 0, built in 22.48s. Only the standing chunk size
  warning. Note the build bundles WGSL as strings; shader compile
  happens at runtime, so build success covers JS and bundling, and the
  WGSL was checked by reading: varyings match across the pair, helper
  signatures match the noise library, no new uniforms to wire.
- Em dash grep over all four owned files: clean.

## Risks and honest gaps
- No ride POV screenshot: VM has no WebGPU adapter. Crest rim strength,
  spice density and flow speed are tuned by reasoning and need Anthony
  desktop Chrome at the screenshot gate. First knobs if spice reads too
  strong: hash threshold 0.955 and emissive 0.22 base in the fragment.
  If the crest line reads too drawn, crestRim 0.051 is the first cut.
- Erosion lane field carries no side, so both walls share lane phase at
  a given distance during breakup. Judged invisible behind the worm at
  breakup age; flagged here in case the gate screenshot disagrees.
- Longer LIFE plus hold envelope makes a taller, longer trench. If it
  crowds the camera on tight carves, LIFE back to 2.8 is the softener.
