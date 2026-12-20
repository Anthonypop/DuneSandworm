# r8-053 Step 8 riding: mount the rider on the worm back

Scope: smallest next diff only. Proposal only. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-061 and r7-065 riding
notes, plus current tree line by line: src/character/controller.js,
src/core/input.js, src/core/camera.js, src/main.js,
src/character/figure.js grounding and surf feet, src/worm/worm.js,
src/worm/wormGeometry.js, src/shaders/lib/worm.wgsl.
State per PROGRESS.md round 8: Steps 4a, 5, 6 gate PASSED Dec 20
19:19 to 19:22 HKT. Step 4b scarf pushed, gate pending. Steps 7a, 7b,
7c worm beauty, shadow, prepass pushed, gates pending. Step 8 waits
for the 7c gate. Lash verdict stands: held cast, capture artefact.

## Teach-back: original mechanism

Original Snow Flow riding is the surf mode. controller.js constants
lines 27 to 35: SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG 0.42,
SURF_TURN 2.35 rad/s, SURF_GRIP 7.5. Right mouse held sets input.surf
(input.js lines 68 to 75). controller.js line 122 copies it to
surfActive, line 126 eases surf 0 to 1 at rate 2.6 in, 3.4 out.
Physics picks _surfStep past surf 0.5, else _walkStep (lines 128 to
131). Pose, contact and wake blend across the full 0 to 1 range.
_surfStep lines 190 to 243: steer equals moveX times 0.85 plus
angleDelta(facing, rig.yaw) times 1.25, clamped -1 to 1. Facing turns
at steer times SURF_TURN times h. Thrust is unconditional: SURF_THRUST
plus slopeAssist, slopeAssist equals terrain normal dot forward times
-26. S subtracts 14 and scrubs speed. W has zero role in surf.
Lateral grip bleeds sideways velocity at SURF_GRIP rate. Quadratic
drag plus hard cap SURF_MAX set top speed. Height glues to terrain:
position.y eases to groundY at rate 26 (line 138). Lean and carve
derive from lateral acceleration over h (lines 144 to 155), the only
dt division in the tree. Camera roll reads lean (camera.js lines 147
to 148), so poisoned lean blacks the canvas while DOM HUD stays live.

What changed since r7: the worm already follows. worm.js
_headTarget puts the head 11 m ahead of the controller along facing,
centre height terrain plus 1.05. History trails the head path, spine
stations resample history by arc length, undulation sways the body.
So the body already passes through the rider XZ at arc near 11 m.
Radius at arc 11 from wormGeometry.js PROFILE: between 2.45 at 6 m
and 2.30 at 12 m, so near 2.33 m. Worm top at the rider station sits
near terrain plus 1.05 plus 2.33, near terrain plus 3.38, with
undulation adding plus or minus 0.10. The rider still stands on sand
inside the tube. Step 8 is now a mount problem plus a surf pin.
Figure trap from r7 stands: figure.js line 285 rootY reads
terrain.heightAt at rider XZ and ignores controller.position.y.
Surf foot target line 451 does the same. Lifting controller Y alone
lifts the camera pivot (camera.js lines 126 to 127) and spell origin
(spellSystem.js line 148) while feet stay on sand. Root and feet
must lift in the same commit as the controller.

## Exact smallest next diff: two commits, gate after each

### 8a dt NaN guard, land first, alone

Healthy dt behaviour stays identical. Bad dt freezes clean.
src/main.js line 211 area:
  Old: if (dtMs > 100) dtMs = 100;
  New: if (!(dtMs > 0)) dtMs = 0;
       if (dtMs > 100) dtMs = 100;
The !(dtMs > 0) test catches NaN, negative and zero together.
src/character/controller.js line 120:
  Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
  New: const h = Number.isFinite(dt) && dt > 0
           ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 0;
       if (h === 0) { this.footfall = false; return; }
Current floor clamp lets NaN dt through, since Math.max(NaN, x) and
Math.min(NaN, y) both return NaN. It also steps physics at h 1/240
on dt 0 frames, creep near 0.08 m per frame at SURF_MAX. The new
form freezes the controller on dt 0 and NaN dt. Division at lines
144 to 145 runs only with h above 0.
src/core/camera.js expDamp lines 234 to 236, add first lines:
  if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(target) || !Number.isFinite(dt) || dt <= 0) return cur;
Same two lines in figure.js damp line 159. angleDamp controller.js
line 303 gets: if (!Number.isFinite(dt) || dt <= 0) return cur;
springDamp camera.js line 248:
  Old: const h = Math.min(dt, 1 / 45);
  New: const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 1 / 45) : 0;
Worm spine guard already landed in 7a: worm.js update rejects
non-finite dt and controller state, _upload scans every spine float,
reseeds once, hides the mesh and warns once on a second bad scan.
Step 8 adds zero spine writes, so that guard carries over as is.

### 8b mount plus surf pin, second commit

src/character/controller.js constructor lines 57 to 59:
  Old: this.surf = 0;  this.surfActive = false;
  New: this.surf = 1;  this.surfActive = true;
       this.rideLift = 3.40; // feet height above sand, on the worm back
src/character/controller.js line 122:
  Old: this.surfActive = input.surf;
  New: this.surfActive = true; // worm riding is the default state
