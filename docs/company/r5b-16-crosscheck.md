# Employee 16 Cross-Check: Title r5-17 Click Flow for Audio Start

Scope: read-only cross-check of `docs/company/r5-17-title.md` against `docs/company/r5-16-audio.md`, the current `index.html` (863 lines), `src/main.js`, `src/core/input.js`, `src/core/loading.js`, `src/game/audio.js`, and `src/game/touch.js`, plus the pristine Snow Flow title and input files. This note is the only file written. No code was changed and no browser test was run.

## Verdict

r5-17 is correct for the desktop mouse path it describes, and its proposed smallest reskin would preserve audio start on that path. The gap is scope. r5-17 treats the canvas click as the click flow, while the current title screen has clickable controls of its own, and two whole input routes (keyboard first and touch) never produce a canvas click at all. On those routes audio never starts, and the ride never starts either, because both hang off the same canvas click. The fix is small and belongs in `src/main.js`, not in the title file. Detail below.

## The actual click sequence today

Registration order in `src/main.js` decides firing order, because all three listeners sit on the same canvas:

1. `initInput(canvas, ...)` at `src/main.js:213` registers the pointer lock listener first (`src/core/input.js:77` to `79`): click requests pointer lock when unlocked.
2. `new GameAudio()` at `src/main.js:220`, then `canvas.addEventListener("click", () => audio.start())` at line 222. Construction only sets fields. The AudioContext is created inside the click handler, synchronously, and `_resume()` is called in the same handler (`src/game/audio.js:80` to `114`). That satisfies the autoplay gesture rules r5-16 lists.
3. After warm-up, `let started = !!SHOT` and a third canvas click listener setting `started = true` at `src/main.js:292` to `293`, just before `engine.runRenderLoop` at line 295 and well before `await loading.done()` at line 423.

So one canvas click fires, in order: pointer lock request, audio start, ride start. The three are independent listeners. A pointer lock refusal does not block audio or the ride, and an audio failure is caught inside `start()` and cannot block the ride. Repeat clicks are safe: `start()` only resumes an existing context, and `started` stays true. Esc to unlock and click to relock therefore keeps audio running with no double beds, matching the r5-16 acceptance list.

Reachability of that click is a title layer question, and here r5-17 checks out against the current file:

- While loading, `#boot` covers the screen at z-index 100 (`index.html:52`) with no `pointer-events: none`, so clicks land on the boot layer and never reach the canvas.
- `loading.done()` adds `gone` to `#boot` and `show` to `#hint`, then removes `#boot` after 6000ms (`src/core/loading.js:218` to `225`). `#boot.gone` sets `opacity: 0` and `pointer-events: none` (`index.html:61`), so the canvas is clickable from the first frame of the 900ms fade, not after it.
- `#hint` is `pointer-events: none` (`index.html:725`), so clicking the hint text itself still lands on the canvas. HUD and compass layers are also click-through (`src/game/hud.js:41`, `src/game/compass.js:111`).
- The hint wording already says click to ride (`index.html:748`), which is the wording r5-17 asked for.

One timing point r5-17 did not need but audio does: the audio and pointer lock listeners register before warm-up, while the `started` listener registers after warm-up. No user click can slip between them, because `#boot` still covers the canvas for the whole warm-up. The only input that can act during loading is the keyboard, covered below.

## Where r5-17 and the current build part ways

