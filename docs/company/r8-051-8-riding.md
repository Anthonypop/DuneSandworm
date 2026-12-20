# r8-051 Step 8 riding

Scope: proposal only. Zero source files edited by this note.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-061-8-riding.md,
r7-065-8-riding.md, src/character/controller.js full, src/core/input.js
full, src/worm/worm.js full, src/main.js spawn and frame loop lines,
src/core/camera.js expDamp and springDamp, figure.js grounding lines.

State now: Steps 4a, 5, 6 gate PASSED Dec 20 19:19 to 19:22 HKT.
Step 4b scarf commit eda2679 pushed, gate pending. Worm 7a commit
62bbbad and 7b commit 4a49a5f pushed, 7c prepass pushing. Step 8 waits
for 4b and 7a to 7c gates. Order inside Step 8: 8a dt guard, 8b worm
spine follows rider, 8c pin riding plus rider lift. Breach waits as 8d.

## Teach-back: original mechanism

Controller constants stay frozen: SURF_MAX 19.5, SURF_THRUST 11.0,
SURF_DRAG 0.42, SURF_TURN 2.35, SURF_GRIP 7.5, slope scale 26,
S scrub 14. update(dt, rig) eases surf toward surfActive at rate 2.6
in and 3.4 out. Physics picks _surfStep when surf passes 0.5, else
_walkStep. _surfStep steers from moveX times 0.85 plus angleDelta
(facing, rig.yaw) times 1.25, clamped -1 to 1. Thrust runs every surf
frame with zero key input. W has zero role in surf. S subtracts 14.
Grip bleeds lateral velocity. Drag plus hard cap set top speed.
XZ integrates, heightAt and normalAt sample the new spot, position.y
eases to groundY at rate 26. Speed, speed01, acceleration, lean,
carve and streak01 derive after. Acceleration divides velocity delta
by h. Lean feeds camera roll. One NaN there poisons the view matrix
and the canvas goes black while DOM HUD stays live. Root cause 1 in
SNOWFLOW_NOTES.md. Gait stepping needs surf at or under 0.5, so pinned
surf kills footprints by design. Wake and contact trail carry motion.

Input: surf is right mouse held in input.js, cleared on pointer lock
loss and blur. Space has zero binding. Spell keys 1 to 5 use an edge
flag cleared in endFrame. Breach later copies that edge shape.

Consumers read the surf field: figure pose, snowContact trail,
surfWake groove, overlay readout. Keeping the name surf and pinning
the value at 1 keeps every consumer working with zero edits there.

Figure trap: figure.js rootY comes from terrain.heightAt at rider XZ,
minus sink, plus hipY and bob. Figure ignores controller.position.y.
Surf foot target sy also samples heightAt. Lifting controller Y alone
lifts the camera pivot and leaves feet on sand. Rider lift must land
in figure.js in the same commit as any Y lift.

Spawn trap: controller facing starts 0, camera yaw starts 2.4 rad.
Walk mode hides the gap. Pinned surf exposes full steer on frame one.
Align facing to rig.yaw at spawn in the pin commit.

Parked worm now: worm.js seedSpine puts the head 20 m ahead and 7 m
to the side of the controller, body trailing 63 m behind facing,
96 stations, centre y equals heightAt plus radius times 0.42, seed
radius 2.6 times (1 minus t times 0.75). update validates dt and
controller fields, reseeds past a 400 m teleport, scans the texture
data for finite values before upload, hides the mesh after a failed
reseed. The spine stays parked while the rider moves. Riding needs
the spine to follow the rider path, wake style, before pinning surf.
Pinning surf first sends the rider away from a parked worm.

## Exact smallest next diff: 8a dt guard, alone

Healthy dt behaviour stays byte-identical. Bad dt freezes cleanly.

