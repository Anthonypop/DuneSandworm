# R7-062 Step 8 Riding Mechanics, Diff Author

Scope: exact smallest diff from snow-surf to always-riding worm feel, plus
breach plan. Proposal only. Zero source files edited.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r6-b-06.md, r6-d-06.md.
Original code reread line by line: src/character/controller.js (full),
src/core/input.js, src/core/camera.js rig and expDamp, src/main.js frame
loop lines 205 to 290, src/character/snowContact.js update and _surf.
Gate state: Step 2b plus Step 3 PASSED in Anthony Chrome. Step 4a pushing.

## Verdict

Land Step 8 as three solo commits in order: 8a dt discipline, 8b
always-riding, 8c breach. Freeze every surf constant in 8b. Worm-scale
tuning (SURF_MAX, SURF_THRUST, SURF_TURN, SURF_GRIP from r6-d-06) lands
later as one numeric diff with its own gate. Reason: 8b changes who drives
the integrator, and a constants change in the same commit hides which edit
broke the frame. Public controller fields keep name and meaning throughout,
so figure, contact, wake, camera, spells, and HUD need zero edits in 8a
and 8b.

## Teach-back: original surf physics

- One integrator, two modes. update(dt, rig) at controller.js:114 area.
  Line 117 floors and caps h: `Math.min(Math.max(dt, 1/240), 1/30)`. This
  is the NaN guard commit 4ebf2bc from PROGRESS.md. Line 120 reads
  `input.surf` (right mouse held, input.js:21, set lines 70 to 74, cleared
  on pointer unlock line 55 and blur line 111). Line 123 eases surf toward
  1 at rate 2.6, toward 0 at rate 3.4. Lines 128 to 129 hard-switch:
  surf over 0.5 runs _surfStep, else _walkStep. Pose and contact read the
  smooth surf value, so the blend looks soft while the physics switch is
  binary.
- Constants lines 32 to 36: SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG
  0.42, SURF_TURN 2.35 rad/s, SURF_GRIP 7.5.
- _surfStep lines 192 to 243, fixed order, and the order is the feel:
  1. Steer lines 194 to 198: A/D at weight 0.85 plus camera yaw lead
     `angleDelta(facing, rig.yaw) * 1.25`, clamped to -1..1. Facing turns
     first, so thrust pushes along the new heading.
  2. Trauma lines 206 to 207: hard carve at speed feeds rig.addTrauma as
     a rate. Equilibrium sits near 0.4 at full load.
  3. Slope and thrust lines 211 to 218: slopeAssist from terrain normal,
     thrust = 11.0 + slopeAssist, S held subtracts 14. Thrust is always
     on inside surf. W and Shift do nothing in surf. Surf self-starts
     from rest, and that self-start is the worm mount feel.
  4. Lateral grip lines 222 to 228: deletes sideways velocity at
     min(1, 7.5 * h) per frame, near 12.5 percent at 60 fps. The leftover
     sideways part reads as drift.
  5. Drag lines 231 to 238: quadratic term plus 0.9 constant. Terminal
     speed on flat ground sits near 34.7 m/s, so drag never binds.
  6. Hard cap lines 239 to 243: velocity rescales to 19.5. The cap is
     the real top speed. speed01 divides by SURF_MAX at line 141, and
     camera FOV, figure crouch, wake strength, and streaks all read
     speed01 or surf.
- Integrate and snap lines 131 to 138: XZ advances by velocity * h, Y
  eases toward terrain groundY at rate 26. The body glues to the
  heightfield. velocity.y exists and stays unwritten. Zero airborne
  state, zero Space binding, zero jump in the original. Breach is new
  state beside surf, insertion point line 138.
- Bookkeeping lines 140 to 157: speed, speed01, acceleration by division
  over h lines 144 to 145, lateral acceleration projected onto character
  right, leanWant clamped and scaled by surf, lean eased rate 6.5, carve
  eased rate 9, streak01 gated above 7 m/s. Lean feeds camera roll at
  camera.js:147 to 148 (`rollTarget = -lean * 0.085`). Carve feeds wake
  shape in snowContact and surfWake.
