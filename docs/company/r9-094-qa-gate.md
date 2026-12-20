# R9-094 QA gate: walk, RMB emerge and ride, release dive, scarf, restart

## Verdict

BLOCK the one commit until shots G6 and G7 pass on Anthony's screen.
G1 walk with zero worm and G2 surf-gated emergence read sound in code.
G7 restart keeps rider velocity, position, facing, surf state, and cloth state, so a restart during a ride fails the gate by construction.
G6 camera orbit during a ride has ground clearance only, so worm and scarf clipping stays unproven until the sweep runs.
Every shot pairs a player-view screenshot with a console state read. A screenshot alone can hide a state bug. A state read alone can hide a slab.

## Evidence

### Surf gate chain

- `src/core/input.js:21` holds `surf: false` for RMB. `src/core/input.js:68-75` sets `input.surf` on button 2 mousedown while pointer locked, and clears it on mouseup. `src/core/input.js:46-48` requests pointer lock on canvas click. `src/core/input.js:50-57` and `src/core/input.js:109-113` clear surf on pointer unlock and window blur.
- `src/character/controller.js:120` copies `input.surf` into `surfActive` each frame. `src/character/controller.js:123` eases the surf blend at rate 2.6 in and 3.4 out. `src/character/controller.js:128-129` runs the surf step once the blend passes 0.5, reached 0.27 s after press and lost 0.20 s after release.
- `src/worm/worm.js:39` starts the mesh invisible. `src/worm/worm.js:43` starts `_emerge` at 0. `src/worm/worm.js:224-228` drives `_emerge` from `surfActive` at rate 2.0 up and 2.6 down. `src/worm/worm.js:145` and `src/worm/worm.js:231-234` keep the mesh hidden at `_emerge <= 0.015` with surf released.
- Emergence clock from rate 2.0: visible at 0.008 s, `_emerge` 0.5 at 0.35 s, 0.9 at 1.15 s, 0.99 at 2.30 s.
- Dive clock from rate 2.6, starting at 1.0: 0.5 at 0.27 s, 0.1 at 0.89 s, hidden threshold 0.015 at 1.62 s.
- `src/worm/worm.js:291-300` raises `_emerge` to 1 for pipeline warm-up behind the loading screen, then returns it to 0 and hides the mesh. G1 frame one checks this hand-off.
- `src/worm/worm.js:226` clears spine history on a fresh press. `src/worm/worm.js:240-242` reseeds 40 history points at 1.8 m spacing behind the head target. A second press after a dive gets a clean body line. G8 checks this.

### Head and body read

- `src/worm/worm.js:148-155` places the head target 13 m ahead of the rider along facing.
- `src/worm/worm.js:190-196` sets spine height from terrain. Head top stands 1.15 m over sand at arc 0, easing to 0.22 m at arc 13 under the rider, then 0.04 m from arc 43 to the tail. The emergence wave `eRaw = _emerge * 1.35 - t * 0.35` lifts the head first. Head reaches full height at `_emerge` 0.741, clock 0.68 s. The rider station at arc 13 reaches full height at `_emerge` 0.794, clock 0.79 s.
- `src/worm/wormGeometry.js:6` sets length 63 m. `src/worm/wormGeometry.js:10-13` sets radius 2.55 m at the mouth rim, 2.75 m at arc 1.2, 2.30 m at arc 12, 0.02 m at arc 63. Chase view sees a 1.15 m cap of a 5.1 m diameter head, 21.6 m ahead of the camera at default surf distance. Mouth and teeth face away from chase view, so G3 needs side and front-quarter shots to prove a head exists.
- `src/worm/wormGeometry.js:53-71` builds the mouth funnel to 5.4 m deep. `src/worm/wormGeometry.js:72-86` builds three tooth rows, 26 plus 22 plus 18 cones.
- `src/worm/worm.js:19-24` sets hide albedo 0.170, 0.112, 0.070 with roughness 0.86. `src/shaders/worm.fragment.wgsl:54-64` darkens ring grooves to a 0.55 floor and mixes sand dust on up-facing hide. `src/shaders/worm.fragment.wgsl:85-87` adds a warm sun rim. A flat black slab in G3 means groove, dust, and rim all failed to read. Judge the side shot, where sun angle gives the shader its best chance.

