# r8-052 Step 8 riding: lock-gated surf pin

Scope: smallest Step 8 diff after the 7c prepass gate. Proposal only.
Zero source files edited by this note.

Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-061 and r7-065 riding
notes, plus current tree line by line: src/character/controller.js,
src/core/input.js, src/core/camera.js helpers, src/main.js boot and loop,
src/character/figure.js grounding, src/worm/worm.js spine and guards,
src/shaders/lib/worm.wgsl skin point.

State now: Steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19 to
19:22 HKT. Step 4b scarf commit eda2679 pushed, gate pending. Worm 7a
commit 62bbbad, 7b commit 4a49a5f, 7c prepass pushing, gates pending.
Step 8 waits for the 7c gate, per the one system rule.

## Teach-back: original mechanism

Surf physics already is the riding physics. Constants controller.js
lines 27 to 35: SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG 0.42,
SURF_TURN 2.35 rad/s, SURF_GRIP 7.5. Frozen through Step 8.

update(dt, rig) lines 116 to 156: h clamps dt into 1/240 to 1/30.
surfActive copies input.surf, the right mouse held flag from input.js
lines 68 to 75. surf eases toward 1 at rate 2.6, toward 0 at rate 3.4,
through expDamp camera.js line 234. Physics picks _surfStep when surf
passes 0.5, else _walkStep. XZ integrates velocity times h. position.y
eases to terrain groundY at rate 26, so the rider glues to the sand.
Acceleration equals velocity delta over h, lines 144 to 145, the only
dt division in the tree. Lean and carve damp from lateral acceleration.
Camera roll reads lean, camera.js lines 147 to 148.

_surfStep lines 190 to 243: steer equals moveX times 0.85 plus
angleDelta(facing, rig.yaw) times 1.25, clamped to -1..1. Facing turns
at steer times SURF_TURN times h, so mouse yaw drift steers and A/D
steer directly. Thrust equals SURF_THRUST plus slopeAssist, where
slopeAssist reads terrain normal dot forward times -26. Thrust is
unconditional. W does nothing in surf. S subtracts 14 and scrubs speed.
Lateral grip bleeds sideways velocity at SURF_GRIP. Drag plus the hard
SURF_MAX cap set top speed. Every surf consumer keys off the surf
field: figure pose, contact trail, wake groove, streaks, carve lean,
camera bank. Pinning surf keeps every consumer working with zero edits
in those files. Rename nothing, pin the blend.

Two traps decide the diff shape:

1. The loop runs before the click. main.js line 210 starts the render
loop, loading.done comes after, and click only takes pointer lock
(input.js lines 44 to 46). Walk mode idles safely at spawn. Surf thrust
is unconditional, so a plain surf pin launches the rider during the
title wait and leaves the parked worm behind. The pin must wait for
pointer lock.
2. Spawn heading mismatch. Controller facing starts 0, line 51. Camera
yaw starts 2.4 rad, camera.js line 57. Steer clamps full right on frame
one and the rider swerves at 2.35 rad/s until facing meets camera yaw.
Worm seedSpine reads facing at warmUp, worm.js lines 100 to 105, so
aligning facing before worm creation also parks the worm head ahead of
the camera view, 20 m ahead and 7 m to the side.

Figure grounding trap stays parked for the spine-follow slice:
figure.js rootY samples terrain.heightAt and ignores
controller.position.y, and surf foot targets sample heightAt too.
Lifting the rider onto the worm back needs figure lift wired in the
same commit as any y change. This diff changes zero y values.

## Exact smallest next diff: Step 8a, two files, five lines

Land after the 7c gate passes. Own commit, own push, own gate.

src/main.js, after line 130 (character.position.y set):
  Add: character.facing = rig.yaw; // spawn aligned, worm seeds ahead

src/character/controller.js line 122:
  Old: this.surfActive = input.surf;
  New: this.surfActive = input.locked; // riding starts on click, holds on unlock

src/character/controller.js line 120, dt guard (see NaN section):
  Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
  New: const h = Number.isFinite(dt) && dt > 0
           ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 0;
       if (h === 0) { this.footfall = false; return; }

src/main.js line 215 area, dt source guard:
  Old: if (dtMs > 100) dtMs = 100;
  New: if (!(dtMs > 0)) dtMs = 0;
       if (dtMs > 100) dtMs = 100;

