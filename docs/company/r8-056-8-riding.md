# r8-056 Step 8 riding

Scope: riding only. Proposal only. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-061, r7-065, r7-070,
src/character/controller.js, src/core/input.js, src/core/camera.js,
src/main.js, src/worm/worm.js, src/character/figure.js lines 220 to 480.
State per PROGRESS.md: Steps 4a, 5, 6 gate PASSED Dec 20 19:19 to 19:22 HKT.
Step 4b commit eda2679 gate pending. Steps 7a 62bbbad, 7b 4a49a5f,
7c 71655e6 pushed, gates pending. Step 8 worm follow pushing, gate pending.

## Teach-back: original mechanism

Original Snow Flow surf already carries the ride feel.
Right mouse held sets input.surf in src/core/input.js.
Pointer lock loss and blur clear it. Space has zero binding.
Controller copies input.surf into surfActive each frame.
surf eases 0 to 1 at rate 2.6 in, 3.4 out, through expDamp.
surf above 0.5 runs _surfStep. Below that, _walkStep runs.
Pose, wake, contact and streaks blend across the full surf range.
Keeping the name surf pinned at 1 keeps every reader working.

_surfStep values stay frozen: SURF_MAX 19.5, SURF_THRUST 11.0,
SURF_DRAG 0.42, SURF_TURN 2.35 rad/s, SURF_GRIP 7.5.
Steer equals moveX times 0.85 plus angleDelta(facing, rig.yaw) times 1.25,
clamped -1 to 1. A/D steer. Mouse yaw lead steers too.
Thrust runs every surf frame along facing, zero key needed.
Slope assist equals terrain normal dot forward times -26.
Downhill gains speed. Uphill scrubs speed. S subtracts 14 and brakes.
W adds zero thrust in surf. Lateral grip bleeds sideways velocity.
Quadratic drag plus hard cap 19.5 set top speed.
Hard carve at speed adds camera trauma as a rate.

Grounding glues rider to sand. XZ integrates first.
heightAt and normalAt sample the new spot.
position.y eases to groundY at rate 26. Airborne state does not exist.
Figure rootY in figure.js reads heightAt at rider XZ, minus sink,
plus hipY and bob. Figure ignores controller.position.y.
Surf foot targets also read heightAt. Any later lift must wire
figure root and feet in the same commit as the lift physics.

Current Step 8 worm follow in src/worm/worm.js:
head target sits 11 m ahead of rider along facing,
y equals terrain height plus 1.05. Head path history holds newest first.
A new history point lands after 0.45 m of head travel, cap 220 points.
_writeSpine resamples history by arc length across 96 stations.
Lateral sway sine amplitude 0.55 grows in over 14 m of arc.
Vertical sine amplitude 0.16 grows in over 18 m.
Mouth eases toward 0.25 plus speed01 times 0.75 at rate 3.
Rider still walks on load today. surf starts 0, surfActive starts false.
Worm follows a walking rider until right mouse starts surf.
That gap is the riding slice still owed.

Spawn trap: controller facing starts 0. Camera yaw starts 2.4 rad.
Walk mode hides the gap. Always riding exposes it on frame one.
Steer clamps hard and the worm swerves until facing meets camera yaw.

## Exact smallest next diff

Land in two commits, gate after each. Guard first, pin second.

### Commit A: dt NaN guard, alone

src/main.js, frame loop dt lines. Old:
  if (dtMs > 100) dtMs = 100;
New:
  if (!(dtMs > 0)) dtMs = 0;
  if (dtMs > 100) dtMs = 100;
The !(dtMs > 0) test catches NaN, negative and zero in one test.
freezeTime still feeds dt 0 on purpose.

src/character/controller.js update(dt, rig), h line. Old:
  const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
New:
  if (!Number.isFinite(dt) || dt <= 0) { this.footfall = false; return; }
  const h = Math.min(dt, 1 / 30);
Healthy dt behaviour stays identical. Dead clock freezes rider clean.
Acceleration division below only runs with h above 0.
footfall clears, so freeze never restamps a stale print.

src/core/camera.js expDamp, add guard lines at top:
  if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(target) || !Number.isFinite(dt) || dt <= 0) return cur;
Same shape fits figure.js damp and spells/bending.js expDamp later.
Keep this commit to main.js, controller.js, camera.js.

### Commit B: always riding pin, three values plus spawn align