- _gait lines 250 to 285 self-disables at surf over 0.5 (line 260):
  stepping false, gaitPhase pinned 0, footfall stays false. Always-riding
  inherits planted legs for free.
- Consumers confirm the frozen-field rule: figure.js reads ch.surf at
  lines 236, 365, 518 for pitch, crouch, sink, foot and hand targets;
  snowContact.js:77 stamps the surf groove when surf over 0.02 and the
  walk trail when surf under 0.98. Surf pinned at 1 gives riding pose,
  continuous trench, zero footprints, zero consumer edits.
- Frame order main.js: pollInput line 215, character.update line 222,
  figure.update 227, contact.update 228, rig.update 232 with lean and
  speed01, endFrame near line 283. rig.yaw inside _surfStep is last
  frame camera yaw. One frame of steer lag is baked into the feel.
- Spawn mismatch, verified this round: facing seeds 0 (controller.js:53)
  and rig.yaw seeds 2.4 (camera.js:51). Steer at spawn equals
  clamp(0 + angleDelta(0, 2.4) * 1.25) = clamp(3.0) = 1. Full right
  carve with zero input. Walk mode hides this today. Always-riding
  exposes it on frame one, so 8b must seed facing equal to rig.yaw.
- Slope sign dispute stays parked: r6-b-06 and r6-d-06 agree the minus
  at line 214 runs against its comment given normalAt returns
  (-dh/dx, 1, -dh/dz). Downhill assist comes out negative. A sign flip
  changes climb feel on every dune. Solo commit, solo dune gate, after
  Step 8. Step 8 keeps the sign untouched.

## dt NaN discipline, current state

- The landed guard at line 117 handles dt 0: h becomes 1/240, the
  division at lines 144 to 145 stays finite, lean and carve stay finite.
  Cost: the controller still steps on dt 0 frames. Freeze time
  (main.js:212, `S.freezeTime ? 0 : dtMs / 1000`) and any future title
  gate now creep the character at 1/240 steps. Harmless in walk mode.
  Always-riding turns the creep into a worm crawling before click.
- NaN dt still poisons everything: Math.max(NaN, 1/240) returns NaN,
  Math.min(NaN, 1/30) returns NaN, h is NaN, acceleration is NaN,
  Scalar.Clamp passes NaN through, expDamp passes NaN through forever
  (camera.js:234, `target + (cur - target) * exp(-rate * dt)`), lean and
  carve go NaN, camera roll inherits NaN, view matrix goes NaN, black
  canvas with live HUD. Same chain as SNOWFLOW_NOTES.md root cause one.
  main.js caps dtMs at 100 (line 211) with zero finite check and zero
  lower bound, so a NaN or negative dtMs reaches the controller raw.
- expDamp has two copies: camera.js:234 and spells/bending.js:41. Both
  pass NaN through in current value and target alike. Guard both or
  guard neither claim.
- Only division by h in src is controller.js:144 to 145. Every other dt
  consumer scales by dt or damps with dt, so door guards cover the tree.

## Exact proposed diff

### Landing 8a: dt discipline (3 files, behaviour identical for finite dt over 0)

File 1: src/character/controller.js lines 114 to 117.
Old:
```js
update(dt, rig) {
    // NaN guard: dt 0 once poisoned lean, carve and camera roll forever
    // through the acceleration division below. Never step with h = 0.
    const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
```
New:
```js
update(dt, rig) {
    // NaN guard: dt 0 once poisoned lean, carve and camera roll forever
    // through the acceleration division below. Bad dt is a no-op frame.
    if (!Number.isFinite(dt) || dt <= 0) {
        this.footfall = false;
        return;
    }
    const h = Math.min(dt, 1 / 30);
```
This replaces creep-on-freeze with a true no-op and closes the NaN door
at the one division site. Sub-1/240 real frames now step at true h;
acceleration stays exact since velocity delta scales with h.

