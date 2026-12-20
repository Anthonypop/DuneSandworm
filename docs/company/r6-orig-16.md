# R6 orig-16: Step 8 riding mechanics

Scope: surf state to worm riding, dt NaN guard everywhere, breach on Space.
Proposal only. Zero source files edited. Sources read: SNOWFLOW_NOTES.md,
PROGRESS.md, COMPANY.md line 9, prior notes r4-24-riding, r5x-c04-breach,
r5x-c06-mount, r5x-f08-nan-repro. Original code reread in
snowflow-reference and checked against the clean tree. Controller and input
files match the original byte for byte today. Clean tree diffs sit in sky
and shader palette files only, from Step 2.

## Verdict

Split Step 8 into three gated sub-steps, each with own commit, push, and
screenshot gate. Order: 8a dt guard, 8b riding, 8c breach. One combined diff
mixes a safety fix with feel tuning and a new state axis. A failed gate then
forces a full revert and loses the guard. Separate commits keep the guard
safe under every later revert.

## Teach-back: original code

- State: `src/character/controller.js` owns position, velocity, facing,
  speed, speed01, surf blend 0..1, surfActive, lean, carve, streak01, gait
  fields, groundY, groundNormal. Consumers read these fields directly.
  Figure, contact, wake, camera, and post all key off surf, lean, carve,
  speed01. Field names stay frozen through Step 8.
- Frame order, controller update lines 114 to 156: cap dt at 1/30, copy
  input.surf, ease surf toward held state at rate 2.6 in and 3.4 out,
  hard mode switch at surf above 0.5, integrate XZ, sample ground height
  and normal, ease position.y to groundY at rate 26, then bookkeeping.
  Bookkeeping divides velocity delta by h at lines 142 to 143 and derives
  lean and carve from lateral acceleration.
- Surf step lines 190 to 242: steer from A/D plus camera yaw drift at
  2.35 rad/s, thrust 11.0 plus slope assist, S subtracts 14 thrust,
  lateral grip 7.5 kills sideways velocity, quadratic drag, hard cap
  SURF_MAX 19.5. Thrust applies at standstill, so surf self-starts.
  W and Shift do nothing in surf today.
- Walk step lines 158 to 188: camera relative wish velocity, walk 2.5,
  run 5.4, accel 26, decel 30. Exit run-out brakes through this step.
- Input, `src/core/input.js`: surf equals right mouse held, set only under
  pointer lock, cleared on lock loss and blur. Space has zero handling.
  Keydown already drops e.repeat at line 96. spellPressed shows the edge
  pattern: set on keydown, cleared in endFrame.
- dt source, `src/main.js` line 212: dt equals 0 under freezeTime, else
  dtMs over 1000, dtMs capped at 100. Every system receives this one dt:
  character, figure, contact, rig, post, spells, terrain, wake, spray,
  lines 222 to 255. Warm-up calls figure, spray, terrain, and post update
  with dt 0 at lines 174 to 186, ahead of the render loop.
- Damp helpers exist in four places with one formula,
  target plus (cur minus target) times exp(-rate dt): camera.js line 234,
  spells/bending.js line 41, figure.js line 159, plus angleDamp in
  controller.js line 303. Cloth keeps own step math and adds dt into _t.
- Y channel sits dead today. velocity.y and acceleration.y exist as fields
  and stay unwritten. Line 136 glues position.y to terrain. Breach inserts
  at that line and reuses groundY sampled every frame.

## Exact proposed diffs

### 8a: dt NaN guard everywhere

One guard at the dt source covers every frame consumer. Guards in the damp
helpers cover warm-up dt 0 calls and any future direct caller. Controller
guard covers the one division by h in the codebase.

File `src/main.js`, line 212 area:

```diff
-        const dt = S.freezeTime ? 0 : dtMs / 1000;
+        const rawDt = S.freezeTime ? 0 : dtMs / 1000;
+        const dt = Number.isFinite(rawDt) && rawDt > 0 ? rawDt : 0;
```

File `src/character/controller.js`, update head, line 114 area:

```diff
     update(dt, rig) {
+        if (!Number.isFinite(dt) || dt <= 0) {
+            this.footfall = false;
+            return;
+        }
         const h = Math.min(dt, 1 / 30);
```

Same one line guard inside each damp helper. Old body line and new body:

- `src/core/camera.js` line 235, `src/spells/bending.js` line 42,
  `src/character/figure.js` line 160:
  old: `return target + (cur - target) * Math.exp(-rate * dt);`
  new first line: `if (!Number.isFinite(dt) || dt <= 0 || !Number.isFinite(target)) return cur;`
  then the old return line unchanged.
- `src/character/controller.js` line 304, angleDamp: same guard line ahead
  of the old return.
- `src/character/cloth.js` update head, line 365 area: add
  `if (!Number.isFinite(dt) || dt <= 0) return;` ahead of the h cap.
  Cloth adds dt into _t, so NaN dt poisons gust phase forever.

