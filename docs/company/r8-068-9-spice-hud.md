# r8-068 Step 9 spice loop plus HUD

Role: employee 68, topic 9-spice-hud. Note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-071 and r7-075 spice notes,
src/main.js, index.html, src/core/input.js, src/core/loading.js,
src/ui/overlay.js text cache lines, src/vfx/particles.js material block,
src/shaders/registry.js head, terrain heightAt and PLAY_RADIUS lines.

Gate state from PROGRESS.md: Steps 4a, 5, 6 passed Dec 20 19:19 to 19:22 HKT.
Step 4b commit eda2679, Step 7a 62bbbad, Step 7b 4a49a5f, Step 7c 71655e6
pushed with gates pending. Step 8 riding pushing with gate pending.
Step 9 starts after those gates pass, in PROGRESS order.

## Teach-back: original mechanism

Original Snow Flow has zero game loop. Zero score, zero timer, zero collect
items, zero persistent HUD. The pieces Step 9 can reuse are these:

- Boot DOM in index.html: canvas id view, hint, boot, boot-bar, boot-phase,
  nogpu. SNOWFLOW_NOTES.md lists these ids as load-bearing and frozen.
  Hint sits bottom centre, z-index 50, pointer-events none, opacity 0,
  class show fades it in. Boot z-index 100. Nogpu z-index 200.
  Palette vars already exist: --frost #f2e3c6, --frost-dim #b89a72,
  --accent #e07b2a, --ink #160e08.
- loading.js grabs boot-bar, boot-phase, boot, hint at module load.
  done() fades boot, adds show to hint, then after 6000 ms removes boot
  from the DOM and removes show from hint. Hint is a one-shot welcome,
  tied to load end, tied to zero player action.
- input.js: canvas click requests pointer lock when unlocked.
  pointerlockchange sets input.locked and drops held keys on unlock.
  Mouse look, surf, wheel gate on input.locked. WASD keys register
  regardless of lock, so the character can walk before first click.
  Click means pointer lock only. Zero code records that play began.
- main.js boot order: registerShaders() first, scene with zero stock
  lights and black ambient, sky, shadows, depth prepass, terrain,
  character at origin with y from terrain.heightAt(0, 0), figure, spray,
  contact, wake, spells, worm, spells.addConsumers(...), post, overlay,
  initInput. Warm-up block awaits every system warmUp plus whenReady for
  sky and post, then three real scene.render() frames, then
  spells.finishWarmUp(). Run loop registers before loading.done().
- Run loop dt: dtMs clamped to a 100 ms ceiling, dt = S.freezeTime ? 0 :
  dtMs / 1000, time += dt. Zero floor clamp. Zero started flag. World
  simulates behind the boot screen and before first click. This is
  SNOWFLOW_NOTES root cause 4, auto-start. A timer copied from time
  would run before click.
- Frame order: pollInput, character, play-area clamp, figure, contact,
  rig, post, sky, shadows, spells.update, terrain, figure.sync, wake,
  worm, spray, scene.render, overlay.update, endFrame. Spells run
  before terrain so spell brushes sit in staging when the deform pass
  runs. Overlay update runs after render.
- overlay.js is the F1 settings panel, z-index 80, hidden by default.
  It refreshes on a 250 ms accumulator and writes textContent only when
  the string changed, via its _txt cache. That cache pattern is the
  model for HUD writes. Overlay stays a debug tool. HUD is a separate
  always-on element under it.
- Spray in particles.js is the template for a later glow marker:
  ShaderMaterial, shaderLanguage WGSL, attributes ["position"],
  explicit uniforms list, explicit samplers list, renderingGroupId 2,
  alpha blending on, backFaceCulling false, disableDepthWrite true.
  Registry maps nameVertexShader and namePixelShader keys, and
  registerShaders() runs before any material constructs.
- Terrain grounding: terrain.heightAt(x, z) wraps heightfield.heightAt.
  PLAY_RADIUS is 620 in heightfield.js. Marker placement inside a
  60 m ring sits well inside the play area.
- dt history: dt 0 once fed the controller, acceleration divided by
  h equal to 0, lean and carve went NaN, camera roll inherited NaN,
  canvas went black while DOM stayed live. Controller now clamps h
  into [1/240, 1/30] before the division, NaN guard commit 4ebf2bc.
  SNOWFLOW_NOTES rule stands: clamp and damp pass NaN through forever,
  so every new system owes its own finite check.

## Top recommendation

