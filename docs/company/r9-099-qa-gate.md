# r9-099 QA gate: walk, emerge, ride, dive, scarf, restart

## Verdict

Adopt the eight-shot gate below as the merge blocker for the ONE commit.
Every shot gets a screenshot or a 0.2 s burst, taken from the player point
of view, at the stated time mark. The commit ships only when all eight
shots pass in one clean run, in order, on a fresh page load. Any single
fail sends the whole commit back. Partial passes count as a fail.

The code already carries surf gating, so the gate mainly proves the
gating holds on screen and catches the three known visual failures:
flat black slab overhead, camera inside worm and scarf, rigid scarf.

## Evidence

Surf gating chain, as read in source:

- `src/core/input.js:21` holds `surf: false` for RMB. Line 70 sets it on
  `mousedown` button 2 while pointer locked. Lines 73-75 clear it on
  `mouseup`. Lines 52-57 clear it on pointer lock loss, lines 109-113
  on window blur.
- `src/character/controller.js:120` copies `input.surf` into
  `surfActive` each frame. Line 123 eases the surf blend at rate 2.6 in,
  3.4 out. Line 32 caps surf speed at 19.5 m/s, which reads 70 km/h on
  the HUD (`src/game/spice.js:85-86`).
- `src/worm/worm.js:39` starts the mesh hidden. Line 43 starts
  `_emerge` at 0. Lines 224-230 drive `_emerge` toward 1 while
  `surfActive`, at rate 2.0 in and 2.6 out. Lines 231-235 hide the mesh
  and return early once `_emerge <= 0.015` with RMB released. Line 145
  ties visibility to the same 0.015 threshold.
- Emerge timing from rate 2.0: `_emerge` reaches 0.74 at about 0.67 s.
  The head station then sits fully raised, since line 194 gives
  `eRaw = _emerge * 1.35 - t * 0.35` and the head has t = 0. The body
  station under the rider, arc about 13 m, t about 0.21, finishes
  rising at about 0.79 s. The tail finishes last, close to 1.5 s.
- Dive timing from rate 2.6: `_emerge` decays to the 0.015 hide
  threshold at about 1.62 s after release. Gate limit: 1.7 s.
- Head placement: `src/worm/worm.js:148-155` puts the head target 13 m
  ahead of the rider along facing. Lines 190-193 set head top 1.15 m
  above sand, easing to 0.22 m at arc 13 m under the rider feet and
  0.04 m at the tail. Head radius is 2.55 m at the rim
  (`src/worm/wormGeometry.js:11`), body length 63 m (line 6), mouth
  funnel and three tooth rows at lines 53-86.
- Head colour: `src/shaders/worm.fragment.wgsl:56-64` adds ring groove
  darkening every 1.35 m of arc plus sand dusting on up-facing hide.
  Lines 74-87 add sun diffuse, specular and a warm rim. A correctly lit
  head shows brown bands and a bright top. Uniform black means the
  lighting path broke, and the shot fails on pixel variance alone.
- Camera: `src/core/camera.js:41` sets near plane 0.12 m. Line 54 sets
  default distance 6.2 m, lines 31-32 clamp zoom to 2.6 m and 11.0 m.
  Line 171 stretches the arm by up to 1.38x while surfing, so the ride
  camera sits about 8.6 m behind the rider at full surf. Lines 179-200
  lift the arm to keep 1.35 m ground clearance, plus 0.9 m while
  surfing. The worm body passes under this arm, since the body trails
  from the head at 13 m ahead, through the rider, and past the camera.
  Camera clip risk peaks at minimum zoom and at pitch extremes
  (lines 29-30: pitch -0.62 looking up, 1.05 looking down).
- Scarf: `src/character/cloth.js:323-358` builds a 12 by 14 tube,
  pin rates falling from Infinity at the neck to 0.18 at the tip
  (line 331). Lines 411-418 compute apparent wind as field wind minus
  character velocity. Lines 449-467 apply quadratic drag,
  `drag = 0.085 * wmag`. At 19.5 m/s the drag acceleration reaches
  about 32 m/s2, over three times gravity, so a healthy scarf streams
  back near horizontal at full speed. A rigid strip at speed means the
  solver, the pin table, or the velocity feed broke.
- Restart: `src/game/spice.js:33-36` binds R to `restart()`, lines
  47-52 reset count, timer and target, and `src/main.js:171` wires
  `onRestart` to `worm.reset()` plus `rig.reset()` only.
  `src/worm/worm.js:285-290` clears history, zeroes `_emerge`, hides
  the mesh. Character position, velocity and `input.surf` survive a
  restart. Holding RMB through an R press therefore re-emerges the
  worm at once. Shot 7 exists to catch exactly that.
- Shadow and prepass casters register the worm mesh into render lists
  (`src/worm/worm.js:47-49`, lines 82-94). A hidden worm must also cast
  zero shadow and write zero prepass depth. Shot 1 checks the sand for
  a worm-shaped shadow blob at spawn.

## Exact proposed change

Add this gate as `docs/company/qa-gate.md` in the same ONE commit, and
run it before the commit lands. No source change ships inside the gate
itself. Fixes for gate failures land inside the same single commit,
then the full gate reruns from shot 1.

Setup, identical every run:

1. Fresh page load. Wait for the loading screen to finish.
2. Click once to pointer lock. Touch nothing else.
3. Leave zoom at default 6.2 m until shot 4 says otherwise.
4. Record video at native frame rate for the whole run. Pull stills at
   the time marks below. Keep the HUD in frame; the speed readout is
   the speed proof for shots 3, 4 and 5.

Shot 1, spawn idle, no worm. Hold still 3 s. Pitch fully up, then
fully down, then level. Pass: zero worm pixels in every frame, zero
worm shadow on the sand, full character visible head to boots, sky and
dunes only overhead. Fail: any dark slab, band, or shadow blob.

Shot 2, walk, no worm. Hold W 5 s, then Shift+W 3 s, then A and D
2 s each, orbiting the mouse a full 360 degrees during the run. Pass:
zero worm pixels throughout, HUD speed peaks at 20 km/h or below
(run speed 5.4 m/s reads 19 km/h), gait steps land with the feet.
Fail: worm appears, or speed reads surf range while walking.

Shot 3, RMB emerge. Stop. Press and hold RMB, keep holding. Stills at
press +0.3 s, +0.7 s, +1.5 s, camera level behind the rider. Pass:
at +0.3 s the head dome breaches the sand about 13 m ahead; at +0.7 s
the head top stands clear of the sand with visible ring grooves and a
lit brown top, brightest head pixels at least twice the darkest; at
+1.5 s the body runs under the rider feet with its top just under the
boots and the tail settled behind. Fail: head missing, head reads as
flat black, body floats over the rider, or emergence starts before
the press.

Shot 4, ride and camera. Keep holding RMB 10 s straight. Pass: HUD
reaches 60 km/h or higher, head stays ahead and centred in the travel
direction, body tracks under the rider through a 2 s A carve and a
2 s D carve. Then, still holding, wheel zoom fully in to 2.6 m, hold
2 s; wheel fully out to 11 m, hold 2 s; pitch fully up 2 s, fully
down 2 s. Pass: zero frames with the camera inside the worm, zero
near-plane slices through the body, zero frame-filling dark interior,
rider and head stay readable at every zoom and pitch. Fail: any clip
frame, even one.

Shot 5, scarf at speed. Still holding RMB at 60 km/h or higher, pull
five stills 0.2 s apart, camera level. Pass: scarf streams behind the
shoulders, tip rises to about shoulder height, tip position and curve
shape change between consecutive stills, cloth clears the camera at
minimum zoom from shot 4. Fail: straight rigid strip, identical angle
across all five stills, tip hanging at rest length, or scarf covering
the lens.

Shot 6, release dive. At 60 km/h or higher, release RMB. Stills at
release +0.3 s, +0.8 s, +1.7 s. Pass: head sinks first, body follows
station by station, worm fully gone by +1.7 s, character glides out
and gait resumes as speed falls. Zero pop: the last visible frame
shows the body already mostly under sand. Then press RMB again within
0.5 s of a second release, and once more after a full dive. Pass both
times: head re-emerges ahead, aligned with facing, zero sideways slab
across the camera. Fail: worm lingers past 1.7 s, vanishes in one
frame from full height, or reappears misaligned.

Shot 7, restart. Ride at speed holding RMB, press R while still
holding. Pass: HUD reads 0 / 12 and 2:00, worm hidden, and the worm
stays hidden until RMB releases and presses again. Release RMB, press
R once more. Pass: same HUD reset, zero worm, walk controls answer at
once. Fail: worm visible after either R press, stale count or timer,
or dead controls. Current code likely fails the holding-RMB half,
since restart leaves `input.surf` and character velocity untouched.
The fix inside the ONE commit: clear `input.surf` and zero character
velocity in the restart path, then rerun from shot 1.

Shot 8, pointer lock loss. Ride at speed, press Esc, wait 2 s, click
to relock. Pass: worm dives on lock loss, character slows to a stop,
zero worm after relock until the next RMB press, then a clean emerge
matching shot 3 timing. Fail: worm frozen mid-ride, surf stuck on, or
character running off while unfocused.

Gate record: save the eight stills plus the run video with the commit
message reference. The commit message states gate pass and lists the
eight shot times. A run with any retake of a single shot counts as a
new full run.

## Top risk

The gate passes on a flat, straight, default-zoom run while the real
failure hides at extremes: minimum zoom, pitch limits, hard carves on
a dune face, restart mid-hold. Shots 4, 7 and 8 cover those corners on
purpose. Skipping them for time reopens the exact camera-clip and
restart bugs Anthony already hit. Second risk: screenshot timing
drift makes emerge and dive marks meaningless, so the HUD clock and
the press moments stay visible in the recording for frame counting.

## Test

Run the gate once against the current build before any fix lands, and
record which shots fail. Expected current result: shots 1, 2, 3, 6
and 8 pass on the strength of the surf gating in `src/worm/worm.js`;
shot 7 fails on the holding-RMB restart; shots 4 and 5 decide whether
camera clip and rigid scarf survive. Then land fixes plus this gate
in the ONE commit, rerun all eight shots in order on a fresh load,
and ship only on eight passes in a single run. Repeat the full gate
after any later change touching worm, camera, cloth, input or spice.
