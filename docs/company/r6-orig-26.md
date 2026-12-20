# R6 Orig-26: Step 8 Riding Mechanics

Scope: surf state to worm riding, dt NaN guard everywhere, breach on Space.
Proposal only. Zero source files edited by this note.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r4-24-riding.md,
r5-11-movement.md, r5x-c04-breach.md, r5x-c06-mount.md,
r5x-e01-riding-controls.md. Original code reread in snowflow-reference:
src/character/controller.js, src/core/input.js, src/core/camera.js,
src/main.js lines 200 to 285, src/spells/bending.js, src/character/figure.js.
Clean tree controller.js, input.js and main.js match the reference copy today.

## Teach-back: original code

- One integrator, two modes. controller.js update(dt, rig) line 114 clamps
  h = Math.min(dt, 1/30) line 115. Upper clamp only. Zero, negative and NaN
  pass straight through.
- surf is an eased blend 0 to 1, rate 2.6 in and 3.4 out, line 121.
  Physics choice is a hard switch at surf above 0.5, lines 126 to 127.
  input.surf is right mouse held, input.js lines 21 and 68 to 75, cleared on
  pointer lock loss line 55 and blur line 111.
- _surfStep lines 190 to 242, fixed order: steer from A/D plus camera yaw
  lead, facing turn 2.35 rad/s, camera trauma, slope assist, thrust 11.0
  with S scrubbing 14, lateral grip 7.5 deleting sideways velocity, drag,
  hard cap SURF_MAX 19.5. Thrust runs at standstill, so surf self-starts.
  W and Shift do nothing in surf. Order is the feel. Keep it.
- Y glues to terrain: position.y eases to groundY at rate 26, line 136.
  velocity.y exists and stays unwritten. No jump, no Space key, no airborne
  flag anywhere in the original. Breach is new state beside surf.
- Bookkeeping lines 139 to 155 derives speed, speed01 over SURF_MAX,
  acceleration, lean, carve, streak01, gait. Figure, cloth, wake, contact,
  camera and post read these fields by name. Public API stays frozen.
  New fields are additions only.
- dt source: main.js lines 209 to 212 caps dtMs at 100, then
  dt = S.freezeTime ? 0 : dtMs / 1000. Freeze time feeds dt 0 every frame
  on purpose. One dt feeds character, figure, contact, rig, post, spells,
  terrain, wake and spray, lines 222 to 255.
- The poison point: acceleration lines 142 to 143 divide by h. h 0 gives
  0/0 = NaN. Scalar.Clamp passes NaN through. leanWant, lean and carve go
  NaN. expDamp in camera.js lines 234 to 235 keeps NaN forever, since the
  NaN sits in the current value. Camera roll reads lean line 147 to 148,
  view matrix goes NaN, canvas goes black, DOM HUD stays live. This is
  root cause 1 in SNOWFLOW_NOTES.md. Title gates feeding dt 0 hit it too.
- expDamp copies live in three files: camera.js line 234, bending.js
  line 41, figure.js damp line 159. Each returns NaN for NaN dt or NaN
  target. angleDamp controller.js line 304 has the same shape.
  springDamp camera.js line 248 clamps h above only.
- Slope sign dispute, flagged for its own hunk: line 212 reads
  slopeAssist = -(n.x * fx + n.z * fz) * 26. r4-24 proves the sign runs
  against the line 210 comment: uphill gains, downhill brakes. r5-11
  claims the reverse. r4-24 maths checks out against normalAt. Fix alone,
  gate alone, after riding lands. Riding constants stay frozen in Step 8
  so each gate reads one change at a time.

## Proposed diff, three landings, each own commit and gate

### Landing 8a: dt NaN guard everywhere

File src/main.js, lines 209 to 212. Guard at the source, one dt for all.
Old:
  let dtMs = now - prev;
  prev = now;
  if (dtMs > 100) dtMs = 100;
  const dt = S.freezeTime ? 0 : dtMs / 1000;
New:
  let dtMs = now - prev;
  prev = now;
  if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0;
  if (dtMs > 100) dtMs = 100;
  const dt = S.freezeTime ? 0 : dtMs / 1000;

