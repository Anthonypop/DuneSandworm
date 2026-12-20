# R9-086 NaN safety audit: emergence math

## Verdict

FAIL, fixable in one commit. The worm file carries real guards, and the holes sit around them. A single NaN dt poisons the controller and camera permanently, a NaN history entry loops forever through the texture reseed path, and every invalid-state early return in `Sandworm.update` leaves `mesh.isVisible` at its previous value. A visible worm plus one poisoned frame equals a frozen slab that surf release can never dismiss, because release processing sits after the validity returns. Spawn state in code starts hidden (`src/worm/worm.js:39`), so an overhead slab at spawn points at the warm-up visibility window, a stale uploaded texture, or a render-target pass ignoring the flag. Runtime confirmation is still required to pick among those three.

## Evidence

### dt chain

- `src/main.js:218-221`: `dtMs` gets an upper cap of 100 ms and `freezeTime` forces 0. No lower clamp and no finite check exist. A NaN `dtMs` passes straight through, since `NaN > 100` is false.
- `src/character/controller.js:117`: `h = Math.min(Math.max(dt, 1/240), 1/30)`. With dt NaN, `Math.max` and `Math.min` both return NaN, so h is NaN despite the guard comment at lines 115-116. NaN then flows into surf blend (line 123), velocity, position, facing, acceleration division (lines 145-146), lean and carve. Recovery never happens because every later frame integrates NaN state. `dt = 0` under freeze still steps at h = 1/240, so the character creeps while time is frozen.
- `src/core/camera.js:110-152`: no dt guard at all. `expDamp` (line 236-238), `springDamp` (line 246-256, `Math.min(dt, 1/45)` keeps NaN), trauma decay (line 151) and `shakeTime` (line 152) all absorb NaN. Camera position goes NaN, and `src/worm/worm.js:216` copies it into `_camPos` before any check, then `sync()` uploads it as `cameraPos` (line 262). The fragment shader normalizes `cameraPos - world` at `src/shaders/worm.fragment.wgsl:44`, producing NaN colour, which reads as flat black.
- `src/character/cloth.js:402` shows the correct pattern already in the codebase: `if (!(dt > 0)) return;` catches NaN, zero and negative in one test. Cloth still has two gaps: `this._t += dt` at line 409 is uncapped while the solver step caps at 1/30, and NaN character velocity enters the wind at lines 417-419 and propagates through `solveLink` (lines 595-613) with no finite scan or reset for the scarf.
- `src/game/spice.js:54-56` already guards dt and position correctly. It needs no change.

### Surf flag

- `src/core/input.js:62-67` sets surf on right mouse down only while pointer locked, and lines 46-52 plus 113-117 clear it on pointer-lock loss and window blur. This part is sound.
- `src/character/controller.js:120` copies `input.surf` into `surfActive` every frame, including NaN-dt frames, so the flag itself stays truthful. The worm simply never reads it on invalid frames, per the early returns below.

### Spine history

- `src/worm/worm.js:226` clears history on a fresh surf press, and lines 240-242 seed 40 points at 1.8 m spacing, 70.2 m total against a 63 m body. Sound design.
- Line 246: teleport reset tests `dist2 > 400*400`. NaN `dist2` makes the test false, and line 247 `dist2 > 0.45*0.45` is also false, so execution falls into the else branch and overwrites only `hist[0]`. Older NaN entries survive until 220 newer points push them out.
- `_writeSpine` lines 163-176: one NaN history entry makes cumulative lengths NaN, the segment walk stalls, `lt` becomes NaN through `Math.min`/`Math.max`, and stations from that segment onward write NaN into the texture.
- `_upload` lines 136-146 scans all 1536 floats, reseeds once on a bad value, then uploads the seed pose and sets visibility from `_emerge`. History stays poisoned, so the next frame repeats the cycle: bad write, reseed, visible seed pose 20 m ahead and 7 m to the side (lines 103-104). The guard converts a NaN into a teleporting visible worm instead of a hidden one.
- `_writeSpine` lines 188-197: terrain height and the emergence sink apply only inside `if (Number.isFinite(groundY))`. A NaN height leaves the station at interpolated history height, and the seeded history carries one flat `hy` for all 40 points (line 242). Result: a flat body at head height across a slope, fully emerged regardless of `_emerge`. This matches the overhead slab symptom directly.
- `_mouth` at line 256 has no finite repair, unlike `_emerge` at line 229. A NaN mouth uploads as the `wormMouth` uniform in `sync()` and poisons mouth-interior colour at `worm.fragment.wgsl:88-89`.

### Texture upload

- `src/worm/worm.js:33-36`: the data texture starts as all zeros and nothing seeds it in the constructor. Every station sits at the origin with zero right and up axes until the first `seedSpine` plus `_upload`. The shader fallbacks in `src/shaders/lib/worm.wgsl:13-17` and the scale clamp at line 31 shrink this to a tiny lump at the origin. Beauty pass protection rests entirely on `isVisible = false`.
- Row 3 of the texture gets written only by `seedSpine` (lines 124-126). `_writeSpine` writes rows 0-2 only. Row 3 stays zero forever, which is safe today and fragile if a future feature reads it.
- `wormSafeAxis` in `src/shaders/lib/worm.wgsl:13-17`: `length` of a NaN vector is NaN, `NaN < 1e-7` is false, and the division returns NaN. The fallback never fires for NaN input. `clamp` on NaN at lines 21 and 31 has undefined propagation in WGSL. CPU-side gating has to be the primary defence, with a shader check as backstop.

