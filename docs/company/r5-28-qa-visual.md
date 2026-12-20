# Employee 28, QA Visual, Round 5 Study

Scope: screenshots in `screenshots/`, prior maps `docs/company/28-qa-visual.md`
and `docs/company/r2-28-qa-visual.md`, and the Anthony black scene description
in COMPANY.md Round 3. Read only pass. This note is the only file touched.

Step labels note: no Round 4 or Round 5 step list exists in the repo at review
time, so this note defines steps 2 to 10 by system below. If the parent plan
numbers them differently, keep each shot set attached to its system name and
renumber. The gates stay the same.

## Verdict

Visual QA for gameplay has never passed. Every screenshot on disk is DOM or a
browser block page. Zero frames show the 3D scene. Anthony Round 3 evidence
(HUD live, timer and speed running, 3D scene uniformly near-black with a faint
reddish vignette, from the title backdrop onward, plus auto-start before
click) is the only real gameplay frame anyone has seen, and it fails.

## Evidence audit, all six screenshots viewed

| File | What the pixels actually show | Gate value |
|---|---|---|
| `screenshots/28-title.png` | Title DOM over a brown CSS gradient. Boot bar a faint hairline. Phase frozen at SUMMONING THE WORM because the harness blocked the main JS asset. | Title layout only |
| `screenshots/27-gate-title.png` | Same title DOM, boot bar fuller. Still zero canvas scene behind it. | Title layout only |
| `screenshots/28-fallback.png` | WebGPU failure DOM. Step 4 points at a Low button that this screen lacks. | Fallback only |
| `screenshots/27-gate-fallback.png` | Same failure DOM with the Low button restored. | Fallback only |
| `screenshots/28-ride-pov.png` | Byte identical to `28-fallback.png`. Same MD5, `fb881a5fad9ba4cdfdef06b2f5d4dae5`. The filename claims a ride POV. The pixels show the failure screen. | Zero. Mislabelled evidence |
| `screenshots/27-gate-gpu.png` | Chrome policy page, "This page is blocked". | Zero |

Prior map 28 said all of this plainly: adapter null on the VM, ride POV
unchecked, do not claim a visual pass. Round 2 map 28 checked text and
controls on paper and flagged ride POV for Anthony desktop Chrome again.
The failure came later, when shipped and playable language outran that
evidence. File names and green builds got read as proof. Pixels never agreed.

## Why the HUD fooled us

1. The HUD is DOM, fully separate from the canvas. `src/game/hud.js` builds
   its own overlay at z-index 40 with pointer-events none. It paints even
   when every pixel under it is black.
2. The numbers come from CPU state. In `src/main.js` the render loop updates
   the controller, objectives, HUD, and compass from plain JS values, then
   calls `scene.render()`. Speed and timer advancing proves the JS loop
   runs. It proves nothing about the GPU frame.
3. The title backdrop is CSS. A warm brown gradient with a dune arc looks
   designed with zero WebGPU output. On Anthony machine the black scene sat
   behind and under that styling, so the page still looked like a game.
4. The faint reddish vignette gave the black frame a finished feel. A graded
   edge reads as art direction at a glance. Uniform near-black centre pixels
   are the tell, and nobody measured them.
5. Auto-start made it look alive. Timer and speed moving before any click
   mimics a running game. COMPANY.md Round 3 lists auto-start as a second
   bug. Motion in DOM numbers hid stillness in the scene.
6. Our own evidence names lied politely. A file called `28-ride-pov.png`
   containing the fallback screen, and a file called `27-gate-gpu.png`
   containing a block page, let a skim reader count six screenshots and
   feel covered. Two title shots and two fallback shots also padded the set.
7. Build success and HTTP 200 filled the remaining gap. A clean Vite build
   proves modules bundle. It says nothing about WGSL compiling on a real
   adapter, uniforms landing, or exposure surviving the post chain.

Rule from now on: HUD, title, timer, speed, build, and HTTP status are
supporting signals. The gate evidence is canvas pixels in the centre of the
frame, viewed by a human, from Anthony Chrome.

## Universal gate rules, every step

### Teach-back, before any code for the step

The step owner writes five short answers in the step report. Parent reads
them before approving the change.

