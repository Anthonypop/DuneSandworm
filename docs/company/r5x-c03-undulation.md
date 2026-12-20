# C3 Worm Division: spine wave formulas and dt safety

Dept C, note 03. Read-only audit of `src/worm/worm.js` (undulation at
lines 106-117, 380-428, 632-642, 645-654), `src/shaders/worm.vertex.wgsl`
(breathing, lines 106-115), `src/main.js` (clock, lines 297-300, 322, 358),
and `src/character/controller.js` (speed caps, lines 40-45; step cap,
line 165). Only this note was written. Formulas below are the shipped
code, transcribed. Proposed guards are marked as proposals for the owner.

## 1. Coordinates

- `d` is signed distance from the rider along the body, metres.
  `d = +15` is the mouth lip, `d = 0` is the rider station,
  `d = -48` is the tail tip (`WORM_HEAD_LEAD = 15`,
  `WORM_TAIL_LENGTH = 48`).
- `arc = 15 - d` is distance from the lip, so `arc` runs 0 at the head
  to 63 at the tail. The wave is written in `arc`.
- 59 rings total. Spacing is 0.75 m from head to rider, 0.9 m to
  `d = -18`, 1.4 m to `d = -32`, then 2 m to the tail. The rider ring
  is index 20, exactly at `d = 0`.
- Base spine first, wave second. Ahead stations integrate forward from
  the rider with a carve bend. Behind stations sample the rider path
  history by odometer distance. Heights come from terrain plus the lift
  profile, airborne falloff, and breach arc. Frames (tangent, right, up)
  are built, the wave displaces the spine, then frames are rebuilt so
  ring orientation follows the displaced spine. Order in `update`:
  `_buildSpine`, `_buildFrames`, `_applyUndulation`, `_buildFrames`,
  `_writeBody`.

## 2. The spine wave, exact formulas

Phase advance, once per frame (`worm.js:418`):

```js
this._phase += h * (0.9 + speed * 0.5);
```

So angular frequency is `omega = 0.9 + 0.5 * speed` rad/s, with `speed`
in m/s. The 0.9 term is an idle breathing rate: the body still swims at
a standstill. The 0.5 term ties phase to ground speed at half a radian
per metre travelled, before the idle term.

Displacement per ring (`worm.js:633-642`):

```js
wave = arc[i] * 0.42 - phase
lat  = sin(wave) * ampLat[i]
bob  = sin(wave + 1.3) * ampY[i]
sx[i] += rx[i] * lat
sz[i] += rz[i] * lat
sy[i] += bob
```

Reading the constants:

- Wavenumber `k = 0.42` rad/m. Wavelength
  `lambda = 2 * pi / 0.42 = 14.96 m`. The 63 m body carries about
  4.2 full wavelengths head to tail.
- Direction: a crest sits where `0.42 * arc - phase = pi / 2`, so
  `arc_crest = (phase + pi / 2) / 0.42`. Phase only grows, so crests
  travel toward larger `arc`, head to tail. Correct swim direction for
  forward travel.
- Wave speed along the body is `omega / k`. At cruise 26 m/s that is
  33.1 m/s, about 1.27 times ground speed. At top speed 37.5 m/s it is
  46.8 m/s, about 1.25 times ground speed. The wave outruns the body,
  which is what reads as propulsion.
- Vertical bob leads lateral sway by 1.3 rad, about 74.5 degrees, close
  to a quarter cycle. Each station traces a flat ellipse in the
  lateral-vertical plane instead of a diagonal line. That phase offset
  is the whole reason the motion reads as swimming rather than rocking.
- Lateral displacement uses only the XZ part of the right vector
  (`rx`, `rz`); `ry` is dropped. Sway stays horizontal even when the
  body rolls into a carve, and its magnitude shrinks slightly under
  roll because the horizontal projection of right shortens. Bob is pure
  world Y. Both choices keep the wave gravity-aligned, which suits a
  body half buried in sand.

