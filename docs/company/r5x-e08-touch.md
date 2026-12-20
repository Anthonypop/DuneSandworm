# E8 Touch Controls: Design Scheme

Dept E8. Design only. Read only except this note.
Sources read: `src/game/touch.js`, `src/core/input.js`, `src/main.js` wiring,
`src/core/camera.js`, `src/character/controller.js`, `index.html`,
`docs/company/25-touch.md`, `r2-25-touch.md`, `r5-25-touch.md`.

## 1. Verdict in one line

Keep the shipped six ring buttons as the core, add three missing pieces
inside `src/game/touch.js` only: drag look, pinch zoom, held breach.
Desktop keeps zero DOM, zero behaviour change, one idle `apply()` check.

## 2. What exists today, and the gaps

Shipped and working by design:

- Left cluster: steer left, steer right, held.
- Right cluster, two by two: Boost held, Breach tap, Brake held,
  Ability tap cycling 1 to 5 with name, dots, and Ribbon hold for 2.
- Pointer id Sets per button, so two thumbs work at once.
- Safe area floors, small screen shrink steps, pressed glow, aria labels.
- Mounts only on a coarse pointer, a coarse change, or first real touch.
- `apply()` runs after `pollInput()` in `main.js` and merges private state
  into the shared `input` struct. Idle `apply()` writes nothing.

Gaps a phone player hits in the first minute:

| Gap | Player symptom | Input field left unused |
| --- | --- | --- |
| No drag look | Camera facing fixed behind rider, ability aim fixed | `lookX`, `lookY` |
| No pinch zoom | Camera distance fixed | `zoomDelta` |
| Breach tap only | Holding Breach does nothing past frame one, keyboard Space holds | `breach` held flag |
| No mute, no restart | M and R have no phone path | `mutePressed`, `restartPressed` |
| Ability cycle cost | Casting Vortex from Sweep costs five taps, mid ride | `spellPressed` queue depth |
| First touch on hybrid | First finger only reveals buttons, that press casts nothing | mount timing |
| Hint text | "Click to ride" plus key names on a phone with no keys | `index.html` hint copy |

`surf` needs no button. The controller keeps its own surf stance for the
whole ride and no system polls `input.surf` for gameplay. Leave it alone.

## 3. The scheme

### 3.1 Layout, landscape first

Landscape is the play orientation. Portrait keeps working with the same
clusters and the narrow width shrink step already shipped.

```
+------------------------------------------------------------------+
|  compass strip (HUD, pointer-events none)                       |
|                                                                  |
|              drag look zone: open sand, centre                   |
|              one finger drag = look, two finger pinch = zoom     |
|                                                                  |
|  ( LEFT ) ( RIGHT )          ( BOOST ) ( BREACH )                |
|                              ( BRAKE ) ( ABILITY 3 Bloom )       |
+------------------------------------------------------------------+
   left thumb: steer            right thumb: speed, breach, cast
```

Rules for the layout:

- Buttons stay in the bottom corners inside safe area insets, exactly as
  shipped: 88px steer rings, 78px action rings, shrink steps at short
  landscape height and narrow portrait width, floor of 64px targets.
- The centre stays empty. The worm, the wake, and the objective marker
  own the middle of the screen. No button ever covers them.
- Drag look owns the open sand only. The look layer sits under the button
  clusters in hit order, so a thumb landing on a ring always presses the
  ring and never starts a look drag.
- Top corners stay free for HUD, compass, mute, and restart chips.

### 3.2 Gesture and button map

| Control | Gesture | Writes in `apply()` | Keyboard twin |
| --- | --- | --- | --- |
| Steer left / right | hold ring | `moveX` minus / plus 1, merged, unit disc clamp | A / D |
| Boost | hold ring | `moveZ` plus 1, `sprint` true | W plus Shift |
| Brake | hold ring | `moveZ` minus 1, `sprint` false, brake wins ties | S |
| Breach | tap ring | `breachPressed` true for one frame | Space edge |
| Breach | hold ring | `breach` true while finger down, released on lift | Space held |
| Ability | tap ring | `spellPressed` next in cycle 1 to 5, queued behind keyboard | Digit1 to 5 |
| Ability 2 | hold ring | `spellHeld2` true while down, three frame minimum | Digit2 held |
| Look | one finger drag on open sand | queued radians added into `lookX`, `lookY` | pointer lock mouse |
| Zoom | two finger pinch on open sand | queued delta added into `zoomDelta` | wheel |
| Mute | tap top chip, 44px | `mutePressed` true for one frame | M |
| Restart | tap top chip, then tap again to confirm within 3s | `restartPressed` true for one frame | R |

