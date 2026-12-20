# R5X Dept C8: Worm Trench Stamp Plan

Scope: plan only, no code changed. Grounded in the pristine deformation
brush in `~/workspace/snowflow-reference` (`src/terrain/deformation.js`,
`src/shaders/deformSim.fragment.wgsl`, `src/shaders/lib/deform.wgsl`,
`src/character/snowContact.js`), cross-checked against the current tree,
the live worm in `src/worm/worm.js`, the controller signals in
`src/character/controller.js`, and prior maps `03-deformation.md` and
`r5-03-deformation.md`. Owner for implementation: Employee 3 files, via
CEO. Build order follows the Round 5 rule: one system at a time, POV
screenshot gate after each step, constants only where possible.

## 1. What the pristine brush actually does

Teach-back in one paragraph. A square window of terrain state follows the
player in a GPU texture. Writers queue elliptical brush stamps through
`field.brush(x, z, radius, depth, berm, compression, ice, yaw, elongation,
edge)`. One full-screen pass per frame scrolls the window toroidally,
relaxes old marks, splats every queued brush additively, then clamps.
Terrain vertex, shadow depth and prepass shaders read the same buffer
through one shared `deformHeight()`, and the fragment shader reads it for
normals and surface state. The trench is therefore real displaced ground
with a shadow, and every ability writes through the same door.

Load-bearing facts the stamp plan must respect:

- Channels: R depression depth in metres, G berm mass in metres, B
  compression 0..1 additive, A ice 0..1 written as a max. Vertex height
  is G minus R. A worm trench writes R, G and B, and leaves A at 0 so
  the crust channel stays owned by abilities.
- Brush budget: 96 stamps per frame, silently dropped past that, at
  radius 0 or below, or fully outside the window plus two radii. The
  trench needs 3 per frame, 4 on a landing frame. Abilities share the
  same budget, so the trench must stay cheap.
- Splat profile: depression is a flat floor, `1 - smoothstep(0.42, 1.0,
  dn)` in pristine code, so the cut has a floor and a shoulder. Berm is
  a Gaussian ring centred at 1.04 radii with grain noise. Rim radius
  wobbles with angular noise scaled by the `edge` parameter. Elongation
  squashes the long axis, so one stamp is an ellipse yawed to travel.
- Seed derives from stamp position, so repeat stamps at one spot share
  a silhouette. A moving worm decorrelates naturally.
- Continuous writers scale amounts by distance travelled, capped per
  frame. Depth per metre then holds across speed and frame rate. This
  is the single most important pristine habit to keep.
- Window: pristine coverage 80 m, falloff from 80 to 96 percent of the
  half-window, so full authority to 32 m and zero at 38.4 m. Addressing
  is toroidal, centre snapped to texels, no copy on scroll.
- Relaxation time is banked on the CPU and spent in 0.4 s steps, which
  keeps slow decay constants honest in a half-float buffer. Any sand
  refill retune inherits this for free.
- `S.deformDepth` scales the stored clamp and also rides into shaders
  as `deformDepthScale`. The slider compounds. Keep the default at 1.0
  and judge the trench there.

## 2. Pristine surf groove, measured

The pristine writer to scale up is `_surf` in `snowContact.js`:

- Three brushes per frame: centre groove plus one thrown-mass brush
  each side, weighted by carve so the outside of a turn takes the
  heavier wall. Carve positive means turning right, weights run against
  it, and the wake mesh resolves sides from the same sign.
- Groove radius 0.30 m, widening 35 percent with speed, elongation 2.6,
  edge 0.55. Depth rate 1.20 per metre travelled, berm ring rate 0.30,
  compression rate 4.0. Side brushes sit at 1.5 to 2.0 radii out,
  radius 0.95 of groove, elongation 2.08, edge 1.0.
- Amount scale `k = min(moved, 0.6) * surf * speedK`, with
  `speedK = min(1, speed / 6)`. Below 0.3 m/s nothing stamps, so a
  stopped rider digs no pit.
