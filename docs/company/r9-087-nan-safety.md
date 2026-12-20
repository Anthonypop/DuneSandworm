# r9-087 NaN safety audit: emergence math

Scope: dt, surf, spine history, texture upload, visibility flags. Files read line by line: `src/worm/worm.js`, `src/worm/wormGeometry.js`, `src/character/controller.js`, `src/core/input.js`, `src/core/camera.js`, `src/character/cloth.js`, `src/shaders/worm.fragment.wgsl`, `src/shaders/lib/worm.wgsl`, `src/game/spice.js`, plus the frame loop in `src/main.js` and caster registration in `src/render/shadows.js` and `src/render/depthPass.js`. No source files edited. All changes below land in the single planned commit.

## Verdict

FAIL, close to pass. The worm core guards itself well: surf gating, a finite scan before texture upload, and a hidden mesh at construction all exist today. The perimeter leaks. One NaN dt poisons the controller and camera permanently because their clamps pass NaN through. Several worm early-return paths leave `isVisible` at its previous value, so a worm that was visible stays visible through invalid frames, frozen time, and teleports. That stale-flag class matches the gate symptom of a slab hanging overhead with no head in frame. The WGSL axis guard also passes NaN, since `l < 1e-7` evaluates false for NaN length. Fix the perimeter and the stale flags, keep the existing spine design.

## Evidence

### dt chain

1. `src/main.js:224-228` caps `dtMs` at 100 and maps `S.freezeTime` to `dt = 0`. Negative or NaN `dtMs` has no guard. `performance.now()` is monotonic, so NaN here needs a synthetic fault, yet every downstream system should still survive it.
2. `src/character/controller.js:117` computes `h = Math.min(Math.max(dt, 1/240), 1/30)`. For `dt = NaN`, `Math.max` and `Math.min` both return NaN, so `h` is NaN. The comment at lines 115-116 claims a NaN guard; the code guards only zero. NaN `h` flows into `expDamp` at line 125, velocity integration at lines 132-133, acceleration division at lines 142-143, and lean at line 150. Position, facing, speed, and surf all become NaN and stay NaN, because every later frame mixes NaN state with fresh input.
3. `src/core/camera.js:110-111` adds `input.lookX` straight into `yaw`. `expDamp` at line 252 returns NaN for NaN dt or NaN current value. `springDamp` at line 266 clamps with `Math.min(dt, 1/45)`, which passes NaN. Camera yaw, pitch, distance, and pivot poison permanently from one bad frame. `input.lookX` itself accumulates raw `movementX` at `src/core/input.js:57-58` with no clamp, so one huge or NaN mouse delta enters yaw unchecked.
4. Correct guards already exist elsewhere and set the pattern to copy: `src/worm/worm.js:217` rejects non-finite or non-positive dt, `src/game/spice.js:54` does the same, and `src/character/cloth.js:402` uses `if (!(dt > 0)) return;`, which rejects NaN, zero, and negatives in one test.
5. Frozen time is inconsistent. With `dt = 0`, the controller still steps at `h = 1/240` every frame (line 117 floor), so the character creeps and surf eases while time is frozen. The worm returns early at line 217 with emerge frozen and visibility untouched. Cloth and spice stop. One freeze flag, three behaviours.

### Surf and emergence