### Speed, camera, scarf

- `src/character/controller.js:27-36` sets walk 2.5 m/s, run 5.4 m/s, surf cap 19.5 m/s, thrust 11.0. HUD equivalents: 9 km/h walk, 19 km/h run, 70 km/h surf cap. `src/game/spice.js:85-86` prints speed in km/h.
- `src/core/camera.js:41` sets near plane 0.12 m. `src/core/camera.js:51-55` sets spawn yaw 2.4, pitch 0.17, distance 6.2 m. `src/core/camera.js:29-32` clamps pitch to -0.62..1.05 and distance to 2.6..11.0 m. `src/core/camera.js:171` stretches distance by 1.38 at full surf, giving 8.56 m chase, 3.59 m at minimum zoom, 15.18 m at maximum zoom. `src/core/camera.js:62-63` sets shoulder offset 0.85 m and pivot height 1.62 m.
- `src/core/camera.js:179-199` lifts the arm over ground with clearance 1.35 m, rising to 2.25 m at full surf, sampled at 6 points along the arm. The rig carries zero worm collision and zero scarf collision. G6 exists for this gap.
- `src/character/cloth.js:323-356` builds the scarf as 12 columns by 14 rows, half-width near 0.10 m, half-thickness near 0.025 m, tail pin rate 0.18. The bind shape lies in one plane with a 0.014 m centre sine. `src/character/cloth.js:411-418` feeds apparent wind from field wind minus rider velocity. `src/character/cloth.js:449-467` applies quadratic drag at 0.085 times wind magnitude, giving near 32 m/s2 of drag acceleration at 19.5 m/s, plus turbulence at 0.25 of drag. Physics has the force to stream the scarf. G5 judges whether the thin planar bind shape still reads as a rigid strip at speed.

### Restart gap

- `src/game/spice.js:33-36` binds R to restart. `src/game/spice.js:47-52` resets count, timer, message, and target, and calls `onRestart`. `src/main.js:171` wires `onRestart` to `worm.reset()` plus `rig.reset()` only.
- `src/worm/worm.js:285-290` clears history, `_emerge`, seed flag, and visibility. `src/core/camera.js:219` resets pivot spring state and ground lift only.
- Rider position, velocity, facing, surf blend, `input.surf`, camera yaw, pitch, distance, and cloth particle state all survive restart. Pressing R at 70 km/h with RMB released keeps the rider at speed. Pressing R with RMB held re-emerges the worm on the next frame, since `surfActive` stays true.
- `src/main.js:300-304` exposes `SNOWFLOW` with character, rig, worm, and input. The gate uses this handle for presets and asserts. Zero new debug surface needed.

## Exact proposed change

Two parts land in the same one commit: the gate script below, plus the restart reset values. Zero tuning changes ride along.

### Part 1: gate presets and asserts

Run at 1920x1080, pointer locked, fresh page load, spawn area. Before each shot, set the camera preset in console, then keep the mouse still during capture:

```js
const S = SNOWFLOW;
const preset = (dyaw, pitch, dist) => {
  S.rig.yaw = S.character.facing + dyaw;
  S.rig.pitch = pitch;
  S.rig.distanceTarget = dist;
  S.rig.distance = dist;
};
const state = () => ({
  surf: S.input.surf, surfActive: S.character.surfActive,
  blend: +S.character.surf.toFixed(3),
  emerge: +S.worm._emerge.toFixed(3),
  wormVisible: S.worm.mesh.isVisible,
  kmh: Math.round(S.character.speed * 3.6),
  pos: [S.character.position.x, S.character.position.y, S.character.position.z].map(v => +v.toFixed(2)),
});
```