- Groove centre offsets 0.12 m toward the lean. Extra speed past the
  depth ceiling goes into width and walls through a `fast` factor.

Stamp maths, worth writing down once. A patch of ground collects depth
rate times the profile integral along travel. For the pristine floor
profile the integral is 1.42 times radius times elongation. Pristine
groove: 1.42 x 0.30 x 2.6 = 1.11 m effective, times rate 1.20 gives
1.33 m of asked depth against a 0.55 m clamp. The pristine groove
saturates its clamp by design, which is why it reads deep at any surf
speed. The worm version should ask for depth near its clamp, with
headroom left for carve overlap and landing craters.

## 3. Worm stamp recipe

Scale reference: the live worm in `worm.js` has radius 1.85 m at the
head, 1.2 m at the rider station, tapering to the tail, 15 m of head
lead and 48 m of tail. The trench is the contact patch of a half-buried
body, so a cut near 2.7 m across sits right against that body: wider
than the rider station diameter, narrower than the head. Note for CEO:
`wormGeometry.js` defaults carry maxRadius 2.65 m and length 42 m,
which disagree with the live worm. Trench numbers key off `worm.js`.

Per frame while grounded and surfing, three brushes, all amounts scaled
by `k = min(moved, 0.9) * surf * speedK`:

| Brush | Centre | Radius | Elong | Depth rate | Berm rate | Comp rate | Edge |
|---|---|---|---|---|---|---|---|
| Cut | rider pos plus lean offset 0.35 x carve | 1.35 x (1 + 0.22 fast) | 2.2 | 0.30 k | 0.09 k | 0.30 k | 0.8 |
| Left spoil | cut centre minus right vector x (width + 0.95) | 0.85 x (1 + 0.2 fast) | 1.9 | 0 | throwK x sideL x 2 | 0 | 1.0 |
| Right spoil | cut centre plus right vector x (width + 0.95) | 0.85 x (1 + 0.2 fast) | 1.9 | 0 | throwK x sideR x 2 | 0 | 1.0 |

Supporting terms:

- `speedK = min(1, speed / 7)`, stamp gate at speedK 0.05. Cruise is
  26 m/s, boost 30.5, sprint 37.5, brake settles near 11, so full
  depth arrives early and speed past that buys width and spray.
- `fast = clamp((speed - 7) / 15, 0, 1)`. Width grows 2.7 m to 3.3 m
  across the speed range.
- `throwK = 0.07 k x (0.75 + 0.4 outside) x (1 + 0.5 fast)`, with
  `outside = min(1, abs(carve))`, `sideL = 0.5 + 0.35 carve`,
  `sideR = 0.5 - 0.35 carve`. Softer asymmetry than pristine 0.5
  weighting, because a worm wall capped flat on one side reads broken.
  Prior simulation: outside crest near 0.95 m cap, inside near 0.67 m.
- Yaw is controller facing for all three. Right vector is
  `(cos yaw, -sin yaw)`, matching pristine and the wake sign.
- Compression rate 0.30 k integrates to about 1.4 at the centre line,
  so the floor saturates B at 1 and walls feather through the profile.
  That saturated floor is exactly where the sand shader keys its
  spice-orange tint. Pristine used rate 4.0 for the same saturation at
  boot scale.
- Expected floor depth with the widened sand profile (step 4 below):
  integral 1.55 x 1.35 x 2.2 = 4.6 m, times 0.30 gives 1.38 m at full
  speedK, rising to the 1.65 m clamp at full fast. Berm crests near
  1.5 m each side of centre, outer spoil ridge near 3.2 m, floor to
  crest relief near 2.5 m. These match the prior stamp-accumulation
  simulation in map 03 and need one live confirmation, listed below.

Stamp centre stays at the controller position, the rider station. The
head ploughs 15 m ahead with no stamp, and the tail follows the spine
history over ground the stamp already cut. A second head stamp would
double-cut the same ground when the body arrives, since splats add.
Front interaction belongs to the wake mesh and spray. Tail lateral
undulation reaches 1.1 m at the tip, so the tail sweeps across the
berm line visually. Berm width plus spray should cover that read.

