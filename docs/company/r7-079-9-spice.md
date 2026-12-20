# r7-079 Step 9 spice loop plus HUD, cross-check against r6 notes

Role: cross-checker. Sources read fresh: SNOWFLOW_NOTES.md, PROGRESS.md,
src/main.js, index.html, src/core/input.js, src/core/loading.js,
src/core/gpuUtil.js, src/character/controller.js, src/shaders/registry.js,
src/shaders/lib/spellLights.wgsl, src/spells/spellLights.js,
src/spells/spellSystem.js, and r6 spice notes a-07, b-07, c-07, d-07,
e-07, f-07, g-07. No source files edited.

## Verdict

GO with the split shape from r6 c-07, e-07, f-07: 9a started flag plus
dt guard plus HUD clock, 9b custom WGSL markers, 9c loop wiring and
collect rules. Each slice gets its own commit, push, screenshot gate.
Hold Step 9 until Steps 4a, 5, 6 gates pass and Steps 7 and 8 land,
per the PROGRESS.md sequence. Step 2b plus Step 3 gate passed Dec 20
19:01 HKT, so the base under Step 9 is green at that point.

## Cross-check: where r6 agrees, where r6 splits, resolution

Agreed in every r6 spice note, keep frozen:

- Values: 5 blooms, goal 12 spice, clock 120 s, collect radius 7 m,
  first scatter 45, 72, 100, 128, 156 m, respawn band 95 to 175 m,
  cone plus or minus 0.55 rad, recycle past 280 m, hover 2.4 m.
- Markers: one custom WGSL pair, spice.vertex.wgsl plus
  spice.fragment.wgsl, uniforms worldViewProjection and glowColor,
  one preallocated Vector4 per material bound once with setVector4,
  mutated in place per frame. Cores group 1, alpha parts group 2.
- Alpha recipe as one set: needAlphaBlending true, alphaMode
  ALPHA_COMBINE, needAlphaBlending returning true, disableDepthWrite
  true. Spelling is disableDepthWrite, per r6 f-07.
- HUD root z 40, pointer-events none, under hint z 50, boot z 100,
  nogpu z 200. HUD owns zero clock state.
- warmUp awaited behind boot, markers placed before warm frames, one
  burst slot standing through the 3 warm frames, finishWarmUp after.
- Collect check before clock tick, so a final-frame collect wins.

Split 1, one commit versus three: a-07, b-07, d-07, g-07 propose one
commit. c-07, e-07, f-07 propose three gated slices. Resolution:
three slices. SNOWFLOW_NOTES safe diff rules say one system at a
time with its own gate. Step 9 adds a clock, a shader family, and
collect logic in one landing under the one-commit shape, which
repeats the old failure shape f-07 names.

Split 2, started wiring: a-07 edits src/core/input.js with an
onFirstClick hook. b-07, c-07, e-07, f-07, g-07 add a canvas click
listener in main.js and leave input.js untouched. Resolution: canvas
listener in main.js. Fewer files touched, input.js stays byte-stable,
boot at z 100 swallows load-time clicks, hint and HUD both carry
pointer-events none so the start click reaches the canvas. The same
click also requests pointer lock through the existing input handler.

Split 3, dt guard shape: a-07 guards dtMs with a fallback of 16.7,
c-07 floors dtMs at 1, e-07 floors gameDt, b-07 and g-07 add zero dt
guard. Resolution: a-07 shape, placed in 9a. Reason below.

Stale r6 premise, corrected from the current tree: r6 notes describe
controller.js h as Math.min(dt, 1/30) with division by h at lines
142 to 143, so dt 0 poisons lean, carve, camera roll. The current
tree already carries the NaN guard from PROGRESS.md commit 4ebf2bc:
h equals Math.min(Math.max(dt, 1/240), 1/30). Division by zero in
the controller is closed. Two gaps remain open. First, dtMs NaN
still flows through: Math.max with NaN yields NaN, so h goes NaN
and the black scene path reopens through a clock jump. The a-07
dtMs guard closes that, since NaN fails the above-0 test. Second,
S.freezeTime still sets dt 0 in main.js. Controller survives dt 0
now, other systems keep original behaviour, gate runs keep
freezeTime off, freeze handling stays its own later diff.

