# R9-091 QA Gate: Walk, Emerge, Ride, Dive, Scarf, Restart

## Verdict

HOLD the single commit until every P0 shot below passes in Anthony's Windows
Chrome at real player POV. Code reading says the surf gate exists on paper.
Visual proof still decides, because the reported gate failure was visual:
worm floating overhead at spawn as a flat black slab, head missing, camera
clipping inside worm and scarf, scarf reading as a rigid strip.

Run order is fixed: one clean run Q0 to Q7, then edge run Q8. Capture video
for the whole run plus stills at the named timestamps. Name stills
`qa-q0-spawn.png` through `qa-q8-restart-edge.png`. Any P0 fail stops the
gate. Fix, then rerun from Q0. Partial reruns hide spawn and restart state.

## Evidence, file and line

- Surf input: `src/core/input.js:21` defines `surf` as RMB held.
  `src/core/input.js:68-71` sets it on button 2 only while pointer locked.
  `src/core/input.js:73-75` clears it on mouseup anywhere.
  `src/core/input.js:50-57` clears it on pointer lock loss.
  `src/core/input.js:109-113` clears it on window blur.
- Controller blend: `src/character/controller.js:120` copies `input.surf`
  into `surfActive`. `src/character/controller.js:123` eases `surf` at rate
  2.6 in and 3.4 out. `src/character/controller.js:128-129` switches to the
  surf step once `surf` passes 0.5, about 0.27 s after the press.
  `src/character/controller.js:32` caps surf speed at 19.5 m/s, 70 km/h on
  the HUD. `src/character/controller.js:27-28` sets walk 2.5 m/s and run
  5.4 m/s.
- Worm gate: `src/worm/worm.js:39` starts the mesh invisible.
  `src/worm/worm.js:43` starts `_emerge` at 0.
  `src/worm/worm.js:224-228` drives `_emerge` from `surfActive`, rate 2.0
  rising and 2.6 falling. `src/worm/worm.js:145` shows the mesh once
  `_emerge` passes 0.015. `src/worm/worm.js:231-235` hides it again at or
  under 0.015 with surf released. Timing from those rates: half emerged at
  about 0.35 s, 90 percent at about 1.15 s, dive fully hidden at about
  1.6 s after release.
- Emerge shape: `src/worm/worm.js:148-155` puts the head target 13 m ahead
  of the rider along facing. `src/worm/worm.js:190-196` sets head top
  1.15 m above ground at arc 0, easing to 0.22 m at arc 13 m and 0.04 m by
  arc 43 m, with an emergence wave sinking each station by radius plus
  2.4 m until its turn. `src/worm/wormGeometry.js:6` sets length 63 m.
  `src/worm/wormGeometry.js:10-13` sets mouth radius 2.55 m.
  `src/worm/wormGeometry.js:53-71` builds the mouth funnel.
  `src/worm/wormGeometry.js:72-86` builds three tooth rows. A correct ride
  shot therefore shows a round mouth and teeth 13 m ahead, body top just
  under the rider feet, tail low behind.
- Warm-up risk: `src/worm/worm.js:291-300` sets `_emerge` to 1 for pipeline
  compile, then returns it to 0 and hides the mesh.
  `src/main.js:189` calls warm-up behind the loading screen.
  `src/main.js:204-207` renders three real frames after warm-up. Q0 exists
  to prove nothing from warm-up leaks into the first visible frame.
- Shadow and prepass risk: `src/worm/worm.js:47-49` registers a shadow
  caster and `src/worm/worm.js:82-94` registers a depth prepass caster.
  Q0 and Q1 check for a worm shadow or dark slab on the sand while the
  beauty mesh stays hidden.
- Camera: `src/core/camera.js:41` sets near plane 0.12 m.
  `src/core/camera.js:54` sets default distance 6.2 m.
  `src/core/camera.js:171` stretches distance by up to 1.38x while surfing,
  about 8.6 m at full surf. `src/core/camera.js:191` raises ground
  clearance from 1.35 m to 2.25 m while surfing.
  `src/core/camera.js:29-32` clamps pitch to -0.62..1.05 rad and zoom
  distance to 2.6..11.0 m. Q5 pushes zoom and pitch to those clamps.
- Scarf: `src/character/cloth.js:323-357` builds the scarf, 12 by 14
  particles, pin rate easing from welded at the neck to 0.18 at the tail
  row. `src/character/cloth.js:411-418` sets apparent wind as field wind
  minus character velocity. `src/character/cloth.js:449-453` applies
  quadratic drag 0.085 times wind magnitude with damping 0.90.
  At 15 m/s the drag term is about 1.28 times wind speed, so the tail
  streams backward and flutters. A straight rigid strip at speed fails.