## 3. Amplitude envelopes

Amplitudes are profile keys in `d`, smoothstep-interpolated by
`profileAt`, precomputed per ring in the constructor. Zero at the rider
station is the load-bearing property: the platform under the feet holds
still while head and tail swim.

Lateral `AMP_LAT_KEYS` (metres):

| d | 15 | 11 | 6 | 2.5 | 0 | -4 | -12 | -22 | -34 | -44 | -48 |
|---|----|----|---|-----|---|----|-----|-----|-----|-----|-----|
| amp | 0.30 | 0.16 | 0.07 | 0.02 | 0 | 0.10 | 0.34 | 0.62 | 0.90 | 1.05 | 1.10 |

Vertical `AMP_Y_KEYS` (metres):

| d | 15 | 10 | 5 | 0 | -8 | -20 | -34 | -45 | -48 |
|---|----|----|---|---|----|-----|-----|-----|-----|
| amp | 0.16 | 0.10 | 0.04 | 0 | 0.05 | 0.10 | 0.16 | 0.24 | 0.30 |

Notes on shape:

- Tail sway is 1.10 m on a tail radius of 0.08 to 0.48 m. The tail
  sweeps well outside its own thickness. That is the visible whip, and
  it happens where the body is mostly buried, so it reads through the
  dorsal ridge and the sand wake more than through the hide itself.
- Head sway is 0.30 m against a lip radius of 1.85 m. Small relative
  motion, enough to keep the head alive, small enough to steer.
- Smoothstep interpolation has zero slope at every key, so amplitude
  grows gently away from the rider. Neighbouring rings at `d = 0.75`
  and `d = -0.9` carry only a few centimetres. Feet stay planted.
- Worst spatial slope is at the tail:
  `max |d(lat)/d(arc)| = amp * k = 1.10 * 0.42 = 0.462`, a tangent tilt
  of about 24.8 degrees from the base spine. Ring spacing there is
  2 m, phase step between rings 0.84 rad, about 7.5 rings per
  wavelength. Sampled fine, no faceting risk from the wave itself.
- Worst lateral velocity is `amp * omega`. At the tail that is
  0.99 m/s at idle, 15.3 m/s at cruise, 21.6 m/s at top speed. The
  top-speed figure is a fast whip. Judge it on screen at full boost;
  if it strobes, the fix is a speed-dependent amplitude taper at the
  tail, not a phase change, since phase is what ties the wave to
  ground travel.

## 4. Secondary waves on the same phase

Two more motions ride on `_phase` or its clock. Keep them distinct
when tuning.

Peristaltic radius pulse (`worm.js:649-654`), inside `_writeBody`:

```js
env  = clamp01(abs(d[i]) / 3)
band = 1 + 0.04 * sin(arc[i] * 4.65)
         + 0.03 * env * sin(arc[i] * 4.2 - phase * 2.2)
radius = baseR[i] * band
```

- The 4.65 term is static plate banding, pitch
  `2 * pi / 4.65 = 1.35 m`, matching the uv plate pitch. It never
  moves. Amplitude plus or minus 4 percent of radius.
- The pulse term has wavenumber 4.2 rad/m, wavelength 1.50 m, and runs
  at 2.2 times the spine phase rate. Amplitude plus or minus 3 percent
  of radius, faded to zero within 3 m of the rider so the standing
  platform holds its radius. Rider ring radius is pinned to
  `RIDER_BACK_OFFSET = 1.2` exactly, banding included.
- Spatial sampling warning: wavelength 1.50 m against ring spacing
  0.75 m at the head is exactly two rings per wavelength, the Nyquist
  edge, and tail spacing 2 m undersamples it outright. In practice the
  pulse aliases into a slow shimmer along the tail. At 3 percent of a
  thin tail radius it is sub-centimetre there, so the aliasing is
  invisible. Do not raise pulse amplitude without raising ring density
  or lowering the 4.2 wavenumber.

