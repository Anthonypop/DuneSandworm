# r8-064 Step 9 spice loop plus HUD

Employee 64, topic 9-spice-hud. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r7-071 to r7-080 spice notes,
src/main.js, index.html, src/core/loading.js, src/core/input.js,
src/ui/overlay.js head, src/terrain/heightfield.js heightAt and clamp.

Gate state: Steps 4a, 5, 6 PASSED Dec 20 19:19-19:22 HKT. Step 4b, worm
7a, 7b, 7c, Step 8 riding pushed in sequence, gates pending per PROGRESS.
Step 9 starts only after the Step 8 riding gate passes.

## Teach-back: original mechanism

Original Snow Flow has zero game loop. Zero objectives, zero score, zero
timer, zero collectables. The whole UI surface is three DOM pieces:

1. Boot screen in index.html. Ids view, boot, boot-bar, boot-phase, hint,
   nogpu stay frozen per SNOWFLOW_NOTES load-bearing list.
2. Hint line, bottom centre, z-index 50, pointer-events none. loading.js
   done() adds show, then a 6000 ms timer removes boot and removes show.
   One-shot welcome, then gone for the session.
3. F1 overlay in src/ui/overlay.js. Settings plus perf, hidden by default,
   readouts refresh at 4 Hz to avoid string garbage per frame. This 4 Hz
   pattern is the model for HUD text updates.

Frame loop in src/main.js lines 209-289: dtMs clamped at 100 ms ceiling,
dt equals dtMs / 1000, time accumulates, pollInput, character, figure,
contact, rig, post, sky, shadows, spells, terrain, wake, worm, spray,
scene.render, overlay.update, endFrame. Zero started flag. Loop runs at
full speed before first click. SNOWFLOW_NOTES root cause 4 names this
auto-start. Click only requests pointer lock in input.js. WASD registers
with zero lock, so the character can move before first click.

Useful existing state for Step 9, all CPU side, zero GPU readback:
character.position, character.facing (yaw radians, forward equals
sin facing, cos facing per controller.js lines 209-210), character.speed,
terrain.heightAt(x, z) bicubic CPU mirror, PLAY_RADIUS 620 in
heightfield.js line 32, clampToPlayArea keeps the rider inside 620 m.

DOM HUD stays live over a black canvas. SNOWFLOW_NOTES root cause 1 proved
this during the NaN camera black scene. HUD numbers moving prove CPU loop
health only. Player POV screenshot still decides every gate.

## Exact smallest next diff: Step 9a HUD plus started flag

One commit, own gate, zero shaders, zero new materials, zero warmUp risk.
Markers and collect logic wait for Step 9b after 9a passes. Reason: HUD
plus timer wiring carries the auto-start fix, and that fix deserves a
clean gate before any marker mesh enters the scene.

Files touched, three total:

1. index.html, two hunks.
   - Hint text: change `2 lash` to `hold 2 lash`. One word, settles the
     Lash watch item from the Step 6 gate. Ribbon is a held cast per
     input.js spellHeld2, tap gives a tiny puff by design.
   - Add one HUD div after the hint div:
     `<div id="hud"><span id="hud-spice">spice 0 / 12</span><span id="hud-time">2:00</span></div>`
   - CSS block beside the hint block: position fixed, top 22px, left 50%,
     transform translateX(-50%), z-index 50, pointer-events none, display
     flex, gap 28px, font-size 11px, letter-spacing 0.24em, uppercase,
     color rgba(242, 227, 198, 0.85), text-shadow 0 1px 12px
     rgba(0, 0, 0, 0.8), opacity 0, transition opacity 700ms ease.
     `#hud.show { opacity: 1; }` mirrors the hint pattern exactly.
     Palette vars --frost and --accent already exist, reuse them.

2. New file src/ui/hud.js, about 60 lines, zero imports.
   - Constants: GOAL 12, RUN_SECONDS 120.
   - Class Hud grabs hud, hud-spice, hud-time by id at construction.
   - Fields: count 0, timeLeft 120, started false, finished false,
     lastShownSecond -1, lastShownCount -1.
   - start(): sets started true once, adds show class. Repeat calls return
     early, so re-lock after Esc keeps the same run clock.
   - addSpice(n): count clamps into 0..GOAL, finished true at GOAL.
   - update(dt): returns early unless started and unfinished. Decrements
     timeLeft, clamps at 0, finished true at 0. Writes textContent only
     when the whole second or the count changed, same garbage rule as
     overlay.js 4 Hz readouts. Time format m:ss with padStart(2, "0").
   - End state text: at GOAL show `spice 12 / 12` plus `maker fed`. At
     time 0 show count plus `time`. Restart waits for a later step, keep
     scope at one run per page load for 9a.

