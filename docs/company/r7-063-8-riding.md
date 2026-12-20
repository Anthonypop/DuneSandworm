# r7-063 Step 8 riding: NaN guard audit

Role: NaN guard auditor. Proposal only. Zero source files edited.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, src/character/controller.js,
src/core/input.js, src/core/camera.js, src/main.js, src/spells/bending.js,
r6-a-06, r6-b-06, r6-c-06, r5-11-movement.md.
Gate state: Step 2b plus Step 3 PASSED in Anthony Chrome. Step 4a pushing.

## Teach-back: original surf physics, line by line

- Input: input.surf is right mouse held (input.js lines 21, 70, 74).
  Pointer lock loss and blur clear it (lines 55, 111). Space has zero
  binding today. spellPressed shows the one-frame press pattern to copy.
- State: controller.js lines 58 to 59 hold surf (eased 0 to 1) and
  surfActive (raw held flag). Line 123 eases surf toward 1 at rate 2.6
  and toward 0 at rate 3.4 through expDamp. Line 128 runs _surfStep
  when surf passes 0.5, else _walkStep. Pose blends across full range.
  Physics switches once at 0.5.
- Surf step lines 192 to 245: steer from A/D times 0.85 plus camera yaw
  drift times 1.25, clamped to plus or minus 1. Facing turns at
  SURF_TURN 2.35 rad/s. Thrust SURF_THRUST 11.0 along facing. Slope
  assist is minus terrain normal dot facing, times 26, so downhill
  gains speed and uphill scrubs speed. S held subtracts 14 thrust.
  Lateral grip 7.5 bleeds sideways velocity and leaves drift residual.
  Quadratic drag plus hard cap SURF_MAX 19.5. Hard carve at speed adds
  camera trauma (lines 200 to 201).
- Integrate lines 130 to 138: XZ moves by velocity times h. heightAt
  and normalAt sample the new spot. position.y eases to groundY at
  rate 26. Velocity y stays zero forever. Zero airborne state exists.
  Breach needs new y physics at this exact spot.
- Bookkeeping lines 141 to 157: speed, speed01 against SURF_MAX,
  acceleration as velocity delta divided by h (lines 144 to 145), lean
  and carve from lateral acceleration clamped over 26, streak01 scaled
  by surf. Camera roll eases toward minus lean times 0.085
  (camera.js lines 147 to 148). This chain carried the black scene.
- Consumers: figure.js lines 236, 365, 518 pose from surf.
  snowContact.js lines 77 to 78 stamp trail and prints by blend.
  surfWake.js line 281 needs surf over 0.06 and speed over 1.6.
  Keeping field name surf at value 1 keeps every consumer working with
  zero edits in those files.
- dt source: main.js lines 209 to 212. dtMs is now minus prev, capped
  at 100. freezeTime forces dt 0. Every system update lines 222 to 255
  receives this one dt. One guard at source covers all consumers.
  Guards at division sites add depth.

## Audit of the guard already landed (commit 4ebf2bc)

Current controller.js line 118:
  const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
Verified in node this round:
- dt 0 gives h 1/240. Division lines 144 to 145 stay finite. Good.
- dt NaN gives h NaN. Math.max and Math.min pass NaN through. Every
  expDamp in controller, lean, carve, position.y all turn NaN in one
  frame. Camera roll inherits NaN next frame. Black scene returns.
- dt negative gives h 1/240. Character steps forward on a bad frame.
- freezeTime dt 0 now steps the character at 1/240 every frame, about
  0.25 s of motion per real second at 60 fps. Freeze reads as slow
  creep. A future title gate feeding dt 0 creeps the same way.
- Camera rig still receives raw dt (main.js line 232). expDamp
  camera.js line 234 returns NaN for NaN dt. springDamp line 248
  clamps with Math.min only, so NaN dt passes into pivot and pivotVel.
- bending.js line 41 holds a second expDamp copy with the same shape.
  Spell ribbon and cast blend read it. Same NaN hole.
- Realistic NaN dt sources today: none in normal play, since
  performance.now stays finite and monotonic. Risk arrives with the
  next title, pause, or started gate, plus any future dt arithmetic.
  SNOWFLOW_NOTES.md root cause 1 came from exactly that gate shape.
  Guard cost is tiny. Land it before Step 8 adds breach state.

## Exact smallest diff: three commits, gate after each

### 8a NaN discipline (land first, alone, before riding)

src/character/controller.js line 118. Replace clamp line with:
  const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 30) : 0;
  if (h <= 0) { this.footfall = false; return; }
Early return keeps footfall honest, since _gait clears it each frame.
freezeTime and title frames become a true frozen frame. Normal dt
behaviour stays identical for every dt from 1/240 to 1/30.

src/main.js lines 209 to 212. Add one line after prev assignment:
  if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 16.7;
freezeTime dt 0 stays, now safe through guards below and above.

src/core/camera.js line 234 expDamp. Add first line:
  if (!Number.isFinite(dt) || dt <= 0) return cur;
src/core/camera.js line 248 springDamp. Replace clamp with:
  const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 45) : 0;
src/spells/bending.js line 41 expDamp. Same first line as camera copy.
src/character/controller.js line 305 angleDamp. Same first line shape:
  if (!Number.isFinite(dt) || dt <= 0) return cur;