Shader breathing (`worm.vertex.wgsl:114-115`), separate system:

```glsl
breatheEnv = smoothstep(2.0, 9.0, arc) * (1.0 - smoothstep(38.0, 54.0, arc))
breathe = sin(wormTime * 0.9 - arc * 0.35)
lift += breathe * 0.011 * radius * breatheEnv
```

- Fixed rate 0.9 rad/s, the same as the CPU idle rate, wavenumber
  0.35 rad/m, wavelength 17.95 m, crests travel head to tail, same
  direction as the spine wave. Amplitude 1.1 percent of radius,
  envelope zero at the lip, full through the mid body, zero past
  `arc = 54`.
- At idle the two waves share a frequency and drift only through the
  wavenumber difference. At speed the spine wave accelerates with
  ground speed while breathing stays slow. That layering is sound:
  breathing is a life signal, undulation is locomotion. Do not tie
  `wormTime` to speed.

## 5. Frequency table

Speed caps from the controller: brake 11, cruise 26, boost 30.5,
sprint 34, sprint plus boost 37.5 m/s.

| speed m/s | omega rad/s | freq Hz | period s | phase step at 60 fps | phase step at h = 0.1 |
|-----------|-------------|---------|----------|----------------------|-----------------------|
| 0 | 0.90 | 0.14 | 6.98 | 0.015 rad | 0.090 rad |
| 11 | 6.40 | 1.02 | 0.98 | 0.107 rad | 0.640 rad |
| 26 | 13.90 | 2.21 | 0.45 | 0.232 rad | 1.390 rad |
| 30.5 | 16.15 | 2.57 | 0.39 | 0.269 rad | 1.615 rad |
| 34 | 17.90 | 2.85 | 0.35 | 0.298 rad | 1.790 rad |
| 37.5 | 19.65 | 3.13 | 0.32 | 0.328 rad | 1.965 rad |

At 60 fps the largest step is 0.33 rad, about 19 degrees of phase per
frame. Smooth. The wave only gets coarse when frame time grows, which
is the dt story below.

## 6. dt safety, what the code already does right

Three clamps stack up before the wave sees a number:

1. `main.js:299-300`: `dtMs` clamped to 100 ms, then
   `dt = S.freezeTime ? 0 : dtMs / 1000`. A tab switch or hitch can
   hand over at most 0.1 s.
2. `worm.js:381`: `h = dt > 0.1 ? 0.1 : dt > 0 ? dt : 0`. This is a
   complete sanitizer for dt itself. Cases: dt above 0.1 becomes 0.1,
   dt in (0, 0.1] passes through, dt 0 stays 0, negative dt becomes 0,
   NaN dt becomes 0 because both comparisons are false, positive
   infinity becomes 0.1.
3. The worm receives real `dt`, while the character receives
   `gameDt`, which is 0 behind the title (`main.js:322, 358`). So the
   title backdrop worm undulates at the idle rate with speed 0, and
   the rider platform stays still because amplitude is zero at the
   rider ring. Breathing backdrop, planted feet. Keep this wiring.

Inside `update`, every time-dependent term multiplies `h` or passes it
to an exponential damp of the form `1 - exp(-rate * h)`:

- `_clock += h` and `_phase += h * omega`. At h = 0 both hold.
- Head bend, roll, breach smoothing, raise, and mouth use rates 2.2,
  4, 10, 2.5, and 3. For h in [0, 0.1] the damp factor stays in
  [0, 0.63], always a partial step toward target, never overshoot, at
  any frame rate. This is the correct frame-rate-independent form;
  a fixed lerp factor would not be.
- No division by `dt` or `h` anywhere in the worm. The divisions that
  exist divide by profile spans, history odometer spans guarded at
  0.0001, and frame lengths guarded at 0.0001 with a fallback axis.
  dt 0 cannot manufacture NaN inside this module.
