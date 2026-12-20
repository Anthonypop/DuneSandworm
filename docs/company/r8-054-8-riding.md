# r8-054 Step 8 riding: pin surf, lift rider onto worm back

Scope: smallest Step 8 diff after worm slices 7a, 7b, 7c. Proposal only.
Zero source files edited by this note.

Sources read line by line: SNOWFLOW_NOTES.md, PROGRESS.md,
r7-061-8-riding.md, r7-065-8-riding.md, src/character/controller.js,
src/core/input.js, src/core/camera.js lines 100 to 268, src/main.js,
src/worm/worm.js, src/worm/wormGeometry.js, figure.js grounding lines
225 to 305 and 435 to 465, snowContact and surfWake surf consumers.

State now: Steps 4a, 5, 6 gate PASSED Dec 20 19:19 to 19:22 HKT.
Step 4b scarf pushed, gate pending. Worm 7a commit 62bbbad, 7b commit
4a49a5f, 7c prepass pushing, gates pending. Step 8 starts after 4b and
7c gates pass. Lash stays a held cast per PROGRESS.md, zero change here.

## Teach-back: original mechanism

Controller constants, controller.js lines 27 to 35: WALK_SPEED 2.5,
RUN_SPEED 5.4, SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG 0.42,
SURF_TURN 2.35 rad/s, SURF_GRIP 7.5. All stay frozen in Step 8.

Surf today: right mouse held sets input.surf (input.js lines 68 to 75).
controller.js line 123 copies it to surfActive. Line 126 eases surf
toward 1 at rate 2.6, toward 0 at rate 3.4. Line 131 picks _surfStep
when surf passes 0.5, else _walkStep. Pose, contact and wake blend
across the full 0 to 1 range, so pinning surf at 1 keeps every
consumer working with zero edits in those files.

_surfStep lines 190 to 243 is already worm riding physics:
- Steer: moveX times 0.85 plus angleDelta(facing, rig.yaw) times 1.25,
  clamped -1 to 1, facing turns at steer times 2.35 times h. A/D and
  mouse yaw both steer. This reads as hook steering already.
- Thrust: 11.0 plus slopeAssist, slopeAssist equals terrain normal dot
  forward times -26. Downhill gains speed, uphill bleeds speed.
  Thrust runs every surf frame with zero key input. W has zero role.
  S subtracts 14 and scrubs speed.
- Grip: lateral velocity bleeds at rate 7.5, residual reads as drift.
- Drag: quadratic plus 0.9 linear, hard cap 19.5.
- Hard carve at speed adds camera trauma as a rate, equilibrium near
  0.4. Lean and carve derive from lateral acceleration over h,
  lines 144 to 155. Camera roll reads lean, camera.js line 147.

Worm today: worm.js _headTarget puts the head 11 m ahead of the rider
along facing, spine centre at terrain height plus 1.05. History points
trail the head path, _writeSpine resamples 96 stations over 63 m,
lateral sway up to 0.55 times min(arc/14, 1), vertical sway up to
0.16 times min(arc/18, 1). Body already passes under the rider XZ.
Rider feet still sit at terrain height, inside the worm body. Step 8
owes the lift in the same commit as always-riding.

Lift maths: rider stands near arc 11 m. Radius profile in
wormGeometry.js: 2.45 at 6 m, 2.30 at 12 m, so radius at 11 m is
2.325. Spine centre sits 1.05 above terrain. Back top sits near
terrain plus 3.375. Lateral sway at arc 11 reaches 0.43 m, top under
the rider drops to near terrain plus 3.335. Vertical sway moves the
back plus or minus 0.10. Figure sink in surf is 0.10 (figure.js
line 278: 0.045 plus surf times 0.055). rideLift 3.45 puts feet at
terrain plus 3.35, touching the back across the sway cycle. One
value to tune after gate shots.

