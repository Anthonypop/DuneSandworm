# R9-095 QA gate: walk, emerge, ride, dive, scarf, restart

## Verdict

HOLD. Run this gate on the single planned commit and ship only on a full pass.
Current code already gates worm visibility on held surf input. Restart keeps
rider position, velocity, facing, and held surf state, so the restart shot is
the predicted failure. Every shot below is a player POV screenshot plus the
console probe values at the same moment. A code reading alone earns no pass.

## Evidence

- Surf input: right mouse sets `input.surf` only under pointer lock, mouseup,
  pointer lock loss, and blur clear it (`src/core/input.js:21`,
  `src/core/input.js:50-75`, `src/core/input.js:109-113`).
- Controller copies that flag each frame and eases the surf blend at rate 2.6
  in, 3.4 out; surf physics starts once the blend passes 0.5
  (`src/character/controller.js:120-129`). Surf cap is 19.5 m/s, equal to
  70 km/h on the HUD (`src/character/controller.js:32`,
  `src/game/spice.js:85-86`).
- Worm starts hidden with `_emerge = 0`, turns visible once `_emerge` passes
  0.015, and hides again at or below 0.015 with surf released
  (`src/worm/worm.js:39-43`, `src/worm/worm.js:145`,
  `src/worm/worm.js:224-235`). Emerge rate is 2.0/s in and 2.6/s out, giving
  50 percent at 0.35 s, 90 percent at 1.15 s, and the visibility cutoff near
  1.61 s after release (`src/worm/worm.js:224-228`).
- Warm-up forces `_emerge = 1` for pipeline compile, then restores 0 and hides
  the mesh (`src/worm/worm.js:291-301`). Spawn and walk shots must prove that
  warm-up state never reaches the player view.
- Head target sits 13 m ahead of the rider; head top reaches 1.15 m above
  sand, body top under the rider reaches 0.22 m, tail top reaches 0.04 m
  (`src/worm/worm.js:148-155`, `src/worm/worm.js:188-196`). Mouth radius is
  2.55 m, body length is 63 m, teeth use three staggered rows
  (`src/worm/wormGeometry.js:6-13`, `src/worm/wormGeometry.js:53-85`).
- Ring grooves darken hide albedo by up to 45 percent every 1.35 m of arc
  (`src/shaders/worm.fragment.wgsl:54-64`). A flat black slab read means the
  head crop fails the luminance and groove checks in shot R2.
- Camera near plane is 0.12 m, default distance is 6.2 m, zoom range is
  2.6 to 11.0 m, surf stretches distance by 1.38x, shoulder offset is 0.85 m,
  pivot height is 1.62 m (`src/core/camera.js:31-32`,
  `src/core/camera.js:40-63`, `src/core/camera.js:170-173`). Ground clearance
  along the arm is 1.35 m plus 0.9 m at full surf
  (`src/core/camera.js:179-199`). Worm body collision has no camera term, so
  zoom minimum and pitch extremes are mandatory shots.
- Scarf is a 12 by 14 cloth panel, neck row at y 1.520 m, tip row at y
  0.580 m, pin rates falling from Infinity to 0.18
  (`src/character/cloth.js:323-355`). Apparent wind subtracts rider velocity
  and quadratic drag uses 0.085 times wind magnitude
  (`src/character/cloth.js:411-418`, `src/character/cloth.js:445-453`).
  Streaming and flutter at speed are therefore testable expectations.
- Restart resets spice count, timer, and target, plus worm and camera rig
  state (`src/game/spice.js:47-52`, `src/main.js:171`,
  `src/worm/worm.js:285-290`, `src/core/camera.js:219`). Rider position,
  velocity, facing, surf blend, and `input.surf` keep their values. Spawn is
  position 0, 0 with terrain height (`src/main.js:131-132`).
- The debug handle exposes character, rig, worm, and input for probes
  (`src/main.js:300-304`).

## Exact proposed change

Adopt this gate as the release checklist for the one commit. Record the
commit hash, browser, window size 1920 by 1080, and screenshot folder in the
run log. Freeze source during the run. Any fix lands inside that same single
commit, then the full gate reruns from shot W1.

Setup, once: load the game, wait for the loading screen to clear, click the
canvas once for pointer lock, keep hands off RMB, set zoom to default by
reloading if zoom history is unknown. Probe after each shot:

```js
const g = window.SNOWFLOW;
({surf: g.input.surf, surfActive: g.character.surfActive,
  surfBlend: +g.character.surf.toFixed(3),
  emerge: +g.worm._emerge.toFixed(3), wormVisible: g.worm.mesh.isVisible,
  speedKmh: Math.round(g.character.speed * 3.6),
  pos: [g.character.position.x, g.character.position.z].map(v => +v.toFixed(1)),
  camDist: +g.rig.distance.toFixed(2), pitch: +g.rig.pitch.toFixed(2)})
```

### W1. Spawn, no worm. t = 0 to 3 s idle

Shot at 1 s and 3 s, default camera.
Pass: zero worm pixels, zero worm shadow, zero dark slab overhead; probe
`surf=false`, `emerge<=0.015`, `wormVisible=false`, `speedKmh=0`.
Fail: any worm geometry or shadow in either frame.

