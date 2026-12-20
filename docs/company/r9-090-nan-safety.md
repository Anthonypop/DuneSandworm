# r9-090 NaN safety audit: emergence math

## Verdict

The spine upload guard is strong. The emergence gate leaks at its edges.
Worm-internal dt handling is safe. Controller dt, camera dt, one reversed
WGSL smoothstep, degenerate spine history, and sticky visibility on early
returns carry the real risk. The spawn slab fits sticky visibility plus a
seeded or zero spine reaching beauty, shadow, and prepass passes while the
surf button sits released. Fix visibility as a single computed flag, guard
dt at controller and camera entry, and repair the smoothstep. One commit.

## Evidence

### dt

- Safe: `src/worm/worm.js:217-218` rejects non-finite and non-positive dt,
  then clamps simDt to 0.0001..0.1. `_time` and `_emerge` stay finite
  (`worm.js:219,228-230`), `_mouth` reads a clamped speed01 (`worm.js:255-256`).
- Safe: `src/character/cloth.js:402` returns on `!(dt > 0)`, catching NaN.
  Side effect: dt 0 frames freeze the scarf rigid while the controller
  still steps, see below.
- Safe: `src/game/spice.js:54` returns on non-finite or non-positive dt.
- Hole: `src/character/controller.js:117` computes
  `Math.min(Math.max(dt, 1/240), 1/30)`. NaN dt passes straight through
  both clamps, so h is NaN. Surf blend, position, speed, lean, and carve
  all poison in one frame (`controller.js:123,132-153`). The comment at
  `controller.js:115-116` covers dt 0 only. dt 0 still steps at h = 1/240,
  so freezeTime frames move the character while cloth and worm freeze.
- Hole: `src/core/camera.js:110-152` uses raw dt everywhere. NaN dt makes
  distance, fov, roll, trauma, and the pivot spring NaN
  (`camera.js:122,139,144,148,151,236-257`). NaN lean or speed01 does the
  same through `camera.js:130,143,147`. NaN look or zoom input enters at
  `camera.js:112-120` from `src/core/input.js:60-84` with zero checks.
- Main loop caps dtMs at 100 ms (`src/main.js:218-221`) and freezeTime
  yields dt 0. Negative and NaN dt have no source there today. The guards
  below protect every other caller and future timing change.

### Surf flag

- `src/core/input.js:68-75` sets surf on RMB down under pointer lock and
  clears it on RMB up anywhere. Pointer lock loss and window blur also
  clear it (`input.js:50-58,109-113`). This part is sound.
- `src/character/controller.js:120` copies input.surf into surfActive
  every update. `src/worm/worm.js:224-227` reads surfActive, clears spine
  history on a fresh press, and eases `_emerge` toward 1 or 0 at rates
  2.0 up and 2.6 down (`worm.js:225-228`).
- Leak: release keeps the mesh visible until `_emerge` decays to 0.015
  (`worm.js:145,231`). From 1.0 at rate 2.6 that takes about 1.6 s of
  sinking worm after release. Anthony order says the worm appears only
  while holding RMB. Current code breaks that order for 1.6 s per release.

### Spine history

- Sound: history points enter only from a finite-checked head target
  (`worm.js:237-242,247-252`), spacing gate 0.45 m, cap 220 points,
  teleport over 400 m reseeds (`worm.js:246`). Segment lengths floor at
  1e-6 and the interpolation factor clamps to 0..1 (`worm.js:173-174`).
  Terrain height NaN skips the height override and keeps interpolated y
  (`worm.js:188-197`). Seed spine guards facing, position, and height
  (`worm.js:97-114`).
- Hole: degenerate history. If every history point coincides, total length
  is 0, every station collapses onto one centre (`worm.js:166-184`), and
  the right vector becomes (0,0,0) (`worm.js:199-202,209`). The shader
  fallback axis rescues orientation (`src/shaders/lib/worm.wgsl:13-17,28`),
  and the tube still renders as a flat disc slab at that centre. Reachable
  paths: head target mutating onto hist[1] during a reversal
  (`worm.js:250-252`), or a fresh press at zero speed with facing flips.
