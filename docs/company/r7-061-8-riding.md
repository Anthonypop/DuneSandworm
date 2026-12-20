# r7-061 Step 8 riding mechanics, line-by-line reader

Scope: always-riding worm feel from the existing surf physics, dt NaN
discipline, breach plan, gate criteria. Proposal only. Zero source files
edited by this note.

Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r6-a-06, r6-f-06, r6-g-06
(Step 8 riding notes), plus current tree code line by line:
src/character/controller.js (full), src/core/input.js (full),
src/core/camera.js lines 100 to 268, src/main.js lines 100 to 298,
src/character/figure.js lines 220 to 300 and grounding grep,
consumer grep for .surf across src.

Current state per PROGRESS.md: Step 2b palette trim plus Step 3 UI reskin
gate PASSED in Anthony Chrome Dec 20 19:01 HKT. Step 4a stillsuit palette
pushing, Step 5 wake recolour pushing, Step 6 spells rename pushing.
Step 8 starts after Steps 4a, 5, 6, 7 pass their own gates, in order.

## Teach-back: original controller surf physics

Constants, controller.js lines 27 to 35: WALK_SPEED 2.5, RUN_SPEED 5.4,
SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG 0.42, SURF_TURN 2.35 rad/s,
SURF_GRIP 7.5. All values stay frozen through Step 8. Tuning gets its
own later commit with its own gate.

State, lines 44 to 107: position, velocity, prevVelocity, acceleration,
facing yaw, speed, speed01 (speed over SURF_MAX, feeds FOV and wind),
surf eased 0 to 1, surfActive raw flag, cast fields, lean, carve,
streak01, gait fields, groundY, groundNormal. velocity.y gets written
nowhere after construction. Airborne state does not exist yet.

update(dt, rig), lines 116 to 156:

- Line 120, current tree: h equals Math.min(Math.max(dt, 1/240), 1/30).
  This is the NaN guard commit 4ebf2bc from PROGRESS.md. It floors h, so
  the acceleration division at lines 144 to 145 can never divide by 0.
  Two holes remain. First, NaN dt passes straight through, since
  Math.max(NaN, x) returns NaN and Math.min(NaN, x) returns NaN. Second,
  dt 0 becomes h 1/240, so a frozen or title frame still steps physics:
  thrust applies, position creeps, surf eases. At SURF_MAX that creep is
  about 0.08 m per frame, every frame, for as long as the gate holds.
- Line 123: surf eases toward surfActive at rate 2.6 in, 3.4 out, via
  expDamp imported from camera.js line 19.
- Lines 128 to 129: physics branch picks _surfStep when surf passes
  0.5, else _walkStep. Pose and contact blend across the full 0 to 1
  range. Physics switches once, at 0.5.
- Lines 132 to 138: XZ integrates velocity times h, heightAt and
  normalAt sample the new spot, position.y eases to groundY at rate 26.
  The rider glues to terrain. Breach needs new y physics at this spot.
- Lines 141 to 155: speed and speed01 derive from XZ velocity.
  Acceleration equals velocity delta over h, the only dt division in
  the tree (grep confirmed). Lean comes from lateral acceleration over
  26, scaled by 0.35 plus 0.65 surf. Carve damps toward the same lean
  target faster (rate 9 versus 6.5) for wake shaping. streak01 scales
  with surf and speed past 7. _gait runs last; stepping requires surf
  at or under 0.5 and speed under RUN_SPEED times 1.2, so feet stay
  planted in surf pose and footfall stays false while riding.

_surfStep(h, rig), lines 190 to 243, the riding physics itself:

- Steer, lines 192 to 197: input.moveX times 0.85 plus angleDelta
  (facing, rig.yaw) times 1.25, clamped to -1..1. Facing turns at
  steer times SURF_TURN times h. Mouse yaw drift steers the worm.
  A/D steer directly. Both inputs already feel like hook steering.
- Camera trauma, lines 205 to 206: hard carve at speed adds trauma as
  a rate, equilibrium near 0.4. Keep as is.
- Thrust, lines 208 to 219: forward from facing, slopeAssist from
  terrain normal dot forward times -26, thrust equals SURF_THRUST plus
  slopeAssist, S (moveZ under 0) subtracts 14 and scrubs speed.
  Thrust is unconditional. W does nothing in surf today. Flat-ground
  terminal speed from drag alone sits past SURF_MAX, so the cap at
  lines 238 to 242 is the real top speed on flat sand. Uphill slope
  assist can exceed thrust and bleed speed. That slope read is the
  dune feel. Keep every number.
- Grip, lines 221 to 228: lateral velocity bleeds at SURF_GRIP rate,
  residual reads as drift on an overcooked carve. Keep.
- Drag, lines 230 to 242: quadratic term plus 0.9 linear, then hard
  cap SURF_MAX. Keep.

