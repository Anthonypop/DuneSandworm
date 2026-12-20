# r7-068 Step 8 riding mechanics: revert plan

Role: revert planner. Proposal only. Zero source files edited.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-06.md, r6-e-06.md,
r5-11-movement.md, plus current src/character/controller.js read line by
line, src/core/input.js, src/core/camera.js, src/main.js frame loop.

Gate state at writing: Step 2b palette trim plus Step 3 UI reskin PASSED in
Anthony Chrome. Step 4a stillsuit palette, Step 5 wake recolour and Step 6
spells rename are pushing with gates pending. Step 7 worm slices sit ahead
of Step 8 in PROGRESS.md order. Step 8 waits for the Step 7 gate, with one
exception: slice 8a below is a pure guard and can land any time.

## Verdict

Approve Step 8 as three slices, each one commit, each one screenshot gate,
each independently revertible. Slice 8b, the always-riding change itself,
is two lines in one file. Everything else in this note exists to keep that
two-line change easy to undo and hard to poison.

## Teach-back: original controller surf physics

File src/character/controller.js, current tree.

- Constants lines 24 to 33: WALK_SPEED 2.5, RUN_SPEED 5.4, SURF_MAX 19.5,
  SURF_THRUST 11.0, SURF_DRAG 0.42, SURF_TURN 2.35 rad/s, SURF_GRIP 7.5.
- State lines 41 to 59: position, velocity, prevVelocity, acceleration,
  facing yaw, speed, speed01, surf blend 0 to 1, surfActive raw flag.
  Constructor starts surf at 0 and surfActive false, so spawn state is walk.
- update(dt, rig) line 115: h = Math.min(Math.max(dt, 1/240), 1/30). This
  is the NaN guard commit 4ebf2bc from PROGRESS.md. dt 0 and negative dt now
  floor at 1/240, so the acceleration division at lines 142 to 143 stays
  finite. One hole remains, covered in slice 8a: NaN dt passes straight
  through Math.max and Math.min, since both return NaN when any argument
  is NaN.
- Line 118: this.surfActive = input.surf. input.surf is right mouse held,
  set in src/core/input.js lines 70 and 74, cleared on pointer lock loss
  line 55 and window blur line 111.
- Line 121: surf eases toward 1 at rate 2.6 while held, toward 0 at rate
  3.4 on release, through expDamp from src/core/camera.js line 234.
- Line 126: physics switches hard at surf > 0.5. _surfStep above the line,
  _walkStep below it. Pose, contact, wake and streaks read the smooth
  blend, so the visual transition is eased while the physics switch is
  instant.
- _walkStep lines 158 to 188: camera-relative wish velocity capped at walk
  or run speed, accel clamp 26, decel 30, facing eases toward travel
  direction through angleDamp at rate 11.
- _surfStep lines 190 to 243, in order. Steer equals A/D input times 0.85
  plus camera yaw lead angleDelta(facing, rig.yaw) times 1.25, clamped to
  -1..1. Facing turns at steer times SURF_TURN times h. Hard carve at speed
  feeds camera trauma through rig.addTrauma. Thrust equals SURF_THRUST plus
  slopeAssist, where slopeAssist is the negative terrain normal dotted with
  facing, times 26, so downhill heading gains speed and uphill heading
  scrubs it. S input subtracts 14 from thrust, which is the brake. Velocity
  gains thrust along facing. Lateral grip removes grip fraction
  min(1, SURF_GRIP * h) of sideways velocity, leaving a drift residual.
  Quadratic drag plus a constant 0.9 bleeds speed. Hard cap rescales
  velocity to SURF_MAX. This order is the feel. Step 8 keeps it whole.
- Integrate and snap lines 129 to 136: XZ position advances by velocity
  times h, groundY samples terrain.heightAt, groundNormal samples
  terrain.normalAt, position.y eases toward groundY at rate 26. Velocity y
  stays zero forever. Zero airborne state exists today, which is why breach
  needs new y physics in slice 8c.
