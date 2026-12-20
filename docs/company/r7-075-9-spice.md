# r7-075 Step 9 spice loop plus HUD: warmUp and uniform audit

Role: warmUp and uniform auditor. Scope: Step 9 spice markers, collect loop, HUD DOM, started flag, dt guard. Source files edited: none. This note is the only write.

## Verdict

GO for Step 9a with the wiring below, after Steps 4a to 8 pass their own gates. HOLD on spice pool lights until a separate Step 9b diff. Reason in one line: an emissive custom WGSL marker plus DOM HUD fits every existing warmUp pattern, while a spice light declared from main.js lands after the consumer upload and half-updates the pool (evidence below).

## Teach-back: original code

### Main loop and boot order (src/main.js)

- `boot()` builds engine, scene, sky, shadows, depthPass, terrain, character, figure, spray, contact, wake, spells, post, overlay, input, in that order (lines 90 to 165).
- Scene has zero stock lights. Line 99 comment: every material computes its own lighting. `scene.ambientColor` is black.
- Warm-up block lines 167 to 201: `loading.phase("compiling pipelines", 0.78)`, then `terrain.warmUp()`, `figure.warmUp()`, `spray.warmUp()`, `wake.warmUp()`, `spells.warmUp(x + 3, y, z + 3)`, sky `whenReady`, `depthPass.warmUp()`, every post pass `whenReady`.
- Lines 192 to 201: three real `scene.render()` frames behind the loading screen, then `spells.finishWarmUp()`. Comment states the spell meshes had to stand through those frames for their render pipelines to exist.
- Run loop lines 204 to 281 starts via `engine.runRenderLoop` before `loading.done()` at line 283. The world simulates and renders behind the boot screen. Click only requests pointer lock (`src/core/input.js` line 47). There is zero started flag today.
- dt lines 209 to 214: `dtMs` clamps at 100 ms, `dt = S.freezeTime ? 0 : dtMs / 1000`. dt 0 reaches every system whenever freezeTime is on.
- Frame order inside the loop: `character.update`, `figure.update`, `contact.update`, `rig.update`, `post.update`, `sky.render`, `shadows.update`, `spells.update(dt, rig.camera.position)`, `terrain.update`, `figure.sync`, `wake.update`, `spray.update`, `scene.render()`, `post.endFrame()`, overlay, `endFrame()`.

### dt and NaN history

- SNOWFLOW_NOTES.md root cause 1: dt 0 fed the controller, acceleration divided by h equal to 0, lean and carve went NaN, camera roll inherited NaN, view matrix went NaN, canvas went black while DOM HUD stayed live.
- Current guard, `src/character/controller.js` line 117: `const h = Math.min(Math.max(dt, 1 / 240), 1 / 30)`. Line 144 divides by h. PROGRESS.md records this as NaN guard commit 4ebf2bc.
- `expDamp` in `src/core/camera.js` line 234: `target + (cur - target) * Math.exp(-rate * dt)`. dt 0 returns cur unchanged. Division is the killer operation, damp is safe at dt 0.
- Rule from SNOWFLOW_NOTES.md: never feed dt 0 into damp or division. Clamp and damp pass NaN through forever.

### Hint DOM and boot DOM (index.html, src/core/loading.js)

- Frozen boot ids: `view`, `boot`, `boot-bar`, `boot-phase`, `hint`, `nogpu`. SNOWFLOW_NOTES.md lists these as load-bearing.
- `#hint` index.html lines 156 to 172: fixed, bottom 38px, z-index 50, `pointer-events: none`, opacity 0, `.show` class fades it in. Current text line 178 already carries the Step 6 spell names.
- `loading.done()` lines 31 to 42: bar to 100 percent, 360 ms pause, boot gets `.gone`, hint gets `.show`, after 6000 ms boot node removes and hint loses `.show`. Hint lifetime is fixed at 6 s from load end, tied to loading, tied to zero player action.
- `#boot` z-index 100, `#nogpu` z-index 200. Any HUD sits under 100 so the boot screen covers it during warmUp.

### Spell light pool (src/spells/spellLights.js, spellSystem.js, lib/spellLights.wgsl)