File 2: src/main.js lines 209 to 212.
Old:
```js
let dtMs = now - prev;
prev = now;
if (dtMs > 100) dtMs = 100;
const dt = S.freezeTime ? 0 : dtMs / 1000;
```
New:
```js
let dtMs = now - prev;
prev = now;
if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0;
if (dtMs > 100) dtMs = 100;
const dt = S.freezeTime ? 0 : dtMs / 1000;
```
Every downstream system (figure, contact, rig, post, spells, terrain,
wake, spray) now receives dt inside [0, 0.1] and finite, always.

File 3: expDamp guard, applied word for word at camera.js:234 and
spells/bending.js:41.
Old body: `return target + (cur - target) * Math.exp(-rate * dt);`
New:
```js
export function expDamp(cur, target, rate, dt) {
    if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
    if (!Number.isFinite(target) || !Number.isFinite(dt) || dt <= 0) return cur;
    return target + (cur - target) * Math.exp(-rate * dt);
}
```
Self-healing current value, frozen on bad target or bad dt, original
formula for every healthy call. springDamp at camera.js:248 gets the
same floor: `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 45) : 0;`
replacing `const h = Math.min(dt, 1 / 45);`.

### Landing 8b: always-riding (2 files, constants frozen)

File 1: src/character/controller.js, four edits.
- Line 53: `this.facing = 0;` becomes `this.facing = 2.4;` with comment
  `// yaw, radians; seeded to rig.yaw (camera.js) so spawn runs straight`.
  Cleaner variant if CEO prefers zero magic numbers: one line in main.js
  after character construction, `character.facing = rig.yaw;`. Pick one,
  name it in the commit message. My pick: main.js line, since rig owns
  the seed and a future camera seed change then stays correct.
- Lines 58 to 59: `this.surf = 0; this.surfActive = false;` becomes
  `this.surf = 1; this.surfActive = true;`
- Line 94: `this.stepping = true;` becomes `this.stepping = false;`
- Lines 120 to 129: replace
```js
this.surfActive = input.surf;
// Ease the surf blend ...
this.surf = expDamp(this.surf, this.surfActive ? 1 : 0, this.surfActive ? 2.6 : 3.4, h);
...
if (this.surf > 0.5) this._surfStep(h, rig);
else this._walkStep(h);
```
with
```js
this.surfActive = true;
this.surf = 1;
...
this._surfStep(h, rig);
```
_walkStep and _gait stay in the file, dead, for this landing. Deleting
walk code is a later cleanup commit after the gate passes, so the 8b
revert stays a four-edit undo. input.surf (right mouse) becomes a dead
input; the field stays for a later steer-toward-view hold per r5x-e01.

File 2: src/main.js line 222, the started gate SNOWFLOW_NOTES.md root
cause four asks for.
Old: `character.update(dt, rig);`
New: `character.update(input.locked ? dt : 0, rig);`
Riding waits for pointer lock. Title frames and unlock frames feed dt 0,
and the 8a door guard makes them true no-ops: worm parked, pose held in
riding stance, camera and ambient systems keep visual dt. Check input is
already imported in main.js before landing; r6-d-06 records the import at
main.js:21. One seed fix rides along if the title shot shows the rider
sunk or floating: main.js:128 `character.position.set(0, 0, 0);` stays,
and controller constructor gains `this.position.y = terrain.heightAt(0, 0);`
plus `this.groundY = this.position.y;` after position creation, since the
parked worm no longer eases Y toward ground before click. Land the seed
only if the 8b title shot shows a Y offset against the Step 2b green shot.

Feel result: thrust self-starts on first locked frame, cruise at cap
19.5, A/D plus mouse yaw steer, S scrubs speed (net near -7.1 m/s2 at
cap), release of every key keeps cruising. That is the riding loop.
Right mouse release changes nothing. Legs planted, trench continuous,
streaks and FOV track speed01, camera banks with lean.

### Landing 8c: breach on Space (2 files, motion only)

File 1: src/core/input.js, edge pattern copied from spellPressed.
- Struct after line 21 (`surf: false,`): add `breachPressed: false,`
- Keydown handler: after the `if (e.repeat) return;` guard, add
```js
if (e.code === "Space") {
    e.preventDefault();
    input.breachPressed = true;
}
```
  Held Space fires one edge; the repeat guard blocks the rest.
  preventDefault stops page scroll and button activation.
