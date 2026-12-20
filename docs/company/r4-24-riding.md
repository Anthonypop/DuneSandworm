# Employee 24, Riding Mechanics, Round 4

Scope: step 3f small diff on the surf state in `src/character/controller.js`.
Status: proposal only. No code edited. Gate: step 3f screenshot in Anthony
Chrome, plus the play checks at the end of this file. Revert point: last green
commit before step 3f, per COMPANY.md.

Files read line by line or in the relevant sections:

- `COMPANY.md` (roster row 24, step order, revert discipline)
- `src/character/controller.js` (all 305 lines, the owned file)
- `src/core/input.js` (surf input source)
- `src/core/camera.js` (`expDamp`, `rig.yaw`, `addTrauma`, lean and speed01 use)
- `src/main.js` lines 203 to 283 (dt source, frame order)
- `src/terrain/heightfield.js` `heightAt`, `normalAt`, `clampToPlayArea`
- Consumers found by grep: `src/character/figure.js`,
  `src/character/snowContact.js`, `src/vfx/surfWake.js`, `src/ui/overlay.js`,
  `src/post/postChain.js` via `main.js`

## Surf mechanics map

### State the controller owns (constructor, lines 45 to 108)

| Field | Meaning | Surf relevance |
|---|---|---|
| `position`, `velocity` | world position, velocity | velocity is XZ only in practice; `velocity.y` is never written after init |
| `prevVelocity`, `acceleration` | per frame delta, divided by h | feeds lean, carve, figure pitch |
| `facing` | yaw in radians, unbounded | surf steering integrates into it directly |
| `speed`, `speed01` | XZ speed, speed over `SURF_MAX` clamped 0 to 1 | camera FOV and lead, figure crouch, wake, streaks |
| `surf` | eased blend, 0 walk, 1 full surf | pose, contact, wake, streaks all read this |
| `surfActive` | raw held state this frame | only read inside the controller |
| `lean`, `carve` | signed, right positive, from lateral acceleration | figure roll and arms, camera bank, wake shape, contact stamp |
| `streak01` | speed streak strength | post chain, via `main.js` line 238 |
| `stepping`, `footfall`, `footIndex`, `footPos`, `footImpact` | gait outputs | suppressed while surfing or running out |
| `groundY`, `groundNormal` | terrain sample under the character | grounding, figure and contact read the position it produces |

Module constants, lines 27 to 39: walk 2.5 m/s, run 5.4 m/s, walk accel 26,
walk decel 30. Surf: `SURF_MAX` 19.5, `SURF_THRUST` 11.0, `SURF_DRAG` 0.42,
`SURF_TURN` 2.35 rad/s, `SURF_GRIP` 7.5. Five scratch `Vector3` objects at
lines 21 to 25, zero per frame allocation in this file.

### Frame order (`update`, lines 114 to 156)

1. Line 115: `h = Math.min(dt, 1/30)`. Long frames slow the character down
   relative to wall time. There is no lower bound and no finite check. This is
   the dt hazard covered below.
2. Lines 117 to 118: snapshot `prevVelocity`, copy `input.surf` into
   `surfActive`.
3. Line 121: ease `surf` toward 1 at rate 2.6 while held, toward 0 at rate
   3.4 on release, via `expDamp` from `camera.js` line 234:
   `target + (cur - target) * exp(-rate * dt)`. Crossing the 0.5 mode switch
   takes ln(2)/2.6 = 0.27 s entering and ln(2)/3.4 = 0.20 s leaving.
4. Lines 123 to 124: camera flat forward and right into scratch vectors.
   The walk step uses them. The surf step ignores them and steers from
   `rig.yaw` plus A/D.
5. Lines 126 to 127: hard mode switch at `surf > 0.5`. Pose and contact
   blend smoothly across the whole 0 to 1 range, physics switches once.
   During the first 0.27 s of holding surf, the walk step still runs, so
   releasing WASD while pressing surf brakes at walk decel 30 before surf
   thrust starts. During exit run-out, the walk step brakes at 30 m/s^2
   with no input, so top speed bleeds off in about 0.65 s. Holding W on exit
   clamps velocity toward run speed at 26 m/s^2. Exit braking is the
   strongest deceleration in the file.