- Bookkeeping lines 139 to 153: speed and speed01 derive from XZ velocity.
  Acceleration is velocity delta divided by h, lines 142 to 143, the exact
  division that carried the black scene NaN in SNOWFLOW_NOTES.md root
  cause 1. Lateral acceleration over 26, scaled by 0.35 plus 0.65 surf,
  gives leanWant. Lean eases at rate 6.5, carve at rate 9. Camera roll
  reads lean at src/core/camera.js lines 147 to 148, rollTarget equals
  -lean * 0.085. streak01 scales with surf and speed past 7.
- _gait lines 249 to 290: stepping requires surf at or below 0.5 and speed
  at or below RUN_SPEED * 1.2. Above that, gaitPhase holds 0 and footfall
  stays false. Always-riding keeps stepping false forever, so footprints
  stop and the surf groove takes over, which is the wanted worm read.
- Consumers of surf outside the controller: figure.js lines 236, 365, 518
  pose from the blend. snowContact.js line 77 stamps the surf trail above
  0.02, line 78 stamps walk prints below 0.98. surfWake.js line 281 needs
  surf above 0.06 and speed above 1.6, line 335 scales wake strength by
  surf, line 451 gates spray by surf and speed. overlay.js line 416 prints
  the blend. Holding surf at 1 keeps every consumer correct with zero edits
  in those files. Field names surf and surfActive stay. A rename would
  touch five files for zero player-visible gain, so the rename waits for a
  cosmetic commit or never happens.

## dt NaN discipline, current state

- main.js lines 209 to 212: dtMs is now minus prev, capped at 100, then
  dt equals dtMs / 1000, with S.freezeTime forcing dt 0. One dt feeds
  character, figure, contact, rig, post, spells, terrain, wake and spray,
  lines 222 to 255.
- Controller h floor handles dt 0 and negative dt. Freeze time therefore
  creeps: h floors at 1/240 every frame, so at 60 fps the world advances
  at quarter speed while frozen. Accept for now, since freezeTime is a
  debug toggle. Any future title or started gate must skip update calls
  entirely while pre-start, per SNOWFLOW_NOTES.md root cause 4. Feeding
  dt 0 into updates is banned even with the floor in place.
- NaN dt is the open hole. performance.now diffs are finite in practice,
  so the exposure is a future code path computing dt from something else.
  expDamp passes NaN cur or NaN dt straight through, and NaN sticks
  forever through every later damp. Camera roll is the visible symptom.
- Rule for all Step 8 code: divide by guarded h only, never by raw dt.
  New timers advance by h. New easing goes through expDamp with h.

## Exact proposed diff, three slices

### Slice 8a: NaN dt guard at source and at division

Two lines, two files, pure guard, zero behaviour change at finite dt.

File src/main.js, line 211 area.
Old: if (dtMs > 100) dtMs = 100;
New: if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0;
     if (dtMs > 100) dtMs = 100;
Every downstream system then receives finite, non-negative dt. This one
line covers figure, contact, rig, post, spells, terrain, wake and spray.

File src/character/controller.js, line 115.
Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
New: const h = Number.isFinite(dt)
         ? Math.min(Math.max(dt, 1 / 240), 1 / 30)
         : 1 / 240;
Defense in depth for any caller feeding the controller directly.

Revert: git revert of the 8a commit. Safe to keep even if 8b or 8c
revert, since 8a only narrows bad input. Recommendation: keep 8a
permanently, revert it only if the gate shows a regression at normal dt,
which the diff shape rules out.

### Slice 8b: always-riding worm feel

Two lines, one file, src/character/controller.js.

Line 58 area, constructor.
Old: this.surf = 0;
New: this.surf = 1;
Spawn pose, wake, contact and streaks read full riding blend from frame
one. Without this line the blend eases up over roughly half a second and
the first frames run _walkStep.

