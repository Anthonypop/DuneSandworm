# r8-057 Step 8 riding: mount the rider on the worm

Scope: proposal only. Zero source files edited by this note.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-061-8-riding.md,
r7-065-8-riding.md, plus live tree code: src/character/controller.js,
src/character/figure.js, src/core/camera.js, src/core/input.js,
src/main.js, src/worm/worm.js, src/worm/wormGeometry.js.

State at read time, per PROGRESS.md round 8 lines: Steps 4a, 5, 6 gate
PASSED Dec 20 19:19 to 19:22 HKT. Step 4b scarf commit eda2679 pushed.
Step 7a worm beauty 62bbbad, 7b shadow 4a49a5f, 7c prepass 71655e6
pushed. Step 8 riding pushing: worm head tracks ahead of the rider,
spine from path history, undulation, mouth opens with speed, NaN guards
on every write. Gate pending.

Gap this note closes: the worm now follows the rider, and the rider
still walks on the sand at ground height. Riding needs one mount diff:
pin surf at 1 and lift rider plus camera pivot onto the worm back.

## Teach-back: original mechanism

Controller, src/character/controller.js:
- Constants lines 27 to 35: WALK_SPEED 2.5, RUN_SPEED 5.4,
  SURF_MAX 19.5, SURF_THRUST 11.0, SURF_DRAG 0.42, SURF_TURN 2.35,
  SURF_GRIP 7.5. All values stay frozen in this diff.
- State lines 57 to 58: surf starts 0, surfActive starts false.
  Line 123: surfActive reads input.surf each frame. Input lines 68 to
  75 in src/core/input.js: surf is right mouse held.
- Line 126: surf eases toward 1 at rate 2.6, toward 0 at rate 3.4,
  through expDamp from camera.js line 234.
- Lines 130 to 131: surf past 0.5 runs _surfStep, else _walkStep.
- _surfStep lines 190 to 243: steer is moveX times 0.85 plus
  angleDelta(facing, rig.yaw) times 1.25, clamped -1 to 1. Facing turns
  at steer times SURF_TURN times h. Thrust is SURF_THRUST plus slope
  assist, slope assist is terrain normal dot forward times -26. S key
  subtracts 14. Thrust runs every surf frame with zero key input, so
  surf pinned at 1 gives always-riding for free. Lateral grip bleeds
  sideways velocity at SURF_GRIP rate. Drag plus hard cap SURF_MAX.
- Lines 134 to 141: XZ integrates velocity times h, heightAt samples
  the new spot, position.y eases to groundY at rate 26.
- Lines 144 to 155: acceleration is velocity delta over h, the only dt
  division in the tree. Lean and carve damp from lateral acceleration.
  Camera roll reads lean at camera.js lines 147 to 148.
- Surf consumers read the surf field: figure pose, snowContact trail,
  surfWake groove, overlay readout. Pinning surf at 1 keeps every
  consumer working with zero edits in those files.

Figure grounding trap, src/character/figure.js:
- Line 285: rootY is groundY minus sink plus hipY plus bob, with
  groundY sampled from terrain.heightAt at rider XZ. The figure ignores
  controller.position.y. Line 451: surf foot target sy is heightAt
  minus sink. Lifting controller Y alone lifts the camera pivot and
  leaves feet on sand. The lift must land in figure.js in the same
  commit as the controller change. Sink at surf 1 damps to 0.10,
  line 278. Arm surf targets lines 573 to 584 derive from shoulder
  position, so arms follow the root lift with zero extra lines.

Worm geometry at the rider station, live tree:
- worm.js _headTarget lines 165 to 172: head sits 11 m ahead of the
  rider along facing, spine y is terrain height plus 1.05.
- Rider station arc is therefore near 11 m. wormGeometry.js radius
  profile: arc 6 gives 2.45, arc 12 gives 2.30, so arc 11 gives about
  2.33. Worm top at the rider is terrain plus 1.05 plus 2.33, about
  terrain plus 3.38.
