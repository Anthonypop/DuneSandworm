# C4 Breach Arc: Plan on the Pristine Surf State

Scope: plan only. Source studied is the pristine controller,
`DuneSandworm-clean/src/character/controller.js`, byte-identical to git HEAD
in `DuneSandworm/` (305 lines). No code changed for this note.

## What pristine actually has

There is no jump in pristine. No Space key, no vertical velocity use, no
airborne flag anywhere in `controller.js` or `core/input.js`. The breach is
new state added beside surf, and the surf state gives it clean seams:

- `surf` is an eased 0..1 blend (rate 2.6 in, 3.4 out, line 121), while the
  step choice is a hard switch: `_surfStep` when `surf > 0.5`, `_walkStep`
  otherwise (line 126).
- `_surfStep` (lines 190-242) owns horizontal feel only: steer 2.35 rad/s,
  thrust 11.0 plus slope assist (normal dot facing, scaled 26), S scrubs 14
  thrust, lateral grip 7.5, quadratic drag, hard cap `SURF_MAX` 19.5 m/s.
- Y is glued to terrain. After XZ integration, `position.y` eases to
  `groundY` at rate 26 (line 136). `velocity.y` and `acceleration.y` exist
  as fields and are never written. That dead channel plus line 136 is the
  whole insertion point for an arc.
- Bookkeeping after integration derives `speed`, `speed01`, `lean`, `carve`,
  `streak01`, gait (lines 139-155). All of it reads XZ only, so an arc can
  ride on top without disturbing any of those reads.
- `dt` clamps to 1/30 (line 115), so arc integration inherits a stable step.

## Design call: ballistic Y, orthogonal to surf

Add a second state axis, `airborne`, independent of the `surf` blend. Surf
keeps meaning "riding stance and surf physics"; airborne means "off the
sand". Figure, contact, wake and camera then read two simple flags instead
of decoding one overloaded blend.

Ballistic beats a fixed parametric curve here. A curve guarantees duration
and clips through a rising dune face on landing. Ballistic Y lands early
into an upslope and flies longer over a falling lee face, which is the worm
fantasy and comes free from the `groundY` sample already taken every frame.

New fields on the controller, all additive:

- `airborne` boolean, false at spawn.
- `breach01` 0..1 arc progress estimate for pose and audio, from elapsed
  time over predicted airtime, clamped. Exactly 1 on the landing frame,
  back to 0 the frame after.
- `breachHeight` metres above `groundY`, for camera and shadow reads.
- `landedPulse` true for exactly one frame, the touchdown frame.
- `landingImpact` 0..1 from downward speed at touchdown, for crater depth,
  spray count, camera trauma and thud volume.
- Private: `_breachBuffer`, `_breachCooldown`, `_breachAge`, `_breachAirtime`.

`velocity.y` becomes real: launch speed up, gravity down, zero on landing.
Cloth and camera already read controller velocity, so vertical wind arrives
with no new wiring on their side.

## Launch

- Input: one new field in `core/input.js`, `input.breachPressed`, true for
  one frame on Space keydown, cleared with the other per-frame fields and on
  blur. Controller guards with `=== true`, so the controller lands safely
  before the input change.
- Buffer the press for 0.15 s. A press slightly before touchdown chains into
  the next breach; a held key launches once because only the edge buffers.
- Gate: launch only when `surf > 0.5`, the same threshold that selects
  `_surfStep`, and `airborne` is false and cooldown has expired. Walking
  never breaches. The worm is the vehicle; the rider has no jump.
- Launch speed scales with `speed01`: `vy = 9 + 7 * speed01` m/s, gravity
  16 m/s^2. Apex runs 2.5 m at rest pace to 8.0 m at `SURF_MAX`, airtime
  1.1 s to 2.0 s, horizontal travel up to about 39 m flat out. Faster ride,
  bigger breach, one readable rule.
- Small forward surge on launch, +1.5 m/s along facing, still under the
  existing cap logic. The worm throws itself forward as it leaves.
- Camera trauma 0.12 on launch through the existing `rig.addTrauma`.

## Airborne surf behaviour

`_surfStep` keeps running in the air with scaled terms, so momentum, drift
and steering feel continuous across launch and landing:

- Freeze the surf blend target at 1 while airborne. Critical guard: releasing
  right mouse mid-arc must never drop `surf` under 0.5, because `_walkStep`
  would clamp a 19.5 m/s worm toward run speed 5.4 in mid-air. On landing,
  normal easing resumes from wherever the button actually is.
- Thrust at 35 percent. The worm can stretch the arc slightly, never climb
  on thrust.