- Pool size 4. `MAX_SPELL_LIGHTS = 4` in JS, `SPELL_LIGHT_MAX: i32 = 4` in WGSL. Both must stay in sync.
- Two pre-allocated Float32Arrays: `pos` holds xyz plus radius per slot, `col` holds rgb plus intensity per slot. `count` gates the shader loop.
- `begin()` sets count 0. `add()` drops silently when the pool is full, and drops intensity or radius at or below 0. `apply(m)` calls `setArray4` twice plus `setFloat("spellLightCount", count)`. Whole arrays upload every time.
- `SPELL_LIGHT_UNIFORMS = ["spellLightPos", "spellLightCol", "spellLightCount"]` is spread into every consumer material uniform list. Consumers today: terrain, figure body, figure cloth, wake, spray (main.js lines 154 to 157), plus water and crystals inside the spell system.
- WGSL contract in lib/spellLights.wgsl header: consumer declares `uniform spellLightPos: array<vec4f, 4>`, `uniform spellLightCol: array<vec4f, 4>`, `uniform spellLightCount: f32`, and includes snowShading first.
- Critical timing: `SpellSystem.update` (spellSystem.js lines 159 to 193) runs `lights.begin()`, dispatch, every spell update, then the consumer upload loop `lights.apply(this._consumers[i])`, then water and crystals update. The upload happens inside `spells.update`, before main.js regains control.
- Consequence for Step 9: a spice light declared from main.js after `spells.update(dt, ...)` misses the consumer upload for that frame. Worse, `setArray4` stored the same Float32Array reference, so a late `add()` mutates pos and col contents already handed to materials, while `spellLightCount` keeps the stale copied value. Result: contents and count disagree for one frame, every frame. This is the top audit finding.
- Clean routes: (a) Step 9a ships emissive markers with zero pool lights. (b) Step 9b adds one callback hook inside `SpellSystem.update` between spell updates and the consumer loop, so spice declares in the same window spells declare in. Route (a) first, route (b) as its own diff with its own gate.

### warmUp pattern (src/core/gpuUtil.js, crystals.js)

- `whenReady(obj, label, args)` polls `obj.isReady(...)` on requestAnimationFrame, rejects after 25000 ms with a message naming WGSL compile error as the usual cause. Boot catch in main.js lines 293 to 296 turns a rejection into `loading.fail(...)`.
- Materials pass `[mesh, false]` as args. Every system exposes `async warmUp()` and main.js awaits each one behind the loading screen.
- Crystals comment lines 310 to 315, the sharpest statement of the trap: `isReady()` builds the shader module, the WebGPU render pipeline builds only when a triangle actually goes through it. Hiding the warm-up mesh moved 156 ms onto the first cast.
- Crystal warmUp lines 316 to 329: plant one real crystal, `update(0.21, camPos)`, mesh visible true, push uniforms, await whenReady for beauty, depth, and prepass materials. `finishWarmUp()` lines 335 to 343 clears it after the three warm frames in main.
- Spray material (particles.js lines 117 to 145) is the template for a glow marker: ShaderMaterial, WGSL language flag, alpha blending on, `backFaceCulling = false`, `disableDepthWrite = true`, renderingGroupId 2, SPELL_LIGHT_UNIFORMS spread in.
- Registry: src/shaders/registry.js maps `<name>VertexShader` and `<name>PixelShader` keys plus `#include<...>` library fragments. A new shader pair needs two registry entries before any material constructs. `registerShaders()` runs at main.js line 83, before scene build.

### Stock material status today

- Grep across src and index.html for StandardMaterial, PBRMaterial, PointLight, HemisphericLight, DirectionalLight: zero hits. Step 9 keeps that count at zero. Markers use ShaderMaterial with custom WGSL only.

## Proposed diff: Step 9a

Files touched, one commit, one gate:

1. New `src/game/spice.js`: SpiceField class, marker pool, collect check, HUD writer.
2. New `src/shaders/spice.vertex.wgsl` and `src/shaders/spice.fragment.wgsl`.
3. `src/shaders/registry.js`: import the pair, add `spiceVertexShader` and `spicePixelShader` entries.
4. `index.html`: HUD DOM plus CSS, boot ids untouched.
5. `src/main.js`: construct, register consumer, warmUp await, finishWarmUp call, started flag, per-frame update call.
6. Zero changes to input.js, loading.js, spellLights.js, spellSystem.js in 9a.

### Marker design

- One mesh, one ShaderMaterial named `spiceMarker`, renderingGroupId 2, alpha blending on, depth write off, backFaceCulling false. Mirrors spray exactly, so pipeline state matches a proven path.
- Fixed pool of 16 markers. Positions live in one pre-allocated Float32Array(64), uploaded with `setArray4("spicePos", this.pos)` where each vec4 holds xyz plus scale, scale 0 means collected or inactive.
- Vertex shader billboards a quad per marker from spicePos, fragment shader draws a soft orange disc with a pulse. Emissive only: fragment output is colour times glow, zero lighting maths, zero shadow samplers, zero sky LUT. Fewer uniforms, fewer failure modes.
- Spawn: ring of candidate points around origin inside the play area, y from `terrain.heightAt(x, z)` plus 0.6 m. Respawn a collected marker at a fresh candidate after a delay, so the loop never empties.
- Collect: horizontal distance from character.position under 1.6 m, checked in update, count increments, scale set 0, respawn timer starts.
- Shadow caster registration: skipped in 9a. Depth prepass registration: skipped in 9a. Each registration adds a material plus a whenReady line plus a pipeline; glow billboards gain little from either. SSR and DoF treat markers as background, acceptable for v1, revisit only with screenshot evidence.