6. Lines 130 to 136: integrate XZ, sample `heightAt` and `normalAt` at the
   new position, ease `position.y` toward `groundY` at rate 26. The character
   is glued to terrain height. There is no airborne state and no jump.
   `main.js` line 223 then clamps XZ to the play area.
7. Lines 139 to 153: bookkeeping. `speed` and `speed01` refresh here, which
   means `_surfStep` reads last frame speed for its camera trauma load.
   Acceleration is the velocity delta over h (lines 142 to 143, the dt zero
   division). Lean target is lateral acceleration over 26, clamped to -1..1,
   scaled by `0.35 + 0.65 * surf`, eased at rate 6.5. Carve eases toward the
   same target at rate 9, so carve leads lean. Streaks are
   `surf * clamp((speed - 7) / 11)`, full at 18 m/s.
8. Line 155: `_gait(h)`, lines 248 to 289. Stepping requires
   `surf <= 0.5` and `speed <= 6.48`. Above that, gait phase resets to 0 and
   no footfall fires. This guard is what stops leg blur during surf run-out.

### Surf step (`_surfStep`, lines 190 to 242)

1. Steering, lines 192 to 197: `steer = clamp(moveX * 0.85 +
   angleDelta(facing, rig.yaw) * 1.25, -1, 1)`, then
   `facing += steer * SURF_TURN * h`. Mouse yaw pulls facing toward camera
   yaw. A/D adds direct steer. `main.js` runs `character.update` at line 222
   before `rig.update` at line 232, so `rig.yaw` here is last frame camera
   yaw. One frame of steering lag is baked into the original.
2. Camera trauma, lines 204 to 205: load is `|steer| * speed / SURF_MAX`
   using last frame speed. Above 0.25 it adds trauma as a rate. Only hard
   carving at speed shakes the camera.
3. Forward vector, lines 207 to 208: `fx = sin(facing)`, `fz = cos(facing)`.
   Right vector at lines 222 to 223 and 146 to 147: `rx = cos(facing)`,
   `rz = -sin(facing)`. Same convention in figure and contact.
4. Slope, lines 211 to 212: sample terrain normal at the pre-integrate
   position, `slopeAssist = -(n.x * fx + n.z * fz) * 26`. Sign problem
   detailed in the next section.
5. Thrust, lines 214 to 218: `thrust = SURF_THRUST + slopeAssist`, minus 14
   while S is held (`moveZ < 0`, any negative value, diagonals included
   because `pollInput` normalises to a unit disc). W does nothing in surf.
   Shift does nothing in surf. Velocity gains `forward * thrust * h`.
   Thrust applies even at standstill, so surf self-starts from rest with no
   W input. That is the mount behaviour step 3f inherits.
6. Lateral grip, lines 222 to 227: project velocity onto right, remove
   `min(1, SURF_GRIP * h)` of the lateral part. At 60 fps that is 12.5
   percent per frame. The residual lateral velocity is the drift.
7. Drag and cap, lines 230 to 241: drag deceleration is
   `0.42 * s^2 * 0.02 + 0.9`, applied as a speed scale. Then a hard cap
   scales velocity to `SURF_MAX`. Note the cap runs even when h is 0, and
   the drag scale uses speed sampled before the cap.

### Numbers checked against the formulas

- Flat ground terminal speed from thrust and drag alone:
  sqrt((11 - 0.9) / 0.0084) = 34.7 m/s. The 19.5 cap is the real top speed
  on flat ground. Drag changes alone would barely move top speed. Any
  riding speed change must move `SURF_MAX`.
- Drag deceleration at 19.5 m/s is 4.09 m/s^2. Net flat acceleration at cap
  is about +6.9 m/s^2 into the cap.
- Turn radius at cap, if velocity followed facing fully: 19.5 / 2.35 =
  8.3 m. Grip lag makes the real path wider.
- S brake at cap on flat ground: 11 - 14 - 4.09 = -7.09 m/s^2.
- Streaks saturate at 18 m/s, wake strength saturates near 11.2 m/s
  (`surfWake.js` line 335), figure crouch and camera FOV read `speed01`, so
  they rescale automatically if `SURF_MAX` moves.