6. `src/core/input.js:67-70` sets `input.surf` on right mouse down only while pointer locked. Lines 49-55 and 99-103 clear surf on pointer lock loss and window blur. Mouse up clears unconditionally at lines 72-74. This part is sound. One usability trap: the click that requests pointer lock happens before lock engages, so a first right-click hold can miss surf until the button is pressed again.
7. `src/character/controller.js:121` copies `input.surf` to `surfActive` every update. `src/worm/worm.js:224-230` eases `_emerge` toward 1 or 0 with rates 2.0 rising and 2.6 sinking, then clamps to 0..1 with a finite check at line 229. Good.
8. Visibility threshold `_emerge > 0.015` at `src/worm/worm.js:145` and line 231 means the mesh turns visible about 8 ms after a press, effectively frame one, while the head station reaches full height at `_emerge = 0.74`, about 0.67 s in (head `eRaw` at line 196 saturates at `0.74 * 1.35 = 1`). Early frames show a mostly buried tube, which is correct emergence. On release, emerge decays from 1 to 0.015 at rate 2.6, taking about 1.61 s of visible sinking after the button is up. Anthony order says the worm only appears while holding the surf button. A 1.61 s tail stretches that order.
9. `_surfStep` at `src/character/controller.js:196-242` divides by speed only behind `s > 0.0001` checks at lines 230 and 236, and grip uses `Math.min(1, SURF_GRIP * h)` at line 223. All safe for finite state. `angleDelta` at lines 294-299 returns NaN for NaN facing or yaw, and the while loops exit immediately on NaN comparisons, so NaN facing persists forever once entered.

### Spine history

10. Fresh surf press clears history at `src/worm/worm.js:226`, then lines 241-244 seed 40 points spaced 1.8 m, covering 70.2 m against `WORM_LENGTH = 63` at `src/worm/wormGeometry.js:6`. Body aligns to facing on every press. Sound.
11. Head target at `src/worm/worm.js:149-156` guards terrain height with a fallback to character height, and line 238 rejects a non-finite head before it enters history. History entries therefore start finite. The mutation at line 252 writes the same checked head values. Sound.
12. `_writeSpine` at lines 158-214 guards segment length with `Math.max(..., 1e-6)` at line 170 and clamps `lt` at line 171. Both guards pass NaN: `Math.max(NaN, 1e-6)` is NaN, and the clamp chain at line 171 returns NaN for NaN input. Direction normalisation at lines 178-179 and 205-207 has the same hole. Today history cannot hold NaN through the checked head path, so this is defence in depth for the teleport, restart, and future code paths.
13. Terrain height along the body at line 189: a non-finite `groundY` skips the height solve, leaving `y` at the interpolated history height, which tracks the head height `ground + 0.55`. Stations over a NaN height sample float at head height with full radius exposed. A row of such stations reads as a floating slab. Sink those stations instead.
14. `_mouth` at line 256 eases toward a speed based target with a guarded `speed01` at line 255. If `_mouth` ever becomes NaN, the easing keeps it NaN, `_writeSpine` writes it into row 2 at line 212, `_scanFinite` catches it, `_upload` reseeds at line 138, and the seed writes mouth 0 at line 124, so upload succeeds with the seed pose. Next frame writes NaN mouth again. Result: a reseed loop every frame, spine snapping to the seed pose while visible. `seedSpine` and `reset` at lines 286-291 never reset `_mouth`, `_time`, or `_wasSurf`. `_time` is safe today because `simDt` is clamped finite at line 218.
15. Teleport guard at line 248 clears history and reseeds past 400 m, then returns through `sync()` with visibility untouched for that frame. Same stale-flag class as item 17.

### Texture upload

16. `_scanFinite` at lines 130-135 checks all 1536 floats (96 stations, 4 rows, 4 components) before `dataTex.update` at line 144. Cost is trivial. Two gaps: finite values of huge magnitude pass, so a station at 1e30 uploads and renders as a degenerate slab or vanishes into clip space; and row 3 is written only by `seedSpine` at lines 126-128, so `_writeSpine` leaves stale zeros there, harmless today because row 3 is reserved. The constructor texture starts as all zeros at line 33, finite, with the mesh hidden at line 39. `warmUp` at lines 293-301 seeds, uploads, compiles, then hides. If a `whenReady` call throws, `_emerge` stays 1 and the mesh stays visible, since the hide at lines 299-300 sits after the awaits with no finally block.

### Visibility flags