1. src/main.js frame loop, dtMs cap line:
   Old: if (dtMs > 100) dtMs = 100;
   New: if (!(dtMs > 0)) dtMs = 0;
        if (dtMs > 100) dtMs = 100;
   The !(dtMs > 0) test catches NaN, negative and zero in one line.
   freezeTime still feeds dt 0 on purpose.

2. src/character/controller.js update, h line:
   Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
   New: const h = Number.isFinite(dt) && dt > 0
            ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 0;
        if (h === 0) { this.footfall = false; return; }
   Current floor turns dt 0 into a 1/240 step, so title and freeze
   frames creep the rider forward. NaN dt passes Math.max and
   Math.min unchanged and reaches the acceleration division. The new
   form freezes both cases. Division only runs with h above 0.

3. src/core/camera.js expDamp, add two first lines:
   if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
   if (!Number.isFinite(target) || !Number.isFinite(dt) || dt <= 0) return cur;
   Same two lines in the figure.js damp copy and the spells
   bending.js expDamp copy. One helper shape everywhere.

4. src/core/camera.js springDamp h line:
   Old: const h = Math.min(dt, 1 / 45);
   New: const h = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 1 / 45) : 0;
   controller.js angleDamp gets one first line:
   if (!Number.isFinite(dt) || dt <= 0) return cur;

Zero materials, zero uniforms, zero WGSL in 8a. warmUp list in
main.js stays untouched.

## Then 8b: worm spine follows rider, worm.js only

Head anchor: controller position plus facing forward times 10 m,
lateral offset 0. Rider spot sits near arc 10 m behind the mouth.
History: ring of past head points, one point per 0.65 m travelled
(63 m over 96 stations). Each valid frame, push points while head
travel since the last point passes 0.65 m, then resample 96 stations
along the history by arc length. Station y keeps the seed formula:
heightAt(x, z) plus radius times 0.42, radius 2.6 times
(1 minus t times 0.75). Right vector comes from segment tangent
cross up, up stays 0,1,0 for this slice. Mouth, teeth, shadow and
prepass already read the same texture, so they follow free.
Walk and right-mouse surf stay live during 8b. The worm trailing a
walking rider reads odd in the gate shot and proves the follow math
in isolation. That proof is the point of the slice.

Spine NaN guard, mandatory, extends the landed worm.js guard:
- Bad dt: skip history writes, call sync only. Landed code does this.
- Validate controller position, facing and speed finite before any
  history write. Landed code computes valid; 8b must gate writes on it.
- Validate head anchor finite before push. Skip the frame on failure.
- heightAt result finite check per station, fallback to previous
  station y, then controller position.y, then 0. Seed code has this
  shape; resample code copies it.
- Segment length guard: length finite and above 0.0001 before any
  divide. Short segment reuses the previous right vector, seed right
  (fz, 0, -fx) at station 0.
- Teleport guard stays: head jump past 400 m reseeds. Add the same
  reseed when history holds fewer than 2 finite points.
- _scanFinite before every upload stays. Failed rescan hides the
  mesh and warns once. Landed code does this.
- Zero division by dt anywhere in the follow math. Distance drives
  history spacing, so freeze frames add zero points.

## Then 8c: pin riding plus rider lift

1. src/character/controller.js constructor: surf 0 becomes 1,
   surfActive false becomes true. Add this.rideLift = 0.
2. Same file, update: this.surfActive = input.surf becomes
   this.surfActive = true, with a short comment.
3. src/main.js after character.position.y set at spawn: add
   character.facing = rig.yaw. Rig is created at main.js line 100,
   before the controller at line 128, so the line is safe there.
4. Controller grounding line: position.y eases to
   groundY plus rideLift at rate 26. rideLift eases 0 to 3.1 at
   rate 2.6 through expDamp in the same commit, so spawn rises onto
   the back over about a second. Maths: at arc 10 m, t is 0.159,
   seed radius is 2.29 m, centre offset is 0.96 m, top of back sits
   near 3.25 m over ground. Feet at 3.1 m sink 0.15 m into the back
   and read planted. Tune one number after the gate shot.
