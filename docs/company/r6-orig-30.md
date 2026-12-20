# R6 Orig-30 QA Gate Checklists

Scope: player POV screenshot criteria per step, camera framing, track
visibility, revert points. Sources read: SNOWFLOW_NOTES.md, PROGRESS.md,
r4-28-screenshots.md, r5-27-qa-build.md, r5-28-qa-visual.md,
r5-10-camera.md, plus original src/main.js and src/core/camera.js in
~/workspace/snowflow-reference. This note is the only file touched.

## Teach-back summary of the relevant original code

Boot and frame loop, original src/main.js lines 163 to 297:

- Warm-up runs behind the loading screen. Terrain, figure, spray, wake,
  spells, sky, depth pass, and every post pass each await warmUp or
  whenReady (lines 173 to 190). Three real scene.render frames follow
  (lines 194 to 198). spells.finishWarmUp runs after those frames.
- The run loop starts before loading.done resolves (line 205 loop,
  line 282 done). Click only takes pointer lock in the original flow.
  Any timer or started flag we add needs its own gate plus a dt guard.
- dt comes from performance.now, capped at 100 ms, divided by 1000
  (lines 208 to 213). Real dt flows every frame. The original code has
  zero title gate feeding dt 0.
- Frame order: pollInput, character.update, figure.update,
  contact.update, rig.update with character.lean and speed01
  (line 232), post.update, sky, shadows, spells, terrain, wake, spray,
  scene.render, overlay.update, endFrame last.
- Scene has zero stock lights and ambientColor black (lines 105 to 106).
  Every original material computes its own lighting in custom WGSL.

Camera framing, original src/core/camera.js:

- Spawn framing values: yaw 2.4, pitch 0.17 rad looking down, distance
  6.2 m, shoulder 0.85 m, pivotHeight 1.62 m above feet, baseFov 1.02
  rad, near 0.12, far 4200 (lines 46 to 75). Zoom clamps 2.6 to 11 m.
  Pitch clamps minus 0.62 to 1.05 rad.
- Eye sits at pivot minus forward times distance, plus right times
  shoulder, plus up times 0.22 (lines 171 to 174). Shoulder shifts the
  eye right, so the character reads left of centre in frame. A centred
  character at spawn means framing drifted. Check it in every gate shot.
- Pivot chases the character through a spring, freq 7.5, critical
  damping. Hard acceleration pulls the camera back and the character
  drifts forward in frame. Movement pair shots must show this drift or
  a clear ground feature shift.
- Ground lift probes 6 points along the whole arm (ARM_SAMPLES 5,
  lines 177 to 196). Clearance demand ramps 0.35 to 1.0 of 1.35 m along
  the arm. Lift rises fast, rate 26, relaxes slow, rate 4.5. A crest
  behind the camera lifts the eye. Gate shots on a crest must keep sky,
  horizon, and character all in frame with zero terrain filling the view.
- Roll equals minus lean times 0.085, eased at rate 5 (lines 145 to
  146). Max bank near 4.9 degrees. Carve shots pass when the horizon
  tilts into the turn a small amount and settles level after the turn.
- FOV widens with speed01, factor 1 plus speed01 times 0.19 (line 141).
  Surf shots pass when the frame feels wider at speed with the horizon
  still readable.

Track visibility, from SNOWFLOW_NOTES.md system map:

- Deformation uses two 2048 RGBA16F ping-pong targets, 80 m window,
  toroidal addressing, brush API. Channels: depression, displaced mass,
  compression, ice. Feet and the surf groove stamp through SnowContact.
- Step 1 gate already proved the shape: W downhill left a visible track
  behind the character and the camera followed. Every later gate keeps
  that same proof. Track reads in the lower frame behind the feet,
  darker or rougher than untouched ground, with raised edges where the
  brush displaces mass.
- Track must persist after stopping. A groove visible only while moving
  fails. Turn the camera back along the path after a stop and shoot the
  trail line receding toward the horizon.

## Review verdict

Verdict: adopt the checklist below as the standing gate for every step.
Zero source diff proposed in this note. Step 2 palette gate stays
pending until the parent screenshot set passes in Anthony Chrome.
Step 3 UI reskin stays unpushed in index.html until Step 2 passes,
matching PROGRESS.md. One system per commit, own push, own gate,
revert to last green on any break.

## Capture protocol, every gate

- Machine: Anthony Windows Chrome, live production URL for the exact
  commit under test. VM shots cover title and fallback DOM only.
