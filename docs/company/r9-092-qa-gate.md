# R9-092 QA gate: worm visibility, ride, dive, scarf, restart

## Verdict

Gate the single commit on five player POV screenshots taken in sequence in one session, plus one short screen recording for the emerge and dive transitions. Any single FAIL blocks the commit. The old failure signature counts as an automatic FAIL in every shot: flat black slab overhead, missing head, camera inside worm geometry, camera inside scarf geometry, rigid straight scarf strip.

Run at default camera distance with no zoom input during the gate. Zoom changes the framing and invalidates shot comparison.

## Evidence

- Worm starts hidden: `src/worm/worm.js:39` sets `mesh.isVisible = false`, and `src/worm/worm.js:43` starts `_emerge` at 0.
- Visibility follows emergence only: `src/worm/worm.js:145` sets `mesh.isVisible = this._emerge > 0.015`, and `src/worm/worm.js:231` to `src/worm/worm.js:232` hides the mesh once `_emerge <= 0.015` with surf released.
- Emergence follows the surf button: `src/core/input.js:70` sets `input.surf = true` on mouse button 2 while pointer locked, `src/core/input.js:74` clears it on release, `src/character/controller.js:120` copies it to `surfActive`, and `src/worm/worm.js:224` to `src/worm/worm.js:228` eases `_emerge` toward 1 at rate 2.0 per second while held and toward 0 at rate 2.6 per second after release. Math check: rate 2.0 reaches 0.90 emergence in about 1.15 s. Rate 2.6 falls to the 0.015 hide threshold in about 1.61 s.
- Fresh press realigns the body: `src/worm/worm.js:226` clears spine history on a fresh press, so the body rebuilds along current facing.
- Head placement while riding: `src/worm/worm.js:148` to `src/worm/worm.js:156` targets the head 13 m ahead of the rider along facing. `src/worm/worm.js:191` to `src/worm/worm.js:194` sets head top 1.15 m above sand tapering to 0.22 m at arc 13 m, with the emergence wave sinking stations under sand until their turn arrives, head first.
- Ride speed reference: `src/character/controller.js:32` caps surf speed at 19.5 m/s, `src/character/controller.js:128` enters surf stepping once the surf blend passes 0.5, and `src/character/controller.js:123` eases that blend at rate 2.6 entering and 3.4 leaving. Walk and run references sit at `src/character/controller.js:27` to `src/character/controller.js:28`: 2.5 m/s walk, 5.4 m/s run.
- Camera framing reference: `src/core/camera.js:54` sets default distance 6.2 m, `src/core/camera.js:171` stretches the arm by factor 1.38 at full surf for about 8.6 m, `src/core/camera.js:62` to `src/core/camera.js:63` sets shoulder offset 0.85 m and pivot height 1.62 m, and `src/core/camera.js:41` sets near plane 0.12 m. The arm clears terrain only, per `src/core/camera.js:191`, so worm and scarf clipping needs visual proof in shots 2 to 4.
- Scarf reference: `src/character/cloth.js:323` builds the scarf, `src/character/cloth.js:331` gives pin rates falling from Infinity at the neck to 0.18 at the tail, `src/character/cloth.js:416` to `src/character/cloth.js:418` feeds apparent wind from character velocity, and `src/character/cloth.js:451` applies quadratic drag at 0.085 times wind magnitude. At 19.5 m/s the tail has weak pinning plus strong apparent wind, so a flowing curved tail is the expected read.
- Restart reference: `src/game/spice.js:34` binds KeyR to restart, `src/main.js:171` wires restart to `worm.reset()` plus `rig.reset()`, and `src/worm/worm.js:285` to `src/worm/worm.js:289` clears history, zeroes emergence, and hides the mesh.
- Warm-up caution: `src/worm/worm.js:291` to `src/worm/worm.js:300` forces emergence to 1 for pipeline compile, then returns emergence to 0 and hides the mesh. Shot 1 therefore starts after the loading screen clears, with a 2 s idle wait before the screenshot.

## Exact proposed change

Add this gate as a docs only change inside the same single commit. Zero source edits from this note. Shot list with exact timing and pass criteria:

### Shot 1: walk, no worm. File `qa-01-walk-no-worm.png`

1. Load the game, click to pointer lock, wait 2 s idle facing spawn direction.
2. Hold W for 4 s at walk speed, release, wait 1 s.
3. Screenshot with the character centred and open sand ahead.