### W2. Walk, no worm. W for 5 s, then Shift+W for 3 s, then A and D strafes 2 s each

Shots at walk second 3, sprint second 2, and after a full 360 degree mouse
look with pitch swept to both stops (pitch -0.62 and 1.05).
Pass: worm absent in every frame and shadow; `wormVisible=false` throughout;
walk speed near 9 km/h, sprint near 19 km/h; scarf hangs and sways with tip
below neck height. Fail: worm appears at any point during walk, sprint,
strafe, or look sweep.

### R1. Hold RMB, emerge. Press and hold RMB at t = 0, keep holding

Shots at t = 0.4 s, 1.2 s, and 2.5 s, mouse still, no WASD.
Pass: head breaks the sand ahead of the rider by 1.2 s; probe `surf=true`,
`emerge>=0.85` at 1.2 s, `emerge>=0.98` at 2.5 s, `wormVisible=true`;
emergence travels head first along the body; rider stays on the body line.
Fail: worm pops in fully formed in one frame, appears overhead, appears
behind the camera, or stays invisible past 1.2 s.

### R2. Ride and head read. Keep holding RMB to t = 8 s, gentle mouse steer only

Shots at t = 5 s and 8 s. Zoom fully out before the 8 s shot.
Pass: HUD speed at least 60 km/h by 5 s and at most 71 km/h; mouth rim,
teeth rows, and at least 3 ring grooves readable in the head crop; head crop
pixels darker than RGB 25 stay under 35 percent of the crop; body top stays
under rider feet with the rider visibly standing on the worm; camera stays
outside worm and scarf with zero interior faces filling the frame.
Fail: flat black slab, head missing from frame at default zoom, rider
floating clear of the body or sunk through it, camera inside geometry.

### R3. Camera stress while riding. Keep holding RMB

Zoom fully in (distance target 2.6 m), sweep pitch to -0.62, hold 1 s, sweep
to 1.05, hold 1 s, then zoom fully out (11.0 m) for 1 s. Shot at each stop.
Pass: zero frames with camera inside worm, scarf, robe, or sand; rider head
and scarf stay readable at zoom minimum; ground lift keeps the eye above the
body. Fail: any clip-through frame, near-plane slice through the scarf, or
worm interior filling more than 10 percent of a frame.

### D1. Release RMB, dive. Release at t = 0 after at least 8 s of riding

Shots at t = 0.3 s, 1.0 s, and 2.0 s, hands off RMB, no WASD.
Pass: worm visibly sinking by 0.3 s; zero worm pixels and zero worm shadow
by 1.0 s; probe `surf=false`, `emerge<=0.015`, `wormVisible=false` by 2.0 s;
rider glides, slows, and returns to walk gait with feet planting cleanly.
Fail: worm lingers visible past 1.0 s, vanishes in one frame at release, or
reappears during the glide.

### S1. Scarf at speed. Fresh RMB hold, ride to at least 60 km/h

Zoom fully out. Two shots 0.5 s apart at speed, then one shot during a hard
A or D carve held 1.5 s.
Pass: scarf streams behind the neck with tip at least 0.55 m behind the neck
line and tip height at least 1.05 m in the shot; visible bend across the
scarf length of at least 25 degrees; tip moves at least 0.08 m relative to
the neck between the paired shots; carve shot shows lateral swing.
Fail: straight rigid strip at a fixed angle, tip hanging near y 0.58 m at
speed, or identical scarf silhouette in both paired shots.

### X1. Restart. While riding at speed, release RMB, press R, wait 1 s

Shot at 1 s, then W walk 3 s and a second shot, then hold RMB 2.5 s and a
third shot.
Pass: HUD reads 0 / 12 and 2:00 at restart; probe position within 1 m of
spawn 0, 0, `speedKmh<=2`, `surf=false`, `emerge<=0.015`,
`wormVisible=false`; walk shot shows no worm; second RMB hold repeats R1
emergence cleanly. Fail: rider keeps old position or speed, timer runs
before first input, worm visible during the post-restart walk, or second
emergence misaligns. Current code predicts the position and speed failure;
the fix values are rider position reset to spawn, velocity 0, facing 0,
surf blend 0, `input.surf=false`, spice `started=false`, all inside the
single commit.

### X2. Repeat cycle. Release, walk 5 s, hold RMB 5 s, release, walk 5 s

Shots at each phase end. Pass: worm present only during the RMB hold window
plus the 1.0 s dive allowance from D1; three cycles total across the gate
with zero stuck-visible and zero stuck-hidden states.

## Top risk

Pointer lock loss and blur clear `input.surf`, so a tester clicking away
mid-ride triggers a dive that looks like a game bug. The run log must record
pointer lock state per shot, and any shot with lock lost gets retaken. Second
risk: slope changes surf speed and head height against sand, so R2 and S1
rerun facing the opposite direction before a speed or head-height failure is
accepted as real.

## Test

1. `npm run build` passes on the frozen commit.
2. Full gate W1 through X2 in one sitting, screenshots named by shot ID,
   probe output pasted beside each shot in the run log.
3. Anthony reviews the screenshot set player POV and signs the pass. One
   failed shot holds the commit.