### Uniform audit table

Every uniform gets three entries or it ships broken: WGSL declaration, JS uniforms list entry, setter call. Setter runs once before warmUp for constants, every frame for live values, so the first warm frame already carries real data.

| Uniform | WGSL type | Setter | Cadence | Value |
|---|---|---|---|---|
| viewProjection | mat4x4f | engine built-in | per frame | Babylon supplies it, list entry still required |
| cameraPos | vec3f | setVector3 | per frame | rig.camera.position |
| camRight | vec3f | setVector3 | per frame | camera right axis for billboard |
| camUp | vec3f | setVector3 | per frame | camera up axis for billboard |
| spicePos | array vec4f, 16 | setArray4 | per frame | xyz plus scale, scale 0 hides |
| spiceTime | f32 | setFloat | per frame | accumulated started time, pulse phase |
| spiceGlow | f32 | setFloat | once before warmUp | 1.0, tuning knob |
| spellLightPos | array vec4f, 4 | pool apply via addConsumers | per frame inside spells.update | SPELL_LIGHT_UNIFORMS spread |
| spellLightCol | array vec4f, 4 | pool apply via addConsumers | per frame inside spells.update | SPELL_LIGHT_UNIFORMS spread |
| spellLightCount | f32 | pool apply via addConsumers | per frame inside spells.update | SPELL_LIGHT_UNIFORMS spread |

Audit checks before push:

- Grep each uniform name across spice.js, both WGSL files. Three hits minimum per name, spelling identical character for character.
- `spicePos` array length 16 in WGSL matches Float32Array(64) in JS. A length mismatch uploads garbage or truncates silently.
- Consumer registration line in main.js: `spells.addConsumers(spice.material)` joins the existing call at lines 154 to 157, so spells light the markers through the proven upload window. Fragment shader includes snowShading then snowSpellLights if it calls spellLightingParticle, or skips both includes and still declares the three uniforms so apply() setters land on declared names. Declaring without reading is safe; reading without declaring fails compile.
- Zero samplers in 9a. Sampler list stays empty, so zero texture binding risk.

### warmUp wiring, exact main.js insertion points

- Construct after spells, before post: `const spice = new SpiceField(scene, terrain);` plus `spells.addConsumers(spice.material);` folded into the existing addConsumers call.
- Warm-up block, after `await spells.warmUp(...)` line 181 to 183 and before sky whenReady line 184:

```js
await spice.warmUp(
    character.position.x + 3, character.position.y + 0.6, character.position.z + 3
);
```

- After the three warm frames, beside `spells.finishWarmUp()` line 201: `spice.finishWarmUp();`
- SpiceField.warmUp mirrors crystals: place one dummy marker at the given point with scale 1, mesh visible true, push every uniform once with real values, `await whenReady(this.material, "spice material", [this.mesh, false])`. Dummy stays standing through the three `scene.render()` frames. finishWarmUp restores the real spawn layout and zeroes the dummy slot.
- Failure surface: a WGSL compile error rejects whenReady after 25 s, boot catch shows the fail screen. Screenshot gate sees a stuck or failed boot, zero silent black scene risk from this path.

### Started flag and dt guard, exact plan

- In main.js run-loop scope: `let started = false;` Set true on first pointer lock: listen once for pointerlockchange where `document.pointerLockElement === canvas`, or read `input.locked` each frame and latch `started = started || input.locked`. The latch read is one line, zero new listeners, preferred.
- Spice update receives `const gameDt = started ? dt : 0;` and SpiceField.update early-returns when `gameDt <= 0` after still pushing uniforms once per frame, so the marker pulse freezes pre-click and the HUD timer holds 0:00.
- Inside update, all rates use `const h = Math.min(gameDt, 1 / 30);` mirroring the controller clamp shape. Zero division by dt anywhere in spice.js. Respawn timers and elapsed timer accumulate h only.
- Character, camera, spells keep current behaviour pre-click. Step 9a changes spice and HUD timing only. A global started gate for the whole simulation is a bigger diff with its own gate, out of scope here.
- HUD timer text derives from accumulated started seconds, formatted m:ss, written to DOM only when the displayed second changes. Count text written only on collect. Zero per-frame DOM writes in steady state.

