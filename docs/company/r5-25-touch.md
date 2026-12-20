# Round 5, Employee 25, Touch study

Read only study. Sources: pristine `snowflow-reference/src/core/input.js`
(155 lines), current `DuneSandworm/src/game/touch.js` (589 lines), prior maps
`25-touch.md` and `r2-25-touch.md`, plus the wiring in `src/main.js` and the
diff of current `src/core/input.js` against pristine. Nothing edited except
this note.

## Teach-back: the input state shape

One exported mutable struct, `input`, that every system polls. No events fire
into game code and nothing allocates per frame. The fields fall into four
kinds, and the kind decides who may write a field and when:

| Kind | Pristine fields | Written by | Cleared by |
| --- | --- | --- | --- |
| Derived axes | `moveX`, `moveZ`, `moving`, `sprint` | `pollInput()` once per frame, from the private `keys` table | overwritten next poll |
| Accumulators | `lookX`, `lookY` (radians), `zoomDelta` | event handlers add into them | `endFrame()` zeroes them |
| Held flags | `surf` (RMB), `spellHeld2` | keydown/keyup, mousedown/mouseup | the matching release, blur, pointer unlock |
| Edge flag | `spellPressed` (0, else 1 to 5) | keydown only, repeats ignored | `endFrame()` |
| Session flag | `locked` | `pointerlockchange` | `pointerlockchange` |

Pointer handling in pristine, in full: there are no Pointer Events and no
touch handling at all. It is mouse plus pointer lock. A canvas click calls
`requestPointerLock()` when unlocked. `mousemove` adds
`movementX/Y * 0.0022` into `lookX/lookY`, gated on `locked`. Right
`mousedown` sets `surf`, gated on `locked`; `mouseup` clears it ungated, so a
release outside lock still lands. `wheel` adds `deltaY * 0.0016` into
`zoomDelta`, gated on `locked`, with `preventDefault` and `passive: false`.
`contextmenu` on the canvas is prevented. Losing pointer lock or window blur
clears the whole `keys` table plus `surf` and `spellHeld2`, so the character
cannot run off while unfocused. Keyboard: WASD and arrows resolve in
`pollInput()` with a unit disc clamp, Shift is `sprint`, Digit1 to Digit5 set
`spellPressed`, Digit2 also holds `spellHeld2`, F1 and Backquote toggle the
overlay whether locked or not.

Dune additions on top of pristine, for reference: held `breach` plus edges
`breachPressed`, `mutePressed`, `restartPressed` (Space, M, R), look spike
cap, wheel deltaMode normalisation, and `pollInput()` OR-ing `keys.Space`
into `input.breach`. The shape rules above still hold.

## Safe touch addition rules

The current `touch.js` already follows most of these. Keep them as law for
any repair or extension:

1. **Never write the struct from a pointer handler.** `pollInput()`
   overwrites the derived axes every frame, and an edge written between the
   system updates and `endFrame()` gets cleared unread. Handlers write only
   private state: held pointer id Sets, a breach count, a spell queue.
   One `apply()` per frame, straight after `pollInput()` and before any
   consumer, merges private state into the struct. Wiring in `main.js` is
   already exactly this: import line 45, construct line 221, `pollInput()`
   then `touch.apply()` at line 304.
2. **Idle means silent.** With no finger down and nothing queued, `apply()`
   writes nothing. Keyboard and mouse play must stay bit for bit what
   `pollInput()` left. The current code honours this, including leaving
   `sprint` alone when neither boost nor brake is held.
3. **Respect the four kinds.** Held mirrors the physical finger. Edges land
   for exactly one frame and let `endFrame()` clear them. Accumulators get
   added into, never assigned. Derived axes get merged then re-clamped to
   the same unit disc `pollInput()` uses, brake winning over boost.
4. **Queue behind the keyboard, never overwrite it.** A queued spell waits
   while `spellPressed` is already set that frame, so both casts survive.
   Axes add onto keyboard axes instead of replacing them.
