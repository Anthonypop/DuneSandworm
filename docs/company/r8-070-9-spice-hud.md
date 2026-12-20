# r8-070 Step 9 spice loop plus HUD

Employee 70, topic 9-spice-hud. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r7-071 and r7-076 spice notes,
index.html, src/main.js, src/core/input.js, src/core/loading.js,
src/ui/overlay.js, src/terrain/heightfield.js heightAt and clamp lines.

State today, from PROGRESS.md: Steps 4a, 5, 6 passed the screenshot gate
Dec 20 19:19 to 19:22 HKT. Step 4b, worm 7a, 7b, 7c, and Step 8 riding
pushed after that, gates pending. Step 9 starts after the Step 8 gate passes.
Lash verdict already logged: held cast, tap gives a tiny puff by design,
capture artefact, hint wording fix queued. This note folds that fix into 9a.

## Teach-back: original mechanism

Original Snow Flow has zero game HUD and zero collect loop. The full UI set:

1. index.html: canvas `view`, hint div, boot div with `boot-bar` and
   `boot-phase`, `nogpu` div. Boot ids are frozen per SNOWFLOW_NOTES.md.
   Hint sits bottom centre, z-index 50, pointer-events none, opacity 0,
   `.show` class fades it in. Palette vars live in `:root`: `--ink` #160e08,
   `--frost` #f2e3c6, `--frost-dim` #b89a72, `--accent` #e07b2a.
2. loading.js: grabs boot elements at module load. `done()` adds `gone` to
   boot, adds `show` to hint, and after 6000 ms removes boot from the DOM
   and removes `show` from hint. Hint is a one-shot welcome line.
3. input.js: one mutable `input` struct, polled per frame, zero events into
   game code. Canvas click requests pointer lock. `pointerlockchange` sets
   `input.locked`, and unlock clears held keys, surf, and `spellHeld2`.
   WASD registers with or without lock, so the character walks pre-click.
   Click means pointer lock only. Zero code records that play began.
4. main.js boot: engine, scene, sky, shadows, depth prepass, terrain,
   character at origin with `terrain.heightAt(0, 0)`, figure, spray,
   contact, wake, spells, worm, post, overlay, `initInput`. Warm-up block
   awaits every system `warmUp()` plus post `whenReady` calls, renders
   3 real frames, then starts `engine.runRenderLoop`. `loading.done()`
   runs after loop registration.
5. main.js loop: `dtMs` clamped at a 100 ms ceiling, `dt` equals
   `S.freezeTime ? 0 : dtMs / 1000`, `time += dt`. Zero floor clamp, zero
   started flag. Loop runs full speed before any click. This is root cause 4
   in SNOWFLOW_NOTES.md: a timer copied onto this flow counts before play.
   Frame order: pollInput, character, play-area clamp, figure, contact,
   rig, post, sky, shadows, spells, terrain, figure sync, wake, worm,
   spray, render, overlay update, endFrame.
6. overlay.js: F1 debug panel, z-index 80, hidden by default, DOM built in
   JS. Readouts refresh on a 250 ms accumulator. `_txt(el, s)` writes
   textContent only when the string changed. HUD code copies this pattern.
   Overlay stays a debug tool. Game HUD is a separate always-on element.
7. heightfield.js: `heightAt(x, z)` is a bicubic CPU mirror of the drawn
   ground, safe for grounding pickups. `PLAY_RADIUS` is 620.
   `clampToPlayArea(v)` pulls a position back inside that radius.
8. HUD lesson from the black scene: DOM stays live over a dead canvas.
   HUD in a screenshot proves DOM only. Gate judges dunes, character, and
   worm first, HUD second.

## Smallest next diff: Step 9a, HUD plus started flag, zero shaders

Ship 9a alone, gate it, then build markers as 9b. 9a has zero WGSL, zero
materials, zero warmUp risk. It proves the timer rule before any pickup
code depends on it. Three files.

### File 1: index.html

CSS block after the hint block, reusing existing vars:

```css
#hud {
    position: fixed; left: 32px; top: 28px; z-index: 60;
    pointer-events: none; opacity: 0; transition: opacity 700ms ease;
    font-size: 11px; letter-spacing: 0.28em; text-transform: uppercase;
    color: var(--frost); text-shadow: 0 1px 12px rgba(0, 0, 0, 0.8);
    font-variant-numeric: tabular-nums;
}
#hud.show { opacity: 1; }
#hud .dot { color: var(--accent); }
#hud-time { color: var(--frost-dim); margin-left: 18px; }
```

z-index 60 sits above hint 50, below overlay 80, below boot 100.
Markup right after the hint div:

```html
<div id="hud"><span class="dot">&#9679;</span> <span id="hud-spice">spice 0</span><span id="hud-time">0:00</span></div>
```

Same file, one text edit, the queued lash fix: hint segment `2 lash`
becomes `hold 2 lash`. Full hint stays one line. Boot ids untouched.

### File 2: src/ui/hud.js, new, about 40 lines

Class `Hud`, modelled on overlay `_txt`:

- Constructor grabs `hud`, `hud-spice`, `hud-time` by id. Stores
  `this._spiceText` and `this._timeText` caches, both empty strings.
- `show()` adds `show` class. Safe to call every frame, classList add is
  idempotent, and main.js calls it once on start anyway.
- `setSpice(n)`: guard `Number.isFinite(n)`, floor it, clamp at 0 minimum,
  build `spice ` plus value, write only on change.
- `setTime(seconds)`: guard finite, clamp at 0 minimum, floor to whole
  seconds, format `m:ss` with two-digit seconds, write only on change.
  Whole-second writes cap DOM traffic at 1 write per second. Zero division
  by dt anywhere. Division by 60 on a finite clamped value only.

### File 3: src/main.js, three hunks

Hunk A, import beside the Overlay import:

```js
import { Hud } from "./ui/hud.js";
```

Hunk B, beside overlay construction:

```js
const hud = new Hud();
```

Hunk C, run loop. Declare before `engine.runRenderLoop`:

```js
let started = false;
let elapsed = 0;
```

Inside the loop, right after `pollInput();`:

```js
if (!started && input.locked) { started = true; hud.show(); }
const gameDt = started && Number.isFinite(dt)
    ? Math.min(Math.max(dt, 0), 1 / 30) : 0;
elapsed += gameDt;
hud.setTime(elapsed);
```

Existing systems keep receiving `dt` exactly as today. Idle animation
behind the boot fade and pre-click stays byte-identical. Only gameplay
time reads `gameDt`. Polling `input.locked` keeps input.js untouched and
reuses the one signal that already means the player clicked in. Pointer
lock loss after start leaves `started` true, so the clock runs through an
Esc pause, speedrun style. Pause-on-unlock is a later call for Anthony,
with this shipped default named plainly.

Also add `hud` to the `globalThis.SNOWFLOW` handle so the gate can read
state from console.

## Step 9b sketch, after 9a gate passes

Markers plus pickup, one more gated slice. Values ready for that note:

- New `src/game/spice.js`: fixed pool of 24 markers, preallocated
  Float32Arrays, zero per-frame allocation. Seed ring 25 to 90 m around
  spawn, y from `terrain.heightAt(x, z) + 0.9`. Respawn ring recentres on
  the player, so the loop survives long rides. Keep every seed inside
  radius 600 from origin, inside `PLAY_RADIUS` 620 with margin.
- Pickup: horizontal distance squared under 4.84, radius 2.2 m, checked in
  `update(gameDt, character.position)` after contact update. Collect bumps
  count, calls `hud.setSpice(count)`, respawns that one marker.
- Visual: one merged billboard mesh, custom WGSL through registry.js,
  names `spiceVertexShader` and `spicePixelShader`. Rendering group 2 with
  spray and water, depth test on, depth write off, additive amber,
  emissive above 1.0 so existing bloom carries the glow. Zero spell-light
  slots, zero shadow caster entry, zero prepass entry. Quad size capped
  1.2 m, fade inside 2 m so a marker at the camera stays a glow, zero
  full-screen flash. Pulse and bob from a time uniform in shader.