Line 118, update.
Old: this.surfActive = input.surf;
New: this.surfActive = true; // always riding the worm
The ease at line 121 then holds surf at 1 forever. _surfStep runs every
frame. _walkStep stays in the file, dead, ready for revert or for a later
dismount feature.

Everything else holds frozen this slice: SURF_MAX 19.5, SURF_THRUST 11.0,
SURF_TURN 2.35, SURF_GRIP 7.5, slope assist 26, brake 14. Speed tuning for
worm scale gets its own later commit with its own gate. Right mouse surf
binding in input.js stays in place, harmless, and its removal waits for a
cleanup commit. Thrust runs with zero input, so the worm moves from spawn
and accelerates toward terminal speed on flat sand. That is the riding
read: the worm goes, the rider steers with mouse yaw and A/D, S brakes.
Grounding still samples terrain.heightAt, so the rider rides at sand
height until the Step 7 worm body supplies a back height. If 8b lands
before the worm mesh, label the gate mechanics-only in PROGRESS.md so the
screenshot verdict stays honest.

Revert: git revert of the 8b commit restores walk spawn and right-mouse
surf in one step. Zero other files involved, zero consumer fallout, since
consumers already handle the full 0 to 1 blend.

### Slice 8c: breach on Space

Two files. Rider hop first, worm body arc later. The controller owns the
arc, so the Step 7 worm spine can read the same airborne state when its
lift slice lands, with zero trigger rewiring.

File src/core/input.js.
After line 21, add to the input struct:
  breachPressed: false, // Space, one frame
In the keydown handler, after the e.repeat guard at line 94, add:
  if (e.code === "Space") { e.preventDefault(); input.breachPressed = true; }
The repeat guard already blocks held-key repeats, so one press gives one
breach. preventDefault stops page scroll. Space clashes with zero existing
bindings: spell keys are Digit1 to Digit5, overlay toggle is F1 and
Backquote.
In endFrame, beside spellPressed clearing, add:
  input.breachPressed = false;
On pointer lock loss line 55 and blur line 111, beside input.surf = false,
add input.breachPressed = false, so a press queued while unfocused dies
quietly.

File src/character/controller.js.
Constructor, after line 59, add:
  this.vy = 0;
  this.airborne = false;
  this.landed = false;
In update, after the surf ease at line 121, add:
  this.landed = false;
  if (input.breachPressed && !this.airborne && this.speed > 3) {
      this.airborne = true;
      this.vy = 8.5;
  }
Speed gate 3 m/s keeps standing Space presses silent, which reads right
for a huge worm gathering way first.
Grounding lines 134 to 136.
Old: this.position.y = expDamp(this.position.y, this.groundY, 26, h);
New:
  if (this.airborne) {
      this.vy -= 22 * h;
      this.position.y += this.vy * h;
      if (this.position.y <= this.groundY) {
          this.position.y = this.groundY;
          this.vy = 0;
          this.airborne = false;
          this.landed = true;
          rig.addTrauma(0.25);
      }
  } else {
      this.position.y = expDamp(this.position.y, this.groundY, 26, h);
  }
Arc maths: vy 8.5 against gravity 22 gives apex near 1.6 m and air time
near 0.77 s. Small first hop on purpose. XZ surf physics keeps running in
air, so steering and thrust stay live through the arc. landed gives spray,
shake and worm spine hooks one clean frame to read in later slices. Bigger
breach values tune later, one value per commit, each with a gate shot.
When the worm back height arrives from Step 7, groundY becomes the max of
sand height and worm back height, and this same arc code lifts the rider
off the back and lands back on it with zero changes here.

Revert: git revert of the 8c commit. 8b riding feel survives untouched,
since 8c only adds fields and one branch in grounding. Revert order across
the step runs 8c first, then 8b, with 8a kept.

## Risks

