# Dept F2 regression list: black scene

Owner: Dept F, QA and Screenshot.
Scope: regression tests for the Dec 20, 2026 black scene.
This note changes no game code. It defines the tests and the evidence
each run must save.

## Symptom under guard

- HUD, timer, and speed ran live.
- The 3D scene stayed uniformly near black from the title backdrop onward.
- A faint reddish vignette was visible.
- The ride also auto-started before a click. That second bug rides with
  this list because both bugs shipped in the same frame path.

## Pass rule

A build passes only when every P0 test passes on a real WebGPU machine,
with saved screenshots viewed by a human. Code inspection alone never
passes this list. The VM has no WebGPU adapter, so title and fallback
shots from the VM cover only those screens. Ride POV proof needs Anthony
desktop Chrome or the parent driving his Chrome.

One failed P0 stops the gate. Shader and palette work waits until the
scene renders again. Fix one system at a time, then rerun from F2-BS-01.

## Evidence for every run

Save one folder per run under `screenshots/` with the date, build commit,
and machine name in the folder name. Each run records:

- Build commit and URL, local preview or Vercel.
- Browser name and version, GPU adapter line from the debug panel.
- Quality preset and the saved `sandworm-quality` value before boot.
- URL params used for each shot.
- Console errors, copied in full. Shader compile errors count as fails.
- One screenshot per test ID, named with the test ID first.
- Debug panel visible in at least one gameplay shot per mode.

## Pixel check, shared by all scene tests

Eyeball first, numbers second. For each gameplay screenshot, sample the
canvas area away from HUD, title text, and debug panel, then record:

- Mean luminance of the sampled area.
- Share of sampled pixels with luminance under 16 out of 255.
- Share of sampled pixels with luminance over 200 out of 255.

Provisional fail line: mean luminance under 25, or over 90 percent of
sampled pixels under 16. Calibrate these numbers once against the green
base commit 25e6800 screenshot set, then lock them in this file. Until
that calibration lands, a human viewing the shot holds the final call,
and the numbers serve as a tripwire.

A frame with live HUD over a near black canvas fails on sight, whatever
the numbers say. That exact picture is the bug.

## Preconditions

- Hard reload before each mode change. URL params read once at boot.
- Clear the saved quality pick before F2-BS-01, then set it per test.
- Close other GPU heavy tabs. Note any that stayed open.
- Wait for the boot bar to finish and the click to ride hint to show.
  A shot taken during warm-up proves nothing.

## P0 smoke gate

Run these five first, in order, on every build that touches rendering,
settings, boot, or UI layers.

### F2-BS-01 Plain boot, title backdrop

- Steps: open the game with no URL params, Medium preset, wait for boot
  to finish, take a shot before any click.
- Pass: sky, dunes, and rider area render behind the title. Title text
  and quality picker sit on top of a lit scene.
- Fail: black or near black backdrop, vignette alone, or title over void.

### F2-BS-02 No auto-start

- Steps: stay on the title for 10 seconds with no click. Watch timer,
  speed, and rider position. Then click once and hold W for 3 seconds.
- Pass: timer and speed hold still before the click. After the click and
  W, speed rises, the rider moves downhill, and a track forms.
- Fail: timer counts down, speed rises, or the rider moves before the
  click. Movement after the click with a black scene also fails.

### F2-BS-03 Gameplay POV

- Steps: click to ride, hold W for 8 seconds, steer left and right once
  each, take a shot mid ride.
- Pass: dunes with lit and shaded faces, sky gradient, worm and rider
  visible, trench or track behind, HUD readable, camera follows.
- Fail: any large uniform black region where terrain or sky belongs.

### F2-BS-04 Safe mode

- Steps: reload with `?safe=1`, wait for boot, click, hold W for 5
  seconds, take a shot with the debug panel visible.
- Pass: scene renders with worm and props hidden. Panel shows safe YES,
  sunElev 13.0, sunInt 4.2, exposure 0.105, lastError none.
- Fail: black scene in safe mode. That points at the original engine
  path, settings values, sky, terrain, figure, wake, spray, spells, or
  post. Stop and bisect there before touching new systems.

