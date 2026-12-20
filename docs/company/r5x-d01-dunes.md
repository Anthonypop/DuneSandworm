# D1 Dune shapes: later-step dune scale plan

Sources read: pristine `snowflow-reference` `src/terrain/heightfield.js`
(247 lines), `src/shaders/lib/terrain.wgsl` (247), `heightBake` (32),
`auxBake` (61), `clipmapMesh.js` (135), plus settings defaults for
`windDirection` and `macroHeightScale`. Cross-checks: `01-terrain.md` and
`r5-01-terrain.md` for the broken-tree attempt and its measured numbers.
This note proposes a plan only. No code changes in this step.

## Pristine landform, as measured from the constants

All macro height lives in one place: `terrainMacro(p, w, amp)` in
`lib/terrain.wgsl`, called by `heightBake`, baked once into `heightTex`
(RG float, 4096 squared over 2048 m, 0.5 m per texel, rock mask in G).
`auxBake` then differentiates that bake for slope, rock mask and exposure.
The CPU mirror is a 2x2 box downsample at 1 m spacing, and `heightAt`
reconstructs it with the same B-spline weights as the vertex shader.
Drawn surface and grounding agree by construction, as long as every
height change goes through the bake.

`windMat(angle, sx, sy, scale)` divides by `scale`, so the effective
wavelength along the wind is `scale / sx` and across the wind is
`scale / sy`. Pristine layers, wind at the default 42 degrees:

| Layer | windMat | Along wind | Across wind | Amp coefficient |
| --- | --- | --- | --- | --- |
| Broad dunes | 2.1, 1.0, 58.0 | about 28 m | 58 m | 15.5 |
| Long swell | 1.35, 1.0, 210.0 | about 155 m | 210 m | 26.0 |
| Medium drifts | 1.55, 1.0, 13.5 | about 9 m | 13.5 m | 2.9 |

Amp coefficients multiply damped fbm output, which stays well under 1,
so real relief is far smaller than the coefficients suggest. The old
field measured about -12.5 m to 12.8 m over the play disc in the
`01-terrain.md` simulation, with slope 95th percentile near 0.58.
Crest spacing along the wind near 28 m is a snowfield scale. A giant
worm crosses a crest every few seconds at surf speed, and the field
reads as bumps under it. That scale mismatch is the whole job here.

Fine detail sits outside the bake: `terrainFine` and its filtered twin
add sastrugi at 2.3 m wavelength and 0.125 m amp, ripples at 0.42 m,
grain at 0.115 m, cross-faded by the baked exposure channel. Those
numbers are surface texture. They stay fixed while macro scale moves.

## Target scale

Play disc diameter is 1240 m (`PLAY_RADIUS` 620). Targets sized to it:

- Primary crest spacing along the wind: 140 m to 200 m, giving roughly
  6 to 9 crests across the disc. Enough repetition to read as an erg,
  few enough that each dune feels like a place.
- Crest to trough height: 18 m to 28 m in open sand.
- Lee slip face slope capped near 0.62, the repose angle of dry sand.
  Windward slope in the 0.15 to 0.25 band, so climbs feel long and
  descents feel committed.
- Secondary dunes: 50 m to 70 m spacing, 3 m to 5 m height, for carve
  and launch faces between primary crests.
- Long swell: 600 m to 900 m wavelength at low amp, lifting whole dune
  groups. It must stay gentle, since one swell peak near spawn or the
  play edge becomes a wall.

Slope is the binding constraint. Slope scales with amp divided by
wavelength. Stretching wavelength by 5x at the same amp drops slopes
by 5x and the field goes flat and dull. Raising amp by 5x to hold
slope gives relief near 125 m, which breaks camera framing, shadow
bounds headroom and climb feel. The sweet spot raises wavelength a
lot and amp a little, accepting gentler average slopes with one steep
lee face per dune carrying the drama. That asymmetry is exactly what
pristine fbm cannot give on its own, which sets the staging below.

## Staged plan, one gated step at a time

### Step A: constants only in terrainMacro

Smallest possible diff. Edit literal numbers in the three macro layers.
Zero new functions, zero new identifiers, zero interface change.
`terrainMacro(p, w, amp)`, `rockField` and `windMat` signatures stay.