- Restart: `src/game/spice.js:33-35` binds R to restart.
  `src/game/spice.js:47-52` resets count, timer to 120 s, message, and
  target placement. `src/main.js:171` wires restart to `worm.reset()` plus
  `rig.reset()` only. `src/worm/worm.js:285-290` clears history, emerge,
  seeded flag, and visibility. Character position, velocity, facing, and
  `input.surf` keep their values across R. Q7 tests the clean path.
  Q8 exposes the edge.
- HUD: `src/game/spice.js:85-86` shows speed in km/h.
  `src/game/spice.js:83-84` shows the timer. Both give objective values
  inside every screenshot.

## Exact proposed change, with values

Change for this gate: zero source edits from this note. Adopt the shot list
below as the commit gate with these hard thresholds:

- P0 pass count required: 9 of 9 shots, Q0 to Q8, one build, one sitting.
- Worm pixels at spawn and walk: 0. Worm shadow pixels: 0.
- Head visible by 0.7 s after RMB press. Mouth rim and teeth readable by
  1.5 s. Full ride framing by 3.0 s.
- Ride speed reaches 50 km/h or higher on the HUD by 6.0 s of held RMB on
  flat or downhill sand, peak at or under 71 km/h.
- Dive: body clearly sinking by 0.8 s after release, fully gone by 2.0 s,
  still gone at 4.0 s.
- Camera: zero frames with worm or scarf interior filling the screen at
  zoom 2.6 m and pitch clamps -0.62 and 1.05 rad.
- Scarf: tail tip behind the shoulders and above hip height at 50 km/h or
  higher, visible curve, tip position shifts between two stills 0.5 s
  apart.
- Restart clean: HUD reads 0 / 12 and 2:00, worm absent, speed under
  5 km/h within 2.0 s of R when RMB stays released.

Conditional fix, only if Q8 fails, bundled into the same single commit:
extend `src/main.js:171` so restart also zeroes character velocity, sets
`character.surf` to 0, sets `character.surfActive` to false, and clears
`input.surf`. Values: velocity (0, 0, 0), surf 0, surfActive false.
Keep position and facing untouched so R stays a run reset, and Q7 framing
stays comparable.

## Shot script

Setup for every run: fresh page load, loading screen finished, wait 2.0 s,
click canvas once for pointer lock, mouse still, no wheel input. Default
zoom stays 6.2 m until Q5. Record video from before the click.

### Q0 Spawn, no worm. P0

Action: touch nothing for 3.0 s after pointer lock. Still at 1.0 s and
3.0 s. Slow mouse pan 360 degrees over 4.0 s, still at each quarter turn.
Pass: sand, sky, character, HUD only. Zero worm body, head, tail, shadow,
or dark slab overhead or on the ground in every frame. HUD speed 0.
Fail: any worm part or worm-shaped shadow visible. This is the reported
spawn failure, so one bad frame fails the gate.

### Q1 Walk, no worm. P0

Action: hold W for 4.0 s, release, wait 1.0 s. Still at 2.0 s into the
walk and at rest. Then hold Shift plus W for 3.0 s. Still at peak run.
Pass: gait reads as walking then running, HUD speed near 9 km/h walking
and near 19 km/h running, worm and worm shadow absent throughout, scarf
hangs and sways with a curve. Facing now matches camera yaw, which sets
up a straight emerge in Q2.
Fail: worm appears, slab shadow trails the character, legs blur at run
speed, scarf sticks out straight.

### Q2 RMB emerge. P0

Action: from rest, press and hold RMB. Touch no keys. Mouse still.
Stills at 0.3 s, 0.7 s, 1.5 s, 3.0 s after the press. Keep holding into Q3.
Pass: 0.3 s shows sand disturbance or first body rise ahead, zero overhead
slab. 0.7 s shows the head breaking the surface ahead of the rider.
1.5 s shows round mouth rim plus teeth, head top clear of the sand, body
running under and behind the rider. 3.0 s shows full ride framing, head
about 13 m ahead, camera pulled back toward 8.6 m, character standing on
the body line. Emerge reads head first, wave travelling down the body.
Fail: worm pops in whole, appears overhead, head missing or buried at
1.5 s, body floats above the sand with a visible gap and shadow gap,
camera jumps inside the body.

### Q3 Ride and steer. P0

