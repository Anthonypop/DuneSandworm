# Employee 10, Controls and Camera, Round 2

Files touched: `src/core/input.js`, `src/core/camera.js`, this report.
The input struct keeps every field, name, and meaning from round 1. The
`CameraRig.update(dt, targetPos, targetVel, lean, speed01)` signature stays
fixed. One additive export joins camera.js: `speedCurve(speed01)`.

## Speed FOV curve

Round 1 ran FOV linearly against speed01, which normalises against the
37.5 m/s boost cap. Plain cruise at 26 m/s already spent most of the kick,
leaving boost feeling flat. Round 2 shapes the response with a smoothstep
knee starting at speed01 0.25. The same curve drives FOV, arm stretch,
camera lead, and banking, so every speed cue agrees.

Measured values, base FOV 59.6 degrees vertical:

| Pace | Speed | Curve | FOV now | FOV round 1 | Arm stretch |
| --- | --- | --- | --- | --- | --- |
| S brake | 11 m/s | 0.01 | 59.7 deg | 63.8 deg | 0.2% |
| Cruise | 26 m/s | 0.64 | 69.4 deg | 69.5 deg | 12.7% |
| W boost | 30.5 m/s | 0.84 | 72.7 deg | 71.2 deg | 16.9% |
| Shift | 34 m/s | 0.96 | 74.4 deg | 72.6 deg | 19.1% |
| W plus Shift | 37.5 m/s | 1.00 | 75.1 deg | 73.9 deg | 20.0% |

Widening eases at rate 4.6 per second and relaxing at 2.3, so pressing
boost surges and releasing it exhales. Arm stretch follows the same
asymmetry. Camera lead reaches about 6 m at full boost. Banking scales
from 0.07 rad per unit lean while braking to 0.13 at full pace, rolling in
faster than it rolls back out.

## Breach camera feel

The rig infers the arc from vertical velocity, since the update signature
carries no airborne flag. A full breach peaks near 15.3 m/s vertical and a
slow breach near 8.7 m/s, well clear of dune-following motion, so 5 m/s
thresholds separate the arc cleanly. Simulation against the controller arc
shape: launch detected 0.15 s into a full arc and 0.17 s into a slow arc,
touchdown detected within one frame of the arc end in both cases.

Feel changes during a breach:

- Launch kick: FOV widens an extra 0.035 rad (2 degrees) and the arm
  stretches an extra 5 percent, both decaying over about half a second.
- Mid-flight: breachBlend eases in and holds FOV 0.045 rad wider, the arm
  10 percent longer, and the eye 0.9 m higher, keeping the full arc and
  the landing sand in frame.
- Touchdown: the eye dips 0.5 m and recovers over about a third of a
  second, FOV squeezes 0.04 rad briefly, and the existing trauma shake
  lands on top.
- Vertical pivot spring softened to frequency 4.4 with damping 0.82,
  while the horizontal spring stays firm at 6.4 critical. The eye trails
  the rise and settles with a small weighty overshoot on landing.
- Trauma decay now runs faster while trauma sits high: a 0.9 landing
  clears to 0.05 in 0.75 s, against 0.94 s before. Shake noise slowed
  from 26 to 19 for a deeper rumble, roll shake eased from 0.07 to
  0.055 rad, and position shake scales with arm length so the thump reads
  at long zoom and stays civilised up close.

## Look smoothing

Raw mouse delta now lands in a reservoir inside the rig and drains into
yaw at rate 30 per second and pitch at 26 per second. At 60 fps about
39 percent of a flick lands on the first frame, 78 percent by frame three,
and 95 percent by frame six, settling inside roughly 100 ms. Total
rotation stays exact, since the reservoir only spreads timing. Stored
pitch push clears at the pitch limits, so reversing off a limit answers
immediately. In input.js, single mouse events cap at 240 px, which kills
the occasional pointer-lock spike while real flicks pass through as many
events. Pending look and zoom clear on pointer unlock and window blur.

## Zoom range for a huge worm

The worm spans about 63 m mouth to tail, with 15 m of head ahead of the
rider. Zoom range moved from 5 to 28 m over to 6 to 44 m, default 16 m.
Close zoom frames rider plus head, default frames the everyday ride, and
44 m reads most of the body snaking through the dunes. Zoom turned
multiplicative: each standard wheel notch moves the arm by a fixed 14.6
percent of its length, so 16 m to 44 m takes about 7 notches and the full
range about 15. Shoulder and height offsets scale with zoom to hold
composition across the range. Ground clearance probes double past 26 m of
arm so crests between samples still lift the eye at long zoom. Wheel
input normalises deltaMode in input.js: line-mode mice and page-mode
wheels now zoom at the same pace as pixel-mode wheels, verified at 0.158
against 0.160 zoomDelta per notch, with a per-event cap of 0.32.

## Checks run

- `node --check src/core/input.js` passes.
- `node --check src/core/camera.js` passes.
- Numeric simulation of the shipped formulas: curve anchors, FOV table
  above, zoom notch counts, look drain percentages, breach detection
  timing for full and slow arcs, trauma decay time. All values in this
  report come from that run.
- `npm run build` completed with the vite success line in 34.92 s. The
  standing chunk-size warning remains, owned by the performance lane.
- Grep confirms zero em dashes and zero banned phrasing in both files.
- Ride POV screenshots need Anthony desktop Chrome, per the standing
  gate note. The VM has no WebGPU adapter, so feel claims here rest on
  the numeric simulation plus code reading.

## Anthony test list

1. Hold S until the worm settles slow, then release. The view should feel
   calm and narrow while braking, then open up as cruise builds.
2. At cruise, hold W, then add Shift. Each step should widen the view and
   pull the camera back a clear notch. Release both and feel the slower
   exhale back to cruise framing.
3. Press Space at cruise. Expect a small launch kick, a wider and higher
   frame through the arc, then a dip plus thump on touchdown.
4. Flick the mouse hard sideways. The turn should feel smooth with zero
   step jitter, and the final heading should match the flick size.
5. Scroll fully out. Most of the worm body should read in frame. Scroll
   fully in for a close rider and head framing. Count roughly 15 notches
   end to end on a standard wheel.
6. Carve hard at full boost, then repeat while braking. Banking should
   feel committed at pace and gentle while slow.

## Risks and requests for CEO

- Breach detection reads vertical velocity, so a future controller change
  to arc shape or peak height may need threshold retuning. Current
  thresholds hold for peak heights 3.2 m and 8.5 m alike.
- Launch trauma still fires from main.js on every Space press, including
  presses the controller rejects mid-air. The new launch kick only fires
  on a real arc, so a rejected press shakes without the kick. CEO may
  want the main.js trauma gated on the controller accepting the breach.
- Default zoom moved 14 m to 16 m. If Anthony prefers the tighter round 1
  framing, DIST_DEFAULT is the single knob.
