# R6 orig-10: QA gate checklists

Scope: player POV shots, camera framing, track visibility, revert points.
Review only. Zero source edits in this note.

## Teach-back: original code

- Boot and warmUp: `snowflow-reference/src/main.js` lines 168 to 205
  compile every system behind the loading screen. Terrain, figure, spray,
  wake, spells, sky, depth pass, and each post pass await `whenReady`.
  Three real frames then run. `spells.finishWarmUp()` runs last.
  A clean boot therefore proves pipelines compiled. It proves zero pixels.
- Frame loop: `main.js` lines 207 to 212 cap frame time at 100 ms and
  pass real dt in seconds. Lines 222 to 255 run character, figure,
  contact, camera rig, post, sky, spells, terrain, wake, spray, render.
  Contact runs after figure pose, so prints land under planted boots.
- Camera: `src/core/camera.js` owns position, fov, rotation each frame.
  Spawn values: yaw 2.4, pitch 0.17, distance 6.2 m, shoulder offset
  0.85 m, pivot height 1.62 m, fov 1.02 rad, roll 0. Pitch clamps to
  -0.62 to 1.05. Zoom clamps distance to 2.6 to 11 m. A damped spring
  chases the pivot, so speed pulls the character forward in frame.
  Ground lift probes the full arm and lifts the eye over crests.
  Roll equals lean times -0.085, damped at rate 5. Roll feeds the view
  matrix direct. NaN roll blacks the whole frame. HUD stays live.
- Tracks: `src/character/snowContact.js` writes three brush kinds into
  the deformation field. Footfall prints: 0.20 m wide, 0.34 m long,
  yawed with the body. Body drag: shallow scuff joins prints into a
  trail. Surf groove: 0.30 m half width, elongation 2.6, deep centre,
  berms outside the turn. `src/terrain/deformation.js` queues brushes
  per frame into two ping-pong targets over an 80 m window.
  Key QA fact: tracks form behind the character. A forward POV frame
  hides most of the trail. Every track gate needs a look-back frame.
- Prior notes agree: r4-28 gives the shot set and per step gates.
  r5-28 gives pixel tripwires and hard fails. r5-10 gives camera math
  and the NaN roll chain. This note merges them into one checklist.

## Review verdict

Verdict: HOLD. Step 2 palette gate stays pending until parent shots in
Anthony Chrome pass the Step 2 list below. Step 3 UI reskin stays
unpushed until Step 2 passes. Checklist itself: ready to use as is.
Zero source diff proposed. QA work this round is process only.

Exact proposed small diff: none. File, line, old value, new value all
stay empty by design. Next code diff waits for a green Step 2 gate.

## Capture protocol, every gate

- [ ] Live URL, commit hash, date, Hong Kong time written in gate record.
- [ ] Hard reload once. Stale bundle risk cleared.
- [ ] Full Chrome window, no crop. Tab bar and address bar in shot T.
- [ ] Same window size as Step 1 gate. 1600 by 900 where possible.
- [ ] Boot screen fully gone, then 5 second wait, then first shot.
- [ ] Click canvas once for pointer lock before movement shots.
- [ ] No mouse move before spawn shot A. Spawn framing stays comparable.
- [ ] Movement proof uses pairs: rest frame, then key held 3 seconds,
      second frame with key still down.
- [ ] File names: `r6-step<step>-<letter>-<short commit>.png` under
      `docs/company/shots/`. Fallback or title pixels get those words
      in the name. POV goes only on frames with a visible 3D scene.
- [ ] MD5 each shot. Duplicate hash under a new name fails the set.
- [ ] Red console errors copied verbatim into gate record.
- [ ] Prediction written before shots: colours, shapes, screen regions.
      After shots: matched or missed, plus reason. Unexplained miss
      stops the line.

## Camera framing criteria, every gameplay shot

Pass needs all boxes true:

- [ ] Horizon visible, inside upper half of frame at spawn.
- [ ] Sky fills upper frame. Ground fills lower frame. Three clear
      luminance bands: sky, far ground, near ground.
- [ ] Character fully in frame at spawn: head, feet, shadow visible.
- [ ] Character sits off centre from shoulder offset 0.85 m. Centred
      character signals rig or offset change. Flag it.
- [ ] Feet touch ground line. Floating or sunk feet fail the shot.
- [ ] Headroom above character. Ground margin below feet. Cropped
      head or cropped feet fail the shot.
- [ ] Horizon near level at rest. Roll at rest reads near zero.
      Strong tilt at rest signals lean or roll trouble.
- [ ] Walk pair: character and ground features shift between frames.
      Identical frames fail. Camera follows, character stays framed.
- [ ] Surf frame: character stays framed at speed. FOV widens with
      speed. Character drift forward in frame is expected spring lag.
- [ ] Crest frame: camera lifts over crest, character stays visible,
      ground fills no more than lower two thirds. Eye inside ground
      fails. Flat single colour centre fails.
- [ ] Centre region near-black pixels under 5 percent. HUD over black
      fails, always. DOM proves zero canvas pixels.

## Track visibility criteria

- [ ] Walk trail: after 3 seconds W, stop, turn mouse 180 degrees,
      look-back frame shows print trail behind start point. Prints
      read as paired marks plus shallow scuff between them.
- [ ] Print scale: prints near boot size, 0.20 by 0.34 m. Giant or
      pin-size prints fail.