17. Stale visibility paths in `update`: invalid dt at line 217, invalid controller state at line 223, non-finite head at line 238, and teleport at line 248 all return through `sync()` without touching `isVisible`. `_writeSpine` returning false at line 257 also skips `_upload`, leaving the flag stale. Any of these during a visible surf leaves the last uploaded spine on screen indefinitely. This is the highest value fix in the audit.
18. Shadow and prepass casters register the same mesh at `src/worm/worm.js:47-49` and lines 87-95, with render lists built at `src/render/shadows.js:153-162` and `src/render/depthPass.js:111-115`. Neither registration consults visibility. Whether Babylon skips invisible meshes inside render target lists needs one verification frame; pairing `setEnabled` with `isVisible` removes the question.
19. `src/worm/wormGeometry.js:96-98` sets `alwaysSelectAsActiveMesh`, freezes the world matrix, and disables bounding sync. Frustum culling never saves a bad spine. The visibility flag is the only gate, which raises the stakes on item 17.
20. Camera clearance at `src/core/camera.js:190-207` probes terrain height only. The worm top reaches ground plus 1.15 m near the head (line 193 of worm.js) and ground plus 0.22 m at the rider station. A NaN terrain sample makes `d` NaN at camera line 203, the `d > need` test fails, lift decays, and the arm can sit inside terrain or worm. Finite guard on `groundAt` belongs in the same commit.

### Shader side

21. `wormSafeAxis` at `src/shaders/lib/worm.wgsl:14-18` returns the fallback only when `l < 1e-7`. NaN length fails that test and divides through, producing NaN right, up, and forward axes. `clamp` on the radius scale at line 29 has undefined behaviour for NaN input in WGSL. Centre mix at line 26 passes NaN straight to clip space. The CPU scan should keep NaN out of the texture; the shader guard is the last line when a uniform or attribute goes bad instead.
22. `src/shaders/worm.fragment.wgsl:42-44` normalises view direction and normal with no length guard. NaN world position yields NaN colour, which post and TAA can smear across frames. A black slab is the mild version of this failure.

### Cloth and spice, brief

23. Cloth dt guard at line 402 is correct. Wind at lines 418-420 reads `ch.velocity` unchecked, so NaN velocity makes NaN wind, NaN particles, and a permanently broken scarf. `solveLink` at line 599 returns only when `d < 1e-7`; NaN distance passes through and spreads NaN across the panel. Capsule collision at lines 560-566 and ground clamp at lines 577-580 fail safe on NaN comparisons, leaving particles wherever NaN put them. A rigid strip also fits welded pins: `_anchors` at lines 496-501 copies target positions for infinite pin rate, so a panel with every pin welded moves as one rigid piece. NaN audit verdict for cloth: guard velocity and link distance, then check pin rates if rigidity remains.
24. Spice guards dt and position at lines 54-56 and speed at line 85. `_place` at lines 38-46 reads position unchecked, so a restart during NaN state sets a NaN target, and the HUD prints NaN distance at line 80 until the next placement. Cosmetic, one guard fixes it.

## Exact proposed change

One commit, values included. Order matters inside `worm.js`: add the visibility helper first, then route every return through it.

1. `src/main.js` lines 224-228, sanitise dt once at the source:
   `let dtMs = now - prev; prev = now; if (!Number.isFinite(dtMs) || dtMs < 0) dtMs = 0; if (dtMs > 100) dtMs = 100; const dt = S.freezeTime ? 0 : dtMs / 1000;`
2. `src/character/controller.js` line 117, replace the clamp with a hard gate, keeping the surf flag fresh for the worm:
   `this.surfActive = input.surf; if (!(dt > 0) || !Number.isFinite(dt)) return; const h = Math.min(Math.max(dt, 1 / 240), 1 / 30);`
   Move the existing `surfActive` assignment at line 121 up into this gate and delete the duplicate. Frozen time then stops the character fully, matching cloth and spice.
