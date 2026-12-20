# R8-030 Step 7a worm beauty: audit of prepared diff, two one-line fixes

Role: employee 30, topic 7a-worm-beauty. Note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-031 and r7-035 7a notes,
original src/vfx/surfWake.js, src/shaders/wake.vertex.wgsl,
src/shaders/char.fragment.wgsl head, plus the prepared worm files
src/worm/worm.js, src/worm/wormGeometry.js, src/shaders/lib/worm.wgsl,
src/shaders/worm.vertex.wgsl, src/shaders/worm.fragment.wgsl, and the
worm wiring already present in src/main.js lines 29, 155 to 159, 184,
259 and src/shaders/registry.js snowWorm plus worm shader entries.
Gate state: Steps 4a, 5, 6 passed Dec 20 19:19 to 19:22 HKT. Step 4b
scarf pushing, gate pending. Worm files sit local and unwired from any
gate so far. WORM_SHADOW false and WORM_PREPASS false in worm.js lines
16 and 17 keep 7b and 7c out of this slice. Good.

## Teach-back: original mechanism the worm copies

- Wake spine, surfWake.js: SPINE_MAX 96, SPINE_STEP 0.30 m, static
  lattice mesh, one 96 by 3 RGBA float RawTexture, nearest sampling,
  clamp wrap. CPU resolves per-column values once and writes texture
  rows. The vertex shader places every vertex from the texture. The
  mesh carries lattice coords only. Cost stays flat as length grows.
- Wake material factory: ShaderMaterial, WGSL language flag, explicit
  attributes, uniforms and samplers lists, SPELL_LIGHT_UNIFORMS spread,
  skyLUT plus cascade0 to cascade2 bound once at construction,
  backFaceCulling false. Depth and prepass factories repeat the same
  spine uniforms so every pass places the same surface.
- Wake vertex guard shape: denominators through max(value, 1.0),
  normal from differencing with select up vector under length 1e-7 and
  divide by max(length, 1e-8). Degenerate geometry yields a finite
  normal. Copy this shape everywhere a length can reach zero.
- Character fragment: one fragment program shades every material slot
  from an albedo array, rgb plus roughness per slot. Includes order:
  snowNoise, snowShading, snowSpellLights, snowAtmosphere, then
  snowShadowLookup after uniform declarations. Cascade PCSS, SH
  ambient and aerial perspective match the snow code, so the figure
  sits in the same light as the field. Detail fades by pixel footprint
  with ascending smoothstep edges and a 1.0 minus form, for example
  char.fragment.wgsl line 192 weaveFade and wake.fragment.wgsl lines
  126 and 131 fineFade and coarseFade. Every original fade uses that
  ascending form.
- Boot: registerShaders first, materials construct after sky and
  shadows exist, warmUp awaits whenReady with mesh argument behind the
  loading screen, then three real render frames bind pipelines. A WGSL
  error fails loading with a named label.
- dt rule from SNOWFLOW_NOTES root cause 1: dt 0 into division made
  NaN lean, NaN carve, NaN camera roll, black canvas, live HUD. Clamp
  and damp pass NaN through forever. Any spine history inherits this
  exposure at larger screen area.

## Prepared 7a state, as read

- wormGeometry.js: 63 m loft, RADIAL 28, LENGTH_SEGS 180, radius
  profile table 2.55 m at mouth to 0.02 m at tail, lip slot 1 for arc
  under 1.4 m, mouth funnel slot 2, three tooth rows slot 3, aux holds
  slot plus baked ao, wormData holds spineT, arc, angle, radius.
  Identity flag quartet present. One draw call, about 10k triangles.
