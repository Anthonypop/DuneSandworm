# R4 Employee 4: Input

Scope: `src/core/input.js` read line by line, 155 lines, in the Step 1 tree.
Owned diff: none until the Step 1 gate is green. Later work is label renames only, per `COMPANY.md`.
Revert point: `25e6800`.
Code edits in this report: none.

## How the file is built

One shared mutable object named `input` holds all state. Game systems poll that object each frame. The file fires no events into game code and allocates nothing per frame. A private `keys` object tracks held keys by `e.code`, so bindings follow physical key position.

| Lines | Section | What it does |
|---|---|---|
| 1 to 6 | Header comment | States the polling design and the reason for pointer lock: mouse look through pointer lock leaves the right mouse button free for snow-surf. |
| 8 to 30 | `input` struct | Movement axes `moveX` and `moveZ`, `moving` flag, accumulated `lookX` and `lookY` in radians, `zoomDelta`, held flags `surf` and `sprint`, `spellPressed` (0 for none, 1 to 5 for a cast), `spellHeld2` for the held Ribbon cast, and `locked` for pointer lock state. |
| 32 to 37 | Private state | `keys` map, `LOOK_SCALE` of 0.0022 radians per mouse count, and the stored overlay toggle callback. |
| 43 to 48 | `initInput` start, click handler | Stores the overlay hook. A click on the canvas calls `canvas.requestPointerLock()` when the pointer is unlocked. The handler checks no button value. |
| 50 to 58 | `pointerlockchange` | Sets `input.locked` from `document.pointerLockElement === canvas`. On unlock, every held key clears, plus `surf` and `spellHeld2`, so the character stops instead of running on while unfocused. |
| 60 to 64 | `mousemove` | Runs only while locked. Adds `movementX` and `movementY`, each times 0.0022, into `lookX` and `lookY`. |
| 66 | `contextmenu` | Prevents the browser menu on the canvas, keeping right click usable for surf. |
| 68 to 75 | `mousedown` and `mouseup` | Pressing button 2 (right button) sets `surf` true, gated on locked. Releasing button 2 sets `surf` false with no lock check, so a release always lands. |
| 77 to 85 | `wheel` | Runs only while locked. Prevents page scroll and adds `deltaY` times 0.0016 into `zoomDelta`. Registered with `passive: false` so `preventDefault` works. |
| 87 to 102 | `keydown` | F1 or Backquote toggles the overlay in either lock state, prevents the browser default, and returns early. Auto-repeat events return next, so held keys register once. Other keys record into `keys`, and Digit1 to Digit5 set `spellPressed`, with Digit2 also setting `spellHeld2`. |
| 104 to 107 | `keyup` | Clears the key in `keys`. Releasing Digit2 clears `spellHeld2`. |
| 109 to 113 | `blur` | Window focus loss clears every held key, plus `surf` and `spellHeld2`. Same cleanup as unlock. |
| 116 to 122 | `SPELL_KEYS` | Maps `Digit1` through `Digit5` to spell numbers 1 through 5. |
| 124 to 143 | `pollInput` | Resolves held keys into movement axes once per frame. W and S drive `moveZ`, D and A drive `moveX`, arrow keys mirror WASD. Diagonal length clamps to a unit disc, so diagonal speed matches straight speed. Sets `moving` and `sprint` from either Shift key. |
| 145 to 151 | `endFrame` | Clears the per-frame accumulators at the end of the frame: `lookX`, `lookY`, `zoomDelta`, `spellPressed`. |
| 153 to 155 | `isDown` | Helper returning whether a key code is currently held. |

Frame wiring, checked in `src/main.js`: `initInput` runs once at boot with the overlay toggle hook, `pollInput()` runs each frame before update, and `endFrame()` runs at the end of the frame. Held state persists across frames. Look, zoom, and spell press values live for one frame each.

## Controls map, exactly as the original

