# r8-062 Step 9 spice loop plus HUD

Role: employee 62. Note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-071 to r7-080 spice notes,
index.html, src/main.js, src/core/input.js, src/core/loading.js.
State: Steps 4a, 5, 6 passed gate Dec 20 19:19 to 19:22 HKT.
PROGRESS.md now shows Step 8 riding pushing, gate pending.
Step 9 waits for the Step 8 gate. Order holds.

## Teach-back: original mechanism

Original Snow Flow has zero spice, zero score, zero timer, zero game HUD.
The only player text is the hint div in index.html line 178.
Hint CSS sits at z-index 50, pointer-events none, opacity 0.
loading.js done() adds the show class, then removes hint after 6000 ms.
Boot ids view, boot, boot-bar, boot-phase, hint, nogpu stay frozen.
src/ui/overlay.js is the F1 perf overlay. It serves debug duty only.

main.js boot builds sky, shadows, depth prepass, terrain, character,
figure, spray, contact, wake, spells, worm, post, overlay, in that order.
Warm-up compiles every material behind the boot screen, then three real
scene.render() frames run, then spells.finishWarmUp() runs.
Run loop starts before loading.done() fades the boot screen.
Click only requests pointer lock in input.js. The sim runs pre-click.
SNOWFLOW_NOTES root cause 4 names this auto-start flow.
Root cause 1: DOM HUD stayed live over a black canvas. HUD proves DOM only.
Gate shots must show dunes, character, and HUD in one frame.

Frame dt today, main.js lines 226 to 231: dtMs caps at 100 ms,
dt equals 0 under freezeTime, else dtMs divided by 1000, time adds dt.
Gap: a negative or NaN dtMs passes through. NaN fails the cap test.
Controller h clamp [1/240, 1/30] guards the one dt division in the tree.
Clamp and damp pass NaN through forever, per SNOWFLOW_NOTES dt rules.
Spell light pool has four slots, owned by spells. Step 9a touches zero
pool slots, zero shaders, zero materials, zero warm-up paths.

## Top recommendation

Ship Step 9a alone first: HUD shell, started flag, dt guard.
Markers wait for 9b. Collect rules wait for 9c. Each slice gets one
commit, one push, one screenshot gate. r7-071, r7-072, r7-078, r7-079,
and r7-080 all land on this split. 9a proves timer and start latch with
zero render risk, so a 9b marker fault stays easy to isolate.

## Exact smallest next diff: Step 9a

Files: index.html, src/main.js, new src/game/hud.js. Three files total.
Goal value 12. Run time value 120 seconds. Timer holds at 0:00 in 9a.
Fail state waits for 9c, once collect rules exist.

### index.html

Insert CSS after the #hint.show rule. Palette vars come from Step 3.
Zero backdrop-filter. Blur over the canvas costs repaint each frame.

```css
#hud { position: fixed; inset: 0; z-index: 40; pointer-events: none;
       opacity: 0; transition: opacity 700ms ease;
       font-variant-numeric: tabular-nums; }
#hud.show { opacity: 1; }
#hud-spice { position: absolute; top: 22px; left: 26px; font-size: 13px;
       letter-spacing: 0.24em; color: var(--frost);
       text-shadow: 0 1px 12px rgba(0, 0, 0, 0.8); }
#hud-time { position: absolute; top: 16px; left: 50%;
       transform: translateX(-50%); font-size: 26px; font-weight: 200;
       letter-spacing: 0.18em; color: var(--frost);
       text-shadow: 0 1px 12px rgba(0, 0, 0, 0.8); }
#hud-time.low { color: var(--accent); }
#hud-msg { position: absolute; top: 24%; left: 50%;
       transform: translateX(-50%); font-size: 15px;
       letter-spacing: 0.3em; text-transform: uppercase;
       color: var(--frost); text-shadow: 0 1px 14px rgba(0, 0, 0, 0.85);
       opacity: 0; transition: opacity 400ms ease; }
#hud-msg.show { opacity: 1; }
```

Insert after the hint div, before the boot div. Boot ids stay untouched.
z-index 40 sits under hint at 50, boot at 100, nogpu at 200.

```html
<div id="hud">
    <div id="hud-spice">SPICE 0 / 12</div>
    <div id="hud-time">2:00</div>
    <div id="hud-msg"></div>
</div>
```

Bearing element stays out of 9a. Compass work owns that slot later.