Candidate starting point, to be tuned by measurement:

- Broad: `windMat(w, 1.4, 1.0, 224.0)` gives about 160 m along wind and
  224 m across. Lower `sx` than pristine 2.1 keeps crests from turning
  into long straight walls. Amp coefficient 15.5 to about 30.
- Swell: `windMat(w, 1.2, 1.0, 720.0)`, about 600 m along wind. Amp
  coefficient 26.0 down to about 18, so the swell lifts groups without
  dominating relief.
- Medium: `windMat(w, 1.55, 1.0, 62.0)`, about 40 m along wind, amp
  coefficient 2.9 to about 6.0. This layer becomes the secondary dune
  train. Keep the domain shear `q2.x += broad.x * 2.4` and the shelter
  term; both already favour lee-side piling.

Gate for Step A: bake stats plus screenshots. Record min and max height
from readback (already measured into `minHeight` and `maxHeight`), and
add slope percentiles from a one-off script or console pass over the
CPU mirror before judging by eye. Targets: relief inside about 35 m
total, slope 95th percentile under 0.62, no slope over 1.0 outside rock
domes. Screenshots at spawn, one crest crossing along the wind, one
across the wind, same wind angle 42 degrees every time.

Expect Step A to read as big smooth snow dunes in sand colours. That is
fine. It proves scale, grounding, shadows and camera at the new size
with the lowest-risk diff available. If relief or slope misses target,
tune coefficients here, where each change is one literal.

### Step B: slip face profile in heightBake

Only after Step A passes its gate. Add an asymmetric dune profile as a
new function inside `heightBake.fragment.wgsl`, summed with the scaled
macro field before the rock add. The broken tree already prototyped
this shape: 205 m primary wavelength, gentle windward rise over most
of the run, lee drop over a roughly 43 m to 49 m run at slope near
0.62, secondary train at 70 m, crest wander from slow noise, calm
spawn disc fading in from 35 m to 130 m. Its simulation gave height
-10.6 m to 19.0 m, slope median 0.15, 95th percentile 0.46, slope over
0.62 on 2.3 percent of the disc. Reuse those numbers as the starting
point, re-derived against Step A output, since Step A changes the base
field the profile sits on. Blend rule: profile dunes replace part of
the broad layer amp rather than stacking on top of it, or relief and
slope both overshoot.

Gate for Step B: same stats and screenshots, plus one lee-face descent
and one windward climb in motion, checking worm grounding on the slip
face and camera spring behaviour over the crest. Crest sharpness gets
its own look: the 1 m CPU mirror smooths a sharp crest by centimetres
against the drawn surface, invisible under a giant worm, worth one
check at rider feet.

### Step C: rocks, mesas and horizon, each separate

- `rockField` pristine: one candidate per 165 m cell, about 34 percent
  kept, radius 7 m to 18 m, height 3.5 m to 9.5 m, mask is dome
  squared into channel G. At Step B dune scale these read as pebbles
  and half of them bury in troughs. Scale cell toward 300 m and radius
  and height up in its own step, keeping the `vec2f(height, mask)`
  return and the G channel contract untouched.
- Mesas are new landform code. They belong after slip faces prove out,
  in their own gated step, since flat tops plus steep flanks stack
  slope with slip faces and rock domes. Broken-tree simulation saw
  rare stacked slope to 1.67. Movement needs a say before that ships.
- Far horizon `lib/ridge.wgsl` is a separate raymarch at 5.5 km to
  45 km sharing no geometry with the clipmap. Broaden and lower it in
  its own step, and re-derive its ceiling bound from the new field
  maximum in the same commit. A ceiling under the true maximum clips
  peaks flat. Horizon work never rides along with a bake change.

## Risks and traps

- Exposure collapse. `auxBake` exposure is `clamp(0.5 - lap * 2.2)`
  with a wide stencil at 3 m, tuned to pristine curvature near
  0.18 per metre at 58 m wavelength. Curvature scales with amp over
  wavelength squared. Step A wavelengths grow roughly 4x to 6x while
  amp grows about 2x, so laplacian falls by about 10x and exposure
  pins near 0.5 everywhere. The sastrugi cross-fade in `terrainFine`
  then applies uniformly and crests lose their scoured read. Fix in
  the same step as the scale change: raise the 2.2 factor by the
  measured curvature ratio, or widen the stencil. Verify with an
  exposure histogram, aiming for real spread between crest and hollow
  values rather than a spike at 0.5. This is the easiest silent
  regression in the whole plan, because nothing breaks loudly.
