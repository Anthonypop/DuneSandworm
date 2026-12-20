# r9-082 NaN safety audit: emergence math

## Verdict

The emergence core is well guarded. The holes sit at its borders: one upstream dt path can poison the controller permanently, and four worm early returns leave a stale visible mesh frozen on screen. A NaN spine centre usually clips triangles away in WebGPU, so the flat black slab at spawn points at stale visibility, a zero filled spine texture, or undefined shader math. Each candidate has a cheap guard below. All fixes fit the single planned commit.

## Evidence

### dt chain

- `src/main.js:218-221` caps dtMs at 100 and passes 0 under freezeTime. Negative values cannot occur from performance.now in practice.
- `src/character/controller.js:116` computes `h = Math.min(Math.max(dt, 1/240), 1/30)`. Math.max with a NaN input returns NaN, so a NaN dt gives h = NaN despite the guard comment at lines 114-115. The zero case is covered. The NaN case is open.
- Controller runs before worm (`src/main.js:231` then `src/main.js:264`). One NaN dt frame writes NaN into velocity, position, facing, surf, lean and carve (`controller.js:123,133-160`). Every later frame keeps NaN, since expDamp and integration propagate it. Recovery never happens inside the controller.
- `src/core/camera.js:236-238` expDamp has no dt guard, and springDamp at line 254 uses Math.min(dt, 1/45), which also passes NaN through. Camera pivot, roll and fov poison from the same frame. That matches the camera clipping inside geometry at the gate.
- Safe consumers for contrast: cloth returns on `!(dt > 0)` (`src/character/cloth.js:402`), spice checks Number.isFinite (`src/game/spice.js:54`), worm checks Number.isFinite and clamps simDt to 0.0001..0.1 (`src/worm/worm.js:213-214`).

### Surf flag and emergence

- `src/core/input.js:70,74` sets input.surf from right mouse button only while pointer locked. Pointer lock loss and window blur clear it (`input.js:52-57,109-113`). The flag is a clean boolean, so surfActive can never carry NaN.
- Emergence easing at `worm.js:224-230` guards a non-finite _emerge back to 0 and clamps to 0..1. Sound.
- Visibility in `_upload` is `this._emerge > 0.015` (`worm.js:145`). After release, _emerge decays at rate 2.6, so the mesh stays visible about 1.6 s while sinking. Anthony order says the worm appears only while holding right click. The current gate gives a long visible tail after release.

### Spine history

- Head target guards terrain height with a position.y fallback (`worm.js:152-159`), and update rechecks hx, hy, hz finite (`worm.js:240-241`).
- History seeding writes 40 points at 1.8 m spacing, covering 70.2 m against WORM_LENGTH 63 (`worm.js:244-247`, `src/worm/wormGeometry.js:6`). Full body coverage from the first press.
- `_writeSpine` floors every division at 1e-6 and clamps lt to 0..1 (`worm.js:170-176,183-186,205-207`). A non-finite groundY keeps the interpolated history height (`worm.js:188-197`). Sound.
- `_writeSpine` writes rows 0, 1 and 2 only (`worm.js:211-217`). Row 3 zeros come from seedSpine (`worm.js:124-126`). The dependency holds today because update seeds before writing (`worm.js:236`). It stays fragile: any future path that writes spine before seeding uploads stale row 3 data.

### Texture upload

- `_texData` starts as all zeros (`worm.js:33-35`). Zero is finite, so `_scanFinite` passes a zero texture (`worm.js:130-135`). Every station sits at the origin with zero right and up axes. The shader safe axis fallbacks and the scale clamp 0.05..2.0 (`src/shaders/lib/worm.wgsl:13-33`) turn that into a small degenerate tube at the origin. Constructor hides the mesh (`worm.js:39`) and warmUp seeds before showing (`worm.js:291-300`), so the zero texture reaches screen only if warmUp order changes or a stale visible flag survives.
- `_upload` recovery is strong: scan, reseed once, rescan, then hide plus one console warning and skip the GPU upload (`worm.js:137-147`). The GPU keeps the last good texture while the mesh hides.

### Visibility flags, the main hole

Four early returns in update call sync and leave isVisible untouched: bad dt (`worm.js:213`), invalid controller state (`worm.js:220-223`), non-finite head target (`worm.js:241`), and the 400 m teleport reseed (`worm.js:254`). A fifth path: `_writeSpine` returning false skips `_upload`, so visibility keeps its previous value (`worm.js:261`, `worm.js:164`). Any of these firing while the worm is up freezes a visible slab in place with last frame spine data. Freeze time at spawn plus one bad frame gives exactly the gate screenshot family: overhead slab, no head motion, camera free to clip through it.
Shadow and prepass casters register the same mesh (`worm.js:48-50,85-95`, `src/render/shadows.js:153-162`, `src/render/depthPass.js:111-115`). Whether Babylon render target lists honour isVisible needs one runtime check during the fix test. If they ignore it, a hidden worm still writes shadow and prepass depth.

