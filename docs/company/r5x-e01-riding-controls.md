# R5X E1 Riding controls design

Scope: design note only. Sources read: pristine
`snowflow-reference/src/core/input.js`,
`snowflow-reference/src/character/controller.js`, and
`snowflow-reference/src/main.js`, checked against the current Dune
`src/core/input.js`, `src/character/controller.js`, `src/core/camera.js`,
`src/game/touch.js`, `src/main.js`, and the title controls card in
`index.html`. Owners for any diff: Employee 10 for input and camera,
Employee 11 for the controller, Employee 25 for touch, CEO for `main.js`
wiring and title text. This note changes no code.

## Verdict in one screen

The current scheme is close to shippable. Keep the pedals, caps, breach
buffer, and eased amounts. Fix four things before tuning feel any further:

1. dt safety. `character.update(0, rig)` on title frames divides by
   `h = 0` in the acceleration bookkeeping and poisons lean and carve
   with NaN. This is the known black scene chain. Guard it at the root
   and sanitize dt at every boundary.
2. Steering intent. Mouse yaw alone saturates steer at about 0.87 rad of
   camera lead, and spawn yaw 2.4 against facing 0 commands a full
   right carve with no input at all. Looking around should stay free.
   Give mouse steering an explicit hold, right mouse button, and let
   A and D own the default turn.
3. Pedal priority. Brake should win over boost and sprint on keyboard
   and touch alike. Today keyboard Shift plus S keeps sprint thrust and
   boost01 alive, and W plus S cancels to cruise.
4. One clock. Main caps dt at 100 ms, the controller caps its step at
   1/30 s, the camera spring caps at 1/45 s, and the objective timer
   runs on full dt. Below 30 fps the worm slows down while the timer,
   spells, wake, and camera easing keep real time. Substep the
   controller so every system shares the same simulated seconds.

## Pristine contract worth keeping

Pristine input is one mutable struct that systems poll. Event handlers
write the struct, `pollInput()` resolves held keys into axes once per
frame, systems read during update, and `endFrame()` clears accumulators
and edge flags last. Held flags survive `endFrame()` because they
describe keys still physically down. Pointer unlock and window blur
clear the key table plus held flags, so the character cannot run off
while unfocused. Keep all of that. The Dune additions already follow
the same shape: held `breach` plus edge `breachPressed`, edges for mute
and restart, look spike cap, wheel deltaMode normalisation, and
clearing look and zoom accumulators on unlock and blur.

Pristine surf is the right physics base. Steer blends A/D with camera
yaw lead, facing rotates before thrust applies, thrust pushes along the
new heading, slope assist adds or scrubs speed, lateral grip deletes
sideways velocity so the velocity vector swings toward facing, and
quadratic drag plus a cap settle top speed. The order steer, thrust,
grip, drag, cap, integrate, snap Y, bookkeeping is the feel. Keep the
order in every riding diff.

Two pristine facts change meaning in the worm game:

- Pristine surf runs only while right mouse is held, and walk mode
  covers the rest. Riding is always on, so every surf assumption now
  applies from spawn, including the yaw lead steer term. That is why
  the spawn yaw mismatch matters here and stayed hidden in pristine.
- Pristine `moveX` and `moveZ` are walk axes on a unit disc. In riding
  they are independent controls: steer and pedal. The unit disc now
  dilutes steering on diagonals, W plus D giving moveX 0.707 while
  boost reads only the sign of moveZ and stays full. Split the axes.

## Current scheme, measured from code

| Input | Effect today | Numbers |
| --- | --- | --- |
| No pedal | Cruise thrust always on | Cap 26 m/s, thrust 6.8 |
| W or ArrowUp | Boost | Cap 30.5 m/s, extra thrust 5.0 |
| Shift | Sprint | Cap 34 m/s, extra thrust 6.0 |
| W plus Shift | Full boost | Cap 37.5 m/s |
| S or ArrowDown, grounded | Brake toward slow cruise | Cap eases to 11 m/s, brake thrust up to 13 |
| S, airborne | Dive, arc rate rises | Up to 1.9x rising, 2.375x falling |
| A/D or arrows | Steer | moveX times 0.9 into steer |
| Mouse yaw | Steer by camera lead | angleDelta(facing, yaw) times 1.15, saturates near 0.87 rad |
| Space | Breach | Buffer 0.45 s, cooldown 0.25 s, arc 1.15 to 1.75 s, peak 3.2 to 8.5 m by launch speed |
| Wheel | Zoom | Arm 6 to 44 m, multiplicative |
| 1 to 5 | Sand abilities | Edge flags, ability 2 held |
| M, R, F1 | Mute, restart, overlay | Edge flags |
| Right mouse | Sets `input.surf`, read by nobody | Dead input since riding became always on |
| Touch buttons | Steer, boost, brake, breach, ability | Boost means W plus Shift, cap 37.5 m/s |

