# r8-061 Step 9 spice loop plus HUD

Employee 61, round 8, topic 9-spice-hud. No source files edited.
Sources read line by line: SNOWFLOW_NOTES.md, PROGRESS.md,
docs/company/r7-071-9-spice.md, docs/company/r7-075-9-spice.md,
src/main.js, index.html, src/core/input.js, src/core/loading.js,
src/vfx/particles.js, src/shaders/spray.vertex.wgsl,
src/shaders/registry.js, src/spells/crystals.js warmUp block.

Gate state from PROGRESS.md: Steps 4a, 5, 6 PASSED Dec 20 19:19 to
19:22 HKT. Step 4b commit eda2679, Step 7a commit 62bbbad, Step 7b
commit 4a49a5f, Step 7c commit 71655e6 pushed, gates pending. Step 8
riding pushing, gate pending. Step 9 starts after the Step 8 gate.

## Teach-back: original mechanism

Original Snow Flow has no score, no collect loop, and no play HUD.
Three DOM pieces exist, and Step 9 builds on each one.

1. Boot screen. index.html holds frozen ids view, boot, boot-bar,
   boot-phase, hint, nogpu. Boot sits at z-index 100, nogpu at 200,
   hint at 50. loading.js grabs boot-bar, boot-phase, boot, hint at
   module load. done() adds gone to boot, adds show to hint, then
   after 6000 ms removes boot from the DOM and removes show from
   hint. The hint is a one-shot welcome tied to load end.
2. Hint. Fixed bottom centre, pointer-events none, opacity 0, show
   class fades it in over 700 ms. Current text: click to look, wasd
   to move, 1 surge, 2 lash, 3 blow, 4 shards, 5 devil, f1 settings.
   PROGRESS.md records the lash finding: original Ribbon is a held
   cast, spellSystem polls spellHeld2, a tap gives a tiny puff by
   design. Hint wording candidate from PROGRESS: hold 2 lash.
3. Overlay. src/ui/overlay.js is the F1 settings panel, hidden by
   default. It refreshes readouts on a 250 ms accumulator and writes
   textContent only when the string changed, through its _txt cache.
   That write-on-change pattern is the model for HUD updates.

Input and loop facts that shape Step 9:

- input.js: canvas click requests pointer lock when unlocked.
  pointerlockchange sets input.locked and drops held keys on unlock.
  Mouse look, surf, and wheel gate on input.locked. WASD keys
  register with or without lock, so the character can walk before
  the first click.
- main.js run loop: dtMs clamps at a 100 ms ceiling, dt equals 0
  under S.freezeTime, else dtMs over 1000. The loop runs before any
  click. Click means pointer lock only. Nothing records that play
  began. SNOWFLOW_NOTES.md calls this root cause 4, auto-start.
- Frame order: pollInput, character, figure, contact, rig, post,
  sky, shadows, spells, terrain, figure sync, wake, worm, spray,
  scene.render, overlay update, endFrame.
- Scene has zero stock lights and black ambient. Every material
  computes its own lighting. Stock materials stay banned for new
  systems, per SNOWFLOW_NOTES root cause 3.
- Spray is the billboard template for later spice markers: one
  ShaderMaterial, WGSL language flag, static quad mesh where
  position carries index plus corner, camRight and camUp from the
  view matrix rows, rendering group 2, alpha blending on, depth
  write off, back face culling off, warmUp through whenReady with
  the mesh argument. Dead grains get size 0 and collapse to a point.
- Crystals show the warmUp trap: isReady builds the shader module,
  the WebGPU pipeline builds only when a triangle goes through it.
  The warm-up mesh stays visible through the three warm render
  frames in main.js, then finishWarmUp clears it.

## Exact smallest next diff: Step 9a HUD only

Split Step 9 in two gated commits. Step 9a ships the HUD, the
started latch, and the timer, with spice count fixed at 0. Step 9b
ships markers and collect after 9a passes. Reason: 9a carries zero
shader risk and proves the started flag on its own gate. A marker
bug then has one suspect system, the marker material.

Files in 9a: index.html, src/ui/hud.js new, src/main.js. Zero WGSL.
Zero materials. Zero edits to input.js, loading.js, overlay.js.

### index.html

CSS block after the hint rules, colours from existing vars:

```css
#hud {
    position: fixed;
    left: 24px;
    top: 24px;
    z-index: 60;
    display: flex;
    gap: 18px;
    font-size: 11px;
    letter-spacing: 0.24em;
    text-transform: uppercase;
    color: rgba(242, 227, 198, 0.78);
    text-shadow: 0 1px 12px rgba(0, 0, 0, 0.8);
    pointer-events: none;
    opacity: 0;
    transition: opacity 700ms ease;
    font-variant-numeric: tabular-nums;
}
#hud.show { opacity: 1; }
#hud-spice { color: var(--accent); }
```

Markup right after the hint div, boot ids untouched:

```html
<div id="hud"><span id="hud-spice">spice 0</span><span id="hud-time">0:00</span></div>
```

One extra word in the same file: hint text 2 lash becomes hold 2
lash. Gate shot checks the longer hint still fits one line.

### src/ui/hud.js new, about 40 lines

Class Hud, modelled on overlay _txt write-on-change:

- Constructor grabs hud, hud-spice, hud-time by id. Missing nodes
  leave the class inert through optional chaining on every write.
- show() adds the show class once, guarded by a boolean flag.
- setSpice(n) writes "spice " plus n only when n changed.
- setTime(seconds) floors to whole seconds, formats m:ss with
  padStart(2, "0") on the seconds part, writes only on change.
