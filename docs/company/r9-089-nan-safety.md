# R9-089 NaN safety audit: emergence math

## Verdict

CONDITIONAL FAIL. The worm spine upload path carries strong finite checks. Three holes remain around it, and each hole can freeze a visible worm on screen or poison the state feeding emergence:

1. A NaN or negative `dt` reaches the controller and camera before the worm guard runs. `Math.max(NaN, x)` returns NaN, so the controller clamp passes NaN straight into surf blend, position, lean and carve.
2. Every invalid-state early return in `Sandworm.update` leaves `mesh.isVisible` at its previous value. A worm visible at the moment state goes bad stays visible, including after right-click release during frozen time.
3. The WGSL safe-axis helper passes NaN through. `length(NaN)` compares false against `1e-7`, and `v / max(NaN, 1e-8)` stays NaN. CPU scan is the only barrier between a bad spine value and a black slab fragment.

Fix all three inside the single planned commit. Surf gating logic itself reads correct: emergence rises only while `surfActive` holds true, decays on release, and the mesh hides at `_emerge <= 0.015`.

## Evidence

### dt chain

- `src/main.js:218-221` caps `dtMs` at 100 ms from above and applies no lower bound and no finite check. `S.freezeTime` forces `dt = 0`. A clock hiccup giving a negative or NaN delta flows downstream raw.
- `src/character/controller.js:117` computes `h = Math.min(Math.max(dt, 1/240), 1/30)`. With `dt = NaN`, `h` is NaN. Line 123 eases `this.surf` with NaN, lines 132-133 integrate position with NaN, line 138 eases `position.y` toward `groundY` with NaN, lines 144-145 divide acceleration by NaN. The comment at lines 115-116 covers `dt = 0` only.
- `src/character/controller.js:135-138` trusts `terrain.heightAt`. A NaN ground height poisons `position.y` through `expDamp` even with a clean `dt`. `src/terrain/heightfield.js:169-196` returns 0 before bake and otherwise sums heightfield samples, so a NaN sample in the bake reaches the controller unchecked.
- `src/core/camera.js:110-152` uses raw `dt` in `expDamp` calls (lines 122, 144, 148, 197), trauma decay (line 151) and `shakeTime` (line 152). `springDamp` at line 250 clamps with `Math.min(dt, 1/45)`, which preserves NaN. One NaN frame makes distance, fov, roll, pivot and trauma NaN permanently, since each value feeds its own next frame.
- `src/worm/worm.js:217-218` guards correctly: non-finite or non-positive `dt` returns early, and `simDt` clamps to `[0.0001, 0.1]`. The worm runs at `src/main.js:264`, after controller (line 231) and camera (line 241), so its guard arrives too late to protect its inputs.
- `src/character/cloth.js:402` guards with `if (!(dt > 0)) return;`, which catches NaN, zero and negatives. Cloth is the model pattern. Scarf rigidity has a separate cause; cloth NaN handling reads clean.
- `src/game/spice.js:61-63` guards `dt` and position finite before use. Clean.

### Surf flag

- `src/core/input.js:68-75` sets `input.surf` true on right-button press only while pointer locked, and clears it on release regardless of lock. Lines 50-57 clear it on pointer-lock loss, lines 109-113 clear it on window blur. The flag is a strict boolean from every path.
- `src/character/controller.js:120` copies `input.surf` into `surfActive` every update, before any math. Release registers even during frozen time, provided update runs.
- `src/worm/worm.js:224-230` derives `surfWant` as 1 or 0 from the boolean, eases `_emerge` at rate 2.0 rising and 2.6 falling, resets a non-finite `_emerge` to 0, then clamps to `[0, 1]`. Sound.
- `src/worm/worm.js:226` clears spine history on a fresh press, so a re-press realigns the body to current facing. Sound.
- `src/worm/worm.js:231-235` hides the mesh once `_emerge <= 0.015` with surf released. Emergence tail lasts about 1.6 s after release at rate 2.6. Anthony order says worm appears only while holding right-click; the decay tail keeps a sinking worm visible briefly after release. That matches an emergence read, and the commit owner should confirm the tail stays.

### Spine history