1. Original: which Snow Flow reference file and lines does this copy, and
   what does that code do, in my own words?
2. Invariant: what must stay identical in behaviour and in pixels?
3. Change: what exactly changes, file by file, and what stays untouched?
4. Prediction: what will the POV screenshot show if this works? Name the
   colours, shapes, and screen regions.
5. Failure signature: what will the screenshot show if this breaks the way
   Round 3 broke? Name the first pixel region to check.

After the shot: owner writes one line, prediction matched or prediction
missed, plus the reason for any miss. A miss with no explained cause stops
the line. The next step does not start.

### Capture protocol, parent in Anthony Chrome

- Machine: Anthony Windows Chrome, the only known WebGPU adapter. VM shots
  count for title and fallback DOM only.
- Build: production URL. Record the commit hash beside each shot set.
  Hard reload once before the set so a stale bundle cannot pose as new.
- Window: full viewport PNG at 1600x900 where possible, no crop, no
  DevTools in frame, quality Medium unless the step says otherwise.
- Naming: `screenshots/r5-stepNN-<name>.png`. A shot whose pixels show a
  fallback, block page, or title DOM gets that word in its name. The words
  pov and ride go only on frames with a visible 3D scene.
- Pairing: each gameplay shot gets a same-state `?debug=1` twin showing the
  F2 panel, so fps, camera, rider, ground height, sun, exposure, adapter,
  and last error sit next to the pixels they describe.
- Console: copy any red console error into the step report verbatim.
  A clean console with a black centre still fails. Pixels decide.
- Duplicate check: MD5 every new shot against the folder. A duplicate hash
  under a new name is an automatic fail for the set.

### Pixel tripwires, checked before human judgement

These catch the Round 3 signature mechanically. Human viewing still decides
pass or fail.

- Centre region (middle 60 percent of width and height, HUD areas excluded):
  near-black pixels under 5 percent of the region. Round 3 would score near
  100 percent.
- Centre region mean luminance within half to double the step 2 baseline,
  unless the step prediction says otherwise in writing.
- At least three visibly distinct luminance bands in frame: sky, distant
  dune, near ground, or the step prediction names its three.
- A horizon edge or a named silhouette must be findable by eye in two
  seconds. If the reviewer has to hunt, it fails.

### Hard fails, any step, stop and fix before continuing

- Uniform near-black or uniform single-colour centre.
- HUD, compass, title, or vignette visible with no scene behind them.
- Timer or speed moving before the first click, outside `?shot=` mode.
- Fallback screen, block page, or boot screen filed under a POV name.
- Duplicate MD5 across differently named shots.
- WGSL compile error, adapter error, or last-error text in the debug panel.
- Prediction missed with no explained cause.

## Step gates 2 to 10

### Step 2, pristine Snow Flow baseline

Teach-back focus: how the original boots, where sun, exposure, and post
values live, and why the reference frame looks the way it does.

Shots parent must capture:
- `r5-step02-baseline-title.png`: load, wait 5 seconds, no click. Title or
  hint state exactly as a player first sees it.
- `r5-step02-baseline-pov.png`: click centre once, hold W 3 seconds,
  capture while moving, default camera, no mouse move.
- `r5-step02-baseline-debug.png`: same ride with `?debug=1`, F2 panel open.
- `r5-step02-safe-pov.png`: `?safe=1`, click, hold W 3 seconds. This is the
  isolation frame from Round 3 planning and stays in every later set on
  request.

Pass: snow terrain, sky gradient, rider figure, and horizon all visible.
Timer starts only after the click. Debug panel shows a real adapter name
and no last error. This set becomes the luminance and colour baseline.
Fail: any hard fail, or baseline colours already shifted from the reference.
Nothing gets themed until this passes.

### Step 3, sand conversion, terrain and sky palette only

Teach-back focus: which uniforms and albedo values turn snow to sand, and
which lighting terms must stay untouched so dunes keep their shading.

Shots:
- `r5-step03-sand-pov.png`: same click plus W 3 seconds recipe as step 2.
- `r5-step03-sand-crest.png`: ride to a crest, stop with S, capture with
  near slope, far dunes, and sky all in frame.
- `r5-step03-sand-debug.png`: debug twin of the POV shot.

