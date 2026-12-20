# R8-082 Max shaders: first diff proposal

Scope: note only. Zero source files edited.
State read Dec 20 2026: Steps 4a, 5, 6 passed screenshot gate
19:19 to 19:22 HKT. Step 4b scarf, worm 7a beauty, 7b shadow,
7c prepass, and Step 8 riding are pushing with gates pending,
per PROGRESS.md. Max shaders stay last in the sequence.
Inputs read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-091 and r7-095
max-shaders notes, plus original source files named below.

## Teach-back: original mechanism

### Glints, the first max-shader target

- `src/shaders/lib/shading.wgsl`, `glintOctave`: each world cell
  hashes to one jittered facet. 62 percent of cells hold a facet.
  Disc radius is 0.17 cell. Facet tilt runs 0.10 to 0.36 off the
  normal. World anchoring keeps each glint fixed to the ground,
  so TAA can integrate it across frames.
- `snowGlints` in the same file runs two octaves: cell 0.052 m at
  sharpness 780, cell 0.185 m at sharpness 1500 scaled 1.35.
  Each octave fades as pixel footprint grows past its cell.
  That fade stops mid-distance shimmer.
- Grazing gate: `pow(1.0 - NdotV, mix(1.5, 5.0, grazeGate))`.
  Sparkle peaks looking across the surface. Looking down stays
  matte. Sun gate fades in from NdotL 0.02 and cuts 55 percent
  by NdotL 0.95. Early outs: intensity at zero returns zero,
  gate at or under 0.001 returns zero.
- Call site `src/shaders/snow.fragment.wgsl` near line 478:
  glints add raw sun radiance times shadow, scaled 0.55, gated
  on rockExposed under 0.5, damped by iceAmount factor
  `(1.0 - iceAmount * 0.6)`. Occlusion and aerial perspective
  apply after.
- Wiring: `src/core/settings.js` lines 47 to 48 hold
  `glintIntensity: 0.55` and `glintGrazing: 0.72`.
  `src/terrain/terrain.js` line 104 lists both uniform names.
  Lines 309 to 310 set both floats every frame from settings.
  Values verified unchanged in the live tree today.
- Sand albedo sits far under snow albedo. Equal glint energy
  reads stronger against sand. Restraint is the right direction.

### Sky, post, and cloth values held for later gates

- Sky cirrus: `src/render/sky.js` line 357 sets
  `cloudAmount` 0.35 every frame. `src/shaders/sky.fragment.wgsl`
  line 198 mixes cloud at `cloud * 0.62`. Cirrus is 4-octave
  fbmd, stretched across wind, faded at horizon and zenith.
- Post: `src/core/settings.js` lines 96 to 100 hold exposure
  0.105, contrast 1.14, bloomStrength 0.22, grainStrength
  0.022, sharpenStrength 0.55. `src/post/postChain.js` lines
  398 to 399 fix bloom threshold 3.0 and knee 1.4 in exposed
  units. Composite order in
  `src/shaders/post/tonemap.fragment.wgsl`: shafts added in
  scene radiance, exposure multiply, bloom add weighted near
  0.35 plus far 0.65, contrast about the 0.18 pivot, AgX with
  saturation 1.14, vignette, sRGB encode, grain last.
- Scarf slot: `src/character/character.js` line 85, slot 5
  PARAMS row `[0.25, 0.60, 0.12, 1.00]`, fields sheen,
  anisotropy, transmission, weave depth.
  `src/shaders/char.fragment.wgsl` line 234 runs
  `backScatter(N, L, V, 0.4, 4.0, 1.0)` scaled by transmission.
- Warm-up: `src/main.js` gates terrain, figure, spray, wake,
  worm, spells, sky, depth pass, and every post pass behind
  `whenReady` during loading, then renders real frames.
  Worm warm-up now sits in that chain at line 184 area.
  Max diffs below reuse compiled materials only.

## Exact smallest next diff

Land only after 4b, 7a, 7b, 7c, and 8 gates pass. One commit.

File: `src/core/settings.js`, two numeric lines.
Zero new identifiers. Zero new uniforms. Zero logic change.

- Line 47: `glintIntensity: 0.55` to `glintIntensity: 0.40`
- Line 48: `glintGrazing: 0.72` to `glintGrazing: 0.80`

Effect: glint energy drops 27 percent. Gate exponent
`mix(1.5, 5.0, grazeGate)` moves 4.02 to 4.30, so sparkle
hugs grazing views harder and looking down stays matte.
Cost: near zero. Same two hash octaves, same taps. Tighter
gate hits the 0.001 early out sooner.
Bonus: lower glint peaks stay further under the bloom knee
at 3.0 exposed units, so later bloom judgement stays clean.

### Later gates, in order, each own commit and screenshot

1. Sky dust 2a: `src/render/sky.js` line 357,
   `cloudAmount` 0.35 to 0.28. Judge alone.
2. Sky dust 2b, only on 2a evidence:
   `src/shaders/sky.fragment.wgsl` line 198,
   `cloud * 0.62` to `cloud * 0.45`.