Action: keep RMB held. Hold A for 1.0 s, centre 1.0 s, hold D for 2.0 s,
centre. Small mouse yaw left then right, about 15 degrees each. Total
held time reaches at least 8.0 s. Stills at 6.0 s held and mid D carve.
Pass: HUD speed 50 km/h or higher by 6.0 s held, peak at or under
71 km/h. Worm follows the carve with lateral sway, head stays ahead of
the rider through both turns, body stays under the feet, tail trails the
path. Camera banks gently, character stays in frame, head stays in frame.
Fail: head swings behind the camera, body cuts across the rider, speed
stalls under 35 km/h on flat sand, camera loses the character.

### Q4 Scarf at speed. P0

Action: during Q3 at 50 km/h or higher, take two stills 0.5 s apart with
mouse still. Repeat once during the D carve.
Pass: scarf streams backward past the shoulders, tail tip above hip
height, clear S curve along its length, tip position differs between the
paired stills, cloth stays outside the torso and outside the camera.
Robe hem lifts with the same wind, which cross-checks apparent wind.
Fail: scarf reads as one straight rigid strip, points down at speed,
clips through the back or head, fills the screen, or freezes identical
across both stills.

### Q5 Camera clip hunt. P0

Action: keep RMB held at speed. Wheel zoom fully in toward 2.6 m. Pitch
fully down, hold 1.0 s, still. Pitch fully up, hold 1.0 s, still. Wheel
zoom fully out toward 11.0 m, still. Return zoom near default by eye.
Pass: zero frames inside worm hide, mouth interior, or scarf cloth.
Character head and shoulders stay readable at minimum zoom. Ground
clearance keeps the camera out of the sand on crests. FOV widening at
speed stays subtle.
Fail: screen fills with flat black or brown interior, near plane slices
the scarf into a wall, camera dips under the sand surface.

### Q6 Release dive. P0

Action: at 50 km/h or higher, release RMB. Touch nothing. Stills at
0.3 s, 0.8 s, 1.7 s, 3.0 s, 4.0 s after release.
Pass: 0.3 s body still present and starting to sink. 0.8 s head and body
clearly lower, sand closing over the back. 1.7 s worm fully gone,
shadow gone with it. 3.0 s and 4.0 s stay clean while the character
glides out and gait resumes once speed drops. HUD speed decays smoothly.
Fail: worm vanishes in one frame, lingers past 2.0 s, leaves a shadow or
slab, reappears without RMB, legs blur during the glide.

### Q7 Restart clean. P0

Action: after Q6, wait until HUD speed reads under 5 km/h. Press R once.
Stills at 0.5 s and 2.0 s. Then hold W for 3.0 s, still.
Pass: HUD reads 0 / 12 and 2:00, message cleared, worm absent at spawn
framing and during the walk, camera back behind the character with no
snap through the body, speed under 5 km/h at 2.0 s.
Fail: worm visible after R, timer or count keeps old values, camera
starts inside the character or scarf.

### Q8 Restart edge plus re-press. P0

Action: hold RMB for 6.0 s to reach ride speed. Keep RMB held, press R.
Still at 0.5 s and 2.0 s. Then release RMB, wait 2.0 s, still. Then press
and hold RMB again for 3.0 s, still at 1.5 s and 3.0 s. Release, wait
2.0 s, final still. Also tap RMB three times, 0.2 s hold each, 0.5 s gap,
video only.
Pass: after R with RMB held, either the worm dives and stays down until a
fresh press, or it re-emerges cleanly head first with correct framing.
HUD resets either way. After release the worm dives fully by 2.0 s.
Second press re-emerges with head and teeth by 1.5 s, same as Q2. Rapid
taps produce partial rise and sink with zero slab, zero stuck body, zero
camera clip. Pointer lock loss mid-ride, tested once with Esc, dives the
worm within 2.0 s.
Fail: worm stuck visible after release, headless slab on re-press,
character keeps full ride speed long after R with RMB released, tap
leaves a frozen partial worm.

## Top risk

Restart state leak. `src/main.js:171` resets worm and camera rig while
character velocity, surf blend, and held RMB survive. Q8 can therefore
show a fast character with a fresh timer and a worm re-emerging under a
held button, which reads as a broken restart even when Q7 passes. The
conditional fix above closes it inside the same single commit. Second
risk: shadow or prepass casters drawing a slab while the beauty mesh
hides, covered by the shadow checks in Q0, Q1, and Q6.

## Test

1. Build the candidate once. Open it in Anthony's Windows Chrome.
2. Run Q0 to Q7 in one sitting, video plus named stills, values read from
   the HUD inside the frames.
3. Run Q8 in the same sitting.
4. Score each shot pass or fail against the thresholds. Attach stills to
   the gate note. One P0 fail holds the commit.
5. On full pass, make the single commit Anthony ordered, with the gate
   stills referenced in the commit message body.
