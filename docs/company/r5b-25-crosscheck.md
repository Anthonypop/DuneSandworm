# R5B-25 Cross-check: input, pristine pointer lock, touch safety

Scope: read-only cross-check of `r5-25-touch.md` against pristine
`snowflow-reference/src/core/input.js` (155 lines), current
`src/core/input.js` (230 lines), current `src/game/touch.js` (589 lines),
the wiring in `src/main.js`, and the consumers in
`src/character/controller.js`, `src/core/camera.js`, and
`src/spells/spellSystem.js`. Only this note was written. No code edited.

## Verdict

`r5-25-touch.md` holds in its main lines. The pristine pointer lock map is
accurate, the touch merge design is sound, and touch stays cleared as the
desktop black scene cause. Four corrections matter before anyone builds on
that note, ranked by player impact:

1. A touch player who taps a button first never starts the ride.
2. Fine-pointer hybrid hardware can mount the buttons at boot, so the
   desktop zero DOM claim is too strong.
3. The held breach repair sketched in r5-25 rule 9 can latch or steal the
   keyboard flag as written. It needs a merge rule first.
4. `requestPointerLock()` is unguarded in pristine and current alike, and
   a canvas tap on a touch device reaches it.

## Pristine pointer lock, verified line by line

Every load-bearing claim in r5-25 checks out against pristine:

- One exported mutable struct `input`, polled by systems, no events into
  game code (lines 8 to 30). Field kinds match the r5-25 table: derived
  axes `moveX`, `moveZ`, `moving`, `sprint` written by `pollInput()`
  (lines 125 to 143); accumulators `lookX`, `lookY`, `zoomDelta`; held
  `surf` and `spellHeld2`; edge `spellPressed`; session `locked`.
- No Pointer Events and no touch handling anywhere in pristine. Mouse plus
  pointer lock only.
- Canvas click requests lock when unlocked (lines 46 to 48).
  `pointerlockchange` sets `locked` from
  `document.pointerLockElement === canvas` (lines 50 to 58), and losing
  lock clears the `keys` table, `surf`, and `spellHeld2`.
- `mousemove` adds `movementX/Y * 0.0022` into `lookX/lookY`, gated on
  `locked` (lines 60 to 64). Right `mousedown` sets `surf`, gated on
  `locked` (lines 68 to 71). `mouseup` clears `surf` ungated (lines 73 to
  75), so a release after unlock still lands.
- `wheel` adds `deltaY * 0.0016` into `zoomDelta`, gated on `locked`,
  `preventDefault` with `passive: false` (lines 77 to 85).
  `contextmenu` on the canvas is prevented (line 66).
- Window blur clears `keys`, `surf`, and `spellHeld2` (lines 109 to 113),
  mirroring unlock.
- WASD and arrows resolve in `pollInput()` with the unit disc clamp,
  Shift is `sprint`, Digit1 to Digit5 set `spellPressed`, Digit2 also
  holds `spellHeld2`, repeats ignored (lines 87 to 107, 124 to 143).
- `endFrame()` zeroes `lookX`, `lookY`, `zoomDelta`, and `spellPressed`
  (lines 146 to 151).

Two pristine details r5-25 understates:

- Keyboard input is never gated on `locked`. The overlay comment at line
  88 calls out F1 and Backquote, and every other key works unlocked too.
  Movement axes, spells, and held flags all register before the first
  click and after Esc. The title gate in current `main.js` covers the
  character through `gameDt` (lines 322 to 323), and spells still update
  on real `dt` (line 351), so a Digit press on the title screen casts.
  Touch ability taps behave the same way. Decide whether that is a
  feature or a leak; the code currently allows it on both paths.
- Blur and unlock clear held state only. A pending `spellPressed` edge
  and pending `lookX/lookY/zoomDelta` survive both in pristine. Current
  input clears the accumulators on blur and unlock (lines 90 to 92 and
  169 to 171) and still lets every edge flag survive, including the new
  `breachPressed`, `mutePressed`, and `restartPressed`. One stale edge
  frame at most, cleared by `endFrame()`. Low risk, worth knowing.

## Current input against pristine

The diff is exactly the set r5-25 names, plus the accumulator clearing
above. Pointer lock shape is unchanged: same click request at lines 77 to
79, same `pointerlockchange` derivation at lines 81 to 94, same gating
split between `mousedown` and `mouseup`, same canvas-only `contextmenu`.