5. src/character/figure.js rootY line: add plus ch.rideLift.
   Surf foot target sy line: add plus ch.rideLift. Same commit,
   always. Cloth and scarf read bones and follow free.
6. Hint text in index.html gets riding words in this commit, text
   only, boot DOM ids preserved.

_walkStep stays in the tree, unreachable, as the revert path.
Right mouse binding stays harmless. Constants stay frozen.
Breach on Space waits for 8d with vy, airborne, landed fields and
the input edge flag shape from r7-061 and r7-065.

## NaN guards summary

Source guard in main.js, division guard in controller.js, damp
guards in three helper copies, springDamp and angleDamp guards,
spine guards in worm.js as listed in 8b. Scalar.Clamp passes NaN
through, so lean and carve rely on the h guard plus expDamp guard.
Shot mode bypass hid this bug class before. Gate shots use the real
load, wait, click path.

## Gate screenshots needed, Anthony Chrome, player POV

8a: load, wait 10 s, click in, ride downhill with right mouse held.
Terrain, rider, trail, sky drawn, zero black canvas. Freeze toggle
on 3 s, off again: scene holds, motion resumes, rider position
unchanged across freeze, zero jump. Carve A then D, horizon recovers
level after release. Console clean.

8b: spawn shot with worm head ahead on the facing line, body behind
rider. Walk a curve 10 s, shot shows body bending along the walked
path, shadow and mouth tracking, zero stretched or vanished segments.
Right-mouse surf carve shot, body swings wide behind the carve.
Zero black frames, console clean.

8c: spawn, zero keys, 3 s: rider rises onto the back, full surf
pose, worm accelerating straight, zero spawn swerve, wake groove
behind. Carve A then D at speed: lean, camera bank, body curve,
feet planted on the back. Hold S: speed scrubs, pose holds.
Right mouse press and release changes nothing. Five minutes mixed
riding, zero black frames, console clean.

Build success and HUD state count for zero. Screenshot decides.

## Risks

- NaN dt remains the top risk until 8a lands. Pinned surf makes
  every frame a thrust frame, so a poisoned lean shows faster.
- Rider split from worm: figure lift and controller lift ship in
  one commit. Splitting them guarantees a floating camera over a
  grounded rider.
- Spine history at spawn: history seeds along minus facing, head
  10 m ahead. First seconds of thrust pull stations through the seed
  curve. Gate shot 8b watches for a kink at the rider station.
- Camera ground lift may fight the 3.1 m rideLift near crests.
  Watch landing and crest frames in the 8c gate. Tune after shots.
- Wake groove stamps under the worm body at full surf. Reading
  decides in the 8c gate. Contact pause in air waits for breach.
- Reserved WGSL words stay banned as identifiers: patch, filter,
  pass, sample, type, match, move, final, common. Step 8 adds zero
  shader identifiers. rideLift and breachPressed are JS names.
- warmUp: Step 8 adds zero materials. Any breach dust later reuses
  spray and wake, already warmed. A new material without whenReady
  repeats root cause 3 in SNOWFLOW_NOTES.md.
- Spawn runaway: thrust starts at load, before pointer lock. Play
  area clamp holds XZ inside bounds. The 10 s wait shot in 8a and
  the zero-key shot in 8c decide whether a started flag must gate
  thrust in its own commit.

## Revert point

Last named gate-passed green: Steps 4a, 5, 6, gate PASSED Dec 20
19:19 to 19:22 HKT. Pushed after that: 4b eda2679, 7a 62bbbad,
7b 4a49a5f, 7c pushing, gates pending. Step 8 revert base is the
last gate-passed commit once 4b and 7a to 7c pass, hash named in
the 8a commit message. Each sub-step 8a, 8b, 8c gets its own
commit, push and screenshot gate. A gate failure reverts that one
commit and keeps earlier green sub-steps. 8c revert restores surf 0
spawn and walk mode exactly. rideLift defaults 0, so grounded pose
returns exact.