- Hole: `_writeSpine` writes rows 0 to 2 only (`worm.js:206-211`). Row 3
  relies on seedSpine zeros (`worm.js:124-126`) or the zero-filled buffer.
  Safe today, fragile under any future row 3 use.

### Texture upload

- Sound: `_scanFinite` checks all 1536 floats before upload, reseeds once
  on a bad value, hides the mesh and warns once on a second failure
  (`worm.js:130-146`). This is the strongest guard in the chain.
- Hole: the texture starts zero-filled (`worm.js:30-32`) and shadow plus
  prepass casters register in the constructor and registerPrepass
  (`worm.js:47-49,82-94`) before any seed or upload. A zero spine puts
  every centre at the origin with radius scale clamped to 0.05
  (`worm.wgsl:27-34`): a small disc at world origin in any pass that
  renders the mesh before warmUp seeds it (`worm.js:291-294`).
- Hole: `_camPos` copies cameraPos with zero finite check (`worm.js:216`),
  and sync publishes `_time`, `_mouth`, sky, shadow, and settings values
  unchecked (`worm.js:260-283`). One NaN camera frame writes a NaN
  cameraPos uniform, and `normalize(cameraPos - world)` in the fragment
  shader turns the whole worm black or NaN
  (`src/shaders/worm.fragment.wgsl:45`).

### Visibility flags

- Constructor hides the mesh (`worm.js:39`). `_upload` sets
  `isVisible = _emerge > 0.015` (`worm.js:145`). Update hides it under
  the same threshold when surf is released (`worm.js:231-235`).
- Sticky true paths: dt invalid (`worm.js:217`), controller invalid
  (`worm.js:223`), head target non-finite (`worm.js:238`), teleport
  reseed (`worm.js:246`), and `_writeSpine` returning false
  (`worm.js:159,257`) all return with visibility untouched. Release RMB
  during a freezeTime stretch, a NaN controller frame, or a teleport,
  and the worm stays visible with surf released. This matches the gate
  failure of a worm floating overhead at spawn.
- warmUp forces `_emerge = 1` and uploads a visible seeded spine for
  pipeline compile, then restores 0 and hides (`worm.js:291-301`). A throw
  from any whenReady await skips the restore and leaves `_emerge` at 1
  forever. A try/finally closes this.
- Shadow and prepass render lists hold the mesh permanently
  (`src/render/shadows.js:153-160`, `src/render/depthPass.js:111-115`).
  Whether those passes honour isVisible needs a live check. A pass that
  ignores the flag keeps writing worm depth and shadow at spawn, reading
  as a dark slab even with the beauty pass hidden. Geometry also sets
  alwaysSelectAsActiveMesh with frozen bounds
  (`src/worm/wormGeometry.js:96-99`), so frustum culling never saves a
  bad spine.
- Shader: `worm.fragment.wgsl:57` calls `smoothstep(0.42, 0.18, x)` with
  descending edges. WGSL leaves that result undefined, and the codebase
  already documents the rule at `src/shaders/lib/atmosphere.wgsl:220-221`.
  Undefined groove values multiply albedo at `worm.fragment.wgsl:60` and
  can produce NaN black on strict drivers. Bare normalize calls at
  `worm.fragment.wgsl:45,47,76` also go undefined when the camera sits
  inside the worm centre, interpolated normals cancel, or V equals -L.
- Cloth knock-on: wind reads ch.velocity unchecked (`cloth.js:418-420`)
  and anchors copy skin targets unchecked (`cloth.js:437-443,495-500`).
  One NaN velocity or bone matrix poisons every particle permanently,
  since Verlet prev and pos both carry NaN forward (`cloth.js:471-477`).
  Welded pinRate Infinity is intentional and handled
  (`cloth.js:456,495,558,601-602`).
- Spice knock-on: `_place` guards facing (`spice.js:40`) and leaves
  position unchecked (`spice.js:44-45`). A NaN position at restart makes
  the target NaN until the next restart. HUD only, low risk.

## Exact proposed change

All values final. Single commit, source files only as listed.