Pass: warm sand albedo, ripple detail readable on the near slope, sky warm
at the horizon, dune shading bands intact, zero blue snow tint, luminance
inside the tripwire band against baseline.
Fail: flat single-tone ground, blown white sand, blue shadows, black centre.

### Step 4, post chain, exposure, bloom, vignette

Teach-back focus: the order of tonemap, bloom, and vignette, what exposure
value the original ships, and what each pass does to a mid-grey frame.

Shots:
- `r5-step04-post-pov.png`: standard recipe, Medium.
- `r5-step04-post-low.png` and `r5-step04-post-high.png`: same spot and
  heading after switching quality on the title screen and reloading.
- `r5-step04-post-debug.png`: debug twin showing exposure and tonemap.

Pass: sand detail survives the grade at all three presets, sky keeps a
gradient, vignette stays a gentle edge effect, spice-orange accents glow
without white clipping. Centre luminance stays in band at every preset.
Fail: the Round 3 signature at any preset, crushed blacks, grey wash,
vignette eating the centre.

### Step 5, worm body

Teach-back focus: spine history, segment rings, mouth and teeth geometry,
and how the mesh uploads each frame without breaking the depth prepass.

Shots:
- `r5-step05-worm-behind.png`: standard recipe. Worm body and rings fill
  the lower centre, head visible ahead.
- `r5-step05-worm-side.png`: click, hold W 2 seconds, orbit mouse 90 degrees
  left until the worm reads in profile across the frame, capture moving.
- `r5-step05-worm-close.png`: scroll zoom in two notches, capture ring
  detail and hide shading.
- `r5-step05-worm-debug.png`: debug twin.

Pass: segmented tube reads as one animal, rings shade with the sun, mouth
and teeth visible in side or close view, body follows the path through a
turn, no holes, no stretched spikes, no black silhouette.
Fail: invisible worm, flat black tube, segments detached, head missing,
terrain showing through the body.

### Step 6, rider and scarf on the worm back

Teach-back focus: how the figure root offset plants feet on the worm back,
and how the cloth solver streams the scarf at speed.

Shots:
- `r5-step06-rider-behind.png`: standard recipe at speed, rider standing on
  the back, scarf streaming.
- `r5-step06-rider-side.png`: profile orbit as step 5, feet contact with
  the back visible.
- `r5-step06-rider-still.png`: stop with S, capture stance and scarf rest
  shape.

Pass: feet planted on the back with contact shadow, stillsuit palette dark
against sand, scarf flows behind and settles at rest, proportions read
human against the worm.
Fail: rider floating, sunk into the body, sliding sideways, scarf clipping
through the worm, figure black or missing.

### Step 7, movement, camera, breach

Teach-back focus: carve lean, speed FOV, camera arm and target height, and
the breach airborne arc with its landing flag.

Shots:
- `r5-step07-carve-left.png` and `r5-step07-carve-right.png`: hold W plus A
  for 2 seconds, capture mid-carve. Repeat with D.
- `r5-step07-breach-apex.png`: hold W and Shift 2 seconds, press Space,
  capture about half a second later at the top of the arc.
- `r5-step07-breach-land.png`: same run, capture just after touchdown with
  spray and trench visible.
- `r5-step07-zoom-out.png`: scroll out three notches at speed, whole worm
  and rider in frame with dune field around them.

Pass: lean matches turn direction, worm and rider leave the ground together
at apex, landing reads heavy with spray, camera keeps the pair framed at
every zoom, horizon stays level enough to read.
Fail: camera inside the worm, pair lost off frame, breach with no arc,
landing under the terrain, FOV warp bending the horizon hard.

### Step 8, trench, wake, spray, particles

Teach-back focus: deformation stamps, berm slump, wake walls, and the spray
pool, plus which of these write into the terrain the rider reads back.

Shots:
- `r5-step08-trench-behind.png`: ride 5 seconds, orbit 180 degrees to look
  back along the trench, capture walls and berms.
- `r5-step08-spray-speed.png`: W plus Shift at full speed, side orbit,
  spray curtain lit by the sun.
- `r5-step08-trench-stop.png`: stop, capture trench edge detail near the
  worm.