- [ ] Surf groove: surf 3 seconds, release, stop, look-back frame
      shows one continuous groove with raised berms each side.
- [ ] Groove persists after stop. Vanishing groove fails.
- [ ] Groove colour reads as disturbed ground: darker, rougher, or
      shadowed against flat ground around it. White groove on sand
      fails Step 2 onward.
- [ ] Walk across own groove: contact stays normal, feet plant on
      groove floor, no black patch, no floating.
- [ ] Track edge detail visible at default distance 6.2 m. Zoom-in
      frame may add detail. Zoom-in alone never passes track gate.

## Per step gate list

Standard letters from r4-28: T title, A spawn idle, B walk pair,
C surf, D spell set keys 1 to 5, E overlay F1, F close character.
Plus L look-back track frame from this note. Plus R crest frame.

### Step 1, exact copy. Done.

Commit 25e6800. Gate passed Dec 20 2026 in Anthony Chrome.
Snow terrain, shadows, peaks, hooded character, W downhill with
track, camera follows. This set is the framing baseline.

### Step 2, palette only. Gate pending.

Shots: A, B, C, L, D, E. A framed to match Step 1 spawn frame.
Pass: sand ground feet to horizon, desert sky, character unchanged,
walk and surf and spells render, groove reads as disturbed sand in L.
Fail: snow white patches, snow blue sky, white groove, black frame,
missing character. Revert to 25e6800. Redo smaller.

### Step 3, UI reskin. Prepared local, unpushed.

Shots: T, A, E, B. Pass: every visible word belongs to SANDWORM,
hint line readable, overlay readable over live scene, walk pair moves.
Fail: old SNOWFLOW wording on screen, unreadable text, broken walk.
Revert to Step 2 green commit once Step 2 passes.

### Later steps, one system each

- Character palette and scarf: F rest, F mid walk, A, C.
  Pass: suit reads clear against sand at 6.2 m, scarf moves, zero
  body clipping a player would call broken.
- Wake and trench colours: C, L, B across groove.
  Pass: trench reads as disturbed sand, persists, walk-over normal.
- Spells rename and recolour: D full set, A after, E.
  Pass: five spells fire, new colours show, ground clean after.
  Key 2 frame taken with key held.
- Worm body module: wide full body frame, close segment frame,
  movement pair if worm moves, B with worm on screen.
  Pass: one connected body, believable ground contact, walk intact.
- Riding: mounted rest, riding pair, dismount frame, C plain surf.
  Pass: mount, ride, dismount clean. Plain surf still works after.
- Objectives: A with HUD start value, objective close frame,
  collect frame with HUD value changed.
  Pass: spice visible in world, HUD number changes on collect.
- Audio: A, mute frame, unmute frame, B, plus parent written note.
  Pass: indicator matches real sound state in every frame.
- Shader steps: A matched to last green, B, C, L, E with fps readable.
  D added when shader touches spells, water, crystal, spray.
  Pass: richer look side by side, all prior systems render, fps holds.

## Hard fails, any step

- Black, white, or flat single colour centre where gameplay belongs.
- Boot screen still up after wait. WebGPU fallback on gameplay shot.
- Character missing, sunk, floating, or cropped at spawn framing.
- Walk pair identical. Changed system invisible or in old colours.
- Timer or speed moving before first click, outside shot mode.
- Duplicate MD5. Fallback pixels under a POV file name.
- WGSL compile error or last-error text in overlay or console.

## Risks

- NaN dt: title gate feeding dt 0 poisoned lean, carve, camera roll
  in the old build. Clamp and damp pass NaN through forever.
  Gate guard: shot A taken before any click, then B after click.
  Black A or black B with live HUD points here first. Shot mode
  bypassed the old gate and hid the bug, so shot mode frames alone
  never pass a gate. Normal load path gets shot every time.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common banned as identifiers. Old sand shader used
  patch and warmUp rejected. Gate guard: grep new shader diff for
  banned words before push. Compile fail shows as stuck boot or
  black terrain, so T plus A frames catch it on screen.
- Stock materials: Babylon StandardMaterial with zero stock lights
  and no whenReady gate compiles inside render frames. Risky pattern
  from old objectives and props. Gate guard: new systems use custom
  WGSL. Any stock material in a diff needs explicit review plus
  warmUp entry, else gate holds.
- warmUp: every new material and pipeline joins warmUp with
  whenReady behind loading screen, matching main.js lines 168 to 205.
  Missing warmUp entry risks first-use compile hitch or silent
  missing system in first frames. Gate guard: A frame at 5 seconds
  plus D spell set prove systems exist early, warm, and visible.

## Revert points

- Last green: Step 1 commit 25e6800. Revert target for Step 2 fail.
- Candidate: Step 2 commit 538e17a, pushed, deploy verified,
  gate pending. Becomes new last green only on Step 2 PASS.
- Step 3 UI reskin: local index.html change, unpushed. Discard or
  hold on any Step 2 fail. Push only after Step 2 PASS, as own commit.
- Rule per step: one system, own commit, own push, own gate.
  FAIL means revert to last green, write failing frame name plus one
  plain sentence, redo smaller, rerun full gate list for that step.
  Partial credit: none. Build log alone: never proof. HUD alone:
  never proof. Player POV pixels decide.