- Height slider headroom. `macroHeightScale` defaults to 1.0 and runs
  0 to 2, multiplying macro height in the bake. Rock height is added
  after the amp multiply, so rocks ignore the slider. At amp 2, Step B
  slip faces reach slope near 1.24, past repose and possibly past
  climb ability. Test the slider at 0.5, 1.0, 1.5 and 2.0 at each
  gate, or cap the slider range as a settings change owned elsewhere.
- Spawn safety. Pristine has no calm disc; spawn height and slope are
  whatever the field gives at the origin, and `heightAt(0, 0)` grounds
  the character there. Bigger amp raises the chance of spawning on a
  steep face. Check slope at origin in Step A stats. The spawn fade
  from the broken tree (35 m to 130 m) is the fix, and it belongs in
  Step B where `heightBake` is already open.
- Clipmap resolution at distance. Ring spacing doubles from 0.085 m to
  10.88 m at the 870 m outer extent. A 160 m dune wavelength still
  gets about 15 vertices per wave on the coarsest ring, and a 45 m
  slip run gets about 4. Silhouette holds; crest sharpness softens
  with distance, which fog and aerial perspective mostly cover. No
  clipmap change needed. `GRID_N`, `LEVELS`, `BASE_SPACING`, morph
  band and snap rules stay untouched in every step above.
- Field edge skirt. Player at the 620 m play edge plus 870 m clipmap
  extent reaches 1490 m from origin, past the 1024 m half-extent of
  the height field. Outer rings sample clamped edge texels there.
  Pristine already has this geometry; taller dunes make the stretched
  skirt easier to spot. Watch the play-edge screenshot at each gate.
  Shrinking `PLAY_RADIUS` or growing `WORLD_SIZE` are both bigger
  changes with their own costs (texel size, VRAM, readback) and stay
  out of this plan unless the skirt shows in screenshots.
- Bake cost. `heightBake` runs once at load over 4096 squared texels.
  Step B profile code adds noise evaluations per texel. Time the bake
  during integration; a load-time rise is acceptable, a stall is not.
  Keep new code in the bake. Analytic height added in the vertex
  shader would break `heightAt` agreement and sink or float the worm.
- WGSL compile risk. Shaders compile at runtime in the browser; the
  bundler cannot catch errors, and a compile failure presents as
  loading stalling at the 25 s `whenReady` timeout. Reserved words
  such as `patch`, `sample` and `filter` are banned as identifiers.
  Include names `snowNoise` and `snowTerrain` stay as they are; the
  registry owns those keys and renaming is a separate sweep.
- Fine layer twins. `terrainFine` (vertex) and `terrainFineFiltered`
  (fragment) must keep identical layer constants, or displacement and
  normals describe different surfaces. This plan does not touch them.
  Scaling fine wavelengths up with the macro field would break the
  footprint fade thresholds and bring back moire. Leave them at
  sastrugi and ripple scale.
- Shadow bounds. Readback measures `minHeight` and `maxHeight` and
  the shadow system sizes its light volume from them, so taller dunes
  retune shadows automatically. Confirm no acne or detached contact
  shadow on the lee face screenshot, since slope there is new.
- One variable per gate. Scale, profile, rocks, mesas and horizon each
  land alone with stats and screenshots. The broken tree changed all
  of them together, which is why its terrain could never be cleared or
  convicted during the black-scene hunt. This plan exists to avoid
  repeating that.

## Requests for CEO

1. Approve Step A as the next terrain step after the palette gate, with
   the stats and screenshot gate described above.
2. Movement owner: confirm climb and carve behaviour targets for a
   0.62 lee slope before Step B, and for rare stacked slopes before
   any mesa step.
3. Settings owner: decide whether `macroHeightScale` keeps its 0 to 2
   range once slip faces land, given slope doubling at the top end.
