# Employee 25: Mobile and Touch Check

## What changed

New file `src/game/touch.js` with a `TouchControls` class and an
`isTouchDevice()` helper. Six on-screen buttons: steer left and steer right
at bottom left, Boost, Breach, Brake, and Ability in a two by two grid at
bottom right. The Ability button shows the number the next tap will cast
and cycles 1, 2, 3, 4, 5, then back to 1. Buttons use the sand, ink, and
spice orange palette with serif type, thin borders, round shapes, and
safe-area insets. Each button tracks pointer ids, so steering with one
thumb while holding Boost with the other works. Window blur and tab hide
clear all held state, so the worm never runs away after an OS gesture.

Buttons appear only on touch devices. Detection uses a coarse primary
pointer, with `ontouchstart` as a fallback. Hybrid hardware that reports a
fine pointer reveals the buttons on the first real touch. A plain desktop
gets no DOM at all.

## Files touched

- Created `src/game/touch.js`
- Created `docs/company/25-touch.md` (this report)
- Read only: `COMPANY.md`, `src/core/input.js`, `src/main.js`,
  `src/character/controller.js`, `src/spells/spellSystem.js`
- Nothing else edited. `src/core/input.js` needs no change. See wiring.

## Button map

| Button | Writes through apply() | Keyboard match |
| --- | --- | --- |
| Steer left, held | moveX minus 1 | A |
| Steer right, held | moveX plus 1 | D |
| Boost, held | moveZ plus 1, sprint true | W plus Shift |
| Brake, held | moveZ minus 1, sprint false | S |
| Breach, tap | breachPressed true for one frame | Space |
| Ability, tap | spellPressed cycles 1 to 5 | Digit1 to Digit5 |

Ability 2 also holds `spellHeld2` while the finger stays down, with a
three frame minimum on a quick tap. Reason: the spell system ignores
`spellPressed` 2 and polls `spellHeld2` for the held Ribbon cast, so
`spellPressed` alone would leave ability 2 dead on touch. Holding the
Ability button on the press that shows 2 gives a long Ribbon.

## Exact wiring the CEO must add in src/main.js

Three lines. No change to `src/core/input.js`.

1. Import, near the other game imports:

```js
import { TouchControls } from "./game/touch.js";
```

2. Construct once, anywhere before the run loop starts. Next to the
   `initInput(canvas, ...)` call is a clean spot. The shared `input`
   struct is already imported in main.js:

```js
const touch = new TouchControls(input);
```

3. Apply every frame, straight after `pollInput()` and before
   `character.update(dt, rig)`:

```js
pollInput();
touch.apply();
```

Order matters, for these reasons:

- `pollInput()` overwrites `moveX`, `moveZ`, `moving`, and `sprint` from
  the keyboard every frame. Touch handlers writing those fields directly
  would lose their work at the next poll. So the class keeps held state
  internally and `apply()` merges it into the struct after the poll.
  Touch axes add onto keyboard axes, then clamp to the same unit disc
  `pollInput()` uses. Brake wins over Boost and kills sprint that frame.
- Breach and ability taps queue inside the class. `apply()` writes
  `breachPressed` and `spellPressed` for exactly one frame, the controller
  and spell system read them that frame, and `endFrame()` clears both at
  the end of the frame. A pointer handler writing those fields directly
  could land between the system updates and `endFrame()` and lose the tap.
- If the keyboard already set `spellPressed` that frame, the touch cast
  stays queued and lands the next frame. Both casts survive.
- With no finger down and nothing queued, `apply()` writes nothing.
  Keyboard and mouse play stays exactly as `pollInput()` left it.

Optional: `touch.enabled` reports whether the buttons are on screen, and
`touch.dispose()` removes the DOM and listeners.

## Desktop stays unaffected

Fine-pointer desktops never build the DOM, never see the buttons, and pay
one idle `apply()` check per frame. The constructor also guards a missing
`document`, so importing the module in node is safe. A touchscreen laptop
reveals the buttons after the first real touch, which reads as correct
behaviour for that hardware.

## WebGPU on phones, stated plainly

WebGPU on phones is limited. Desktop first. Phone support varies a lot by
device, GPU, OS, and browser version. Plenty of phones will land on the
nogpu screen, and phones that do start the game will run hot and drain
battery at the Medium preset, since this engine carries heavy terrain,
deformation, and post work. Pointer lock is missing on phones too, so
mouse look has no phone equivalent in this module. Treat touch as a bonus
path for strong phones that happen to run the game, and keep desktop
Chrome or Edge as the target Anthony shares. A Low quality default on
coarse-pointer devices would help the phones that do boot. That call sits
with the CEO and Employee 26 settings work.

## Checks run

- `node --check src/game/touch.js` passes.
- Node logic harness with a fake input struct, simulating the
  pollInput, apply, endFrame frame order:
  - Idle apply preserves keyboard moveZ and sprint untouched.
  - Steer right plus Boost gives moveX 0.707, moveZ 0.707, sprint true.
  - Steer right plus Brake gives moveX 0.707, moveZ minus 0.707, sprint
    false.
  - Queued breach reads true for one frame, false the next.
  - Six ability taps cycle nextAbility back to 2, and the queue drains one
    cast per frame in order 1, 2, 3, 4, 5, 1, behind a keyboard cast.
  - A quick tap on ability 2 holds spellHeld2 for four frames, then
    releases. Dispose clears it too.
  - Constructor with no document leaves enabled false and throws nothing.
- Grep confirms no em dash characters in the two files created here.
- No real phone or browser test was run. Layout, thumb reach, and overlap
  with the HUD still need eyes on a device.

## Risks and requests for the CEO

- Wire the three lines in main.js as listed. Touch does nothing until
  `touch.apply()` runs after `pollInput()` every frame.
- Boot hint wording: the click to ride prompt and the canvas pointer lock
  request assume a mouse. Movement and spells read input with no pointer
  lock gate, so riding works on a phone. The hint text on touch devices
  still wants a look from Employee 17 or the CEO.
- Touch camera orbit is out of scope here. The camera rig follows the
  rider, and aiming abilities uses the camera facing. A drag-to-look
  layer is a possible later task.
- Buttons sit at z-index 40 with pointer-events only on the buttons
  themselves. Check overlap against the HUD from Employee 18 on a small
  screen, and against the F1 overlay.
- Suggest Low quality by default when `isTouchDevice()` is true, given
  phone GPU and thermal limits.