## Teach-back of original code

Main loop, src/main.js: registerShaders runs before scene build.
Scene ambient is black, zero stock lights, every material computes
its own lighting. Warm-up block awaits terrain, figure, spray, wake,
spells, sky, depth pass, post passes, then renders 3 real frames,
then spells.finishWarmUp. engine.runRenderLoop starts after warm-up,
loading.done runs after loop start, so the world runs before any
click. Loop computes dtMs from performance.now, caps dtMs at 100,
sets dt to 0 under freezeTime else dtMs over 1000, then feeds dt to
character, figure, contact, rig, post, sky, shadows, spells,
terrain, wake, spray, then scene.render. No started flag, no timer,
no game layer exists today. Grep confirms zero StandardMaterial,
zero PBRMaterial, zero objectives code in src.

Hint DOM, index.html plus src/core/loading.js: canvas id view, hint
id hint at z 50 bottom centre, pointer-events none, opacity 0 until
class show, boot id boot at z 100 with boot-bar and boot-phase,
nogpu at z 200. loading.js reads boot-bar, boot-phase, boot, hint
once at module load. done fills the bar, waits 360 ms, adds gone to
boot, adds show to hint, removes boot and hides hint after 6 s.
Current hint text carries Step 6 names: click to look, wasd to move,
1 surge, 2 lash, 3 blow, 4 shards, 5 devil, f1 settings. PROGRESS
flags hint text as a minor watch item from the Step 2b plus Step 3
gate, so HUD text must stay short and clear of the hint line.

Spell light pool, src/spells/spellLights.js plus
src/shaders/lib/spellLights.wgsl: fixed pool of 4 slots, two
preallocated Float32Arrays, count reset by begin each frame inside
spells.update, spells declare lights during their update, add drops
silently once the pool is full, consumers receive the pool through
lights.apply after the last declaration. Consumers today: terrain,
figure body, figure cloth, wake, spray, registered through
spells.addConsumers in main.js. WGSL side declares spellLightPos,
spellLightCol, spellLightCount arrays of 4 and loops with a count
gate. Step 9 markers stay out of this pool. Five blooms exceed four
slots, marker declarations would steal slots from live spells in
declaration order, and pool membership would couple marker code to
spells.update ordering. Marker glow comes from glowColor values
above 1.0 feeding bloom through the HDR target, the route every r6
note already specifies. A collect-burst ground light through the
pool is a later step with its own gate and a slot priority rule.

Registry, src/shaders/registry.js: imports at top, SHADERS map keys
follow nameVertexShader and namePixelShader, crystal pair sits at
imports lines 57 to 58 and entries lines 119 to 120. A spice pair
joins beside crystal with two imports and two entries.

gpuUtil whenReady polls isReady per frame, rejects after 25 s with a
label naming WGSL compile error as the likely cause. Warm-up turns
a shader typo into a loud boot failure with the label attached.

## Exact proposed plan

### 9a: started flag, dt guard, HUD clock shell

Files: src/main.js edits, new src/game/hud.js, new
src/game/objectives.js holding clock and count state only, markers
arrive in 9b.

| File and area | Old value | New value |
| --- | --- | --- |
| src/main.js imports near line 35 | whenReady import ends the list | add Objectives and Hud imports |
| src/main.js after overlay build, before initInput near line 165 | overlay then initInput | construct objectives with scene and terrain, construct hud, add let started = false, add canvas click listener setting started true |
| src/main.js loop dt cap near line 211 | if (dtMs > 100) dtMs = 100; | if (!(dtMs > 0)) dtMs = 16.7; else if (dtMs > 100) dtMs = 100; |
| src/main.js loop after time += dt | pollInput follows | add const gameDt = started ? dt : 0; then objectives.update(gameDt, character.position, character.facing); then hud.update(objectives.spice, objectives.goal, objectives.timeLeft, started); |

