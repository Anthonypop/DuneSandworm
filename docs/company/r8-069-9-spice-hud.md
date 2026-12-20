# r8-069 Step 9 spice loop plus HUD

Role: employee 69, topic 9-spice-hud. Note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-071-9-spice.md,
r7-075-9-spice.md, src/main.js, index.html, src/core/loading.js,
src/core/input.js, src/ui/overlay.js update pattern, heightfield grep.

State now: Steps 4a, 5, 6 gate PASSED Dec 20 19:19-19:22 HKT.
Step 8 riding pushing, gate pending per PROGRESS tail. Step 9 waits
for the Step 8 gate. Lash verdict stands: held cast, capture artefact.
Hint still reads "2 lash" at index.html line 178.

## Teach-back: original mechanism

Original Snow Flow has zero game loop. Zero score, zero timer, zero
collect items. Grep for spice in src plus index.html returns one hit:
the tagline "ride the maker, collect the spice". Step 9 builds new
game state on top of three proven original mechanisms.

1. Boot and hint DOM. Frozen ids: view, boot, boot-bar, boot-phase,
   hint, nogpu. loading.done() fades boot, adds show to hint, removes
   both after 6000 ms. Hint is a one-shot welcome, z-index 50,
   pointer-events none, opacity fade 700 ms. Boot sits at z-index 100,
   nogpu at 200. Any HUD layer lives between 50 and 100.
2. Run loop auto-start. main.js registers engine.runRenderLoop before
   await loading.done(). dtMs clamps at a 100 ms ceiling. dt equals 0
   under freezeTime, else dtMs / 1000. Zero floor clamp, zero started
   flag. The world runs behind the boot screen and before first click.
   SNOWFLOW_NOTES root cause 4. Click only requests pointer lock,
   input.js line 47. input.locked flips on pointerlockchange, line 51.
   WASD registers with zero lock, so movement predates first click.
3. DOM update pattern. overlay.js refreshes on a 250 ms accumulator
   and writes textContent only when the string changed, via its _txt
   cache. HUD copies that cache shape. Steady state writes zero DOM.
4. Frame order. pollInput, character, figure, contact, rig, post, sky,
   shadows, spells.update, terrain, figure.sync, wake, worm, spray,
   scene.render, overlay.update, endFrame. Spells run before terrain
   so spell brushes sit staged when the deform sim runs. Worm update
   sits after wake, before spray. Step 9a touches zero order here.
5. Warm-up law. Every material compiles behind the loading screen via
   whenReady, three real scene.render frames follow, finishWarmUp runs
   after those frames. Step 9a adds zero materials, so zero warm-up
   risk. Step 9b markers owe the full pattern, spray as template.
6. Spell light pool. Four slots, declared inside spells.update, applied
   to consumers inside the same call. A light declared from main.js
   after spells.update misses the upload and half-updates the pool,
   proven in r7-075. Spice markers stay emissive in v1. Pool lights
   wait for a hook inside SpellSystem.update, own diff, own gate.

## Exact smallest next diff: Step 9a HUD shell plus started flag

One commit, one gate. Three files. Zero WGSL, zero materials, zero
input.js edits, zero loading.js edits, zero frame order change.
Spice count ships as a live HUD field reading 0. Markers land in 9b.

### index.html, two hunks

CSS after the #hint.show rule:

- #hud: position fixed, top 24px, left 24px, z-index 60,
  pointer-events none, opacity 0, transition opacity 700ms ease.
  Font size 11px, letter-spacing 0.24em, text-transform uppercase,
  color var(--frost), text-shadow 0 1px 12px rgba(0, 0, 0, 0.8).
  Same family as hint, one size up for glance reading at speed.
- #hud.show: opacity 1.
- #hud-spice: color var(--accent), font-variant-numeric tabular-nums.
- #hud-time: color var(--frost-dim), tabular-nums, margin-left 1.2em.

Markup after the #hint div, boot ids untouched:

    <div id="hud"><span id="hud-spice">spice 0</span><span id="hud-time">0:00</span></div>

Hint text one word, same hunk family, from PROGRESS lash verdict:
"2 lash" becomes "hold 2 lash". Full line stays one line. Gate shot
checks hint fit at player width.

### src/ui/hud.js, new file, about 45 lines

Class Hud, overlay _txt pattern:

- Constructor grabs hud, hud-spice, hud-time by id. Caches last spice
  string and last time string, both start empty.
- show(): adds show class once, guarded by a boolean.
- setSpice(n): value equals Math.max(0, Math.floor(n)) when
  Number.isFinite(n), else 0. Text "spice " plus value. Writes
  textContent only when the string changed.