Pass: a clear trench trail with raised berms, sand-coloured spray denser at
speed, trench floor shading distinct from untouched sand, older trail
slumping soft.
Fail: no trail, black trench, spray as white snow, walls as hard geometry
cliffs, frame rate collapse in the debug twin.

### Step 9, abilities, spice objectives, props, compass

Teach-back focus: each ability colour identity, spice marker emissive and
collect radius, prop scatter and recycle, compass bearing maths.

Shots:
- `r5-step09-ability1.png` to `r5-step09-ability5.png`: fresh ride each,
  press the number key at speed (hold 2 for Spice Ribbon), capture at peak
  effect. Five separate frames, one per ability.
- `r5-step09-spice-ahead.png`: spice bloom marker visible ahead with the
  compass diamond pointing at it.
- `r5-step09-spice-collect.png`: capture on collect, HUD spice count and
  message visible over a live scene.
- `r5-step09-props.png`: rocks, dead trees, or marker stones in frame with
  the worm passing.

Pass: five abilities visually distinct and sand or spice coloured, marker
readable at distance, collect feedback fires once, props sit on the sand
with shadows, compass bearing agrees with the marker on screen.
Fail: blue water or ice colours, invisible marker, compass pointing away
from the visible marker, props floating or black, ability frame black.

### Step 10, title, HUD, settings, touch, production ship gate

Teach-back focus: boot stages and failure naming, HUD update path, quality
preset wiring, and why DOM proof can never substitute for canvas proof.

Shots:
- `r5-step10-title-wait.png`: load production URL, wait 5 seconds, no
  click. Timer and speed at rest, hint visible, scene or title backdrop
  exactly as shipped.
- `r5-step10-first-click.png`: one click, capture within a second. Ride
  starts from this click and no earlier.
- `r5-step10-hud-ride.png`: standard recipe, full HUD and compass over
  dunes, all text readable.
- `r5-step10-settings.png`: F1 overlay open over the live scene, desert
  labels, preset buttons correct.
- `r5-step10-fallback.png`: forced failure path if reachable, Low button
  present on the failure screen itself.
- Full re-shoot of steps 2 to 9 hero shots on the production build:
  baseline comparison, sand POV, worm side, rider behind, breach apex,
  trench behind, one ability, spice collect.

Pass: every frame shows a live scene behind any DOM, controls card matches
code including arrows and hold 2, no em dashes in visible text, quality
presets all render, MD5 set has zero duplicates, console clean, debug twin
shows adapter and no last error.
Fail: any hard fail anywhere in the set. One black frame in the production
set sends the whole gate back to the step that owns that system.

## Parent capture list, condensed

Per step, parent captures in Anthony Chrome and returns the PNG paths plus
commit hash, quality preset, and any console error text:

- Step 2: title wait, baseline POV, debug twin, safe POV. 4 shots.
- Step 3: sand POV, crest, debug twin. 3 shots.
- Step 4: post POV at Medium, Low, High, debug twin. 4 shots.
- Step 5: worm behind, side, close, debug twin. 4 shots.
- Step 6: rider behind, side, still. 3 shots.
- Step 7: carve left, carve right, breach apex, breach land, zoom out.
  5 shots.
- Step 8: trench behind, spray at speed, trench stop. 3 shots.
- Step 9: abilities 1 to 5, spice ahead, spice collect, props. 8 shots.
- Step 10: title wait, first click, HUD ride, settings, fallback, plus the
  8 production hero re-shoots. 13 shots.

Total 47 frames across the rebuild. Each set gets viewed, bug-listed,
fixed, and re-shot before the next step starts. That cadence is the gate.
A step with no returned PNG set has not happened, whatever the code says.

## Requests for CEO

1. Rename or delete `screenshots/28-ride-pov.png` and
   `screenshots/27-gate-gpu.png` so mislabelled evidence stops circulating.
2. Add the centre-region pixel tripwire to the screenshot harness so a black
   frame fails mechanically, even when a human skim misses it.
3. Keep `?safe=1` and `?debug=1` working through the rebuild. They are the
   isolation tools that make step 2 evidence reusable at every later step.
4. Hold shipped and playable language until the step 10 production set
   passes in Anthony Chrome.