### F2-BS-05 Debug mode values

- Steps: reload with `?debug=1`, click, ride 5 seconds, shot with panel.
- Pass: scene renders. Panel shows safe no, sunElev 17.0, sunInt 4.6,
  exposure 0.15 on Medium defaults, fps above 0, camAboveGround above 0,
  adapter named, lastError none.
- Fail: black scene, zero or NaN values, camera at or under ground
  height, or any lastError text. Copy the panel lines into the run log.

## P0 mode and preset matrix

### F2-BS-06 Quality presets

- Steps: for Low, Medium, and High in turn, pick the preset on the title
  screen, reload, ride 5 seconds, take a shot. Record the panel preset
  line each time.
- Pass: all three render a lit scene, and the panel preset matches the
  pick after reload.
- Fail: any preset boots black, or the saved pick gets ignored.

### F2-BS-07 Saved pick from an old build

- Steps: set `sandworm-quality` to each of low, medium, high, and one
  junk value such as `ultra`, reloading after each set.
- Pass: valid picks apply. The junk value falls back to a working preset
  and a lit scene.
- Fail: black scene, boot stall, or a crash on the junk value.

### F2-BS-08 Screenshot modes

- Steps: load `?shot=1`, wait 8 seconds, shot. Reload with
  `?shot=boost`, wait 8 seconds, shot.
- Pass: both auto-ride with a lit scene, track visible, speed above 0.
- Fail: black frame in either mode. The harness gates depend on these
  params, so a fail here also blocks automated evidence.

### F2-BS-09 Plain mode after safe mode

- Steps: load `?safe=1`, ride 5 seconds, then load the plain URL in the
  same tab and ride 5 seconds.
- Pass: plain mode renders with worm and props back, normal sun and
  exposure values restored.
- Fail: safe values or hidden systems leak into the plain load.

## P1 system toggles

Use `?debug=1`. Toggle one system off, shot, toggle it back on, shot.
One change at a time. The scene must stay lit through every step, and
each toggle must visibly do its job.

### F2-BS-10 Post effects toggle

- Pass: post off still shows a lit scene with plainer grade. Post on
  restores the warm grade. Neither state goes black.
- Fail: black in either state. A black post-off frame clears the post
  chain and indicts the scene pass. A black post-on frame indicts post.

### F2-BS-11 Sky toggle

- Pass: sky off removes the sky dome while terrain stays lit. Sky on
  restores the gradient and sun glow.
- Fail: terrain goes black with the sky, which ties terrain lighting to
  a broken sky chain.

### F2-BS-12 Terrain toggle

- Pass: terrain off leaves sky and rider visible over the clear colour.
  Terrain on restores lit dunes.
- Fail: whole frame black with terrain off, which suggests a full screen
  pass or overlay covers the canvas.

### F2-BS-13 Worm toggle

- Pass: worm off hides the worm and the scene stays lit. Worm on brings
  the ringed body back under the rider.
- Fail: black in either state, or the rider floats with no worm and no
  ground contact reading.

### F2-BS-14 Props and spice toggle

- Pass: toggle off hides props and spice blooms, scene stays lit.
  Toggle on restores them with no hitch or black flash.
- Fail: black flash on toggle on. First compile of prop materials happens
  live in that moment, so a flash here is a named suspect.

### F2-BS-15 Trench deform toggle

- Pass: deform off stops new trench depth while riding, scene stays lit.
  Deform on restores the trench behind the worm.
- Fail: black terrain in either state.

### F2-BS-16 F2 panel toggle

- Steps: press F2 to hide the panel, ride 3 seconds, press F2 again.
- Pass: panel hides and returns, scene renders throughout, ride input
  keeps working after each press.
- Fail: panel stuck, scene black, or keys dead after F2.

## P1 stress and edge cases

### F2-BS-17 Abilities and breach

- Steps: ride, press Space for a breach, then cast abilities 1 to 5 in
  turn with a shot on ability 3.
- Pass: breach arc and landing render, each ability shows its effect,
  scene stays lit through all five casts.
- Fail: black frame during any cast, or an ability that eats the scene.