- Pointer unlock block (line 55 area) and blur block (line 111 area):
  add `input.breachPressed = false;` beside each `input.surf = false;`.
- endFrame: add `input.breachPressed = false;` beside spellPressed.

File 2: src/character/controller.js, breachY offset design from r6-b-06.
Smaller than the velocity.y design in r6-d-06: ground easing stays
untouched, airborne modifiers to steer, grip, and thrust stay out.
- Constructor after groundNormal (line 106 area), add:
```js
this.breachY = 0;
this.breachVy = 0;
this.airborne = false;
this.breachBuffer = 0;
this.breachCooldown = 0;
this.launchedPulse = false;
this.landedPulse = false;
this.groundSmoothY = 0;
this._groundSeeded = false;
```
- Update head, after the 8a guard, add:
```js
this.launchedPulse = false;
this.landedPulse = false;
if (input.breachPressed === true) this.breachBuffer = 0.45;
```
  Strict `=== true` keeps the controller safe if input lands second.
  A Space press on a parked frame (dt 0 door return) never reaches this
  line, and endFrame clears the edge the same frame. Zero queued launch
  on click.
- Grounding lines 135 to 138. Old:
```js
this.groundY = this.terrain.heightAt(this.position.x, this.position.z);
this.terrain.normalAt(this.position.x, this.position.z, this.groundNormal);
this.position.y = expDamp(this.position.y, this.groundY, 26, h);
```
New:
```js
this.groundY = this.terrain.heightAt(this.position.x, this.position.z);
this.terrain.normalAt(this.position.x, this.position.z, this.groundNormal);
if (!this._groundSeeded) {
    this.groundSmoothY = this.groundY;
    this._groundSeeded = true;
} else {
    this.groundSmoothY = expDamp(this.groundSmoothY, this.groundY, 26, h);
}
this.breachBuffer = Math.max(0, this.breachBuffer - h);
this.breachCooldown = Math.max(0, this.breachCooldown - h);
if (!this.airborne && this.breachBuffer > 0 && this.breachCooldown <= 0) {
    this.airborne = true;
    this.breachBuffer = 0;
    this.breachVy = 6.5 + this.speed01 * 4.5;
    this.launchedPulse = true;
}
if (this.airborne) {
    this.breachVy -= 17 * h;
    this.breachY += this.breachVy * h;
    if (this.breachY <= 0 && this.breachVy < 0) {
        this.breachY = 0;
        this.breachVy = 0;
        this.airborne = false;
        this.breachCooldown = 0.25;
        this.landedPulse = true;
    }
}
this.position.y = this.groundSmoothY + this.breachY;
```
Numbers: launch vy 6.5 at rest pace to 11.0 at cap, gravity 17. Peak
height vy squared over 34: 1.2 m slow, 3.6 m at cap. Air time 2*vy/17:
0.76 s to 1.29 s. speed01 here reads last frame bookkeeping, the same
one-frame lag the trauma load already accepts. Held Space launches once.
A tap 0.3 s before touchdown sits in the buffer and chains after the
0.25 s cooldown. Worm-scale apex tuning (r6-d-06 proposes 8 m) waits for
the Step 7 worm body gate, since rider height against worm size decides
the number.
- One consumer edit in the same landing, snowContact.js:77:
  `if (ch.surf > 0.02) this._surf(dt, moved);` becomes
  `if (ch.surf > 0.02 && !ch.airborne) this._surf(dt, moved);`
  Without this line the trench stamps through the whole arc and the
  breach reads as a hover. Wake mesh and spray keep running; their
  airborne thinning is a later visual diff. Audio and trauma hooks read
  launchedPulse and landedPulse in a later wiring diff.

## Risks

