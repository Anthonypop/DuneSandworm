# r8-013 Lash visibility: capture artefact first, pale body second

Verdict: the tiny size in the stills is a capture artefact, proven by the
timing maths below. The pale colour is a real contrast weakness with a
one-number fix. Re-shoot with a long hold before any code change, then land
the two-line diff in this note if the held body still reads pale.

Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-021 to r7-030 spell notes, plus
src/spells/ribbon.js, spellSystem.js, bending.js, waterBody.js setParams,
src/shaders/water.fragment.wgsl and water.vertex.wgsl, src/core/input.js,
index.html hint line, all line by line. Current tree check: ribbon.js and
spellSystem.js carry zero Step 6 edits. Step 6 changed water shader colours
and the other spells' light RGB values only.

## Teach-back of the original Ribbon mechanism

Input and hold behaviour:

- Key 2 is the only held cast. Keys 1, 3, 4, 5 fire on tap through cast().
  input.js:100 sets spellHeld2 on Digit2 keydown. Keyup, window blur, and
  pointer lock loss each clear it. spellSystem.js:199 polls the flag every
  frame and holdRibbon() at :263 calls trigger() on the rising edge and
  release() on the falling edge.
- The hint at index.html:178 reads "2 lash" with zero hold cue. A player
  tapping 2 like the other four keys gets a throw, every time.

Aim and tip drive, ribbon.js _driveTip() :242-297:

- trigger() seeds the tip at the right hand, blend 0, count 0.
- Each held frame, the target sits at hand plus camera forward times reach
  2.5 m, plus camera right times a, plus camera up times b plus 0.34 m.
  a swings plus or minus about 2.1 m, b swings plus or minus about 1.2 m,
  on a 2:1 Lissajous with phase rate 2.55 rad/s, full cycle about 2.5 s.
  Camera aim sets the plane and the reach. The figure-eight does the motion.
- A spring with k 210 and damping ratio 0.92 chases the target. The tip
  commits a spine sample every 0.20 m of travel, SAMPLES 46, so a full
  spine spans about 9.2 m of tip history. The body is that history.
- blend eases 0 to 1 at rate 5.5/s through expDamp. Radius equals
  RADIUS 0.205 m times profile times stretch times blend. Profile peaks
  near u 0.1 at about 0.9 and tapers to zero at the tail. Stretch clamps
  0.55 to 1.35 and falls as tip speed rises, so fast parts run thin.
- Alpha param equals clamp01(blend times 1.3) at ribbon.js:622. Milkiness
  at the same call is 0.14, the lowest of the four water spells: sweep
  0.48, bloom 0.42, vortex 0.88. Ribbon also declares zero spell lights,
  by design, ribbon.js:625-631. Sun and sky light it alone.

Release and throw, ribbon.js release() :145-162 and _retire() :343-430:

- Key up throws the body. Head velocity steers onto camera forward plus
  0.18 up tilt at rate 5.5/s, thrust 62 exp decay, speed cap 21 m/s,
  gravity 9.81, quadratic drag. The head flies away from the camera, so
  the body foreshortens toward a dot. The original THROW_SPEED comment at
  :34-42 warns about exactly this read.
- The tail drains one sample per TAIL_LIFE 1.25 s divided by 46 samples,
  about 0.027 s per sample, faster as throw time grows. Ground hit pins
  the head, fires the splash fan, and drains at rate 7.0.
- update() ends the spell once count drops under 3 or blend under 0.02
  after release. A short body vanishes fast and leaves spray behind.
  Release burst emits about 70 droplets, shed emits 130 per second while
  held. Spray albedo is vec3f(0.70, 0.49, 0.29), pale sand. A tiny pale
  puff is the expected leftovers of a short cast plus a late still.

## Evidence: timing simulation of the shipped values

Rough 60 Hz simulation of the spring, blend, commit step, and drain, fixed
aim, hand at origin. Radius column is the fattest section reached so far.

| Hold time | Blend | Samples | Spine | Fattest radius | Drain after release |
|---|---|---|---|---|---|
| 0.10 s tap | 0.42 | 6 | 1.2 m | 0.04 m | 0.16 s |
| 0.20 s tap | 0.67 | 10 | 2.0 m | 0.11 m | 0.27 s |
| 0.50 s | 0.94 | 15 | 3.0 m | 0.20 m | 0.41 s |
| 1.00 s | 1.00 | 23 | 4.6 m | 0.22 m | 0.62 s |
| 2.50 s | 1.00 | 46 | 9.2 m | 0.23 m | 1.25 s |

Read: a tap gives a thin short body that drains inside half a second and
flies end-on. Two tapped casts plus stills taken after release match the
reported puff with zero code defect required. A 2.5 s hold gives the full
figure-eight the spell was built around. Size verdict: capture artefact.

Pale colour verdict: real, and separate. Three stacked causes, all values:

1. Milkiness 0.14 stayed frozen through Step 6. r7-021, r7-022, r7-024,
   and r7-026 each proposed 0.14 to 0.34. The shipped Step 6 took the
   saturated absorb and scatter values and skipped every milkiness row.
2. Thin body, short light path. Water fragment path equals radius times
   1.25 to 3.15 by view angle. At radius 0.10 m head-on, path 0.125 m,
   transmit with absorb vec3f(0.30, 1.05, 3.30) is about (0.96, 0.88,
   0.66): pale peach over golden sand. Deep orange needs the fat shoulder
   at grazing angles. Clear blue over white snow had hue contrast for
   free. Clear amber over amber sand has almost none.
3. Sky reflection mixes in with factor (1 minus milk times 0.88), which is
   0.88 at milk 0.14. Grazing sections read pale sky. Zero spell light
   adds zero separation from the dune behind.

## Exact smallest next diff proposal

Gate order matters. Shot A first, zero code. Diff second, only if Shot A
shows a full body reading pale. Two lines, two files, each revertable alone.

Line 1, src/spells/ribbon.js:622, milkiness only:

    old: water.setParams(s, PROFILE_TUBE, 0.14, clamp01(this.blend * 1.3), n);
    new: water.setParams(s, PROFILE_TUBE, 0.34, clamp01(this.blend * 1.3), n);

Effect at milk 0.34, from water.fragment.wgsl terms: slush mix 0.12 to
0.29, scatter factor (0.55 plus 1.3 milk) 0.73 to 0.99, sky fill factor
0.42 to 0.52, reflection factor 0.88 to 0.70, alpha milk term 0.13 to
0.31. The body gains opaque spice fill and loses pale sky wash. Radius,
timing, aim, throw, spray, and light count stay frozen.

Line 2, index.html:178, hint text only, boot DOM ids untouched:

    old: 2 lash
    new: hold 2 lash

Full line stays: click to look, wasd to move, 1 surge, hold 2 lash,
3 blow, 4 shards, 5 devil, f1 settings, with the existing separators.

Held back on purpose: RADIUS 0.205 to 0.24, a spell light for Ribbon, and
absorb retuning. Each is a bigger claim. Judge milk first, one variable
per gate, per SNOWFLOW_NOTES safe diff rules.

## NaN guards

- The diff touches one numeric literal and one hint string. Zero dt code,
  zero division, zero damp calls, zero new identifiers, zero WGSL edits.
  Reserved word risk is zero. warmUp paths stay frozen.
- Existing Ribbon guards stay as shipped: release direction hypot falls
  back to 1 at ribbon.js:158, splash speed fallback at :456, tangent
  fallback at :537-542, degenerate segment skip at dl over 1e-5 :563,
  frame seed fallback at :548, drag gated on speed over 0.001 :392.
- dt 0 safety: expDamp with dt 0 returns the current blend, spring step
  h equals 0 holds the tip still, drain per-sample time divides by a rate
  of 1.0 or more. The controller dt clamp from commit 4ebf2bc stays the
  upstream guard. Keep main.js freezeTime dt 0 behaviour frozen too.

## Gate screenshots needed

Player POV, Anthony Chrome, live link, open flat sand, camera level.

- Shot A, baseline, zero code: hold 2 for a full 2.5 s, screenshot while
  still holding, near the widest swing. Pass means a long figure-eight
  body is plainly present. This shot alone settles artefact versus defect.
- Shot B, after the diff, same pose and hold: body reads spice orange
  against the dune, fat shoulder deep, tail pale taper intact, zero flat
  white length, character and track unchanged.
- Shot C, release: let go after the hold, screenshot about 0.3 s later.
  Thrown body arcs away broadside, splash fan and score lines visible.
- Shot D, hint: title or start frame shows "hold 2 lash" inside the hint
  bar with zero overflow at normal window width.
- Fail paths: Shot A body missing or tiny after a true 2.5 s hold means a
  real defect, stop and audit strand acquire plus water upload before any
  colour work. Shot B muddy means milk 0.34 down to 0.26, one line, fresh
  shot. Shot B still pale means escalate to RADIUS 0.24 as its own step.

## Risks

- Scatter gain plus 36 percent on the fattest sections may push the
  shoulder toward the AgX shoulder at frozen exposure 0.105. Watch Shot B
  for flat pale gold. First trim is milk 0.26, exposure stays frozen.
- Milk lift may read muddy over golden sand, the r7 notes flag this exact
  risk. The 0.26 fallback covers it.
- Hint line grows by five characters. Overflow risk is low and Shot D
  checks it directly.
- Zero perf change: the slush branch already runs at milk 0.14, since the
  fragment threshold is 0.002. Geometry, alpha envelope, and draw count
  stay identical.

## Revert point

Step 6 commit 5040c4a, gate passed Dec 20 19:19-19:22 HKT, is the revert
target. The diff lands as its own commit after Shot A. Revert restores
0.14 and the old hint string, zero state migration, zero save impact.
Step 4b scarf work in cloth.js stays clear of both files in this diff.