PASS criteria, all required:
- Zero worm pixels anywhere in frame: no slab overhead, no body arc, no head, no worm shadow crossing the sand.
- Character fully visible, head to feet, with scarf hanging down the back.
- Camera outside all geometry: no black interior fill, no clipped cloth plane covering the view.

### Shot 2: hold RMB, emerge and ride. Files `qa-02a-emerge.png`, `qa-02b-ride.png`, plus recording `qa-02-emerge.mp4`

1. From shot 1 position, hold right mouse button and keep holding through shots 2 and 3 timing start.
2. Screenshot A at 0.6 s after press. Screenshot B at 3.0 s after press, still holding, steering straight.
3. Record video from press to 3.0 s.

PASS criteria, all required:
- Screenshot A shows the head breaking sand ahead of the rider, roughly 13 m ahead per `src/worm/worm.js:148`, with body stations still rising behind it in sequence.
- Screenshot B shows a readable head with mouth opening ahead, body top running under the rider feet near 0.22 m above sand at the rider station, and tail trailing behind.
- Head stays in the forward half of the frame for the full recording. Head vanishing overhead or sliding behind camera equals FAIL.
- Worm surface shows lit shading variation across its width. A uniform flat black fill across the body equals FAIL.
- Camera stays outside worm and scarf for every recorded frame. One interior frame equals FAIL.
- Rider feet stay planted on the body line with no floating gap taller than one boot height.

### Shot 3: release, dive. Files `qa-03a-dive.png`, `qa-03b-gone.png`, plus recording `qa-03-dive.mp4`

1. Release right mouse button at full ride speed.
2. Screenshot A at 0.7 s after release. Screenshot B at 2.5 s after release.
3. Record video from release to 2.5 s.

PASS criteria, all required:
- Screenshot A shows the body sinking into sand with head lower than shot 2B and sand line cutting across the body.
- Screenshot B shows zero worm pixels and zero worm shadow, matching shot 1 cleanliness. The 2.5 s wait covers the 1.61 s hide threshold math with margin.
- Character transitions to ground travel with legs resuming gait once speed falls under run pace, per `src/character/controller.js:260`.
- No pop: the recording shows continuous sinking frames between full ride and hidden. A one frame disappearance from full height equals FAIL.

### Shot 4: scarf at speed. File `qa-04-scarf-speed.png`

1. Hold right mouse button again, ride straight for 5 s to approach top speed near 19.5 m/s.
2. Screenshot while still holding, camera at default distance, character centred.

PASS criteria, all required:
- Scarf tail streams behind the rider with visible curvature: tail tip offset sideways or vertically from the neck line by at least one head width.
- Scarf shows at least two direction changes or one clear S curve along its length. A single straight rigid strip equals FAIL.
- Scarf stays clear of the camera near plane: no cloth fill covering more than 10 percent of frame width.
- Robe hem also streams backward, confirming apparent wind reaches cloth at speed.

### Shot 5: restart. File `qa-05-restart.png`

1. While riding with right mouse button held, press R.
2. Release right mouse button, wait 2 s, screenshot facing spawn direction.
3. Then hold W for 2 s and confirm walking works.

PASS criteria, all required:
- Zero worm pixels and zero worm shadow in the screenshot, matching shot 1.
- Character back at spawn area, upright, scarf hanging down the back.
- Camera framing matches shot 1 distance and shoulder offset, with no leftover surf arm stretch.
- Walking input moves the character immediately after restart.

### Gate rule

- Five shots plus two recordings, one session, in order 1 to 5.
- Every PASS criterion holds, then the single commit proceeds.
- Any FAIL stops the commit. Fix, then rerun the full gate from shot 1 in a fresh session.

## Top risk

Screenshot timing drift. Emergence and dive run on exponential rates, so a screenshot taken 0.5 s late in shot 2A or shot 3A can show a fully risen or fully hidden worm and mask a broken transition. The two recordings carry the transition proof, and screenshots alone never pass shots 2 and 3.

Secondary risk: pointer lock loss clears surf input per `src/core/input.js:50` to `src/core/input.js:55`, which triggers an early dive mid gate. A dive during shot 2 or 4 with pointer lock lost counts as a void run, rerun the gate.

## Test

1. Serve the game locally, open in Anthony Windows Chrome, click to pointer lock.
2. Execute shots 1 to 5 exactly as timed above, saving files with the exact names listed.
3. View every screenshot at full size and scrub both recordings frame by frame around press and release moments.
4. Record PASS or FAIL per criterion in the commit message body, with shot filenames.
5. Commit once, only after a full PASS run.
