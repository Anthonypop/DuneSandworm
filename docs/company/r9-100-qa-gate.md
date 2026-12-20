# R9-100 QA gate: walk, emerge, ride, dive, scarf, restart

## Verdict

FAIL until every shot below passes in one unbroken run, in order, with zero console errors. One failed shot fails the gate. Retake the full run after any fix. Anthony order holds throughout: worm appears only while right mouse button stays held, plan then code then ONE commit.

## Evidence

- Surf input: `src/core/input.js:21` stores RMB as `input.surf`. Lines 68-75 set it on button 2 down and clear it on button 2 up. Lines 46-58 require pointer lock first and clear surf when lock drops. Lines 109-113 clear surf on window blur.
- Surf blend: `src/character/controller.js:120-129` copies `input.surf` to `surfActive`, eases `surf` at rate 2.6 up and 3.4 down, and switches physics at `surf > 0.5`. Time from press to surf physics is about 0.27 s. Walk speed is 2.5 m/s, run 5.4 m/s, surf cap 19.5 m/s at lines 27-36, equal to 70 km/h on the HUD.
- Worm gate: `src/worm/worm.js:39` starts hidden, line 43 starts `_emerge` at 0, lines 224-235 ease emerge at rate 2.0 up and 2.6 down and hide the mesh at `_emerge <= 0.015` with surf released. Line 145 shows the mesh once emerge passes 0.015. Head station reaches full height near emerge 0.74 through lines 194-196, about 0.67 s after press. Full dive to hidden takes about 1.62 s after release.
- Head placement: `src/worm/worm.js:148-156` puts the head target 13 m ahead of the rider. Lines 188-196 set head top 1.15 m above ground at arc 0, falling to 0.22 m at arc 13 under the rider feet, then 0.04 m by arc 43. `src/worm/wormGeometry.js:6-13` gives length 63 m and mouth radius 2.55 m, peak radius 2.75 m at arc 1.2. Lines 53-86 build the mouth funnel and three tooth rows. A ride shot with zero visible mouth rim or teeth fails the head read.
- Slab read: `src/shaders/worm.fragment.wgsl:50-64` keys albedo slots, groove darkening at 1.35 m pitch, and sand dusting on up facing hide. Lines 74-87 add wrap diffuse, spec, irradiance, and rim. A flat black slab in frame means lighting or spine height failed, since hide albedo at `src/worm/worm.js:19-24` sits at 0.170, 0.112, 0.070 with dusting toward 0.30, 0.20, 0.11.
- Camera: `src/core/camera.js:41` sets near plane 0.12 m. Lines 51-63 set yaw 2.4, pitch 0.17, distance 6.2 m, shoulder 0.85 m, pivot height 1.62 m. Line 171 stretches arm length by factor 1.38 at full surf, giving 8.56 m at default zoom and 3.59 m at minimum zoom 2.6 m from line 31. Lines 179-200 lift the arm for ground clearance only. Worm body and scarf receive zero camera collision, so zoom minimum plus pitch extremes carry the clip risk.
- Scarf: `src/character/cloth.js:323-357` builds a 12 by 14 grid, length about 0.94 m from y 1.520 to y 0.580, pin rates falling from Infinity to 0.18. Lines 411-419 set apparent wind as field wind minus character velocity. Lines 450-468 apply quadratic drag with coefficient 0.085 times wind magnitude, plus turbulence at 0.25 strength. At 19.5 m/s the tip must stream behind and ripple. A straight rigid strip at speed fails.
- Restart: `src/game/spice.js:33-36` binds R, lines 47-52 reset count, timer, message, and target. `src/main.js:170-171` wires restart to `worm.reset()` plus `rig.reset()` only. `src/worm/worm.js:285-290` clears history, emerge, seed, and visibility. `src/core/camera.js:219` resets pivot spring state only. Character position, velocity, facing, surf blend, `input.surf`, camera yaw, pitch, and distance all survive R. Restart during a held RMB ride therefore re-emerges the worm at once through `src/worm/worm.js:224-228`.
- Probe access: `src/main.js:300-304` exposes `window.SNOWFLOW` with rig, character, worm, input, and terrain. Gate readings come from this object plus screenshots. Private fields `_emerge` and `_head` stay readable at runtime.

## Exact proposed change

Gate script, run on the committed build in Anthony Windows Chrome, viewport 1920 by 1080, default settings, fresh load. Click canvas once for pointer lock. Keep mouse still except where a shot says move. Record screen video plus one screenshot per shot. Log console errors for the whole run. Read state after each shot with:

```js
const g = SNOWFLOW;
({surf: g.input.surf, active: g.character.surfActive, blend: +g.character.surf.toFixed(3),
  speed: +g.character.speed.toFixed(2), visible: g.worm.mesh.isVisible,
  emerge: +g.worm._emerge.toFixed(3), head: g.worm._head.toArray().map(v => +v.toFixed(1)),
  pos: g.character.position.toArray().map(v => +v.toFixed(1)),
  cam: g.rig.camera.position.toArray().map(v => +v.toFixed(1)),
  yaw: +g.rig.yaw.toFixed(2), pitch: +g.rig.pitch.toFixed(2), dist: +g.rig.distance.toFixed(2)})
```

### S0 Spawn, no input, 3 s

Wait 3 s after loading screen clears. Screenshot facing default yaw 2.4.
Pass: `visible` false, `emerge` 0, `surf` false, speed 0. Frame shows rider, sand, sky. Zero worm pixels, zero black slab overhead, zero shadow blob from a hidden worm. HUD reads SPICE 0 / 12, TIME 2:00, SPEED 0.

### S1 Walk, no worm, W held 4 s

