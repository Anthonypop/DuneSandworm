# R9-097 QA gate: walk, emerge, ride, dive, scarf, restart

## Verdict

Hold the single commit until all six shots pass in one continuous session, in order, at default camera zoom. Each shot pairs a player POV screenshot with a console state read, so every visual claim carries a numeric receipt. Any one FAIL blocks the commit. The known failure signature fails every shot on sight: flat black slab overhead, head missing from frame, camera inside worm geometry, camera inside scarf geometry, scarf reading as a rigid straight strip.

Setup, once, before shot 1: load the game, wait for the loading screen to clear, click the canvas to pointer lock, keep hands off the mouse wheel for the whole gate. Default distance is 6.2 m (src/core/camera.js:54) and zoom input changes framing between shots, which voids comparison.

Console reads use the exposed handle at src/main.js:301 to src/main.js:305. Paste this helper once:

```js
const qa = () => ({ surf: SNOWFLOW.input.surf, surfActive: SNOWFLOW.character.surfActive,
  emerge: +SNOWFLOW.worm._emerge.toFixed(3), wormVisible: SNOWFLOW.worm.mesh.isVisible,
  speedKmh: Math.round(SNOWFLOW.character.speed * 3.6) });
```

## Evidence

- Surf button chain: src/core/input.js:70 sets `input.surf = true` on mouse button 2 while pointer locked, src/core/input.js:74 clears it on release, src/core/input.js:47 to src/core/input.js:52 clears it on pointer lock loss, and src/character/controller.js:120 copies it to `surfActive` each frame.
- Worm gating: src/worm/worm.js:39 starts the mesh hidden, src/worm/worm.js:43 starts `_emerge` at 0, src/worm/worm.js:224 to src/worm/worm.js:228 eases `_emerge` toward 1 at rate 2.0 while surf is held and toward 0 at rate 2.6 after release, and src/worm/worm.js:145 plus src/worm/worm.js:231 to src/worm/worm.js:232 tie mesh visibility to `_emerge > 0.015`.
- Emerge timing math from rate 2.0: head station reaches full height at `_emerge` 0.74 (src/worm/worm.js:196, head first wave), reached at about 0.67 s after press. `_emerge` hits 0.90 at about 1.15 s and 0.99 at about 2.3 s.
- Dive timing math from rate 2.6: head starts sinking at about 0.12 s after release, `_emerge` crosses 0.5 at about 0.27 s, and the 0.015 hide threshold lands at about 1.61 s.
- Head and body placement: src/worm/worm.js:148 to src/worm/worm.js:156 targets the head 13 m ahead of the rider along facing. src/worm/worm.js:191 to src/worm/worm.js:194 puts head top 1.15 m above sand, tapering to 0.22 m at arc 13 m under the rider feet, then 0.04 m by arc 43 m. Mouth radius is 2.55 m (src/worm/wormGeometry.js:10), so the head reads as a large opening ahead of the rider.
- Fresh press realignment: src/worm/worm.js:226 clears spine history on a fresh press, and src/worm/worm.js:240 to src/worm/worm.js:243 rebuilds history straight behind the head along current facing. A second press after a dive must show the body aligned to facing, with zero sideways kink from the earlier ride.
- Ride speed: src/character/controller.js:32 caps surf at 19.5 m/s, equal to 70 km/h on the HUD (src/game/spice.js:85). Surf stepping starts once the surf blend passes 0.5 (src/character/controller.js:128), about 0.27 s after press at blend rate 2.6 (src/character/controller.js:123).
- Camera framing: src/core/camera.js:171 stretches the arm by factor 1.38 at full surf, about 8.6 m behind the rider. Shoulder offset 0.85 m and pivot height 1.62 m sit at src/core/camera.js:62 to src/core/camera.js:63, near plane 0.12 m at src/core/camera.js:41. The arm clearance solve covers terrain only (src/core/camera.js:191 to src/core/camera.js:213), so worm and scarf clearance rests on visual proof in shots 2 to 5.
- Scarf: src/character/cloth.js:323 to src/character/cloth.js:330 builds a 12 by 14 panel, src/character/cloth.js:331 drops pin rate from Infinity at the neck to 0.18 at the tail, src/character/cloth.js:416 to src/character/cloth.js:418 feeds apparent wind from character velocity, and src/character/cloth.js:451 applies drag at 0.085 times wind magnitude. At 16.7 m/s (60 km/h) apparent wind drag runs near 1.42 times wind speed per unit mass term, well past gravity scale, so the tail must stream backward with visible curvature.
- Restart: src/game/spice.js:34 binds KeyR, src/game/spice.js:50 to src/game/spice.js:55 resets count, timer and target, src/main.js:171 wires restart to `worm.reset()` plus `rig.reset()`, and src/worm/worm.js:285 to src/worm/worm.js:289 clears history, zeroes `_emerge` and hides the mesh. Restart leaves character position and speed untouched, so the gate releases RMB and waits for the dive before pressing R.
- Warm-up: src/worm/worm.js:291 to src/worm/worm.js:300 forces `_emerge` to 1 behind the loading screen for pipeline compile, then restores 0 and hides the mesh. Shot 1 starts after the loading screen clears, plus a 2 s idle wait.
- Shadow and prepass caution: src/worm/worm.js:46 to src/worm/worm.js:48 registers the mesh as a shadow caster, src/worm/worm.js:85 registers it with the depth prepass, and both passes keep their own render lists (src/render/shadows.js:157, src/render/depthPass.js:112). A hidden beauty mesh with a live shadow entry would still paint a worm shadow on the sand, so shot 1 and shot 4 check the sand for shadow shape explicitly.