### src/game/hud.js, new, DOM only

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
        if (!this.msgEl || !Number.isFinite(now)) return;
        this.msgEl.textContent = text;
        this.msgEl.classList.add("show");
        this._msgUntil = now + seconds;
    }
    update(spice, goal, timeLeft, now) {
        if (this.spiceEl && spice !== this._spiceShown) {
            this._spiceShown = spice;
            this.spiceEl.textContent = "SPICE " + spice + " / " + goal;
        }
        const safe = Number.isFinite(timeLeft) ? timeLeft : 0;
        const sec = Math.max(0, Math.ceil(safe));
        if (this.timeEl && sec !== this._secShown) {
            this._secShown = sec;
            const m = Math.floor(sec / 60);
            const s = sec - m * 60;
            this.timeEl.textContent = m + ":" + (s < 10 ? "0" : "") + s;
            this.timeEl.classList.toggle("low", sec <= 15);
        }
        if (this._msgUntil && Number.isFinite(now) && now > this._msgUntil) {
            this._msgUntil = 0;
            this.msgEl?.classList.remove("show");
        }
    }
}
```

DOM writes fire on value change only. Spice text writes once in 9a.
Timer text writes once per second. Message expiry uses game time.

### src/main.js, five small hunks

Hunk 1, import beside the Overlay import near line 31:

```js
import { Hud } from "./game/hud.js";
```

Hunk 2, construct beside overlay creation, before initInput:

```js
const hud = new Hud();
```

Hunk 3, start latch plus run state, placed just before the run loop
block near line 221, after spells.finishWarmUp():

```js
let started = false;
let spice = 0;
const SPICE_GOAL = 12;
let timeLeft = 120;
const startRun = () => {
    if (started) return;
    started = true;
    hud.message("collect 12 spice blooms", 4, time);
};
canvas.addEventListener("click", startRun);
document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement === canvas) startRun();
});
```

Wait: time declares inside the run loop block area at line 223.
Place hunk 3 after `let time = 0;` so the closure reads a live binding.
Click alone starts the run, so an iframe pointer-lock failure still
starts the timer. Esc unlock keeps started true. Restart waits for 9c.

Hunk 4, dt guard plus timer tick. Replace lines 228 to 231:

```js
if (!(dtMs > 0)) dtMs = 0;
else if (dtMs > 100) dtMs = 100;
const dt = S.freezeTime ? 0 : dtMs / 1000;
time += dt;
const gameDt = started ? dt : 0;
timeLeft = Math.max(0, timeLeft - gameDt);
```

Sim calls keep plain dt, exactly as today. World motion pre-click
stays identical to the passed Step 8 gate behaviour. Only the spice
timer waits for start. This keeps 9a blast radius at DOM plus timer.

Hunk 5, HUD tick plus show. Add before endFrame() in the loop:

```js
hud.update(spice, SPICE_GOAL, timeLeft, time);
```

Add after await loading.done():

```js
hud.show();
```

HUD appears with the hint, reading SPICE 0 / 12 and 2:00, timer held.

## NaN guards

1. dtMs guard `!(dtMs > 0)` catches 0, negative values, and NaN in one
   test, since every comparison with NaN returns false. Cap stays 100.
2. gameDt equals 0 pre-start and under freezeTime. Timer subtraction
   uses gameDt only. Zero division enters the diff. Zero damp enters.
3. timeLeft floors at 0 through Math.max. Finite inputs stay finite.
4. Hud.update coerces a non-finite timeLeft to 0 for display. A poisoned
   value shows 0:00 in accent colour, visible in the gate shot.
5. Hud.message and message expiry check Number.isFinite on now.
6. Spice count stays an integer literal in 9a. Collect maths in 9c owes
   squared-distance checks plus finite position checks before any write.
7. Marker spawn in 9b owes heightAt finite checks plus play-area clamp
   before writing positions, per r7-073 and r7-075.

## Gate screenshot needed

Anthony Chrome, player POV, live link, after Step 8 gate passes.
Shot 1, pre-click, wait 5 seconds after boot fade: dunes, character,
worm, hint line, SPICE 0 / 12 top left, 2:00 top centre. Timer held.
Shot 2, click, hold W 5 seconds: timer reads 1:55 or lower, collect
message visible or just faded, character moved, trench visible.
Shot 3, cast 1 and hold 2: Surge and Lash read amber, HUD still clean,
zero overlap with hint. Console clean: zero compile errors, zero NaN
warnings. Any black frame, timer moving pre-click, or HUD over a dead
canvas fails the gate. Revert first, debug second.

## Risks

- Timer fairness: click starts the clock, pointer lock may lag a frame.
  One frame at 120 seconds is noise. Accept.
- HUD clutter on small windows: 13px and 26px text, pointer-events
  none, zero layout shift. Gate shot judges it.
- Message text promises blooms before 9b ships markers. Message lives
  4 seconds. Wording still sets the goal. Accept for one slice, or
  swap text to "collect the spice" until 9b lands. CEO call.
- dt guard touches the frame loop. Behaviour change covers clock jumps
  only: dtMs 0, negative, or NaN now yields dt 0 for one frame.
  Controller h clamp already absorbs dt 0. Risk stays tiny.
- Local git holds one Init commit, 5450397, with steps as uncommitted
  changes. Revert safety depends on the CEO commit before 9a.

## Revert point

CEO records the pre-9a commit hash in PROGRESS.md at push time.
9a lands as one commit touching index.html, src/main.js, src/game/hud.js.
Revert equals git revert of that single commit. Zero terrain, sky,
character, spell, worm, or post files change. Revert restores the exact
Step 8 green state.

## Later slices, for the record

9b: spice markers, custom WGSL only, warmUp whenReady gate, self-lit
amber, zero spell pool slots, zero stock materials.
9c: collect radius check, count increment, respawn, win and fail states,
restart. Pool light hook only after 9c gate passes, if still wanted.
