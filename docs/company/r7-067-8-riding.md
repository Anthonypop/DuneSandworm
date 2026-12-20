# r7-067 Step 8 riding mechanics: screenshot gate design

Role: screenshot gate designer. Scope: design note only, zero source edits.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, current
src/character/controller.js in full, src/core/input.js in full, src/main.js
spawn and loop lines, camera yaw and roll lines, r6-f-06, r5-11-movement,
r4-24-riding, r5x-e01-riding-controls, r5x-c04-breach.

Gate state entering Step 8: Step 2b palette trim plus Step 3 UI reskin
PASSED in Anthony Chrome Dec 20 19:01 HKT. Sand dunes, golden ridges, hooded
character, deep footprint track, zero black scene. Step 4a stillsuit palette
and Step 5 wake recolour are pushing with gates pending. Step 8 work queues
behind those gates, one system per commit, one screenshot gate per commit.

## Teach-back: original surf code, current tree

Controller, src/character/controller.js:

- Constants lines 32 to 36: SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG 0.42,
  SURF_TURN 2.35 rad/s, SURF_GRIP 7.5. Walk constants sit above them.
- State: position, velocity (XZ in practice, velocity.y unwritten), facing,
  speed, speed01 against SURF_MAX, surf blend 0 to 1, surfActive raw flag,
  lean and carve signed right-positive, streak01, gait fields, groundY,
  groundNormal.
- update(dt, rig) line 114. Current h line clamps dt into [1/240, 1/30].
  That floor arrived with NaN guard commit 4ebf2bc. Consequences below.
- Line 121 eases surf toward 1 at rate 2.6 while RMB held, toward 0 at rate
  3.4 on release. Line 126 switches physics hard at surf above 0.5. Pose,
  contact and wake blend across the full range. Physics switches once.
- _surfStep order is the feel: steer, trauma, slope, thrust, grip, drag,
  cap. Steer equals clamp(moveX times 0.85 plus angleDelta(facing, rig.yaw)
  times 1.25, -1, 1). Facing rotates before thrust, so thrust pushes along
  the fresh heading. Camera yaw lead of 0.8 rad saturates steer alone.
- Thrust equals 11.0 plus slopeAssist, minus 14 while S held. W and Shift do
  nothing in surf today. Thrust runs at standstill, so surf self-starts.
  That self-start becomes the always-riding engine.
- Lateral grip deletes min(1, 7.5 times h) of sideways velocity each frame,
  12.5 percent at 60 fps. Deleted sideways velocity rotates the velocity
  vector toward facing. Surviving sideways velocity reads as drift.
- Drag deceleration equals 0.42 times s squared times 0.02 plus 0.9. Flat
  terminal speed from thrust and drag alone is about 34.7 m/s. The hard cap
  rescale to 19.5 is the real top speed limiter on flat and downhill ground.
- Y glues to terrain. Position integrates XZ, groundY samples heightAt,
  position.y eases toward groundY at rate 26. Zero airborne state exists.
  Zero Space handling exists anywhere in input or controller.
- Bookkeeping derives speed, speed01, acceleration as velocity delta over
  h, leanWant as clamp(latAcc over 26) times (0.35 plus 0.65 surf), lean
  damped at rate 6.5, carve at rate 9, streak01 from surf and speed.
  Camera roll reads lean. Wake shaping reads carve. Figure pose reads surf,
  lean and speed01. Public field names stay frozen through Step 8.
- _gait sets stepping false while surf above 0.5 or speed above 6.48 m/s.
  Footfall stays false in surf. Always-riding inherits that suppression.

Input, src/core/input.js: RMB held sets input.surf, pointer lock loss and
blur clear it. A/D feed moveX, W/S feed moveZ, unit disc normalisation
dilutes diagonals. pollInput runs each frame, endFrame clears accumulators
and spellPressed. Space has zero binding today.

Main loop: dtMs caps at 100, dt equals 0 under freezeTime else dtMs over
1000, character.update(dt, rig) runs every frame from load. Click takes
pointer lock only. Camera rig yaw spawns at 2.4 rad. Controller facing
spawns at 0. Character position seeds at origin with terrain height.

Two spawn facts decide the always-riding diff shape:

1. Yaw mismatch. Facing 0 against rig.yaw 2.4 gives angleDelta 2.4, steer
   clamps to full right on frame one. Always-riding without a facing seed
   opens with a hard carve nobody asked for.
2. Thrust from load. Surf thrust runs at standstill with zero pedal input.
   Always-riding without a started gate sends the character away during
   loading screen reading and title framing. The passed Step 2b plus Step 3
   frame has the character centred. Step 8 must protect that composition.

Slope sign, verified against heightfield normal (-dh/dx, 1, -dh/dz):
heading downhill, facing aligns with the horizontal normal part, dot
product goes positive, slopeAssist equals minus dot times 26, thrust drops.
Heading uphill, thrust rises. Current code brakes downhill and boosts
uphill. The line comment claims the reverse. r4-24 tabled the same finding.
Flipping the sign is a feel change with stall risk on steep climbs, so it
gets a separate commit and a separate dune-face gate. It stays out of the
always-riding commit.

## Exact smallest diff plan, four gated commits

### 8a dt NaN discipline hardening. Land first, alone.

Current floor clamp has three holes. dt 0 becomes h 1/240, so freezeTime
and any future title gate creep the character forward at 240th speed.
Negative dt becomes the same creep. NaN dt passes Math.max and Math.min as
NaN, h goes NaN, acceleration goes NaN, lean and carve damp toward NaN,
camera roll inherits NaN, view matrix goes NaN, canvas renders black over a
live HUD. SNOWFLOW_NOTES root cause 1, same chain, new door.

Exact diff, two files:

src/main.js, dt line:
- Old: const dt = S.freezeTime ? 0 : dtMs / 1000;
- New: const rawDt = S.freezeTime ? 0 : dtMs / 1000;
  const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, 0.1) : 0;
- Every downstream system receives finite dt, zero as the floor. expDamp
  with dt 0 and finite values returns current value safely.

src/character/controller.js, update head:
- Replace the floor clamp line and its comment with:
  if (!Number.isFinite(dt) || dt <= 0) { this.footfall = false; return; }
  const h = Math.min(dt, 1 / 30);
- footfall clears so the one-frame footfall contract holds across a freeze.
  Every other field holds still. prevVelocity refreshes at the head of the
  next real frame, so first unfrozen acceleration stays honest.
- Acceleration division by h becomes safe by construction, h positive on
  every path reaching it. Division lines stay untouched in this commit.

Behaviour for finite positive dt stays identical. Gate shot should match
the previous green frame composition. Warm-up calls already pass dt 0 into
figure, terrain, post and sky paths, and controller warm-up safety comes
free from the early return.

### 8b always-riding. Land after 8a gate passes.

Exact diff, two files, values frozen:

src/character/controller.js:
- Constructor: this.surf = 1, with comment riding stance from spawn.
  this.surfActive = true. this.stepping = false.
- update: replace this.surfActive = input.surf with this.surfActive = true.
  Surf ease line keeps its shape and holds surf at 1 forever. _surfStep
  runs every frame. _walkStep becomes unreachable, and stays in the file
  for this commit. Deleting walk code is a later cleanup with its own gate.
- Gait suppression follows from surf 1. Footfalls stop. Footprint track
  gives way to wake trench once Step 5 wake and Step 7 worm land.

src/main.js:
- After character position seed, add character.facing = rig.yaw. Spawn
  heading matches camera heading. First ride goes straight.
- Started gate: let started = false near loop state. Canvas click listener
  sets started = true beside the existing pointer lock request in
  initInput flow, wired in main. Loop passes gameDt = started ? dt : 0 to
  character.update only. Camera, figure, terrain, wake and post keep real
  dt so the title scene stays alive. 8a makes gameDt 0 a proven no-op.
- RMB surf input becomes dead for physics. Field name stays for consumer
  compatibility. Hint text update rides with the UI step, wording checked
  at gate time.

Feel values stay at original numbers: cap 19.5, thrust 11.0, turn 2.35,
grip 7.5, drag 0.42, S scrub 14. Speed01 divisor stays 19.5, so FOV, wind,
streaks, crouch and wake strength keep their approved scaling. Worm-scale
tuning (cap, turn, grip families from r4-24) waits for Step 7 worm body on
screen, one numeric family per commit after that.

