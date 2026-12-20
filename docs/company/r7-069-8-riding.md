# r7-069 Step 8 riding: cross-checker against r6 notes

Role: cross-check r6 riding notes (a/b/c/d/e/f/g-06, orig-06/16/26)
against current tree code. Proposal only. Zero source files edited.
Gate state per PROGRESS.md: Step 2b plus Step 3 PASSED in Anthony
Chrome. Step 4a, 5, 6 pushing. Step 8 waits behind Step 7 worm.

## Teach-back: original controller surf physics, line by line

- Input: `input.surf` is right mouse held (input.js:21, 70, 74).
  Pointer lock loss and blur clear it (input.js:55, 111). Space has
  zero binding. `spellPressed` shows the one-frame edge pattern: set
  on keydown after the `e.repeat` guard (input.js:94), cleared in
  `endFrame()` (input.js:150), which main.js calls every frame.
- State: controller.js:58-59 hold `surf` (eased 0 to 1) and
  `surfActive` (raw flag). Line 120 copies `input.surf`. Line 123
  eases surf toward 1 at rate 2.6, toward 0 at rate 3.4. Line 128
  picks `_surfStep` when surf passes 0.5, else `_walkStep`. Physics
  switches once. Pose and contact blend across the full range.
- `_surfStep` (controller.js:192-245), order is the feel: steer =
  clamp(moveX*0.85 + angleDelta(facing, rig.yaw)*1.25, -1, 1);
  facing turns at SURF_TURN 2.35 rad/s; hard carve at speed adds
  camera trauma; thrust SURF_THRUST 11.0 along facing plus
  slopeAssist; S scrubs thrust by 14; lateral grip 7.5 bleeds
  sideways velocity leaving drift residue; quadratic drag; hard cap
  SURF_MAX 19.5. Thrust runs at standstill, so surf self-starts
  with zero W input. W does nothing in surf today.
- Grounding (controller.js:130-138): XZ integrates, heightAt and
  normalAt sample the new spot, position.y eases to groundY at
  rate 26. velocity.y stays unwritten after init. Zero airborne
  state exists. Line 138 is the breach seam.
- Bookkeeping (controller.js:141-157): speed, speed01 over
  SURF_MAX, acceleration = velocity delta over h (lines 144-145,
  the only dt division in src), lateral acceleration gives
  leanWant, lean and carve ease toward it, streak01 scales with
  surf. Camera roll eases toward -lean*0.085 (camera.js:147-148).
  This chain carried the black scene NaN, SNOWFLOW_NOTES root
  cause 1.
- Consumers of surf, all keep working if field name and value 1
  hold: figure.js:236/365/518 pose, snowContact.js:77-78 trail vs
  prints, surfWake.js:281/335/451 wake, overlay.js:416 readout,
  gait gate controller.js:260 silences footfalls while surfing.
- dt source: main.js:209-212. dtMs caps at 100, freezeTime forces
  dt 0, one dt feeds every system (main.js:222-255). Warm-up calls
  figure.update(0), terrain.update(...,0), post.update(0,...) at
  main.js:174-188, so dt 0 must stay a safe no-op everywhere.

## Cross-check verdicts on r6 disagreements

1. dt guard shape: r6 consensus wins. Guard at main.js source plus
   controller door plus both expDamp copies (camera.js:234,
   bending.js:41) plus angleDamp (controller.js:305) plus
   springDamp (camera.js:248). Current tree already landed a
   partial guard, commit 4ebf2bc per PROGRESS.md:
   `h = Math.min(Math.max(dt, 1/240), 1/30)` at controller.js:117.
   Two holes remain, verified in node: NaN dt passes straight
   through (Math.max(NaN, x) is NaN), and dt 0 becomes 1/240, so
   freezeTime frames creep the rider instead of freezing. r6 line
   numbers for controller.js run 2 lines stale since that commit.
   Input, main, camera line numbers in r6 still match.