- Look spike cap: each event clamps to 240 px before the 0.0022 scale
  (lines 54 to 58, 96 to 100), so one event adds at most 0.528 rad.
  Pristine had no cap.
- Wheel normalisation: `deltaMode` units 1, 33, and 400 feed the same
  0.0016 scale with a 0.32 per-event cap (lines 60 to 65, 113 to 125).
  A 100 px pixel notch gives 0.16, a 3 line notch gives 0.1584, a page
  step computes 0.64 and lands on the 0.32 cap. The maths matches the
  comments.
- New fields: held `breach` plus edges `breachPressed`, `mutePressed`,
  `restartPressed` from Space, KeyM, KeyR (lines 33 to 40, 139 to 146),
  cleared by `endFrame()` at lines 218 to 226. Space gets
  `preventDefault` on keydown and keyup (lines 135, 156 to 159).
- `pollInput()` ORs `keys.Space` into `input.breach` (line 210). This
  line drives correction 3 below.

## Touch safety, verified

The r5-25 rules hold in the shipped `touch.js`:

- Handlers write private state only: pointer id Sets, `_pendingBreach`,
  `_spellQueue`, ribbon flags (lines 231 to 245, 506 to 525). The struct
  is written in `apply()` alone, plus one `spellHeld2` clear in
  `dispose()` (lines 365 to 368), and `dispose()` has no caller in
  `main.js`.
- Wiring order is exact: import line 45, construct line 221,
  `pollInput()` then `touch.apply()` at lines 303 to 304, `endFrame()`
  at line 420. Edges written by `apply()` live for one full frame.
- Idle `apply()` writes nothing, with one cleanup exception: the frame
  after a touch Ribbon release or a blur clear, the latched branch writes
  `spellHeld2 = false` once (lines 322 to 325). That is the ownership
  release working as designed.
- Axes add onto keyboard axes and re-clamp to the unit disc (lines 344
  to 357). Brake wins over boost for `sprint` (lines 335 to 336). A
  queued spell waits behind a keyboard `spellPressed` (line 309), so
  both casts survive.
- Releases are covered three ways per button: `pointerup`,
  `pointercancel`, `lostpointercapture` (lines 537 to 539), with
  `setPointerCapture` in a try/catch (lines 509 to 513). Blur and tab
  hide clear held sets and queues (lines 474 to 479, 577 to 588).
  `_clearAll()` leaves `_ribbonLatched` set on purpose, so the next
  `apply()` releases `spellHeld2` before any consumer reads it.
- Buttons stop propagation and prevent default on pointer down and up,
  carry `touch-action: none`, and sit under a root with
  `pointer-events: none` and no background (lines 61 to 71, 90 to 92,
  506 to 540). A button press cannot reach the canvas click that
  requests pointer lock, starts audio, or starts the ride. Correction 1
  is the flip side of this safety.
- `apply()` never writes `lookX`, `lookY`, `zoomDelta`, `locked`, or
  `surf`, and every value it writes is bounded and finite. It cannot
  move the camera, change exposure, or feed NaN into the frame.
  `node --check` passes on `touch.js` and `core/input.js`.
- One r5-25 gap closes on inspection: no touch `surf` path is needed.
  Nothing reads `input.surf` in the current tree. The controller sets
  `surfActive = true` unconditionally and eases its own `surf` to 1
  (controller lines 173 to 174). Right mouse `surf` is a dead field
  kept for shape parity with pristine.

## Corrections and risks

### 1. Button-first touch never starts the ride

`started` and audio start hang off canvas click only (`main.js` lines
222 and 293). Touch buttons are body-level DOM, they stop propagation,
and the root passes events through everywhere else. A phone player who
goes straight for Boost gets `gameDt = 0`: the character holds still
while spells, camera, and terrain run on real `dt`. Tapping bare canvas
outside the buttons starts everything, and that same tap also fires the
pointer lock request in correction 4.

Fix shape for the CEO: one shared start function called by canvas click
and by the first touch button press, with pointer lock requested only
from the canvas path. Keep the buttons unable to request lock.

### 2. Hybrid fine-pointer hardware mounts at boot