- Undulation in _writeSpine: lateral sway up to 0.43 m at arc 11,
  vertical sway up to 0.10 m. Feet will float or sink up to about
  0.14 m against the moving back. Accept for this gate. Reading the
  live spine station is a later polish diff.
- Camera, camera.js lines 57 to 65: yaw starts 2.4, distance 6.2,
  pivotHeight 1.62. Controller facing starts 0. Always-riding exposes
  the gap on frame one: steer clamps full, worm swerves at 2.35 rad/s
  until facing meets yaw. Spawn alignment fixes it in one line.
- Camera pivot reads controller.position.y plus pivotHeight, lines 125
  to 127. With rideLift in position.y, camera sits near terrain plus
  3.30 plus 1.62, clear above the worm top at 3.38. Ground lift arm
  check lines 182 to 199 still samples terrain and stays harmless.

## Exact smallest next diff: Step 8b mount, one commit

Land after the Step 8 worm-tracking gate passes. Three files, nine
lines touched, zero WGSL, zero new materials, zero new uniforms.

File src/character/controller.js:
- Line 57: this.surf = 0 becomes this.surf = 1.
- Line 58: this.surfActive = false becomes this.surfActive = true.
- After line 58 add: this.rideLift = 3.30; // feet on worm back, arc 11
- Line 120 dt guard, replace the clamp line:
  Old: const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
  New: const h = Number.isFinite(dt) && dt > 0
           ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 0;
       if (h === 0) { this.footfall = false; return; }
- Line 123: this.surfActive = input.surf becomes
  this.surfActive = true; // worm riding is the default state
- Line 141: this.position.y = expDamp(this.position.y, this.groundY, 26, h)
  becomes target this.groundY + this.rideLift, rate 26 and h unchanged.

File src/character/figure.js:
- Line 285: const rootY = groundY - this.sink + this.hipY + this.bob;
  becomes the same line plus + ch.rideLift at the end.
- Line 451: const sy = this.terrain.heightAt(sx, sz) - this.sink;
  becomes the same line plus + ch.rideLift at the end.
- Feet math check: sy lands at terrain minus 0.10 sink plus 3.30,
  terrain plus 3.20, about 0.18 m sunk into the back at top 3.38.
  Sunk reads planted. Floating reads broken. Tune rideLift by 0.05
  steps after gate shots, one value per commit.

File src/main.js:
- After character.position.y = terrain.heightAt(0, 0) near line 126,
  add two lines:
  character.position.y += character.rideLift;
  character.facing = rig.yaw; // spawn aligned, zero first-frame swerve
- dt source guard near line 211, add before the cap line:
  if (!(dtMs > 0)) dtMs = 0;
  The !(dtMs > 0) form catches NaN, negative and zero in one test.
  freezeTime still feeds dt 0 on purpose, and the controller guard
  above freezes physics cleanly on dt 0.

Held fixed on purpose: _walkStep stays in tree as revert path. Right
mouse surf binding stays in input.js, harmless. W key stays inert,
thrust is unconditional, S brakes, A/D plus mouse steer. Hint text in
index.html line 178 stays for this gate; hint copy gets its own UI
commit. Breach on Space stays a later commit, after mount passes.

## NaN guards

- Spine guard already landed in worm.js: update validates dt, position,
  facing and speed with Number.isFinite before any history write,
  lines 224 to 232. _upload scans the full texture data with
  _scanFinite and reseeds once, then hides the mesh and warns once,
  lines 151 to 164. Keep this shape. Every new spine write goes
  through _upload, never direct dataTex.update.
- Controller guard in this diff closes the two holes in commit 4ebf2bc:
  NaN dt passed through Math.max and Math.min untouched, and dt 0
  stepped physics at h 1/240 every frozen frame. Division at lines 144
  to 145 now runs only with h above 0.