File src/character/controller.js, line 114 area. Early return keeps every
state field finite. footfall clears so contact stamps once per plant.
Old: update(dt, rig) { const h = Math.min(dt, 1 / 30);
New: update(dt, rig) {
       if (!Number.isFinite(dt) || dt <= 0) { this.footfall = false; return; }
       const h = Math.min(dt, 1 / 30);

File src/core/camera.js lines 234 to 235, src/spells/bending.js lines 41
to 42, src/character/figure.js lines 159 to 161. Same guard shape in all
three damp copies. Bad dt holds current. Bad target holds current. Bad
current heals to a finite target.
Old: return target + (cur - target) * Math.exp(-rate * dt);
New: if (!Number.isFinite(target)) return cur;
     if (!Number.isFinite(cur)) return target;
     if (!Number.isFinite(dt) || dt <= 0) return cur;
     return target + (cur - target) * Math.exp(-rate * dt);

File src/character/controller.js line 304, angleDamp: add
  if (!Number.isFinite(dt) || dt <= 0) return cur;
as first line. File src/core/camera.js line 248, springDamp:
Old: const h = Math.min(dt, 1 / 45);
New: const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 45) : 0;

Result: finite positive dt behaves exactly as today. dt 0 freezes motion
with zero poison. NaN dt freezes one frame and play resumes clean.

### Landing 8b: surf state becomes worm riding

File src/character/controller.js only. Constants frozen: SURF_MAX 19.5,
SURF_THRUST 11.0, SURF_TURN 2.35, SURF_GRIP 7.5, SURF_DRAG 0.42.
Speed tuning and slope sign each get a later landing.

Constructor line 63 area:
Old: this.surf = 0; this.surfActive = false;
New: this.surf = 1; this.surfActive = true;
Spawn already riding. Walk step, gait and footfalls stay inert from frame
one. stepping field stays present for figure and contact reads.

update line 118 area:
Old: this.surfActive = input.surf;
New: this.surfActive = true;
Right mouse stops mattering. Blend target stays 1, surf step runs every
frame, thrust self-starts the worm, A/D plus mouse yaw steer, S brakes.
_walkStep stays in file, unreachable, until a later cleanup proves zero
readers of stepping true. Deleting it inside Step 8 adds risk for zero gain.

### Landing 8c: breach on Space

File src/core/input.js. Add field after surf line 21:
  breachPressed: false, // Space edge, one frame
Keydown handler after line 101 area, repeat guard at line 95 already runs:
  if (e.code === "Space") { e.preventDefault(); input.breachPressed = true; }
Clear beside input.surf on pointer lock loss line 55 and blur line 111:
  input.breachPressed = false;
Clear in endFrame lines 151 to 156 beside spellPressed:
  input.breachPressed = false;

File src/character/controller.js. Additive fields in constructor:
  this.airborne = false;
  this.breach01 = 0;
  this.breachHeight = 0;
  this.landedPulse = false;
  this.landingImpact = 0;
  this._breachBuffer = 0;
  this._breachCooldown = 0;
  this._breachAge = 0;
  this._breachAirtime = 1;

Launch read in update after surf ease, guarded for safe landing order:
  if (input.breachPressed === true) this._breachBuffer = 0.15;
  this._breachBuffer = Math.max(0, this._breachBuffer - h);
  this._breachCooldown = Math.max(0, this._breachCooldown - h);
  this.landedPulse = false;
  if (this._breachBuffer > 0 && !this.airborne && this.surf > 0.5
      && this._breachCooldown <= 0) {
      this._breachBuffer = 0;
      this.airborne = true;
      this._breachAge = 0;
      this.velocity.y = 9 + 7 * this.speed01;
      this._breachAirtime = (2 * this.velocity.y) / 16;
      rig.addTrauma(0.12);
  }
Held Space launches once: edge only, buffer drains. Press up to 0.15 s
before touchdown chains the next breach after cooldown.

Airborne scaling inside _surfStep, read from this.airborne:
  steer turn: SURF_TURN * (this.airborne ? 0.55 : 1)
  slopeAssist: this.airborne ? 0 : -(n.x * fx + n.z * fz) * 26
  thrust: (SURF_THRUST + slopeAssist) * (this.airborne ? 0.35 : 1),
          S scrub 14 applies grounded only, S in air means dive
  grip: Math.min(1, (this.airborne ? 2.0 : SURF_GRIP) * h)
Drag and cap unchanged. Surf blend target frozen at 1 while airborne
comes free from landing 8b, since surfActive stays true always.

Y integration replaces line 136:
Old: this.position.y = expDamp(this.position.y, this.groundY, 26, h);
New: if (this.airborne) {
         this._breachAge += h;
         const grav = input.moveZ < 0 ? 28 : 16;
         this.velocity.y = Math.max(-18, this.velocity.y - grav * h);
         this.position.y += this.velocity.y * h;
         this.breach01 = Scalar.Clamp(
             this._breachAge / Math.max(this._breachAirtime, 0.01), 0, 1);
         if (this._breachAge > 0.25 && this.position.y <= this.groundY) {
             this.position.y = this.groundY;
             this.landingImpact = Scalar.Clamp(-this.velocity.y / 16, 0, 1);
             this.velocity.y = 0;
             this.velocity.x *= 0.97;
             this.velocity.z *= 0.97;
             this.airborne = false;
             this.breach01 = 1;
             this.landedPulse = true;
             this._breachCooldown = 0.25;
             rig.addTrauma(0.2 + 0.35 * this.landingImpact);
         }
     } else {
         this.position.y = expDamp(this.position.y, this.groundY, 26, h);
         this.breach01 = 0;
     }
     this.breachHeight = Math.max(0, this.position.y - this.groundY);

Numbers from r5x-c04: launch vy 9 to 16 m/s by speed01, gravity 16,
apex 2.5 m slow to 8.0 m at cap, airtime 1.1 s to 2.0 s, fall cap 18,
age floor 0.25 s stops instant landing into an upslope. breach01 divides
by a floored airtime, so the new division carries its own guard.
landedPulse true exactly one frame. Consumers hook later: contact crater,
wake burst, pose squash, thud. Step 8 ships the arc and the fields only.

## Risks

- NaN dt: covered at source in main.js, at the controller door, and inside
  every damp copy. Residual sources: NaN rig.yaw, NaN terrain height,
  NaN input axes. Input axes build from booleans, finite by construction.
  Terrain and yaw guards rank as tier 2, separate landing, see r4-24.
  Recovery after position already NaN needs a respawn. Out of scope.
- Reserved WGSL words patch, filter, pass, sample, plus type, match, move,
  final, common: Step 8 adds zero shader code and zero WGSL identifiers.
  New JS names breachPressed, airborne, landedPulse stay clear of the list.
  Any later worm shader keeps patchMask style naming.
- Stock materials: Step 8 adds zero materials. Babylon StandardMaterial
  stays out. Custom WGSL rule from SNOWFLOW_NOTES.md holds for new systems.
- warmUp: Step 8 adds zero materials, zero uniforms, zero pipelines, so
  boot warmUp gates in main.js lines 173 to 200 stay untouched and complete.
  A later worm mesh or crater effect joins warmUp with whenReady before
  first render, plus JS uniform list entry and setter per uniform.
- Riding always on: worm self-starts at spawn and thrusts forever. S is
  the only brake. Gate must confirm spawn feel and stopping distance read
  well before constants move.
- Breach apex 8 m is a tuning guess against worm body size on screen.
  Tune vy range first, gravity sets hang feel.
- Space scroll: preventDefault on keydown covers page scroll. Pointer lock
  loss and blur clear the edge, so a stuck press cannot fire on return.

## Screenshot gate criteria

Parent shots in Anthony Chrome, player POV, one gate per landing.
Build success and HUD state count for zero. Canvas pixels decide.

- 8a: normal load, no shot param, terrain and rider visible. Ride at
  speed, toggle Freeze time on for a few seconds, toggle off, carve hard.
  Lean, camera bank and wake carve still respond. Console check: lean,
  carve, rig roll and camera rotation z all finite after 600 title frames
  at dt 0 plus a click.
- 8b: spawn shot shows rider already in surf stance, moving with zero
  input. Carve left and right, S brake to a crawl, release and speed
  returns. Wake, streaks, FOV and crouch read at cap. Legs stay planted,
  zero gait blur. Right mouse release changes nothing.
- 8c: three shots, launch, apex, touchdown. Worm clear of sand at apex,
  trench gap visible behind, rider stance held through the arc. Held Space
  for 4 s launches once. Landing settles on the surface with zero sink,
  zero bounce, speed scrub small. Upslope launch lands early, downslope
  launch flies longer, S dive shortens the arc.

## Revert point

Step 1 green commit 25e6800. Step 2 pushed commit
538e17a703ab8973c19e855560089c2146c9404b, gate pending parent screenshot
per PROGRESS.md. Step 8 lands only after earlier step gates pass, per
SNOWFLOW_NOTES.md safe diff rules. Each landing 8a, 8b, 8c reverts alone
to the last green commit. Landing 8a changes zero behaviour for finite
positive dt and should never need reverting.

Verdict: ship 8a, 8b, 8c in order, each gated, constants and slope sign later.
Top risk: one unguarded dt 0 frame poisons lean and carve for the session.
