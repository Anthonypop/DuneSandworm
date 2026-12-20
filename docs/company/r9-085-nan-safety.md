# R9-085 NaN safety audit: emergence math

## Verdict

FAIL. Hold the gate. The worm has a real finite scan before texture upload, and surf gating exists. Visibility still fails open on several early return paths. One NaN dt frame can poison the controller and camera for the rest of the session. The fixes below belong in the single planned commit, together with the surf only visibility rule from Anthony: worm visible only while right click surf is held.

## Evidence

### dt handling

1. `src/main.js:218-221` caps dtMs at 100 and passes dt 0 under freezeTime. A negative dtMs passes through unchanged. A NaN dtMs passes through unchanged, since `NaN > 100` is false.
2. `src/character/controller.js:117` computes `h = Math.min(Math.max(dt, 1/240), 1/30)`. Math.max and Math.min both return NaN when an argument is NaN, so h becomes NaN. The comment at lines 115-116 claims a NaN guard. The guard covers dt 0 only. NaN h then poisons surf at line 123, position at lines 132-138, speed at line 141, acceleration at lines 144-145, lean and carve at lines 152-153. Every later frame keeps NaN, since expDamp with a NaN current value returns NaN (`src/core/camera.js:236-238`).
3. dt 0 or negative dt still steps the controller with h = 1/240. Under freezeTime the character keeps easing surf, moving, and leaning at 240 Hz steps while cloth (`src/character/cloth.js:402`), worm (`src/worm/worm.js:217`), and spice (`src/game/spice.js:54`) all return early. Systems disagree about whether time is frozen.
4. `src/core/camera.js:110-152` uses raw dt in expDamp calls, trauma decay, and shakeTime. NaN dt poisons distance, fov, roll, trauma, and shakeTime in one frame. `springDamp` at line 250 computes `h = Math.min(dt, 1/45)`, so NaN dt gives NaN h and NaN pivot velocity at lines 251-256, permanent after that. NaN lean, speed01, or surf01 inputs poison pivot and desired position at lines 130-132, 147, 171, and 191, since Math.min and Math.max propagate NaN.
5. `src/character/cloth.js:402` rejects NaN, zero, and negative dt correctly with `!(dt > 0)`. Infinity slips through: h caps at 1/30 at line 406, then `_t += dt` at line 409 makes _t Infinity, gust sine at line 415 returns NaN, wind goes NaN, particle positions go NaN, and solveLink at lines 597-599 spreads NaN because `NaN < 1e-7` is false. Main caps dtMs at 100 today, so Infinity needs a future caller or a settings path. Cheap to close now.
6. `src/worm/worm.js:217-218` is the model pattern: finite check, positive check, clamp simDt to 0.0001..0.1. Spice matches at `src/game/spice.js:54-56`.

### Surf flag

7. `src/core/input.js:68-75` sets surf on right button down while pointer locked, clears on mouse up anywhere. Pointer lock loss clears surf at lines 50-58. Window blur clears surf at lines 109-113. The flag itself is sound.
8. `src/character/controller.js:120` copies input.surf into surfActive every update. `src/worm/worm.js:224` reads surfActive directly. Good chain, one weak link: worm visibility ignores surfActive after upload, covered below.

### Spine history and emergence

9. `src/worm/worm.js:221-223` validates controller position, facing, and speed. Lines 237-238 validate the head target. Lines 240-252 seed history with 40 points spaced 1.8 m, unshift past 0.45 m movement, cap history at 220 points, and reset on a jump past 400 m. Solid.
10. `src/worm/worm.js:188-197`: when terrain heightAt returns NaN for a station, the whole height block skips. Station y keeps the interpolated history height, near head height, at full radius, with zero emergence sink applied. The finite scan at lines 130-135 passes because y is finite. Result: a floating full width segment at head height while emerge sits near 0. This matches the overhead slab symptom.
11. `src/worm/worm.js:199-204`: duplicate history points give dirx and dirz of 0 after the floored divide. Row 1 right becomes the zero vector at line 209. The shader fallback in `src/shaders/lib/worm.wgsl:28` substitutes world X axis, so the cross section orientation snaps away from facing. Rare today because unshift spacing stays past 0.45 m. Still worth a facing fallback.
12. `src/worm/worm.js:228-230` eases emerge toward surfWant at rate 2.0 up and 2.6 down, resets NaN emerge to 0, clamps 0..1. Emergence wave at lines 194-196 sinks each station by rad + 2.4 until its turn. Math checks out: at emerge 1, eRaw reaches 1 for every station since 1.35 - 0.35 = 1.0 at the tail. At emerge 0, eRaw is 0 everywhere.
13. Release tail: emerge decays from 1 to the 0.015 visibility threshold in ln(1/0.015)/2.6, about 1.6 seconds. The worm stays visible through that whole sink after the player releases right click. Anthony order says visible only while holding. Current code violates the order for 1.6 s per release.

