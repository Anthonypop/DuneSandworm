# r8-066 Step 9 spice loop plus HUD

Employee 66, round 8. No source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-071, r7-072, r7-075,
r7-080, index.html, src/main.js, src/core/loading.js, src/core/input.js.
Gate state: steps 4a, 5, 6 passed Dec 20 19:19 to 19:22 HKT.
Steps 4b, 7a, 7b, 7c, 8 pushed with gates pending per PROGRESS.md.
Step 9 starts after the step 8 riding gate passes.

## Teach-back: original mechanism

Original Snow Flow has zero game loop. Zero score. Zero collect state.
Zero timer. The only player text is the hint line.

- index.html holds frozen boot ids: view, boot, boot-bar, boot-phase,
  hint, nogpu. Hint sits bottom centre, z-index 50, pointer-events
  none, opacity 0, .show fades it in. Current text: click to look,
  wasd, 1 surge, 2 lash, 3 blow, 4 shards, 5 devil, f1 settings.
- loading.js grabs boot-bar, boot-phase, boot, hint at module load.
  done() adds gone to boot, adds show to hint, then after 6000 ms
  removes boot and removes show from hint. Hint is one-shot.
- main.js boot order: canvas, WebGPU check, engine, registerShaders,
  scene, sky, shadows, depthPass, terrain, character at origin with
  terrain.heightAt(0, 0), figure, spray, contact, wake, spells, worm,
  overlay, initInput. Warm-up runs behind the boot screen. Three real
  scene.render() frames run. spells.finishWarmUp() runs after them.
- Run loop: dtMs clamped at 100 ms ceiling. dt equals dtMs / 1000,
  with freezeTime forcing dt 0. pollInput, character, play-area clamp,
  figure, contact, rig, post, sky, shadows, spells, terrain, figure
  sync, wake, worm, spray, scene.render, overlay.update, endFrame.
- Auto-start lives here. Loop runs before any click. Click only asks
  for pointer lock in input.js. WASD keys register with zero lock, so
  held W walks before first click. SNOWFLOW_NOTES root cause 4.
- input.js: pointerlockchange sets input.locked and drops held keys,
  surf, spellHeld2 on unlock. Mouse look, surf, wheel gate on locked.
  F1 and Backquote toggle the settings overlay. Overlay z-index 80.
- Layer ladder today: canvas, hint 50, overlay 80, boot 100,
  nogpu 200. HUD slot is z-index 40, under hint, clicks fall through.
- DOM paints over any canvas state. A live HUD proves the loop runs.
  A live HUD proves zero about the render. Gate stays player POV
  screenshots in Anthony Chrome, per SNOWFLOW_NOTES safe diff rules.

## Smallest next diff: Step 9a, HUD shell plus started flag

One commit. Two files touched, one file added. Zero WGSL. Zero new
material. Zero palette change. Markers wait for 9b with a fresh gate.
Reason: 9a fixes auto-start and proves HUD paint with zero render
risk. A black scene after 9a points at main.js logic alone. A black
scene after 9b points at the marker shader or warmUp wiring alone.
Bundling both blurs that signal.

### File 1: index.html

Insert after the hint div. Boot ids stay frozen and untouched.

```html
<div id="hud">
    <div id="hud-spice">SPICE 0 / 12</div>
    <div id="hud-time">2:00</div>
    <div id="hud-msg"></div>
</div>
```

CSS after the hint rules. Palette vars from Step 3 reused as-is:
--frost #f2e3c6, --accent #e07b2a.

```css
#hud { position: fixed; inset: 0; z-index: 40; pointer-events: none;
       opacity: 0; transition: opacity 700ms ease;
       font-variant-numeric: tabular-nums; }
#hud.show { opacity: 1; }
#hud-spice { position: absolute; top: 22px; left: 26px; font-size: 13px;
       letter-spacing: 0.24em; color: var(--frost);
       text-shadow: 0 1px 12px rgba(0,0,0,0.8); }
#hud-time { position: absolute; top: 16px; left: 50%;
       transform: translateX(-50%); font-size: 26px; font-weight: 200;
       letter-spacing: 0.18em; color: var(--frost);
       text-shadow: 0 1px 12px rgba(0,0,0,0.8); }
#hud-time.low { color: var(--accent); }
#hud-msg { position: absolute; top: 24%; left: 50%;
       transform: translateX(-50%); font-size: 15px;
       letter-spacing: 0.3em; text-transform: uppercase;
       color: var(--frost); text-shadow: 0 1px 14px rgba(0,0,0,0.85);
       opacity: 0; transition: opacity 400ms ease; }
#hud-msg.show { opacity: 1; }
```

Zero backdrop-filter. Blur over the WebGPU canvas repaints each frame.
Bearing and compass stay out of 9a. Timer owns top centre alone.
Hint line also gains the hold wording for lash in this same commit,
per the PROGRESS lash finding: "2 hold lash" replaces "2 lash".
One text line, zero logic. CEO may split it out if the gate blurs.

### File 2: src/game/hud.js, new, DOM only