- Warm-up calls `update(0, ...)` and gets a fully posed worm with
  buffers uploaded and zero state advance. Frozen frames and freeze
  time behave the same way: buffers rewrite from current state,
  nothing advances, nothing poisons. This is exactly the contract
  r5-07 asked for, and the worm meets it.

Bounded hitch behaviour: the worst single frame is h = 0.1 at top
speed, phase step 1.965 rad, under pi, so the spine wave still reads
as travelling the correct direction. Tail lateral jump that frame is
bounded by `2 * amp * sin(step / 2) = 2.2 * sin(0.98)`, about 1.83 m.
A visible snap after a hard hitch, bounded and self-healing next
frame, because phase is an accumulator with no velocity state to ring.

## 7. dt safety, the gaps

### Gap 1: worm h cap and controller h cap disagree

The controller steps with `h = Math.min(dt, 1 / 30)` (line 165). The
worm allows h up to 0.1. Below 30 fps the two clocks diverge:

- At 20 fps, dt = 0.05. The controller integrates 0.0333 s of travel.
  The worm advances phase for 0.05 s at full speed. The wave runs
  1.5 times fast relative to ground actually covered.
- At the 0.1 cap the ratio is 3. Phase advances as if 3.75 m were
  travelled at top speed while the rider moves 1.25 m.

The visual symptom is undulation speeding up exactly when the frame
rate drops, which is when motion already looks worst. Proposal for the
owner: cap worm h at `1 / 30` to match the controller, or substep the
phase advance. Capping is one character of code and also cuts the
worst phase step to 0.655 rad and the worst tail jump to about
0.71 m. The eased states (bend, roll, mouth) would also slow to
controller time on hitches, which is consistent: one simulation clock
for the whole rider-plus-worm system. Idle breathing behind the title
is unaffected at normal frame rates, since dt there is under 1/30
anyway.

### Gap 2: the peristaltic pulse aliases in time on hitches

Pulse phase rate is `2.2 * omega`. At top speed that is 43.23 rad/s.
Step per frame stays under pi only while
`h < pi / 43.23 = 0.0727 s`, about 13.8 fps. At the h = 0.1 cap the
pulse steps 4.32 rad in one frame and appears to jump backward for
that frame. At 30 fps the step is 1.44 rad, fine; at 60 fps 0.72 rad,
fine. This is a one-frame cosmetic artifact on severe hitches, and
Gap 1's cap fix removes it entirely, since h = 1/30 keeps the pulse
step at 1.44 rad worst case. No separate fix needed if Gap 1 lands.

### Gap 3: non-finite controller inputs poison phase permanently

dt is sanitized. Speed, lean, and carve are not:

- `speed = controller.speed || hypot(velocity.x, velocity.z)`. NaN
  speed falls through to the velocity branch, which rescues that one
  case. Infinite speed passes straight in: `phase += h * infinity`
  makes phase infinite, `sin(infinity)` is NaN, every spine point
  goes NaN, and the mesh vanishes for the rest of the session. NaN
  velocity with NaN speed reaches the same end.
- `clamp01` and `clampRange` pass NaN through, since both comparisons
  are false. NaN lean or carve enters the damp targets, and
  exponential damp preserves NaN forever: `x + (NaN - x) * k` is NaN
  at every h, including 0.
- `speed01` NaN flows into raise and mouth targets the same way.

This is the same failure family as the title-gate black scene in
r5-07, one module over. The controller is the known NaN source, so the
worm should treat its inputs as untrusted. Proposal, at the top of
`update`, before any state advances:

```js
const finiteOr = (v, fallback) => Number.isFinite(v) ? v : fallback;
const speed = Math.min(finiteOr(rawSpeed, 0), 40);
const lean = clampRange(finiteOr(controller.lean, 0), -1, 1);
const carve = clampRange(finiteOr(controller.carve, 0), -1, 1);
```

