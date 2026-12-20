# r9-084 NaN safety audit: emergence math

## Verdict

The emergence core math holds up. The perimeter guards leak. One bad dt or one invalid controller frame can freeze a visible worm on screen with a stale spine texture, and one NaN dt can poison controller, camera, and cloth state permanently with no recovery path. That stale visible slab matches the gate failure shape: worm overhead at spawn, flat black, head missing. Ship the guard patch below inside the single surf-gating commit. The worm must stay hidden until right-click surf is held, and every invalid frame must force it hidden again.

## Evidence

### dt chain

1. `src/main.js:218-221` caps dtMs at 100 from above only. A NaN dtMs passes straight through as dt NaN. Freeze time sends dt 0.
2. `src/character/controller.js:115-117` claims a NaN guard. The code floors dt at 1/240, which fixes dt 0 only. Math.max(NaN, 1/240) returns NaN, so h is NaN. Then surf blend (line 123), position (132-138), acceleration division (144-145), lean and carve (152-153) all go NaN. expDamp with a NaN current value stays NaN forever, so recovery never happens.
3. `src/core/camera.js:110-152` has zero dt validation. NaN dt poisons distance, pivot spring velocity, fov, roll, trauma, and shakeTime in one frame. springDamp at line 250 uses Math.min(dt, 1/45), and Math.min(NaN, x) returns NaN. A NaN surf01 from a poisoned controller reaches line 171 and line 191 and makes the desired camera position NaN. A NaN camera position then feeds worm sync as cameraPos.
4. `src/character/cloth.js:401-409` guards dt correctly with `if (!(dt > 0)) return`, which catches NaN, 0, and negatives. One hole remains: dt Infinity passes, h clamps to 1/30, and `this._t += dt` at line 409 makes _t Infinity. Math.sin(Infinity) is NaN, wind goes NaN, every particle goes NaN, and solveLink near line 592 spreads NaN through constraints with no scan and no reset. A rigid or collapsed scarf strip fits this failure.
5. `src/worm/worm.js:217-218` guards dt well: non-finite or non-positive dt returns early, simDt clamps to 0.0001..0.1. `src/game/spice.js:54` guards dt the same way.

### Surf flag and emergence

6. `src/core/input.js:68-75, 50-58, 109-113` sets surf only on locked right mousedown and clears it on mouseup, pointer unlock, and window blur. Sound.
7. `src/character/controller.js:120` copies input.surf into surfActive every update. `src/worm/worm.js:224-230` eases _emerge toward 1 or 0 with rate 2.0 up and 2.6 down, then clamps _emerge to 0..1 with a finite check. Sound math. Emergence wave at worm.js:194-196 clamps eRaw to 0..1 and applies smoothstep. Sound.
8. Visibility has exactly one writer per path, and several paths write nothing. `_upload` at worm.js:145 sets `isVisible = _emerge > 0.015`. The settled-hidden path at line 231-235 sets isVisible false. Every other early return leaves the previous flag untouched: invalid dt (217), invalid controller (223), invalid head target (238), teleport reseed (246). Freeze time hits line 217 every frame, so releasing right-click during freeze leaves a visible worm hanging with a frozen spine. An invalid controller frame does the same for as long as the invalid state lasts.
9. Shadow and prepass casters respect the same flag. Babylon ObjectRenderer skips meshes with isVisible false, including renderList meshes, so `src/render/shadows.js:153-163` and `src/render/depthPass.js:111-115` need no separate gate. The flag is the single point of failure, which raises the stakes on item 8.

### Spine history

10. Fresh surf press clears history at worm.js:226, then lines 240-242 seed 40 points spaced 1.8 m, total 70.2 m against WORM_LENGTH 63 m from `src/worm/wormGeometry.js:6`. Coverage is sufficient on frame one.
11. `_writeSpine` at worm.js:162-183 floors every division: segLen at 1e-6, extension length at 1e-6, direction length at 1e-6. Zero-length segments yield a zero right vector in row 1. The shader fallback covers that case, covered in item 14.
12. History entries receive no finite check inside _writeSpine. Entry points check head finiteness at worm.js:238, so history stays clean while the controller stays clean. One poisoned entry would propagate through cum lengths at line 164 into every station, then _upload would catch it, covered in item 13.
13. `_upload` at worm.js:136-147 scans all 1536 floats, reseeds once on failure, hides the mesh and warns once on second failure. Two flaws: a successful reseed still sets isVisible from _emerge at line 145, so a recovery frame draws the underground seed pose from seedSpine lines 103-114 with the visible flag on; and _warned latches true forever, silencing every later distinct failure. Teleport path line 246 reseeds CPU data and returns with the old texture still uploaded and the old visibility flag still set.

### Texture upload and shader