2. Slope sign: r6-c-06 and r6-d-06 are right, r6-a/e/f/g repeat
   the code comment and get it wrong. Proof against
   heightfield.js:206-212: height rising east gives normal x
   negative; facing uphill east gives n dot f negative;
   slopeAssist = -(negative)*26 is positive. Uphill gains thrust
   today, downhill loses thrust, opposite the comment at
   controller.js:211-214. Step 8 leaves the sign untouched. A
   flip changes climb feel on every dune and earns a solo commit
   with a solo gate after riding lands.
3. Constants: freeze wins for 8b (r6-a/e/f/g, orig-06/26).
   r6-c/d and orig-16 raise SURF_MAX 19.5 to 24, thrust to 12.5,
   add W boost. speed01 divides by SURF_MAX and feeds FOV, wake,
   streaks, crouch. Tuning rides its own later commit, one value
   at a time, own gate.
4. Always-riding vs mount toggle: always-riding wins (task scope,
   r6-a/b/c/d/g). r6-e keeps right mouse mount plus wormBackY
   ground lift. That lift depends on a Step 7 worm API that does
   not exist yet. Defer mount lift to the worm step, same call
   r6-f makes with its 8c split.
5. Breach size: smallest wins. r6-a vy 8.5, gravity 22, apex
   1.6 m, air 0.77 s. r6-f vy 9+7*speed01, gravity 16, apex up
   to 8 m, air 2 s: too big for a first gate. r6-g speed-scaled
   vy sits between. Ship r6-a fixed values, tune one number at
   a time after screenshots. Speed gate speed over 3 (r6-a)
   wins over r6-g hop at rest: spawn self-start makes rest
   brief, and a standing hop reads wrong for a huge worm.
6. Spawn heading, missed by every r6 note: facing inits 0
   (controller.js:53), rig.yaw inits 2.4 (camera.js:51).
   Always-surf from frame one gives steer clamp(2.4*1.25) = 1,
   a hard 137 degree carve at 2.35 rad/s with lean and trauma
   while thrust self-starts. 8b must align facing to rig.yaw at
   spawn. One line in main.js after construction (rig at
   main.js:99, character at main.js:127): `character.facing =
   rig.yaw;`. Duplicating 2.4 inside controller.js creates a
   second source of truth, avoid it.

## Exact smallest diff: three commits, gate after each

### 8a dt NaN discipline, land first, alone

main.js:209-212, add one line after `prev = now;`:
```js
if (!(dtMs > 0)) dtMs = 0; // NaN, negative, zero all freeze
```
`!(dtMs > 0)` catches NaN since every NaN comparison is false.

controller.js:115-117, replace the landed clamp:
```js
// NaN guard: bad dt freezes the frame. Stepping with h 0 once
// poisoned lean, carve and camera roll forever.
if (!(dt > 0)) { this.footfall = false; return; }
const h = Math.min(dt, 1 / 30);
```
Early return before prevVelocity copy keeps next frame clean.
footfall clears because _gait normally clears it each frame.

camera.js:234 expDamp and bending.js:41 twin, add first lines:
```js
if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
if (!(dt > 0)) return cur;
```
First line heals already-poisoned state, per r6-b/f. Second line
makes dt 0 and NaN dt identity. angleDamp controller.js:305 gets
the `!(dt > 0)` line only. springDamp camera.js:248:
`const h = dt > 0 ? Math.min(dt, 1 / 45) : 0;`

Behaviour at healthy dt stays identical. freezeTime becomes a
true freeze. Warm-up update(0) calls stay safe no-ops.

### 8b always-riding worm feel

controller.js:58-59: `this.surf = 1; this.surfActive = true;`
controller.js:120: `this.surfActive = true; // riding is default`
main.js after line 127: `character.facing = rig.yaw;`
Constants frozen. _walkStep stays in file, dead, revert stays
easy. Right mouse binding stays, harmless, cleanup later. Zero
consumer edits. Pose, wake, contact, streaks read full surf from
frame one. A/D steer, mouse yaw steer, S brake carry over.