- Wiring: construct after spells, `await spice.warmUp()` in the warm-up
  block with markers visible through the 3 warm frames, `mark("cpu spice")`
  in the loop, `spice.triangles` (48) added into the stats sum, `spice`
  added to the SNOWFLOW handle.

## NaN guards

- `gameDt` gate: finite check plus clamp 0 to 1/30, and 0 until started.
  Freeze frames and title frames feed 0 into gameplay time, and 0 into an
  accumulator is safe. Zero division by `gameDt` anywhere, ever.
- HUD format guards: finite check and 0 floor before floor and division,
  so `NaN:NaN` can never reach the DOM.
- 9b seed guards: `Math.max(0, ...)` inside every sqrt, finite check on
  `heightAt` output before writing a marker position, failed check keeps
  the old position and retries next collect. Angle from `Math.random()`
  times 2 pi, zero atan2. Billboard axes arrive as uniforms from JS, zero
  normalize of a possibly zero vector in WGSL, every WGSL division wrapped
  in `max(value, 1e-4)`.
- Blast radius: HUD and spice write zero camera, character, or worm state.
  Worst case is one wrong quad or one wrong digit. The historical black
  scene came from NaN reaching camera roll. This step stays far from it.
- Reserved WGSL words stay out of 9b identifiers: patch, filter, pass,
  sample, type, match, move, final, common. Grep both new WGSL files
  against that list before push. Names `spiceCentre`, `spiceSeed`,
  `glowPulse`, `markerAlpha` are clean.

## Gate screenshots needed, Anthony Chrome, player POV

9a gate, four shots:

1. Boot done, pre-click: golden dunes, hooded character centre, worm in
   frame if Step 8 framing allows, hint line with `hold 2 lash`, HUD
   hidden or reading `spice 0` and `0:00`, zero black scene.
2. Wait 10 s pre-click, second shot: clock still `0:00`. This shot proves
   the started flag. It is the whole point of 9a.
3. Click, W for 10 s: HUD visible top-left, clock at 0:08 or later, count
   still 0, track and trench normal.
4. Esc, wait 5 s, click back in: clock kept counting through the pause,
   scene intact, console clean.

9b gate later: markers visible at distance with amber bloom, walk-through
collect increments count by 1 with zero screen flash, cast 1 and 3 near a
marker, F1 overlay shot showing draws up by 1 and triangles up by 48.

## Risks

- Timer before start: root cause 4, closed by `started` plus `gameDt` 0
  pre-lock, proven by gate shot 2.
- HUD over black canvas reads as success: gate order is scene first, HUD
  second, per SNOWFLOW_NOTES.md.
- Hint line length: `hold 2 lash` adds 5 chars. Watch wrap on narrow
  windows in shot 1. Fix is letter-spacing 0.24em to 0.20em, numeric only.
- Clock through Esc pause may surprise Anthony. Named above as his call,
  default shipped, one-line change later.
- 9b bloom washout at exposure 0.105: tune emissive literal at gate,
  numeric change only.
- 9b stock material temptation: scene has zero stock lights and black
  ambient, StandardMaterial markers render near black and compile late.
  Custom WGSL only, warmUp awaited, per root cause 3.
- Scope creep into score, win state, or compass: parked. 9a is clock plus
  count. Loop depth comes after markers prove fun.

## Revert point

9a lands as one commit touching index.html, src/ui/hud.js, src/main.js.
Revert point is the CEO commit holding the Step 8 gate-green state,
recorded by hash at push time. `git revert` of the 9a commit restores that
state exactly. Terrain, sky, character, cloth, wake, spells, worm, and
post files stay untouched, so revert carries zero collateral. 9b reverts
the same way as its own commit.

Top recommendation: ship 9a alone first, DOM plus started flag plus the
`hold 2 lash` hint fix, gate on the 10 s pre-click clock shot, then build
24-marker spice field as 9b.
