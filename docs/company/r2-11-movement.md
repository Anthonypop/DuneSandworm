# R2-11 Worm Movement

Employee 11, round 2. Mission: breach arc feel, landing weight, carve lean, boost and brake curves.

## Files touched

- `src/character/controller.js` (only code file)
- `docs/company/r2-11-movement.md` (this report)

## API

Every round 1 field keeps its name, range and meaning: `position`, `velocity`, `facing`, `speed`, `speed01`, `lean`, `carve`, `streak01`, `surf`, `surfActive`, `breach01`, `airborne`, `landedPulse`, `breachHeight`, `topSpeed`, `boost01`, `dive01`, plus cast and gait fields.

Additive fields for shader, wake, camera and audio use:

- `steer`: signed smoothed steer, -1..1, right positive.
- `carveLoad01`: 0..1 carve magnitude weighted by speed.
- `boostW01`, `sprint01`, `brake01`: eased pedal amounts, 0..1 each. `dive01` mirrors `brake01`.
- `air01`: 0..1 breach height as a fraction of the current arc peak.
- `breachVel`: vertical arc speed in m/s, positive rising, negative falling.
- `landingImpact`: 0..1 touchdown strength, set on the landing frame.
- `land01`: landing settle envelope, jumps to `landingImpact` then decays with rate 3.4/s.

## Exact feel changes

### Breach arc

- Arc shape changed from a symmetric squared sine to an asymmetric curve: peak at 40 percent of the arc, rise exponent 1.65 for a fast launch easing into the peak, fall exponent 1.9 so descent steepens toward touchdown.
- Launch adds a forward surge of 0.8 plus 1.5 times launch speed fraction, in m/s.
- Launch trauma scales with launch speed: 0.10 to 0.22.
- Dive rate eases in through `dive01` toward 1.9, with an extra 1.25 multiplier on the falling half. A dived fall also adds 3.2 times `dive01` forward thrust, so the dive carries speed.
- Space presses buffer for 0.45 s. A press late in the arc or during the 0.25 s landing cooldown chains into the next breach. Holding Space still launches once per press.

### Landing weight

- `landingImpact` = 0.22 + 0.34 peak height fraction + 0.18 launch speed fraction + 0.38 dive amount, clamped 0..1.
- Speed scrub on touchdown: 2 percent plus 5.5 percent times impact.
- Landing trauma: 0.16 plus 0.30 times impact, on top of the main loop landing trauma.
- Dip spring: touchdown kicks the rig down, peak sink about 0.23 m on a plain full speed landing and 0.26 m on a dived landing, then it springs back with a small lift. Dip clamps at 0.5 m down and 0.12 m up.
- Recovery: thrust scales by 1 minus 0.45 times `land01`, grip firms up by up to 40 percent while `land01` decays. The worm plants, then drives again.

### Carve lean

- Lean target blends steer anticipation (0.42 weight, scaled by speed) with lateral acceleration (0.55 weight over 30 m/s2). Roll starts as the player steers, then load confirms it.
- Asymmetric damping: lean attacks at rate 7.5 and releases at 4.2. Carve attacks at 11 and releases at 5.5. Sign flips count as attack, so direction changes stay responsive.
- Steer input smooths at rate 10, so taps feather the carve.
- Turn rate falloff at speed is now quadratic: full speed keeps 60 percent of low speed turn rate.
- Grip eases from 10.5 at low speed to 7.0 at cruise speed, so a hard carve drifts a little. Airborne grip is 1.0.
- Carve scrub drag: full steer at cruise costs about 3.3 m/s over 1.5 s in sim. Straightening out returns the speed through thrust.

### Boost and brake curves

- W, Shift and S amounts ease in and out. W attacks at 3.4 and releases at 1.1. Shift attacks at 2.8 and releases at 0.9. Brake attacks at 5.0 and releases at 3.2.
- Speed cap follows the eased amounts, with a cross term keeping W plus Shift at 37.5 m/s. Caps: cruise 26, W 30.5, Shift 34, W plus Shift 37.5, brake cruise 11.
- Thrust taper near the cap uses a smoothstep over a 6 m/s window.
- Brake force scales with speed above the brake cruise: full 13 m/s2 bite at high speed, gentle hold near 11 m/s. Brake holds a slow cruise and the worm keeps moving.
- Overshoot bleed grows with overshoot size, so releasing boost glides and braking bites harder from high speed.
- Slope assist fades by 35 percent at cruise speed, so descents settle near the cap.
- Streak strength uses a smoothstep from 10 to 30 m/s, boosted by `boost01` and by `air01` during a breach.

## Sim checks

Headless sim at 60 fps on flat ground, controller imported with stubbed Babylon and input modules, script kept in /tmp:

- Cruise settles at 25.31 m/s, cap 26.
- W settles at 30.36 m/s, cap 30.5. W plus Shift settles at 37.41 m/s, cap 37.5, `speed01` 1.00, `streak01` 1.00.
- Releasing boost at full speed glides to 30.62 m/s after 1 s.
- Brake from 30.62 m/s reaches under 12 m/s in 0.98 s and settles at 11.00 m/s.
- Plain breach at 25.3 m/s launch: peak 8.36 m at 0.68 s, air time 1.73 s, impact 0.73, dip 0.23 m, speed after recovery 24.7 m/s.
- Dived breach: peak 8.36 m at 0.58 s, air time 1.07 s, impact 1.00, dip 0.26 m.
- Buffered press at 93 percent of the arc relaunches after touchdown and cooldown: 2 launches total.
- Full right carve at cruise for 1.5 s: lean 0.85, carve 0.85, carveLoad01 0.72, speed 25.3 to 22.0 m/s. Release for 0.5 s: lean 0.24, carve 0.18. Flip to full left for 0.5 s: lean -0.73, carve -0.78.
- Holding Space for 4 s launches exactly once.

## Checks run

- `node --check src/character/controller.js`: pass.
- `npm run build`: pass, exit 0, built in 25.50 s. Existing chunk size warning only.
- Em dash grep on the controller: clean.
- POV screenshot: ride view needs a WebGPU adapter, which this VM lacks. Feel numbers above come from the sim. Anthony desktop Chrome remains the visual gate.

## Risks and requests for CEO

- Main loop adds its own launch trauma 0.35 and landing trauma 0.55 on top of controller trauma. Combined landing shake may run hot at impact 1.0. Suggestion: scale the main loop landing trauma by `0.35 + 0.65 * character.landingImpact`. CEO owns main.js, so this stays a request.
- Wake and worm shaders can read `carveLoad01` and `land01` for trench depth and landing dust. Both fields are stable from this round onward.
- Dip moves `position.y` up to 0.26 m below the smoothed ground line for about half a second. Contact stamps keyed to position will read a slightly deeper trench on landing, which suits the crater look.