Behaviour after the diff: title wait holds the rider at spawn in walk
pose, worm parked ahead in view. Click locks the pointer, surf eases
0 to 1 at rate 2.6, physics switches at 0.5 in about 0.27 s, thrust
accelerates from rest along camera yaw, carve speed in about a second.
A/D and mouse steer, S brakes, right mouse becomes inert, unlock
eases surf back down and the rider glides to a stop. _walkStep stays
in the tree as the revert path. Constants, hint text, WGSL, materials
and warmUp list stay untouched. Hint copy gets its own UI commit.

The worm stays parked in 8a on purpose. Riding physics proves first
with the worm as a landmark. Spine follow is 8b, its own commit:
head station chases a point ahead of the rider, stations trail through
a position history ring, rider lift lands in figure.js in that same
commit. Breach on Space is 8c, after 8b passes.

## NaN guards

Current hole: Math.max(NaN, x) returns NaN, so NaN dt gives NaN h,
acceleration divides by NaN, lean and carve damp toward NaN, camera
roll inherits NaN, canvas goes black with the HUD live. That chain is
SNOWFLOW_NOTES.md root cause 1. dt 0 under freezeTime becomes h 1/240
and physics creeps about 0.08 m per frame at SURF_MAX. The 8a lines
above close both: main.js catches NaN, negative and zero dtMs at the
source, controller returns early on h 0 with footfall cleared, healthy
dt behaviour stays byte-identical, the 1/240 floor keeps guard commit
4ebf2bc intent for tiny positive dt.

expDamp camera.js line 234 passes NaN cur, target or dt straight
through and NaN sticks forever. With the two source guards, dt reaching
expDamp is always finite and non-negative, and surf, lean, carve start
finite. Hardening expDamp itself is a safe follow-up line set, r7-061
has the exact text. Keep it out of 8a to hold the diff at five lines,
or fold it in only if the CEO wants one guard commit total.

Spine NaN guard for 8b, mandatory design, building on worm.js today:
seedSpine already falls back on non-finite facing, position and height,
_scanFinite sweeps the whole texture array, _upload reseeds once then
hides the mesh and warns once, update skips integration on bad dt and
reseeds on a teleport past 400 m. The 8b history write must validate
controller position, facing and speed with Number.isFinite before any
station write, keep the last good spine on a bad frame, and keep the
_upload scan as the final gate before dataTex.update. Shader side
already guards: wormSafeAxis falls back on near-zero axes, scale
clamps 0.05 to 2.0, spineT clamps 0 to 1. Zero new divisions anywhere.

## Gate screenshots needed, Anthony Chrome, player POV

1. Load, wait 10 s on the title, shot before click: rider at spawn,
worm ahead in frame, zero drift from spawn, zero black canvas.
2. Click in, zero keys, 3 s: surf pose, straight launch along camera
yaw, wake groove behind, zero spawn swerve, worm still in view early.
3. Carve A then D at speed: lean and camera bank visible, groove
curves, horizon level after release. Roll NaN shows here first.
4. Hold S at speed, release: speed scrubs, pose holds, thrust resumes.
Right mouse press and release changes nothing.
5. Esc unlock, wait 3 s, click back in: rider glides down, relock
resumes riding clean, zero jump, zero black frame, console clean.

## Risks

- Title drift if the lock gate misses: shot 1 catches it, one line fix.
- Unlock glide surprises players mid-carve. Gate shot 5 judges feel.
  A started latch is the fallback if glide reads wrong.
- Rider leaves the parked worm behind within seconds. Expected in 8a,
  spine follow is 8b. Gate judges physics and pose only.
- W inert and the worm never fully stops while locked. S scrubs to a
  crawl, slope can stall a climb. Gate play confirms feel before any
  thrust gating gets proposed.
- Reserved WGSL words stay banned as identifiers. This diff touches
  zero WGSL files and adds zero shader identifiers. Risk stays zero
  while scope holds.
- Zero new materials, so the warmUp list main.js lines 173 to 203
  stays unchanged and zero new whenReady gate is owed. Stock materials
  stay banned for new systems, SNOWFLOW_NOTES.md root cause 3.
- Shot mode bypass hid the black scene before. Gate shots must use the
  real load, wait, click path.

## Revert point

Last gate-passed green: Steps 4a, 5, 6, gate passed Dec 20 19:19 to
19:22 HKT. Step 4b commit eda2679 and worm 7a 62bbbad, 7b 4a49a5f,
7c prepass land and pass gates before Step 8 starts. The 7c green
commit becomes the Step 8 revert base, named in the 8a commit message.
Any 8a gate failure reverts that single commit. Revert restores right
mouse surf and walk spawn exactly, since _walkStep never left the tree
and every added line is inert at healthy dt.