1. **The current title screen does have click handling.** r5-17 says click flow is untouched by its reskin because there is no click handling in the pristine title file to touch. True of pristine. The current `index.html` adds a quality picker with its own click listener at line 854, and quality buttons at lines 768 to 776. A click on a quality button is a qualifying user gesture for autoplay purposes, but the handler only saves the pick to localStorage and the window value. It does not call `audio.start()`, does not set `started`, and does not request pointer lock. Same for a plain click anywhere else on the boot layer: no listener, nothing happens. A player who clicks the title during loading has spent a gesture and gained nothing, then must click again after the fade. The hint appearing only after `loading.done()` softens this, since click to ride is never promised during loading. Still, the r5-17 acceptance checks should say so explicitly, because a tester clicking the title early will read silence plus a still rider as a bug.
2. **The r5-17 acceptance list omits audio and ride start.** Its final check reads: boot fades on load, hint shows for six seconds, click on canvas takes pointer lock. That was written from the title seat. For the reskin to be safe to apply, the check needs two more clauses: the same click starts the wind bed, and the same click starts the ride and timer (`gameDt` goes from 0 to `dt` at `src/main.js:322`, feeding both `character.update` and `objectives.update`). Without those clauses, a reskin that broke `pointer-events: none` on `.gone` or `#hint` would pass the title checks while silently killing audio, pointer lock, and the run in one move.
3. **Keyboard first never starts audio, and never starts the ride.** This is r5-16 gap 1, confirmed in current code, with a sharper edge than r5-16 stated. Keydown registers whether locked or not (`src/core/input.js:127` onward), so W, Space, digits, M, and R all register before any click. But `started` only flips on canvas click, so `character.update` and `objectives.update` receive `gameDt` of 0 and the worm stands still no matter what is held. Meanwhile the edge flags are processed before `gameDt` is computed (`src/main.js:307` to `315`), so M toggles mute, R restarts objectives, and spell or breach presses call `audio.ability()` and `audio.breach()` into a context that does not exist yet. Those calls are guarded and lost, not queued. Net effect for a keyboard first player: keys visibly do nothing, no sound, until a mouse click they may never make. r5-17 proposed a started flag fix for auto-start that included first movement key as a trigger. The shipped flag took the click half only. Audio needs the same second trigger.
4. **Touch never starts audio, and never starts the ride.** Also r5-16 gap 1, confirmed, same sharpening. Touch buttons are `pointer-events: auto` inside a click-through root (`src/game/touch.js:65` and `91`) and listen on `pointerdown` (line 506). A tap on a button never reaches the canvas, so no canvas click fires, so `audio.start()` and `started` never run. A tap on empty desert between buttons does reach the canvas and would start both, plus request pointer lock, which touch browsers generally ignore. So touch audio depends on the player tapping bare canvas first, which nothing on screen asks for. The hint text is desktop wording (click to ride, W boost, Space breach) shown to touch players too.
5. **Focused quality button edge case.** If a player clicks a quality button during loading, it keeps keyboard focus. After the fade, Space is safe because the keydown handler prevents default on Space (`src/core/input.js:134` to `135`), so it cannot retrigger the button. Enter is not prevented, so Enter would re-click the focused quality button instead of doing anything in game, for up to six seconds until `#boot` is removed and focus drops. Minor, and it vanishes if the r5-17 smallest reskin removes the picker. Worth one line in the reskin notes either way.
6. **`start()` return value still overpromises.** r5-16 gap 2 stands: `start()` returns true once the graph exists, even if the context is still suspended (`src/game/audio.js:82` to `85` and `114` to `115`). Nothing in the title flow reads the return value, so this is a documentation trap only. The click handler at `src/main.js:222` discards it.

## What the r5-17 smallest reskin does to audio

Nothing, provided the diff stays as written. It changes text and colour values only, keeps every id, class, z-index, and the script tag, and keeps `#boot.gone` and `#hint` pointer behaviour byte-identical. Audio start survives untouched. Removing the quality picker actually removes the wasted-gesture click and the focused button edge case, at the cost of the quality feature itself, which is a CEO call r5-17 already flagged. The one edit this cross-check asks for is to the acceptance checks, per point 2 above, so the audio and ride clauses ride along with whoever applies the diff.

## Smallest fix for the gaps, for the CEO to approve

One shared unlock function in `src/main.js`, registered on three gestures, replacing the two separate canvas click listeners:

```js
let started = !!SHOT;
const beginRide = () => { started = true; audio.start(); };
canvas.addEventListener("click", beginRide);
window.addEventListener("keydown", beginRide);
window.addEventListener("pointerdown", beginRide);
```

Notes on the shape:

- `audio.start()` is idempotent and `started = true` is idempotent, so leaving the listeners registered forever is the retry pattern r5-16 asked for. Every later click, key press, or tap re-resumes a suspended or interrupted context for free.
- Window `pointerdown` covers touch buttons, the quality picker, and bare canvas in one listener, and it fires before `click`, still inside the gesture. It also means a quality click during loading would start audio early and set `started` while the boot screen still covers the scene, so the timer would burn behind the title. If that matters, gate the `started` half on the boot layer being gone, or register the window listeners only after `loading.done()`. Audio starting early behind the title is harmless and arguably good, since the wind bed would already be live at reveal. The timer is the part to protect.
- Window `keydown` has the same early timer question during loading, plus one more: F1 and Backquote toggle the overlay through the same keydown path, and starting the ride on an F1 press before reveal would be wrong. Registering after `loading.done()` solves both. A movement key check is the alternative, but it duplicates the key map from `input.js`.
- Pointer lock stays canvas click only, in `input.js`, untouched. Keyboard and touch starts simply run without lock, which the input struct already supports.
- No title file change is needed. Hint wording for touch players is a separate small text decision.

## Acceptance checks for whoever applies the fix

1. Desktop: load, wait for fade, click canvas once. Pointer locks, wind bed fades in, rider and timer start. This is the current behaviour and must not regress.
2. Desktop keyboard first: reload, wait for fade, press and hold W without clicking. Audio starts and the ride starts. Mouse look still needs a click for pointer lock.
3. Touch or coarse pointer emulation: reload, wait for fade, tap a touch button first, never bare canvas. Audio starts and the ride starts.
4. Loading guard: click a quality button and press W during loading. After the fade, the timer reads full and the rider is at the start line. Audio may already be live; the clock must not have burned.
5. Esc to unlock, click to relock: audio keeps running, no double beds, timer keeps its value.
6. M before first click, then click: opens silent, M again unmutes. This already works through mute state applying at context creation and must keep working.
7. Player POV screenshot at the usual gate. Audio changes no pixels, so any visual delta means something else moved.

## Files touched

- `docs/company/r5b-16-crosscheck.md` (this note) only. Game code, title file, and r5-17 untouched.
