# R9-083 NaN safety audit: emergence math

## Verdict

FAIL, fixable in the single planned commit. The spine texture itself has a real finite scan before upload, and the emergence value gets clamped every frame. Three holes remain around that core: stale visibility on early return paths, a recovery path that reseeds the texture while leaving poisoned history in place, and upstream dt handling that lets one NaN dt poison the controller and camera before the worm guard ever runs. A fourth issue sits in the emergence sink depth: the head stays fully buried until emerge passes roughly 0.62, then rises in a compressed rush, which matches the gate report of a slab with no head reading early.

## Evidence

### dt chain

- `src/main.js:220-221` caps dtMs at 100 and yields dt 0 under freezeTime. A NaN dtMs passes both lines unchanged, since comparisons with NaN return false.
- `src/character/controller.js:117` computes `h = Math.min(Math.max(dt, 1/240), 1/30)`. With dt NaN, h is NaN, and lines 123, 132-138, 141-155 write NaN into surf, position, speed, lean, and carve. The comment at lines 115-116 covers dt 0 only.
- `src/core/camera.js:122,139,144,148,196` feed raw dt into expDamp and springDamp. `springDamp` at line 250 clamps with `Math.min(dt, 1/45)`, which preserves NaN. Pivot, distance, fov, and roll all go NaN from one bad frame, and expDamp with finite dt afterward keeps NaN forever because the recurrence carries the poisoned value.
- `src/character/cloth.js:402` shows the correct pattern already in the codebase: `if (!(dt > 0)) return;` catches NaN, zero, and negatives in one test. The scarf rigid strip report is consistent with cloth freezing while the body keeps moving, and this guard makes that freeze silent.
- `src/worm/worm.js:217-218` guards dt correctly and clamps simDt to 0.0001..0.1. The worm is the safest consumer in the chain and still receives poisoned controller state from upstream.
- Freeze case: main passes dt 0, worm returns at line 217, controller still steps at h = 1/240 and refreshes surfActive at `controller.js:120`. Releasing right-click during freeze leaves the worm visible and frozen, because the worm never re-evaluates visibility.

### Surf flag and visibility flags

- `src/core/input.js:70,74` set and clear `input.surf` on right button down and up. Pointer lock loss at line 55 and window blur at line 111 also clear it. The flag itself is sound.
- `src/worm/worm.js:145` sets `mesh.isVisible = this._emerge > 0.015` inside `_upload`, and line 231 hides the mesh when emerge decays to 0.015 with surf released. Emerge rises at rate 2.0 (line 225), so visibility switches on about 8 ms after the press, while the spine still sits metres underground. The mesh then renders, casts into cascades 0 and 1, and draws in the prepass for roughly the first half second of emergence with nothing above the sand.
- Early returns at `worm.js:217` (bad dt), `worm.js:223` (invalid controller), `worm.js:238` (bad head target), and `worm.js:246` (teleport reseed) all leave `mesh.isVisible` at its previous value. A worm visible at the moment the controller goes NaN stays visible, frozen, for as long as the poison lasts. This is a direct candidate for the overhead slab at spawn.
- `worm.js:291-301` warmUp sets `_emerge = 1`, seeds, uploads with visibility on, awaits three pipeline compiles, then restores `_emerge = 0` and hides the mesh. There is no try/finally. One rejected whenReady leaves emerge at 1 and the mesh visible, and the first live update then writes a fully surfaced spine through `_writeSpine` with surf never pressed. Spawn slab, exact mechanism.
- `worm.js:285-290` reset clears history, emerge, seeded, and visibility. It leaves `_wasSurf`, `_mouth`, and `_time` untouched. Minor, listed for completeness in the same commit.
- Release tail: emerge decays at rate 2.6, so the mesh stays visible about 1.6 s after right-click release while the body sinks tail first. Anthony order says the worm only appears while holding the surf button. The sink tail is a design choice that needs an explicit keep or cut decision in the commit, with the strict reading being an immediate hide on release.