Figure grounding trap: figure.js line 285 rootY comes from heightAt at
rider XZ minus sink plus hipY plus bob. Figure ignores
controller.position.y. Surf foot target line 451 also samples
heightAt. Lifting controller Y alone lifts camera pivot and spell
origin (spellSystem.js line 148) while feet stay on sand. Root and
foot lines both need rideLift in this commit.

Spawn heading trap: controller facing starts 0, camera yaw starts 2.4
(camera.js line 51). Walk mode hides this. Always-riding exposes it
on frame one: steer clamps full right, worm swerves until facing
meets camera yaw. Spawn alignment line covers it.

## Exact smallest next diff

Two commits, gate after each. Guard commit first, riding second.
Breach on Space waits for its own later commit, 8b.

### Commit 8a0: dt NaN discipline, alone

Healthy dt behaviour stays identical. Bad dt freezes cleanly.

src/main.js line 211 area:
  Old: if (dtMs > 100) dtMs = 100;
  New: if (!(dtMs > 0)) dtMs = 0;
       if (dtMs > 100) dtMs = 100;
The !(dtMs > 0) test catches NaN, negative and zero in one check.
freezeTime still feeds dt 0 on purpose.

src/character/controller.js line 120:
  Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
  New: const h = Number.isFinite(dt) && dt > 0
           ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 0;
       if (h === 0) { this.footfall = false; return; }
Current floor clamp lets NaN dt through: Math.max(NaN, x) returns
NaN. It also steps physics at h 1/240 during freeze or title wait,
creep near 0.08 m per frame at SURF_MAX. New guard closes both.
Acceleration division lines 144 to 145 only runs with h above 0.

src/core/camera.js expDamp lines 234 to 236, add first lines:
  if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(target) || !Number.isFinite(dt) || dt <= 0) return cur;
Same two lines in figure.js damp and spells/bending.js expDamp.
springDamp camera.js line 248:
  Old: const h = Math.min(dt, 1 / 45);
  New: const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 1 / 45) : 0;

### Commit 8a: always-riding plus rider lift

src/character/controller.js constructor lines 57 to 59:
  Old: this.surf = 0;  this.surfActive = false;
  New: this.surf = 1;  this.surfActive = true;
       this.rideLift = 3.45; // feet on worm back at arc 11 m
src/character/controller.js line 123:
  Old: this.surfActive = input.surf;
  New: this.surfActive = true; // worm riding is the default state
src/character/controller.js line 141, camera and spell origin lift:
  Old: this.position.y = expDamp(this.position.y, this.groundY, 26, h);
  New: const lift = Number.isFinite(this.rideLift) ? this.rideLift : 0;
       this.position.y = expDamp(this.position.y, this.groundY + lift, 26, h);

src/main.js after line 126, before figure and worm creation:
  Add: character.facing = rig.yaw;
       character.position.y += character.rideLift;
Spawn aligned, zero first-frame swerve, zero camera pop. Worm
seedSpine reads facing, so alignment lands before warmUp.

src/character/figure.js line 285:
  Old: const rootY = groundY - this.sink + this.hipY + this.bob;
  New: const lift = Number.isFinite(ch.rideLift) ? ch.rideLift : 0;
       const rootY = groundY - this.sink + this.hipY + this.bob + lift;
src/character/figure.js line 451, surf foot target:
  Old: const sy = this.terrain.heightAt(sx, sz) - this.sink;
  New: const sy = this.terrain.heightAt(sx, sz) - this.sink
           + (Number.isFinite(ch.rideLift) ? ch.rideLift : 0);

That is the whole riding diff. _walkStep stays in tree, unreachable,
as revert path and future dismount hook. Right mouse binding stays
harmless in input.js. Wake and contact keep stamping at terrain
height from XZ only, reading as the worm trench. Spell origin rises
with position.y, casting from the rider. Zero WGSL files change.
Zero new materials, zero new uniforms, warmUp list stays identical.

## NaN guards

- Spine guard already landed in worm.js and stays untouched:
  update validates controller position, facing and speed finite,
  head target finite, teleport over 400 m reseeds. _upload scans all
  1536 texture values finite, reseeds once, then hides mesh and
  warns once. History segment lengths floor at 1e-6 in _writeSpine.
  Step 8 adds zero spine writes, so guard coverage holds as is.