Turn rate today: `2.0 * (1 - 0.4 * speedK^2)`, halved while airborne,
with steer smoothed at expDamp rate 10. That gives about 2.0 rad/s at
spawn, 1.86 rad/s at brake speed, and 1.2 rad/s at cruise. Slope assist
is 12 per unit sin(slope), gentler than pristine 26, which suits a
worm that should hold speed up a face. Lateral grip runs 10.5 down to
7.0 as speed rises, and 1.0 airborne, so carves drift a little at pace
and the arc keeps its line. These numbers read sane. Tune them only
after the four fixes land, one family per diff, with POV screenshots.

## Recommended final scheme

### Desktop

| Input | Action | Notes |
| --- | --- | --- |
| Mouse move | Look | Free look. Pitch stays camera only. |
| A/D or Left/Right | Steer worm | Full strength, moveX -1 to 1 |
| Hold right mouse | Steer toward view | Maker hooks pull. Worm turns toward camera yaw while held. |
| W or ArrowUp | Boost | Cap 30.5 m/s |
| Shift | Sprint | Stacks with W to 37.5 m/s |
| S or ArrowDown | Brake on sand, dive in air | Wins over W and Shift |
| Space | Breach | Buffered press, one launch per press |
| Wheel | Zoom | 6 to 44 m |
| 1 to 5 | Sand abilities | Ability 2 held |
| M | Mute | Edge |
| R | Restart run | Edge, riding state only |
| F1 or backquote | Settings overlay | Works in every state |
| Esc | Release mouse, pause ride | Click to resume |

Steering formula, Employee 11 diff:

```
yawDelta  = angleDelta(facing, rig.yaw)          // finite guarded
lookSteer = input.surf
    ? sign(yawDelta) * clamp((abs(yawDelta) - 0.12) / 0.75, 0, 1) * 0.85
    : 0
steerRaw  = clamp(input.moveX + lookSteer, -1, 1)
steer     = expDamp(steer, steerRaw, 10, h)
```

The 0.12 rad deadband stops small look corrections from tugging the
worm. The 0.85 cap keeps A/D stronger than the hooks, so a player can
always override the pull. `input.surf` keeps its field name for
compatibility and gains a comment naming it the steer hold. Title text
adds one row: right mouse hold, steer toward view.

Spawn alignment is part of steering. Seed `facing` equal to `rig.yaw`
at construction, or set both to one chosen heading in `main.js`, and
seed the worm spine history along that heading. A fresh ride should go
straight until the player asks for a turn.

Camera follow, Employee 10 diff: when no look input has arrived for
1.2 s, speed is above 8 m/s, and right mouse is up, ease camera yaw
toward facing at rate 0.55 on desktop and 0.9 on touch. Any mouse look
resets the timer. Pitch never auto moves. This keeps the worm framed
after a long A/D carve and gives touch a working heading reference.
Spells aim with the camera basis, so the slow rate and the idle delay
both matter. CEO call if spell aiming feels dragged in playtest.

Fallback if the CEO wants the smallest possible diff: keep yaw lead
steering, add the 0.35 rad deadband, cap its contribution at 0.55, and
still fix spawn alignment. Looking sideways will still steer. The
right mouse scheme is the better game and reuses a dead input.

### Pedal priority and axes

- `pollInput()` writes `moveX` and `moveZ` as independent clamped axes.
  Remove the unit disc for riding. A plus D cancels to 0. W plus S
  resolves to brake, moveZ -1, on keyboard and touch alike.