- Slope assist off. `normalAt` under an airborne worm describes sand it has
  left; feeding it into thrust would accelerate or brake the arc from
  terrain below.
- Steering at 55 percent of `SURF_TURN`. Heading still answers, with weight.
- Lateral grip drops from 7.5 to 2.0. Drift set at launch mostly survives
  the arc and resolves on touchdown.
- Drag and the `SURF_MAX` cap stay as they are.
- S becomes dive: gravity scales to 1.75x while held in the air, and the
  ground brake term stays off until touchdown. One key, two readable jobs,
  split by the airborne flag.
- `stepping` stays false through the arc via the frozen surf blend, so gait
  and footfalls never fire in the air. `streak01` keeps its formula; speed
  streaks in a breach are correct.

## Landing

- Touchdown test each frame after XZ integration: `airborne` and
  `_breachAge > 0.25 s` and `position.y <= groundY`. The age floor stops a
  launch into a steep upslope from registering as an instant landing on the
  first frame, while still allowing a genuinely short hop into a face.
- On touchdown: `position.y = groundY` exactly, `velocity.y = 0`,
  `airborne = false`, `breach01 = 1`, `landedPulse = true` for that frame,
  `landingImpact = clamp(-vy / 16, 0, 1)`, horizontal speed scrubbed 3
  percent, camera trauma `0.2 + 0.35 * landingImpact`, cooldown 0.25 s.
- Grounded Y returns to the pristine line 136 ease. Set `position.y` to
  `groundY` on the landing frame first, so the ease starts from the surface
  and never sinks the worm under it while catching up.
- Fall speed caps at -18 m/s. A breach off a high crest into a deep trough
  stays readable and `landingImpact` saturates instead of exploding.
- `acceleration.y` gets filled in bookkeeping beside x and z, so figure lean
  and cloth can read vertical load with the same pattern they already use.

## Consumer hooks, read-only for other depts

- Contact and deformation: pause trench stamps while `airborne`; on
  `landedPulse`, stamp one crater scaled by `landingImpact`.
- Wake: fade the airborne wave out on `airborne`, burst on `landedPulse`.
- Figure and worm animation: pose from `breach01` and `velocity.y` sign;
  rise, hang near apex where `velocity.y` crosses zero, dive, land squash
  from `landingImpact`.
- Audio: launch whoosh on the airborne rising edge, wind from
  `breachHeight`, thud volume from `landingImpact`.
- HUD: nothing required. `speed` and `speed01` keep their meanings.

## Files the implementation touches

- `src/character/controller.js`: constants, fields, launch read, airborne
  scaling inside `_surfStep`, Y integration replacing the single snap line,
  landing block, bookkeeping additions. Estimated +110 lines, no signature
  changes, every existing export and field keeps name and meaning.
- `src/core/input.js`: `breachPressed` field, Space keydown edge, clear on
  blur beside `input.surf`.
- This note. All other systems consume the new fields on their own schedule;
  the arc works and reads correctly before any of them land.

## Checks for the implementation pass

- Headless sim with stubbed imports, flat terrain, 60 Hz: launch at speed
  0, 9.75 and 19.5 m/s; assert apex near 2.5, 5.0 and 8.0 m, airtime near
  1.1, 1.6 and 2.0 s, `landedPulse` exactly one frame, `breachHeight` back
  to 0 after landing.
- Held Space for 4 s launches exactly once. Press buffered 0.1 s before
  touchdown chains a second breach after cooldown.
- Release right mouse mid-arc: `surf` stays above 0.5, speed holds near
  launch speed, no walk-step clamp. Land with button still up: surf eases
  out on the ground as pristine does.
- Upslope launch lands early with no first-frame false touchdown; downslope
  launch flies longer and fall speed caps at -18 m/s.
- S held through the arc shortens airtime by roughly the 1.75x gravity
  factor and never brakes below cruise before touchdown.
- Screenshot gate from player POV at launch, apex and touchdown: worm clear
  of the sand, rider stance held, trench gap visible behind, crater on
  landing once contact consumes the pulse.

## Risks

- Apex 8 m at full speed is a tuning guess for a giant worm. If the body
  radius reads larger in frame, scale `vy` range up before touching gravity;
  gravity sets hang feel, launch speed sets size.
- Ballistic landing into a slip face can look abrupt at high
  `landingImpact`. The crater, spray and trauma sells it; if it still reads
  hard, soften by scrubbing more horizontal speed on steep `groundNormal`.
- `breach01` is an estimate under ballistic flight with terrain variance.
  Pose code should treat `velocity.y` sign as truth for rise versus fall and
  `breach01` as a blend weight only.