- No division by dt anywhere. No per-frame DOM write in steady
  state. The timer string changes once per second.

### src/main.js, four small hunks

1. Import beside Overlay: `import { Hud } from "./ui/hud.js";`
2. Construct beside overlay, before initInput:
   `const hud = new Hud();`
3. Beside prev and time before the run loop:
   `let started = false; let elapsed = 0;`
4. Inside the loop right after pollInput():

```js
if (!started && input.locked) { started = true; hud.show(); }
if (started) {
    const safeDt = Number.isFinite(dt) ? dt : 0;
    elapsed += Math.min(Math.max(safeDt, 0), 0.1);
    hud.setTime(elapsed);
}
```

Existing systems keep receiving dt unchanged. Idle animation behind
the boot fade and before first click keeps current behaviour. Only
the HUD clock waits for the click. Add hud to the globalThis
SNOWFLOW handle in the same commit for console checks.

### Step 9b preview, separate commit after 9a gate

Markers copy the spray recipe: 12 billboard quads, one
ShaderMaterial, group 2, depth write off, emissive orange disc,
pulse in the vertex shader from a spiceTime uniform, positions in
one spicePos array vec4f of length 12 uploaded with setArray4,
scale 0 hides a collected marker. Placement by golden angle 2.39996
rad, radius 18 plus (i mod 4) times 14 m, y from
terrain.heightAt(x, z) plus 1.2. Collect test: squared XZ distance
to character.position under 2.2 squared, count up, hud.setSpice,
respawn further out. Uniforms viewProjection, cameraPos, camRight,
camUp, spicePos, spiceTime, spiceGlow, each with JS list entry,
WGSL declaration, and setter in one commit. Registry gains
spiceVertexShader and spicePixelShader. Warm-up marker stays
visible through the three warm frames, finishWarmUp after, same
shape as crystals. Spell light pool stays out of 9b: r7-075 proved
a light declared from main.js lands after the consumer upload
inside spells.update and half-updates the pool.

## NaN guards

- Timer: elapsed grows by a clamped finite value only. safeDt
  rejects NaN and Infinity, the clamp caps each frame at 0.1 s and
  floors at 0. Freeze time gives dt 0, timer holds. Format maths
  divides elapsed by 60 once per displayed second change, with
  elapsed finite by construction.
- Started latch reads input.locked, a boolean. No maths, no NaN
  path.
- HUD writes strings only. A NaN can never reach the DOM through
  this diff, and the diff feeds no value back into the simulation,
  so camera, controller, and worm stay untouched. The controller h
  clamp from commit 4ebf2bc still covers the one known dt division.
- 9b guards, recorded now so the split stays honest: update clamps
  h into 0 to 1/30, zero division by h, collect test uses squared
  distance with zero sqrt, billboard uses camRight and camUp axes
  with zero normalize calls, spawn checks Number.isFinite on x, y,
  z before writing spicePos, markers stay inside PLAY_RADIUS 620
  from heightfield.js.

## Gate screenshot needed

Anthony Chrome, player POV, live link, three shots:

1. Fresh load, no click, wait 10 s: dunes, character, worm, hint
   visible with hold 2 lash fitting one line, HUD absent, no black
   scene. This shot kills the auto-start trap.
2. Click, hold W three seconds: HUD visible top-left reading spice
   0 and a timer under 0:10, character advanced, track behind,
   scene alive in the same frame. HUD alone proves nothing, since
   DOM stays live over a dead canvas.
3. Five seconds later, still locked: timer advanced about 5 s,
   spice still 0, no freeze, no black frame.

Any HUD before click, timer running before click, missing HUD
after click, or black frame fails the gate.

## Risks

- Pointer lock denied or touch device: input.locked stays false,
  HUD never shows, timer never starts. Current input has no touch
  route, so this matches existing play limits. A touch start signal
  belongs to a later touch step.
- Esc unlock: started stays true, timer keeps running through the
  pause. Speedrun clock behaviour, shipped as the default. Pause on
  unlock is a later call for Anthony.
- HUD z-index 60 sits above hint 50 and below boot 100, overlay,
  and nogpu 200. Boot covers HUD during warmUp. Show waits for
  pointer lock, so HUD can never cover the loading screen.
- Hint length: hold 2 lash adds five characters. Small screens may
  wrap the hint. Gate shot 1 checks fit, revert of that one word is
  trivial inside the same commit review.
- Scope creep: collect logic, markers, and pool lights stay out of
  9a even though the count reads spice 0 for one step. The gate
  proves the clock first.

## Revert point

Last gated green for Steps 4a, 5, 6: commits c0f3038, eb53fd1,
5040c4a per PROGRESS.md. Pushed after, gates pending: 4b eda2679,
7a 62bbbad, 7b 4a49a5f, 7c 71655e6, Step 8 riding with hash still
to land in PROGRESS.md. Step 9a starts only after the Step 8 gate
passes, and reverts as one commit to the pre-9a hash the CEO
records at push time. Local checkout shows one Init commit, so
revert hashes come from pushed history. Revert shape: hud.js
deletes, index.html HUD block and hint word leave, four main.js
hunks leave, zero shared-system edits, zero revert conflicts
expected. Step 9b later reverts to the 9a commit alone.

## Top recommendation

Ship Step 9a HUD plus started latch plus hold 2 lash as one small
commit after the Step 8 gate, gate it with the three shots above,
then build spice markers as Step 9b on the spray recipe.
