# R7-095 Max shaders staging: warmUp and uniform auditor

Scope: staging plan only. Zero source files edited. Gate state per
PROGRESS.md round 7: Step 2b palette trim plus Step 3 UI reskin PASSED
in Anthony Chrome 19:01 HKT Dec 20 2026, sand dunes, golden ridges,
hooded character, footprint track, no black scene. Step 4a stillsuit
palette pushing now, gate pending. Step 5 wake and Step 6 spells also
pushing, gates pending. Max shaders land last, after those gates.
Exposure stays frozen at 0.105 until its own dedicated gate. This note
re-ranks r6-orig-09 with that freeze applied and audits every diff
against the warmUp chain and the uniform wiring.

## Teach-back: original code

### warmUp chain
`src/main.js` lines 170 to 203 run one sequential warm-up behind the
loading screen at phase 0.78. Order: `shadows.update` and
`sky.render(rig, 0)` prime uniforms first, then `terrain.warmUp()`,
`terrain.update(...)`, `figure.update(0)` plus `figure.sync(...)`,
`figure.warmUp()`, `spray.update(0, ...)` plus `spray.warmUp()`,
`wake.warmUp()`, `spells.warmUp(x + 3, y, z + 3)`,
`whenReady(sky.material, "sky material", [sky.mesh, false])`,
`depthPass.warmUp()`, `post.update(0, 0, rig.distance)`, then a loop
over `post.passes` with `whenReady(passes[i], "post:" + name)`. Phase
0.92 then renders 3 real frames so every render target allocates and
every pipeline binds once, and `spells.finishWarmUp()` runs only after
those frames, since spell meshes must stand through them for their
pipelines to exist. Each system warmUp awaits `whenReady` per material
with its mesh: terrain beauty, prepass and 3 depth materials in
`src/terrain/terrain.js` lines 215 to 230; body, cloth, fur plus depth
and prepass variants in `src/character/character.js` lines 493 to 510;
water and crystal materials in spells; wake, spray, deform targets and
depth pass likewise. `src/core/gpuUtil.js` lines 20 to 48: `whenReady`
polls `isReady` on animation frames, rejects on a throw, and rejects
after 25000 ms with a message naming a WGSL compile error as the usual
cause. A compile failure therefore surfaces at boot, behind loading,
with a labelled timeout. Sky LUT bake shaders gate the same way in
`src/render/sky.js` lines 227 to 228 inside `solve()`.

### Uniform wiring pattern
Three places must agree per uniform: the WGSL declaration, the JS
uniform name list at material construction, and a setter call every
frame or at bind time. Terrain beauty list sits in
`src/terrain/terrain.js` lines 95 to 112, including `glintIntensity`
and `glintGrazing` on line 104 and a `...SPELL_LIGHT_UNIFORMS` spread
on line 110. Setters run in `terrain.update`, lines 309 to 310:
`m.setFloat("glintIntensity", S.glintIntensity)` and the matching
`glintGrazing` line, fed from `src/core/settings.js` lines 47 to 48,
values 0.55 and 0.72. Sky list sits in `src/render/sky.js` lines 119
to 137, including `cloudAmount`; WGSL declares `uniform cloudAmount:
f32` at `src/shaders/sky.fragment.wgsl` line 16; the setter hardcodes
`m.setFloat("cloudAmount", 0.35)` in `sky.render`, and the cirrus mix
literal `cloud * 0.62` sits at sky fragment line 198. Post composite
uniform list sits in `src/post/postChain.js` lines 169 to 171
including `exposure`, `contrast`, `bloomAmount`; setters live in
`composite.onApply` lines 321 to 336, reading `S.exposure`,
`S.contrast`, `S.bloomStrength` from settings lines 96 to 98, values
0.105, 1.14, 0.22. Bloom prefilter curve is computed in
`postChain.update` with threshold `th = 3.0` and `knee = 1.4`, fixed
literals, uploaded through `bloomA.onApply` as `curve`. Scarf
transmission rides the character slot table `PARAMS` in
`src/character/character.js` line 85, slot 5 value
`[0.25, 0.60, 0.12, 1.00]`, flattened into `_matParams` at line 145.
Shading terms themselves: glints in `src/shaders/lib/shading.wgsl`
lines 108 to 201, two hash octaves, grazing gate
`pow(1.0 - NdotV, mix(1.5, 5.0, grazeGate))`, sun gate fading in from
NdotL 0.02. Sky cirrus is 4-octave `fbmd`, faded at horizon and zenith,
mixed at line 198. Character back-scatter lives in
`char.fragment.wgsl` per r6-orig-09, slot transmission times
`sssStrength`.