Split Step 9 into 9a and 9b, each with own commit and own screenshot
gate. Ship 9a first: HUD DOM, started flag, spice count display at 0,
elapsed clock. Zero WGSL, zero materials, zero marker logic. 9b adds
collect markers after 9a passes. Reason: 9a proves the clock honesty
fix for root cause 4 with the smallest possible blast radius, and a
HUD fault can never black the canvas.

## Exact smallest next diff: Step 9a

Files: index.html, src/ui/hud.js new, src/main.js. Zero changes to
input.js, loading.js, overlay.js, spells, terrain, worm.

### index.html

Add CSS after the #hint.show rule, boot ids untouched:

- #hud: position fixed, top 18px, left 20px, z-index 60,
  display flex, gap 18px, font-size 11px, letter-spacing 0.24em,
  text-transform uppercase, color var(--frost),
  font-variant-numeric tabular-nums,
  text-shadow 0 1px 12px rgba(0, 0, 0, 0.8),
  pointer-events none, opacity 0, transition opacity 700ms ease.
- #hud.show: opacity 1.
- #hud-spice: color var(--accent).
- #hud-time: color var(--frost-dim).

Z-index 60 sits above hint 50, below overlay 80, below boot 100, so
boot covers HUD during warm-up and F1 panel covers HUD when open.
700 ms fade matches hint fade exactly.

Add markup right after the hint div, before the boot div:

    <div id="hud"><span id="hud-spice">spice 0</span><span id="hud-time">0:00</span></div>

Hint text stays byte-identical in 9a. The hold-2 lash wording from
PROGRESS is a separate UI slice with its own gate.

### src/ui/hud.js new

Class Hud, modelled on overlay _txt cache:

- Constructor grabs hud, hud-spice, hud-time by getElementById.
  Stores _spiceText and _timeText as empty strings.
- show() adds class show once, guarded by a _shown boolean.
- setSpice(n): value = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0.
  Text "spice " + value. Write textContent only on change.
- setTime(seconds): safe = Number.isFinite(seconds) ? Math.max(0, seconds) : 0.
  total = Math.floor(safe), mins = Math.floor(total / 60),
  secs = total - mins * 60, text mins + ":" + String(secs).padStart(2, "0").
  Write textContent only on change.

Zero division by dt anywhere in this file. The only division is
total / 60 on a finite floored integer.

### src/main.js, four small hunks

1. Import beside Overlay import:
   import { Hud } from "./ui/hud.js";
2. Beside overlay construction:
   const hud = new Hud();
3. Before engine.runRenderLoop, beside let prev and let time:
   let started = false;
   let elapsed = 0;
4. Inside the loop, right after pollInput():
   if (!started && input.locked) { started = true; hud.show(); }
   const safeDt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
   const gameDt = started ? safeDt : 0;
   elapsed += gameDt;
   if (!Number.isFinite(elapsed)) elapsed = 0;
   hud.setTime(elapsed);

Every existing system keeps receiving dt exactly as today, so idle
animation behind the boot fade and before first click stays identical
to the gated build. Only the HUD clock reads gameDt in 9a. Later
gameplay systems read gameDt when they mean gameplay time.

Polling input.locked keeps input.js untouched and reuses the one
signal that already means the player clicked in. Pointer lock loss
after start leaves started true, so the clock keeps running through
an Esc pause. That matches a speedrun clock. Pause on unlock stays
an open choice for Anthony, with keep-running as the shipped default.

## Step 9b sketch, after 9a gate passes

Files: src/game/spice.js new, src/shaders/spice.vertex.wgsl new,
src/shaders/spice.fragment.wgsl new, src/shaders/registry.js,
src/main.js. Custom WGSL only, zero stock materials, scene has zero
stock lights so a stock material would render black.

- 12 markers, deterministic golden-angle placement: angle = i * 2.39996,
  radius = 18 + (i % 4) * 14 metres, y = terrain.heightAt(x, z) + 1.2.
  Deterministic placement keeps screenshot gates reproducible.
- One mesh, spray pattern: static quads, position = (markerIndex,
  cornerX, cornerY), renderingGroupId 2, alpha blending on, depth
  write off, backFaceCulling false. Scale 0 collapses the quad.
- Uniforms, JS list and WGSL declarations identical, setter for each:
  viewProjection, cameraPos, camRight, camUp, spicePos array vec4f 12
  holding x, y, z, scale, spiceTime f32, spiceGlow f32 value 1.0.
  Samplers: none. Registry gains spiceVertexShader and
  spicePixelShader entries before material construction.
- Fragment: radial falloff disc, bright core, emissive orange near
  --accent hue. Emissive output feeds the existing bloom pass.
  Depth test on, so dunes occlude markers.