- Record beside each set: step, commit hash, live URL, date and time
  Hong Kong, quality preset, console errors copied verbatim.
- Hard reload once before the set. Wait for boot fade, then 5 more
  seconds. Full viewport PNG, no crop, same window size across gates.
- Click canvas once for pointer lock before movement shots. Hint line
  visible in the spawn shot.
- Movement proof comes in pairs: frame at rest, frame with W still held
  after 3 seconds. Ground features, character, and camera all shift
  between the pair.
- File names: r6-stepNN-name-shortcommit.png under docs/company/shots/.
  The words pov and ride go only on frames with a visible 3D scene.
  Fallback, block page, and title frames carry those words in the name.
- MD5 every new shot against the folder. A duplicate hash under a new
  name fails the set on the spot.
- Centre tripwire before human judgement: middle 60 percent of width
  and height holds under 5 percent near-black pixels, at least three
  luminance bands visible (sky, far dune, near ground), horizon findable
  by eye in two seconds.
- HUD, timer, speed, build success, and HTTP 200 count as supporting
  signals only. Canvas pixels in the centre decide pass or fail.

## Camera framing criteria, every gameplay shot

- Character left of centre at spawn, head below the horizon line, feet
  on the ground with a contact shadow, full body inside the frame.
- Sky fills the upper frame, ground fills the lower frame, horizon sits
  between them, peaks or far dunes visible past the horizon.
- Default zoom shot keeps the character near one quarter of frame
  height. Zoom in shot fills the frame with suit and scarf detail.
  Zoom out shot keeps character, track, and dune field all readable.
- Crest shot: near slope, far dunes, and sky all present, eye lifted
  clear of the crest, zero ground plane filling the whole view.
- Carve pair: lean and horizon bank match turn direction, left and
  right, bank stays small, horizon settles level after release.
- Surf shot: FOV wider than spawn, wake or trench trailing behind,
  spray at the feet, character still framed clear of the frame edge.
- Hard framing fails: camera inside the ground or body, character lost
  off frame, horizon rolled hard at rest, uniform black or single
  colour centre, boot screen or fallback text in a gameplay frame.

## Track visibility criteria, every gate from Step 2 onward

- Shot T1, moving: W held 3 seconds downhill, track line visible behind
  the feet in the lower frame, edges raised, floor shaded apart from
  untouched ground.
- Shot T2, stopped look-back: release keys, turn mouse 180 degrees,
  trail recedes in one readable line, older sections soften with
  distance inside the 80 m window.
- Shot T3, surf trench: right mouse held 3 seconds at speed, trench
  wider and deeper than the walk track, wake walls and spray in frame,
  then one frame after release with the trench still in the ground.
- Colour rule: track floor and berms stay in the sand family from
  Step 2 onward. Snow white, ice blue, or black trench pixels fail.
- Walk-over rule: walk pair crossing the trench line shows footprints
  and ground contact rendering clean over the groove.

## Per-step gate checklist

Step 1, exact copy, commit 25e6800. Status: PASSED. Snow terrain,
shadows, peaks, hooded character, W downhill with track, camera
follows. This set is the framing and luminance baseline. Keep it.

Step 2, palette only, pushed commit 538e17a per PROGRESS.md.
Shots: spawn idle matched to Step 1 framing, walk pair, surf trench
T3, spell set keys 1 to 5 in Step 1 colours, F1 overlay, track T1
plus T2. Pass: sand reads warm from feet to horizon, desert sky,
ripple detail on near slope, dune shading bands intact, character
unchanged, track in sand tones. Fail: snow white patches, blue sky,
flat single-tone ground, blown white sand, black centre. Revert
target on fail: 25e6800.

Step 3, UI reskin, prepared locally, unpushed. Shots: title with tab
bar visible, spawn idle with new hint line, F1 overlay over live
scene, walk pair. Pass: every visible word belongs to SANDWORM, text
readable against sand, movement untouched, framing matches Step 2.
Fail: old snow wording on screen, unreadable text, broken movement.
Revert target on fail: Step 2 green commit once its gate passes.

Step 4, character stillsuit palette and scarf. Shots: zoom-in close
at rest, close mid-walk with scarf in motion, spawn idle at default
zoom, surf shot. Pass: suit reads dark against sand, scarf present
and streaming, character easy to spot at gameplay distance, zero
clipping a player would call broken. Revert target: Step 3 green.

Step 5, wake and trench sand colours plus depth. Shots: T1, T2, T3
full set, walk-over pair. Pass: trench reads as disturbed sand,
persists after stop, berms raised, spray sand coloured. Fail: trench
vanishes on release, white or black trench, walls as hard cliffs.
Revert target: Step 4 green.