5. **Own your releases.** `spellHeld2` is latched by touch only when touch
   set it (`_ribbonLatched`), with a three frame minimum so a quick tap on
   ability 2 still casts. Touch must never clear a held flag the keyboard
   is holding.
6. **Track fingers by pointer id, expect vanishing fingers.** One Set per
   button, `setPointerCapture` in a try/catch, and release handling on
   `pointerup`, `pointercancel`, and `lostpointercapture`. Window blur and
   tab hide clear all held state and queues, mirroring the pristine blur
   and unlock behaviour.
7. **Desktop gets zero DOM.** Mount only on a coarse primary pointer, a
   pointer type change to coarse, or the first real `touchstart` on hybrid
   hardware. The root overlay is `pointer-events: none` with no background;
   only the buttons take events, each with `touch-action: none`,
   `preventDefault`, and `stopPropagation`, so buttons never trigger the
   canvas click that requests pointer lock or starts audio.
8. **Import and construction must never block boot.** The module top level
   is constants only, no DOM access, no side effects, and the constructor
   guards a missing `document`. Keep it that way. Any future mount code
   stays feature-detected, because a throw in the constructor lands before
   warm-up and the run loop.
9. **Missing pieces, if added later, follow the same pattern.** Held
   `breach` and `surf` would be set and cleared inside `apply()` from
   private held state. Drag look and pinch zoom would queue radian and
   zoom deltas privately and add them into `lookX/lookY/zoomDelta` inside
   `apply()`; writing accumulators straight from a handler can land after
   the camera read and before `endFrame()`, losing the delta.

Known gaps in the current file, stated plainly: holding the Breach button
gives only the one frame `breachPressed` edge, since `apply()` never writes
held `input.breach`, even though `pollInput()` carries a comment expecting
touch to write it and the controller reads `breachPressed || breach`. There
is no touch path for `surf`, look, zoom, mute, or restart. The first real
touch on hybrid hardware only reveals the buttons; that press itself is not
captured. None of these gaps can break desktop play.

## Black-scene verdict

**Touch is not the black scene on desktop. Cleared, with one narrow
exception for coarse-pointer devices.**

Evidence:

- `node --check src/game/touch.js` passes. The module has no imports and
  no top level DOM, GPU, shader, scene, or settings access, so importing
  it at `main.js` line 45 cannot fail or paint anything.
- On a fine-pointer desktop the constructor mounts nothing. It only adds a
  passive `touchstart` listener and a `matchMedia` change listener. No
  DOM exists to cover the canvas.
- Even when mounted, the overlay root has no background and
  `pointer-events: none`. The six buttons are small translucent rings at
  the screen edges. Nothing in the CSS can paint a full black frame.
- Idle `apply()` writes nothing, and active `apply()` writes only bounded
  finite values: axes clamped to the unit disc, `sprint`, `breachPressed`,
  `spellPressed` 1 to 5, `spellHeld2`. It never touches `lookX`, `lookY`,
  `zoomDelta`, `locked`, or any render state, so it cannot move the
  camera, kill exposure, or feed NaN into the frame.
- The one theoretical path: on a coarse-pointer device, a throw inside
  the constructor mount at `main.js` line 221 would abort boot before
  warm-up and the run loop, leaving a black or stuck loading canvas. That
  needs a phone or tablet, or device emulation with a coarse pointer. A
  throw inside `apply()` would freeze the last presented frame rather
  than blacken it, and the current `apply()` body has no plausible throw
  path with the state the constructor builds.

Conviction test, if anyone still suspects it: load the build on desktop
Chrome with the touch import, construction, and `apply()` call removed, or
simply confirm the black frame reproduces with a fine pointer and no touch
DOM in the inspector. If black persists, touch is fully cleared and the
hunt stays in the render chain, where rounds 3 already pointed.
