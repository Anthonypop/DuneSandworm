# R9-098 QA gate: walk, emerge, ride, dive, scarf, restart

## Verdict

Gate the single commit on eight timed player POV shots, S0 to S7 below. Every shot needs a visible pass plus a state pass. One failed shot fails the gate. Current code already carries the surf gate, so the gate mainly proves the gate reaches the screen: spawn stays clean, RMB brings the head up ahead of the rider, release sinks the body, the scarf streams with a curve at speed, and R returns a clean state. Restart is the weakest leg today, since R resets worm and camera rig while character position, velocity, facing and surf blend keep their values.

## Evidence

- Spawn and camera defaults are fixed values, good for repeatable shots. Character spawns at (0, terrain height, 0) in `src/main.js:131-132`. Camera yaw 2.4, pitch 0.17, distance 6.2, shoulder 0.85, pivot height 1.62 in `src/core/camera.js:51-63`. Near plane 0.12 in `src/core/camera.js:41`.
- Pointer lock gates every surf input. Click requests lock in `src/core/input.js:46-48`. RMB sets `input.surf` only while locked in `src/core/input.js:68-71`, and mouseup clears it in `src/core/input.js:73-75`. Lock loss and window blur also clear surf in `src/core/input.js:50-57` and `src/core/input.js:109-113`.
- Controller copies `input.surf` into `surfActive` each frame and eases the surf blend at rate 2.6 entering, 3.4 leaving, in `src/character/controller.js:120-123`. Surf physics starts once blend passes 0.5 in `src/character/controller.js:128-129`, about 0.27 s after the press. Walk speed 2.5, run speed 5.4, surf cap 19.5 m/s (70 km/h) in `src/character/controller.js:27-36`.
- Worm emergence follows `surfActive` alone. Target 1 while held, 0 after release, eased at rate 2.0 rising and 2.6 falling, clamped 0 to 1, in `src/worm/worm.js:224-230`. Mesh visibility flips at `_emerge > 0.015` in `src/worm/worm.js:145` and `src/worm/worm.js:231-235`. Rising reaches about 0.86 at 1.0 s and 0.98 at 2.0 s. Falling crosses 0.015 at about 1.6 s after release. Those two numbers set the shot times.
- Head placement gives a checkable frame. Head target sits 13 m ahead of facing in `src/worm/worm.js:148-155`. Head top rides 1.15 m above sand, tapering to 0.22 m at 13 m arc and 0.04 m by 43 m arc, in `src/worm/worm.js:190-196`. Mouth radius 2.55 m, body length 63 m, teeth rows in `src/worm/wormGeometry.js:6-13` and `src/worm/wormGeometry.js:72-85`. A correct ride frame shows a toothed mouth rim ahead, a low body line under the feet, and a tail trailing behind.
- Fresh press clears spine history in `src/worm/worm.js:226`, so each emerge re-aligns to current facing. Warm-up forces `_emerge = 1` for pipeline compile, then restores 0 and hides the mesh, in `src/worm/worm.js:291-301`. S0 catches any warm-up leak onto the first visible frame.
- Camera pulls back with surf. Arm length scales by `1 + 0.38 * surf01` in `src/core/camera.js:170-173`, so default distance 6.2 becomes about 8.6 m at full surf. Ground clearance gains 0.9 m with surf in `src/core/camera.js:191`. Clipping checks still matter, since the arm has ground collision only, per `src/core/camera.js:9-10`.
- Scarf is a 12 by 14 cloth tube with pin rates falling from Infinity at the neck to 0.18 at the tip, in `src/character/cloth.js:323-331`. Apparent wind subtracts character velocity in `src/character/cloth.js:416-418`, drag coefficient 0.085 times wind magnitude in `src/character/cloth.js:449-452`. At 19.5 m/s the tip should stream behind with visible curvature from turbulence terms in `src/character/cloth.js:460-467`.
- Worm shading separates hide, mouth rim, throat and teeth by albedo slot in `src/worm/worm.js:19-24` and `src/shaders/worm.fragment.wgsl:50-64`, with ring grooves every 1.35 m in `src/shaders/worm.fragment.wgsl:54-60`. A flat black slab fails this read directly: grooves, dusting and rim light should all register in S3.
- Restart path: R calls `spice.restart()` in `src/game/spice.js:33-36`, which zeroes count, restores 120 s, replaces spice in `src/game/spice.js:47-52`, and fires `onRestart` wired to `worm.reset()` plus `rig.reset()` in `src/main.js:171`. Worm reset clears history, `_emerge`, seeded flag and visibility in `src/worm/worm.js:285-290`. Character state survives restart untouched. HUD speed reads km/h in `src/game/spice.js:85-86`, giving the gate a player visible speed number.