src/character/controller.js line 138:
  Old: this.position.y = expDamp(this.position.y, this.groundY, 26, h);
  New: this.position.y = expDamp(
           this.position.y, this.groundY + this.rideLift, 26, h);
src/main.js after line 126 (character.position.y set):
  Add: character.facing = rig.yaw; // spawn aligned, zero first-frame swerve
Facing starts 0, camera yaw starts 2.4 (camera.js line 51). Surf
steer would clamp full right on frame one and swerve the worm.
Setting facing before figure and worm construction also seeds the
spine along camera view.
src/character/figure.js line 285:
  Old: const rootY = groundY - this.sink + this.hipY + this.bob;
  New: const lift = Number.isFinite(ch.rideLift) ? ch.rideLift : 0;
       const rootY = groundY - this.sink + this.hipY + this.bob + lift;
src/character/figure.js line 451:
  Old: const sy = this.terrain.heightAt(sx, sz) - this.sink;
  New: const sy = this.terrain.heightAt(sx, sz) - this.sink
           + (Number.isFinite(ch.rideLift) ? ch.rideLift : 0);
Lift maths: feet land near terrain plus 3.40 minus surf sink 0.10,
so terrain plus 3.30, against worm top near terrain plus 3.38.
Feet embed near 0.08 into the back, planted read, undulation moves
the top plus or minus 0.10 around them. One value tunes contact
after the gate shot. Sensible range 3.30 to 3.50. Arm surf targets
derive from shoulder height, cloth and fur read bones, so all follow
free. Wake and contact keep reading XZ and terrain, so trench and
groove stay on sand under the worm. Spell origin rises with
controller Y, casting from the back. Constants stay frozen. _walkStep
stays in tree, unreachable, as revert path. Right mouse binding stays
harmless in input.js. Hint text stays for this gate; copy gets its
own UI commit. Breach on Space stays a later commit, 8c, reusing
rideLift plus an airborne arc field, per r7-061 shape.

## NaN guards summary

Source guard in main.js, division guard in controller.js, damp guards
in camera.js and figure.js, finite check on rideLift at both figure
read sites, worm spine scan from 7a untouched. Zero new division.
Zero new WGSL, zero new uniforms, zero new materials, warmUp list in
main.js lines 170 to 203 stays byte-identical.

## Gate screenshots needed, Anthony Chrome, player POV

8a: load, wait 10 s, click in, ride downhill, carve A then D.
Terrain, rider, worm, trail drawn, horizon recovers level, zero
black frame, console clean. Freeze toggle on 3 s, off again: scene
holds, motion resumes, zero jump.
8b shot 1, spawn, zero keys, 3 s: rider in full surf pose standing
on the worm back, feet touching hide, head 11 m ahead, body trailing
behind, straight launch, wake groove forming once speed passes 1.6.
Shot 2, carve A then D at speed: lean and camera bank visible, feet
stay planted on the back through the turn, groove curves on sand.
Shot 3, hold S: speed scrubs, rider stays mounted. Shot 4, side view
via mouse look at speed: feet contact line readable, embed near
0.08, zero float, zero shin-deep sink. Shot 5, 10 s idle wait before
click: rider position sane, scene live. Any black frame fails the
gate. Build success counts for zero.

## Risks

- Runaway before click: thrust starts at load, loop runs before
  pointer lock. Rider travels during any wait. Play area clamp
  (main.js line 223) bounds XZ. Gate shot 5 decides whether a
  started flag gates thrust in its own commit.
- Slope mismatch: spine centre height comes from history, sampled at
  the head 11 m ahead. Climbing a face, centre at the rider sits
  higher than terrain plus 1.05 and feet embed deeper. Dropping over
  a crest, feet can float. Gate shots on a face and a crest measure
  it. Fix shape if needed: rideLift reads worm station height at
  arc 11, own commit, spine guard rules still apply.
- Camera arm: pivot rises 3.40 with controller Y. Ground lift in
  camera.js lines 182 to 199 may push the arm higher over crests.
  Watch shot 2 and shot 4 framing before tuning any camera number.
- Wake ribbon height: surfWake reads character state and terrain.
  Ribbon may clip through the worm body. Gate shot decides; a wake
  lift is a separate values commit.
- Reserved WGSL words stay banned as identifiers: patch, filter,
  pass, sample, type, match, move, final, common. Step 8 touches
  zero WGSL files. rideLift is a JS name only.
- Stock materials: zero added. Custom WGSL rule stands.

## Revert point

Revert base is the last gate-passed green before Step 8: Step 7c
commit once its gate passes, with Steps 4a c0f3038, 5 eb53fd1, 6
5040c4a, 4b eda2679, 7a 62bbbad, 7b 4a49a5f behind it per
PROGRESS.md. 8a reverts alone, restoring prior dt lines. 8b reverts
alone: surf 0, surfActive false, input.surf line, groundY target,
figure lines without lift, facing line removed. Walk mode returns
exact, since _walkStep never left the tree. Earlier greens stay.

Top recommendation: land 8a guard first, then 8b mount with
rideLift 3.40, and judge feet contact from the side-view gate shot
before touching any other number.