### Visibility flags

- One flag governs everything: `mesh.isVisible`, set at `worm.js:39, 140, 145, 232, 289, 300`. Shadow cascades (`src/render/shadows.js:153-162`) and the depth prepass (`src/render/depthPass.js:111-116`) hold the same mesh in their render lists with no separate flag. Whether those passes honour `isVisible` needs a runtime check; the code assumes they do.
- `src/worm/wormGeometry.js:96-99`: `alwaysSelectAsActiveMesh = true`, frozen world matrix, `doNotSyncBoundingInfo = true`. Frustum culling never saves a bad frame. Visibility is the only gate.
- Early returns that freeze the flag: invalid dt (line 217), invalid controller (line 222), invalid head target (line 238), teleport reset (line 246, which also reseeds CPU data with no upload, leaving the old texture on GPU). Each one skips emerge decay and the surf-release hide at lines 231-235.
- `warmUp` lines 291-301 sets `_emerge = 1`, uploads a visible worm, awaits pipeline compiles, then hides. A rejected await leaves the worm visible at spawn with the seed pose. `src/main.js:204-208` renders three real frames after warm-up, so any leak shows immediately.
- Release timing: `_upload` line 145 keeps the worm visible while `_emerge > 0.015`, and decay rate 2.6 at line 225 needs about 1.61 s to fall from 1 to 0.015. Anthony order says the worm appears only while holding right-click, so 1.61 s of visible sinking after release breaks the order as written.

## Exact proposed change

One commit, five files, values included.

1. `src/main.js:218-221`: sanitize once at the source.
   `const rawDt = S.freezeTime ? 0 : dtMs / 1000;`
   `const dt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0), 0.1) : 0;`
2. `src/character/controller.js:115-120`: after copying `surfActive`, add `if (!(dt > 0)) { this.footfall = false; return; }` and keep `h` clamped to `[1/240, 1/30]`. Freeze then truly freezes. `src/core/camera.js` update entry: `dt = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1/30) : 0;` plus finite checks on `input.lookX` and `input.lookY` before lines 111-112. `src/character/cloth.js:409`: `this._t += Math.min(dt, 1/30);` and wind velocity terms use `Number.isFinite(ch.velocity.x) ? ch.velocity.x : 0`, same for z.
3. `src/worm/worm.js` update entry: validate `cameraPos` xyz finite before copying. On invalid dt, invalid controller, or invalid head target: `this.mesh.isVisible = false; this._emerge = 0; this._history.length = 0;` then sync and return. Repair `_mouth` and `_time` with the same finite pattern `_emerge` already uses at line 229, resetting to 0.
4. `src/worm/worm.js` history and upload: before `_writeSpine`, scan history entries for finite xyz; on any bad entry clear history, hide, return. Change line 246 test to `if (!Number.isFinite(dist2) || dist2 > 400*400)` with hide plus upload of the seed while hidden. In `_upload`, after a reseed triggered by a bad scan, force `this.mesh.isVisible = false` and clear history, so the seed pose never displays; visibility returns on the next clean `_writeSpine`. In `_writeSpine`, hoist the height math out of the finite branch: `const gy = Number.isFinite(groundY) ? groundY : this.controller.position.y;` then always compute `y = gy + topAbove - rad - (1 - e) * (rad + 2.4)`. Seed the spine in the constructor after mesh creation and upload with `_emerge = 0`, so the zero texture never reaches any pass.
5. Visibility per Anthony order: `_upload` line 145 becomes `this.mesh.isVisible = this.controller.surfActive && this._emerge > 0.015;` and the hide branch at line 231 triggers on `!ch.surfActive` alone, so release hides within one frame. Wrap `warmUp` body in try/finally with `_emerge = 0` and `isVisible = false` in the finally block. Shader backstop in `src/shaders/lib/worm.wgsl`: `wormSafeAxis` test becomes `if (!(l >= 1e-7)) { return fallback; }`, and `wormSkinPoint` returns `vec3f(0.0, -1000.0, 0.0)` when `any(centre != centre)`.

## Top risk

Strict hide-on-release removes the sinking animation and the worm pops out of existence mid-frame, which may read as a bug during play. Mitigation if Anthony wants the sink kept: threshold `_emerge > 0.35` gives about 0.40 s of visible sink after release, a deliberate exception to the order that needs his explicit approval. Secondary risk: hiding on every invalid frame can mask a real terrain height bug by making the worm flicker instead of showing wrong geometry. The existing one-time console warning at line 141 should also fire on the history-scan path so the mask stays visible in logs.

## Test

- Node harness with stub terrain and controller: feed dt values NaN, 0, -1, 10; controller position NaN; `heightAt` returning NaN; a NaN entry injected into history; camera position NaN. Assert after each case: `mesh.isVisible === false`, every `_texData` value finite, `_emerge` and `_mouth` finite, history empty or fully finite, and a following clean surf frame produces a visible finite spine.
- Browser gate: spawn, hold nothing for 5 s, screenshot shows no worm and no shadow. Hold right-click, worm emerges head first. Release, worm gone within one frame, shadow and prepass gone with it, which also settles whether the render-target passes honour `isVisible`. Toggle freezeTime during surf and confirm the character and worm hold still. Force a 500 ms tab hitch during surf and confirm no slab, no teleport, no black frame.
