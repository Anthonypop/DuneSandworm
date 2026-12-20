# R5-11 Movement: surf physics teach-back and black-scene verdict

Scope: line-by-line read of pristine `snowflow-reference/src/character/controller.js`
(305 lines), prior map `11-movement.md`, and `r3-08-character-debug.md`. The
dt=0 chain was re-verified against the broken tree
(`DuneSandworm-broken/`), whose controller is byte-identical to the current
`DuneSandworm/` controller. Read-only study; this note is the only write.

## Teach-back: how the pristine surf model works

One integrator, two modes. `update(dt, rig)` eases a `surf` blend toward
`input.surf` (rate 2.6 in, 3.4 out), then runs `_surfStep` when `surf > 0.5`
and `_walkStep` otherwise (line 126). The blend is eased, the step choice is a
hard switch at the midpoint. After the step, position integrates, Y snaps to
terrain, and bookkeeping derives speed, acceleration, lean, carve, streaks and
gait from the result. The visual rig only reads this state.

`_surfStep` (lines 190-243) runs in a fixed order, and the order is the feel:

1. Steer first. `steer = clamp(moveX * 0.85 + angleDelta(facing, rig.yaw) * 1.25, -1, 1)`,
   then `facing += steer * 2.35 * h`. Facing rotates before thrust is applied,
   so thrust always pushes along the new heading. A/D alone tops out at 0.85
   steer (about 2.0 rad/s); a camera yaw lead of 0.8 rad saturates steer on its
   own. The yaw term also self-centres: facing chases camera yaw
   proportionally, so the board settles behind the camera with a small lag.
2. Trauma. `load = |steer| * speed / SURF_MAX`; above 0.25 the rig gains
   `(load - 0.25) * 1.35 * h` trauma per frame, a rate that equilibrates
   against rig decay near 0.4 at full carve and full speed. Note `this.speed`
   here is last frame's bookkeeping value, one frame stale by construction.
3. Slope and thrust. `slopeAssist = -(n.x * fx + n.z * fz) * 26`. A heightfield
   normal's horizontal part points downhill with magnitude sin(slope), so
   heading downhill adds thrust and heading uphill subtracts it. At a 30
   degree face the assist is 13.0, larger than base thrust. Uphill, thrust
   reaches zero near asin(11 / 26), about 25 degrees. `thrust = 11 + slopeAssist`,
   minus 14 while S is held, so flat-ground braking thrust is -3 before drag.
   There is no coast state in surf: thrust is always on.
4. Lateral grip. The sideways velocity component `lat` is deleted at rate
   `grip = min(1, 7.5 * h)`, 12.5 percent per frame at 60 fps, a half-life of
   about 92 ms. This deletion is the steering physics: velocity direction
   rotates toward facing because the sideways part is removed, and the removed
   energy is the carve scrub. The residual that survives each frame is the
   drift. Grip runs after thrust and before drag, every frame.
5. Drag, then hard cap. `drag = 0.42 * s * s * 0.02 + 0.9`, applied as a
   speed reduction scaled by `h`. On flat ground the uncapped terminal speed
   would be about 34.7 m/s, well above `SURF_MAX` 19.5, and drag at the cap is
   only about 4.1 against thrust 11. So on flat or downhill ground the hard
   cap rescale at lines 237-241 is the real limiter and it fires every frame.
   Drag mainly shapes braking and uphill scrub. The cap also means downhill
   speed gain shows up as holding the cap up steeper faces, never as exceeding
   it.

Walk mode, for contrast: camera-relative wish velocity at 2.5 or 5.4 m/s,
velocity approached with a per-axis clamped step (`WALK_ACCEL * h`), facing
eased toward travel direction at rate 11. Gait phase advances with distance
travelled over stride length, and `stepping` turns false above surf 0.5 or
speed 6.48, which stops the 12 Hz leg blur during surf run-out.

## dt handling

- `h = Math.min(dt, 1 / 30)` (line 115) is an upper clamp only. Below 30 fps
  the simulation runs in slow motion rather than taking bigger steps, which
  caps tunnelling and grip overshoot. There is no substepping and no lower
  bound: dt of 0 gives h of 0, and a negative dt would give negative h.
- Integration is semi-implicit Euler: the step updates velocity, then position
  advances with the new velocity. Stable enough at these rates.
- Framerate independence is mixed. `expDamp` (surf blend, Y snap, lean, carve,
  facing in walk) is exact exponential approach, truly framerate independent.
  Thrust, turn, grip and drag are linear in `h`, first-order approximations
  that drift slightly with frame rate. Grip is the most sensitive: at the
  1/30 clamp it deletes 25 percent of lateral velocity per step.