## 4. Breach and landing interaction

Controller already exposes `airborne`, `landedPulse`, `landingImpact`
0..1, `breachHeight` and `carveLoad01`. Plan:

- While `airborne`, stamp nothing and clear spray debt. The gap in the
  trench is the breach signature from behind. A worm in the air cuts
  no trench.
- On `landedPulse`, one crater brush at the rider position: radius
  `width x (1.25 + 0.35 landingImpact)`, depth `0.55 + 0.50
  landingImpact`, berm `0.35 + 0.35 landingImpact`, compression 0.9,
  elongation 1.5, edge 1.0. It adds onto the resumed trench, so the
  clamp absorbs the overlap. Scale by impact from day one; a fixed
  crater makes a gentle hop and a dived landing read the same.
- Spray burst owed on landing, 32 plus 48 times impact grains, spent
  through the same per-metre debt as trench spray so the pool sees a
  curtain, capped per frame.
- Trench spray while grounded: grains owed per metre, 7 rising to 20
  with `fast`, split between berm lines by side weights, origins spread
  along the contact patch behind centre, velocity outward, up and
  backward. Cap 42 per frame. Pool capacity check belongs with
  Employee 12 at integration.

## 5. Build order, one gate per step

Each step is a small diff in Employee 3 files, screenshot from rider POV
looking back along a fresh trench, plus the deform debug view. Rollback
is the previous step. Values above are the target; steps land them in
an order where each screenshot isolates one change.

1. **Geometry only.** Worm constants and rates in `snowContact.js`
   `_surf`, pristine clamps, coverage and profile untouched. Floor
   saturates the 0.55 m clamp and berms the 0.34 m cap. Gate: one
   continuous 2.7 m channel, no dotted stamps at cruise, carve wall
   heavier on the outside, no pit at a stop.
2. **Worm clamps.** `maxDepth` 0.55 to 1.65 and `maxBerm` 0.34 to 0.95
   in `deformation.js`, warm-up values to match. Gate: floor near
   1.27 m straight at cruise with the pristine profile, relief reads
   giant against the rider, no flat-topped walls.
3. **Coverage 80 to 112 m.** Texels 5.5 cm at 2048, 10.9 cm at the
   1024 Medium preset, 21.9 cm at 512 Low. Trench floor spans about
   25 texels at Medium, 12 at Low. Falloff moves to 44.8 to 53.8 m,
   so the fade starts near 45 m behind the rider. Gate: trench tail
   fade invisible in normal riding, boot-scale marks still readable at
   Medium, Low preset checked once.
4. **Sand profile.** Floor smoothstep start 0.42 to 0.55, berm ring
   centre 1.04 to 1.08 radii, ring falloff 3.4 to 2.6, in
   `deformSim.fragment.wgsl`. Gate: wider flat floor, broader softer
   spoil, depth lands near 1.38 m at cruise and clamps only at full
   fast or in a hard carve.
5. **Sand refill.** Diffusion, slump, wind infill and decay retuned to
   dry sand, roughly five times pristine rates, plus the angle-of-
   repose term for berm mass above 0.38 m. Targets: one-minute-old
   trench still deep, five-minute-old mostly healed, berm excess
   halving near 25 s. Gate: ride out, turn back at one minute and at
   five, screenshot both.
6. **Breach gap and crater.** Airborne guard, landing crater scaled by
   `landingImpact`, spray burst. Gate: breach at cruise, look back.
   Clean gap, crater at touchdown, trench resumes, gentle hop crater
   visibly smaller than dived landing crater.
7. **Spray curtain.** Per-metre berm spray with carve weighting. Gate:
   straight run and hard carve at cruise, outside curtain heavier,
   grains land on the spoil ridge line near 3.2 m, frame cost checked
   with Employee 12 pool numbers.

