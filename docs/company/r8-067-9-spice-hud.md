# r8-067 Step 9 spice HUD, employee 67

Scope: Step 9a only. HUD DOM, started flag, guarded clock. Spice markers and
collect logic land as Step 9b with their own gate. Source files edited: none.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r7-071 to r7-080 spice notes,
r5-18-hud.md, r5x-e04-spice-loop.md, then src/main.js, index.html,
src/core/input.js, src/core/loading.js, src/ui/overlay.js in full or in the
parts named below.

## Teach-back: original mechanism

Original Snow Flow has zero score, zero timer, zero collect system. A grep for
spice across src and index.html finds one settings label and the tagline
"ride the maker, collect the spice". The whole UI surface today:

- index.html holds frozen boot DOM ids view, boot, boot-bar, boot-phase, hint,
  nogpu. Hint sits bottom centre, z-index 50, pointer-events none, opacity 0
  until .show. Current hint text carries surge, lash, blow, shards, devil.
- src/core/loading.js grabs boot elements at module load. done() fades boot,
  shows hint, then after 6000 ms removes boot and hides hint. One-shot welcome.
- src/ui/overlay.js is the F1 settings and perf panel, z-index 80, hidden by
  default. It refreshes readouts on a timer and caches strings in _txt so the
  DOM only changes when text changes. Copy that cache pattern for the HUD.
- src/core/input.js: canvas click requests pointer lock. input.locked tracks
  lock state. Mouse look, surf and wheel gate on locked. WASD registers with
  no lock, so the rider can move before the first click. Spell 2 is a held
  cast through spellHeld2, which matches the lash capture finding in PROGRESS.
- src/main.js run loop starts before loading.done() resolves. dtMs clamps at a
  100 ms ceiling, with no floor. S.freezeTime forces dt to 0. There is zero
  started flag. SNOWFLOW_NOTES root cause 4 names this exact trap: a HUD timer
  copied onto this flow counts before the player starts. The controller already
  clamps its step h into [1/240, 1/30] before dividing, per NaN guard commit
  4ebf2bc. Every new system still owes its own guard, since clamp and damp pass
  NaN through forever.
- Boot warm-up gates every material behind whenReady before the loop starts.
  Step 9a adds zero materials and zero WGSL, so warm-up stays untouched.
- Later placement facts for 9b: terrain.heightAt(x, z) gives ground height,
  PLAY_RADIUS is 620 in src/terrain/heightfield.js, character.position and
  character.facing live on the controller, spell light pool holds four slots
  and markers stay out of that pool per r7 consensus.

## Exact smallest next diff: Step 9a

Precondition: Step 8 riding gate passes first. Record the Step 8 commit hash
in PROGRESS.md before this push, since the tail of PROGRESS names no hash for
it yet. Last named hash is Step 7c 71655e6.

Three files. Zero WGSL. Zero uniform changes. Zero material changes.

### 1. index.html

