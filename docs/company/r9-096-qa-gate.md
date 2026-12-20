# r9-096 QA gate: worm surf sequence

## Verdict

Gate the single commit on 18 named screenshots taken in one fresh session, in order, at 1920x1080. Every shot passes or the commit waits. The sequence covers spawn and walk with zero worm, RMB hold emergence, riding at speed, RMB release dive, scarf behaviour at speed, and R restart plus a second emergence. Any flat black slab overhead, any missing head during the ride, any camera frame filled by worm or scarf interior, or any rigid straight scarf strip fails the gate on sight.

## Evidence

- Spawn state: mesh starts hidden at `src/worm/worm.js:39`, emergence starts at 0 at `src/worm/worm.js:43`, and warm-up returns emergence to 0 and hides the mesh at `src/worm/worm.js:299-300`.
- Visibility rule: the mesh shows only while emergence exceeds 0.015 at `src/worm/worm.js:145`, and the update early-outs hidden at `src/worm/worm.js:231-235`.
- Input chain: RMB sets `input.surf` only under pointer lock at `src/core/input.js:68-75`, pointer unlock and window blur clear it at `src/core/input.js:50-58` and `src/core/input.js:109-113`, the controller copies it to `surfActive` at `src/character/controller.js:120`.
- Emergence timing: rise rate 2.0 and fall rate 2.6 at `src/worm/worm.js:224-228`. Rise reaches 90 percent near 1.15 s. Fall reaches the 0.015 hide threshold near 1.62 s after release. Surf physics engages once the eased surf blend passes 0.5 at `src/character/controller.js:123-129`, near 0.27 s after the press.
- Head placement: head target sits 13 m ahead of the rider at `src/worm/worm.js:148-155`. Head top rides 1.15 m above sand, body top under the rider sits 0.22 m above sand falling to 0.04 m toward the tail, at `src/worm/worm.js:190-196`. Head radius is 2.55 m at `src/worm/wormGeometry.js:10-13`, mouth funnel and three tooth rows at `src/worm/wormGeometry.js:53-86`.
- Ride speed: surf cap 19.5 m/s at `src/character/controller.js:32`, equal to 70 km/h on the HUD conversion at `src/game/spice.js:85-86`.
- Camera: default distance 6.2 m, shoulder offset 0.85 m, pivot height 1.62 m at `src/core/camera.js:54-63`. Surf stretches the arm by factor 1.38 to about 8.6 m at `src/core/camera.js:171`. Ground clearance grows from 1.35 m to 2.25 m while surfing at `src/core/camera.js:91` and `src/core/camera.js:191`. Near plane is 0.12 m at `src/core/camera.js:41`. Pitch range is -0.62 to 1.05 rad and zoom range is 2.6 m to 11.0 m at `src/core/camera.js:29-32`.
- Scarf: 12 by 14 grid, anchor rates from welded at the neck to 0.18 at the tip, at `src/character/cloth.js:323-331`. Apparent wind subtracts character velocity at `src/character/cloth.js:411-418`, quadratic drag coefficient 0.085 at `src/character/cloth.js:449-452`, per-particle turbulence at `src/character/cloth.js:460-468`, six constraint iterations at `src/character/cloth.js:368` and `src/character/cloth.js:480-484`.
- Restart: R calls spice restart at `src/game/spice.js:33-36`, which fires the wired hook `worm.reset()` plus `rig.reset()` at `src/main.js:171`. Worm reset zeroes emergence, clears history, hides the mesh at `src/worm/worm.js:285-290`. Spice counters reset to 0 of 12 and 2:00 at `src/game/spice.js:47-52`.
- Shading check for the slab failure: hide albedo slots and groove darkening live at `src/worm/worm.js:19-24` and `src/shaders/worm.fragment.wgsl:50-64`. A correct ride frame shows brown ringed hide with visible groove bands every 1.35 m of arc, plus sand dusting on up-facing surfaces.

## Exact proposed change

Add this gate as the acceptance script for the one commit. Change zero gameplay values for the gate itself. Run it exactly as written.

Setup, once: fresh page load, wait for the loading screen to clear, click once for pointer lock, touch nothing for 3 s. Default framing applies: yaw 2.4, pitch 0.17, distance 6.2 m. Name files `gate-01` through `gate-18` in capture order. Record HUD speed in every ride shot.