## Exact proposed change

Add one QA harness file plus one state readout, inside the same single commit as the fix. Values below are the gate constants.

1. Harness drives real input only: click canvas, wait for `input.locked === true`, then W keydown, RMB mousedown with button 2, RMB mouseup, R keydown. Synthetic surf flags stay banned, since they would skip the lock gate in `src/core/input.js:68-70`.
2. Read state each shot from the existing debug handle: `SNOWFLOW.worm._emerge`, `SNOWFLOW.worm.mesh.isVisible`, `SNOWFLOW.character.speed`, `SNOWFLOW.character.surf`, `SNOWFLOW.character.surfActive`, HUD speed text. Log one JSON line per shot with shot id, elapsed ms, and those six values.
3. Fix restart inside the gate scope: on R, also set character velocity to (0, 0, 0), surf blend to 0, surfActive to false, position to (0, terrain height at 0,0, 0), facing to 0. Keep spice reset values as coded: count 0, timeLeft 120.
4. Screenshot at 1920 by 1080, default camera, zero mouse look after lock, wheel untouched. Save as `qa/s0-spawn.png` through `qa/s7-restart.png`, plus `qa/gate.json`.

## Shot script and pass criteria

Precondition for all shots: fresh page load, loading screen gone, click once for pointer lock, hands off mouse look and wheel for the whole run.

| Shot | Action and timing | Visible pass | State pass |
| --- | --- | --- | --- |
| S0 spawn | Wait 1.0 s after lock, zero keys | Rider, sand, sky only. Zero worm pixels, zero worm shadow, zero dark slab overhead | `mesh.isVisible === false`, `_emerge <= 0.015`, speed under 0.1 m/s, HUD 0 km/h |
| S1 walk | Hold W 3.0 s, release, wait 0.5 s | Gait plays, scarf hangs down the back, frame stays worm free through the walk | Speed peaked 2.3 to 2.7 m/s, `_emerge <= 0.015`, `surfActive === false` |
| S2 emerge | Hold RMB, shot at 1.0 s | Head and mouth rim visible ahead of rider, body line rising from sand, rider feet clear in frame | `_emerge` 0.75 to 0.95, `isVisible === true`, `surfActive === true` |
| S3 ride | Keep holding RMB to 4.0 s total, shot | Toothed mouth ahead, ring grooves on hide, body top under feet, tail trailing behind, camera outside worm and scarf, rider head and feet both in frame | Speed at least 13.9 m/s (HUD 50 km/h or higher), `_emerge >= 0.95`, surf blend at least 0.9 |
| S4 scarf at speed | Same hold, shots at 4.0, 4.5, 5.0 s | Scarf streams behind shoulders, tip above waist height, clear curve: mid-scarf sits at least 3 percent of frame height away from the straight neck-to-tip line in at least 2 of 3 shots, tip position shifts sideways between shots | Speed stays at least 13.9 m/s across all three shots |
| S5 dive | Release RMB, shot at 0.5 s | Head sinking toward sand, body line dropping, rider still upright in frame | `_emerge` 0.15 to 0.45, `surfActive === false` |
| S6 gone | Shot at 2.0 s after release | Sand and rider only, zero worm pixels, zero worm shadow | `_emerge <= 0.015`, `isVisible === false` |
| S7 restart | Press R, wait 1.0 s, shot. Then hold W 1.0 s, shot again | First frame matches S0 framing, HUD reads 0 / 12 and 2:00, second frame walks clean with zero worm | Count 0, timeLeft 119 to 120, `_emerge <= 0.015`, speed under 0.1 m/s at first shot, position within 0.5 m of spawn |

Hard fail at any shot: full frame or half frame filled with flat black or brown, camera inside worm or scarf geometry, head missing in S2 or S3, straight rigid scarf strip in S4, worm visible in S0, S1, S6 or S7, console error during the run.

## Top risk

Synthetic input can pass the state checks while the real RMB path stays broken, because surf requires pointer lock first. The harness must send genuine click, lock, mousedown and mouseup events through the browser, and the run counts only when `input.locked` reads true before the RMB press. Second risk sits in shadow and prepass passes: beauty mesh hidden while a caster still draws would leave a slab shadow in S0 and S6, so those two shots need a human look at the sand, plus the state log.

## Test

Run the eight shot script twice in a row on the same build, second run starting from S7 state. Gate passes when both runs clear every visible and state criterion, `qa/gate.json` holds 16 shot records with zero hard fails, and Anthony eyeballs S0, S3, S4 and S6 at full size before the single commit lands.