### Spine history

- `worm.js:240-252` checks the fresh head target for finiteness at line 238 before pushing. Older history points receive no revalidation.
- If any stored point turns NaN, `dist2` at line 245 is NaN, both comparisons at lines 246-247 return false, and execution falls into the else branch that overwrites only `hist[0]`. The poisoned point stays in the array.
- `_writeSpine` lines 162-178 then produce NaN cumulative lengths, NaN segment parameter, and NaN station positions. The scan in `_upload` catches the result, reseeds the texture, and uploads the seed pose with visibility driven by emerge. History still holds the NaN point, so every following frame repeats the cycle until the bad point pops off after up to 220 unshifts, which requires sustained movement over 0.45 m per push. Standing still while holding surf keeps the seed pose on screen indefinitely. The seed pose sits 20 m ahead and 7 m to the side (lines 103-104), sunk so its top rests about 1.3 m under the sand, so the visible symptom is a missing or misplaced body plus a live shadow and prepass footprint.
- Segment math otherwise holds up: `segLen` floors at 1e-6 (line 173), the segment parameter clamps to 0..1 (line 174), the extension direction floors its length at 1e-6 (line 182), and the sway direction floors at 1e-6 (line 200). A fully collapsed segment yields a zero right vector, and `src/shaders/lib/worm.wgsl:13-17` wormSafeAxis substitutes a unit fallback, so the shader side survives.
- Terrain height gets finite checks at seed (line 112), head target (line 154), and station write (line 189, with the interpolated y kept as fallback). Good coverage.

### Texture upload and uniforms

- `worm.js:130-147` scans all 1536 floats before `dataTex.update`. Upload of a non-finite spine is impossible through this path. Row 3 stays zero from seed or construction, matching the reserved row contract in `worm.wgsl:3`.
- `_mouth` and `_time` escape the scan because they travel as uniforms and inside row 2 w. speed01 gets guarded at line 255 and simDt is finite, so both stay finite under normal flow. If either ever turns NaN, `_time` NaN makes the sway terms at lines 203-205 NaN every frame, the scan reseeds every frame, and `_time` itself never gets repaired. `_mouth` NaN lands in the fragment at `src/shaders/worm.fragment.wgsl:88-90` as a NaN mouth glow term, which renders black. `sync()` lines 260-284 uploads both values plus `_camPos` with zero finite checks, and `_camPos` copies cameraPos unchecked at line 216. A NaN camera therefore produces a NaN view vector at fragment line 41 and a black slab, matching the gate description word for word.
- Geometry constants in `src/worm/wormGeometry.js` are finite, radiusAt floors its divisor at 1e-6 (line 17), and wormData spineT stays within 0..1. The fragment groove, dust, rim, and specular terms all consume bounded inputs once world position and normal are finite. Shader math needs no change for this topic.

### Emergence sink depth

- `worm.js:190-196`: centre height equals ground plus topAbove minus radius, then subtracts `(1 - e) * (rad + 2.4)`. At the head, topAbove is 1.15 and rad is 2.55, so the head top crosses the sand only when e passes 0.768, meaning eRaw near 0.83 and emerge near 0.62. At rate 2.0 that is about 0.48 s of holding surf with the head still buried, followed by the full rise compressed into the remaining emerge range. Mid body crosses even later, near e 0.95. The rider surfs on sand, then a body pops up around the camera, which also explains camera clipping inside the worm during emergence.

## Exact proposed change

All edits land in the one planned commit. Values are final, ready to paste.

1. `src/main.js:221` sanitize once at the source:
   `const dt = S.freezeTime || !Number.isFinite(dtMs) ? 0 : Math.min(Math.max(dtMs, 0), 100) / 1000;`
