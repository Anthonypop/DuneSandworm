# R6 Orig 20: QA Gate Checklists

Department: original. Employee: orig-20.
Scope: player POV screenshot criteria per step, camera framing, track visibility, revert points.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r4-28-screenshots.md, r5-27-qa-build.md, r5-28-qa-visual.md, r5x-f01-gates.md, r5x-f02-regression.md, r5x-f09-visual-bugs.md, r4-29-diff-guard.md, plus original code in ~/workspace/snowflow-reference.

## Teach-back: original code that decides a gate shot

### Camera framing, src/core/camera.js
- Third person spring arm. Spawn yaw 2.4, pitch 0.17, distance 6.2 m, shoulder offset 0.85 m, pivot height 1.62 m above feet.
- Pitch clamps to -0.62 looking up and 1.05 looking down. Zoom clamps to 2.6 m and 11.0 m.
- Base FOV 1.02 rad, about 58 degrees vertical. Speed widens FOV by up to 19 percent, eased at rate 3.2.
- Pivot chases the character through a critically damped spring, freq 7.5. Hard starts stretch the arm, then the arm recovers. Character drift in frame during a start is expected behaviour.
- Roll target equals -lean * 0.085, eased at rate 5.0. A carve banks the horizon a little. A level horizon mid carve, or a wild tilt at rest, both read as faults.
- Ground guard probes 5 points along the arm. Clearance target is 1.35 m, eased in along the arm. Crest between camera and player lifts the camera fast, rate 26 up and 4.5 down.
- Gate meaning: at spawn the hooded character sits off centre from the shoulder offset, ground fills the lower frame, sky and peaks fill the upper frame, horizon stays near level. A centred character, a ground filled frame, or a sky only frame each fail framing.

### Track visibility, src/character/snowContact.js plus terrain deformation
- Boot brush: width radius 0.10 m, elongation 1.7, depth 0.17 plus 0.14 * impact, berm 0.10 plus 0.08 * impact, compression 0.9.
- Surf brush: width radius 0.30 m, elongation 2.6. Groove plus side berms trail behind the board line.
- Walk scuff scales with distance travelled, capped per frame at 0.35 m of travel. Depth per metre stays steady across speed and frame rate.
- Deformation lives in two 2048 RGBA16F ping pong targets over an 80 m window, toroidal addressing. Channels: depression, displaced mass, compression, ice.
- Gate meaning: track proof needs a turn or a look back. Forward POV alone hides the groove behind the character. Shot pair rule: ride downhill with W for about 3 seconds, then yaw the camera back along the path, or carve across the slope so the groove crosses the frame. Pass needs a dark groove line with raised pale edges, unbroken over several metres, ending at the character feet.

### Frame loop and boot, src/main.js
- Warm-up runs behind the loading screen: terrain, figure, spray, wake, spells, sky material, depth pass, every post pass, then 3 real render frames, then spells.finishWarmUp().
- Run loop clamps dtMs to 100 ms. dt equals dtMs / 1000, with freezeTime forcing dt 0.
- Update order per frame: character, figure, contact, camera rig, post, sky, shadows, spells, terrain, figure sync, wake, spray, render.
- Controller divides velocity change by h, where h equals min(dt, 1/30). dt 0 gives division by zero, lean and carve go NaN, camera roll inherits NaN, whole view matrix goes NaN, canvas goes black while DOM HUD stays live. This exact chain caused the round 1 to 3 black scene.

## Review verdict

Verdict: HOLD. Step 2 palette gate stays pending until the parent takes the Step 2 shot set below in Anthony Chrome on commit 538e17a703ab8973c19e855560089c2146c9404b. Step 3 UI reskin stays unpushed until Step 2 passes. No source diff proposed in this note. QA checklist only.

Exact proposed small diff: none. File, line area, old value, new value: no change. Reason: gate order in PROGRESS.md already sets Step 2 screenshot first, Step 3 push second. A code change now would mix two steps into one gate.

## Screenshot gate criteria per step

Shot standards for every step:
- Full Chrome window, no crop. First shot keeps tab bar and address bar visible, so title and live URL stay on record.
- Same window size across the gate. Reuse the Step 1 window size when possible.
- Wait for boot screen fade, then wait 5 more seconds. Click canvas once for pointer lock before movement shots.
- Movement proof comes in pairs: rest frame, then key held frame after about 3 seconds.
- File name pattern: step<N>-<letter>-<short commit>.png under docs/company/shots/.
- Gate record lists step, commit, live URL, date and time HKT, Chrome version, shot files, verdict, one sentence reason.
- Build green, HUD live, and deployed string present each count as support only. Player POV pixels decide pass or fail.

### Step 1, exact copy, commit 25e6800, gate PASSED
- Record kept as the framing baseline: snow terrain, shadows, peaks, hooded character, W downhill with track, camera follows.
- Later steps compare against these frames for framing drift.