Behaviour for finite positive dt stays identical in every hunk. Freeze time
dt 0 becomes a held frame with live rendering. Title or started gates added
later can feed dt 0 safely. This closes the black scene root cause class
from SNOWFLOW_NOTES.md at every entry point.

### 8b: surf state to worm riding

Riding becomes the default state per COMPANY.md line 9. Pointer lock acts
as the started flag, so the worm waits for the click and pauses on unlock.
Right mouse surf input retires. Field names surf and surfActive stay, so
figure, wake, contact, camera, and post need zero edits.

File `src/character/controller.js`, constants lines 32 to 36:

```diff
-const SURF_MAX = 19.5;
-const SURF_THRUST = 11.0;
+const SURF_MAX = 24.0;
+const SURF_THRUST = 12.5;
 const SURF_DRAG = 0.42;
-const SURF_TURN = 2.35; // rad/s at full steer
-const SURF_GRIP = 7.5;
+const SURF_TURN = 1.65; // rad/s at full steer
+const SURF_GRIP = 5.5;
```

Cap binds top speed, so SURF_MAX carries the speed gain. Wider turn radius
at cap, 24 over 1.65 near 14.5 m, reads at worm scale. Lower grip leaves
more drift in the carve. Drag stays 0.42.

Constructor lines 56 to 57:

```diff
-        this.surf = 0;
-        this.surfActive = false;
+        this.surf = 1;
+        this.surfActive = true;
```

Spawn pose starts in riding stance. First frame ahead of click holds still
through the lock gate below, with surf already at 1.

Update lines 117 to 121:

```diff
         this.prevVelocity.copyFrom(this.velocity);
-        this.surfActive = input.surf;
+        this.surfActive = input.locked || this.airborne;
```

`this.airborne` arrives in 8c. Land 8b with `input.locked` alone, then 8c
extends the line. While locked, surf eases to 1 and stays. Walk step stays
in the file as dead code during Step 8, ready for revert. Gait stays off
through the existing surf and speed guards.

Surf step thrust, line 214 area, W boost joins S brake:

```diff
         let thrust = SURF_THRUST + slopeAssist;
+        if (input.moveZ > 0) thrust += 4; // W boost
         if (input.moveZ < 0) thrust -= 14; // pull back to scrub speed
```

Slope sign fix rides as own micro-commit 8b2, gated alone per r4-24:
line 212 old `const slopeAssist = -(_n.x * fx + _n.z * fz) * 26;`
new `const slopeAssist = (_n.x * fx + _n.z * fz) * 26;`
Current sign gives uphill gain and downhill brake, against the line 210
comment. Fix gives dune drop gain and uphill scrub, stall near 29 degrees
at thrust 12.5. Feel risk sits here, so the gate and revert stay separate.

### 8c: breach on Space

Ballistic Y beside the surf blend, per r5x-c04. Surf keeps meaning riding
stance and surf physics. Airborne means off the sand.

File `src/core/input.js`, three small hunks:

```diff
     surf: false, // RMB held
     sprint: false, // shift
+    breachPressed: false, // Space edge, cleared each frame
```

Keydown handler, after `keys[e.code] = true;` near line 97:

```diff
+        if (e.code === "Space") {
+            e.preventDefault();
+            input.breachPressed = true;
+        }
```

Repeat guard at line 96 already limits this to one edge per press. Held
Space launches once. Clear the field in endFrame beside spellPressed, and
in blur plus pointerlockchange handlers beside input.surf.

File `src/character/controller.js`, constructor after groundNormal fields:

```diff
+        this.airborne = false;
+        this.landedPulse = false;
+        this.landingImpact = 0;
+        this._breachAge = 0;
+        this._breachCooldown = 0;
```

Constants near line 36: `const BREACH_GRAVITY = 16;`

Launch check in update, after the surf ease line 121:

```diff
+        this.landedPulse = false;
+        if (this._breachCooldown > 0) this._breachCooldown -= h;
+        if (input.breachPressed === true && this.surf > 0.5 &&
+            !this.airborne && this._breachCooldown <= 0) {
+            this.airborne = true;
+            this._breachAge = 0;
+            this.velocity.y = 9 + 7 * this.speed01;
+            rig.addTrauma(0.12);
+        }
```

Apex runs 2.5 m at low speed to 8.0 m at cap. Airtime runs 1.1 s to 2.0 s.
speed01 reads last frame value, fine at this scale.

Airborne scaling inside _surfStep, exact line edits:

- Steer line 197: old `this.facing += steer * SURF_TURN * h;`
  new `this.facing += steer * SURF_TURN * (this.airborne ? 0.55 : 1) * h;`
- Slope line 212, after 8b2: wrap with airborne zero:
  `const slopeAssist = this.airborne ? 0 : (_n.x * fx + _n.z * fz) * 26;`
- Thrust lines 214 to 216: after W and S terms, add
  `if (this.airborne) thrust *= 0.35;` and change S term to
  `if (input.moveZ < 0 && !this.airborne) thrust -= 14;`
  S in air becomes dive, handled in Y integration.