### Auditor verdict on the wiring
Every ranked diff below reuses an existing uniform, an existing setter
and an existing material. Zero new uniforms. Zero new materials. Zero
warmUp changes. Zero new identifiers. That keeps compile risk near
zero and keeps the boot gate exactly as proven in the Step 2b plus
Step 3 screenshot. Grep of `src/` finds zero `StandardMaterial` and
zero `PBRMaterial` uses, so the stock material trap from
SNOWFLOW_NOTES.md stays absent. Two setter-type traps already handled
in original code and worth copying in any future uniform work:
`sky.bake()` uses `setColor3` for `groundBounce` because `setVector3`
on a Color3 reads undefined fields and writes NaN into the uniform
buffer, comment at sky.js lines 280 to 283; shadow cascade matrices
upload through `bindMatrixArray` in gpuUtil.js lines 74 to 80, writing
the caller array into the `_matrixArrays` slot after `_checkUniform`.

## Ranked exact numeric diffs, gate order

Each diff: own commit, own push, own Anthony Chrome screenshot gate,
ultra preset, same viewpoint. Costs are structure estimates from
r6-orig-09 and r5x-b10 shares: terrain beauty 28 to 40 percent of GPU
frame, post 15 to 25 percent, shadow cascades 8 to 14 percent at
1080p ultra. VM holds no WebGPU adapter, so confirm ms on the overlay
at each gate.

### Gate M1: sand glints, settings only
File `src/core/settings.js`:
- Line 47: `glintIntensity: 0.55` to `glintIntensity: 0.40`
- Line 48: `glintGrazing: 0.72` to `glintGrazing: 0.80`
Uniform audit: names already in terrain list line 104, setters lines
309 to 310, WGSL params `intensity` and `grazeGate` in `snowGlints`.
warmUp audit: terrain material already gated, value change only.
Cost: ~0 ms. Same two hash octaves, tighter grazing exponent exits
earlier through the `gate <= 0.001` early return. Watch: sand albedo
darker than snow makes equal glint energy read stronger, hence the
cut to 0.40; grazeGate 0.80 moves exponent mix toward 5.0, sparkle
concentrates at grazing view.

### Gate M2: sky dust probe, sky only
Files `src/render/sky.js` and `src/shaders/sky.fragment.wgsl`:
- sky.js `sky.render`: `m.setFloat("cloudAmount", 0.35)` to
  `m.setFloat("cloudAmount", 0.28)`
- sky.fragment.wgsl line 198: `cloud * 0.62` to `cloud * 0.45`
Uniform audit: `cloudAmount` already declared line 16, listed in
sky.js, set every frame in `sky.render`, and primed before warmUp by
`sky.render(rig, 0)` at main.js line 172. The 0.62 literal is a plain
numeric edit inside an existing expression, zero new identifiers.
warmUp audit: sky material gated at main.js line 184, unchanged.
Cost: ~0 ms. Same 4-octave `fbmd`, sky pixels only, thinner mix.
Watch: horizon warmth and ridge haze must hold; zenith stays clean.
A true horizon dust band needs new logic and waits for its own later
step with its own uniform and warmUp review.

### Gate M3: scarf translucency, character slot only
File `src/character/character.js`:
- Line 85 slot 5: `[0.25, 0.60, 0.12, 1.00]` to
  `[0.25, 0.60, 0.22, 1.00]`
Sequencing watch: Step 4a stillsuit palette edits this same file and
its gate is still pending. M3 waits until Step 4a passes, so a scarf
regression and a suit regression stay separable. Uniform audit: slot
table already flattened and uploaded, zero wiring change. warmUp
audit: body, cloth and fur materials already gated lines 493 to 496.
Cost: ~0 ms. Back-scatter term already runs, scalar lift only.
Watch: backlit scarf edge glow versus robe silhouette washout.

### Gate M4: post contrast probe, exposure held
File `src/core/settings.js`:
- Line 97: `contrast: 1.14` to `contrast: 1.12`
- Line 96 `exposure: 0.105` stays frozen. Line 98
  `bloomStrength: 0.22` stays held.
Uniform audit: `contrast` already in composite list line 169 and set
in `composite.onApply` line 323. warmUp audit: every post pass
already gated in the main.js loop lines 187 to 190. Cost: ~0 ms,
scalar in the composite pass. Watch: crest detail on lit sand,
shadow hue warmth, bloom halo size around sun and glints. Holding
exposure and bloom fixed keeps this gate readable as a contrast-only
signal ahead of the exposure gate.