Restart gets a two tap confirm because a stray thumb near the compass
must never wipe a run. Mute stays one tap because it is reversible.

### 3.3 Drag look details

- Track the look finger by pointer id on the root overlay. The root keeps
  `pointer-events: none`; the look zone is a separate transparent layer
  with `pointer-events: auto` and `touch-action: none`, placed under the
  clusters, above the canvas.
- Convert drag pixels to radians with the mouse scale already in
  `input.js`: 0.0022 radians per pixel, times a touch gain of 1.6, since
  a thumb drag is shorter than a mouse sweep. One full width drag on a
  800px landscape phone gives about 2.8 radians, close to a half turn.
  Tune the gain on device, keep it one named constant.
- Cap each move event at the same 240px spike cap the mouse path uses, so
  a glitch event cannot spin the camera.
- Queue deltas in private fields. `apply()` adds them into `lookX` and
  `lookY` and zeroes the queue. Handlers never write the struct, because
  a handler landing after the camera read and before `endFrame()` would
  lose the delta. Same law as the button edges.
- Sign check on device: drag right should swing the camera the way a
  mouse move right does. If it feels inverted, flip one sign constant.
  Do not touch `camera.js` for this.

### 3.4 Pinch zoom details

- Two fingers down in the look zone switch the zone from look to pinch.
  The first finger stops contributing look deltas the moment the second
  lands, so the camera never lurches at pinch start.
- Zoom delta comes from the change in finger distance, scaled so a 100px
  spread matches one wheel notch: `zoomDelta` near 0.16, sign matched to
  the wheel path in `camera.js`, where positive delta grows distance.
  Pinch out should pull the camera back or push it in by feel; pick on
  device, one sign constant, same rule as look.
- Cap each event at the wheel cap of 0.32. Queue privately, add in
  `apply()`, zero the queue. Lifting one finger ends the pinch and the
  remaining finger starts a fresh look drag from its current position,
  with no jump.

### 3.5 Held breach details

- `apply()` sets `input.breach` from the breach pointer Set, with an
  ownership latch like `_ribbonLatched`: touch clears `breach` only when
  touch set it, so a hybrid player holding Space keeps breach while a
  touch finger lifts.
- `pollInput()` already ORs `keys.Space` into `input.breach` and its
  comment expects touch to write the flag. This closes that contract with
  zero change to `input.js`.
- The one frame `breachPressed` edge stays queued exactly as shipped, so
  audio and camera trauma in `main.js` fire once per tap.

### 3.6 Ability casting: keep cycle, add direct pick as phase 2

Phase 1 keeps the cycling Ability ring. It is learned, labelled, and
thumb cheap for the common case of casting in sequence.

Phase 2 option, only if playtests show cycle cost hurting: long press on
Ability (350ms) opens a five petal arc above the ring, one petal per
ability with name and number, slide thumb to a petal and release to cast,
release on the centre to cancel. Tap still cycles. The arc reuses the
same spell queue and Ribbon hold path, so game code sees no difference.
Build this only on evidence. Five extra targets near the right thumb is
real estate the breach and boost rings already fight for.

### 3.7 Hint and title copy on touch

- When `touch.enabled` is true, the ride hint reads: "Hold Boost to ride,
  drag the sand to look, Space becomes Breach" in touch words, for
  example "Boost to ride · Drag to look · Breach to leap".
- The title controls card swaps key rows for ring names on coarse
  pointers, through the same media query the buttons use. Desktop copy
  stays byte for byte.
- This needs a small hook from the CEO or title owner. Touch module
  exposes `enabled`; it must never reach into title DOM itself.

## 4. Desktop safety, the hard rules

These are acceptance gates, each one testable:

1. Zero DOM on fine pointer. Constructor adds only a passive `touchstart`
   listener and a `matchMedia` change listener. No style element, no root,
   no look layer, no chips. Verify in the inspector on desktop Chrome.
2. Idle silence. With no finger down and nothing queued, `apply()` writes
   nothing: axes, sprint, edges, look, zoom all stay as `pollInput()` and
   the mouse left them. Keyboard and mouse play is bit for bit unchanged.
3. Private state only in handlers. Pointer handlers write Sets, queues,
   and delta accumulators inside the class. The struct is written in
   `apply()` alone, once per frame, after `pollInput()`, before consumers.
4. Bounded writes. Axes clamp to the unit disc, look deltas capped per
   event, zoom capped per event, spell values 1 to 5, edges one frame.
   No NaN path: guard delta maths against zero distance in pinch.
5. Own your releases. Held flags (`breach`, `spellHeld2`) clear only when
   touch latched them. Keyboard holds survive touch lifts, touch holds
   survive keyboard releases.