- In the controller, braking zeroes the boost and sprint targets:
  `boostW01` and `sprint01` ease toward 0 while `moveZ < 0`, so cap,
  thrust, boost01, streaks, and FOV all agree that S means slow down.
- Touch boost keeps meaning W plus Shift. Mobile has no second pedal
  finger to spare, and the stronger boost compensates for button
  steering. Label stays Boost. Touch brake already kills sprint;
  extend brake wins to the axis merge so boost plus brake gives brake.
- Diagonal W plus D then steers at full strength while boosting. That
  is the expected twin pedal feel for a vehicle.

### Breach

Keep the current design. It is good:

- Press buffers for 0.45 s, so a press just before touchdown chains.
- Holding Space launches once. Edge detection runs on the held signal,
  and `breachPressed` covers a tap that starts and ends between frames.
- Cooldown 0.25 s after landing. Landing scrubs speed by impact, dips
  the rig on a spring, and pulses `landedPulse` for exactly one frame.
- S in the air dives. The cap stays up while airborne, so a dive keeps
  its speed and pays on touchdown through impact.

Two wiring fixes around it:

- Main plays breach audio and adds trauma on `breachPressed`, which
  fires on title frames, during cooldown, and mid arc when the press
  only buffers. Move both to the actual launch. Add a one frame
  `launchedPulse` beside `landedPulse`, or have the controller return
  the launch event. Sound and shake should mark liftoff, and a chained
  breach should sound at liftoff too.
- Gate Space, spells, and restart to the riding state. A press on the
  title screen currently queues a breach buffer that never decays
  while `h = 0`, then launches the worm on the first riding frame.

### States: title, riding, paused

One small state machine in `main.js`, CEO owned:

- Title: render the scene, run camera and ambient systems on visual
  dt, skip controller and objective updates entirely. Gameplay edges
  clear each frame unread. F1 and mute may work. Quality buttons work.
- Riding: entered on pointer lock acquired for desktop, or first touch
  button press for touch. A canvas click requests lock; the ride
  starts when lock lands. If lock fails or Chrome refuses a fast
  relock after Esc, stay paused with a click to ride hint. Today the
  click sets started even when lock never engages, leaving keyboard
  driving with dead mouse look.
- Paused: pointer unlock during riding pauses simulation and the
  objective timer, clears held keys, edges, and look and zoom
  accumulators, and shows the resume hint. Today Esc clears held keys
  and the worm cruises on under thrust while the player reads the
  desktop, and fresh keydowns drive it while unlocked. Touch pauses on
  tab hide, which touch already treats as clear all held state.

## dt safety

### Clock map today

| System | dt it sees | Cap |
| --- | --- | --- |
| Main frame dt | performance.now delta, freezeTime forces 0 | 100 ms |
| Controller on title | gameDt 0 every frame | h = min(dt, 1/30) gives 0 |
| Controller riding | gameDt | h capped at 1/30 s |
| Objectives | gameDt, full value | 100 ms via main |
| Camera expDamp terms | dt | 100 ms via main |
| Camera pivot spring | dt | h capped at 1/45 s inside springDamp |
| Figure, spells, terrain, wake, spray | dt, even on title | 100 ms via main |

Failure modes, in order of damage:

1. dt 0 division. Acceleration divides by h with no guard, while
   velocity.y right above it has the guard. NaN flows into latAcc,
   leanWant, lean, carve, and carveLoad01. Scalar.Clamp passes NaN
   through. expDamp with a NaN current value stays NaN forever, so
   lean never recovers. Main passes lean to the rig, roll goes NaN,
   cam.rotation.z goes NaN, the view matrix goes NaN, and the frame
   renders black with a live HUD. Shot mode masks it because started
   is true from frame one.
2. Negative or NaN dt. `Math.min(dt, 1/30)` is an upper clamp only.
   Negative h integrates position backwards, grip `min(1, rate * h)`
   goes negative and amplifies lateral velocity, breach timers grow,
   and expDamp runs in reverse. NaN dt passes Math.min as NaN and
   poisons every damped field it touches. performance.now is monotonic
   in practice, and freezeTime plus title gating are the real dt 0
   sources today. The guard is cheap insurance for every future caller,
   including pause, replay, and test harnesses.