3. Scarf glow, after 4b gate passes:
   `src/character/character.js` line 85 slot 5 transmission
   0.12 to 0.22. Row becomes `[0.25, 0.60, 0.22, 1.00]`.
4. Exposure, dedicated and alone:
   `src/core/settings.js` line 96, exposure 0.105 to 0.14.
   Ratio 1.333, plus 0.42 stop. Hold contrast, bloom, grain,
   sharpen through this gate.
5. Contrast 1.14 to 1.12, line 97, only if the exposure
   screenshot shows crushed shadow faces or clipped crests.
6. Bloom 0.22 to 0.18, line 98, only if the exposure
   screenshot shows a milky veil or seething glint halo.

Held with zero diff until screenshot evidence: grainStrength
0.022, sharpenStrength 0.55, shaftStrength 0.30, fogDensity
0.0072, aerialStrength 1.0, ambientBlue 1.0, sssStrength 1.0,
sssRadius 1.0, sun azimuth 118, elevation 13.0, intensity 4.2.

## NaN guards

- This diff carries zero dt and zero division. Both values are
  finite literals inside the slider ranges in settings.js
  lines 147 to 148: glintIntensity range 0 to 2, glintGrazing
  range 0 to 1.
- Existing shader floors stay untouched: `max(1e-7, ...)` in
  distributionGGX and visSmithGGXCorrelated, `max(v, 1e-10)`
  style floor in AgX log input, `max(c / 0.18, vec3f(1e-5))`
  in contrast. Glint gates clamp NdotV and NdotL to 0 to 1
  before pow, so pow bases stay non-negative.
- The dt guard from commit 4ebf2bc stays ahead of this work.
  Controller division by h was the black-scene root cause.
  Max diffs touch zero loop code, so NaN exposure holds at
  the proven level.
- Setter types stay as proven: `setFloat` for both glint
  uniforms, matching f32 declarations. Wrong setter type
  writes NaN silently, per the groundBounce comment in
  sky.js. This diff changes literal values inside existing
  correct setters only.
- Reserved WGSL words stay banned as identifiers: patch,
  filter, pass, sample, type, match, move, final, common.
  This diff adds zero identifiers, so compile risk stays
  near zero.
- Spine NaN guard note for worm slices, already in flight:
  every spine write needs finite checks on position, tangent
  length, and normal length before normalize. Zero-length
  tangent from duplicate history points is the failure case.
  Guard shape: skip the write or reuse the last good tangent
  when length squared falls under 1e-8. Max shaders add zero
  spine code and must keep that guard intact.

## Gate screenshot needed

Player POV in Anthony Chrome, ultra preset, live link.
Two shots for the glint diff:

1. Spawn view looking across the slope toward the sun side:
   glints sparkle sparse and discrete, golden ridges hold,
   sky gradient holds, character and shadows read clean,
   zero black frame.
2. Downhill W run, camera looking down at the track:
   sparkle stays sparse looking down, footprint track walls
   keep definition, zero shimmer carpet in mid-distance,
   HUD live, camera follows.

Record overlay GPU ms, median and p99, against the prior
green. Balanced preset spot check once after exposure gate.

## Risks

- Gate collision: 4b, 7a, 7b, 7c, and 8 gates are pending.
  Landing max shaders on ungated work muddies attribution.
  Start from the last screenshot-green head only.
- Glitter: looser gates turn sand into glitter. This diff
  moves both knobs toward restraint. Tilt 0.10 to 0.36 and
  disc radius 0.17 stay untouched.
- Exposure and bloom coupling: the exposure lift pushes more
  of the frame toward the knee at 3.0. Judge glow at that
  gate before touching bloomStrength. Reversed order hides
  the cause.
- Scarf washout: transmission past 0.22 risks robe colour
  washing toward grey under warm sun. The PARAMS comment in
  character.js warns about exactly this. Cap at 0.22.
- Sky thinning: cirrus cuts past the 2a and 2b values risk a
  bare zenith and ridge feet losing haze separation.
- Warm-up gaps: any future new material joins the main.js
  whenReady chain on day one, with depth and prepass
  variants. Stock materials stay banned. Scene holds zero
  stock lights.
- Uniform drift: a renamed WGSL uniform with a stale JS list
  entry fails silently toward zero. These diffs rename
  nothing. Future uniform work edits WGSL, JS list, and
  setter in one commit and greps all three names.

## Revert point

Last screenshot-green: Step 4a commit c0f3038, Step 5 commit
eb53fd1, Step 6 commit 5040c4a, gate PASSED Dec 20 2026
19:19 to 19:22 HKT, per PROGRESS.md. Later commits 4b
eda2679, 7a 62bbbad, 7b 4a49a5f, 7c 71655e6, plus Step 8
riding, sit ahead with gates pending. Verify the remote
hash before reverting, since local history here shows a
single Init commit 5450397. Each max diff lands as its own
commit on the last green head and reverts alone on any
break. Values only, so revert leaves zero wiring residue.
