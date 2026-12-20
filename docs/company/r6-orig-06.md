# R6 Orig-06: Step 8 riding, dt guard, breach on Space

Scope: review and exact small diff proposal. No source edited.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r4-24-riding.md,
r5-11-movement.md, r5x-c04-breach.md, r5x-c06-mount.md,
r5x-e01-riding-controls.md. Original code reread in
snowflow-reference: character/controller.js, core/input.js,
core/camera.js, main.js. Clean tree copies of controller, input
and main match the reference byte for byte today. Clean tree has
no worm body and no breach yet. Step 2 gate still pending.

## Verdict

Split Step 8 into three landings, each own commit and gate.
8a dt guard: go first, alone. 8b always riding: go after the
Step 2 screenshot gate passes. 8c breach: hold until the worm
body and rider mount exist, since the figure grounds itself
from heightAt and a lifted controller leaves the rider on sand
(r5x-c06). Physics can land earlier only with that known visual
gap written into the gate.

## Teach-back: original surf state

- Input: right mouse held sets input.surf (input.js lines 21,
  68 to 75). Blur and pointer unlock clear it (lines 52 to 57,
  109 to 113). A/D feed moveX, W/S feed moveZ, unit disc
  (lines 125 to 143). No Space key exists anywhere.
- Blend and switch: surf eases toward held state at rate 2.6 in
  and 3.4 out (controller.js line 121). Physics switches hard
  at surf above 0.5 (line 126). Pose, wake and contact blend
  across the full 0 to 1 range.
- Surf step order (lines 190 to 242): steer, trauma, slope,
  thrust, lateral grip, drag, hard cap. Steer blends A/D at
  0.85 with camera yaw lead at 1.25, turn rate 2.35 rad/s.
  Thrust 11.0 plus slope assist, S cuts thrust by 14, W and
  Shift do nothing. Grip deletes lateral velocity at rate 7.5.
  Cap SURF_MAX 19.5 is the real top speed; flat terminal speed
  from drag alone sits near 34.7. Thrust runs at standstill,
  so surf self-starts. That self-start becomes worm cruise.
- Grounding: position.y eases to groundY at rate 26 (line 136).
  velocity.y stays unwritten. No airborne state exists. The
  dead velocity.y channel plus line 136 form the breach seam.
- Bookkeeping (lines 139 to 155): speed, speed01 over 19.5,
  acceleration from velocity delta over h, lean and carve from
  lateral acceleration, streaks, gait. Gait stepping needs
  surf at or below 0.5, so always riding silences footfalls
  with zero gait edits.
- Slope sign caution: r4-24 and r5-11 disagree on slopeAssist
  sign at line 212. Normal maths sides with r4-24: downhill
  facing gives negative assist today. Keep the sign out of
  Step 8. Give it a lone diff and a dune face gate later.
- Spawn trap: facing starts 0 (line 53), camera yaw starts 2.4
  (camera.js line 51). Yaw lead steer clamps to full right.
  Walk mode hides this today. Always riding exposes it on
  frame one, so 8b seeds facing from rig yaw.

## Teach-back: dt and NaN

- main.js lines 209 to 212 cap dtMs at 100, freezeTime forces
  dt 0. Warm-up passes literal 0 to terrain, figure, spray and
  post (lines 174 to 186). dt 0 is a legal input by design.
- controller.js line 115 clamps h above at 1/30 only. Lines
  142 to 143 divide by h. dt 0 gives 0/0 NaN acceleration,
  NaN leanWant, NaN lean and carve through expDamp. Scalar
  Clamp passes NaN through. expDamp keeps a NaN current value
  NaN forever (camera.js lines 234 to 236). Camera roll reads
  lean, view matrix goes NaN, canvas goes black, DOM HUD
  stays live. SNOWFLOW_NOTES root cause 1, confirmed in r5-11.
- NaN dt spreads wider: h NaN, surf NaN, position NaN. Negative
  dt runs integration backwards and grip amplifies lateral
  velocity. angleDelta while loops hang on Infinity input
  (lines 295 to 300).
- Other h clamps share the upper-only shape: cloth.js line
  369, figure.js line 233, camera.js line 248, particles.js
  line 193, ribbon.js lines 248 and 345. expDamp exists twice:
  camera.js line 234 and spells/bending.js line 41.

## Exact diff 8a: dt guard everywhere

File src/main.js, lines 209 to 212.
Old: `if (dtMs > 100) dtMs = 100;` then dt from freezeTime.
New, inserted before the cap line:
`if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0;`
Freeze and cap lines stay unchanged.

File src/character/controller.js, line 114 area.
Old: `update(dt, rig) { const h = Math.min(dt, 1 / 30);`
New first lines inside update:
`if (!Number.isFinite(dt) || dt <= 0) { this.footfall = false; return; }`
h line stays. Behaviour for finite positive dt stays identical.

File src/core/camera.js lines 234 to 236 and
src/spells/bending.js line 41 area, expDamp body.
Old: `return target + (cur - target) * Math.exp(-rate * dt);`
New: `if (!Number.isFinite(dt) || dt <= 0) return cur;` then
the old return. Guard covers callers main never sanitises.
A NaN target still poisons, so the controller door guard
above stays the primary fix.

File src/character/controller.js lines 295 to 305.
angleDelta gains first line:
`if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;`
angleDamp gains: `if (!Number.isFinite(dt) || dt <= 0) return cur;`

Files cloth.js 369, figure.js 233, particles.js 193.
Old: `const h = Math.min(dt, 1 / 30);` (cloth uses let)
New: `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 30) : 0;`
Same shape at camera.js 248 with 1 / 45, ribbon.js 248 and
345 with 1 / 60. Warm-up dt 0 stays a safe no-op everywhere.