3. `src/core/camera.js` `update`, first line: `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;` and use `h` in place of `dt` at lines 119, 139, 145, 149, 152, 153, 207, and the `springDamp` call at line 136. Guard look input: `if (Number.isFinite(input.lookX)) this.yaw += Math.min(Math.max(input.lookX, -0.35), 0.35);` and the same clamp for `lookY` inside the pitch clamp at line 111. Guard the ground probe at line 202: `const ghRaw = this.groundAt(x, z); if (!Number.isFinite(ghRaw)) continue;` then compute `gh` from `ghRaw`.
4. `src/core/input.js` lines 57-58, clamp each mouse event: `input.lookX += Math.min(Math.max(e.movementX, -400), 400) * LOOK_SCALE;` and the same for `movementY`. Wheel at line 82: clamp `e.deltaY` to -500..500 before scaling.
5. `src/worm/worm.js`, add one helper and use it everywhere `isVisible` is set today (lines 39, 140, 145, 232, 289, 300):
   `_setVisible(v) { this.mesh.isVisible = v; this.mesh.setEnabled(v); }`
   Constructor calls `this._setVisible(false)` after material assignment. `warmUp` wraps its body in try/finally, with the finally block setting `_emerge = 0` and `this._setVisible(false)`.
6. `src/worm/worm.js` `update`, close every stale path:
   - Line 217 invalid dt: `if (!Number.isFinite(dt) || dt <= 0) { if (!this.controller || !this.controller.surfActive) { this._emerge = 0; this._setVisible(false); } this.sync(); return; }`
   - Line 223 invalid controller: hide before return, `this._emerge = 0; this._setVisible(false); this.sync(); return;`
   - Line 238 non-finite head: same hide before return.
   - Line 248 teleport: same hide before return, keep history clear and reseed.
   - Line 257: `if (this._writeSpine()) this._upload(); else this._setVisible(false);`
   - Line 231-235 early exit already hides; route it through `_setVisible(false)`.
7. Emergence timing values, `src/worm/worm.js` lines 225 and 145/231: sinking rate 2.6 becomes 4.5, visibility threshold 0.015 becomes 0.05 in both places. Rise turns visible at about 26 ms, head full height still near 0.67 s, release tail shrinks from 1.61 s to about 0.67 s. The worm then reads as present only while holding, with a short sink as punctuation.
8. `src/worm/worm.js` state resets: in `update` after line 230 add `if (!Number.isFinite(this._mouth)) this._mouth = 0.25; if (!Number.isFinite(this._time)) this._time = 0;` In `reset` add `this._mouth = 0; this._wasSurf = false;` Keep `_time` running across resets so undulation phase stays continuous. In `sync`, clamp uniforms: `m.setFloat("wormTime", Number.isFinite(this._time) ? this._time : 0);` and mouth clamped to 0..1 with the same finite test. Guard `_camPos` copy at line 216 with finite checks on all three components.
9. `src/worm/worm.js` `_writeSpine` hardening:
   - Cumulative loop: if any history component fails `Number.isFinite`, clear history and return false. The caller hides the mesh per item 6, and the next surf frame reseeds history through lines 241-244.
   - Replace `Math.max(cum[seg] - cum[seg-1], 1e-6)` with `const segRaw = cum[seg] - cum[seg-1]; const segLen = segRaw > 1e-6 ? segRaw : 1e-6;` The `>` test rejects NaN. Apply the same pattern to extension length at line 178 and direction length at line 206: `const dl = dlRaw > 1e-6 ? dlRaw : 1e-6;` with a fallback direction of facing when the raw length fails, `dirx = 0, dirz = 1` before normalising.
   - Non-finite `groundY` at line 189: add an else branch sinking the station, `y = (Number.isFinite(this.controller.position.y) ? this.controller.position.y : 0) - 5.0;` Five metres puts the full 2.75 m maximum radius plus sway under any plausible surface.