### Step 2, palette only, commit 538e17a, gate pending
Shots:
- T title and boot: tab title, boot wordmark, loading bar mid load.
- A spawn idle: character off centre, sand ground lower frame, sky and peaks upper frame, horizon near level, shadows visible on sand.
- B walk pair: rest frame, then W held about 3 seconds downhill. Character, camera, and ground features all shift between frames.
- C track look back: after the B ride, yaw camera back along the path. Groove line with raised edges runs unbroken to the feet. Sand colour inside the groove reads darker than flat sand.
- D carve: A or D held during surf, horizon banks a little, groove curves across frame, spray or wake visible at feet.
- E zoom pair: wheel fully in near 2.6 m, character large, cloth and hood readable. Wheel fully out near 11.0 m, character small, terrain and peaks dominate, no ground clip through camera.
Pass checks:
- Sand reads warm tan in sun and cooler in shadow. Sky stays blue with thin cirrus. Ridges read desert warm.
- Sun position, shadow direction, and exposure match Step 1 frames. Palette step froze sun azimuth 118, elevation 13.0, intensity 4.2, exposure 0.105.
- Track groove stays visible on sand at spawn distance and in look back. A groove that vanishes on sand fails the step, since track reading carries the riding feel.
- No black frame, no white frame, no missing terrain band at horizon, no character floating above ground, no feet sunk past ankle depth at rest.
Fail signs: black canvas with live HUD, groove invisible, sand blown to white, sky tinted orange at noon angle, shadow acne bands, horizon tilt at rest.

### Step 3, UI reskin, index.html local only, unpushed
Shots, after Step 2 pass and Step 3 push:
- T title: new title text and boot wordmark in tab and boot screen.
- A spawn idle: new hint line readable at bottom, gameplay framing identical to Step 2 shot A.
- E overlay: F1 settings panel open over live gameplay, panel text readable, game visible behind panel.
- Reload shot: fresh load reaches spawn with no stuck boot bar.
Pass checks:
- Boot DOM ids stay view, boot, boot-bar, boot-phase, hint, nogpu. Reskin changes text and style only.
- Hint text matches real controls. Click still takes pointer lock. Timer or start text, if added, starts after click only.
Fail signs: boot bar stuck, hint covering character feet, overlay hiding whole frame, title text stale from Step 2.

### Later steps, standing template
- One system per step, own commit, own push, own gate.
- Every gate repeats shots T, A, B, C. The step under test adds its own close shot: spell key frame, worm side frame, breach peak frame, HUD frame, quality preset pair.
- Regression rule: earlier gate shots still read correct in the new build. Any earlier pass turning fail blocks the new step.
- Console stays clean during the shot run. One shader compile error fails the gate even with pretty pixels, since warmUp rejection can hide behind a stale frame.

## Risks

- NaN dt: any title gate, pause gate, or freeze that feeds dt 0 into controller.update breaks lean, carve, and camera roll in one chain. Guard rule: clamp dt to a small positive floor before controller and rig updates, or skip updates while gated. Shot mode bypass hid this fault from QA once already, so gate shots must include the real click path from title to ride.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move, final, common stay banned as identifiers. Original terrain.wgsl line 219 warns scour replaces patch for this reason. One reserved name kills terrain compile and warmUp rejects behind the loading screen. Grep new shader diffs for these names before push.
- Stock materials: Babylon StandardMaterial in a scene with zero stock lights and no whenReady gate compiles inside render frames. New systems use custom WGSL with warmUp whenReady, matching terrain, figure, wake, spells, sky, depth, and post pattern in main.js.
- warmUp gaps: every new material needs a whenReady await behind the loading screen, plus a place in the 3 real render frames before loading.done(). A material first compiled during gameplay can stall a frame or fail unseen until a player triggers it.
- Uniform drift: new uniform needs WGSL declaration, JS uniform list entry, and onApply setter together. Missing one side gives silent wrong values or compile failure.
- Palette creep: Step 2 allows numeric literals only. Zero new identifiers, zero logic change. Sun, exposure, and tonemap curve stay frozen until their own step.

## Revert points

- Last green: Step 1 commit 25e6800, gate passed in Anthony Chrome Dec 20 2026.
- Step 2 candidate: commit 538e17a703ab8973c19e855560089c2146c9404b, deployed asset index-DumhgkUF.js verified, gate pending.
- Step 3 candidate: local index.html reskin, unpushed, no commit yet.
- Rule: Step 2 fail means revert live deploy to 25e6800, redo palette smaller, new gate. Step 2 pass promotes 538e17a to last green, then Step 3 pushes alone with its own gate.
- Any black frame at any gate means instant revert to last green first, diagnosis second. Players and Anthony see green while the fault gets studied.
- Keep Step 1 frames on disk as the visual revert reference. Framing drift check compares new shot A against Step 1 shot A side by side.

## One line summary

Gate order holds: Step 2 sand shots with track look back decide pass, Step 3 waits, revert target stays 25e6800 until Step 2 earns promotion.