### Input source (`src/core/input.js`)

`input.surf` is right mouse button held (lines 21, 68 to 75), cleared on
pointer lock loss (line 55) and window blur (line 111). It only sets while
pointer locked. A/D and arrows feed `moveX`, W/S feed `moveZ` (lines 125 to
143). Step 3f keeps this mapping. Renaming labels belongs to step 3a.

### Consumers and their thresholds

- `figure.js`: surf drives pitch (line 258), roll via lean (261), crouch
  (272), sink (278), foot placement (365), arm stance and carve
  asymmetry (518, 575). All blend on `surf`, no hard switch.
- `snowContact.js` lines 77 to 78: surf stamp while `surf > 0.02`, walk
  stamp while `surf < 0.98`. Both run during transition.
- `surfWake.js`: active while `surf > 0.06` and speed above 1.6 (line 281),
  strength from `surf` and speed (335), carve shape (336), lip suppressed
  below `surf` 0.15 or speed 3.0 (451).
- `camera.js`: lean banks the camera, `speed01` widens FOV by up to 19
  percent and leads the pivot.
- `overlay.js` line 416: debug readout of `surf`.

Contract for step 3e and 3f: the worm body reads controller state
(`position`, `facing`, `surf`, `speed`, `carve`). The controller stays glued
to terrain height. A visual ride height offset belongs in the worm module.
Step 3f changes numbers and one sign inside the controller only, so every
consumer above keeps working with no interface change.

## Finding: slope assist sign runs against its own comment

Line 210 comment says heading downhill adds speed and uphill scrubs it.
Header lines 9 to 11 say dropping down a dune face feels like a gain.
The formula at line 212 does the reverse. Checked with `normalAt`
(`heightfield.js` lines 206 to 213, normal is `(-dh/dx, 1, -dh/dz)`
normalised) on a slope of height `tan(theta) * x`:

| Slope | Facing uphill, current assist | Facing downhill, current assist |
|---|---|---|
| 10 deg | +4.51 | -4.51 |
| 20 deg | +8.89 | -8.89 |
| 30 deg | +13.00 | -13.00 |

Uphill currently gains thrust and a 30 degree downhill face gives
thrust 11 - 13 = -2, a brake. For sandworm riding over dunes this is the
single biggest feel item in the file, and the fix is one character: drop the
leading minus at line 212. It is also the highest risk hunk, because the
step 1 screenshot gate approved a build with the current sign and climbing
dunes will get harder. Land it alone, gate it alone, revert it alone if the
feel fails. With thrust 12.5 from the constants hunk, a 20 degree uphill
face leaves thrust 3.6 before drag, a slow powered climb, and stall angle
against slope alone is asin(12.5 / 26) = 28.7 degrees. A 20 degree downhill
face gives thrust 21.4 into the cap, which is the dune drop gain the header
describes.

## Exact step 3f diff proposal

One file, three separable hunks. Recommended landing order, each with its own
commit, push, and screenshot gate per COMPANY.md:

1. Hunk A, dt and NaN guard. Behaviour identical for every finite positive
   dt, so the gate shot should match the previous green shot.
2. Hunk B, slope sign. Gate on a dune face, both directions.
3. Hunk C, riding constants. Gate on a full ride: mount, carve, S brake,
   release run-out.

Riding feel targets for hunk C: faster than snow surf, wider turns, more
drift, powered climb. `SURF_MAX` 19.5 to 24.0 (cap is the real top speed,
see numbers above). `SURF_THRUST` 11.0 to 12.5 (climb headroom after the
slope fix; S brake net at new cap is 12.5 - 14 - 5.74 = -7.24 m/s^2, close
to the current -7.09, so braking feel survives). `SURF_TURN` 2.35 to 1.65
(turn radius at cap 24 / 1.65 = 14.5 m, up from 8.3 m, worm scale).
`SURF_GRIP` 7.5 to 5.5 (lateral kill at 60 fps drops from 12.5 to 9.2
percent per frame, more drift in the carve). `SURF_DRAG` stays 0.42: the
cap binds first, a drag change would be noise in the diff.