14. `src/shaders/lib/worm.wgsl:13-17` wormSafeAxis checks `l < 1e-7`. With NaN length that comparison is false, so the function divides by max(NaN, 1e-8) and returns NaN axes. clamp calls at lines 21 and 31 with NaN input have undefined results in WGSL. The CPU scan is the only barrier between a NaN spine and NaN vertices.
15. `src/shaders/worm.fragment.wgsl:45-48` normalizes cameraPos minus world and the interpolated normal with no length guard. A NaN cameraPos uniform from item 3 makes V NaN, color NaN, and the tonemapped result reads flat black. A camera inside the tube also makes V near zero length at close range, which matches the camera clipping inside the worm at the gate.
16. `sync` at worm.js:260-284 uploads _time, _mouth, and _camPos with no finite check. _camPos copies cameraPos unchecked at line 216. _mouth stays finite while speed01 stays guarded at line 255. _time grows without bound, harmless in double precision on CPU, and wormTime goes unused in the vertex and fragment shaders.
17. Initial _texData is all zeros at worm.js:30, centre at world origin with zero axes. Constructor hides the mesh at line 39 and warmUp at lines 291-301 seeds, uploads, then hides again. Safe while every path keeps the flag honest.

### Spice

18. `src/game/spice.js:38-46` guards facing and leaves position unchecked in _place. A NaN position makes the target NaN permanently, dist NaN at line 66, and the HUD prints NaN m. Restart calls _place again, so recovery needs a clean position first.

## Exact proposed change

One commit, five files, guard values only. Zero tuning changes.

1. `src/main.js:218-221`: `let dtMs = now - prev; if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0; if (dtMs > 100) dtMs = 100;`
2. `src/character/controller.js:114-117`: replace the h line with an early return. `this.surfActive = input.surf; if (!Number.isFinite(dt) || dt <= 0) return; const h = Math.min(Math.max(dt, 1/240), 1/30);` Move the surfActive copy above the return so the worm always sees the current button state. Freeze time then holds the character still, which matches the freeze label.
3. `src/core/camera.js:110`: first line of update: `if (!Number.isFinite(dt) || dt < 0) dt = 0; dt = Math.min(dt, 1/30);` plus sanitize inputs: `lean = Number.isFinite(lean) ? Scalar.Clamp(lean, -1, 1) : 0;` same shape for speed01 clamped 0..1 and surf01 clamped 0..1. Guard look accumulation: `if (Number.isFinite(input.lookX)) this.yaw += input.lookX;` and the same for lookY into pitch.
4. `src/character/cloth.js:402,409`: `if (!Number.isFinite(dt) || dt <= 0) return;` and `this._t += Math.min(dt, 1/30);`
5. `src/worm/worm.js`: add a `_hide()` helper setting `this.mesh.isVisible = false`. Call it on every early return: lines 217, 223, 238, 246. Keep _emerge untouched on those paths so a single bad frame hides the worm and the next clean frame restores it through _upload. In _upload, after a reseed recovery set isVisible false for that frame regardless of _emerge, and reset `_warned = false` after any clean scan. In sync, sanitize uniforms: wormTime and wormMouth fall back to 0 when non-finite, cameraPos components fall back to 0. In update line 216, copy cameraPos only when all three components are finite.
6. `src/shaders/lib/worm.wgsl:15`: change the axis check to `if (!(l >= 1e-7)) { return fallback; }` which catches NaN length. Line 31 scale: `let rawScale = mix(s0[1].w, s1[1].w, t); let scale = select(1.0, clamp(rawScale, 0.05, 2.0), rawScale == rawScale);`
7. `src/shaders/worm.fragment.wgsl:45-48`: safe normalize for V and N with fallbacks vec3f(0,0,1) and vec3f(0,1,0) when length fails `>= 1e-6`.
8. `src/game/spice.js:44-45`: fall back to 0 for non-finite position components before placing the target.

## Top risk

Hiding on every invalid frame can flicker the worm during surf if heightAt or the controller emits intermittent invalid frames under load. Mitigation inside the same commit: keep _emerge and history intact on hide paths, so restoration takes one clean frame with zero re-emergence delay. Log a counter in the overlay during the gate test to confirm zero hide events during a clean surf run.

## Test

1. Headless harness with stub terrain heightAt returning 0 and stub controller: feed worm.update dt values NaN, 0, -1, Infinity, 0.016 with surfActive false, then true, then false. Assert isVisible false in every non-surf state, _texData fully finite after each call, _emerge inside 0..1.
2. Same harness: set controller position x to NaN mid-surf, assert isVisible false that frame, restore position, assert visible again next frame with history intact.
3. Controller and camera harness: feed dt NaN once, then 60 frames at 1/60. Assert position, facing, lean, surf, yaw, pitch, distance, and pivot all finite.
4. Browser gate: spawn, screenshot with no right-click held, worm absent. Hold right-click 3 s, head and body emerge ahead. Release, worm sinks and disappears within 2 s. Toggle freeze time while surfing, release right-click, worm hidden. Console shows zero worm warnings.