1. `src/worm/worm.js` update entry, before the dt guard: record
   `this._surfHeld = !!(ch && ch.surfActive)` with ch read first. Every
   early return at lines 217, 223, 238, 246 sets
   `this.mesh.isVisible = false` before sync and return. Teleport reseed
   also clears `_emerge` to 0.
2. `src/worm/worm.js:145`: `this.mesh.isVisible = this._surfHeld && this._emerge > 0.015;`
   Release hides the worm the same frame. The sink tail goes away, per
   Anthony order. Emergence easing on press stays at rate 2.0.
3. `src/worm/worm.js` warmUp: wrap the three whenReady awaits in
   try/finally. Finally block sets `_emerge = 0`, `_surfHeld = false`,
   `mesh.isVisible = false`.
4. `src/worm/worm.js` constructor: call `this.seedSpine()` and
   `this.dataTex.update(this._texData)` before shadow caster
   registration, so the zero spine never reaches any pass. Keep
   `isVisible = false`.
5. `src/worm/worm.js:216`: copy cameraPos only when x, y, z all pass
   Number.isFinite. In sync, reset `_time` and `_mouth` to 0 when either
   fails Number.isFinite.
6. `src/worm/worm.js` _writeSpine: when total length falls under 1.0 m,
   rebuild history as 40 points trailing facing at 1.8 m spacing, same
   shape as lines 240-242, and return false for that frame with the mesh
   hidden. When the raw direction length falls under 1e-4, reuse a stored
   `_lastRight` initialised to (1, 0, 0) and update it on every valid
   station. Write row 3 zeros in the station loop, matching seedSpine.
7. `src/character/controller.js:117`:
   `const h = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 1 / 240), 1 / 30);`
   Copy surfActive before any other work so the worm gate always sees the
   current button state.
8. `src/core/camera.js` update entry:
   `const h = Math.min(Math.max(Number.isFinite(dt) ? dt : 0, 0), 1 / 30);`
   and use h in place of dt at lines 122, 139, 144, 148, 151, 152.
   Guard lean and speed01 with Number.isFinite, default 0. Guard lookX,
   lookY, zoomDelta the same way at lines 112-120.
9. `src/shaders/worm.fragment.wgsl:57`:
   `let groove = smoothstep(0.0, 0.16, groovePhase) * (1.0 - smoothstep(0.18, 0.42, groovePhase));`
   Add a safe normalize helper with length floor 1e-6 and fallbacks
   (0,1,0) for N, (0,0,1) for V and H, used at lines 45, 47, 76.
10. `src/character/cloth.js:418-420`: substitute 0 for any non-finite
    ch.velocity component in the wind build. One scan per panel step:
    any non-finite pos component reseeds that particle to its anchor
    target and copies pos into prev.

## Top risk

Shadow and prepass passes may ignore isVisible. If they do, change 2
hides the beauty pass while depth and shadow keep stamping the slab, and
the gate still fails visually. Verify pass behaviour first in the same
commit session. Fallback within the same commit: toggle mesh.setEnabled
with the same computed flag, and confirm warmUp still compiles all three
pipelines with the mesh enabled behind the loading screen.

## Test

1. Spawn, hold nothing for 10 s. Screenshot: zero worm pixels, zero worm
   shadow, zero worm depth in prepass debug view. Assert mesh.isVisible
   false and every _texData value finite.
2. Hold RMB. Worm emerges head first within 0.5 s, head ahead of rider.
   Release RMB. Worm gone the same frame, shadow and depth gone too.
3. Console injection series, surf released each time: worm.update(NaN),
   worm.update(0), worm.update(Infinity), controller position set to NaN
   for one frame, teleport 500 m mid-surf then release. Assert
   isVisible false after every case and _emerge inside 0..1.
4. Collapse history to one repeated point, hold RMB. Assert no disc slab,
   history rebuilt, spine finite, right vectors unit length.
5. Force warmUp failure by rejecting one whenReady. Assert _emerge 0 and
   mesh hidden after the throw.
6. Shader compile on the target browser plus a groove close-up
   screenshot. Ring grooves visible, hide colour brown, zero black
   NaN patches with the camera pushed inside the body.