- Collect on CPU with gameDt: squared XZ distance to character under
  2.2 * 2.2 collects, count increments, hud.setSpice(count), marker
  respawns 12 golden-angle steps further out, y re-snapped by heightAt.
- Warm-up: spice.update(0, rig.camera.position) then await
  spice.warmUp() inside the existing warm-up block, markers visible
  through the three warm render frames, whenReady with mesh argument
  same call shape as spray.
- Loop slot: after spells.update, before terrain.update, call
  spice.update(gameDt, rig.camera.position). Character position is
  final for the frame at that point. Terrain order stays untouched.
- Spell light pool stays untouched in 9b. Pool has 4 slots, spells
  fill them fast, and a marker light declared from main.js lands
  after the consumer upload inside spells.update, so contents and
  count disagree for a frame. Emissive only. A pool hook inside
  SpellSystem.update is a later separate diff if wanted.

## NaN guards

- 9a clock: safeDt finite check first, clamp into [0, 0.1] second.
  Clamp alone passes NaN through, so order matters. gameDt is 0
  before start and under freezeTime. elapsed re-checked finite every
  frame, reset to 0 on failure, so a poisoned value can never stick.
- Hud setters: setSpice and setTime each finite-check input and clamp
  at 0 before formatting. A NaN input renders spice 0 or 0:00, a
  visible wrong value the gate shot catches, with zero spread into
  the scene graph.
- Zero new division by dt or h. Zero normalise calls. Zero sqrt.
- 9b markers: update clamps h into [0, 1/30] after a finite check,
  pulse phase accumulates this._t += h, collect test uses squared
  distances, respawn maths uses fixed angles and radii, heightAt
  inputs stay finite inside PLAY_RADIUS 620. Marker positions get a
  finite check before upload into spicePos, scale forced 0 on
  failure, so one bad marker hides instead of poisoning the array.
- Controller h clamp from commit 4ebf2bc stays untouched. 9a feeds
  zero new values into controller, camera, or worm spine code.

## Gate screenshot needed

Anthony Chrome, player POV, live link, three shots for 9a:

1. Fresh load, zero click, wait past hint fade: dunes, character,
   worm and riding state as gated, HUD absent, no black scene.
   This shot proves the clock and HUD wait for the player.
2. Click, hold W three seconds: HUD top-left reading spice 0 and a
   timer under 0:10 counting up, character advanced, track behind.
3. Press Esc, wait five seconds, click again: timer kept counting
   through the pause, HUD still visible, F1 panel opens above HUD.

Any black scene, HUD visible before click, timer already high at
first click, or HUD covering the F1 panel fails the gate. Build
success alone never passes. HUD is DOM, so a live HUD over a black
canvas still fails, per the root cause 1 lesson.

9b gate later: markers visible at spawn, walk through one marker and
HUD spice reads 1 or higher, cast spell 3 near a marker with both
rendering and no black frame.

## Risks

- Timer honesty: elapsed starts at first pointer lock. WASD before
  click still moves the character, original behaviour, kept. A player
  could walk to a marker spot before starting the clock in 9b.
  Accept for v1, flag for Anthony if a strict run rule is wanted.
- HUD text size 11px with 0.24em spacing matches hint style. Small
  on a large screen is a style call, gate shot decides.
- Reserved WGSL words for 9b: patch, filter, pass, sample, type,
  match, move, final, common banned as identifiers, varying only in
  Babylon dialect. Use markerPos, corner, pulse, glowAmt, coreDist,
  falloff. This trap black-screened the project once already.
- Uniform drift in 9b: JS list, WGSL declarations, setters change in
  one commit. Grep each uniform name across spice.js and both WGSL
  files before push, three hits minimum per name.
- Alpha sorting in 9b: group 2 with depth write off matches spray
  and water. Markers behind wake may sort imperfectly. Cosmetic
  watch item in gate shot.
- Scope creep: win threshold, pause rule, marker lights, hint
  rewording each stay out of 9a and 9b. Each gets own slice if wanted.

## Revert point

Start 9a only after 4b, 7a, 7b, 7c, and 8 gates pass. Revert target
is the newest gated commit at that time. Inside Step 9, 9b reverts
to the 9a commit and 9a reverts to the pre-9a commit, each a single
git revert of its own commit. 9a touches index.html, one new file,
and four hunks in main.js, so revert restores the gated build
exactly. Local tree shows one Init commit with uncommitted step
changes, so pushed hashes in PROGRESS.md are the revert reference,
verified by the integrator at push time.