3. Slow motion split below 30 fps. At 20 fps the controller advances
   33 ms per 50 ms frame, two thirds speed, while objectives, spells,
   and camera easing advance the full 50 ms. At the 100 ms main cap
   the worm runs at one third speed against a real time timer. A
   hitch also splits the camera: pivot spring steps 22 ms while FOV,
   zoom, and look reservoir drain the full frame dt.
4. angleDelta loops. The while wrap spins forever on Infinity and
   returns NaN on NaN. Yaw and facing are finite in normal play. One
   poisoned value turns a bad frame into a hung tab.
5. Edge lifetime across states. Edges clear in endFrame every rendered
   frame, which is correct while riding. On title frames the breach
   buffer persists because it decays by h, and mute, restart, and
   spell edges still fire their main.js handlers. State gating fixes
   this at the source.

### Required spec

Sanitize once in main, defend again in controller and camera:

```
function cleanDt(dt, max) {
    return Number.isFinite(dt) ? Math.min(Math.max(dt, 0), max) : 0;
}
frameDt = cleanDt(rawDt, 0.1)              // visual systems
simDt   = state === riding ? frameDt : 0   // controller, objectives
```

Controller substeps so simulated seconds match wall seconds up to the
100 ms cap, with each step small enough for grip, drag, and the dip
spring:

```
steps = Math.max(1, Math.ceil(simDt / (1 / 60)))
h     = simDt / steps        // at most 1/60, at most 6 steps
for each step: run the existing update body with h
```

Rules that keep substeps honest:

- Read breach edge input once, before the substep loop. Held pedals and
  steer sample once per rendered frame. Timers, buffer, cooldown, and
  land01 decay per substep, so they measure simulated seconds.
- `landedPulse` and the new `launchedPulse` OR across substeps and
  clear at the start of the next rendered frame. One pulse per event,
  seen by audio, spray, and shake exactly once.
- Trauma from carve load adds per substep as a rate times h, which sums
  to the same total. Launch and landing trauma add once per event.
- Bookkeeping acceleration divides by the substep h, which is positive
  whenever simDt is positive.
- Title and paused frames skip the controller call. As a second line,
  `update(0, rig)` is a proven no-op: acceleration and velocity.y set
  to 0, pulses false, every other field untouched, no edge consumed.
  Warm-up calls with dt 0 stay safe under the same rule.
- Seed `_groundSmoothY` from spawn height on first update, and seed
  `surf` at 1 since riding is always on. Title frames then show the
  rider standing on the worm at rest height, ready for frame one.
- Finite self heal in bookkeeping: if lean, carve, steer, or speed01
  is not finite, reset that field to 0 and warn once in dev. If facing
  or velocity is not finite, reset velocity to 0 and facing to rig yaw.
  A poisoned session recovers instead of staying black.
- angleDelta uses modulo wrap with a finite guard returning 0.
- Camera cleans its inputs the same way: dt through cleanDt, lean
  clamped to -1 to 1 with finite fallback 0, speed01 clamped 0 to 1,
  target position and velocity checked finite with fallback to the
  last pivot. The pivot spring substeps with the same step count as
  the controller, or accepts the cleaned dt with its 1/45 cap raised
  to match. Pick one and write it in the camera header.
- Input adds a visibilitychange clear beside blur and unlock, matching
  touch. Main resets its previous timestamp on visibility resume, so
  the first frame back carries a small dt by construction and the
  100 ms cap becomes a backstop.

Equal substeps keep a variable step at high refresh, 6.9 ms at 144 Hz,
which the expDamp terms handle exactly and the linear terms handle
well at that size. A fixed 60 Hz accumulator with remainder is the
deterministic alternative. It needs render interpolation to avoid
judder at 144 Hz, so equal substeps are the right scope for this game.

## Touch and gamepad

Touch today: steer left and right, boost, brake, breach, and a cycling
ability button, merged in apply() after pollInput(), pointer id sets
per button, blur and tab hide clear all. Keep that architecture. Gaps
to close in Employee 25 diffs, in order:

1. Camera heading. Auto follow at rate 0.9 as specified above. Without
   it a 180 degree turn rides the worm at the camera with no way to
   swing the view.
2. Drag look and pinch zoom on empty screen area, queued privately and
   added into lookX, lookY, and zoomDelta inside apply(), never written
   from the handler. Buttons keep stopPropagation so drags starting on
   a button stay button presses.
