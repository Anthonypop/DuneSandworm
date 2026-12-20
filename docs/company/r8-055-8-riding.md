# r8-055 Step 8 riding

Scope: smallest Step 8 diff after worm slices 7a, 7b, 7c. Proposal only.
Zero source files edited by this note.

Sources read line by line: SNOWFLOW_NOTES.md, PROGRESS.md, r7-061 and
r7-065 riding notes, src/character/controller.js (307 lines),
src/core/input.js, src/main.js, src/worm/worm.js,
src/worm/wormGeometry.js lines 1 to 60, src/character/figure.js
lines 220 to 470, plus surf consumer grep across figure, snowContact,
surfWake, camera.

State now: Steps 4a, 5, 6 gate PASSED Dec 20 19:19 to 19:22 HKT.
Step 4b scarf commit eda2679 pushed, gate pending. Step 7a worm beauty
62bbbad, 7b shadow 4a49a5f, 7c prepass pushing per PROGRESS.md.
Step 8 starts after the 7c gate passes. Lash verdict already logged:
held cast, capture artefact, zero code change. This note leaves it alone.

## Teach-back: original mechanism

Surf physics already is the ride. controller.js constants lines 27 to 35:
SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG 0.42, SURF_TURN 2.35,
SURF_GRIP 7.5. All stay frozen in Step 8.

update(dt, rig) lines 116 to 159:
- Line 120: h = min(max(dt, 1/240), 1/30). The dt 0 guard from commit
  4ebf2bc. NaN dt still passes through, since Math.max(NaN, x) is NaN.
- Line 123: surfActive = input.surf, the right mouse held flag from
  input.js lines 70 to 74, cleared on pointer lock loss and blur.
- Line 126: surf eases toward 1 at rate 2.6, toward 0 at rate 3.4.
- Lines 128 to 129: _surfStep runs when surf passes 0.5, else _walkStep.
- Lines 132 to 138: XZ integrates velocity times h, heightAt and
  normalAt sample the new spot, position.y eases to groundY at rate 26.
  The rider glues to terrain height. velocity.y stays 0 for life.
- Lines 144 to 155: acceleration is velocity delta over h, the one dt
  division in the tree. Lean and carve derive from lateral acceleration.
  streak01 scales with surf and speed past 7.
- _gait lines 249 to 266: stepping needs surf at or under 0.5. Surf at 1
  keeps stepping false, footfall false, footprints off. Trail comes from
  snowContact surf branch and surfWake.

_surfStep lines 190 to 243:
- Steer = clamp(moveX times 0.85 plus angleDelta(facing, rig.yaw) times
  1.25, -1, 1). A/D and mouse yaw both steer. Facing turns at steer
  times SURF_TURN times h. This already reads as hook steering.
- Thrust = SURF_THRUST plus slopeAssist, slopeAssist from terrain normal
  dot forward times -26. S key subtracts 14 and scrubs speed. W has zero
  role. Thrust runs every surf frame with zero key input. Surf pinned at
  1 gives auto ride from spawn, brake on S, cap at SURF_MAX lines 238
  to 242, lateral grip lines 225 to 231 giving drift on hard carve.

Surf consumers, grep verified: figure.js lines 236, 365, 518 pose crouch,
roll, sink, feet, arms from surf. snowContact.js lines 77 to 78 stamps
surf trail above 0.02, walk prints below 0.98. surfWake.js line 281
needs surf above 0.06 and speed above 1.6. Keeping the field name surf
pinned at 1 keeps every consumer working with zero edits there.

Worm side, worm.js current tree: _headTarget puts the head 11 m ahead
of the rider along facing, y = terrain height there plus 1.05. History
of head points builds the spine, newest first, resampled over 96
stations and WORM_LENGTH 63 m. Radius profile wormGeometry.js lines 9
to 13: 2.45 m at arc 6, 2.30 m at arc 12, so near 2.32 m at arc 11,
the station under the rider. Spine y there is near ground plus 1.05,
so worm back top sits near ground plus 3.37 m. Rider feet today sit at
ground. Riding therefore needs two things only: surf pinned at 1, and
rider lifted near 3.2 m so feet meet the worm back.

Figure grounding trap, figure.js line 285: rootY = groundY minus sink
plus hipY plus bob, from terrain.heightAt at rider XZ. Figure ignores
controller.position.y. Surf foot target line 451: sy = heightAt minus
sink. Lifting controller Y alone lifts the camera pivot, camera.js
lines 125 to 127 read targetPos, and feet stay in the sand. The lift
must land in controller, figure root, and surf foot target in one commit.

Wake and contact stay on the ground by design: surfWake.js line 327 and
snowContact stamp at terrain height and rider XZ. At surf 1 they draw
the worm trench under the body. Zero edits there. Cloth floor clamp
cloth.js line 580 pushes cloth above ground plus 0.012 only, lifted
anchors clear it. Zero cloth edits.