- Everything scales by `h` except two divisions: `speed01` divides by a
  constant, and acceleration divides by `h` (lines 142-143). That second
  division is the one place h = 0 stops being a no-op. See the verdict below.
- Y is never integrated. `position.y` damps toward `groundY` at rate 26, so
  the character is glued to the heightfield with a short smoothing lag. Fast
  slope changes can leave Y a centimetre under the surface, as map 11 noted.

## Lean and carve

Both are the same signal at two speeds. Bookkeeping finite-differences
velocity into `acceleration`, projects it onto the character right vector
`(cos facing, -sin facing)`, and forms
`leanWant = clamp(latAcc / 26, -1, 1) * (0.35 + 0.65 * surf)` (line 149).
`lean` damps toward it at rate 6.5, `carve` at rate 9, so carve leads lean
into a turn and the wake reacts before the body finishes rolling.

Sign check: facing 0 means forward is +Z and right is +X. Turning right adds
+X velocity, latAcc goes positive, lean goes positive, matching the documented
"right positive". The camera then rolls by `-lean * 0.085` in the pristine rig,
banking into the turn.

Because latAcc comes from the velocity difference, it captures everything the
step did: thrust direction change, grip deletion, drag, cap rescale, walk
accel. The divisor 26 sets saturation: 26 m/s^2 of lateral acceleration is a
full lean. The surf factor keeps a 0.35 floor while walking so gait sway still
registers. Consumers: camera roll, figure body roll and head yaw, wake shaping
from `carve`, and in the broken tree `carveLoad01` for shaders. Lean is a
load-bearing output with a direct path into the view matrix. That path is
exactly how the black scene happens.

## Load-bearing values

| Value | Setting | What breaks if it moves carelessly |
| --- | --- | --- |
| `SURF_MAX` 19.5 | hard cap, `speed01` divisor, trauma and streak scale | FOV, wind, streaks and shake all rescale silently |
| `SURF_THRUST` 11.0 | base accel | time to cap, climbable slope angle |
| slope coefficient 26 | assist per sin(slope) | 25 degree stall angle, downhill feel |
| `SURF_TURN` 2.35 | rad/s at full steer | turn radius at cap is about 8.3 m |
| steer weights 0.85 / 1.25 | A/D vs mouse yaw | which input dominates, saturation point |
| `SURF_GRIP` 7.5 | lateral deletion rate | drift amount, carve scrub, lean size |
| drag 0.42, 0.02, 0.9 | quadratic plus constant | braking distance, uphill scrub |
| S penalty 14 | brake thrust cut | flat brake thrust -3, must stay above thrust to stop |
| lean divisor 26, rates 6.5 / 9 | lean and carve response | camera bank, wake width, figure roll |
| Y snap rate 26 | ground glue | jitter vs sinking on crests |
| `h` clamp 1/30 | max step | slow motion floor, grip per step |
| streak window 7 to 18 m/s | `streak01` ramp | speed streaks appearing at a jog |

## Black-scene verdict: confirmed, exact dt=0 NaN chain

Verdict: r3-08 is right, and the chain re-verifies line by line in the broken
tree. The pristine controller carries the same latent fault; the broken tree
is the first version that feeds it dt = 0 every title frame.

1. Broken `src/main.js:292` sets `started = !!SHOT`, flipped only on canvas
   click. Line 322 passes `gameDt = started ? dt : 0` into
   `character.update(gameDt, rig)` at line 323. Normal play therefore updates
   the controller with dt 0 on every title frame. Pristine
   `snowflow-reference/src/main.js:222` passes real dt; there is no title gate.
2. Broken `controller.js:165` sets `h = Math.min(0, 1 / 30) = 0`. Every
   h-scaled term is a harmless no-op: surf stays 0, velocity stays 0, position
   stays put, `velocity.y` is guarded by `h > 0` at line 204.
3. Lines 210-211 are unguarded: `acceleration.x = (0 - 0) / 0 = NaN`, same for
   z. This is the single birth point of the poison. The pristine lines 142-143
   are identical code; pristine simply never receives h = 0.
4. Line 218: `latAcc = NaN`. Lines 220-225: `leanWant = clamp(NaN, -1, 1) * 0.35`.
   Babylon `Scalar.Clamp` is min/max composition, which passes NaN through, so
   `leanWant` is NaN.
5. Lines 227-228: `lean = dampAsym(0, NaN, 7.5, 4.2, 0)` and the carve twin.
   `dampAsym` (line 501) delegates to `expDamp`, defined as
   `target + (cur - target) * exp(-rate * dt)`. With target NaN the result is
   NaN at any dt, including 0. Line 229 makes `carveLoad01` NaN too, since
   NaN times speedK 0 is still NaN.