Stage 1, walk with no worm:
1. `gate-01` spawn idle after 3 s. Pass: zero worm pixels anywhere in frame, zero worm shadow on the sand, full character visible, sky and dune fill the upper frame.
2. `gate-02` pitch fully up (pitch -0.62), hold 1 s. Pass: sky only overhead, zero dark slab, zero straight-edged black shape.
3. `gate-03` hold W for 5 s, then Shift plus W for 3 s, screenshot while running. Pass: zero worm pixels, zero worm shadow, gait legs cycling, scarf hanging down the back with visible sway.
4. `gate-04` orbit 360 degrees over 4 s while walking, screenshot facing back along the path. Pass: zero worm along the travelled line.

Stage 2, hold RMB and emerge:
5. `gate-05` press and hold RMB, screenshot at 0.3 s. Pass: sand disturbance or head crest breaking the surface ahead of the rider, zero overhead geometry, camera outside all geometry.
6. `gate-06` keep holding, screenshot at 0.8 s. Pass: head clearly ahead and below eye line, mouth rim and tooth rows readable, body spine running under the rider feet.
7. `gate-07` keep holding, screenshot at 1.5 s. Pass: full emergence, head top near 1.15 m above sand, body top just under the feet, ring grooves visible on the hide, brown lit hide with dusting on top surfaces.

Stage 3, ride:
8. `gate-08` keep holding RMB straight for 8 s total, screenshot with HUD speed at or above 60 km/h. Pass: head inside the frame in the lower half, character full body visible, worm body filling the lower frame edge to edge with curved silhouette, zero flat slab, zero interior faces.
9. `gate-09` carve left with A for 2 s at speed, screenshot mid-carve. Pass: body bends along the turn, head tracks the new heading, camera banks slightly, zero clipping through body or scarf.
10. `gate-10` zoom fully in to 2.6 m while riding, screenshot. Pass: character and scarf fully outside the near plane, zero frame-filling cloth or hide interior.
11. `gate-11` zoom fully out to 11.0 m while riding, screenshot. Pass: whole head, rider, and at least 20 m of body visible in one frame, tail tapering into the sand.

Stage 4, release and dive:
12. `gate-12` release RMB, screenshot at 0.4 s. Pass: head and body sinking, sand line climbing the hide, character still gliding forward.
13. `gate-13` screenshot at 1.0 s after release. Pass: only a low crest or sand mound remains, head fully under.
14. `gate-14` screenshot at 2.0 s after release. Pass: zero worm pixels, zero worm shadow. The 2.0 s mark gives 0.38 s margin past the 1.62 s hide threshold from the fall rate 2.6.
15. `gate-15` walk forward 3 s after the dive, screenshot. Pass: normal gait resumed, zero worm, matching `gate-03` framing quality.

Stage 5, scarf at speed (capture during a second RMB hold, HUD at or above 60 km/h):
16. `gate-16` three frames 0.5 s apart, saved as `gate-16a`, `gate-16b`, `gate-16c`. Pass: scarf streams behind the neck toward horizontal, tip position differs across all three frames, edge shows curl and wave variation along its length, width varies along its length. Fail on sight: one straight rigid strip holding the same angle in all three frames, scarf pointing forward, scarf intersecting the camera.
17. `gate-17` pitch fully down (pitch 1.05) at speed, screenshot. Pass: scarf and worm body both readable from above, zero interior clip, head still in frame.

Stage 6, restart:
18. `gate-18` while riding at speed with the worm fully up, press R, screenshot 0.5 s later. Pass: worm fully gone, HUD reads 0 of 12 and 2:00, character standing or walking with zero worm shadow. Then hold RMB again for 2 s and confirm emergence repeats with the head ahead of the current facing. Then press Esc to drop pointer lock mid-hold and confirm the worm dives and hides within 2.0 s, covering the unlock path at `src/core/input.js:50-58`.

Pass rule: 18 of 18 shots pass, plus the two restart follow-up checks. One failure stops the commit. Retake the full sequence after any fix, since emergence, camera, and cloth interact.

## Top risk

Timed shots drift with terrain height and frame rate, so a shot can land early or late in the emergence wave and read as a false failure or a false pass. Mitigation inside the script: judge stage 2 and stage 4 shots by the visible state listed per shot, use the HUD speed floor of 60 km/h as the ride trigger instead of elapsed time alone, and keep the 2.0 s dive deadline with its built-in margin.

## Test

Run the 18-shot sequence in a real browser session with player point of view screenshots, view every frame, and log pass or fail per shot beside the file name. The gate passes only with 18 of 18 plus both restart follow-ups green in one session. Attach the shot set to the single commit message as the acceptance evidence.