Chase preset: `preset(0, 0.17, 6.2)`. Side preset: `preset(1.57, 0.32, 11)`. Front-quarter preset: `preset(2.62, 0.12, 11)`. Scarf close preset: `preset(0.65, 0.05, 2.6)`. Clip probe preset: `preset(3.14, -0.62, 2.6)`.

### Part 2: restart reset values

Extend the `src/main.js:171` handler inside the same commit:

- Rider: position (0, terrain height at 0,0, 0), velocity (0,0,0), facing 0, surf 0, surfActive false, speed 0, speed01 0, lean 0, carve 0.
- Input: `input.surf = false`. A held RMB after restart stays inert until a fresh mousedown. Mouseup after restart clears an already false flag, harmless.
- Camera: yaw 2.4, pitch 0.17, distance 6.2, distanceTarget 6.2, plus the existing `rig.reset()`.
- Worm: existing `worm.reset()` values stand. `_emerge` 0, mesh invisible, history empty.
- Cloth: snap every panel particle to its kinematic target and copy position into previous position, killing verlet velocity. One solver method, called once on restart after the figure pose updates.
- Spice: existing values stand. Count 0/12, time 2:00, first target 55 m out per `src/game/spice.js:41`.

### Gate script: exact shots and pass criteria

G0 setup. Load page, click canvas once for pointer lock, wait 3 s idle, chase preset, screenshot, `state()`.
Pass: HUD 0 km/h, 0/12, 2:00. State reads surf false, emerge 0, wormVisible false. Frame shows rider, sand, sky. Zero dark mass overhead, zero worm shadow on sand.

G1 walk, zero worm. Hold W 5 s, screenshot at 2 s and 5 s. Then hold Shift plus W 3 s, screenshot. Then side preset, hold W 2 s, screenshot.
Pass: HUD near 9 km/h walking, near 19 km/h running. Every state read shows emerge 0 and wormVisible false. Every frame shows sand and rider only. Fail signature: any slab, cap, ring segment, or worm shadow in any frame. One bad frame fails G1.

G2 emergence. Stop. Chase preset. Press and hold RMB. Screenshots at press plus 0.1 s, 0.35 s, 0.8 s, 1.2 s, with `state()` at each.
Pass: 0.1 s frame shows sand breaking ahead of the rider, head cap rising, emerge between 0.1 and 0.3. 0.35 s frame shows head cap clear of sand, emerge near 0.5. 0.8 s frame shows body under rider feet, emerge near 0.8. 1.2 s frame shows full front body, emerge over 0.9, HUD climbing past 30 km/h. Fail signature: worm pops in at full height in one frame, worm appears behind the rider, worm covers the rider, black slab fills the top third of frame.

G3 ride and head read. Keep RMB held, steer straight with A and D taps, 6 s total. Chase screenshot at 3 s. Side preset screenshot at 4 s. Front-quarter preset screenshot at 5 s. Chase preset again at 6 s.
Pass: HUD reaches 60..70 km/h on flat or falling ground. Chase frame shows ring grooves on the body under and ahead of the rider, sand dust on top faces, warm rim on one silhouette edge. Side frame shows head cap at least 40 px tall at 1080p, separated from sand by a lit edge, body line running under the rider and tapering behind. Front-quarter frame shows mouth ellipse at least 80 px wide with tooth specks inside the rim. Fail signature: uniform black region with zero groove contrast, head cap merged into sand, mouth ellipse absent in front-quarter view.

G4 release dive. At HUD 60 km/h or higher, chase preset, release RMB. Screenshots at release plus 0.25 s, 0.9 s, 1.7 s, 3 s, with `state()` at each.
Pass: 0.25 s frame shows body sinking, head lower than G3, emerge near 0.5. 0.9 s frame shows tail and mid-body under sand, emerge near 0.1. 1.7 s state reads emerge under 0.015 and wormVisible false. 3 s frame shows rider walking or stopped on clean sand, HUD under 10 km/h. Fail signature: mesh vanishes while still tall, body floats after release, worm reappears with RMB up.