6. NaN is absorbing. After the click, finite leanWant and real h still give
   `expDamp(NaN, finite, rate, h) = NaN`. Lean and carve never recover for the
   life of the page. Reproduced numerically with the exact formulas: title
   frame gives acc, latAcc, leanWant, lean, carve and carveLoad01 all NaN;
   three post-click frames at 60 fps keep lean NaN.
7. Broken `main.js:338` passes `character.lean` into `rig.update` with real
   dt. Broken `camera.js:280` sets `rollTarget = -NaN * (...) = NaN`, line
   281 damps `roll` to NaN, and line 372 writes NaN into `cam.rotation.z`.
   A NaN camera rotation makes the view matrix NaN, every vertex projects to
   NaN clip space, and the frame renders as clear colour or post black. No
   mesh toggle can fix a broken camera, which matches the observed behaviour
   of every debug switch failing. Shot mode sets `started` true from frame
   one, real dt flows, and the scene renders, which is why QA only ever saw a
   working game.
8. Secondary poison, same root: figure roll and head yaw read `lean`, pitch
   reads the NaN acceleration, cloth targets go NaN, wake stores NaN carve and
   stays hidden. All symptoms. Fixing the camera alone would still leave a
   vanished rider.

Root fix, one line: guard the division to match the existing `velocity.y`
guard, `h > 0 ? (v - prev) / h : 0`, on both axes. Belt and braces: clamp
`h` into `[0, 1 / 30]` and early-return or zero the derived signals when
`h === 0`, plus a finite check on lean and carve so a poisoned session
self-heals. The title gate itself is fine once the controller tolerates dt 0.

## Safe Step 8 riding diff rules

Step 8 converts the surf controller into the always-riding worm controller.
Map 11 shows the intended end state. These rules keep the diff safe:

1. Land the dt guard first, alone, and prove it: 600 title frames at dt 0,
   then click, with `lean`, `carve`, `rig.roll` and `camera.rotation.z` all
   finite in the console, plus a normal-load screenshot with no shot param.
   The riding diff builds on a controller that survives its own title screen.
2. Keep the public API frozen: constructor, `update(dt, rig)`, `position`,
   `velocity`, `facing`, `speed`, `speed01`, `lean`, `carve`, `streak01`,
   `surf`, `surfActive`, cast fields, gait fields, and the `angleDelta` /
   `angleDamp` exports. Consumers in camera, figure, cloth, wake and HUD read
   these by name. New fields are additions only.
3. Keep the integrator order: steer, thrust, grip, drag, cap, integrate, snap
   Y, bookkeeping. Reordering grip and thrust or bookkeeping and step changes
   lean timing and drift feel in ways a diff review will miss.
4. Riding means surf always: `surfActive` true every frame, surf step every
   frame, `stepping` false from construction, gait fields present and inert
   with `footfall` always false. Delete the walk step only after confirming
   nothing reads `stepping` true or a footfall event.
5. Change one numeric family per diff: caps and thrust, then steering, then
   breach, then boost. Map 11 bundled all of them and its own simulation
   caught three interaction faults (stacked boost overshoot, brake through
   the floor, dive cap bleeding air speed). Bundling is how those hide.
6. Treat `speed01` divisor as an API change. Map 11 moved it from 19.5 to
   37.5, which rescales camera FOV and wind at cruise. Either keep the divisor
   and clamp, or update every consumer in the same diff and say so.
7. Seed smoothed ground height on first update. `_groundSmoothY` starting at
   0 snaps `position.y` to 0 for the whole title screen (r3-08 finding 2) and
   corrupts `rootOffsetY`. Snap when the gap is large; damp only small gaps.
8. Guard every new division and every optional input. Breach input reads use
   strict `=== true` so undefined fields are safe until Employee 10 lands the
   key. Any new `x / h` or `x / speed` gets the same treatment as rule 1.
9. Cap changes need bleed, not snap: excess speed above a lowered cap decays
   at a rate (map 11 used 9 m/s per second), so releasing boost or pressing S
   settles instead of jerking. The pristine hard rescale is only safe because
   its cap never moves.
10. Test matrix before calling it done: dt 0 title then click; shot mode;
    cruise, W, Shift, W plus Shift, S hold, each settling at its cap; breach
    launch, landing pulse exactly one frame, held Space launching once;
    undefined breach fields; full carve at cruise with finite lean; uphill
    climb and downhill cap hold. Headless simulation for the numbers, real
    player POV screenshot for the verdict. A green simulation with a black
    screen is the exact failure this round exists to prevent.