- NaN dt, top risk. One NaN frame poisons lean, carve, camera roll, and
  the view matrix in sequence, canvas black, HUD live. 8a closes every
  entry: main sanitize, controller door return, both expDamp copies,
  springDamp floor. Grep expDamp after 8a and confirm two guarded copies.
  NaN already inside position or velocity stays unrecovered; prevention
  at the door is Step 8 scope, respawn recovery is a later step.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common stay banned as identifiers per SNOWFLOW_NOTES.md. Step 8
  adds zero shader code and zero WGSL identifiers. New JS names breachY,
  breachVy, airborne, breachBuffer, breachCooldown, launchedPulse,
  landedPulse, groundSmoothY, breachPressed carry zero clash.
- Stock materials: Step 8 adds zero materials and zero Babylon
  StandardMaterial. Breach reuses figure, wake, contact, and spray
  already in the scene. A landing crater in a later step follows the
  custom WGSL rule, since stock material in a zero-stock-light scene
  repeats root cause three.
- warmUp: zero new pipelines means zero new whenReady entries. The chain
  at main.js:173 to 189 keeps warming terrain, figure, spray, wake,
  spells, sky, depth, and post behind the loading screen. Any later worm
  or breach visual gets a whenReady gate in that chain before first
  render, since a material compiling mid-breach stalls the arc.
- Always-on thrust plus auto-start: the worm moves from the first locked
  frame with zero pedal input, by design. The input.locked gate at
  main.js:222 plus the facing seed keep title frames parked and spawn
  straight. Gate eyes verify both.
- Parked Y offset: with the locked gate, position.y holds its seed until
  first click. The conditional terrain seed in 8b covers a sunk or
  floating title rider. Compare against the Step 2b green shot.
- Cap snap stays at original level: hard rescale to SURF_MAX runs each
  surf frame, cap value frozen in Step 8. A moving cap in later tuning
  needs bleed decay per r5-11.
- Breach scale guess: 3.6 m apex may read small against Step 7 worm
  slices. Tune launch vy for size after the worm gate, gravity for hang
  feel. Landing on a slip face can read abrupt until spray and trauma
  hooks land.
- Space conflicts: page scroll, title button activation, spell keys 1
  to 5. preventDefault plus pointer lock gate plus endFrame clearing
  cover play and title alike.

## Screenshot gate criteria

Player POV in Anthony Chrome, normal load, zero shot parameters. One gate
per landing. View each shot, list visual bugs, fix, reshoot. Playable
claims wait for shots, per SNOWFLOW_NOTES.md safe diff rules.

- 8a: scene matches the Step 2b plus Step 3 green shot: sand dunes,
  golden ridges, hooded character, footprint track, zero black scene.
  Ride at speed, toggle freeze time on for three seconds, toggle off,
  carve hard both ways. Lean, camera bank, and wake carve respond after
  the freeze cycle. Console check: lean, carve, rig roll finite.
- 8b: title shot shows rider parked in riding stance, Y seated on sand,
  zero drift over five seconds before click. Spawn run after click goes
  straight with zero input for three seconds. Cruise shot at cap: wake
  trench continuous, streaks and FOV read at speed, legs planted with
  zero gait blur, zero footprints. Hard carve left and right shots: bank
  visible, trench bends, outside berm heavier. S hold shot: speed
  scrubs, release returns to cap. Right mouse press and release: zero
  behaviour change.
- 8c: four shots in sequence. Rise: body clear of sand, trench gap
  starts. Peak: arc height reads against a dune. Fall: stance held,
  trench still gapped. Landing: trench resumes, speed kept, zero Y pop.
  Play checks: held Space through landing launches once, tap before
  touchdown chains a second breach, Space at standstill pace gives a
  small hop with clean landing, Space on title screen queues nothing.

## Revert point

Last green gate: Step 2b commit cbfb94a plus Step 3 commit 86ed9a8,
PASSED Dec 20 2026. Step 4a commit c0f3038 pushes ahead of Step 8, so
the Step 8 base is whatever tree passes the Step 4a, 5, 6, and 7 gates;
CEO records that hash in the 8a commit message. Local HEAD reads 5450397
with a dirty tree today, so hash discipline at land time matters. Each
landing reverts alone to the prior green. 8a changes zero behaviour for
finite positive dt, so an 8a gate failure signals a guard typo, and 8a
should survive any revert of 8b or 8c.