## Smallest next diff: Step 8a pin plus perch, two files

File 1: src/character/controller.js, four small edits.
1. Constructor near line 57: this.surf = 1; this.surfActive = true;
   Add this.rideY = 3.2; with a comment: perch height, spine offset
   1.05 plus radius 2.32 at arc 11, minus 0.17 foot sink allowance.
2. Line 123: this.surfActive = true; Right mouse becomes harmless.
   input.js stays untouched, revert stays one line.
3. Line 120 guard, same commit: if (!Number.isFinite(dt) || dt <= 0)
   return; placed before h is computed. Title, freeze, and NaN frames
   skip physics whole. This kills the 1/240 creep and the NaN path in
   one line. main.js freezeTime dt 0 then truly freezes the rider.
4. Line 138: position.y eases to groundY plus rideY at rate 26, with
   rideY read through a finite check: const lift = Number.isFinite(
   this.rideY) ? this.rideY : 0;

File 2: src/character/figure.js, two edits, same lift value read from ch.
5. Line 285: rootY adds lift, lift = Number.isFinite(ch.rideY) ?
   ch.rideY : 0, computed once near line 283.
6. Line 451: sy = heightAt(sx, sz) minus sink plus lift, lift read the
   same way inside _updateFeet.

Zero new materials, zero new uniforms, zero shader edits, zero warmUp
change. Hint text in index.html line 178 still says wasd to move. Wording
fix rides a later UI step with the hold 2 lash wording, one commit there.

Step 8b, separate commit after 8a gate: started gate in main.js so the
auto ride waits for first pointer lock, plus breach on Space. Breach
needs velocity.y physics at controller lines 132 to 138 and figure lift
from airborne height. Keep it out of 8a. One system at a time.

## NaN guards

- dt: finite and positive check before any damp or division, edit 3.
  SNOWFLOW_NOTES.md dt rule holds: never feed dt 0 into damp or division.
- rideY: finite check at both read sites, fallback 0 puts the rider back
  on sand, scene stays alive.
- Spine: worm.js already guards. update rejects non-finite dt and
  non-finite rider position, facing, speed. _scanFinite checks all
  96 by 4 by 4 texels before upload, reseeds once, hides mesh and warns
  once on repeat failure. _writeSpine floors segment length at 1e-6.
  Step 8 adds zero spine writes, guard stays as proven in 7a to 7c.
- Camera roll: lean and carve derive from acceleration over h. h now
  only exists for finite positive dt, so the black scene path from
  SNOWFLOW_NOTES.md root cause 1 stays closed.

## Gate screenshot needed, Anthony Chrome, player POV

1. Load, click in fast, zero keys for 3 s: rider standing on worm back,
   feet on the body, head and mouth ahead, speed building, trench
   trailing under the worm, zero footprints, zero black canvas.
2. Hold A then D at speed: lean, camera bank, worm body curves behind,
   rider stays planted on the back through the carve.
3. Hold S: speed scrubs. Release: speed builds back toward cap.
4. Side view by mouse orbit: feet contact the back, gap or sink under
   roughly 0.2 m. This shot judges rideY 3.2. Tune in 0.1 steps only.
5. Freeze time on 3 s in overlay, then off: rider holds still, resumes
   clean, zero jump, horizon level.
6. Console clean, overlay surf readout 1.00, speed readout sane.

## Risks

- Runaway before click: main.js run loop starts before pointer lock,
  thrust runs from load. Rider may be far from spawn at click, worm
  history stretched behind. Gate shot 1 clicks fast. Real fix is the 8b
  started gate. Watch item, logged, zero scope creep into 8a.
- Perch height on slopes: spine y at the rider station came from terrain
  11 m ahead moments earlier. On a steep face feet may float or sink a
  few tenths. Shot 4 judges it. Fix path is reading spine y at arc 11
  from worm history, later commit, only if the shot shows it.
- Camera near plane and worm head: pivot lifts 3.2 m with the rider,
  head sits 11 m ahead and lower. Framing should improve. Shot 1 judges.
- Spells cast from lifted figure: aim and origin rise 3.2 m. Surge, Blow,
  Shards, Devil read from figure bones, should track. One cast in gate
  if time allows, else Step 9 loop check covers it.
- Walk code unreachable: _walkStep, gait, footprints stay in file as the
  revert path. Dead code cost accepted for this step.

## Revert point

Last green commit before Step 8: the Step 7c prepass commit once its
gate passes, hash recorded by CEO at push. 8a lands as its own commit
and push. Gate failure reverts 8a only, back to parked worm plus surf
on right mouse. The dt guard line can stay even in a revert, it stands
alone and closes a proven black scene path.

Top recommendation: ship 8a exactly as above, two files, surf pinned at
1, rideY 3.2 in controller plus figure root plus surf feet, dt finite
guard in the same commit, then judge perch height from the side shot.
