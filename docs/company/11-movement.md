# Employee 11: Worm Physics and Movement

Files touched: `src/character/controller.js`, this report. Nothing else edited.

## What changed

- Always riding. `surfActive` starts true and stays true every frame. `surf`
  eases from 0 to 1 at spawn (rate 2.2) and holds at 1. Right mouse is no
  longer read by the controller. The walk step is gone, the surf step runs
  every frame, and `stepping` is false from construction onward, so the legs
  hold the surf stance for the whole ride. Gait fields (`gaitPhase`,
  `footfall`, `footIndex`, `footPos`, `footImpact`) stay in place with
  `footfall` always false.
- Steering: A/D (`input.moveX` weighted 0.9) plus mouse yaw drift
  (`angleDelta(facing, rig.yaw)` weighted 1.15), clamped to -1..1. Turn rate
  is 2.0 rad/s at low speed, easing to 1.1 rad/s at cruise speed, and 55
  percent of that while airborne. A giant worm should feel heavy.
- W boost: +5.0 thrust, top speed cap 30.5 m/s.
- Shift sprint boost: +6.0 thrust, cap 34 m/s. W plus Shift: cap 37.5 m/s.
- Cruise cap is 26 m/s with no keys held. Forward thrust tapers near the
  cap, and excess speed bleeds off at 9 m/s per second, so releasing a boost
  settles smoothly.
- S brake: -15 thrust and a cap of 11 m/s on the sand. Braking eases off at
  11 m/s, so S settles into a slow cruise and holds it. The worm keeps
  moving. During a breach, S is a dive: the arc runs 1.75x faster and the
  brake cap stays off until touchdown.
- Space breach: reads `input.breachPressed`, falls back to `input.breach`,
  and guards both with strict `=== true` checks, so undefined fields are
  safe until Employee 10 lands the key. Edge detection means a held signal
  launches once per press. A 0.4 s cooldown runs after each landing.
- Breach arc: duration 1.15 s at low speed to 1.75 s at cruise speed or
  faster, peak height 3.2 m to 8.5 m on the same scale. Height follows a
  squared sine, so launch and touchdown ease in. `position.y` rides on the
  smoothed ground line plus the arc height and returns to the ground line on
  landing. `velocity.y` carries the real vertical speed for cloth and camera.
- New exposed fields: `breach01` (0..1 arc progress, exactly 1 on the landing
  frame, back to 0 the frame after), `airborne` (boolean), `landedPulse`
  (true for exactly one frame, the landing frame), plus `breachHeight`
  (metres above smoothed ground), `topSpeed` (current cap), `boost01` and
  `dive01` (eased 0..1, for FOV, audio and spray).
- Airborne handling: thrust at 35 percent, drag at 45 percent, weak lateral
  grip (1.2 against 9.0 grounded), slope assist off, steering at 55 percent.
  Landing scrubs 3 percent of horizontal speed and adds 0.35 camera trauma.
  Launch adds 0.12 trauma.
- Kept API: `position`, `velocity`, `facing`, `speed`, `speed01`, `lean`,
  `carve`, `streak01`, `surf`, `surfActive`, cast fields, gait fields,
  `update(dt, rig)`, and the `angleDelta` / `angleDamp` exports.
  `speed01` now normalises against 37.5 m/s, so FOV keeps growing through
  the boost range. Cruise reads about 0.69. `streak01` ramps from 9 to
  26 m/s.

## Tuning numbers

- Thrust: base 6.8, W +5.0, Shift +6.0, S -15. Slope assist coefficient 12.
- Drag: 0.0062 * speed^2 + 0.55. Grip 9.0 grounded, 1.2 airborne.
- Caps: cruise 26, W 30.5, Shift 34, W plus Shift 37.5, S 11 (all m/s).
- Breach: 1.15 to 1.75 s, 3.2 to 8.5 m peak, dive rate 1.75x, cooldown 0.4 s.

## Checks run

- `node --check src/character/controller.js` passes. No em dashes in the file.
- Headless simulation of the exact controller code (imports stubbed in /tmp,
  flat terrain, 60 Hz): cruise reaches 16.8 m/s at 3 s and 26.0 by 8 s with
  no keys and no right mouse, `surf` 1.000, `stepping` false throughout.
  W settles at 30.5, Shift at 34.0, W plus Shift at 37.5, release settles
  back to 26.0, S brakes to 11.0 and holds it.
- Breach at full boost: airborne 104 frames (1.73 s), peak 8.50 m above
  ground, exactly one `landedPulse` frame with `breach01` at 1, height back
  to 0.000 after landing. Held `input.breach` for 4 s launched once and
  landed once. S dive shortened the arc to 59 frames. Undefined breach
  fields ran clean. Full D carve for 2 s at cruise turned 2.12 rad and held
  23.2 m/s with lean and carve at 0.83.
- Uphill test (18 degree slope): cruise climbs at 15.4 m/s, W climbs at
  30.5 m/s. Downhill cruise holds the 26 cap.
- Simulation caught and fixed three faults before delivery: stacked boost
  overshooting its cap (41.99 against 37.5), S braking through its floor
  toward a stop, and the dive cap bleeding speed in the air.

## Risks

- `speed01` scale changed (divisor 37.5). Camera FOV and wind read it, so
  cruise FOV widening is a little smaller than the old surf build. Boost
  more than makes it up.
- Spawn acceleration is deliberate: about 17 m/s at 3 s, full cruise near
  7 s. W shortens this. Flagging in case the CEO wants a faster launch.
- `position.y` can sit a centimetre under `groundY` on fast slope changes
  because the ground line is smoothed. Same behaviour as the original snap.

## Requests for CEO

- Employee 10: `input.breachPressed` as a one frame true on Space keydown is
  the preferred signal. The controller already handles it, plus a held
  `input.breach`, plus both being undefined.
- Employee 7 (worm animation) and 12 (particles): `breach01`, `airborne`,
  `landedPulse` and `breachHeight` are ready to read. `landedPulse` is the
  landing spray and shake trigger.
- HUD (Employee 18): `speed`, `topSpeed` and `boost01` are ready for a speed
  readout.
- No wiring changes needed in main.js. The controller constructor and update
  signature are unchanged.