### 8c slope sign. Land after 8b gate passes, alone.

One character in controller.js: slopeAssist drops its leading minus.
Downhill gains thrust into the cap. Uphill scrubs, stall near 25 degrees
against slope alone at thrust 11. Gate on one dune face, both directions,
shots listed below. Revert trigger: climb feel reads stuck on faces the
player must cross. This hunk reverts alone with zero disturbance to 8a, 8b.

### 8d breach on Space. Land after 8c gate passes.

Plan from r5x-c04 and r6-f-06, adapted to always-riding:

- input.js: add breachPressed false field. Space keydown while locked sets
  it true with preventDefault. Existing e.repeat return keeps held Space
  at one edge. endFrame clears it beside spellPressed. Blur and pointer
  lock loss clear it beside input.surf.
- controller.js constructor adds airborne false, breachHeight 0,
  landedPulse false, landingImpact 0, private _breachVy, _breachBuffer,
  _breachCooldown at 0. Additive fields only, public API grows, zero
  renames.
- update, after surf ease: buffer press at 0.15 s when
  input.breachPressed === true, tick buffer and cooldown down by h.
  Strict equality keeps the controller safe if input lands second.
- Launch gate: buffer above 0, airborne false, cooldown at 0. Surf check
  drops out since riding is always on. Launch sets airborne true,
  _breachVy = 9 + 7 times speed01, buffer 0, rig.addTrauma(0.12).
  Apex about 2.5 m at low speed, 8.0 m at cap, airtime 1.1 to 2.0 s at
  gravity 16.
- Airborne Y replaces the glue line: _breachVy -= 16 times h, position.y
  += _breachVy times h, breachHeight = position.y - groundY. Landing when
  breachHeight at or below 0 and _breachVy below 0 and breach age above
  0.25 s: position.y = groundY, airborne false, breachHeight 0,
  landedPulse true for that frame, landingImpact from fall speed,
  cooldown 0.25. Grounded frames keep the original rate 26 ease exactly.
- Surf step keeps running in air at full terms for this commit. Thrust,
  grip and steering scaling in air is tuning for a later values commit.
  S keeps its thrust scrub in air for now. Dive mapping waits.
- Figure grounding warning: figure grounds from heightAt and reads
  controller position.y only through camera pivot paths, per r6-f-06.
  Breach lift on controller Y alone raises camera while rider feet stay
  on sand. The 8d gate shots below check feet against sand and shadow.
  If feet split from the arc, 8d pauses until figure root offset wiring
  lands with Step 7 worm mount work. Shipping a camera-only breach fails
  the gate by design.

## Risks

- NaN, top risk. One NaN dt or one dt 0 division poisons lean, carve and
  camera roll for the session, black canvas over live HUD. 8a closes the
  source in main and the division door in controller. Remaining poison
  paths: NaN rig.yaw through steer clamp, NaN groundY through position.y
  ease, NaN terrain normal through slopeAssist. Normal play keeps all
  three finite. Finite self-heal guards are a later hardening commit,
  ranked below 8a to 8d, never bundled into a feel commit.
- Title creep. Floor clamp h 1/240 moves the character during freeze and
  title. 8a early return plus 8b started gate end creep and protect the
  passed title composition.
- Spawn carve. Facing seed in 8b prevents full-right steer on frame one.
  Gate shot at ride start checks heading against camera.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers. Step 8 adds zero shader code
  and zero new WGSL identifiers. Later worm shader variables use names
  like breachLift, sandMask, rideHeight. Grep new shader files for banned
  words before build, per SNOWFLOW_NOTES root cause 2.
- warmUp: Step 8 adds zero materials, warmUp list stays unchanged. Later
  worm material joins warmUp whenReady before loading completes, each new
  uniform gets a JS list entry plus onApply setter, per safe diff rules.
- Stock materials: Step 8 adds zero materials. Babylon StandardMaterial
  in a scene with zero stock lights stays banned for new systems. Worm
  body work uses custom WGSL, per SNOWFLOW_NOTES root cause 3.
- Exit braking disappears. Always-riding removes walk run-out braking at
  30 m/s squared. S scrub at net about -7 m/s squared on flat ground
  becomes the only brake. Gate checks S hold from cap reads as a brake,
  zero runaway feel.