- expDamp camera.js lines 234 to 236 passes NaN cur, target or dt
  straight through, and NaN sticks forever. Add as first lines:
  if (!Number.isFinite(cur)) return Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(target) || !Number.isFinite(dt) || dt <= 0) return cur;
  Same two lines in figure.js damp near line 159 and bending.js
  expDamp near line 41. Land these in the same commit; healthy-dt
  behaviour stays identical.
- rideLift is a constant 3.30, finite by construction. Zero new
  division anywhere in this diff.

## Gate screenshots needed, Anthony Chrome, player POV

Build success and HUD state count for zero. Screenshot decides.
1. Fresh load, wait 10 s, click in, zero keys for 3 s. Rider stands on
   the worm back in full surf pose from frame one, feet planted on the
   back, worm head and mouth visible ahead, straight launch, zero
   spawn swerve, wake groove behind once speed passes 1.6.
2. Carve A then D at speed. Lean and camera bank visible, worm body
   curves through the turn, feet stay on the back, horizon recovers
   level after release. Roll NaN shows here first.
3. Hold S at speed, then release. Speed scrubs, rider stays mounted,
   thrust resumes on release.
4. Right mouse press and release changes nothing. Five minutes mixed
   riding: zero black frames, zero console errors, rider never sinks
   through the back on a crest or floats clear in a trough by more
   than a boot height.

## Risks

- NaN dt, top risk. One bad frame poisons lean, carve and camera roll
  for the session: black canvas, live HUD. Guards above close source,
  division site and all three damp copies. Shot mode bypass hid this
  class before, so gate shots use the real load, wait, click path.
- Rider split from worm: figure grounds from heightAt and ignores
  controller.position.y. Root lift plus foot lift ship in the same
  commit as the controller lift. Splitting halves across commits
  guarantees a floating camera over a grounded rider.
- Feet against undulation: sway moves the back up to about 0.14 m
  under fixed feet. Gate shot 2 decides. Fix shape if it reads wrong:
  worm exposes spine station Y at arc 11, figure reads it, rideLift
  becomes dynamic. Own commit, own gate.
- Head framing: head sits 11 m ahead, camera distance 6.2, pitch 0.17.
  Mouth may sit low in frame or under the rider. Gate shot 1 decides.
  Fix shape: distanceTarget or pitch value change, values only.
- Spawn runaway: thrust starts at load, before pointer lock. Rider
  travels during title wait. Play area clamp in main.js line 223 keeps
  XZ inside bounds. Gate shot after the 10 s wait decides whether a
  started flag must gate thrust. Fix shape: surfActive true only after
  first click, one line, own commit.
- Reserved WGSL words stay banned as identifiers: patch, filter, pass,
  sample, type, match, move, final, common. This diff touches zero
  WGSL files. rideLift is a JS name only.
- warmUp: zero new materials, so the warmUp list in main.js stays
  byte-identical and zero new whenReady gate is owed. Worm material,
  depth mats and prepass mat already warm up in worm.js warmUp.
- Stock materials: zero added. Babylon StandardMaterial stays banned
  for new systems in a scene with zero stock lights.

## Revert point

Revert base: the Step 8 worm-tracking commit, once its gate passes.
Name it in the 8b commit message. Known anchors from PROGRESS.md:
Step 7c prepass 71655e6, Step 7b shadow 4a49a5f, Step 7a beauty
62bbbad, Step 4b scarf eda2679. Gate failure reverts this single 8b
commit and keeps worm tracking green. Revert restores surf 0 spawn,
walk mode and ground-height rider exactly, since _walkStep never left
the tree and rideLift defaults out with the commit.

Top recommendation: land 8b mount as one commit, surf pinned at 1 plus
rideLift 3.30 in controller, figure root and feet, spawn facing aligned
to rig.yaw, dt guards included, then gate on feet planted on the back
in a carve.