src/character/controller.js constructor:
  this.surf = 0;        becomes  this.surf = 1;
  this.surfActive = false;  becomes  this.surfActive = true;
src/character/controller.js update:
  this.surfActive = input.surf;
  becomes
  this.surfActive = true; // worm riding is the default state
src/main.js after character.position.y set:
  character.facing = rig.yaw; // spawn aligned, zero first frame swerve

Whole diff ends there. Constants frozen. _walkStep stays in tree asleep.
Right mouse binding stays harmless in input.js.
Controls after pin: mouse and A/D steer, S brakes, W inert,
right mouse inert. Hint copy gets a later UI commit.
Breach on Space waits for its own commit after this gate passes.
Rider mount lift onto worm back also waits. One system at a time.

## NaN guards

- dt: Commit A guards source, division site and expDamp.
  Current h floor passes NaN straight through, since Math.max(NaN, x)
  returns NaN. Lean, carve and camera roll then poison forever.
  SNOWFLOW_NOTES.md root cause 1 gives the full chain.
- Spine: worm.js already guards well. Keep every guard as is.
  update checks dt finite and above 0, clamps simDt 0.0001 to 0.1.
  valid check covers position x, y, z, facing and speed finite.
  Head target finite check runs before history writes.
  History jump past 400 m reseeds spine and syncs.
  _writeSpine floors segment length at 1e-6 before division.
  _scanFinite scans full texture data before upload.
  Bad value triggers reseed, second scan, then mesh hides with one warn.
- New fields in later breach work must default 0 or false,
  multiply by guarded h, and add zero new division.
- Zero WGSL change in Commit A or B. Reserved words patch, filter,
  pass, sample, type, match, move, final, common stay banned.
- Zero new material, zero new uniform. warmUp list stays unchanged.
  Worm warmUp already runs in main.js before spells warmUp.

## Gate screenshot needed

Anthony Chrome, player POV. Build success counts for zero.
Commit A gate:
1. Load, wait 10 s, click in. Dunes, rider, worm, sky drawn.
   Zero black canvas. Horizon level.
2. Freeze on 3 s, freeze off. Rider and worm hold still,
   motion resumes clean, zero jump, zero black frame.
Commit B gate:
3. Fresh load, wait 10 s before click, then click.
   Shot judges runaway travel before pointer lock.
4. Zero keys, zero mouse buttons, 3 s. Surf pose from frame one,
   speed building, wake trench behind, worm head ahead,
   straight launch, zero spawn swerve, zero footprints.
5. Carve A then D at speed. Lean, camera bank, curved trench,
   worm body bending through the turn, horizon level after release.
6. Hold S at speed. Speed scrubs. Release S, thrust rebuilds.
   Press and release right mouse. Zero change.
7. Console clean in every shot. Overlay surf readout 1.00.

## Risks

- Runaway before click: thrust starts at load under the pin.
  Play area clamp holds XZ inside bounds. Gate shot 3 decides.
  Fix shape, own commit: started flag feeds dt 0 until first lock,
  safe after Commit A.
- Rider inside worm body: head sits 11 m ahead, spine trails through
  rider ground spot, rider feet read sand height.
  Body radius near rider may swallow legs or torso in frame.
  Gate shot 4 decides. Mount lift is the later fix, wired with
  figure root and surf feet together.
- Camera framing: distance 6.2, shoulder 0.85, worm length 63 m.
  Body may fill frame and hide rider at carve angles.
  Tune distance later, one value, own gate.
- W inert surprise: players expect W thrust. Hint copy later
  should teach steer plus S brake in plain words.
- S brake downhill: thrust 11 plus slope assist minus 14 can stay
  positive downhill. S slows, full stop may fail on steep faces.
  Original surf behaviour, frozen for this gate.
- Speed feel: cap 19.5 from spawn may feel fast beside a 63 m worm.
  Tuning waits for gate shots, values only, own commit.

## Revert point

Step 8 worm follow gate comes first. Failure there reverts that slice
back to Step 7c commit 71655e6, keeping 7a and 7b in place.
Commit A and Commit B each revert alone.
Commit B revert restores surf 0, surfActive false, input.surf line,
and removes spawn align. Walk mode returns exact, _walkStep intact.
Keep Commit A even if Commit B reverts. Guard stands alone.
Last gate passed green stays Steps 4a, 5, 6, Dec 20 19:19 to 19:22 HKT.

Top recommendation: land Commit A guard alone, gate it, then the
three value surf pin with spawn facing align, gate that, breach after.