### Texture upload

14. `src/worm/worm.js:30-32` creates the spine texture from a zero filled Float32Array. Every station sits at the origin, right and up rows are zero, radius scale is 0. Shader clamps scale to 0.05 at `src/shaders/lib/worm.wgsl:31` and substitutes fallback axes at lines 28-29, so a render before first seed draws a collapsed tube at the origin. Mesh starts invisible at line 39. Shadow and prepass casters register at lines 47-49 and 82-93, and neither `src/render/shadows.js:153-163` nor `src/render/depthPass.js:111-115` checks isVisible in project code. Whether Babylon render lists honour isVisible needs one runtime check. Seed before texture creation removes the question.
15. `src/worm/worm.js:136-147` scans all 1536 floats before upload. On a bad value it reseeds and rescans. Two holes remain. First, reseed leaves _history untouched, so a poisoned history rewrites the bad value next frame and the worm loops reseed, upload underground seed, rewrite, forever, with no recovery and no warning after the first. Second, a successful reseed uploads the underground seed spine and sets visibility from emerge alone, so a visible flag rides on a spine the player never asked for.
16. `src/worm/worm.js:206-211` writes rows 0, 1, 2 each frame. Row 3 keeps seed zeros from lines 124-126. Fine today. The scan covers row 3 anyway.
17. `src/worm/worm.js:216` copies cameraPos into _camPos with no finite check. A NaN camera position reaches the fragment shader, where `normalize(uniforms.cameraPos - world)` at `src/shaders/worm.fragment.wgsl:45` returns NaN and the surface renders black. Same class at line 47 for an interpolated normal near zero, and line 76 for V + L near zero. Camera inside the worm surface gives V near zero length, which matches the black slab and camera clipping report.
18. `src/shaders/lib/worm.wgsl:13-16`: wormSafeAxis checks `l < 1e-7`. NaN length makes the check false, then `v / max(l, 1e-8)` returns NaN. WGSL clamp with NaN input at lines 21, 31, 33 has undefined results. CPU scan is the real defence. The shader check should still catch NaN with `!(l >= 1e-7)`.
19. `src/worm/worm.js:260-283` sync writes _time and _mouth as uniforms with no clamp. _mouth stays bounded through line 255-256. _time grows without bound, and sine arguments at lines 203 and 205 lose precision over long sessions. Wrap period 62.8318530718 s works exactly: sway rate 2.6 and bob rate 2.1 complete 26 and 21 full cycles in that span.

### Visibility flags

20. Fail open paths, each one leaves mesh.isVisible at its previous value: invalid dt at `src/worm/worm.js:217`, invalid controller at line 223, non-finite head at line 238, teleport reset at line 246, and _writeSpine returning false at line 257 when history holds fewer than 2 points. A worm visible on the previous frame stays visible with a stale spine through every one of these. FreezeTime plus right click release hits the line 217 path and holds the worm on screen indefinitely.
21. `src/worm/worm.js:145` sets visibility from emerge alone. Surf state plays no part. Combined with item 13, visibility today means emerge past 0.015, full stop.
22. `src/worm/worm.js:291-301` warmUp sets emerge 1, seeds, uploads, sets visible true through _upload, awaits pipeline readiness, then restores emerge 0 and hides. A rejected whenReady promise skips the restore. Boot fails in that case, so impact stays low. A try finally block closes it for free.
23. `src/worm/wormGeometry.js:96-99` sets alwaysSelectAsActiveMesh, freezeWorldMatrix, and doNotSyncBoundingInfo. Frustum culling never saves us. isVisible is the sole gate, which raises the stakes on items 20 and 21.
24. `src/worm/worm.js:285-290` reset clears history, emerge, seeded flag, and visibility. Spice restart calls it at `src/main.js:171`. Good. Reset leaves _wasSurf and _mouth stale. _wasSurf stale true after a restart during surf hold delays the fresh press history clear at line 226 by one release cycle. Minor, fix in the same pass.

## Exact proposed change

One commit, five files touched, values included.

### src/main.js lines 218-221

```js
let dtMs = now - prev;
prev = now;
if (!Number.isFinite(dtMs)) dtMs = 0;
dtMs = Math.min(Math.max(dtMs, 0), 100);
const dt = S.freezeTime ? 0 : dtMs / 1000;
```