- rideLift is a finite constant 3.45. Every read site checks
  Number.isFinite and falls back to 0, so a future breach writer
  poisoning rideLift drops the rider to sand height for one frame
  and keeps camera, figure and view matrix finite.
- dt chain: main.js source guard, controller h guard, expDamp guard
  in three copies, springDamp guard. Lean, carve and camera roll
  keep clean state through freeze, title wait and NaN frames.
- Zero new division anywhere in 8a0 or 8a. Zero new WGSL
  identifiers, so reserved words patch, filter, pass, sample, type,
  match, move, final, common stay out by construction.

## Gate screenshots needed, Anthony Chrome, player POV

8a0 gate:
1. Load, wait 10 s before clicking, click in, ride downhill.
   Terrain, rider, worm, sky all drawn, zero black canvas.
2. Freeze toggle on 3 s, off again. Scene holds still, motion
   resumes clean, zero jump, zero black frame.
3. Look matches 7c gate shot. Console clean.

8a gate:
1. Spawn, zero keys, 3 s: rider in full surf pose on worm back,
   accelerating straight, head 11 m ahead, trench behind, zero
   spawn swerve, feet touching the back, zero body clipping.
2. Side view at speed, zoom out: feet planted on back through sway
   cycle, gap under feet stays under one boot height, sink stays
   shallow. This shot tunes rideLift 3.45, one value only.
3. Carve A then D at speed: lean, camera bank, worm body curves
   through rider XZ, horizon recovers level after release.
4. Hold S at speed: speed scrubs, rider stays mounted, release
   resumes thrust. Right mouse press and release changes nothing.
5. Wait 10 s on title before clicking, then click: rider position
   sane. Thrust runs before pointer lock in the current loop, so
   this shot decides whether a started flag gets its own commit.
6. Cast 1 and hold 2 at speed: spells leave from rider height,
   worm skin takes spell light, zero black frame, console clean.

## Risks

- Pre-click runaway, top risk. Main loop starts before click and
  thrust is unconditional, so the worm travels during title wait.
  Play area clamp keeps XZ in bounds. Gate shot 5 measures it.
  Fix shape if needed: started flag gating surfActive until first
  click, one line in controller, own commit, own gate.
- Feet float or sink: rideLift 3.45 derives from profile radius,
  spine offset and sway at arc 11. Slope shifts spine Y, since
  history Y samples terrain at the head. Gate shot 2 tunes the one
  value in 0.1 steps. Lateral sway 0.43 m can put feet near the
  back edge on a hard carve, watch shot 3.
- Camera framing: distance 6.2, pivotHeight 1.62, pivot now sits
  3.45 higher. Worm head and back may fill the lower frame. Tune
  distanceTarget later as values only, after gate shots.
- W inert surprise: W does nothing, worm never fully stops, S
  scrubs to a crawl, steep uphill can stall. This is the riding
  fantasy from original surf physics. Feel tuning waits for play.
- NaN dt regression: covered by 8a0 landing first and alone.
  Shot mode bypass hid this class before, gate uses real load,
  wait, click path every time.
- WarmUp and stock materials: zero added in Step 8. Any breach
  dust later reuses spray and wake, already warmed.

## Revert point

Revert base is the last gate-passed commit before Step 8: 7c
prepass once its gate passes, hash named in the 8a0 commit message.
Known anchors: 7a 62bbbad, 7b 4a49a5f, Step 6 5040c4a. Each commit
reverts alone. 8a revert restores surf 0 spawn, walk mode and sand
height feet exactly, since _walkStep never left the tree and
rideLift reads vanish with the diff. 8a0 revert restores prior dt
lines and keeps riding intact. Gate failure on either commit keeps
earlier green commits in place.

Top recommendation: land 8a0 guard alone, then 8a pin surf at 1
with rideLift 3.45 and spawn alignment in one commit, breach later.