- Grip line 225: old `const grip = Math.min(1, SURF_GRIP * h);`
  new `const grip = Math.min(1, (this.airborne ? 2.0 : SURF_GRIP) * h);`

Surf blend freeze during arc comes from the 8b surfActive line extended
with `|| this.airborne`. Releasing keys mid-arc keeps surf above 0.5, so
walk step clamp stays out of the arc.

Y integration replaces line 136:

```diff
-        this.position.y = expDamp(this.position.y, this.groundY, 26, h);
+        if (this.airborne) {
+            this._breachAge += h;
+            const g = BREACH_GRAVITY * (input.moveZ < 0 ? 1.75 : 1);
+            this.velocity.y = Math.max(-18, this.velocity.y - g * h);
+            this.position.y += this.velocity.y * h;
+            if (this._breachAge > 0.25 && this.position.y <= this.groundY) {
+                this.position.y = this.groundY;
+                this.landingImpact = Scalar.Clamp(-this.velocity.y / 16, 0, 1);
+                this.velocity.y = 0;
+                this.airborne = false;
+                this.landedPulse = true;
+                this._breachCooldown = 0.25;
+                rig.addTrauma(0.2 + 0.35 * this.landingImpact);
+            }
+        } else {
+            this.position.y = expDamp(this.position.y, this.groundY, 26, h);
+        }
```

Age floor 0.25 s stops instant landing on a steep upslope. Landing sets
position.y exactly to groundY, so grounded ease resumes from the surface.
landedPulse stays true one frame for contact, wake, audio, and shake
consumers in later steps. 8a controller guard also clears landedPulse on
dt 0 frames once 8c lands. Add that line in 8c.

## Risks

- NaN dt: main guard sanitises the frame dt. Controller guard stops the
  h division. Damp guards stop NaN target poisoning at dt 0 and hold cur
  through freeze frames. Residual paths: NaN rig.yaw or NaN groundY from
  terrain data. Normal play keeps both finite. Tier 2 guards in r4-24
  cover those if the CEO wants a hardening commit later.
- Reserved WGSL words: Step 8 touches zero shader files. New identifiers
  airborne, breachPressed, landedPulse, landingImpact live in JS only.
  Later worm shader work must keep patch, filter, pass, sample, type,
  match, move, final, and common out of WGSL identifier slots.
- Stock materials: zero new materials, zero StandardMaterial use. Riding
  and breach read through existing figure, wake, and contact systems.
- warmUp: zero new pipelines. Warm-up dt 0 update calls stay safe under
  8a guards. New controller fields initialise in the constructor, so
  figure sync during warm-up reads defined values.
- Always-on thrust: worm self-starts on click and cruises with zero keys
  held. S brake and unlock pause give control. Spawn facing and first
  dune decide whether the opening seconds feel guided or runaway.
- Slope sign 8b2: climbing steep faces gets harder. Stall on a face with
  S released and W held is the revert trigger for 8b2 alone.
- Breach apex 8 m is a tuning guess ahead of worm body scale from earlier
  steps. Tune launch speed first, gravity second. Gravity sets hang feel.
- Rider mount: figure grounds from heightAt each frame and ignores
  controller position.y, per r5x-c06. Breach lifts controller and camera.
  Rider lift needs the mount offset wiring from that note, owned by the
  rider step. Gate shots must check rider height against worm back.

## Screenshot gate criteria

Player POV in Anthony Chrome, one gate per sub-step. HUD alone never
passes a gate.

- 8a: scene matches prior green shot. Then ride, toggle Freeze time on
  for a few seconds, toggle off, carve hard. Lean, camera bank, and wake
  carve respond. Canvas stays live through the freeze cycle.
- 8b: click to lock, worm self-starts with zero keys held. Carve left and
  right at speed, wake and streaks read, FOV widens. W boost gains speed,
  S scrubs speed, unlock pauses motion. Release of right mouse changes
  nothing.
- 8b2: ride straight down a dune face, speed gains to cap. Ride straight
  up the same face, speed scrubs. Shot pair from same face, both ways.
- 8c: Space at cruise launches one arc, worm clear of sand at apex, rider
  stance held, trench gap visible behind. Landing shot shows touchdown
  with shake and speed held. Held Space gives one launch. Space during
  walk-free cruise only, since riding is always on. S held in air dives
  sooner. Three shots minimum: launch, apex, touchdown.

## Revert point

Last pushed Step 2 commit 538e17a703ab8973c19e855560089c2146c9404b, gate
pending at note time. Last screenshot-green base is Step 1 commit 25e6800.
Each sub-step reverts to the commit ahead of it. 8a stays in place under
every 8b, 8b2, and 8c revert. 8c revert also removes the airborne term
from the surfActive line. Walk step and input.surf field stay in tree
through Step 8, so 8b revert restores original surf behaviour in full.