```diff
--- a/src/character/controller.js
+++ b/src/character/controller.js
@@ -29,11 +29,11 @@ const WALK_SPEED = 2.5;
 const WALK_ACCEL = 26;
 const WALK_DECEL = 30;
 
-const SURF_MAX = 19.5;
-const SURF_THRUST = 11.0;
+const SURF_MAX = 24.0;
+const SURF_THRUST = 12.5;
 const SURF_DRAG = 0.42;
-const SURF_TURN = 2.35; // rad/s at full steer
-const SURF_GRIP = 7.5;
+const SURF_TURN = 1.65; // rad/s at full steer
+const SURF_GRIP = 5.5;
 
 /** Gait: metres of travel per full stride cycle, scaled by speed. */
 const STRIDE_BASE = 1.55;
@@ -112,6 +112,10 @@ export class CharacterController {
      * @param {import("../core/camera.js").CameraRig} rig
      */
     update(dt, rig) {
+        if (!Number.isFinite(dt) || dt <= 0) {
+            this.footfall = false;
+            return;
+        }
         const h = Math.min(dt, 1 / 30);
 
         this.prevVelocity.copyFrom(this.velocity);
@@ -209,7 +213,7 @@ export class CharacterController {
 
         // Slope: heading downhill adds speed, uphill scrubs it.
         this.terrain.normalAt(this.position.x, this.position.z, _n);
-        const slopeAssist = -(_n.x * fx + _n.z * fz) * 26;
+        const slopeAssist = (_n.x * fx + _n.z * fz) * 26;
 
         let thrust = SURF_THRUST + slopeAssist;
         if (input.moveZ < 0) thrust -= 14; // pull back to scrub speed
```

Total: 4 constant lines, 4 guard lines, 1 sign. No new fields, no interface
change, no consumer edits. Entry and exit blend rates at line 121 stay as
they are. A slower mount ease is a feel option for a later diff once the
worm body from step 3e is on screen, since the walk step braking during a
longer entry would need watching.

## dt zero and NaN guards

### dt zero is a live path today

`main.js` line 212: `const dt = S.freezeTime ? 0 : dtMs / 1000`, with
`freezeTime` a settings toggle (`settings.js` lines 108 and 206). `dtMs` is
capped at 100 on line 211 and `performance.now` is monotonic, so normal play
gives dt in (0, 0.1]. Freeze time gives exactly 0, every frame, on purpose.

Trace of `update(0, rig)` in current code:

- h = 0. Surf blend, position integration, ground ease, lean ease, carve
  ease: all `expDamp` with rate times 0, values hold. Walk and surf steps
  add velocity scaled by h, so they hold, with two exceptions. The surf
  hard cap at lines 237 to 241 still scales velocity down to `SURF_MAX`
  with no time passing. The gait step still recomputes `stepping`.
- Lines 142 to 143 divide by h. Velocity unchanged gives 0/0 = NaN in
  `acceleration`. Velocity changed by the cap gives plus or minus Infinity.
- NaN acceleration gives NaN lateral acceleration. Babylon `Scalar.Clamp`
  is `Math.min(max, Math.max(min, value))`, which passes NaN through.
  `leanWant` is NaN. `expDamp(lean, NaN, 6.5, 0)` returns NaN, same for
  carve.
- The damage is permanent. Next real frame, `expDamp(NaN, finiteTarget,
  rate, h)` is still NaN, because the NaN sits in the current value. Lean
  and carve never recover for the session. Downstream, camera bank
  (`rollTarget = -lean * 0.085`), figure roll and head yaw, wake carve and
  contact stamp all read NaN. One frozen frame at any speed poisons lean
  and carve. Freeze time is a settings toggle a screenshot session will
  plausibly touch, so this is a real defect, and hunk A fixes it.

Negative dt cannot arrive from `main.js` today. If it ever did, h goes
negative: `expDamp` overshoots past its target, integration runs backwards,
grip factor goes negative and amplifies lateral velocity, drag scale exceeds
1 and adds speed. Hunk A covers it with the same check.

Hunk A behaviour: return before any state write, after clearing `footfall`
so the one frame footfall contract at line 95 holds during a freeze and the
contact fallback path cannot restamp a print every frozen frame.
`surfActive` stays stale during freeze; nothing outside the controller reads
it. `prevVelocity` stays stale; line 117 overwrites it at the start of the
next real frame before acceleration is computed, so the first unfrozen
frame measures acceleration correctly. Acceleration lines 142 to 143 need
no change once h is guaranteed positive.