World systems keep receiving dt exactly as today, before and after
click. gameDt reaches objectives and HUD only. Grep proof at gate:
gameDt appears only in those two call lines plus objectives internals.

HUD DOM plan, src/game/hud.js: JS creates one fixed root, id hud,
inset 0, z 40, pointer-events none. Spice count top left, timer top
centre, message centre. Colours read the existing root vars --frost
and --accent from index.html, so HUD matches the Step 3 reskin with
zero new palette values. update paints textContent only when the
string changes. Pre-click text: 0 / 12, 2:00, click to start.
index.html stays untouched in 9a, boot ids stay frozen. Compass
waits for its own later diff, per r6 c-07 and f-07, since timer and
compass strip collide at top centre.

### 9b: custom WGSL markers

New src/shaders/spice.vertex.wgsl, whole file:

```wgsl
attribute position: vec3f;
uniform worldViewProjection: mat4x4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.position =
        uniforms.worldViewProjection * vec4f(vertexInputs.position, 1.0);
}
```

New src/shaders/spice.fragment.wgsl, whole file:

```wgsl
uniform glowColor: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    fragmentOutputs.color = uniforms.glowColor;
}
```

Registry: spiceVert and spiceFrag imports after crystal imports,
spiceVertexShader and spicePixelShader entries after crystal
entries. Objectives marker factory builds ShaderMaterial with
vertex spice, fragment spice, attributes ["position"], uniforms
["worldViewProjection", "glowColor"], shaderLanguage WGSL. Alpha
below 1 at build time adds the alpha recipe set. Blend variant is
fixed at build time, burst materials build at alpha 0 and animate
glow.w upward, cores build at alpha 1 and stay opaque, zero pipeline
rebuilds mid run. Markers skip shadow casting, depth prepass
registration, and spell light pool membership in 9b, per r6 e-07.
main.js warm-up block gains await objectives.warmUp() before the 3
warm frames and objectives.finishWarmUp() beside
spells.finishWarmUp(). Constructor scatters blooms and writes mesh
positions before warmUp, so warm frames draw markers at real
positions and TAA history stays clean at spawn.

### 9c: loop wiring and collect rules

Objectives update order per frame: pulse animation from accumulated
time, collect check inside 7 m horizontal radius while started,
respawn ahead inside the cone and band, recycle past 280 m, clock
tick by gameDt last. Win at 12, timeup at 0, clock freezes in both
end states. Restart key R resets count, clock, scatter, and started
returns to false so the next run waits for a fresh click, per r6
e-07. Escape drops pointer lock, started stays true, clock keeps
running, pause rule is a later step. Spawn and respawn bearings use
character.facing with sin and cos, heights from terrain.heightAt
plus 2.4 m hover, positions clamped inside the play area.

## Risks

- NaN: controller division is guarded in the current tree. Remaining
  paths are dtMs NaN from a clock jump, closed by the 9a dtMs guard,
  and gameDt leaking into a world system, closed by the grep proof
  plus gate shots on the real click path. Objectives code divides
  by gameDt in zero places, clock maths is subtraction and compare.
  Shot mode bypass hid the original black scene, so gate shots run
  load, wait, click, ride in Anthony Chrome.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common, varying outside Babylon dialect stay banned
  as identifiers in both spice WGSL files and in uniform names.
  Proposed names position, worldViewProjection, glowColor, main are
  clean. Grep both files for the banned list before build. One
  reserved word kills compile, warmUp rejects after 25 s, boot
  screen names the label.
- warmUp: every marker material variant awaits whenReady behind
  boot, markers visible through the 3 warm frames, burst slot 0
  standing so the alpha pipeline draws, finishWarmUp retires it.
  Skipping any part moves first compile into a live frame or the
  first collect, with a hitch or throw over a live HUD.
