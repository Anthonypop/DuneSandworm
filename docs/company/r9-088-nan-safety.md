# R9-088 NaN safety audit: emergence math

## Verdict

Worm-side guards are strong: dt, emerge, spine texture, and head target all
validate finiteness before upload. The holes sit around the worm. Controller
and camera dt clamps pass NaN straight through, early-return paths in
`Sandworm.update` leave `isVisible` stale, and shader axis guards fail open
on NaN input. One NaN dt poisons surf, lean, camera pivot, and FOV for the
rest of the session, and the worm then renders from a NaN camera position as
a flat black slab. Fix order: sanitize dt once in main, self-heal controller
and camera state, gate visibility on every exit path, harden shader guards.

## Evidence

### dt chain

- `src/main.js:218-221`: `dtMs` clamps only the top end (`> 100`). Negative
  values pass. `S.freezeTime` yields dt 0. No finiteness check.
- `src/character/controller.js:115-117`: `h = Math.min(Math.max(dt, 1/240),
  1/30)`. With dt NaN, `Math.max` and `Math.min` both return NaN, so h is
  NaN. The comment at line 115 covers dt 0 only. NaN h flows into surf
  (line 123), position integration (lines 132-138), acceleration division,
  lean (line 152), and carve (line 153). `expDamp(NaN, ...)` stays NaN on
  every later frame, so surf, lean, and carve never recover.
- `src/core/camera.js:110-152`: `update` uses raw dt in `expDamp` calls for
  distance, FOV, roll, ground lift, plus trauma and shakeTime. NaN dt makes
  distance, fov, roll, and pivot velocity NaN permanently. `springDamp`
  (camera.js:246-260) clamps with `Math.min(dt, 1/45)`, which also passes
  NaN. Negative dt amplifies every expDamp toward overshoot.
- `src/worm/worm.js:217-218`: the one correct guard. Non-finite or
  non-positive dt returns early, and simDt clamps to 0.0001..0.1. Emerge
  self-heals at worm.js:229-230. Controller and camera lack this pattern.

### Surf flag

- `src/core/input.js:21,55,70,74,111`: surf is a plain boolean. Pointer lock
  loss and window blur clear it. Mouseup clears it unconditionally. This
  part is sound.
- `src/character/controller.js:120`: `surfActive = input.surf` copies the
  boolean each frame. Worm reads `ch.surfActive` at worm.js:224. The flag
  itself carries no NaN risk. The eased `ch.surf` value does, per the dt
  chain above, and camera.js:171,191 clamp surf01 with Math.min/Math.max,
  which pass NaN into camera distance and ground clearance.

### Spine history

- worm.js:221-223 validates position, facing, and speed before use.
  worm.js:237-238 validates the head target. History entries therefore
  start finite. Initial seeding (worm.js:240-242) lays 40 points at 1.8 m
  spacing, 72 m of path for a 63 m body. Good.
- worm.js:246: a jump over 400 m clears history, reseeds, syncs, and
  returns. Visibility keeps its previous value for that frame, with the old
  texture still bound.
- worm.js:247-252: new points unshift only past 0.45 m of travel, otherwise
  hist[0] overwrites in place. hist[0] can converge onto hist[1]. Then
  `_writeSpine` direction at worm.js:199-201 divides by
  `Math.max(length, 1e-6)`: a near-zero direction normalizes jitter into a
  random right vector, and an exactly zero direction uploads right = (0,0,0)
  in row 1. The shader fallback covers the zero case (see below).
- worm.js:166-184: cumulative lengths, segment length floor 1e-6, lt clamped
  0..1, extension direction floored at 1e-6. If total length is 0 (all
  history points identical), every station lands on one point and the body
  collapses to a slab at that point. No total-length floor exists.
- worm.js:188-197: NaN ground height keeps the history-interpolated y.
  Safe. seedSpine fallbacks at worm.js:98-114 cover NaN facing, position,
  and terrain height. Safe.

### Texture upload

- worm.js:130-147: `_scanFinite` walks all 1536 floats, reseeds once on a
  bad value, hides the mesh and warns once if still bad, and uploads only
  clean data. This is the main barrier and it works.
- `_writeSpine` writes rows 0-2 only (worm.js:206-211). Row 3 keeps seed
  zeros. Update seeds before writing when `_seeded` is false (worm.js:236),
  and warmUp seeds too (worm.js:293), so row 3 always holds finite zeros in
  practice. Writing row 3 in `_writeSpine` removes the dependency on seed
  order.
- worm.js:145: `_upload` sets `isVisible = _emerge > 0.015` with no surf
  check. During release decay (rate 2.6, worm.js:225) the worm stays
  visible for roughly 1.6 s after RMB release while it sinks. Anthony order
  says the worm appears only while holding RMB, so this decay window needs
  an explicit decision in the commit.

### Visibility flags

- Correct sites: constructor false (worm.js:39), low-emerge plus no-surf
  false (worm.js:231-235), reset false (worm.js:289), warmUp ends false
  after compiling at emerge 1 (worm.js:292-300). Babylon scene evaluation
  checks `mesh.isVisible` for active meshes, and the shadow cascades
  (src/render/shadows.js:153-162) and depth prepass
  (src/render/depthPass.js:111-115) draw through render lists evaluated the
  same way, so one flag covers beauty, shadow, and prepass. Verify in the
  browser test below, since a stale shadow or prepass silhouette would
  survive a hidden beauty pass.