6. Vanishing fingers. Release on `pointerup`, `pointercancel`, and
   `lostpointercapture`. Window blur and tab hide clear every Set, queue,
   drag, and pinch, mirroring the blur behaviour in `input.js`.
7. No pointer lock theft. Buttons and look layer call `preventDefault`
   and `stopPropagation` on pointer down, so touch never triggers the
   canvas click that requests pointer lock or starts audio. Mouse click
   on canvas keeps working on hybrid hardware.
8. Boot cannot break. Module top level stays constants only. Constructor
   guards a missing `document`. Mount code stays feature detected, since
   a throw at construction in `main.js` lands before warm-up.
9. Hybrid reveal stays gentle. First real touch mounts the controls.
   That first press casts nothing and steers nothing; the player sees the
   rings appear and presses again with intent. Documented, deliberate.
10. Dispose is total. `dispose()` removes DOM, listeners, style stays
    shared and harmless, held flags latched by touch clear.

## 5. Conflicts and priority, settled

- Brake plus Boost together: brake wins, sprint off. Shipped, keep.
- Steer left plus right together: axes cancel to zero. Shipped, keep.
- Button finger plus look finger: both live. Steer with left thumb,
  look with a second finger on open sand, boost held by right thumb.
  Three pointer ids, three owners, no shared state.
- Look finger slides onto a ring: the ring does not press. Capture stays
  with the look layer until lift. Predictable beats clever.
- Ring finger slides off the ring: pointer capture keeps the hold until
  lift, matching shipped behaviour. Sliding off to cancel is a phase 2
  question for playtest, since capture also saves accidental releases.
- Pinch starting with one finger on a ring: no pinch. Pinch needs both
  fingers in the look zone. The ring hold keeps working.
- OS edge swipe, notification shade, home gesture: `pointercancel` plus
  blur clear covers it. The worm stops, nothing sticks.

## 6. Feel targets

- Steer response: ring press to axis change within one frame. Already true
  through `apply()` ordering.
- Look latency: drag delta lands the same frame `apply()` runs, then the
  camera smoothing reservoir spreads it, same as mouse.
- Ring size floor 64px in every shrink step, gaps at least 10px, safe
  area insets honoured on all four sides.
- Pressed state visible in bright sand glare: spice fill plus scale, as
  shipped. Look zone gives no visual feedback beyond camera motion.
- Reduced motion: transitions and scale off, as shipped.

## 7. Build order

Phase 1, one file, `src/game/touch.js` only:

1. Held breach with ownership latch.
2. Look layer with queued radian deltas.
3. Pinch zoom with queued delta.
4. Mute chip and two tap restart chip, top corners, safe area aware,
   clear of the compass strip and HUD.
5. Node harness tests for each new path, fake struct, frame order
   `pollInput` then `apply` then `endFrame`.

Phase 2, only on playtest evidence:

1. Ability petal arc on long press.
2. Slide off ring to cancel, if accidental holds show up.
3. Hint and title copy swap, with the title owner.
4. Low quality default on coarse pointers, with settings owner. Phone
   WebGPU support stays limited and thermals stay real; touch is a bonus
   path for strong phones, desktop Chrome or Edge stays the target.

## 8. QA matrix

| Case | Pass looks like |
| --- | --- |
| Desktop Chrome, mouse and keys | No touch DOM in inspector, ride identical to today |
| Desktop, hybrid laptop, first touch | Rings appear, first press does nothing, second press works |
| Phone landscape, coarse pointer | Rings clear home indicator, centre sand drags look |
| Two thumbs plus look finger | Steer, boost, and look all live at once |
| Pinch out and in | Camera distance moves smoothly, no lurch at start or end |
| Hold Breach 2 seconds | `breach` held whole time, edge fired once |
| Tap Ability five times | Casts 1, 2, 3, 4, 5 in order, Ribbon hold on 2 |
| Tab switch mid hold | All held state cleared, worm stops |
| Restart chip single tap | Nothing happens, confirm state shows for 3s |
| Portrait narrow phone | Rings shrink, targets stay past 60px, HUD readable |
| Node harness, no document | Constructor safe, `enabled` false, nothing throws |

Visual sign-off still needs a real device or desktop Chrome device
emulation with a coarse pointer, plus ride POV screenshots per standing
order. Code inspection alone never counts as visual QA.

## 9. Out of scope

- Gyro look. Extra permission prompts, motion sickness risk, no demand yet.
- Virtual analogue stick. The worm steers on a one axis lean; two rings
  match the keyboard truth and stay readable.
- Gamepad. Separate dept, separate scheme, same `apply()` pattern would
  serve it well.
- Any change to `src/core/input.js`, `camera.js`, or controller. The
  struct already carries every field this scheme needs.