### Parked: exposure gate, separate approval
r6-orig-09 Diff A proposed `exposure: 0.105` to `0.14`. That diff
stays parked until its own gate, after M1 to M4 pass and after Step
4a, 5 and 6 gates pass. Coupling watch for that day: bloom prefilter
threshold `th = 3.0` in postChain is a fixed literal in linear scene
units, and `bloomAmount` adds inside composite after the exposure
multiply, so an exposure lift changes bloom weight relative to the
tonemapped field. Judge glow at the exposure gate before touching
`bloomStrength`. Sun azimuth 118, elevation 13.0, intensity 4.2 stay
frozen through every Max gate.

### Parked: worm skin
Zero worm files exist in the clean tree. Skin lands with worm
geometry, copying the char material contract from r6-orig-09: custom
WGSL ShaderMaterial, slot id and baked occlusion in aux channels,
wrapped diffuse, back-scatter, sheen, sky LUT tap, shared shadow
lookup, aerial perspective last. Auditor requirements for that day:
uniform list plus per-frame setters plus WGSL declarations in one
diff, `whenReady` gate added to the main.js warm-up sequence behind
loading, depth and prepass materials gated too if the worm casts,
zero stock materials. Cost: coverage bound, one sky tap plus shadow
taps per worm pixel, small at distance, large in a close breach shot.

## Risks and watch items

- NaN dt: main.js line 212 sets `dt` to 0 under `freezeTime`, and
  warm-up calls `figure.update(0)`, `spray.update(0, ...)` and
  `post.update(0, 0, ...)` by design. The NaN guard commit 4ebf2bc
  clamps the only dt division in the controller. Max diffs M1 to M4
  touch zero loop code, so NaN exposure stays at the proven level.
  Any future Max work touching the loop rechecks dt before commit.
- NaN uniforms: wrong setter type writes NaN silently, per the
  `groundBounce` comment in sky.js. M1 to M4 change literal values
  inside existing correct setters, so this trap stays closed. Future
  uniforms copy the setter type from a neighbouring uniform of the
  same WGSL type.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common, varying outside Babylon dialect stay banned as
  identifiers. M1 to M4 add zero identifiers, compile risk near zero.
  The sky fragment edit changes one literal inside `cloud * 0.62`,
  keeping every existing name.
- warmUp gaps: a material first compiling inside a render frame
  freezes play and can hide a compile error behind a black canvas.
  M1 to M4 add zero materials, so the proven chain covers them. Any
  new material joins the main.js sequence before the 3 warm frames,
  with a labelled `whenReady` call and its mesh argument.
- Stock materials: scene holds zero stock lights. New surfaces use
  custom WGSL with shared sky and shadow paths. Grep confirms zero
  stock material uses today.
- Uniform drift: a renamed WGSL uniform with a stale JS list entry
  fails silently toward a zero value. M1 to M4 rename nothing.
  Future uniform work edits WGSL, JS list and setter in one commit
  and greps all three names before push.
- Stacking on ungated work: Step 4a, 5 and 6 gates are pending.
  Max diffs start only from a green commit, one at a time, so each
  screenshot verdict maps to exactly one diff.
- Glitter and washout: glint gates loosened in the wrong direction
  turn sand into glitter; scarf transmission past 0.22 risks robe
  washout; cirrus thinning past the M2 values risks a bare zenith.
  Each gate judges one of these in isolation.

## Screenshot gate criteria

Player POV in Anthony Chrome, ultra preset, same viewpoint per diff,
boot through loading screen each time.
1. Boot completes: loading phases finish, zero 25 s whenReady
   timeout, scene renders terrain, sky, character, shadows.
2. M1: glints sparkle looking across the slope, stay sparse looking
   down, zero shimmer carpet mid-distance, footprint track visible.
3. M2: horizon reads dusty and warm, ridge feet melt into haze,
   zenith stays clean, golden ridges hold.
4. M3: backlit scarf edge glows warm, stillsuit silhouette and
   Step 4a palette hold.
5. M4: lit sand holds crest detail, shadows keep warm hue, sky
   gradient holds, bloom stays a soft halo, exposure look unchanged
   apart from contrast.
6. Ride downhill with W each gate: track forms, camera follows,
   HUD live, no black scene at title, click or ride.
7. Overlay GPU ms recorded per gate, median and p99 noted against
   the prior green.

## Revert point

Proven green: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8 plus
Step 3b commit d9bf293, screenshot gate PASSED Dec 20 2026. Step 4a
commit c0f3038 and Step 5 commit eb53fd1 sit ahead of that green with
gates pending, so Max work rebases its start onto whichever commit
last passed a screenshot gate when M1 begins. Each Max diff reverts
alone to the prior green commit on any break, values only, so revert
is a single-commit undo with zero wiring residue.