### src/character/controller.js line 117 area

```js
this.surfActive = input.surf;
if (!Number.isFinite(dt) || dt <= 0) return;
const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);
```

Remove the later surfActive assignment at line 120. Surf flag stays live during freeze, motion stops, worm gate responds to release.

### src/core/camera.js

In update, first line: `dt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 30) : 0;`
Guard inputs: lean, speed01, surf01 each pass through `Number.isFinite(v) ? v : 0` before use.
expDamp at line 236: `if (!Number.isFinite(cur) || !Number.isFinite(dt)) return target;` plus target finite check returning cur.
springDamp line 250: `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 45) : 0;`

### src/character/cloth.js line 402

```js
if (!Number.isFinite(dt) || dt <= 0) return;
```

Line 409 becomes `this._t += Math.min(dt, 1 / 30);`

### src/worm/worm.js

1. Add a `_hide()` helper: `this.mesh.isVisible = false;` Call it on every early return: lines 217, 223, 238, 246, plus the _writeSpine false branch at line 257.
2. Line 145 visibility becomes strict surf gating:

```js
this.mesh.isVisible = this.controller.surfActive === true && this._emerge > 0.015;
```

Release hides the worm on the same frame. Emerge keeps decaying underground, so a quick re-press resumes the wave from its current value.
3. _upload bad value path: clear history, zero emerge, hide, skip upload, return false. Drop the reseed and upload sequence.

```js
if (bad >= 0) {
  this._history.length = 0;
  this._emerge = 0;
  this._seeded = false;
  this.mesh.isVisible = false;
  if (!this._warned) { console.warn("[worm] non-finite spine value at", bad); this._warned = true; }
  return false;
}
```

4. _writeSpine terrain check: return false when groundY fails the finite test, replacing the skip block at lines 188-197. The caller hides the worm that frame. One bad terrain sample costs one hidden frame, then history continues clean.
5. Direction fallback at lines 199-201: when dl before flooring falls under 0.001, use facing direction sin and cos from the controller. Right vector then matches facing.
6. Constructor: call seedSpine before RawTexture creation, or fill the array first with y = -50, row 1 w = 1, row 2 y = 1 for all 96 stations. Seed call is cleaner. Controller and terrain fields set at lines 28-29, seedSpine reads only those two plus _texData and _head, so move the _texData allocation and _head creation ahead of the seed call.
7. Line 216 camera copy guard: copy only when cameraPos x, y, z all pass Number.isFinite.
8. Line 219 time wrap: `this._time = (this._time + simDt) % 62.8318530718;`
9. warmUp wrap in try finally, restore emerge 0 and hide in finally.
10. reset also clears _wasSurf to false and _mouth to 0.

### src/shaders/lib/worm.wgsl line 15

```wgsl
if (!(l >= 1e-7)) { return fallback; }
```

### src/shaders/worm.fragment.wgsl lines 45, 47, 76

Safe normalize helper with fallback axes: V falls back to vec3f(0.0, 0.0, 1.0), N falls back to vec3f(0.0, 1.0, 0.0), H falls back to L. Length check uses `!(l >= 1e-6)` to catch NaN and zero together.

## Top risk

Strict surf gating hides the worm instantly on release, cutting the 1.6 s sink animation the emergence wave was tuned around. Re-press within that window resumes from partial emerge, so rapid clicking holds the worm half sunk and the head wave restarts mid body. Anthony order is explicit, so ship the strict gate. Watch re-press feel in the gate test and tune emerge decay rate 2.6 upward only if the half sunk state reads badly.

## Test

1. Spawn, touch nothing, wait 5 s. Worm absent from beauty, shadow, and prepass. Screenshot from spawn camera.
2. Hold right click. Worm emerges head first within about 0.5 s, head visible ahead, body top under rider feet.
3. Release right click. Worm gone on the release frame. Screenshot 100 ms after release shows sand only.
4. Hold right click, enable freezeTime, release right click. Worm hides during freeze. Character holds position during freeze.
5. Console injection: set character.position.x to NaN while surfing. Worm hides same frame, no black slab, console shows one warning. Restore position, press right click, worm re-emerges clean.
6. Console injection: call worm.update(NaN, rig.camera.position) and character.update(NaN, rig) once each. Next normal frame runs clean, lean and camera roll stay finite, surf still responds.
7. Teleport character 500 m while surfing. Worm hides for one frame, then re-emerges aligned to facing, no stretched spine across the map.
8. Sixty second surf run with turns. No flicker, no orientation snap, head stays ahead, camera stays outside the body at default distance 6.2 m and surf distance multiplier 1.38.