`isTouchDevice()` returns true on a coarse primary pointer or on
`"ontouchstart" in window` (touch lines 41 to 47). Touchscreen laptops
with a fine primary pointer commonly report `ontouchstart`, so the
constructor mounts immediately (lines 260 to 261) and the r5-25 claim
that a fine-pointer desktop mounts nothing fails on that hardware. The
black scene verdict still stands: the root has no background and
`pointer-events: none`, and the six buttons are translucent rings at the
edges. The cost is visible buttons on a desktop session, plus mouse
presses on those buttons steering the worm, since the handlers accept
any pointer type.

Fix shape: mount at boot on coarse primary pointer only, and let the
existing first `touchstart` listener (lines 266 to 269) reveal buttons
on hybrid hardware. That listener already exists for exactly this case.

### 3. Held breach and Ribbon ownership in mixed input

Holding the Breach button gives the one-frame `breachPressed` edge only,
as r5-25 states, because `apply()` never reads `_pointers.breach`. The
practical cost is smaller than the note implies: the controller
edge-detects the held signal and buffers a press for 0.45 s (controller
lines 61, 251 to 256), so one edge frame launches the breach and chains
through touchdown. Held parity matters for feel, and the repair needs
care:

- Writing `input.breach = true` from `apply()` while held, then clearing
  it on release, fights `pollInput()` line 210. The OR keeps a
  touch-written true alive across frames, so a release clear inside
  `apply()` works only while Space is up. Clearing on every frame with
  no finger down would erase a keyboard-held Space breach after its
  first frame, because `pollInput()` runs before `apply()` and the
  clear lands after the OR.
- Safe shape: make `pollInput()` recompute `breach` from `keys.Space`
  alone, then let `apply()` OR the touch held state in. Each source
  then owns its half and release needs no latch. The same shape suits
  `spellHeld2`.
- Ribbon shows the mixed-input crack today. Touch latches
  `spellHeld2` and clears it on release (lines 313 to 325). If the
  player also holds Digit2 on the keyboard during a touch Ribbon, the
  touch release clears the flag under the held key, and key repeat is
  ignored, so Ribbon drops until Digit2 is pressed again. The reverse
  order self-heals: a Digit2 keyup clears the flag between frames, and
  the next `apply()` re-sets it before the spell system reads it.

### 4. Unguarded pointer lock request

Pristine line 47 and current line 78 call `canvas.requestPointerLock()`
with no feature check, no promise catch, and no `pointerlockerror`
listener anywhere in either tree. Three reachable cases: a canvas tap
on a touch device, where lock is unwanted and may be unsupported; a
rapid re-click after Esc, where browsers can reject the request during
the relock cooldown; and any environment where the method is missing,
where the call throws inside the click handler.

Blast radius stays small. Audio start and ride start are separate click
listeners (`main.js` lines 222 and 293), and an exception or rejection
in the lock listener leaves them running. Expect console noise and a
missing lock, and the next click retries cleanly because `locked` only
ever changes in `pointerlockchange`.

Fix shape: check the method exists, catch the returned promise where
one is returned, and skip the request entirely when the primary pointer
is coarse or touch controls are mounted.

### Minor: unbounded queues

`_pendingBreach` and `_spellQueue` have no cap (lines 239 to 240, 520
to 524, 544 to 553). Fast tapping queues one breach edge or cast per
frame for as many frames as taps landed, so stale casts can fire
seconds after the finger stops. Blur and tab hide clear both queues.
A cap near two pending entries keeps the buffering feel and drops the
tail. Low priority.

## Acceptance checks for the CEO

1. Plain desktop, fine pointer, no `ontouchstart`: no touch DOM in the
   inspector, keyboard and mouse play unchanged, Esc and re-click
   relock clean with a quiet console.
2. Touchscreen laptop, fine pointer with `ontouchstart`: record whether
   buttons mount at boot today, and again after the correction 2 fix.
3. Phone: tap Boost before touching canvas. Today the ride stays
   unstarted. After correction 1, the first button press starts the
   ride and audio, with no pointer lock request.
4. Phone: tap bare canvas. Ride starts, and the console shows whether
   the lock request threw, rejected, or stayed silent.
5. Mixed input: hold Digit2, tap touch Ribbon through a full cycle,
   release touch while Digit2 stays down. Ribbon dropping confirms
   correction 3.
6. Hold Breach button through a landing: one launch per press today,
   held parity after the correction 3 merge lands.
7. Blur or tab-switch mid-hold on Boost and Ribbon: no runaway axes, no
   stuck Ribbon on return.