- NaN: top risk, ranked root cause 1 in SNOWFLOW_NOTES.md. Slice 8a closes
  the remaining NaN dt hole at the source and at the division. Residual
  exposure: a future system dividing by raw dt, or a title gate feeding
  dt 0 into updates. Review rule stands: divide by guarded h only, skip
  updates while pre-start. Shot mode bypass hid this bug before, so gate
  shots must run the real load, title and click path.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers. Step 8 touches zero WGSL files
  and adds zero shader identifiers. breachPressed, airborne, landed and vy
  are JS names only and never enter WGSL. Risk holds at zero while scope
  holds.
- warmUp: Step 8 adds zero materials, so zero new whenReady entries are
  owed. Boot warm-up order in main.js lines 173 to 200 stays untouched.
  The Step 7 worm mesh owes its own warmUp entry before its gate, and any
  later breach spray material joins that same boot block, ahead of the
  render loop.
- Stock materials: add none. Babylon StandardMaterial stays banned for new
  systems per SNOWFLOW_NOTES.md root cause 3, zero stock lights in scene.
  Breach dust reuses wake and spray systems when it arrives.
- Spawn motion surprise: always-riding thrust moves the character from
  frame one, before any input, possibly before pointer lock. Gate shot 2
  below checks the read. If it feels like a runaway, the fix is a later
  tuning slice gating thrust on first input, with its own gate. The 8b
  diff itself stays two lines either way.
- Contact and wake in air: snowContact and surfWake read surf and speed
  only, so trail stamps keep firing mid-hop. Accept for 8c, gate shot
  decides. An airborne check in contact is a later small commit.
- Camera ground lift: camera.js lines 182 to 199 lift the arm over
  terrain. A 1.6 m hop may read small from the rig. Tune vy after the gate
  shot, one value at a time.
- Play area clamp: main.js line 223 runs after controller update and
  touches XZ only. Breach near the edge stays safe.
- Local git history: this tree shows a single Init commit, 5450397, while
  PROGRESS.md names pushed hashes such as 86ed9a8 and c0f3038. Revert
  targets therefore live in the parent repo history. Record the exact
  pre-Step-8 green hash in PROGRESS.md before pushing 8a, so the revert
  point is a hash, never a memory.

## Screenshot gate criteria

Player POV in Anthony Chrome, real load and click path, one set per slice.
HUD alone never passes a gate, per SNOWFLOW_NOTES.md safe diff rules.

- 8a: load, wait 5 s, click in. Dunes, golden ridges, hooded character,
  footprint track visible, zero black canvas. Freeze time on for 3 s, then
  off: scene holds, motion resumes clean, horizon level.
- 8b shot 1, idle: no keys for 3 s after click. Rider in full surf pose,
  moving forward, wake trail behind once speed passes 1.6, zero footprints.
- 8b shot 2, carve: hold A then D at speed. Lean and camera bank visible,
  trail curves, horizon returns to level after release. Roll trouble shows
  here first.
- 8b shot 3, brake and slope: hold S on a dune face, speed scrubs. Release
  downhill, speed builds. Right mouse press and release changes nothing.
- 8c shot 1, breach: Space at speed, three frames covering launch, apex
  with clear air under the rider, landing with trail resuming and a small
  camera settle.
- 8c shot 2, guards: Space at standstill gives zero hop. Hold Space
  through a full arc gives exactly one breach.
- Every set: console clean, zero shader compile errors, overlay surf
  readout at 1.00, speed readout sane, zero NaN warnings.

## Revert point

Last green commit before Step 8, recorded by hash in PROGRESS.md before
8a pushes. Today the chain runs Step 2b plus Step 3 gate PASSED, Steps 4a,
5 and 6 pushing, Step 7 ahead. Step 8b and 8c start only after the Step 7
gate passes. Slice 8a may land earlier, since it only guards input.
Revert per slice in reverse order, 8c then 8b, keeping 8a. Any gate
failure reverts that one slice and keeps the earlier green slices, per
SNOWFLOW_NOTES.md safe diff rules: one system at a time, own commit, own
push, own screenshot gate, revert to last green on any break.