Add CSS beside the hint block, reusing palette vars already defined
(--frost #f2e3c6, --accent #e07b2a):

- #spice-hud: position fixed, top 22px, left 50%, transform translateX(-50%),
  z-index 60, pointer-events none, text-align center, letter-spacing 0.24em,
  text-transform uppercase, color rgba(242, 227, 198, 0.92),
  text-shadow 0 1px 12px rgba(0, 0, 0, 0.8), font-variant-numeric tabular-nums.
  Z 60 sits above hint 50 and below overlay 80, boot 100, nogpu 200.
- #spice-count: font-size 20px, font-weight 300.
- #spice-clock: font-size 11px, margin-top 4px, color rgba(242, 227, 198, 0.66).
- #spice-state: font-size 10px, margin-top 4px, color var(--accent).

Add DOM after the hint div, frozen ids untouched:

    <div id="spice-hud">
        <div id="spice-count">spice 0 / 12</div>
        <div id="spice-clock">2:00</div>
        <div id="spice-state">click to start</div>
    </div>

One hint word change in the same file, from the PROGRESS lash finding:
"2 lash" becomes "2 hold lash". Gate shot proves the fit.

### 2. New file src/ui/spiceHud.js

Small class, DOM only, mirrors overlay _txt caching:

- Constants: SPICE_GOAL 12, SPICE_TIME 120. Export both for 9b.
- Constructor grabs spice-count, spice-clock, spice-state by id. Missing
  element leaves that field null and every write checks first, so a DOM typo
  degrades to a missing label with the game still running.
- Fields: count 0, remaining 120, state "click to start", cached strings "".
- setCount(n): guard Number.isFinite(n), clamp Math.round(n) into 0..12,
  write "spice " + count + " / 12" only when the string changed.
- setRemaining(sec): guard finite, clamp into 0..120, format m:ss with
  Math.ceil so 119.2 reads 2:00 and 0 reads 0:00, write only on change.
  Ceil keeps the opening frame at 2:00 through the first second of riding.
- setState(text): write only on change.
- tick(dt): the clock owner. Guard first, see NaN section. remaining drops by
  dt, floors at 0, returns true while remaining stays above 0.

### 3. src/main.js, six lines of wiring

- Import SpiceHud beside the Overlay import.
- After overlay construction: const spiceHud = new SpiceHud();
  let started = false;
- Inside run loop, right after pollInput():
  if (!started && input.locked) { started = true; spiceHud.setState("collect the spice"); }
  if (started && input.locked) { if (!spiceHud.tick(dt)) spiceHud.setState("time up"); }
- Add spiceHud to the globalThis.SNOWFLOW debug object for gate checks.

Clock rules this gives: still at 2:00 before first click, counts only while
pointer locked, pauses on Esc, resumes on relock, stops at 0:00 with time up.
WASD movement with no lock still moves the rider while the clock pauses. Small
exploit, known, 9b collect check uses the same started plus locked gate so the
pause grants zero collects.

## NaN guards

- tick(dt): const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
  freezeTime dt 0 holds the clock. A NaN dt adds zero and the clock survives.
- remaining stays finite by construction: starts 120, only finite clamped steps
  subtract, floor at 0. One extra belt: if remaining ever reads non-finite,
  reset to last good value stored each tick.
- setCount and setRemaining reject non-finite input and keep the last good
  display. HUD text can never render NaN, undefined, or a negative time.
- Zero division anywhere in 9a. Zero position reads. Spine and worm data stay
  untouched, so this slice adds zero NaN surface to the 3D scene.
- Started latch flips once. Relock after Esc resumes through the locked check,
  with started already true, so state text stays collect the spice.

## Gate screenshot needed

Anthony Chrome, live link, player POV, three shots:

1. Load done, zero clicks: scene live, HUD top centre reads spice 0 / 12,
   2:00, click to start. Hint shows 2 hold lash and fits one line.
2. Click, hold W about five seconds: clock reads 1:55 or 1:56, state reads
   collect the spice, rider and worm in frame, sand scene unchanged.
3. Press Esc, wait three seconds, shot again: clock value matches the value at
   Esc within one second. Then F1 opens the overlay above the HUD, proving
   z-order, and F1 again closes it.

Fail signs: clock moving in shot 1, NaN text, HUD blocking clicks, hint wrap,
black canvas, overlay under HUD.

## Risks

- Timer before click: the root cause 4 trap. The started latch plus locked
  check is the whole defence, shot 1 proves it.
- Dead end at 0:00: time up shows with zero restart key until 9b adds R. Ship
  9b in the same session so players never sit in that state for long.
- Bright sand behind pale text: text-shadow carries it, shot 2 judges. First
  fix if weak is raising clock alpha from 0.66 to 0.85, one numeric line.
- DOM churn: cached writes mean at most one text change per second plus state
  flips. Perf cost rounds to zero.
- Scope creep into markers in the same commit. Keep 9b separate: markers need
  custom WGSL, warmUp, placement guards, collect radius 7 m, five active
  blooms per r7 consensus, and their own screenshot gate.

## Revert point

Revert the single 9a commit. That restores index.html and src/main.js and
deletes src/ui/spiceHud.js. Prior green is the Step 8 riding commit once its
gate passes and its hash lands in PROGRESS.md. Fallback named hash in
PROGRESS today: Step 7c 71655e6.

## Top recommendation

Ship 9a alone right after the Step 8 gate: HUD, started latch, guarded clock,
hold lash hint word. Prove the clock waits for the click in shot 1, then build
9b markers and collect on a HUD that already tells the truth.