- worm.js: 96 stations, 96 by 4 float texture, row 0 spine xyz plus
  arc, row 1 right xyz plus radiusScale 1, row 2 up xyz plus mouth01
  0, row 3 zeros. Seed parks head 20 m ahead and 7 m to the side of
  spawn, body trailing behind facing with a 2.2 m sine sway, centre
  height terrain plus radius times 0.42, so the belly sits buried and
  the back rises clear. Beauty material mirrors the wake factory,
  spell lights included whole with addConsumers entry in main.js.
  Albedo slots: hide 0.055 0.038 0.026 rough 0.86, lip 0.085 0.052
  0.034 rough 0.72, mouth 0.030 0.012 0.010 rough 0.95, teeth 0.320
  0.290 0.240 rough 0.55. Dark values follow the character lesson.
- lib/worm.wgsl: wormStation clamps column 0 to 95, wormSafeAxis
  guards length, wormSkinPoint mixes two stations, scale clamps 0.05
  to 2.0, local z clamps minus 6.0 to 0.5 and applies under spineT
  0.12 through step(spineT, 0.12). wormSkinNormal rotates the local
  normal through the station frame with the same axis guard.
- worm.fragment.wgsl: ring groove from fract(arc / 1.35) with
  footprint fade, sand dusting on up-facing hide, darker belly, wrap
  diffuse 0.22, specular power mix 90 to 8 by roughness, SH ambient
  plus sand bounce, mouth ember 0.45 0.12 0.02 scaled 0.015 plus 0.10
  times wormMouth, spell lighting, aerial last. Order matches the
  character fragment shape.

## Two defects found by reading, fix before gate

Defect 1, head arc counted twice. Body loft vertices carry local z
equal to minus arc, wormGeometry.js body push line. Spine centre
already sits at that arc. wormSkinPoint then adds fwd times zLocal
for spineT under 0.12, arc under 7.56 m. Arc 3 m lands near world
arc 6 m. Arc 7.5 m lands near world arc 13.5 m. Arc 7.6 m lands at
world arc 7.6 m. Result: head rings stretch to double spacing, then
the tube folds back over itself in an overlap band near 7.6 m. Mouth
funnel and teeth need their local z. Body rings need local z zero,
since spineT already places them.

Defect 2, reversed smoothstep edges. worm.fragment.wgsl groove line
uses smoothstep(0.42, 0.18, groovePhase). WGSL leaves results
undefined when edge0 reaches or passes edge1. Original code always
writes the ascending 1.0 minus form. Some drivers compute the
reversed form as intended. The gate machine may differ. Rewrite in
original form and the groove value stays identical on conforming
drivers.

## Exact smallest next diff

Two lines, two worm files, zero other files, zero value changes
elsewhere. Land inside the 7a commit ahead of its gate.

File src/worm/wormGeometry.js, body loft push call, change local z
from minus arc to 0:

```js
row.push(push(cx * r, cy * r, 0, cx, cy, 0,
```

File src/shaders/worm.fragment.wgsl, groove line, ascending form:

```wgsl
let groove = smoothstep(0.0, 0.16, groovePhase) * (1.0 - smoothstep(0.18, 0.42, groovePhase));
```

Keep the step(spineT, 0.12) term and the z clamp in lib/worm.wgsl.
Mouth funnel z runs 0 to minus 5.4 and teeth z runs minus 0.25 to
about minus 3.0, both inside the head band, both still placed by
local z. Body rings at local z 0 make the term zero along the whole
body. Depth and prepass slices later reuse wormSkinPoint, so shadow
shape and drawn shape stay equal by construction.

## NaN spine guard, mandatory design, audit against prepared code

Present and correct:

1. update rejects non-finite dt and dt at or under 0, still syncs
   uniforms, returns. simDt clamps 0.0001 to 0.1. wormTime grows by
   simDt only. Division by dt appears nowhere in the module.
2. Controller position, facing and speed pass Number.isFinite before
   any history write. Seed validates facing and position with finite
   fallbacks, terrain heightAt validates with position y fallback.
3. Pre-upload scan checks all 1536 texData floats. Failure reseeds
   once and rescans. Second failure hides the mesh and warns once
   with the offending index. NaN stays off the GPU texture.