Step 6, spells renamed and recoloured. Shots: one frame per key 1
to 5 mid-effect, key 2 held, spawn idle after the set, overlay if
spell names show there. Pass: five effects fire, each in its new
colour family, ground clean after. Fail: dead spell, old water or
crystal colours, effect stuck on screen. Revert target: Step 5 green.

Step 7, worm body module. Shots: wide frame whole worm head to tail
with character for scale, close mid-body segment with ground contact,
movement pair if the worm moves in this step, walk pair with worm in
frame. Pass: one connected body, believable sand contact, rings shade
with the sun, walking untouched, frame rate playable to the eye.
Fail: floating body, missing segments, black tube, frozen scene.
Revert target: Step 6 green.

Step 8, riding on the surf state. Shots: mounted at rest, riding
pair 3 seconds apart, dismount frame, plain surf after dismount,
carve left and right while mounted, zoom out whole worm plus rider.
Pass: mount, ride, dismount all clean, camera keeps the pair framed
at every zoom, horizon readable, plain surf still works. Fail:
character inside the worm body, ride frozen, camera lost. Revert
target: Step 7 green.

Step 9, spice objectives and props. Shots: spawn with objective HUD
at start value, spice marker ahead with compass agreeing, collect
frame with HUD value changed, props in frame with shadows. Pass:
marker readable at distance, collect fires once, props sit on sand.
Fail: invisible marker, compass pointing away from the visible
marker, floating or black props. Revert target: Step 8 green.

Step 10, audio plus production ship gate. Shots: spawn with audio
indicator, mute on, mute off, walk pair, plus parent written note on
sound heard, mute, unmute, crackle or delay. Then full re-shoot of
hero frames from Steps 2 to 9 on the production build. Pass: every
frame shows a live scene behind any DOM, MD5 set clean, console
clean, timer and speed at rest before first click. Fail: any hard
fail anywhere sends the gate back to the owning step. Revert target:
Step 9 green.

## Risks

- NaN dt: a title gate feeding dt 0 into the controller divides by
  h equals 0, lean and carve go NaN, camera roll inherits NaN, view
  matrix goes NaN, HUD stays live over black. Gate defence: every set
  starts with a no-click title wait shot plus a first-click shot, timer
  and speed at rest before the click, scene visible behind the title.
  Shot mode bypassed this bug in round 3, so manual entry shots are
  mandatory beside any auto-ride capture.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move,
  final, common, varying outside Babylon dialect stay banned as
  identifiers. The original lib/terrain.wgsl line 219 warns scour
  replaces patch for exactly this reason. Gate defence: grep the diff
  for declarations using banned words before push, copy any WGSL
  compile error from console into the gate record verbatim.
- Stock materials: the scene holds zero stock lights and black ambient,
  so Babylon StandardMaterial renders black or compiles late inside
  render frames. Gate defence: new systems use custom WGSL matching
  the original pattern. Any stock material in a diff gets flagged in
  review before its gate shots count.
- warmUp: every new material and pipeline awaits warmUp or whenReady
  behind the loading screen, matching main.js lines 173 to 198. A
  material compiling inside a live frame can stall or black the first
  presented frames. Gate defence: boot wait plus 5 seconds before the
  first shot, spawn shot checked for a fully formed scene, console
  errors recorded, first-frame evidence treated as suspect.
- Extra watch items: uniform name or layout drift between WGSL and JS
  lists, sun azimuth 118 elevation 13 intensity 4.2 and exposure
  0.105 frozen until their own step, stale bundle posing as new build
  (hard reload plus commit hash in every file name covers this).

## Revert points

- Last proven green: Step 1 commit 25e6800, gate passed in Anthony
  Chrome. All reverts land here until Step 2 passes its gate.
- Step 2 candidate: commit 538e17a pushed, Vercel asset matched local
  build per PROGRESS.md, gate pending. It becomes the new revert point
  only after the Step 2 shot set passes and gets recorded.
- Step 3 candidate: index.html reskin held locally, unpushed. Discard
  or stash the local change on any Step 2 fail, redo after Step 2 green.
- Standing rule per step: own commit, own push, own screenshot gate.
  PASS promotes the commit to last green. FAIL reverts to last green,
  gate record names the failing frame plus one plain sentence of
  reason, step redone smaller, full gate list re-run. Verify the
  remote hash matches the gate record before any revert command runs.