### NaN dt and NaN state

NaN dt today: h is NaN, surf blend NaN, mode switch `surf > 0.5` is false so
the walk step runs, wish velocity and facing go NaN through `angleDamp`,
position goes NaN, `heightAt(NaN, NaN)` returns NaN because `clampi` passes
NaN through (`heightfield.js` line 246), speed, lean, carve, gait phase all
NaN. Every value is stateful, so nothing recovers. Hunk A stops NaN dt at
the door with `Number.isFinite`.

Other NaN sources, checked for reachability:

- `input.moveX` and `moveZ`: built from booleans in `pollInput`, always
  finite. No guard needed.
- `rig.yaw`: accumulates `input.lookX`, built from mouse movement deltas.
  Finite in normal play. If it were NaN, steer clamps NaN through, facing
  goes NaN, velocity follows.
- Terrain `heightAt` and `normalAt`: finite while position is finite and
  the height data is finite. If `groundY` were NaN once, `position.y`
  eases toward NaN and stays NaN after the terrain recovers, same
  `expDamp` poisoning as lean. If the normal were NaN during surf,
  slope assist and thrust go NaN and velocity is lost.

Optional tier 2 snippets, exact text, only if the diff guard accepts a
second guard commit. They guard sources that normal play cannot produce, so
they rank below hunks A to C and should never block the step 3f gate:

```js
// _surfStep steering, replaces lines 192 to 196
const steerRaw = input.moveX * 0.85 + angleDelta(this.facing, rig.yaw) * 1.25;
const steer = Number.isFinite(steerRaw) ? Scalar.Clamp(steerRaw, -1, 1) : 0;
```

```js
// _surfStep slope, replaces the slopeAssist line after hunk B
const slopeRaw = (_n.x * fx + _n.z * fz) * 26;
const slopeAssist = Number.isFinite(slopeRaw) ? slopeRaw : 0;
```

```js
// update grounding, replaces line 136
if (Number.isFinite(this.groundY)) {
    this.position.y = expDamp(this.position.y, this.groundY, 26, h);
} else {
    this.groundY = this.position.y;
}
if (!Number.isFinite(this.groundNormal.x + this.groundNormal.y + this.groundNormal.z)) {
    this.groundNormal.set(0, 1, 0);
}
```

One more small hardening candidate, same tier: wrap `facing` once per surf
step with `this.facing = angleDelta(0, this.facing);` after line 197.
Facing grows without bound while turning one way, and `angleDelta` at lines
295 to 300 wraps with while loops, so loop cost per frame grows with total
turns in a session (about 2.35 rad/s worst case, roughly 1350 loop turns
after an hour of constant full steer). Consumers use sin and cos of facing,
so wrapping is behaviour neutral. It is a performance tidy, separate from
riding feel.

Out of scope for step 3f: recovery after position or velocity is already
NaN. That needs a respawn or state reset, a structural addition. Prevention
at the dt door is the small diff. Recovery belongs to a later step if the
CEO wants it.

## Gate checks for step 3f

Screenshot gate per COMPANY.md, parent shot in Anthony Chrome, plus these
play checks in order, one per hunk landing:

1. Hunk A: ride at speed, toggle Freeze time on for a few seconds, toggle
   off, carve hard. Lean, camera bank and wake carve still respond. Before
   the guard this sequence kills lean and carve for the session.
2. Hunk B: surf straight down a dune face and straight up the same face.
   Downhill gains to cap, uphill scrubs and stalls near 29 degrees. Watch
   for the character feeling stuck on steep climbs, that is the revert
   trigger for this hunk alone.
3. Hunk C: mount from standstill with right mouse held, no W. Character
   self-starts, reaches visibly higher top speed, carve radius reads wider,
   S scrubs speed, release runs out and gait resumes below 6.48 m/s with no
   leg blur. Wake, streaks, FOV and crouch still read at the new cap.

Revert: each hunk reverts independently to the last green commit. Hunk A
should never need reverting, it changes nothing for finite positive dt.