### Fragment shader

- `src/shaders/worm.fragment.wgsl:55` calls smoothstep(0.42, 0.18, groovePhase) with edge0 greater than edge1. WGSL leaves that case undefined. Some drivers return NaN, which turns albedo and final colour black across slot 0 hide. Prime suspect for flat black shading on a correctly placed body.
- normalize at `worm.fragment.wgsl:44` and `:46` has no zero length guard. Camera inside the worm surface can put world equal to cameraPos for nearby fragments. Result is NaN view vector and black pixels, matching the clip inside worm report.
- Geometry data itself is clean: radiusAt floors its division (`wormGeometry.js:15`), all profile values are finite constants (`wormGeometry.js:9-12`).

### Cloth and scarf

- Cloth dt handling is NaN safe (`cloth.js:402-409`). Wind reads ch.velocity directly (`cloth.js:417-419`), so a poisoned controller velocity feeds NaN wind into every particle, and solveLink propagates NaN positions forever (`cloth.js:590-612`). No finite scan or reset exists in cloth. A NaN scarf collapses to welded pins and reads as a rigid strip.

## Exact proposed change

One commit, five small edits:

1. `src/character/controller.js:116` replace the h line with:
   `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 1 / 240), 1 / 30) : 1 / 240;`
   Add the same shape to expDamp (`src/core/camera.js:236-238`): clamp dt into 0..0.1 with a finite check, and to springDamp line 254: `const h = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 1 / 45) : 0;`
2. `src/worm/worm.js` add a `_hide()` helper that sets `this.mesh.isVisible = false` and calls sync. Use it in the four early returns at lines 213, 223, 241, 254, and when `_writeSpine` returns false at line 261. Change `_upload` line 145 to strict surf gating with a warmUp bypass:
   `this.mesh.isVisible = (this._warming || !!(this.controller && this.controller.surfActive)) && this._emerge > 0.015;`
   Set `this._warming = true` at warmUp start and false at warmUp end (`worm.js:291-300`). Release then hides the mesh on the same frame, honouring the hold only order. Emergence state keeps easing underneath, so a quick re-press resumes mid rise.
3. `src/worm/worm.js` constructor: call `this.seedSpine()` after field setup and before shadow caster registration, so the zero texture never uploads. In `_writeSpine`, write row 3 zeros each frame beside rows 0 to 2: `const o3=(STATIONS*3+i)*4; this._texData[o3]=0; this._texData[o3+1]=0; this._texData[o3+2]=0; this._texData[o3+3]=0;`
4. `src/shaders/worm.fragment.wgsl:55` replace `smoothstep(0.42, 0.18, groovePhase)` with `(1.0 - smoothstep(0.18, 0.42, groovePhase))`. Guard lines 44 and 46: divide by `max(length(v), 1e-6)` in place of normalize for V and N.
5. `src/character/cloth.js:402` extend the early return: `if (!(dt > 0) || !Number.isFinite(ch.velocity.x) || !Number.isFinite(ch.velocity.z)) return;` Scarf freezes for one bad frame and resumes clean after the controller guard lands.

## Top risk

Strict surf gating in edit 2 removes the sink out animation on release. The worm pops out of existence mid emergence instead of diving. That matches Anthony hold only order, and the pop happens while the body still sits low in the sand during early emergence. If the pop reads badly in screenshots, the fallback value is a short tail: visible while surfActive or _emerge above 0.6, giving roughly 0.2 s of dive. Decide from player POV screenshots before committing either value.

## Test

Player POV screenshots at each step, per standing rule:

1. Spawn, hold nothing for 5 s. Expect sand and character only, no slab, no shadow blob. Toggle freezeTime on and off at spawn, repeat.
2. Hold right click. Head rises ahead within about 0.5 s, body follows, camera stays outside the tube. Release mid rise and at full ride. Mesh hides the same frame in both cases.
3. Console fault injection, one per reload: pass NaN dt into controller update once; set worm._texData[0] = NaN before a surf press; teleport character 500 m while surfing. Expect recovery within one frame, worm hidden or correctly reseeded, scarf still moving, camera roll finite.
4. Shadow check: with worm hidden after release, confirm no worm shaped shadow and no prepass depth ghost on the sand. This settles the render target isVisible question.
5. Groove shading check: screenshot the hide at close range. Ring grooves shade as dark bands with sand dusting on top. Uniform black hide means the smoothstep fix missed a second undefined call.