10. `src/worm/worm.js` `_scanFinite`, add a magnitude bound: `if (!Number.isFinite(v) || Math.abs(v) > 20000) return i;` Play area positions, arc values to 63, and unit axes all sit far inside 20000. `_upload` keeps the reseed once, then hide, flow at lines 137-143, with the hide routed through `_setVisible(false)`.
11. `src/shaders/lib/worm.wgsl`: `wormSafeAxis` test becomes `if (!(l > 1e-7)) { return fallback; }`. Centre guard after line 26: `let centreRaw = mix(s0[0].xyz, s1[0].xyz, t); let centre = select(vec3f(0.0, -1000.0, 0.0), centreRaw, all(centreRaw == centreRaw));` Scale guard at line 29: compute `scaleRaw` from the mix, then `let scale = clamp(select(1.0, scaleRaw, scaleRaw == scaleRaw), 0.05, 2.0);`
12. `src/shaders/worm.fragment.wgsl` lines 42-44: `let vRaw = uniforms.cameraPos - world; let V = select(vec3f(0.0, 1.0, 0.0), vRaw / max(length(vRaw), 1e-6), length(vRaw) > 1e-6);` and the same pattern for `N` from `input.vNormal` with fallback `vec3f(0.0, 1.0, 0.0)`. NaN length fails the `>` test and selects the fallback.
13. `src/character/cloth.js`: wind lines 418-420 use finite velocity components, `const cvx = Number.isFinite(ch.velocity.x) ? ch.velocity.x : 0;` and the same for z. `solveLink` line 599 becomes `if (!(d > 1e-7)) return;`
14. `src/game/spice.js` `_place`: guard position the same way as facing at line 40, falling back to 0 for non-finite x and z.

## Top risk

`setEnabled(false)` interaction with pipeline warm-up and render target casters. Babylon compiles materials through `whenReady` with the mesh passed at worm.js lines 296-298, and shadow plus prepass lists hold the mesh from registration. If disabled meshes skip compilation or drop from render lists in a way that survives re-enable, the first surf press pays a compile hitch or loses shadow and prepass for the session. Mitigation inside the same commit: `warmUp` enables through `_setVisible(true)` before compiling and hides in finally, and the test below checks shadow and prepass presence on the first surf after spawn. If `setEnabled` misbehaves, fall back to `isVisible` alone plus the stale-path fixes, which carry most of the value.

Second risk, smaller: controller early return on `dt = 0` changes frozen-time behaviour from slow creep to full stop. That matches cloth, spice, and the plain meaning of freeze. Spell and figure updates receive the same dt and already handle zero through their own guards; verify figure pose holds still under freeze during the test.

## Test

Run in the browser with the `SNOWFLOW` global from `src/main.js:296-300`, one pass, screenshots at each step.

1. Spawn, no input, 5 s. Worm absent from beauty, shadow, and prepass. Screenshot confirms no slab overhead.
2. Hold right mouse. Worm visible within 2 frames, head station above sand by about 0.7 s, head ahead of the rider in frame. Release. Mesh gone within 0.8 s.
3. While surfing, run `SNOWFLOW.character.position.x = NaN`. Worm hides the same frame. Restore a finite position, press surf again, worm returns with body aligned to facing. Camera and controller keep responding throughout, proving no permanent poison.
4. While surfing, run `SNOWFLOW.worm._mouth = NaN`. Spine keeps its pose across 60 frames, console shows zero reseed warnings, mouth recovers to the speed based target.
5. Toggle `SNOWFLOW.S.freezeTime = true` while surfing, release right mouse. Worm hides, character holds position, scarf holds pose. Toggle freeze off, surf again, everything resumes.
6. Run `SNOWFLOW.character.velocity.x = NaN` for one frame, then restore 0. Scarf keeps simulating with visible fold motion, no rigid strip, no NaN vertices in the cloth panel arrays.
7. First surf after a fresh load: worm shadow present in cascade 0 and 1, depth prepass shows the worm silhouette, no compile hitch past one frame. This step clears the top risk.
8. Console check across the whole pass: zero `[worm] non-finite spine value` warnings, zero NaN values in `SNOWFLOW.worm._texData` sampled after each step.