2. `src/character/controller.js:117` adopt the cloth pattern:
   `const h = dt > 0 ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 1 / 240;`
   plus a state repair at the top of update: if position, velocity, or facing is non-finite, reset velocity to zero, facing to rig yaw, position y to groundY, lean and carve to 0. One bad frame then costs one frame.
3. `src/core/camera.js` update entry: `if (!(dt >= 0) || !Number.isFinite(dt)) dt = 0;` and the same repair for pivot, distance, fov, and roll when non-finite, restoring distance 6.2, fov 1.02, roll 0, pivot at target plus pivotHeight.
4. `src/worm/worm.js` visibility discipline: every early return in update sets `this.mesh.isVisible = false` before sync, covering lines 217, 223, 238, and 246. Line 217 keeps one exception: dt exactly 0 with surfActive true may keep the current frame, since freeze is a deliberate pause. dt NaN or negative hides immediately.
5. `src/worm/worm.js` warmUp wraps the three awaits in try/finally, and the finally block sets `_emerge = 0` and `mesh.isVisible = false`. Compile failure then degrades to a missing worm during surf, never a spawn slab.
6. `src/worm/worm.js` `_upload` recovery: when the scan finds a bad value, clear `_history`, reset `_mouth` to 0 and `_time` to 0 when non-finite, reseed, upload, and force `mesh.isVisible = false` for that frame, returning false. The next surf frame rebuilds the 40 point straight history at line 242 and the worm re-emerges from a known pose. The seed pose never reaches the screen.
7. `src/worm/worm.js` update entry: finite check on cameraPos components before copyFrom, keeping the previous `_camPos` on failure. `sync()` sends wormTime and wormMouth through `Number.isFinite(v) ? v : 0`.
8. `src/worm/worm.js:196` emergence sink: replace `(1 - e) * (rad + 2.4)` with `(1 - e) * (topAbove + 0.25)`. Head sink becomes 1.40 m, mid body 0.47 m, tail 0.29 m. The top of each station rests 0.25 m under the sand at e 0 and rises in direct proportion to e, so the head breaks the surface early in the press and the body follows in the existing head first wave. Seed pose line 114 gets the matching form: `y += radius * 0.42 - 1.40` keeps the seeded head buried by the same margin.
9. `src/worm/worm.js` reset also clears `_wasSurf = false` and `_mouth = 0`.
10. Release behaviour decision for the commit message: keep the 1.6 s sink tail as a deliberate exit animation, or hide on the release frame for a strict reading of the surf only order. Recommendation: keep the sink, since the body visibly submerges and the head goes last, and record the choice in the commit message so the gate test judges the intended behaviour.

## Top risk

The recovery change in item 6 hides the worm for one frame and rebuilds history on any non-finite spine value. If some other system writes a transient bad value every few seconds, the worm will blink out and restart emergence repeatedly during surf, trading a frozen slab for a flickering worm. Mitigation inside the same commit: count recoveries, log the first three with the bad index, and surface the count in the overlay. A rising count then points at the real poison source during the gate run instead of hiding it.

## Test

1. Spawn, touch nothing, watch 10 s: no worm, no worm shadow, no dark slab overhead. Screenshot at spawn and at 10 s.
2. Hold right-click: head breaks the sand within about 0.3 s of the press, body rises head first, camera stays outside the body. Release: body sinks tail first and fully disappears, or hides instantly if the strict option was chosen. Repeat press and release five times, including one release during a turn.
3. Console fault injection, one at a time, while surfing: set controller position x to NaN, set worm `_time` to NaN, set worm `_history[5][0]` to NaN, call worm update with dt NaN. Each case must hide or recover within one frame, log at most one warning, and restore a correct worm on the next clean surf press with no page reload.
4. Freeze time on, hold and release right-click, freeze off: worm state matches the button state on the first live frame.
5. Force a warmUp failure by temporarily renaming one worm shader include in a throwaway build: game still boots to spawn with no worm visible, and surf press shows either a correct worm or no worm, never a slab.
