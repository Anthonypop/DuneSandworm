# R5x A10 Diff History: DuneSandworm-broken vs snowflow-reference

Dept A10, diff historian. Read-only audit. No source files changed.
Method: `diff -rq -x .git -x node_modules -x dist` between
`~/workspace/snowflow-reference` (pristine) and
`~/workspace/DuneSandworm-broken`, plus per-file line counts from a
sequence-matcher diff (git diff --stat style). Line numbers below refer
to the broken tree unless a reference path is named.

## Headline numbers

- Reference: 101 files. Broken: 195 files.
- Files only in reference: 0. Nothing was deleted.
- Files only in broken: 94 (69 docs, 13 src, 6 screenshots, 2 models,
  plus COMPANY.md, PROGRESS.md, scripts/screenshot.mjs, vercel.json).
- Common files: 101. Byte-identical: 43. Differing: 58.
- Differing common files total +6951 / -2652 lines.
- New non-doc files add about 7011 lines of code and prose, before
  counting the two .glb models (rider 692608 bytes, worm 479228 bytes).

The shape matters: this is an additive reskin and game layer on top of
the reference engine, with zero deletions. Every black-scene suspect
therefore lives in an edit or an addition. No missing-file or
missing-shader theory survives the diff.

## Diff stat, top churn (differing common files)

| churn | +add | -rem | lines ref to broken | file |
|---:|---:|---:|---|---|
| 777 | 721 | 56 | 198 to 863 | index.html |
| 539 | 376 | 163 | 305 to 518 | src/character/controller.js |
| 501 | 383 | 118 | 597 to 862 | src/shaders/snow.fragment.wgsl |
| 448 | 326 | 122 | 575 to 779 | src/character/cloth.js |
| 379 | 209 | 170 | 764 to 803 | src/vfx/surfWake.js |
| 370 | 300 | 70 | 341 to 571 | src/vfx/particles.js |
| 331 | 309 | 22 | 52 to 339 | src/core/loading.js |
| 325 | 251 | 74 | 268 to 445 | src/core/camera.js |
| 321 | 79 | 242 | 273 to 110 | README.md |
| 315 | 251 | 64 | 503 to 690 | src/ui/overlay.js |
| 307 | 187 | 120 | 310 to 377 | src/shaders/wake.fragment.wgsl |
| 289 | 210 | 79 | 269 to 400 | src/core/settings.js |
| 268 | 155 | 113 | 241 to 283 | src/shaders/lib/wake.wgsl |
| 267 | 158 | 109 | 358 to 407 | src/shaders/water.fragment.wgsl |
| 242 | 177 | 65 | 280 to 392 | src/character/snowContact.js |
| 221 | 173 | 48 | 240 to 365 | src/shaders/post/tonemap.fragment.wgsl |
| 210 | 197 | 13 | 32 to 216 | src/shaders/heightBake.fragment.wgsl |
| 207 | 117 | 90 | 741 to 768 | src/spells/ribbon.js |
| 201 | 152 | 49 | 149 to 252 | src/shaders/spray.fragment.wgsl |
| 201 | 134 | 67 | 360 to 427 | src/shaders/lib/shading.wgsl |
| 177 | 101 | 76 | 238 to 263 | src/shaders/crystal.fragment.wgsl |
| 176 | 158 | 18 | 298 to 438 | src/main.js |
| 158 | 146 | 12 | 328 to 462 | src/shaders/char.fragment.wgsl |
| 154 | 108 | 46 | 404 to 466 | src/shaders/lib/atmosphere.wgsl |
| 136 | 111 | 25 | 756 to 842 | src/character/build.js |
| 130 | 94 | 36 | 202 to 260 | src/shaders/sky.fragment.wgsl |
| 87 | 63 | 24 | 496 to 535 | src/post/postChain.js |
| 87 | 57 | 30 | 387 to 414 | src/render/sky.js |
| 8 | 8 | 0 | 146 to 154 | src/shaders/registry.js |
| 2 | 1 | 1 | 184 to 184 | src/core/perf.js |

Churn by area (files, +add, -rem): shaders 15 files +1707/-628,
character 6 +1063/-415, root and other 6 +968/-350, core 5 +855/-185,
shader lib 8 +573/-320, vfx 2 +509/-240, spells 6 +447/-250,
post shaders 4 +289/-91, ui 1 +251/-64, render 2 +143/-52,
terrain 2 +83/-33, post JS 1 +63/-24.

## What did not change