- Stale sites: early returns at worm.js:217 (bad dt, includes freezeTime
  dt 0), 223 (invalid controller), 238 (invalid head target), and 246
  (teleport) call `sync()` and leave `isVisible` untouched. With freezeTime
  on and RMB released, the worm hangs visible indefinitely. `_writeSpine`
  returning false at worm.js:257 also skips the visibility write.
- `reset()` (worm.js:285-290) clears history, emerge, seeded, and
  visibility. `_wasSurf` and `_mouth` keep old values. Impact is minor:
  history repopulates from empty on the next surf frame.

### Shader side

- `src/shaders/lib/worm.wgsl:13-17`: `wormSafeAxis` returns the fallback
  when length is under 1e-7. NaN length fails that comparison, then
  `v / max(NaN, 1e-8)` yields NaN. The guard fails open on exactly the input
  it exists for. CPU scan keeps NaN out today; the shader guard should
  still hold on its own.
- `src/shaders/worm.fragment.wgsl:45,47`: `normalize(cameraPos - world)` and
  `normalize(vNormal)` with no length floor. Camera inside the worm centre
  gives a zero view vector, normalize yields NaN, color goes NaN, alpha
  stays 1.0 (line 99). That renders black. This matches the gate symptom of
  a flat black slab with the camera clipping inside.
- worm.js:216 copies cameraPos unchecked, and `sync()` (worm.js:260-284)
  uploads sky, shadow, and settings uniforms unchecked. A NaN camera
  position reaches the fragment shader in one frame.

### Geometry

- `src/worm/wormGeometry.js`: all constants finite, radiusAt floors its
  divisor at 1e-6 (line 18). No NaN source here.

## Exact proposed change

One commit, five small edits:

1. `src/main.js:218-221` sanitize dt at the source:
   `if (!(dtMs >= 0)) dtMs = 0; if (dtMs > 100) dtMs = 100;`
   The `>= 0` form catches NaN and negatives in one test.
2. `src/character/controller.js:117`:
   `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 1/240), 1/30) : 1/240;`
   Plus self-heal after the surf ease at line 123:
   `if (!Number.isFinite(this.surf)) this.surf = 0;` and the same reset for
   lean and carve after their expDamp lines.
3. `src/core/camera.js:110` first line of update:
   `if (!Number.isFinite(dt) || dt < 0) dt = 0;`
   And in `expDamp` (camera.js:236-238):
   `if (!Number.isFinite(cur)) return target;`
4. `src/worm/worm.js` visibility on every path: add
   `_applyVisibility() { this.mesh.isVisible = this.controller.surfActive && this._emerge > 0.015; }`
   Call it in `_upload` (replacing line 145) and before each early return at
   lines 217, 223, 238, 246, and after line 257. This makes RMB release
   hide the worm the same frame. Tradeoff: the sink-away decay visual goes
   away. If Anthony wants the sink, gate on `_emerge > 0.015` alone in the
   helper and keep the every-path calls; the stale-flag fix stands either
   way. Also guard camera copy at line 216:
   `if (cameraPos && Number.isFinite(cameraPos.x + cameraPos.y + cameraPos.z))`.
   Add row 3 zero writes in `_writeSpine`, a total-length floor
   (`if (total < 0.45) return false;` after worm.js:166, with history
   rebuild on the next frame), and `_wasSurf = false; this._mouth = 0;` in
   `reset()`.
5. Shader guards: `src/shaders/lib/worm.wgsl:15` becomes
   `if (!(l > 1e-7)) { return fallback; }` which catches NaN length.
   `src/shaders/worm.fragment.wgsl:45,47` use a floored normalize:
   `let V = (uniforms.cameraPos - world) / max(length(uniforms.cameraPos - world), 1e-5);`
   and the same form for N with fallback up when length is near zero.

## Top risk

Visibility gating on surfActive removes the emergence sink animation and
could pop the worm out mid-ride if RMB input flickers, for example pointer
lock loss during a turn (input.js:52-57 clears surf). Mitigation if pops
show in testing: hide after emerge decays under 0.015 while still applying
visibility on every early-return path, accepting the roughly 1.6 s sink
window after release.

## Test

1. Spawn, no RMB: worm absent in beauty pass, no worm shadow on sand, no
   worm silhouette in prepass-driven effects. Screenshot from spawn view.
2. Hold RMB: head rises ahead of the rider within about 0.5 s, body follows,
   camera stays outside the body. Release RMB: worm gone the same frame
   (strict gate) or sunk within 1.6 s (decay variant).
3. Console injection: set freezeTime on, hold then release RMB, confirm the
   worm hides. Call `worm.update(NaN, rig.camera.position)`,
   `character.update(NaN, rig)`, and `rig.update(NaN, ...)` once each, then
   play 5 s and confirm surf, lean, FOV, and camera all behave normally.
4. Teleport the character 500 m mid-surf: worm reseeds at the new facing
   with no one-frame slab at the old site.
5. Stand still holding RMB for 10 s: spine stays put, right vectors stay
   stable, no jitter or collapse.