- `src/worm/worm.js:237-238` validates head target finite before history insertion. `_headTarget` at lines 148-155 falls back to `ch.position.y` when terrain height is non-finite.
- `src/worm/worm.js:240-252` seeds 40 history points spaced 1.8 m on first use, unshifts a new point after 0.45 m of head travel, caps history at 220 points, and clears plus reseeds after a 400 m jump.
- `src/worm/worm.js:161-205` resamples history by arc length. Segment length floors at `1e-6` (line 173), interpolation factor clamps to `[0, 1]` (line 174), extension direction floors at `1e-6` (line 182), sway direction floors at `1e-6` (line 200). Duplicate history points stay safe.
- `src/worm/worm.js:188-197` recomputes centre height from terrain and applies the emergence sink `(1 - e) * (rad + 2.4)`. A non-finite `groundY` keeps the interpolated history height, which passed the finite check at insertion. Sound.
- Hole: the 400 m jump path at line 246 calls `seedSpine()` and returns, leaving the previous GPU texture live for one frame with the mesh still visible at the old location. `seedSpine` writes CPU data only; upload happens in `_upload`.
- Hole: `_mouth` at line 256 eases toward a finite target with a finite step, so a NaN `_mouth` persists forever. `_writeSpine` writes it into row 2 w at line 211 every frame. `_upload` detects the NaN, reseeds with row 2 w = 0, uploads, and shows the mesh; the next frame writes NaN again. Result: a reseed every frame, spine snapping to the seed pose, worm visible throughout. `_time` has the same shape through sway at lines 203-205.
- `seedSpine` at lines 95-128 guards facing, position x/z and terrain height with finite fallbacks. It reads `ch.position.x` directly, so a missing `position` object throws. Controller construction guarantees the object, so risk stays theoretical.

### Texture upload

- `src/worm/worm.js:30-34` creates a 96x4 float texture from a zero-filled array. Row 1 right and row 2 up start as zero vectors. The shader safe-axis fallback covers zero axes, and every centre sits at origin, so an early draw renders a collapsed tube at origin. Constructor sets `isVisible = false` at line 39, and `warmUp` seeds plus uploads before compile at lines 291-300.
- `src/worm/worm.js:130-147` scans all 1536 floats before upload, reseeds once on a bad value, rescans, and hides the mesh when the reseed still fails. Strong pattern. Cost is trivial at 1536 floats.
- Hole: the scan checks finite only, with no range bound. A finite value of 1e30 passes and places stations far outside the 620 m play radius (`src/terrain/heightfield.js:32`). Head target and history accept any finite magnitude.
- `src/worm/worm.js:144-145` uploads, then sets visibility from `_emerge > 0.015`. Upload order is correct: fresh data lands before the mesh shows.

### Visibility flags

- One flag gates all three passes. Beauty uses `mesh.isVisible`; shadow casters register the same mesh at `src/worm/worm.js:47-49`, prepass at lines 82-94. Babylon `ObjectRenderer` skips invisible meshes in render lists (`node_modules/@babylonjs/core/Rendering/objectRenderer.js:584`), so shadow and prepass follow the beauty flag.
- Hole: early returns at `src/worm/worm.js:217` (bad dt), 223 (bad controller), 238 (bad head) and 246 (teleport) call `sync()` and leave `isVisible` untouched. Frozen time plus right-click release hits line 217 every frame: `dt = 0`, worm stays visible at full emergence indefinitely, breaking the surf-only rule. A NaN controller state while surfing freezes the last spine on screen the same way.
- Hole: `_writeSpine` returning false at line 257 (history under 2 points) skips upload and leaves visibility untouched. Reachable only through external history tampering today, since seeding inserts 40 points. Cheap to close alongside the other returns.
- `warmUp` at lines 291-300 sets `_emerge = 1`, uploads a seeded underground spine, compiles, then resets `_emerge = 0` and hides. A throw from `whenReady` skips the reset and leaves emergence at 1; the first live frames then decay it over about 1.6 s with the seeded spine sunk underground. Wrap in try/finally for exactness.
- `reset()` at lines 285-290 clears history, emergence, seeded flag and visibility. `_wasSurf`, `_time` and `_mouth` keep prior values. A restart while right-click held rebuilds history from empty, so behaviour stays correct.

### Shader side

- `src/shaders/lib/worm.wgsl:13-17` `wormSafeAxis` returns the fallback for near-zero length. NaN length fails the `< 1e-7` comparison and NaN propagates. Infinity length gives `v / Infinity`, a zero vector, which then feeds cross products as zero. CPU scan blocks both today; shader hardening closes the last gap.
- `src/shaders/lib/worm.wgsl:20-24` clamps `spineT` and column index. `wormCount` comes from a constant 96 at `src/worm/worm.js:263`. Sound.
- `src/shaders/worm.fragment.wgsl:45-48` normalizes view and normal vectors. A NaN world position makes every dot product NaN, comparisons read false, and colour goes NaN, which displays as black. That matches the flat black slab symptom whenever a bad spine reaches the GPU while visible.
- `sync()` at `src/worm/worm.js:260-284` uploads `_camPos`, `_time` and `_mouth` unchecked. `_camPos` copies `cameraPos` at line 216 with no finite check. A NaN camera position blacks the fragment even with a clean spine.