## Exact proposed change

Docs only. Zero source edits from this note. The change is this gate script, run against the single planned commit, with results recorded as six PNG files plus two short recordings in the commit message or PR body.

### Shot 1: walk, no worm. File qa-01-walk-no-worm.png

1. After setup, wait 2 s idle. Run `qa()`.
2. Hold W for 4 s, release, wait 1 s. Screenshot. Run `qa()` again.

PASS, all required:
- Both reads show `surf: false`, `emerge: 0`, `wormVisible: false`.
- Zero worm pixels in frame: no slab overhead, no body arc, no head.
- Zero worm-shaped shadow on the sand around and ahead of the character.
- Character fully visible head to feet, scarf hanging down the back with a soft curve.
- Camera outside all geometry: no black interior fill, no cloth plane covering the view.

### Shot 2: hold RMB, emerge. Files qa-02-emerge.png plus qa-02-emerge.mp4

1. Start recording. Press and hold right mouse button. Keep holding through shots 3 and 5 timing.
2. Screenshot at 0.7 s after press. Run `qa()` at about 1.2 s, still holding.

PASS, all required:
- Screenshot shows the head breaking the sand ahead of the rider, mouth opening readable, body stations rising in sequence behind the head toward the rider.
- Head sits in the forward half of the frame for every recorded frame. Head overhead or behind camera equals FAIL.
- Console read shows `surf: true`, `emerge` at 0.85 or higher, `wormVisible: true`.
- Worm surface shows lit shading variation across its width. Uniform flat black fill equals FAIL.

### Shot 3: ride at speed, scarf streaming. File qa-03-ride-scarf.png

1. Keep holding RMB, steer straight with small mouse corrections only.
2. Screenshot once the HUD speed reads 60 km/h or higher. Run `qa()`.

PASS, all required:
- Console read shows `emerge` at 0.98 or higher, `speedKmh` at 60 or higher, `wormVisible: true`.
- Head and mouth stay visible ahead, body top runs under the rider feet with a gap of one boot height at most, tail trails behind in a smooth curve.
- Scarf streams backward past the shoulders with visible bend along its length and a tail tip offset sideways from the neck line. A straight rigid strip aligned with the spine equals FAIL.
- Camera stays outside worm and scarf: full character in frame, no interior fill, no clipped cloth covering the lens.

### Shot 4: release, dive, gone. Files qa-04a-dive.png, qa-04b-gone.png plus qa-04-dive.mp4

1. Start recording. Release right mouse button.
2. Screenshot A at 0.5 s after release. Screenshot B at 2.5 s after release. Run `qa()` at B.

PASS, all required:
- Screenshot A shows the body sinking, sand line cutting across the body, head lower than shot 3.
- Screenshot B shows zero worm pixels and zero worm shadow. The 2.5 s wait covers the 1.61 s hide math with margin.
- Console read at B shows `surf: false`, `emerge` under 0.015, `wormVisible: false`.
- Character returns to ground travel, legs resume gait once speed falls under run pace (src/character/controller.js:260).

### Shot 5: second press, clean realign. File qa-05-repress.png

1. Turn the mouse about 90 degrees from the shot 3 heading. Hold W for 2 s to walk the new heading.
2. Press and hold RMB. Screenshot at 1.5 s after press. Run `qa()`.

PASS, all required:
- Body aligns to the new facing with head 13 m ahead on the new heading.
- Zero leftover kink, loop or sideways slab from the first ride.
- Console read shows `emerge` at 0.9 or higher and `wormVisible: true`.

### Shot 6: restart. File qa-06-restart.png

1. Release RMB. Wait 2.5 s for the dive to finish.
2. Press R. Wait 1 s. Screenshot. Run `qa()`.

PASS, all required:
- HUD reads SPICE 0 / 12 and TIME 2:00 (src/game/spice.js:52 to src/game/spice.js:53).
- Console read shows `emerge: 0`, `wormVisible: false`, `surf: false`.
- Frame matches shot 1 cleanliness: zero worm pixels, zero worm shadow, character fully visible.
- One final RMB hold of 1.5 s after the screenshot brings the head up ahead again, proving restart left the surf chain alive. Release and wait for the dive before ending the session.

## Top risk

Shadow and prepass render lists hold the worm mesh directly (src/render/shadows.js:157, src/render/depthPass.js:112), separate from beauty-pass visibility. If either pass ignores `mesh.isVisible`, the worm stays invisible on screen while its shadow or depth footprint leaks into walk and restart shots, and a screenshot-only gate focused on the body could wave it through. Shots 1, 4B and 6 therefore grade the sand shadow and the console `wormVisible` read together. A shadow leak with `wormVisible: false` points straight at the caster registration in src/worm/worm.js:46 to src/worm/worm.js:48 and src/worm/worm.js:85 as the fix site inside the same single commit.

## Test

Run the six shots in order in one session and record PASS or FAIL per shot with the `qa()` output pasted beside each file name. Commit only on six PASS results. On any FAIL, stop, keep the failing screenshot and console read, fix inside the same planned commit, then rerun the full gate from shot 1 in a fresh page load. Partial reruns miss state carried between shots, and state carryover is exactly what shots 5 and 6 exist to catch.