Hold W 4 s in a straight line, release, wait 1 s. Screenshot at second 3.
Pass: speed peaks 2.3 to 2.7 m/s, HUD SPEED 8 to 10 km/h, distance covered 8 to 11 m. `visible` false and `emerge` 0 at every reading. Legs step, scarf hangs down the back with soft sway, camera keeps rider fully in frame with head and feet visible.

### S2 Emerge, RMB press, shots at 0.3 s and 1.2 s

Stand still. Press and hold RMB. Screenshot at 0.3 s, then at 1.2 s, RMB held through both.
Pass at 0.3 s: `surf` true, `visible` true, `emerge` 0.35 to 0.55, head breaking sand ahead of rider, sand line crossing the head below the mouth rim.
Pass at 1.2 s: `emerge` 0.85 or higher, blend 0.9 or higher, mouth rim plus at least one tooth row visible ahead, head top clearly above sand, body running under rider feet and trailing behind. Head centre sits inside frame width 25% to 75% and height 30% to 75%. Hide shows brown gradient plus ring grooves. Flat black fill across more than 10% of frame fails.

### S3 Ride at speed, RMB held 6 s, steer one carve

Keep RMB held, mouse still 4 s, then move mouse left steadily 1 s, then still 1 s. Screenshot at second 5, mid carve. Second screenshot at second 6.
Pass: HUD SPEED reaches 55 km/h or higher by second 4 and stays under 72 km/h. Head stays 11 to 15 m ahead of rider by position math, mouth visible in both shots. Body top touches rider boot line with gap under 0.3 m on screen. Camera distance reads 8.0 to 9.2 m. Rider head, torso, and boots all visible. Zero frames with camera inside worm hide, judged by full frame brown or black fill lasting one frame or longer in video.

### S4 Scarf at speed, same ride, zoom in once

During S3 second 3, scroll wheel up two notches toward rider, hold course 2 s. Screenshot.
Pass: distance reads 3.5 to 5.0 m. Scarf tip streams behind neck, tip height at or above shoulder line, scarf curves with at least two direction changes along its length, tip position differs between two screenshots 0.5 s apart by 3% of frame width or more. Scarf pixels cover under 8% of frame. Camera stays outside scarf and worm, rider face side and torso remain readable. Scroll back out two notches after the shot.

### S5 Release dive, RMB up, shots at 0.5 s and 2.0 s

At speed from S3, release RMB. Screenshot at 0.5 s, then at 2.0 s. Hands off keys.
Pass at 0.5 s: `surf` false, `emerge` 0.15 to 0.40, head and body sinking, sand line rising over the back.
Pass at 2.0 s: `visible` false, `emerge` 0.015 or lower, blend 0.05 or lower, zero worm pixels in frame, rider gliding or walking on sand, speed falling toward walk range. Worm stays gone for a further 3 s wait with zero input.

### S6 Re-press alignment, RMB held again 3 s

Turn mouse 90 degrees, press and hold RMB 3 s. Screenshot at second 2.
Pass: fresh head emerges ahead of new facing within 20 degrees, body trails behind rider along new heading, zero leftover body crossing the frame sideways from the earlier run. This checks history clear at `src/worm/worm.js:226`.

### S7 Restart, R during ride, then R at rest

Keep RMB held from S6, press R once, screenshot 0.5 s later. Then release RMB, wait 2 s, press R again, screenshot 0.5 s later.
Pass for the fixed build: after each R, HUD reads SPICE 0 / 12 and TIME 2:00, `visible` false, `emerge` 0, speed under 0.5 m/s, rider at spawn area within 2 m of origin, worm stays hidden while RMB remains held after the first R until RMB releases and presses again. Camera yaw returns to 2.4 plus or minus 0.05, pitch 0.17 plus or minus 0.05, distance 6.2 plus or minus 0.3.
Current code prediction: S7 fails on position, speed, yaw, and worm re-emerge, per restart evidence above. Record the failure values in the gate log. Fix values for the ONE commit: on restart set character position to (0, terrain height at 0,0, 0), velocity (0,0,0), facing 0, surf 0, surfActive false, lean 0, carve 0, speed 0; set `input.surf` false and require a fresh RMB press before surf resumes; set rig yaw 2.4, pitch 0.17, distance and distanceTarget 6.2, shoulder 0.85, trauma 0, then call existing `worm.reset()` and `rig.reset()`.

### S8 Edge inputs, 10 s total

Press RMB before pointer lock after Esc, then click to lock, hold RMB 2 s, press Esc mid ride, wait 2 s, click to lock again, walk W 2 s.
Pass: zero worm before lock. Worm emerges after lock plus hold. Esc clears surf and worm dives to hidden within 2.0 s. Walk after relock shows zero worm. Zero stuck surf, zero console errors.

## Top risk

Camera clip at minimum zoom during carve. Arm length 3.59 m at full surf plus shoulder offset 0.85 m places the eye close to a body of radius 2.30 to 2.75 m near the rider, and ground lift gives zero worm clearance. One clip frame in S3 or S4 video fails the gate even with every still shot clean. Mitigation value for the ONE commit if S3 or S4 clips: raise DIST_MIN from 2.6 to 4.2 in `src/core/camera.js:31`, giving 5.80 m arm at full surf, and rerun S3 plus S4 only as a confirmation pass inside the same full run.

## Test

Run S0 to S8 in order on one fresh load, video on, screenshots named s0-spawn through s8-edge, state reading pasted under each shot in the gate log. Gate passes with all criteria met, zero console errors, and video free of clip frames, slab frames, and rigid scarf frames. Any fail stops the commit. Fix lands in the single planned commit, then the full S0 to S8 run repeats from fresh load.