- Stock materials: zero StandardMaterial, zero PBRMaterial, zero
  new lights across Step 9. Grep src after each slice, require zero
  hits. Scene holds zero stock lights, stock material pattern is
  root cause 3 in SNOWFLOW_NOTES.
- Uniform contract: glowColor appears in WGSL, in the JS uniforms
  list, and in the setVector4 call, one spelling in three places.
  worldViewProjection appears in WGSL and the uniforms list, Babylon
  binds it from the mesh transform. A missing list entry yields a
  silent zero value, so review checks both lists side by side.
- Spell light pool contention: markers stay out of the 4-slot pool
  in Step 9, reasoning in the teach-back above. Adding marker
  lights later needs a priority rule plus its own gate, since add
  drops silently when the pool fills and spells already claim up to
  two slots each.
- HUD false proof: HUD is DOM, a live timer over a black canvas
  happened before. Gate shots judge terrain, character, markers,
  and HUD in one frame. HUD alone passes nothing.
- Click races: boot covers the canvas during load, so a load click
  leaves started false. First canvas click sets started and requests
  pointer lock together. HUD and hint pointer-events none keep the
  click path clear.
- Origin stack: marker positions written in the constructor, before
  warmUp, so no marker pile flashes at spawn and TAA history stays
  clean.

## Screenshot gate criteria

Player POV in Anthony Chrome, fresh load, real click path, one set
per slice. Every shot shows a live 3D scene. HUD over black fails
at once.

9a gate:
1. Load, wait 10 s, zero clicks: sand dunes, golden ridges, hooded
   character, HUD reads 0 / 12 and 2:00, hint line readable.
2. Second shot 10 s later, still zero clicks: timer still 2:00.
   This pair proves the started flag.
3. Click once, ride W 5 s: pointer locked, timer below 2:00,
   footprint track behind character, camera following, scene lit.

9b gate:
1. First frame after boot: five bloom markers in a chain ahead,
   cores bright, beacons rising, rings on sand, terrain lit behind.
2. Ride toward nearest marker 5 s: marker grows, track forms, zero
   origin stack flash at spawn, zero black frame.
3. Cast key 3 Spice Blow beside a marker: spell effect and marker
   both read clearly, marker glow holds, scene stays lit. This shot
   proves markers coexist with the spell light pool untouched.

9c gate:
1. Ride through first bloom: HUD reads 1 / 12, burst ring and flash
   visible in the collect frame or the next frame, fresh beacon
   ahead inside the cone.
2. Escape, click again: scene live, timer kept its value, zero
   black frame, markers still placed ahead.
3. Press R: HUD returns to 0 / 12 and 2:00, clock holds until the
   next click.
4. Console beside every set: zero WGSL errors, zero whenReady
   timeout labels, zero stock material warnings. Grep proof filed
   with the shots: StandardMaterial zero hits, gameDt confined to
   objectives and HUD lines.

Fail signs across all slices: black canvas with live HUD, clock
falling pre-click, markers missing or square black, boot stuck at
compiling pipelines, hint or HUD text unreadable over bright sand.

## Revert point

Record the pushed green hash in PROGRESS.md before 9a lands, then
each slice lands as one commit with its own push. On any gate
failure, revert that slice commit whole, redeploy the prior green
build, keep zero partial pieces. Known anchors from PROGRESS.md:
Step 1 green 25e6800, Step 2 538e17a, Step 2b cbfb94a, Step 3
86ed9a8, Step 4a c0f3038, Step 5 eb53fd1, Step 6 pushing with hash
still to record. Local git in this tree shows a single Init commit
5450397 with a dirty working tree, so the revert hash must come
from the pushed remote at apply time, recorded in PROGRESS.md
before the diff lands.

## Files touched

- docs/company/r7-079-9-spice.md, this note only. No source files
  edited.