- setTime(seconds): same finite guard, clamp at 0 floor. Minutes
  equals Math.floor(s / 60). Seconds part equals Math.floor(s % 60),
  padded to two digits. Text minutes, colon, padded seconds. Writes
  only on change, so DOM writes cap at one per second.

### src/main.js, four small hunks

1. Import beside Overlay import:
   import { Hud } from "./ui/hud.js";
2. Construct after overlay, before initInput:
   const hud = new Hud();
3. Beside let prev and let time, before runRenderLoop:
   let started = false;
   let elapsed = 0;
4. Inside loop, right after pollInput():
   if (!started && input.locked) { started = true; hud.show(); }
   if (started && Number.isFinite(dt)) elapsed += Math.min(dt, 0.1);
   hud.setTime(elapsed);
5. globalThis.SNOWFLOW gains hud, for console checks at the gate.

Existing systems keep receiving dt exactly as today. Idle animation
behind boot fade and pre-click stays identical to the gated build.
gameDt for gameplay systems arrives with 9b spice update, where a
consumer first needs it. Pointer lock loss after start keeps started
true, timer runs through an Esc pause, speedrun clock behaviour.
Pause on unlock stays an open call for Anthony, default shipped.

## NaN guards

- dt: elapsed adds Math.min(dt, 0.1) only when started and
  Number.isFinite(dt). dt 0 under freezeTime adds 0. A NaN dt adds 0
  and elapsed stays finite forever. Zero division by dt anywhere.
- HUD values: setSpice and setTime reject non-finite input, clamp
  negative input to 0, floor before formatting. A bad caller in 9b
  shows spice 0 or 0:00, scene stays alive, gate catches the bug.
- Controller h clamp [1/240, 1/30] already covers the one dt division
  in the tree, commit 4ebf2bc. Step 9a adds zero new divisions except
  s / 60 and s % 60 on a guarded finite s.
- DOM ids: hud, hud-spice, hud-time are new ids. Frozen boot ids keep
  exact spelling. loading.js grabs its four ids at module load and
  stays untouched.

## Step 9b sketch, held for its own diff

Markers: 12 emissive billboards, golden angle placement, angle
i * 2.39996, radius 18 + (i % 4) * 14 m, y from terrain.heightAt
plus 1.2 m. PLAY_RADIUS is 620, markers sit well inside. One mesh,
spray quad pattern, spicePos array vec4f 12, scale 0 hides a marker.
Collect under 2.2 m XZ distance, squared test, hud.setSpice(count),
respawn further out, y re-snapped by heightAt, finite check on x, y,
z before every write. Custom WGSL only, registry pair, warmUp with a
visible dummy through the three warm frames, finishWarmUp after.
Reserved WGSL words banned as identifiers: patch, filter, pass,
sample, type, match, move, final, common. Zero pool lights in v1.

## Gate screenshot needed, Anthony Chrome, player POV

1. Fresh load, zero click, wait 10 s: dunes, character, worm, hint
   reading "hold 2 lash", HUD absent. Timer pre-click trap dead.
2. Click, hold W three seconds: HUD top-left, spice 0, timer under
   0:10, track behind character, terrain and worm in same frame.
   HUD over live canvas in one frame, per root cause 1 lesson.
3. Wait 10 s more, second shot: timer advanced about 10 s, hint gone
   on the original 6 s schedule, zero black scene.
4. Hold 2 two seconds: lash ribbon visible plus HUD steady. Bonus
   proof for the lash verdict inside the same gate visit.

Any HUD pre-click, frozen timer post-click, hint overflow, or black
frame fails the gate. Build success alone never passes.

## Risks

- Placeholder count: spice 0 with zero markers can read as broken.
  Gate criteria name it expected. 9b follows in the next slice.
- Timer honesty: elapsed starts at first pointer lock. WASD movement
  pre-click stays untimed, matching original idle behaviour.
- HUD over black canvas: DOM renders when canvas dies. Gate demands
  terrain plus character plus HUD in one frame.
- Hint length: "hold 2 lash" adds five characters. Shot 1 checks fit.
- Scope creep: markers, pool lights, win threshold, pause on unlock
  all wait. 9a is DOM plus flag plus timer only.

## Revert point

Revert to the commit right before the Step 9a commit. CEO records
that hash in PROGRESS.md at push time. Step 9a starts only after the
Step 8 riding gate passes, so the revert target is the gated Step 8
build or newer. One git revert removes hud.js, HUD DOM, hint word,
and main.js wiring. Zero shared-system edits, zero conflicts expected.

Top recommendation: ship 9a exactly as sized here after the Step 8
gate, markers as 9b, pool lights later still.