### 8c breach on Space

input.js struct after line 21: `breachPressed: false, // Space edge`
input.js keydown after line 94 repeat guard:
```js
if (e.code === "Space") { e.preventDefault(); input.breachPressed = true; }
```
endFrame, blur, pointerlockchange each add
`input.breachPressed = false;` beside existing clears.
Presses during freeze clear in endFrame, zero stored breach.

controller.js constructor after line 59:
`this.vy = 0; this.airborne = false; this.landed = false;`
Update after line 123 surf ease:
```js
this.landed = false;
if (input.breachPressed && !this.airborne && this.speed > 3) {
    this.airborne = true; this.vy = 8.5;
}
```
Grounding line 138 becomes:
```js
if (this.airborne) {
    this.vy -= 22 * h;
    this.position.y += this.vy * h;
    if (this.position.y <= this.groundY) {
        this.position.y = this.groundY;
        this.vy = 0; this.airborne = false; this.landed = true;
        rig.addTrauma(0.25);
    }
} else {
    this.position.y = expDamp(this.position.y, this.groundY, 26, h);
}
```
XZ surf physics keeps running in air, steering stays live.
landed gives spray, shake, audio one clean frame to read later.
Worm mesh lift and breachHeight exposure wait for Step 7 API.

## Risks

- NaN: top risk. Current clamp leaves NaN hole plus freeze
  creep, proven above. 8a closes source, division, and every
  damp site. Future title or started gate rule: skip character
  and camera updates pre-start, still render. Feeding dt 0 into
  updates stays banned even with guards, guards are depth.
  Shot mode bypass hid this bug before, gate must walk the real
  title and click path.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common stay banned as identifiers. Step 8 touches
  zero WGSL files, adds zero shader identifiers. breachPressed,
  airborne, landed, vy are JS names only.
- warmUp: zero new materials, zero new whenReady entries needed.
  Boot order main.js:173-200 untouched. Step 7 worm material
  owes its own warmUp entry plus JS uniform list plus setter.
- Stock materials: none added. Babylon StandardMaterial stays
  banned for new systems, scene has zero stock lights,
  SNOWFLOW_NOTES root cause 3.
- Spawn self-start: thrust runs with zero input, rider moves
  from frame one. Facing fix in 8b prevents spawn carve. Gate
  confirms heading, speed build, wake groove.
- Contact and wake in air: snowContact and surfWake read surf
  and speed only, trail stamps keep firing mid-breach. Accept
  for 8c, screenshot decides, airborne check is a later commit.
- Breach over crest: groundY drops under arc, landing reads
  late. Camera arm follows position.y, watch crest clipping at
  landing. Play area clamp main.js:223 touches XZ only, safe.

## Screenshot gate criteria, Anthony Chrome, player POV

8a: title held 5 s, click in, scene visible, zero black canvas.
freezeTime on 3 s, scene holds still, rider zero creep; off,
motion resumes clean. Carve hard left and right, horizon returns
level after release. Console zero errors.
8b: spawn shot, rider in surf stance, zero mouse button held,
heading matches camera, speed building, wake groove behind.
Carve left and right at speed, lean visible, groove curves.
S brake scrubs speed. Five minutes mixed play, zero black frames.
8c: Space at speed, three shots: launch, apex with clear air
under rider, landing with groove resuming. Space at standstill:
zero hop. Held Space: one breach only. Space during freeze:
zero breach on unfreeze.

## Revert point

Last green commit before Step 8, named in the 8a commit message.
Chain today: Step 2b plus Step 3 gate PASSED, Steps 4a/5/6
pushing, Step 7 worm still ahead, so revert target is the
Step 7 green commit once it exists. 8a, 8b, 8c each own commit,
own push, own gate. Gate failure reverts that one commit only.
8a is safe to keep even if 8b or 8c revert.