## Exact diff 8b: surf state to worm riding

File src/character/controller.js constructor.
Line 58 old `this.surf = 0;` new `this.surf = 1;`
Line 59 old `this.surfActive = false;` new `this.surfActive = true;`
Line 95 area old `this.stepping = true;` new `this.stepping = false;`
Line 118 old `this.surfActive = input.surf;`
new `this.surfActive = true;`
Line 121 blend line stays; surf pins at 1. Walk step and gait
code stay in place, unreachable, ready for instant revert.
Constants stay frozen this landing: SURF_MAX 19.5, thrust
11.0, turn 2.35, grip 7.5. Speed tuning gets a later diff.

File src/main.js line 129 area, after position.y seed.
Add one line: `character.facing = rig.yaw;`
Spawn ride goes straight until the player steers. Right mouse
frees up for a later steer-hold or hook action.

## Exact diff 8c: breach on Space

File src/core/input.js.
Line 21 area add: `breachPressed: false, // Space edge`
Keydown handler after the repeat guard at line 94 add:
`if (e.code === "Space") { e.preventDefault(); input.breachPressed = true; }`
Repeat guard gives one launch per press, held Space included.
endFrame lines 146 to 151 add `input.breachPressed = false;`
Blur and unlock blocks add the same clear line.

File src/character/controller.js.
Constructor add fields: airborne false, breachHeight 0,
landedPulse false, _breachVelY 0, _breachAge 0,
_breachCooldown 0, _breachBuffer 0. Constants near line 36:
BREACH_GRAVITY 16, BREACH_VY_MIN 9, BREACH_VY_GAIN 7.
In update, after the 8a guard: landedPulse set false, buffer
and cooldown decay by h, breachPressed true sets buffer 0.15.
Launch check before the surf step: buffer above 0, airborne
false, cooldown at 0, surf above 0.5, input.locked true.
On launch: airborne true, _breachAge 0, buffer 0,
_breachVelY = 9 + 7 * speed01, rig.addTrauma(0.12).
Apex 2.5 m at rest pace to 8.0 m at cap, airtime 1.1 to 2.0 s
(r5x-c04 numbers, kept).
Line 136 old Y ease becomes a branch. Grounded keeps the old
ease line. Airborne runs: age plus h, _breachVelY minus
16 * h, position.y plus _breachVelY * h, breachHeight =
position.y minus groundY. Landing check: age above 0.25 and
position.y at or below groundY. On landing: position.y =
groundY, velocity.y 0, airborne false, breachHeight 0,
landedPulse true, cooldown 0.25, trauma 0.2 plus impact.
velocity.y mirrors _breachVelY while airborne for cloth and
camera readers.
Surf step edits, two conditions only: slopeAssist forced 0
while airborne, S thrust cut skipped while airborne. Steer,
grip, drag and cap keep running, so momentum reads continuous
across launch and landing. Dive, thrust scaling and grip
scaling wait for a tuning diff with screenshots in hand.

## Risks

- NaN dt: covered at main, controller door, both expDamp
  copies, angle helpers and every h clamp. Residual risk sits
  in state poisoned before the guard lands; prevention only,
  recovery needs a respawn step. New breach timers decay by
  guarded h only, never divide by h or speed.
- Reserved WGSL words: this diff adds zero shader code and
  zero identifiers named patch, filter, pass or sample. Any
  later worm or breach pose shader follows the same ban list
  in SNOWFLOW_NOTES, plus uniform list and setter in lockstep.
- Stock materials: none added. Worm body must use custom WGSL
  per the safe diff rules; Babylon StandardMaterial in a scene
  with zero stock lights stays banned for new systems.
- warmUp: no new material, so no new whenReady gate. Warm-up
  dt 0 calls stay safe under 8a. A future worm material joins
  the warmUp block in main.js lines 173 to 189 behind the
  loading screen, with figure pose seeded at mount height so
  cloth settles on the back (r5x-c06).
- Feel risks: spawn self-start surprises on load, yaw lead
  steering fights free look, breach apex 8 m may dwarf the
  worm body once it exists. Each reads from screenshots, each
  tunes in a lone numeric diff.
- Order risk: 8c before worm mount shows rider separation.
  Sequence in the verdict avoids shipping that frame.

## Screenshot gate criteria

Player POV in Anthony Chrome, normal load, no shot parameter.
1. 8a: ride at speed, toggle Freeze time on for seconds, off,
   carve hard. Scene stays lit, lean and camera bank respond.
   Console lean, carve and camera roll all finite.
2. 8b: spawn frame shows rider in surf stance, ride starts
   straight, no full-right carve, no leg gait blur. A/D carve
   both ways, S scrubs speed, release of right mouse changes
   nothing. Wake, streaks and FOV read at cap speed.
3. 8c: Space at cruise shows worm clear of sand at rise, peak
   and touchdown, rider glued to the back, trench gap behind,
   landing settle visible. Held Space launches once. Space on
   title or before pointer lock launches nothing. Buffered
   press just before touchdown chains one more breach.
4. Every gate: terrain, sky, shadows and HUD match the last
   green shot apart from the intended change. Build success
   alone never passes a gate.

## Revert point

Last green: Step 1 commit 25e6800, Step 2 pushed commit
538e17a with gate pending (PROGRESS.md). Land 8a, 8b, 8c as
separate commits after the Step 2 gate. Any break reverts the
single landing to the prior green commit. 8a changes nothing
for finite positive dt and should never need reverting.