_walkStep, lines 158 to 188: camera-relative wish velocity, accel 26,
decel 30, facing eases to travel direction. Step 8 leaves this code in
the tree, unreachable, as the revert path and a future dismount hook.

Input, input.js: surf is right mouse held, lines 68 to 75, cleared on
pointer lock loss (line 55) and blur (line 111). Space has zero binding
anywhere. Spell keys 1 to 5 set spellPressed on keydown (lines 96 to
100), e.repeat returns early at line 93, endFrame clears spellPressed
at line 151. That edge pattern fits breach exactly. pollInput lines
130 to 146 resolve WASD axes; moveX and moveZ already feed _surfStep.

dt source, main.js lines 208 to 213: dtMs equals now minus prev, caps
at 100, dt equals 0 under S.freezeTime, else dtMs over 1000. One dt
feeds every system, lines 222 to 255. NaN dtMs slips past the cap
check, since NaN over 100 is false. warmUp lines 173 to 203 gate every
material behind whenReady plus three real frames before the loop.

Consumers of surf, grep across src: figure.js lines 236, 365, 518 pose
from surf. snowContact.js lines 77 to 78 stamp surf trail above 0.02
and walk prints below 0.98. surfWake.js line 281 needs surf over 0.06
and speed over 1.6; lines 335 and 451 scale strength with surf.
overlay.js line 416 prints surf. Keeping the field name surf pinned at
1 keeps every consumer working with zero edits in those files. This is
the core trick of the whole step: rename nothing, pin the blend.

Figure grounding trap, figure.js lines 282 to 285: rootY equals
terrain.heightAt at rider XZ, minus sink, plus hipY and bob. The
figure ignores controller.position.y completely. Surf foot targets at
lines 443 to 456 also sample heightAt. Lifting controller Y alone lifts
the camera pivot (camera.js lines 126 to 127 read targetPos) and leaves
the rider standing on sand. Breach must lift the figure through
breachHeight, wired in the same commit as the y physics. r6-f-06
flagged this first; current tree confirms it.

Spawn heading trap: controller facing starts 0 (line 51), camera yaw
starts 2.4 rad (camera.js line 57). Walk mode hides this, since facing
eases to travel direction. Always-riding exposes it on frame one:
steer clamps to full right, worm swerves at 2.35 rad/s until facing
meets camera yaw. The 8b diff aligns facing to rig.yaw at spawn.

NaN chain, SNOWFLOW_NOTES.md root cause 1: bad dt poisons acceleration,
lean and carve damp toward NaN, camera roll (camera.js lines 147 to
148) inherits lean, view matrix goes NaN, canvas goes black, DOM HUD
stays live. expDamp (camera.js lines 234 to 236) passes NaN cur, target
or dt straight through and NaN sticks forever. Copies live in
bending.js line 41 and figure.js line 159. springDamp camera.js line
248 clamps h above only. Scalar.Clamp passes NaN through.

## Exact proposed diff: three commits, gate after each

### 8a dt NaN discipline, land first, alone

Healthy-dt behaviour stays byte-identical. Bad dt becomes a frozen
frame with clean state.

src/main.js line 211 area, source guard:
  Old: if (dtMs > 100) dtMs = 100;
  New: if (!(dtMs > 0)) dtMs = 0;
       if (dtMs > 100) dtMs = 100;
The !(dtMs > 0) form catches NaN, negative and zero in one test.
freezeTime still feeds dt 0 on purpose. Consumers below tolerate 0.

src/character/controller.js line 120, replace the floor clamp:
  Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
  New: const h = Number.isFinite(dt) && dt > 0
           ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 0;
       if (h === 0) { this.footfall = false; return; }
The 1/240 floor stays for tiny positive dt, preserving 4ebf2bc intent.
dt 0 and NaN dt freeze the controller cleanly. footfall clears so a
stale plant never restamps during a freeze. Division at lines 144 to
145 only runs with h above 0. Title or started gates added later must
skip update calls or pass real dt; feeding dt 0 now freezes safely.

src/core/camera.js expDamp lines 234 to 236, add first line:
  if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(target) || !Number.isFinite(dt) || dt <= 0) return cur;
Same two lines in src/spells/bending.js line 41 expDamp and
src/character/figure.js line 159 damp. One helper shape everywhere.

src/core/camera.js springDamp line 248:
  Old: const h = Math.min(dt, 1 / 45);
  New: const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 1 / 45) : 0;
h 0 makes spring terms no-ops. cloth.js line 369, particles.js line
193, ribbon.js lines 248 and 345 use Math.min(dt, cap) with dt now
guaranteed finite and non-negative from main.js; leave those lines
untouched this commit. angleDamp controller.js line 303: add
  if (!Number.isFinite(dt) || dt <= 0) return cur;
as first line, same shape.