Total: 4 files, 6 small hunks, zero behaviour change at normal dt.
Rule for later gates: pre-start frames skip character and camera
update calls and still render. Feeding dt 0 into updates stays banned
as a pattern, with guards as backstop.

### 8b Always-riding (second commit)

src/character/controller.js lines 58 to 59:
  this.surf = 1;  this.surfActive = true;
Line 120: this.surfActive = true; with comment worm riding is default.
Line 123 ease then holds surf at 1 forever. _surfStep runs every
frame. _walkStep stays in file, dead, ready for revert. Constants
stay frozen this commit: SURF_MAX 19.5, SURF_THRUST 11.0,
SURF_TURN 2.35, grip 7.5. Speed tuning gets a later commit and gate.
A/D steer, mouse yaw steer, S brake, slope assist, wake, streaks,
carve lean carry over unchanged. Right mouse binding stays harmless.
Cleanup waits for its own commit. Three line edits, zero consumer
edits, full riding pose from frame one.

### 8c Breach on Space (third commit)

src/core/input.js: add breachPressed false to input struct. Keydown:
  if (e.code === "Space") { e.preventDefault(); input.breachPressed = true; }
e.repeat guard at line 94 blocks held-key repeats. endFrame clears
breachPressed. Blur and pointer lock loss clear it too.
preventDefault stops page scroll. Zero clash with F1 and Backquote.
src/character/controller.js constructor: this.vy = 0;
this.airborne = false; this.landed = false;
Update after surf ease:
  this.landed = false;
  if (input.breachPressed && !this.airborne && this.speed > 3) {
      this.airborne = true; this.vy = 8.5;
  }
Grounding line 138 becomes airborne branch:
  if (this.airborne) {
      this.vy -= 22 * h;
      this.position.y += this.vy * h;
      if (this.position.y <= this.groundY) {
          this.position.y = this.groundY;
          this.vy = 0; this.airborne = false; this.landed = true;
          rig.addTrauma(0.25);
      }
  } else {
      this.position.y = expDamp(this.position.y, this.groundY, 26, h);
  }
Arc: vy 8.5, gravity 22 gives apex near 1.6 m, air time near 0.77 s.
Small first hop on purpose. XZ surf physics keeps running in air, so
steering and thrust stay live. landed gives spray and shake hooks one
clean frame later. Speed gate 3 m/s keeps standing Space presses
inert, which reads clean for a huge worm. vy and gravity are finite
constants times guarded h, so breach adds zero new NaN surface.
Bigger breach values tune later, one value per gate.

## Risks

- NaN: top risk, audited above. Current clamp covers dt 0 division
  and leaves NaN dt, camera raw dt, and both expDamp copies open.
  8a closes source, division site, and every damp copy. Shot mode
  bypass hid this bug before, so gate shots include real title and
  click path.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common stay banned as identifiers per
  SNOWFLOW_NOTES.md. Step 8 touches zero WGSL files and adds zero
  shader identifiers. breachPressed, airborne, landed, vy are JS
  names only. Risk stays zero while scope holds.
- warmUp: zero new material in Step 8 means zero new whenReady gate.
  Boot warmUp order in main.js stays untouched. Step 7 worm mesh
  owes its own warmUp entry before its gate.
- Stock materials: zero new materials. Babylon StandardMaterial stays
  banned for new systems per SNOWFLOW_NOTES.md root cause 3.
- Breach versus camera ground lift: camera.js lines 182 to 199 lift
  the arm over terrain. A 1.6 m hop may read small from the rig.
  Tune vy after gate shot, one value at a time.
- Contact and wake in air: snowContact and surfWake read surf and
  speed only, so trail stamps keep firing mid-hop. Accept for 8c,
  gate shot decides. Airborne check in contact is a later commit.
- Spawn self-start: always-riding plus thrust 11.0 means the worm
  accelerates from spawn with zero input. Gate shot must confirm
  spawn heading reads safe. S brake and slope scrub stay available.

## Screenshot gate criteria (Anthony Chrome, player POV)

Build success alone never passes a gate. One gate per commit.
1. 8a title path: load, wait 5 s, click in. Terrain, rider, sky
   drawn, zero black canvas. Freeze time on 3 s, off again: scene
   holds still, motion resumes clean, zero jump, zero creep.
2. 8b idle start: no keys 3 s. Full riding pose frame one, worm
   self-starts, wake trail behind once speed passes 1.6, spawn
   heading steady. Carve A then D at speed: lean and camera bank
   visible, trail curves, horizon level after release.
3. 8c breach: Space at speed, three shots, launch, apex with clear
   air under rider, landing with trail resuming. Held Space launches
   once. Space at standstill gives zero hop.
4. Console clean every shot: zero shader compile errors, HUD speed
   and surf readouts sane, surf reads 1.00 in overlay.

## Revert point

Last green before Step 8 per SNOWFLOW_NOTES.md safe diff rules.
Current anchors from PROGRESS.md: Step 2b plus Step 3 gate PASSED,
Step 4a commit c0f3038, Step 5 commit eb53fd1. Step 8 starts after
the step before it passes its gate. Each of 8a, 8b, 8c is its own
commit and push. Gate failure reverts that one commit only and keeps
earlier green sub-steps. 8a should never need revert, since finite
positive dt flows through unchanged.