3. src/main.js, three small hunks.
   - Import Hud beside the Overlay import, line 30 area.
   - Construct after overlay, line 168 area: `const hud = new Hud();`
   - Start hook: inside initInput options add nothing new to input.js.
     Poll instead in the loop: `if (input.locked) hud.start();` right
     after pollInput(). input already imported in main.js. Zero input.js
     edits, zero new event wiring.
   - Loop update beside overlay.update, line 285 area:
     `hud.update(dt);` after scene.render, DOM write stays off the
     critical path.
   - Add hud to the globalThis.SNOWFLOW debug object for gate checks.

## NaN guards

- dt guard at Hud.update entry: `if (!Number.isFinite(dt) || dt <= 0) return;`
  Covers freezeTime dt 0 and any NaN leak. SNOWFLOW_NOTES dt rule: clamp
  and damp pass NaN through forever, so the guard sits before any maths.
- dt ceiling inside update: `const step = Math.min(dt, 0.1);` matches the
  main loop 100 ms clamp, timer survives tab-switch spikes.
- timeLeft clamp: `Math.max(0, timeLeft - step)`, display second via
  Math.ceil, so 2:00 shows until a full second passes.
- count guard in addSpice: `if (!Number.isFinite(n)) return;` then clamp
  into 0..GOAL with Math.min and Math.max.
- Zero division in 9a. Zero damp calls. Zero new uniforms. Timer state
  lives in plain numbers, a bad frame can freeze the clock for one frame
  and self-heals next frame.
- Step 9b preview guards, for the record: collect test uses squared
  distance, radius 7 m, zero sqrt, zero division. Respawn bearing from
  character.facing with finite check before sin and cos. Spawn point
  clamped inside PLAY_RADIUS minus 20 m margin, y from terrain.heightAt
  with finite check, fallback y equals character.position.y.

## Gate screenshot needed

Anthony Chrome, live link, player POV, two shots:

1. Boot fade done, zero click yet: HUD visible top centre reading
   `spice 0 / 12` and `2:00`, hint reading `hold 2 lash`, character and
   worm in frame, sand and sky correct, zero black canvas. Wait 5 seconds,
   second look: timer still reads 2:00. That stillness proves the started
   flag fixed auto-start.
2. Click to lock, ride or run 10 seconds: timer reads near 1:50, HUD
   stays readable against bright sand, hint gone after its 6 seconds,
   scene still correct. Esc, click again: timer continues from the same
   value, zero reset.

Pass bar: both shots clean, timer still before click, timer moving after
click, zero layout clash with hint or F1 overlay.

## Risks

- HUD over bright sand may wash out. Text shadow plus 0.85 alpha frost
  colour is the first try, gate shot decides. Fix stays CSS-only.
- Timer starting on pointer lock may surprise a player who clicks only to
  look. Accepted for 9a, hint already says click to look, run clock tied
  to that click is readable and testable.
- WASD before click still moves the character with timer stopped. Known
  original behaviour, accepted for 9a, revisit only if gate shots show
  abuse or confusion.
- Finished state has zero restart path in 9a. Page reload restarts. Scope
  held small on purpose, restart key belongs with 9b collect loop.
- Zero shader risk in 9a. Main risk is DOM id collision, checked: hud,
  hud-spice, hud-time appear nowhere in index.html or src today.

## Revert point

Single commit on top of the Step 8 riding gate commit. Revert equals
`git revert` of the 9a commit, or restore index.html and src/main.js and
delete src/ui/hud.js. Zero other files touched, zero saved state, boot
ids untouched, so revert restores the exact Step 8 build.

## Top recommendation

Ship 9a alone first: HUD DOM, started flag, timer, hold 2 lash hint.
Gate it, then build 9b markers plus collect on a proven clock.