Capping speed at 40 also bounds omega at 20.9 rad/s even if a future
boost raises the controller cap, which keeps the phase-step bounds in
section 5 honest. Position and facing deserve the same check, since
NaN position seeds NaN history; that is spine safety rather than wave
safety, flagged here for the owner.

### Gap 4: phase and clock grow without bound

`_phase` and `_clock` accumulate forever. In JS doubles this is safe
for any realistic session: phase reaches about 1.2 million rad after a
day at cruise, and double-precision sine is still exact enough there.
The shader side is the weak point. `wormTime` is an f32 uniform.
After one hour the breathing argument `0.9 * t` is 3240 rad, where
f32 spacing is about 0.00024 rad, still smooth. After 24 hours it is
77760 rad with f32 spacing about 0.0078 rad, comparable to the
per-frame advance of 0.015 rad at 60 fps, so breathing would start to
step. Nobody plays for 24 hours straight, so this is hygiene, not a
bug. If the owner wants it closed:

- Wrap the uniform clock modulo `2 * pi / 0.9 = 6.981 s`, since
  breathing is its only shader use. Keep `_clock` itself monotonic if
  future systems want session time; wrap only the value handed to
  `setFloat`.
- Wrap `_phase` modulo `10 * pi`, not `2 * pi`. The spine wave needs
  phase modulo 2 pi, the pulse needs `2.2 * phase` modulo 2 pi, and
  10 pi is the smallest period satisfying both:
  `2.2 * 10 * pi = 22 * pi`, a whole number of cycles. Wrapping at
  2 pi would jump the pulse by `2.2 * 2 * pi mod 2 * pi = 0.4 * pi`
  every wrap, a visible radius snap every few seconds at speed.

## 8. Test list for the owner

1. dt sweep: call `update` with dt values -1, 0, NaN, 1/240, 1/60,
   1/30, 0.05, 0.1, 1, and Infinity at fixed speed 26. Assert phase
   advance equals `h * 13.9` with h from the section 6 table, and all
   spine coordinates stay finite.
2. Freeze test: freeze time on mid-ride for 5 s, then off. Spine must
   hold still, then resume with no jump. Regression test for the
   whole dt contract.
3. Hitch test: throttle to 10 fps at top speed. Before the Gap 1 fix,
   undulation visibly outruns ground travel. After it, wave speed
   relative to the sand stays constant and only frame coarseness
   remains.
4. Poison test: feed one frame of NaN lean and one of infinite speed
   through a stub controller. With the Gap 3 guard, the worm ignores
   both frames and continues. Without it, the mesh NaNs permanently,
   which is the demonstration that the guard is needed.
5. Title test: sit on the title for 30 s. Worm breathes and swims at
   the idle rate, rider feet planted, no drift in `riderBackY`.
6. Wrap test, only if Gap 4 lands: force phase near `10 * pi`, step
   across the wrap at speed, assert spine and radius continuity
   between the frames either side.

## Summary

- One travelling sine drives the spine: `k = 0.42` rad/m, wavelength
  14.96 m, head to tail, `omega = 0.9 + 0.5 * speed`. Lateral and
  vertical share the wave, bob offset by 1.3 rad, amplitudes zero at
  the rider and largest at the tail.
- A 2.2-rate peristaltic radius pulse and a fixed-rate shader
  breathing layer sit on top. Three waves, three jobs: locomotion,
  muscle, life.
- dt handling in the worm is already correct: h clamped to [0, 0.1],
  NaN and negative dt collapse to 0, no division by h, damp factors
  bounded, warm-up at dt 0 safe.
- Two real gaps: the worm h cap (0.1) disagrees with the controller
  cap (1/30), so undulation outruns the ground below 30 fps; and
  non-finite speed, lean, or carve would poison phase and the damped
  state permanently. Both fixes are small and local to `update`.
- Phase wrap, if wanted, is modulo 10 pi because of the 2.2 pulse
  rate. Clock wrap for the f32 uniform is modulo 6.981 s.