QA for 8a: grep src for division by h and by dt. Expected hits:
controller lines 144 to 145 guarded, postChain resolution divisions
unrelated. List hits in the commit message.

### 8b always-riding, second commit

src/character/controller.js constructor lines 57 to 59:
  Old: this.surf = 0;  this.surfActive = false;
  New: this.surf = 1;  this.surfActive = true;
src/character/controller.js line 122:
  Old: this.surfActive = input.surf;
  New: this.surfActive = true; // worm riding is the default state
src/main.js after line 126 (character.position.y set):
  Add: character.facing = rig.yaw; // spawn aligned, zero first-frame swerve

That is the whole diff. surf holds 1 forever, _surfStep runs every
frame, _walkStep stays dead in tree, constants frozen, right mouse
binding stays harmless in input.js, every surf consumer reads full
riding from frame one: surf pose, wake groove, contact trail, streaks,
carve lean, camera bank. W stays inert, thrust is unconditional, S
brakes, A/D and mouse steer. Hint text already reads wasd to move
(index.html line 178) and stays true enough for this gate; hint copy
gets its own UI commit later. Spawn accelerates from rest under thrust
11.0, reaching carve speed in about a second. Play area clamp
(heightfield.js line 216, called main.js line 223) touches XZ only and
keeps the worm inside the radius at cap speed.

### 8c breach on Space, third commit

src/core/input.js, struct after line 21:
  Add: breachPressed: false, // Space edge, one frame
Keydown handler, after the e.repeat return at line 93:
  Add: if (e.code === "Space") { e.preventDefault(); input.breachPressed = true; }
preventDefault stops page scroll. e.repeat guard gives held Space
exactly one edge. endFrame adds input.breachPressed = false; beside
spellPressed. Blur handler and pointerlockchange handler add the same
clear beside input.surf clears, so a stuck edge never fires on refocus.
Zero clash with overlay keys F1 and Backquote, checked lines 89 to 92.

src/character/controller.js constructor after line 59:
  Add: this.vy = 0; this.airborne = false;
       this.breachHeight = 0; this.landed = false;
Update, after the surf ease at line 123:
  Add: this.landed = false;
       if (input.breachPressed && !this.airborne && this.speed > 3) {
           this.airborne = true;
           this.vy = 7 + this.speed01 * 5;
       }
Grounding, replace line 138:
  Old: this.position.y = expDamp(this.position.y, this.groundY, 26, h);
  New: if (this.airborne) {
           this.vy -= 22 * h;
           this.breachHeight += this.vy * h;
           if (this.breachHeight <= 0 && this.vy < 0) {
               this.breachHeight = 0; this.vy = 0;
               this.airborne = false; this.landed = true;
               rig.addTrauma(0.25);
           }
       }
       this.position.y = expDamp(
           this.position.y, this.groundY + this.breachHeight, 26, h);
Arc maths: vy 7 to 12 by speed, gravity 22, apex 1.1 m slow to 3.3 m
at SURF_MAX, air time 0.64 s to 1.09 s. Speed gate 3 m/s means Space
at spawn standstill does nothing, reading clean for a huge worm; full
speed arrives in about a second anyway. XZ surf physics keeps running
in air, steering and thrust stay live, landing on a rising dune face
triggers early off the fresh groundY sample each frame, landing over
a crest reads late. Both behaviours are correct first versions.
landed gives spray, shake and audio one clean frame to read later.
Every added term multiplies by h or compares state; zero new division,
8a discipline holds. h 0 early return from 8a freezes the arc mid-air
under freezeTime, clean resume after.

src/character/figure.js line 285, rider lift:
  Old: const rootY = groundY - this.sink + this.hipY + this.bob;
  New: const rootY = groundY - this.sink + this.hipY + this.bob
           + ch.breachHeight;
src/character/figure.js line 451, surf foot target:
  Old: const sy = this.terrain.heightAt(sx, sz) - this.sink;
  New: const sy = this.terrain.heightAt(sx, sz) - this.sink + ch.breachHeight;
Cloth and fur read bones, so they follow free. Walk plant sites lines
399, 414, 429 stay untouched; surf pinned at 1 keeps footPos lerped
fully to the surf target. breachHeight defaults 0, so grounded pose
stays exact. When Step 7 worm mesh lands, worm body reads the same
breachHeight field and rider plus worm arc together.

src/character/snowContact.js line 77, groove pause in air:
  Old: if (ch.surf > 0.02) this._surf(dt, moved);
  New: if (ch.surf > 0.02 && !ch.airborne) this._surf(dt, moved);
Wake stays untouched this commit; surfWake active check line 281
keeps firing in air, gate shot decides whether the ribbon reading
mid-breach looks wrong. One variable at a time.

index.html line 178 hint, same commit:
  Add "space breach" into the hint string. Boot DOM ids preserved,
  text content only.