43 files are byte-identical, and they include the load-bearing core:
vite.config.js, src/core/gpuUtil.js, src/core/mat4.js,
src/render/depthPass.js, src/terrain/terrain.js,
src/terrain/clipmapMesh.js, src/spells/spellSystem.js,
src/spells/bending.js, src/spells/spellLights.js,
src/spells/waterBody.js, most vertex, depth and prepass shaders,
shader libs noise, clipmap, deform, charSkin, postCommon and
spellLights, and post shaders taa, ssr, dof and sharpen.

package.json changed name, description and keywords only. Dependency
versions are unchanged: @babylonjs/core and @babylonjs/materials stay
at ^9.18.0, vite stays at ^8.1.5. package-lock.json differs by 30
removed lines, consistent with the rename. A dependency upgrade is
ruled out as a black-scene cause.

src/shaders/registry.js differs by exactly +8/-0: four worm shader
imports and their registrations. No reference shader was renamed,
dropped or repointed.

No shader uniform was removed. New uniforms in edited shaders are
cloth.vertex sunDir, bloomDown exposure, tonemap warmGrade, aspect
and invRes, sky.fragment dustAmount, and spray.fragment
glintIntensity. Each name appears in the JS material or pass uniform
lists and each is set per frame in postChain.js, sky.js,
particles.js or character.js. An unbound-new-uniform theory needs a
specific missed binding, and the diff shows none.

## What changed, by system

1. Title and boot. index.html grew from 198 to 863 lines: desert
   title backdrop, quality picker writing localStorage key
   sandworm-quality and window.__SANDWORM_QUALITY, failure panel copy.
   Canvas id view, boot overlay id boot, boot-bar, boot-phase, nogpu
   and hint ids all survive. loading.js grew from 52 to 339 lines and
   still adds the gone class in done() (loading.js:219), matching
   #boot.gone in index.html. The DOM contract held.
2. Main orchestration. main.js +158/-18: applyPreset from the title
   pick, ?shot, ?debug and ?safe params, worm construction and
   warm-up, game layer (objectives, props, hud, compass, audio,
   touch), debug panel toggles, started flag gating gameDt, rider
   rootOffsetY on the worm back, clear colour warmed to
   Color4(0.16, 0.10, 0.05, 1). Original frame order is preserved.
3. Settings and presets. settings.js: default preset ultra to
   medium, resolutionScale 1.0 to 0.85, deformResolution 2048 to
   1024, ssr and dof default off, sunElevation 13.0 to 17.0,
   sunIntensity 4.2 to 4.6, exposure 0.105 to 0.15, new
   vignetteStrength 0.32, new shadowResolution, shadowFarResolution
   and shadowDistance keys, full low, medium and high presets.
   Every brightness-relevant default moved up or stayed put.
4. Terrain and sand. heightBake.fragment.wgsl +197/-13 adds a 205 m
   transverse dune train with planar slip faces, mesa outcrops and a
   calm spawn disc. heightfield.js adds meanHeight and maxSlope
   readback stats; texture format stays RG float. snow.fragment.wgsl
   is now the sand shader: albedo near vec3f(0.62, 0.44, 0.24) at
   line 473, ripple crest and trough terms, trench darkening, spice
   tint. Albedo is lower than snow and far from zero.
5. Sky and atmosphere. atmosphere.wgsl adds a second dust layer
   (H_DUST 650, BETA_DUST, DUST_G 0.86), raises Mie beta, lowers
   MS_BOOST 1.5 to 1.05. skyBake adds dust shelves. sky.js swaps
   SNOW_ALBEDO [0.83, 0.86, 0.91] for SAND_ALBEDO [0.55, 0.41, 0.27],
   adds dustAmount and a rebake trigger on sunScale and sunTempWarm
   change. sky.fragment adds dust veils, a stronger sun disc and
   aureole, cloudAmount 0.55 to 0.32.
6. Post. postChain.js +63/-24 and tonemap +173/-48: warm grade,
   aspect-correct vignette, chromatic edge at speed, film-cadence
   grain sized by invRes, bloom prefilter now applies exposure with
   threshold 3.0 to 0.95 and knee 1.4 to 0.40. Vignette amount is
   (0.32 + speedStreak * 0.10) * 1.3 with corner mix toward
   vec3f(0.58, 0.44, 0.35), so worst-case corner darkening is
   partial and the centre is untouched.
7. Character, camera, movement. controller.js is a rewrite toward
   always-riding: breach arc, steer-fed lean, carve load, boost caps.
   camera.js: distance 6.2 to 16.0 default, zoom 6 to 44 m,
   pivotHeight 1.62 to 3.2, speed curve, breach blend, look
   smoothing reservoir. cloth.js, figure.js, build.js and
   snowContact.js carry the rider and scarf reskin.