## Exact proposed change

One commit, five small edits. Values given exactly.

1. `src/main.js` lines 218-221, sanitize dt at the source:
   `let dtMs = now - prev; if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0; if (dtMs > 100) dtMs = 100;`
2. `src/character/controller.js` line 117, NaN-proof the step, and guard ground height at line 135:
   `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 1/240), 1/30) : 1/240;`
   `const gy = this.terrain.heightAt(this.position.x, this.position.z); if (Number.isFinite(gy)) this.groundY = gy;`
3. `src/core/camera.js` line 110, add a local step and use it in place of raw `dt` at lines 122, 139, 144, 148, 151, 152 and 197:
   `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1/30) : 0;`
   `expDamp` with `h = 0` returns current value, so frozen time holds the rig still.
4. `src/worm/worm.js`, fail closed on visibility and scalars:
   - Line 216: copy `cameraPos` only when all three components pass `Number.isFinite`.
   - Line 217: replace the bare return with hide-on-release: `if (!Number.isFinite(dt) || dt <= 0) { if (!this.controller || !this.controller.surfActive) { this._emerge = 0; this.mesh.isVisible = false; } this.sync(); return; }`
   - Lines 223 and 238: set `this._emerge = 0; this.mesh.isVisible = false;` before `sync()` and return.
   - Line 246 teleport path: call `this._upload()` after `seedSpine()` so the seeded underground spine replaces the stale GPU texture the same frame.
   - Line 257: `if (this._writeSpine()) this._upload(); else this.mesh.isVisible = false;`
   - Before line 219: `if (!Number.isFinite(this._time)) this._time = 0; if (!Number.isFinite(this._mouth)) this._mouth = 0.25;` This breaks the reseed-every-frame loop at its root.
   - `_scanFinite` range bound: treat row 0 values with `Math.abs(v) > 2000` as bad. Play radius is 620 m, worm length 63 m, head offset 13 m; 2000 leaves generous headroom and catches runaway magnitudes.
   - `warmUp`: wrap lines 292-300 body in try/finally with `_emerge = 0` and `mesh.isVisible = false` in the finally block.
5. `src/shaders/lib/worm.wgsl` line 13-17, NaN-proof the axis helper:
   `fn wormSafeAxis(v: vec3f, fallback: vec3f) -> vec3f { let l2 = dot(v, v); if (!(l2 > 1e-14) || l2 > 1e12) { return fallback; } return v / sqrt(l2); }`
   The negated comparison catches NaN, since every NaN comparison reads false.

## Top risk

Visibility fail-open on invalid state. The surf-only rule depends on `update` reaching line 231 or `_upload` reaching line 145. Frozen time, a NaN controller, or a NaN head each bypass both lines and pin the last visible spine on screen with no right-click held. That single hole reproduces the gate failure class on its own. Edit 4 closes every path with hide-first returns.

Secondary risk: dt NaN poisoning controller and camera permanently. One bad frame ruins the session, since surf, position, lean, distance, fov and roll each feed themselves. Edits 1-3 stop NaN at the source and at each consumer.

## Test

Headless checks first, then one visual pass with player POV screenshots:

1. Unit style, node: instantiate controller logic paths with `dt` values `[NaN, -1, 0, Infinity, 1/60]` and assert `surf`, `position`, `lean`, `carve` stay finite after 120 steps each.
2. Worm state machine with stub controller and terrain: drive `update(NaN)`, `update(0)` with `surfActive = false`, NaN position, NaN facing, and a 500 m teleport while visible. Assert `mesh.isVisible === false` after each invalid frame, and assert the teleport frame uploads the seeded spine.
3. Poison `_mouth = NaN` and `_time = NaN`, run 10 surf frames, assert `_texData` passes `_scanFinite`, `_mouth` returns finite, and `seedSpine` runs zero extra times after the first recovery frame.
4. Inject `1e30` into history head x, assert upload rejects through the 2000 m range bound and the mesh hides.
5. Visual gate: spawn with no input, screenshot confirms no worm and no slab. Hold right-click, screenshot confirms head ahead at 13 m with mouth visible and body trailing under rider feet. Release, screenshot at 2 s confirms worm gone. Toggle freeze time while visible, release right-click, screenshot confirms worm hides. Camera stays outside the tube and scarf in every frame.