## 6. Interactions to hold

- **Wake mesh:** berm crest lines near 1.5 m and spoil ridge near
  3.2 m from centre are the contract. Wake wall width and plume origin
  should land on those lines, same carve sign, so airborne sand falls
  on the mark it leaves.
- **Sand shader:** compression saturates the floor, berm channel marks
  pale loose spoil. Orange floor against pale berms is the distance
  read. Trench writes no crust channel, abilities keep that signal.
- **Abilities:** 3 stamps per frame leaves 93 of the 96 budget. Raised
  clamps raise the ability ceiling too, so repeated ability stamps in
  one spot can dig to worm depth. Watch Spice Bloom and Sand Vortex
  spots in playtest.
- **Physics:** `heightAt` reads the macro bake only, deformation is
  visual. Crossing an old trench gives no dip and no speed change.
  Acceptable for v1, worth naming so nobody files it as a bug. The
  worm riding over its own berm crest line is the visible case.
- **Settings:** `deformDepth` compounds clamp and drawn displacement.
  Judge at 1.0, and if the slider range stays 0..3, expect cartoon
  depth at the top end by construction.
- **Frame rate edge:** `k` caps moved at 0.9 m per frame. At 26 m/s
  and 30 fps, moved is 0.87 m and depth holds. At sprint 37.5 m/s and
  30 fps, moved is 1.25 m and the cap cuts depth per metre by about
  28 percent. Test sprint at 30 fps against 60 fps in step 1. If the
  shallowing shows, raise the cap to 1.25 and accept a deeper hitch
  frame stamp, or substep the stamp along the travelled segment.
  Substepping costs brush budget, 3 stamps per substep, still cheap.
- **Turn rate:** stamp elongation 2.2 at radius 1.35 gives a 5.9 m
  long ellipse. In a hard carve the yaw rotates between frames, and
  overlapping ellipses can scallop the inside wall. Edge roughness 0.8
  plus berm grain should mask it. Check the inside wall in the step 1
  carve screenshot.

## 7. Acceptance checks

- `node --check` on `snowContact.js` and `deformation.js` after each
  step. WGSL steps need a live frame, no validator on the VM.
- Straight cruise 10 s, look back: one continuous channel, floor
  saturated orange, pale berm lines, fade near 45 m, no blue anywhere.
- Hard carve both ways: outside wall taller, spray heavier outside,
  inside wall clean, no scalloping steps.
- Stop from cruise: trench shallows to nothing at the stop point, no
  pit, no ring crater.
- Breach at cruise and at brake speed: gap length grows with speed,
  crater scales with impact, trench resumes without a doubled wall.
- Circle back over a one-minute trench: still deep, walls softened,
  floor line readable. Five minutes: mostly healed scar.
- Medium and Low presets: trench shape holds at 1024 and 512 deform
  resolution, berm ridge survives at Low.
- Deform debug view: depth, berm and compression draw as a clean
  three-band ribbon. Broken ribbon means brushes or sim. Clean ribbon
  with wrong colour means the sand shader constants.

## 8. Risks and open calls for CEO

- Depth numbers rest on the prior numeric simulation and the integral
  maths above. One live depth read at cruise settles them. If the
  floor reads shallow against the 1.85 m head radius, raise depth
  rate toward 0.36 before touching radius, since width already
  matches the body.
- Coverage 112 m trades texel size for trench length. Boot prints and
  small ability marks soften at Medium. The worm gains more than they
  lose, and step 3 gate checks it with eyes.
- Spray origin height uses controller position plus a small lift. If
  the curtain reads low against the worm back, one constant lifts it.
- The `wormGeometry.js` size disagreement (2.65 m radius, 42 m length)
  against live `worm.js` (1.85 m head, 63 m total) needs one owner
  call. Trench, wake and spray numbers in this plan key off the live
  worm. If the geometry module becomes the body, width and depth
  scale up by roughly 1.4 and this plan gets a constants pass.
