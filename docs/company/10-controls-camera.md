# Employee 10: Controls and Camera

## What changed

### src/core/input.js

New fields on the shared `input` struct:

- `breach` (boolean, held): true while Space stays down. Set on keydown,
  cleared on keyup, window blur, and pointer unlock. `pollInput` also ORs
  in the key table, which keeps a breach flag written by touch controls
  alive across polls.
- `breachPressed` (boolean, edge): true only on the frame Space goes down.
  Key repeat never re-fires it. A tap that starts and ends inside one frame
  still registers the edge.
- `mutePressed` (boolean, edge): KeyM, same edge rules.
- `restartPressed` (boolean, edge): KeyR, same edge rules.

`endFrame` clears all three edge flags plus the existing accumulators
(`lookX`, `lookY`, `zoomDelta`, `spellPressed`). Held flags survive
`endFrame`, since they describe keys still physically down. Space keydown
and keyup call `preventDefault`, so the page never scrolls and a focused
button never re-triggers. All existing fields keep their names and meaning:
`moveX`, `moveZ`, `moving`, `lookX`, `lookY`, `zoomDelta`, `surf`,
`sprint`, `spellPressed`, `spellHeld2`, `locked`.

### src/core/camera.js

CameraRig API stays stable: `camera`, `yaw`, `distance`, `update`,
`getFlatForward`, `getFlatRight`, `addTrauma`, `groundAt`, plus the existing
`pitch`, `forward`, `right`, `up`, `fov`, `pivot`. One new public field,
`speedStretch`, is read-only tuning state.

Framing retuned for a giant worm:

- Spring arm default 6.2 m to 14 m. Zoom range 5 m to 28 m, was 2.6 m to
  11 m. Wheel zoom keeps its proportional feel.
- Pivot height 1.62 m to 3.2 m above the rider feet, default pitch 0.17 to
  0.24. The rider sits low in frame, the worm body and the dunes ahead fill
  the view.
- Shoulder offset 0.85 m to 1.5 m and up offset 0.22 m to 0.6 m, so the worm
  spine reads beside the rider.
- Pitch range widened downward to 1.15 rad, enough to look along the body.
- Speed FOV kick strengthened: base FOV 1.04 rad, plus 24 percent at full
  speed (was 19 percent), eased at rate 3.8. Full speed lands near 74
  degrees vertical.
- New arm stretch at speed: the effective arm grows up to 18 percent at
  full speed, eased separately. User zoom in `distance` stays untouched, so
  the post chain focal distance and the overlay readout keep their meaning.
- Velocity lead strengthened (factor 1.8, scale 0.10) and pivot spring
  softened from 7.5 to 6.0, so the worm mass reads in the camera lag.
- Carve bank deepened from 0.085 to 0.11.
- Ground clearance 1.35 m to 2.0 m, since a worm body also runs under the
  arm. The arm still samples terrain along its full length.
- Breach shake rides the existing trauma system. Amplitude scaled for the
  long arm (position 0.28, rotation 0.03, roll 0.07) and trauma decay
  slowed from 1.15 to 0.9 per second, so a landing rumbles for about a
  second. `speed01` is clamped to 0..1 before use.

Comments in both files lost their em dashes and snow wording.

## Final controls

- Click: capture the mouse (pointer lock). Esc releases it.
- Mouse: orbit camera. Wheel: zoom the spring arm, 5 m to 28 m.
- W / ArrowUp: boost forward. S / ArrowDown: brake.
- A, D / ArrowLeft, ArrowRight: steer and carve.
- Shift: sprint boost (held).
- Space: breach. Edge flag `breachPressed` fires the jump, held flag
  `breach` stays true while the key is down.
- Right mouse button: surf (held, legacy field kept for the controller).
- 1 to 5: sand and spice abilities. Ability 2 is a held cast.
- M: mute toggle (edge flag `mutePressed`).
- R: restart run (edge flag `restartPressed`).
- F1 or backquote: settings overlay.

## Checks run

- `node --check src/core/input.js` and `node --check src/core/camera.js`:
  both pass.
- DOM-stubbed behaviour test of input.js in node: Space edge plus held,
  preventDefault, repeat suppression, endFrame clearing edges while keeping
  held flags, same-frame tap keeping its edge, M and R edges and clearing,
  blur clearing held breach, legacy fields (W, Shift, Digit2, spellHeld2)
  intact. All assertions pass.
- Grep sweep: zero em dashes and zero snow wording left in both files.
- Camera math reviewed by reading. No live render check ran in this task,
  so framing values await a visual pass once the worm module lands.

## Risks

- Framing numbers assume a worm body radius of a few metres and a rider
  standing on the back. If the worm ships much larger or smaller, retune
  `DIST_DEFAULT`, `pivotHeight`, and `shoulder` together.
- `targetPos` is treated as rider feet, same as before. If the controller
  starts reporting the worm spine or the sand surface instead, the pivot
  height needs a matching offset.
- M and R fire whether or not the pointer is locked, matching the existing
  spell keys. The CEO wiring decides where each press counts.

## Requests for CEO

- Wire `input.mutePressed` to the audio mute toggle and
  `input.restartPressed` to the objectives restart in main.js.
- Wire `input.breachPressed` to the controller breach, and call
  `rig.addTrauma(0.35)` on breach launch plus `rig.addTrauma(0.55)` on
  landing for the shake tuned here.
- Touch controls (employee 25) can write `input.breach` and
  `input.breachPressed` directly. `pollInput` preserves the held flag and
  `endFrame` clears the edge, same as keyboard.