## Risks

- NaN dt, top risk. One NaN or dt 0 frame poisons lean, carve and
  camera roll for the session, canvas black, HUD live. Current tree
  guard 4ebf2bc closed the divide-by-zero path and left NaN dt plus
  freeze creep open. 8a closes both at the source in main.js and at
  every damp and division site. Shot mode bypass hid this bug before;
  gate shots must include the real load, wait, click path.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers. Step 8 touches zero WGSL
  files and adds zero shader identifiers. breachPressed, airborne,
  breachHeight, landed, vy are JS names only. Risk stays zero while
  scope holds. Any later worm shader greps new identifiers against
  the banned list before build; patch already broke terrain compile
  once, per SNOWFLOW_NOTES.md root cause 2.
- warmUp: Step 8 adds zero materials, so the warmUp list main.js lines
  173 to 203 stays unchanged and zero new whenReady gate is owed.
  Step 7 worm material joins that list before loading.done, with JS
  uniform list entry plus onApply setter per new uniform, in its own
  step. Step 8 must never smuggle a material in.
- Stock materials: zero added. Babylon StandardMaterial stays banned
  for new systems; scene has zero stock lights and stock materials
  compile first inside render frames, SNOWFLOW_NOTES.md root cause 3.
- Spawn swerve: facing 0 against camera yaw 2.4 gives full-right steer
  on frame one under always-riding. 8b spawn alignment line covers it.
  Gate shot 1 verifies straight launch.
- Rider split from worm: figure grounds from heightAt and ignores
  controller.position.y. 8c breachHeight wiring in figure.js ships in
  the same commit as y physics. Splitting those two halves across
  commits guarantees a floating-camera, grounded-rider gate failure.
- Camera ground lift: camera.js lines 182 to 199 lift the arm over
  terrain sampled along the arm. Breach raises pivot through
  position.y; landing near a crest may clip the arm for a frame.
  Gate shots watch landing frames. Tune after screenshots, one
  number at a time.
- W inert surprise: thrust unconditional means W does nothing and the
  worm never stops moving. S scrubs to a crawl, slope can stall a
  climb. This is the always-riding fantasy; gate play confirms feel
  before any thrust gating gets proposed.
- Contact and wake in air: contact groove pauses via 8c line. Wake
  ribbon keeps emitting mid-arc by design this step. Landing spray
  hook waits for a later commit reading landed.

## Screenshot gate criteria, Anthony Chrome, player POV

Build success and HUD state count for zero. Screenshot decides, per
SNOWFLOW_NOTES.md safe diff rules. Anthony browser serves gate shots
only.

8a gate:
1. Load, wait 10 s before clicking, click in, ride W downhill.
   Terrain, rider, track, sky all drawn. Zero black canvas.
2. Freeze toggle on 3 s, off again. Scene holds still, motion resumes
   clean, zero jump, zero black frame, rider position unchanged
   across the freeze.
3. Normal play shot matches the Step 2b plus Step 3 gate look. Guard
   changes nothing visible at healthy dt. Console clean.

8b gate:
1. Spawn, zero keys, zero mouse buttons, 3 s. Rider in full surf pose
   from frame one, worm accelerating straight ahead, wake groove
   behind once speed passes 1.6, zero spawn swerve.
2. Carve A then D at speed. Lean and camera bank visible, groove
   curves, horizon level after release. Roll NaN shows here first.
3. Hold S at speed. Speed scrubs visibly, rider stays in surf pose,
   release resumes full thrust.
4. Right mouse press and release changes nothing. Five minutes mixed
   riding, zero black frames, zero console errors.

8c gate:
1. Space at speed, three shots: launch, apex with clear air and shadow
   gap under rider, landing with groove resuming and small shake.
2. Feet stay planted on the riding surface through the whole arc.
   Rider and camera rise together.
3. Held Space gives exactly one breach. Space at spawn standstill
   gives zero hop. Space mid-air gives zero double jump.
4. Breach over a crest and into a rising face: landing reads clean,
   zero terrain clipping, zero stuck airborne state.

## Revert point

Last gate-passed green: Step 2b commit cbfb94a plus Step 3 commits
86ed9a8 and d9bf293, gate PASSED Dec 20 19:01 HKT per PROGRESS.md.
Steps 4a (c0f3038), 5 (eb53fd1), 6 and 7 land and pass gates before
Step 8 starts; the last of those greens becomes the Step 8 revert
base, named in the 8a commit message. Each sub-step 8a, 8b, 8c gets
its own commit, push and screenshot gate. Any gate failure reverts
that single commit and keeps earlier green sub-steps. 8b revert
restores surf 0 spawn and walk mode exactly, since _walkStep never
left the tree. 8c fields default inert, so revert leaves zero residue.