8. New game systems. src/worm/worm.js (1072 lines) plus four worm
   shaders, src/game objectives, props, hud, compass, audio, touch
   and debug (151 to 733 lines each). objectives.js:280 and
   props.js:80 introduce StandardMaterial, a pipeline family with
   zero instances in the reference scene. src/worm/wormGeometry.js
   (541 lines) is imported by nothing; worm.js mentions it in a
   comment only. It is dead code and cannot affect the frame.
9. Shadows. shadows.js: cascade splits 26/95/330 to 30/105/330,
   per-cascade map sizes from settings, params.z now carries texel
   UV, shadowLookup.wgsl prefers params.z over the shared uniform.
   Far cascades halve at medium. Shadow terms can darken direct
   light; ambient and sky terms sit outside that multiplier.
10. Spells, wake, spray. Palette and density retunes toward spice
    and sand across ribbon, vortex, sweep, bloom, crystallize,
    crystals, wake, water and spray shaders. No structural change
    to spellSystem.js, which is byte-identical.

## Edit waves, from file timestamps

Timestamps are a weak historian. They show last write, and copy time
masquerades as edit time for untouched files. With that caveat, the
broken tree shows three waves on Dec 20 (UTC): a first pass around
09:50 to 09:57 (package rename, build, deformation, registry, worm
depth and prepass shaders, models), a large second pass 10:22 to
10:28 (nearly every shader, sky, settings, controller, camera, post,
props, debug panel), and a late pass 10:29 to 10:31 (main.js,
worm.js, bloomDown, snow.fragment, shading lib, index.html). The
43 identical files carry the 09:48 copy stamp. The black scene was
reported after these waves, so timestamp order alone cannot convict
a wave. It does say the last hands on the frame path were main.js,
the sand shader, the shading lib, bloomDown and the title page.

## Ranked black-scene suspects

Symptom on record in COMPANY.md: HUD live, timer and speed running,
3D scene uniformly near-black with a faint reddish vignette, from the
title backdrop onward. A faint vignette on a near-black frame means
the tonemap composite is running and its input radiance is near zero.
Suspects are ranked by fit to that symptom.

### 1. NaN lean from the new title-screen dt gate (strongest fit)

Evidence chain, all in the diff:

- main.js:292 to 293 adds `let started = !!SHOT` and a canvas click
  listener. main.js:322 to 323 adds `const gameDt = started ? dt : 0`
  and passes gameDt into character.update. Before the first click,
  the controller receives dt exactly 0 every frame.
- controller.js:166 sets `const h = Math.min(dt, 1 / 30)`, so h is 0.
  Lines 211 and 212 divide by h with no guard:
  `this.acceleration.x = (this.velocity.x - this.prevVelocity.x) / h`.
  That division is inherited from the reference controller, where dt
  was always a real frame time. The new gate is what feeds it zero.
  Note velocity.y one line earlier got a guard in the rewrite
  (`h > 0 ? ... : 0`); acceleration did not.
- 0/0 gives NaN, or a nonzero numerator over 0 gives Infinity.
  Either poisons latAcc, then leanWant at controller.js:220, then
  this.lean and this.carve through dampAsym at lines 227 and 228.
  expDamp in camera.js:391 is `target + (cur - target) * exp(-rate * dt)`,
  so a NaN target stays NaN at any dt, including later real frames
  after the click. The poison is permanent for the session.
- main.js:338 passes character.lean into rig.update with real dt.
  camera.js:280 sets rollTarget from lean, line 281 damps this.roll
  toward it, line 369 writes roll into cam.rotation. A NaN roll
  makes the view matrix NaN. Every vertex in every system projects
  to NaN clip space, the beauty pass writes nothing, and post
  composites near-black with its vignette, grain and lift still
  drawing. DOM HUD updates before render and stays alive. That is
  the reported symptom, item for item.
- Why QA missed it: ?shot=1 sets started true at boot, so the
  screenshot harness (scripts/screenshot.mjs gates use ?shot=1 and
  ?shot=boost) never runs the zero-dt path. ?safe=1 does not fix
  it either, because safe mode changes settings values and hides
  worm and props, while gameDt stays 0 until click. A black safe
  mode is predicted by this suspect, so safe mode cannot clear it.

Falsifier: log character.lean and rig roll on the first frames
before click, or load with ?shot=1. Finite lean, or a black shot
mode frame, kills this suspect. Fix direction, for the owning dept:
guard the acceleration division with h > 0, or pass real dt to the
controller and gate only the timer and objectives.

### 2. StandardMaterial pipeline family, first compile inside live frames