3. Brake wins over boost in the axis merge, matching keyboard.
4. Breach stays edge only. The buffer makes tap timing forgiving, and
   holding the button should never chain launches.

Gamepad is a later addition, sketched here so the axes split leaves
room: left stick X steer analog, right trigger boost, left trigger
brake, A or cross breach, right stick look into the same reservoir,
bumpers cycle abilities, deadzone 0.18 with rescale. Poll in
pollInput() so every consumer sees one merged struct.

Accessibility backlog, settings owned: look sensitivity, invert Y,
reduced shake scale, hold or toggle sprint, key remap stored in
localStorage. None of these block the fixes above.

## Implementation order

1. Employee 11: dt guard, cleanDt, substeps, finite self heal,
   angleDelta modulo, spawn surf and ground seed, launchedPulse.
   Land alone and prove title frames keep lean finite.
2. CEO: state machine in main, skip controller and objectives off
   riding, gate gameplay edges, launch audio and trauma on
   launchedPulse, timestamp reset on visibility resume.
3. Employee 10: camera input cleaning, spring step match, auto follow,
   visibility clear in input, steer hold comment on surf.
4. Employee 11 plus 10 plus 17: steering formula, spawn alignment,
   axes split, pedal priority, title card row for right mouse.
5. Employee 25: touch brake priority, drag look, pinch zoom.
6. Playtest gate: player POV screenshots at spawn, cruise, full boost,
   hard carve both ways, breach rise, peak, landing, brake hold, and
   paused resume. View each shot, list visual bugs seen, fix, reshoot.

## Acceptance tests

Headless, controller and input level:

- 600 updates at dt 0, then 60 at 1/60: lean, carve, steer, speed01,
  facing, and position all finite, worm moves after the switch.
- dt sequence with -1/60, NaN, Infinity, and 0.5 mixed into 1/60
  frames: no NaN anywhere, no hang, speed stays under cap plus surge.
- Same held input for 10 simulated seconds at 10, 30, 60, and 144 fps:
  distance and heading agree within a few percent across rates.
- Spawn with no input for 5 s: heading change under 0.05 rad, speed
  settles near cruise cap.
- Mouse yaw 1.0 rad off facing, right mouse up: steer stays near 0.
  Right mouse held: steer saturates near 0.85 toward the view. A held
  against the pull: net steer follows A.
- W plus S: speed settles near 11 m/s. Shift plus S: same, boost01
  near 0. W plus D: steer magnitude matches D alone.
- Space tap shorter than one frame: one launch. Space held through
  landing: one launch total. Space pressed 0.3 s before touchdown:
  chained launch after cooldown. Press on title: no launch on start.
- Landing pulse true for exactly one rendered frame at 10 fps and at
  144 fps. Launch pulse likewise.
- Blur, unlock, and tab hide mid boost: held flags clear, ride pauses,
  resume needs a click and starts from cruise thrust with no jump.

Player POV, Anthony Chrome or parent driving it:

- Title screen shows the desert scene, rider on worm, finite lean and
  camera roll in console, no motion before click.
- Click starts the ride facing the camera heading. Look left and right
  at cruise: worm holds its line. Hold right mouse: worm carves toward
  the view. Release: carve ends, camera eases back behind the worm.
- Full boost, brake, breach, dive, and landing each read clearly in
  screenshots, HUD speed matching the caps in the table above.
- Esc pauses with hint visible. Click resumes with mouse look live.
- Touch viewport: steer a full circle and confirm the camera follows
  the heading, drag look works, pinch zoom works, brake beats boost.

## Risks and open calls

- Right mouse steer is a scheme change. Players who learned yaw lead
  steering in earlier builds will feel it. The title card row and the
  hint line carry the teaching. CEO decides between this and the
  deadband fallback.
- Camera auto follow can fight spell aiming during long casts. The
  1.2 s idle delay and slow rate are the guardrails. Playtest decides.
- Substeps change feel slightly at low fps, since grip and drag now
  integrate the full frame. That is the intended correction. Retune
  only from POV evidence.
- Pause on unlock changes the Esc experience from free cruise to a
  held frame. It protects the timer and the ride. CEO call, with the
  resume hint making the state plain either way.