G5 scarf at speed. Hold RMB again, build to HUD 60 km/h or higher, scarf close preset. Three screenshots 0.4 s apart. Then chase preset, one screenshot.
Pass: scarf tip trails behind the neck line in all three close frames. Tip moves at least 25 px between consecutive frames at 1080p. Mid-to-tip angle changes at least 12 degrees across the three frames. Scarf width varies along its length, with a visible bend or wave. Trim colour covers under 25 percent of frame width. Chase frame shows scarf streaming, separated from the robe silhouette. Fail signature: straight rigid strip at one fixed angle across all three frames, tip locked to the back, scarf filling the frame, scarf clipping through torso or camera.

G6 camera clip sweep. Hold RMB, HUD 50 km/h or higher. Run nine captures: yaw offsets 0, 1.57, 3.14 crossed with pitch -0.62, 0.17, 1.05, distance 2.6 for the full set. Repeat yaw offset 3.14 at pitch -0.62 with distance 6.2 and 11.
Pass: every frame keeps the rider readable. Interior worm faces cover under 5 percent of any frame. Scarf covers under 25 percent of frame width. Zero full-frame black, zero full-frame trim colour, zero near-plane slice through the head. Fail signature: camera inside worm or scarf on any capture. One bad capture fails G6 and names its yaw, pitch, and distance in the report.

G7 restart. Ride to HUD 60 km/h or higher, release RMB, press R within 0.5 s. Screenshot at R plus 0.1 s and R plus 2 s, `state()` at each. Then hold RMB, ride 3 s, keep RMB held, press R, screenshot at R plus 0.5 s and R plus 2 s.
Pass after Part 2 lands: first screenshot shows spawn framing, HUD 0 km/h, 0/12, 2:00, state reads emerge 0, wormVisible false, surf false, position at spawn. Second pair shows worm hidden at 0.5 s and 2 s with RMB still physically held. Fresh RMB press after release summons the worm again. Fail signature: rider keeps speed or position, worm re-emerges under a held RMB, cloth whips across frame, camera keeps ride yaw.

G8 second summon. From G7 end state, walk W 3 s, chase preset, hold RMB 3 s, screenshot at press plus 0.8 s and 3 s.
Pass: emergence matches G2 timing, body aligns to current facing, zero leftover body segment from the earlier ride, HUD climbs past 40 km/h by 3 s. Fail signature: body snaps sideways, old spine line flashes, head spawns behind the rider.

Gate rule: G0..G8 all pass in one run, then the full run repeats twice more. Three clean runs clear the one commit. Any fail stops the commit and records shot id, preset, HUD speed, and `state()` output.

## Top risk

Slope and pointer lock poison the timings. Thrust gains slope assist at `src/character/controller.js:212-217`, so uphill runs may miss 60 km/h and downhill runs may overshoot the emergence frames. A pointer unlock clears surf mid-shot per `src/core/input.js:50-57` and fakes a dive. Mitigation sits in the script: spawn-area flat ground, HUD speed gates before G4..G7, `state()` paired with every screenshot, and a run voided on any lock loss. Screenshot judgement of groove contrast and scarf bend stays human, so Anthony calls G3 and G5 from his own screen.

## Test

1. Fresh load, pointer lock, run G0..G8 in order with presets and `state()` reads recorded per shot.
2. Repeat the full run two more times. Three clean runs required.
3. Regression pair inside every run: G1 proves zero worm while walking, G7 proves restart from speed plus restart under held RMB.
4. Record pass or fail per shot id with screenshot file names. Commit only on 27 of 27 shot passes across three runs, counting G6 as one shot with eleven captures.