Evidence: zero stock materials in the reference; objectives.js:280
and props.js:80 add StandardMaterial with disableLighting and
emissive colour, in a scene with no stock lights. Main constructs
both after the post chain and calls no warmUp or whenReady on their
materials, unlike worm, figure, spray and terrain, which all warm
up behind the loading screen. First compile lands in the three
warm-up scene.render() frames or later.

Fit: weaker than suspect 1. A slow compile pops meshes in late. To
black the whole frame, the effect would need to fail or throw inside
scene.render() while DOM updates, which run earlier in the loop,
keep the HUD alive. Possible, and it needs a console error as
witness. Falsifier: clean console on the failing machine, or black
frame with props toggled off in the debug panel.

### 3. Objectives stacked at origin through warm-up, TAA history poison

Evidence: objectives constructor scatters marker records; mesh
positions are first written in update. Cores, halos, 42 m beacon
columns and rings sit at world origin, at the spawn point, through
the three warm-up renders. Fit: poor for sustained black. The stack
is bright orange and the first loop frame repositions everything
before render. It can poison TAA history for early frames and it
wastes the warm-up frames as a sanity check. Listed because the
diff makes it certain, and because it can confuse visual QA.

### 4. Sky LUT chain: dust atmosphere, rebake trigger, ground bounce

Evidence: atmosphere.wgsl gains a dust layer and stronger Mie
extinction, sky.js lowers ground albedo and adds a dirty trigger on
sunScale and sunTempWarm with _last values initialised to -1, so
the first update marks dirty. If the sky bake shader failed to
compile, the LUT stays black, SH ambient dies, aerial perspective
converges the far field onto black, and the skybox draws near-black
apart from disc and veil terms added in sky.fragment.

Fit: partial. Direct sun on near terrain does not read the LUT, so
near sand should stay lit under a dead LUT. Uniform black including
the near field needs a second failure. Falsifier: hide the skybox
in the debug panel; lit near terrain with black far field convicts
this chain, black near terrain clears it as sole cause.

### 5. Tonemap additions: vignette, grain invRes, warm grade

Evidence: new uniforms warmGrade, aspect and invRes are declared in
tonemap.fragment.wgsl, listed in postChain.js composite uniforms,
and set every frame. invRes starts at Vector2(1, 1) and is set to
1/w, 1/h in update, so the grain division input.vUV / invRes has no
zero divisor in normal flow. Vignette maths is bounded and centre
safe. Warm grade multiplies by values near 1. Fit: poor. This pass
can tint, darken corners and add grain. The diff gives it no path
to multiply a healthy frame to near-black, and the visible faint
vignette in the symptom says this pass is alive and receiving
near-zero input.

### 6. Settings, sun and exposure retune (cleared by the numbers)

exposure 0.105 to 0.15, sunIntensity 4.2 to 4.6, sunElevation 13 to
17 degrees, ambientIntensity 1.0 to 1.05, fogDensity 0.0072 to
0.0088 with fogStart 24 to 32. Sand albedo near 0.62/0.44/0.24
against snow near 0.85. Net effect is a darker surface under a
brighter sun at higher exposure. Nothing here approaches zero, and
safe mode restores reference values for anyone who wants the test.
Resolution scale 0.85 and halved far shadow cascades cost sharpness
and shadow detail. They cannot black a frame.

### 7. Worm mesh or props covering the camera (cleared by geometry)

Worm head radius is about 1.85 m at about 15 m ahead of the rider,
tail tapers to 0.08 m, camera arm defaults to 16 m. Props keep a
clear corridor and 15 m minimum scatter. Beacon columns are tall
and alpha blended with depthWrite off. Worm warm-up awaits beauty,
depth and prepass materials with whenReady, so a worm WGSL compile
error would hang boot and land on the failure screen, which
contradicts a live HUD. No new mesh fills the screen at spawn.

## Bisect order the diff supports

1. Load ?shot=1. Desert visible points straight at suspect 1, since
   shot mode is the one path that never feeds dt 0 to the controller.
2. Log character.lean, character.carve and camera roll before first
   click. NaN confirms suspect 1 with no code change.
3. Read the debug panel last error line. A StandardMaterial effect
   error promotes suspect 2.
4. Toggle props off, then worm off, then post off, in the debug
   panel. Each toggle splits one suspect family.
5. Treat ?safe=1 as a settings and new-systems test only. Under
   suspect 1 it stays black, so a black safe frame carries no
   information against the NaN theory.

## Closing note

The conversion is disciplined in the places diffs usually break:
no deletions, registry additive only, dependency versions frozen,
uniform contract intact, DOM ids intact, frame order preserved.
The one place a new behaviour met an old assumption is the dt gate
in main.js meeting the unguarded division in controller.js. History
says that seam is where the black scene lives.