| Control | Action | Condition |
|---|---|---|
| Click on canvas | Request pointer lock | Only while unlocked |
| Mouse move | Camera look, 0.0022 radians per count | Locked only |
| W or ArrowUp | Move forward, camera relative, `moveZ` +1 | Key held |
| S or ArrowDown | Move back, `moveZ` -1 | Key held |
| D or ArrowRight | Strafe right, `moveX` +1 | Key held |
| A or ArrowLeft | Strafe left, `moveX` -1 | Key held |
| W plus D, or any diagonal pair | Diagonal move at straight-line speed, axes normalised | Both keys held |
| ShiftLeft or ShiftRight | Sprint | Key held |
| Right mouse button hold | Snow-surf, `surf` true while held | Press must start while locked; release clears anywhere |
| Mouse wheel | Camera zoom, `zoomDelta` grows by `deltaY` times 0.0016 | Locked only; page scroll prevented |
| Digit1 | Spell 1, one press | Keydown, auto-repeat ignored |
| Digit2 | Spell 2 (Ribbon), held cast while the key stays down | Keydown sets it, keyup clears it |
| Digit3 | Spell 3, one press | Keydown, auto-repeat ignored |
| Digit4 | Spell 4, one press | Keydown, auto-repeat ignored |
| Digit5 | Spell 5, one press | Keydown, auto-repeat ignored |
| F1 or Backquote | Toggle settings overlay | Works locked and unlocked |
| Esc | Exit pointer lock | Browser behaviour; this file has no Esc handler |

Original quirks to expect, all from the code as written:

- Keyboard movement, sprint, and spell keys have no lock check. They register before any click, while mouse look, surf, and wheel wait for lock.
- Opposing keys cancel. W plus S gives `moveZ` 0, and A plus D gives `moveX` 0.
- Holding F1 or Backquote can toggle the overlay repeatedly, because that branch runs before the auto-repeat guard. A short tap is the intended use.
- Space, touch, and gamepad have no binding in this file. There is no jump control in the original input.
- The on-screen hint in `index.html` reads "click to look, wasd to move, f1 for settings". The full map above comes from the code, and the hint covers a subset.

## Pointer lock flow

1. Page loads unlocked. `input.locked` is false and the cursor is visible. Keyboard input already works. Mouse look, surf, and wheel stay inert.
2. Anthony clicks the canvas. The click handler calls `canvas.requestPointerLock()`.
3. The browser grants lock and fires `pointerlockchange`. The handler sets `input.locked` true. The cursor hides and mouse movement now feeds `lookX` and `lookY`.
4. While locked: mouse move looks, wheel zooms, right button hold surfs, and the context menu stays suppressed on the canvas.
5. Anthony presses Esc. The browser exits lock and fires `pointerlockchange`. The handler sets `input.locked` false and clears every held key, `surf`, and `spellHeld2`. A character mid-run stops at that moment.
6. Window blur runs the same cleanup, covering alt-tab and focus loss.
7. A fresh canvas click requests lock again and the cycle repeats. If a re-click right after Esc does nothing, wait a second and click again. Relock timing sits with the browser, outside this file.

## Step 1 gate: what Anthony should test

Gate from `COMPANY.md`: a screenshot in Anthony Chrome showing the snow scene rendering and the character moving. Input passes when each item below behaves as listed. Report pass or fail per item, with what was seen.

Minimum gate set, in order:

1. Load the page. Snow scene renders. Cursor visible, hint line readable.
2. Click the canvas once. Cursor hides. That is pointer lock engaged.
3. Move the mouse left, right, up, down. Camera follows smoothly in each direction.
4. Hold W for a few seconds. Character moves forward through the scene. This is the moving proof for the gate screenshot.
5. Press Esc. Cursor returns and the character stops, even with W still held down.
6. Click the canvas again. Cursor hides again and mouse look works again.

Full input sweep, same session, each item once:

7. S, A, and D each move the character in the matching camera-relative direction. Arrow keys do the same.
8. W plus D together moves diagonally at normal speed.
9. Hold Shift with W. Character sprints. Release Shift and speed drops back.
10. Hold the right mouse button while moving. Surf engages. Release it and surf ends. No browser menu appears at any point.
11. Roll the wheel both ways. Camera zooms in and out. The page itself stays still.
12. Tap Digit1, Digit3, Digit4, Digit5. Each spell fires once per tap.
13. Hold Digit2. Ribbon stays active while held and ends on release.
14. Tap F1. Settings overlay opens. Tap F1 again and it closes. Repeat with Backquote.
15. Hold W and right mouse button, then alt-tab away and back. Character stands still on return, with no stuck run or stuck surf.

Failure signs worth reporting exactly as seen: cursor never hides after a click, camera ignores the mouse while locked, character keeps moving after Esc, right click opens a browser menu, wheel scrolls the page, a spell repeats while its key is held, or the overlay flickers open and shut from one short F1 tap.