```js
export class Hud {
    constructor() {
        this.root = document.getElementById("hud");
        this.spiceEl = document.getElementById("hud-spice");
        this.timeEl = document.getElementById("hud-time");
        this.msgEl = document.getElementById("hud-msg");
        this._spiceShown = -1;
        this._secShown = -1;
        this._msgUntil = 0;
    }
    show() { this.root?.classList.add("show"); }
    message(text, seconds, now) {
        if (!this.msgEl) return;
        this.msgEl.textContent = text;
        this.msgEl.classList.add("show");
        this._msgUntil = now + seconds;
    }
    update(spice, goal, timeLeft, now) {
        if (!Number.isFinite(spice) || !Number.isFinite(timeLeft)) return;
        if (!Number.isFinite(now)) return;
        if (spice !== this._spiceShown && this.spiceEl) {
            this._spiceShown = spice;
            this.spiceEl.textContent = "SPICE " + spice + " / " + goal;
        }
        const sec = Math.max(0, Math.ceil(timeLeft));
        if (sec !== this._secShown && this.timeEl) {
            this._secShown = sec;
            const m = Math.floor(sec / 60);
            const s = sec - m * 60;
            this.timeEl.textContent = m + ":" + (s < 10 ? "0" : "") + s;
            this.timeEl.classList.toggle("low", sec <= 15);
        }
        if (this.msgEl && now >= this._msgUntil) {
            this.msgEl.classList.remove("show");
        }
    }
}
```

DOM writes fire on change alone. Spice text writes once per collect.
Timer text writes once per second. Zero per-frame layout cost.

### File 3: src/main.js, three small hunks

Hunk A, import plus construct beside overlay:

```js
import { Hud } from "./game/hud.js";
// after const overlay line:
const hud = new Hud();
let started = false;
let spice = 0;
const SPICE_GOAL = 12;
let timeLeft = 120;
```

Hunk B, started flag inside run loop, right after dt compute.
Pre-start branch skips sim updates and still renders one frame,
so the boot fade reveals a live scene with a still character:

```js
if (!started && input.locked) {
    started = true;
    hud.show();
    hud.message("collect the spice", 3, time);
}
if (!started) {
    scene.render();
    overlay.update(dtMs, engine);
    endFrame();
    return;
}
timeLeft = Math.max(0, timeLeft - dt);
hud.update(spice, SPICE_GOAL, timeLeft, time);
```

Hunk C, expose for QA beside existing globalThis.SNOWFLOW fields:
add hud, plus getters via a small state object if CEO wants console
checks. Optional. Skip it if the hunk grows.

Values locked for 9a: goal 12, timer 120 s, low warning at 15 s,
message hold 3 s. Timer reaching 0 in 9a only paints 0:00 in accent.
Win, timeup, restart land in 9b with markers, one gate each.

## NaN guards

- dt: keep the 100 ms ceiling. Add a floor guard before any use:
  `if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0;` then dt from
  dtMs as today. Pre-start branch returns before character.update,
  so dt 0 reaches zero sim code per frame. Feeding dt 0 into the
  full chain stays banned. Controller clamp h into [1/240, 1/30]
  still guards the acceleration division on live frames.
- timeLeft: Math.max(0, ...) each frame. dt finite per guard above,
  so timeLeft stays finite. Hud.update rechecks finite on spice,
  timeLeft, now and returns early on any bad value. HUD keeps last
  good paint. Zero NaN text reaches the DOM.
- spice and goal: integers, spice starts 0, goal const 12. 9b
  increments spice by 1 per collect behind a distance check with
  finite position guards, squared distance, zero sqrt, zero divide.
- Message clock: now comes from loop time, finite per dt guard.
  _msgUntil starts 0, first update hides the empty message safely.
- Zero new WGSL in 9a, so zero reserved-word risk, zero uniform
  wiring, zero warmUp debt. Those guards belong to 9b markers:
  custom WGSL pair, registry imports, whenReady gate, spell light
  pool untouched, heightAt finite check per spawn.

## Gate screenshots needed, Anthony Chrome, player POV

Shot 1, load, zero click: dunes lit, character centre, hint visible
with "2 hold lash", HUD hidden, timer absent. Hold W for 3 s with
zero click first: character stays put. Auto-start fix proven.
Shot 2, click plus W 5 s: HUD shows SPICE 0 / 12 top left, timer
near 1:55 top centre, "collect the spice" visible or just faded,
hint still readable, track behind character, worm still correct.
Shot 3, wait or set timer low via console if exposed: timer under
0:15 paints accent orange, digits hold tabular width, zero jitter.
Fail signs: black canvas, character walks pre-click, HUD over hint,
HUD eats the click and pointer lock fails, timer ticks pre-click.
Any fail sign means revert first, debug second.

## Risks

- Pre-start render branch skips post.update and sky.render. TAA and
  sky hold warm-up state for those frames. Risk is a stale first
  frame behind the boot fade. Shot 1 catches it. Fix if seen: call
  post.update(0, 0, rig.distance) and sky.render(rig, time) in the
  pre-start branch, values copied from the warm-up block.
- Pointer lock needs a user gesture on canvas. HUD pointer-events
  none keeps the click path clear. Shot 2 proves lock still lands.
- Timer runs during pointer unlock in 9a. Pause on unlock waits for
  9c per r7-072. Acceptable for one gate cycle, note it in PROGRESS.
- HUD counter with zero markers reads as dead UI for one step.
  9b follows at once after the 9a gate. Keep the gap short.
- Step 8 riding gate still pending. Landing 9a ahead of that gate
  mixes two unproven changes in one screenshot. Wait for step 8.

## Revert point

9a lands as one commit on the last green gate commit. CEO records
the parent hash in PROGRESS.md at push time. Revert is one
git revert of the 9a commit. 9a touches zero shader logic, zero
palette values, zero boot ids, zero worm code. Revert restores the
exact gated scene. HUD divs vanish with the commit. Counter and
timer live in memory alone, zero persisted state to clean.

## Top recommendation

Ship 9a exactly as specced after the step 8 gate: started flag,
HUD DOM, hud.js, hint hold wording. Zero WGSL. Then 9b markers
plus collect plus win and restart, own commit, own gate.