4. WGSL side: column clamp 0 to 95, denominator max(wormCount minus
   1, 1), axis length guard with fallback axes, radiusScale clamp
   0.05 to 2.0 after the CPU scan, normal through wormSafeAxis.
5. Seed writes every station and every row at seed time. Frame one
   draws the parked worm. Zero rows at origin never reach the GPU.
6. warmUp seeds, uploads, syncs, awaits whenReady with label worm
   material and mesh argument, ahead of spells warm-up in main.js.

Watch items, later slices, keep out of this diff:

- warmUp syncs cameraPos from _camPos at origin, since update fills
  _camPos first in the loop. Warm frames shade aerial terms from the
  wrong point. Compile and rasterise still happen. First loop frame
  corrects it. Fix shape from r7-035: warmUp takes camera position.
- _upload reseed on scan failure reads controller state again. A NaN
  controller reseeds the worm near origin fallbacks. Keeping the last
  good texture frozen reads better. Parked 7a risk stays low since
  seed inputs validate finite first.
- Teleport guard fires past 400 m from head. Parked design intent.
  Riding slice revisits the threshold with live history.
- Fragment normalize(cameraPos minus world) and normalize(vNormal):
  vNormal arrives guarded from the vertex stage. Camera inside the
  tube centre is the only zero case. Accept for 7a.

## Gate screenshots needed

Player POV in Anthony Chrome, console open, real frames.

1. Spawn frame before input: dunes, sky, character, parked worm head
   ahead right, body trailing, frame fully lit, console zero WGSL
   errors, zero NaN warnings, loading cleared clean.
2. Side view of head and front body after walking alongside: ring
   spacing even from lip to arc 10 m, zero overlap band, zero fold,
   lip slot distinct from hide, grooves read at 1.35 m pitch.
3. Mouth view from ahead of the head: funnel dark with throat depth,
   three tooth rows pale against mouth slot, ember faint.
4. Title wait 10 seconds, click, W 5 seconds: frame stays lit, worm
   stable, zero smear. This retests the dt 0 fault site with worm
   code live.
5. Orbit full circle: body drawn at every angle, seam invisible,
   belly burial line clean against sand, cast shadow absence recorded
   as expected for 7a, shadow lands in 7b.

Palette judgement at gate: hide darker than lit sand, warmer than
shadowed dune faces, dusting visible on the back. Tune wormAlbedo
numbers only in a follow-up numeric commit if the read fails.

## Risks

- Reserved WGSL words: prepared worm WGSL reads clean against the
  banned list patch, filter, pass, sample, type, match, move, final,
  common. Grep again at commit time. Build success proves zero here,
  WGSL compiles at runtime.
- Uniform drift: JS list, WGSL declarations, setters and addConsumers
  entry read consistent across worm.js, worm vertex, worm fragment
  and main.js. Spell trio lands whole. Review the four places as one
  unit at commit.
- Mouth faces away from spawn along facing. Spawn frame shows rear
  three-quarter head. Gate shot 3 covers the mouth read. Placement
  numbers tune after gate evidence.
- Centre height radius times 0.42 buries over half the tube. Back
  read may feel low against dunes. Gate shot 2 decides. One numeric
  line in seedSpine tunes it.
- Groove aliasing at range: footprint fade present, foot from dpdx
  and dpdy ahead of slot branches, uniform control flow holds.
- 7b and 7c flags false keep shadow and prepass faults out of the
  beauty gate. Flip one flag per slice with its own gate.

## Revert point

Last green: Steps 4a, 5, 6 gate passed Dec 20 19:19 to 19:22 HKT,
Step 6 commit 5040c4a per PROGRESS.md, Step 4b scarf pushing with its
own gate pending. Worm 7a lands as its own commit on the then green
head. Any gate failure reverts the 7a commit whole and keeps 4b.
Emergency hide ahead of revert: remove worm.update and worm.warmUp
lines in main.js. Registry entries alone draw nothing. Report console
error text verbatim in PROGRESS.md.