### F2-BS-18 Resize during ride

- Steps: ride, resize the window smaller, then larger, then full screen
  and back. Shot after each resize.
- Pass: scene fills the canvas at every size with correct aspect.
- Fail: black bars inside the canvas, stretched frame, or black after
  any resize.

### F2-BS-19 Tab switch and return

- Steps: ride, switch to another tab for 30 seconds, return, ride 5
  seconds, shot.
- Pass: scene renders on return, timer and speed behave sanely.
- Fail: black frame on return, or a frozen frame with live HUD.

### F2-BS-20 Long ride

- Steps: ride for 3 minutes with steering, boosts, and one restart with
  R. Shot at 1 minute and at 3 minutes.
- Pass: scene stays lit, far dunes stay hazed and visible, restart
  returns to a lit scene with timer reset.
- Fail: scene darkens over time, far field goes black while near sand
  stays lit, or restart lands on black. Far field black with lit near
  sand points at the atmosphere LUT or fog path.

### F2-BS-21 No WebGPU fallback

- Steps: load in a browser profile with WebGPU disabled, or block
  `navigator.gpu` before boot. Shot the result.
- Pass: boot screen names the failing stage in plain words and offers
  the Low quality path. No silent black page.
- Fail: blank or black page with no message. A named failure passes.
  Silence fails.

### F2-BS-22 Console sweep

- Steps: clear the console, reload plain mode, ride 30 seconds with one
  breach and one ability cast. Save the full console log.
- Pass: zero errors, zero WGSL compile messages, zero unhandled
  rejections.
- Fail: any error line, even with a lit scene. A shader that fails to
  compile on one GPU can black the frame on another.

## Regression triggers

Rerun the full P0 set, plus the listed P1 rows, when any of these land:

- Sun, exposure, fog, or atmosphere values: F2-BS-04, 05, 11, 20.
- Post chain, tonemap, bloom, TAA, or vignette work: F2-BS-10, 17.
- Terrain, height bake, or deformation changes: F2-BS-12, 15, 20.
- Worm, rider, scarf, props, or objectives changes: F2-BS-13, 14.
- Title, HUD, overlay, or loading layer changes: F2-BS-01, 02, 12.
- Settings, presets, or boot order changes: F2-BS-06, 07, 09.
- Each Step 2 system as it lands on the green base: full P0, plus the
  toggle row for that system, before the next system starts.

## Failure triage, in order

1. Safe mode black: fault sits in the original engine path or in values
   safe mode leaves alone. Bisect sky, terrain, and post with toggles.
2. Safe mode lit, plain mode black: fault sits in new systems or in the
   sand values. Toggle worm, then props, then post, one at a time.
3. Title backdrop black, gameplay lit: fault sits in boot order, warm-up
   frames, or a UI layer over the canvas.
4. Gameplay black, title lit: fault sits in the run loop, camera, or a
   system that wakes on first click.
5. Near sand lit, far field black: fault sits in fog or the atmosphere
   LUT path.
6. Black only on one preset: fault sits in preset values or in a feature
   that preset switches.
7. Black only after resize, tab return, or restart: fault sits in render
   target sizing or state reset.

Record the triage branch taken in the run log, with the shot that proved
it. Guessing without a shot restarts the hunt from zero.

## Sign-off table

Copy this table into each run log and fill every row.

| Test | Result | Shot file | Notes |
|---|---|---|---|
| F2-BS-01 title backdrop |  |  |  |
| F2-BS-02 no auto-start |  |  |  |
| F2-BS-03 gameplay POV |  |  |  |
| F2-BS-04 safe mode |  |  |  |
| F2-BS-05 debug values |  |  |  |
| F2-BS-06 presets |  |  |  |
| F2-BS-07 saved pick |  |  |  |
| F2-BS-08 shot modes |  |  |  |
| F2-BS-09 safe then plain |  |  |  |
| F2-BS-10 to 16 toggles |  |  |  |
| F2-BS-17 to 22 stress |  |  |  |

Gate call: pass only with all P0 rows green and shots viewed.
Anything else stays open, with the failing test ID named first.