- Slope stall after 8c. Uphill faces near 25 degrees stall at thrust 11.
  Dune layout may demand climbs past that angle. Gate evidence decides,
  revert stays one character.
- Space page scroll and repeat launch: preventDefault, e.repeat guard,
  pointer lock gate, blur clear. Held Space launches once. Gate verifies.
- Breach split rider: camera rises, feet stay planted, shadow detaches
  from body. Gate shot at apex decides. Figure offset wiring is the fix,
  scheduled with worm mount.
- Speed01 rescale trap: any later cap change rescales FOV, streaks, wake
  and trauma through speed01. Cap commits state divisor handling in the
  commit message and reshoot cruise framing.

## Screenshot gate criteria

Player POV in Anthony Chrome only. Build success and HUD state count for
zero. Each sub-step gets its own shot set, viewed frame by frame, visual
bugs listed, fix, reshoot. Console stays open beside canvas for finite
checks on lean, carve and camera roll where the overlay exposes them.

Common pass bar for every set: sand dunes with golden ridges, desert sky,
hooded character visible and grounded or airborne as scripted, wake or
track behind, zero black frame, zero NaN in console, frame composition
recognisable against the passed Step 2b plus Step 3 frame.

8a set:
1. Title soak: load, wait 10 s, shot. Character centred, scene live.
2. Click, W for 3 s, shot. Walk advances, track behind, camera follows.
3. RMB surf downhill 3 s, shot mid-carve. Camera bank visible, wake
   shaping, terrain lit.
4. Freeze time on 3 s, shot, freeze off, carve hard, shot. Scene survives
   freeze, lean and bank respond after unfreeze, character held position
   across freeze frames.

8b set:
1. Title soak 10 s, shot. Character centred and still, title composition
   matches passed frame. Any drift fails the set.
2. Click, zero keys, shot at 1 s and 3 s. Ride self-starts straight along
   camera heading, speed building, wake forming, zero spawn carve.
3. A held 2 s at speed, shot mid-carve. Bank into turn, drift visible,
   character stays framed.
4. D held 2 s, shot. Mirror carve, bank reverses.
5. S held from full speed 2 s, shot. Speed visibly scrubs, wake shortens,
   ride continues forward.
6. RMB press and release at speed, shot. Zero mode change, ride holds.
   Walk gait never appears at any point in the set.

8c set:
1. Same dune face, ride straight down, shot at face midpoint. Speed holds
   cap, streaks full, wake strong.
2. Same face, ride straight up, shot at midpoint and near crest. Speed
   scrubs uphill, crest reached or stall point clearly readable.
3. Flat cruise shot for composition comparison against 8b cruise.

8d set, burst capture around each event:
1. Cruise at cap, Space once, shots at launch, apex, touchdown. Apex shot
   shows character clear of sand, shadow below on sand, feet with body,
   wake gap behind. Feet planted on sand while camera floats fails.
2. Landing shot plus 1 s later shot. Ride continues, trench resumes,
   zero sink under surface, zero double bounce.
3. Held Space through landing, shot sequence. Exactly one launch.
4. Space at low speed after S scrub, shot at apex. Arc reads smaller than
   cap-speed arc. Speed scaling visible.
5. Space pressed on title screen, then click, shot at ride start. Zero
   queued launch on first riding frame.

Fail handling: any black frame, NaN console value, spawn carve, title
drift, gait appearance in 8b, stall trap in 8c, split rider in 8d stops
the line. Revert that sub-step, reshoot previous green, diagnose from the
shot. Later sub-steps wait.

## Revert point

Last confirmed green: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8
plus Step 3b commit d9bf293, gate PASSED Dec 20 19:01 HKT per PROGRESS.md.
Step 4a commit c0f3038 and Step 5 commit eb53fd1 sit ahead with gates
pending, so Step 8 revert target is the last gate-passed commit at the
moment Step 8 starts, named in the 8a commit message. Each sub-step
reverts to the prior sub-step commit. 8a revert restores prior dt lines
exactly. 8b revert restores surf input read and constructor values. 8c
revert restores one minus sign. 8d fields default inert, revert removes
input edge and Y branch cleanly.