### HUD DOM plan (index.html)

```html
<div id="spice-hud">
    <span id="spice-count">spice 0</span>
    <span id="spice-timer">0:00</span>
</div>
```

- CSS: fixed, top 28px, left 50 percent, translateX minus 50 percent, z-index 60, pointer-events none, opacity 0 with `.show` fade matching hint timing values. Colours from existing vars: `--frost` text, `--accent` count. Letter spacing and 10px size match hint, so HUD and hint read as one family.
- Show trigger: SpiceField constructor adds `.show` once, boot screen at z-index 100 covers HUD until loading.done fades boot. Timer still reads 0:00 until started latches, so early visibility costs nothing.
- Boot ids untouched. Hint text untouched in 9a. Overlay `#ov` untouched.

## Risks

- NaN: division by dt (banned above), normalize of a zero vector in billboard maths (use camRight and camUp axes from the camera matrix, already unit length, zero normalize calls), spawn y from heightAt at a point outside the heightfield (clamp candidates inside play area, check Number.isFinite on x, y, z before writing spicePos, skip the candidate on failure), pulse phase from spiceTime (sin of a finite accumulator, safe), distance check uses squared distance, zero sqrt in the hot path.
- Reserved WGSL words banned as identifiers, from SNOWFLOW_NOTES.md: patch, filter, pass, sample, type, match, move, final, common, varying. Spice shader identifiers audited against this list plus builtin function names: use spicePos, spiceTime, spiceGlow, glowAmt, discUv, pulseAmt. Avoid `distance`, `length`, `mix`, `step` as variable names since WGSL builtins already own them.
- warmUp: dummy marker hidden before the three warm frames repeats the crystal 156 ms first-cast hitch, here as a first-collect hitch. Dummy visible through frames plus finishWarmUp after frames closes it. Alpha blend state and renderingGroupId must match final values during warmUp, since both feed pipeline state.
- Stock materials: zero tolerance. Any StandardMaterial or stock light in the diff fails audit on sight, per SNOWFLOW_NOTES.md root cause 3.
- Uniform drift: renaming a uniform in one of the three places breaks silently or at compile. The grep check in the audit table is the guard. Array length drift between WGSL and JS is the sneakiest variant.
- Pool timing: spice lights from main.js half-update the pool, proven above. 9a declares zero pool lights. 9b hook goes inside SpellSystem.update before the consumer loop, with radius and intensity guards already inside `add()`.
- HUD over black canvas: DOM HUD renders even when the canvas dies, per root cause 1. Gate criteria below therefore demand visible terrain, character, and marker in the same frame as HUD. HUD alone proves nothing.
- Timer before click: the original auto-start trap, root cause 4. Started latch plus gameDt zero closes it for spice. Two screenshots 10 s apart pre-click prove it at the gate.

## Screenshot gate criteria (Anthony Chrome, player POV)

1. Boot screen completes, SANDWORM title, bar fills, zero stuck phase, zero fail screen.
2. Pre-click frame: sand dunes, golden ridges, hooded character, HUD visible reading spice 0 and 0:00, at least one orange marker glowing on the sand within view or a short pan away.
3. Second pre-click frame 10 s later: timer still 0:00. This shot kills the auto-start trap.
4. Click, pointer lock, W toward a marker: footprint track behind character, marker grows, collect fires, count reads spice 1, marker disappears.
5. Timer running after click: two frames 5 s apart show timer advanced roughly 5 s.
6. Cast spell 3 near a marker: marker and sand stay lit, zero black scene, zero freeze frame visible.
7. Respawn: collected marker returns at a fresh spot after the delay, count holds.
8. Console clean: zero WGSL compile errors, zero whenReady timeout, zero NaN warnings.
9. Hint still shows and fades on the original 6 s schedule, boot ids intact.

Any black frame, stuck boot, timer moving pre-click, or count failing to increment fails the gate. Revert first, debug second.

## Revert point

- Last proven green: Step 2b plus Step 3 gate PASSED Dec 20 19:01 HKT per PROGRESS.md, commits cbfb94a and 86ed9a8, with Step 4a c0f3038, Step 5 eb53fd1, Step 6 pushing after. Step 9a reverts to the commit immediately before the Step 9a commit in the pushed repo, whichever step that lands as. CEO records that hash in PROGRESS.md at push time.
- Local caution: this checkout git log shows a single Init commit 5450397 with the step work as uncommitted modifications. Revert therefore happens against the pushed repo history, and the pre-9a hash must come from there.
- Revert shape: one commit revert. Spice files delete cleanly, registry entries and HUD DOM leave with the same revert, main.js wiring lines leave with it. Zero shared-system edits in 9a means zero revert conflicts expected.
