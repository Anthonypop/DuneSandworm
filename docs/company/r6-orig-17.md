# R6 Orig-17: Step 9 Spice Loop and HUD

Verdict: approve Step 9 with the small diff below. Custom WGSL markers only. Timer starts on first click after boot. Sim dt stays untouched.

## Teach-back: original Snow Flow code

- Original scene has zero stock lights. `src/main.js:97` sets black ambient. Comment says each material computes its own lighting. Sun, sky, shadow and fog values reach shaders as uniforms from JS.
- Each original material is a custom `ShaderMaterial` with WGSL. Spray at `src/vfx/particles.js:117` and crystals at `src/spells/crystals.js:98` show the recipe: registry shader names, `attributes`, `uniforms`, `samplers`, `shaderLanguage: ShaderLanguage.WGSL`.
- Registry at `src/shaders/registry.js` maps `<name>VertexShader` and `<name>PixelShader` into `ShaderStore.ShadersStoreWGSL`. `registerShaders()` runs before materials exist.
- Alpha recipe is a set of three: option `needAlphaBlending: true`, `mat.alphaMode = Constants.ALPHA_COMBINE`, `mat.needAlphaBlending = () => true`. Spray adds `mat.disableDepthWrite = true`. ShaderMaterial spelling is `disableDepthWrite`.
- Groups carry order: sky 0, opaque 1, alpha 2. Depth clear stays off between groups, so group 2 tests against group 1 depth.
- Boot warms each system behind the loading screen. `src/core/gpuUtil.js:20` `whenReady` polls `isReady`, rejects at 25 s, and names the failing material. Main then renders 3 real frames at lines 195 to 198 so pipelines bind. `spells.finishWarmUp()` runs after those frames.
- Original loop starts before any click. Click in `src/core/input.js:46` only asks for pointer lock. Original code has no started flag and no timer. Copying that flow plus a timer makes the clock run early.
- Original dt at `src/main.js:212` is real frame dt, clamped at 100 ms, zero under `S.freezeTime`. Controller at `src/character/controller.js:142` divides by `h`. Feeding dt 0 into the sim gives NaN acceleration, lean, carve and camera roll. HUD is DOM, so HUD can stay live over a black canvas.
- Terrain lib warns at `src/shaders/lib/terrain.wgsl:219`: `scour` gets used since `patch` is a reserved WGSL word.

## Current clean tree state

- Clean tree sits at Step 2 palette. `src/` has five palette files changed against `~/workspace/snowflow-reference`. No `src/game/` folder exists yet. No HUD, no objectives, no started flag.
- Prior notes agree on loop values: 5 blooms, collect 12 in 120 s, radius 7 m, first chain 45, 72, 100, 128, 156 m, respawn 95 to 175 m inside plus or minus 0.55 rad, recycle past 280 m. Sources: r4-25, r5-21, r5x-e04.
- Prior notes also agree on the fix shape: one small WGSL pair, warmUp for each marker material, HUD hidden until start. Sources: r5-18, r5-21.

## Exact proposed small diff

### New file: `src/shaders/spice.vertex.wgsl`

Old value: file absent. New value:

```wgsl
attribute position: vec3f;
uniform worldViewProjection: mat4x4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.position =
        uniforms.worldViewProjection * vec4f(vertexInputs.position, 1.0);
}
```

### New file: `src/shaders/spice.fragment.wgsl`

Old value: file absent. New value:

```wgsl
uniform glowColor: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    fragmentOutputs.color = uniforms.glowColor;
}
```

Colour values above 1.0 pass into the HDR target and feed bloom. Exposure stays 0.105. Core colour starts at `(6.0, 2.2, 0.5, 1.0)`. Beacon colour starts at `(3.0, 1.1, 0.25, 0.16)`. Screenshot gate judges both values.

### Edit: `src/shaders/registry.js`

Line area: imports near crystal imports, `SHADERS` map near crystal entries.

Old value: no spice import, no spice entry.
New value: add two imports and two entries, crystal pattern.

```js
import spiceVert from "./spice.vertex.wgsl?raw";
import spiceFrag from "./spice.fragment.wgsl?raw";
// in SHADERS:
spiceVertexShader: spiceVert,
spicePixelShader: spiceFrag,
```

### New file: `src/game/objectives.js`

Old value: file absent. New value: one module, HUD DOM included, overlay pattern for style and text writes.

Fixed spec:

- Export `Objectives`. Constructor takes `(scene, terrain, character)`. Scene may be null for headless logic tests. Mesh and HUD build steps guard on null.
- Constants: `ACTIVE_BLOOMS 5`, `SPICE_GOAL 12`, `TIME_LIMIT 120`, `COLLECT_RADIUS 7`, first distances `[45, 72, 100, 128, 156]`, respawn 95 to 175 m, cone half angle 0.55 rad, recycle 280 m, spawn guard radius 540 m inside play radius 620 m.
- Fields: `spice`, `spiceGoal`, `timeLeft` starting at 120, `state` as `playing`, `won` or `timeup`, `nearestBearing`, `nearestDistance`, `onEvent` hook.
- Methods: `start()`, `update(dt)`, `warmUp()`, `restart()`, `dispose()`.
- Markers: 5 cores in group 1, 5 beacons in group 2. Core is a hand built octahedron mesh, radius 1.7 m, centre 2.4 m above `terrain.heightAt(x, z)`. Beacon is a hand built open cylinder, 30 m tall. Geometry comes from `Mesh` plus `VertexData` in this file. Zero `MeshBuilder` import. Zero stock material import.
- Materials: two shared materials total. Core material opaque. Beacon material blended with the alpha trio plus `disableDepthWrite = true`. Each material uses `{ vertex: "spice", fragment: "spice" }`, `attributes: ["position"]`, `uniforms: ["worldViewProjection", "glowColor"]`, WGSL language flag. Each gets one preallocated `Vector4` via `setVector4("glowColor", vec)`. Pulse changes mesh scale and beacon alpha value in the vec. Nearest bloom reads brighter through scale, so shared materials stay safe.
- Constructor scatters blooms and writes mesh positions at once. Markers stand at real spots during warm-up frames. Origin stack stays out of the build.
- `warmUp()` awaits `whenReady(coreMat, "spice core", [coreMesh0, false])` and `whenReady(beaconMat, "spice beacon", [beaconMesh0, false])`. Null scene returns at once.
- HUD: one fixed root, z-index 40, `pointer-events: none`, hidden at build. Children: spice count top left, timer top centre, message centre. Text writes happen on change only. `start()` shows HUD and sets message `Collect 12 spice blooms`. Timer text starts at `2:00`.
- `update(dt)` order: collect check first, clock second. Twelfth collect on the final frame wins. Clock ticks only while `state` is `playing` and `dt` is above 0. Marker bob uses an internal time sum. Division by dt stays out of this file. R key restarts from each state, listener removed in `dispose()`.
- Spawn guard: candidate radius from origin stays under 540 m. Candidate outside guard rotates bearing toward centre in 0.3 rad steps, fallback places bloom toward centre at the same distance.

### Edit: `src/main.js`

| Line area | Old value | New value |
|---|---|---|
| Imports, after line 35 | no objectives import | `import { Objectives } from "./game/objectives.js";` |
| After line 158, `spells.registerPrepass(depthPass);` | no objectives build | `const objectives = new Objectives(scene, terrain, character);` |
| Warm-up, after line 183 `spells.warmUp(...)` | no objectives warm-up | `await objectives.warmUp();` |
| Run loop head, lines 204 to 205 | `let prev`, `let time` only | add `let started = false;` and `let bootReady = false;` plus click listener below |
| Loop body, after line 223 clamp | no objectives update | `objectives.update(started ? dt : 0);` |
| After line 285 `await loading.done();` | nothing | `bootReady = true;` |
| Debug export, lines 288 to 292 | no objectives field | add `objectives,` |

Click listener, placed with the started flag:

```js
canvas.addEventListener("click", () => {
    if (!bootReady || started) return;
    started = true;
    prev = performance.now();
    objectives.start();
});
```

Key rule in this diff: `dt` for character, figure, camera, spells, terrain, wake and spray stays byte identical. Started flag gates objectives only. Pre-click frames pass 0 into objectives, and objectives treats 0 as clock frozen plus markers still. Sim keeps real dt each frame, so NaN path stays closed.

## Risks

- NaN dt: top risk. Any gate feeding dt 0 into `character.update` divides by zero at controller line 142 and poisons camera roll. Diff above keeps sim dt untouched. Review check: grep the diff for `gameDt` and for `dt` edits in main. Both must come back empty outside the objectives line.
- Reserved WGSL words: `patch`, `filter`, `pass`, `sample`, plus `type`, `match`, `move`, `final`, `common` stay banned as identifiers. Spice shaders use `position`, `worldViewProjection`, `glowColor` only. Grep both new files for the banned list before build.
- Stock materials: `StandardMaterial`, `PBRMaterial`, `disableLighting` and stock lights stay out. Grep `src/game/` and `src/main.js` for those strings. Expected count is zero. Emissive stock colour also reads dim at exposure 0.105, so HDR WGSL colour solves brightness and compile path in one move.
- warmUp: skipping `objectives.warmUp()` moves first compile into live frames and hides WGSL errors until play. Markers must stand visible through the 3 warm-up frames. Hiding HUD pre-click is DOM only and stays safe. Hiding marker meshes pre-click would break pipeline binding, so meshes stay visible from boot.
- Uniform contract: JS uniforms list, WGSL declarations and setter name must match exactly: `worldViewProjection`, `glowColor`. A mismatch gives a material that never readies, and `whenReady` names it at boot. That failure mode is loud and safe.
- Depth prepass: markers skip prepass registration. TAA and DoF read terrain depth at marker pixels. Core is small. Beacon covers more pixels and may ghost at edges. Screenshot gate judges. Prepass material is a later step if ghosting shows.
- Timer edge: click during loading must stay inert. `bootReady` guard covers it. Pointer lock failure still starts the run on click, matching the assignment rule. R restart before start stays inert since HUD stays hidden and clock stays frozen; restart resets values only.
- Play radius: spawns past the 620 m clamp would soft-lock the run. 540 m guard plus centre fallback covers rim riding.

## Screenshot gate criteria

Player POV shots in Anthony Chrome, in order:

1. Title shot after boot, before click: desert and character visible, spice chain visible ahead, HUD absent, scene lit. Black canvas fails the gate.
2. Same view 10 s later, still before click: timer still absent, chain unmoved in count. Any HUD or clock motion fails.
3. First click shot: HUD visible, spice `0 / 12`, timer `2:00` or `1:59`, pointer locked.
4. Ride shot 5 s after click: timer near `1:55`, speed feel normal, camera level, track forming. Rolled or black frame fails.
5. Collect shot: ride through first bloom, count reads `1 / 12`, bloom respawns ahead with beacon visible over the crest.
6. Beacon shot at 100 m plus: beacon readable, core glowing, halo edges clean, ghosting absent or minor.
7. End shot via console test run: win message or timeup message visible, R restart returns count `0 / 12` and timer `2:00`, clock frozen until next click state stays as designed for restart mid run.
8. Console clean through boot and collect. Zero WGSL errors, zero `whenReady` timeout text.

Build checks before shots: `node --check src/game/objectives.js`, `npm run build` passes, grep counts for stock material strings equal zero, banned WGSL words absent from spice shaders.

## Revert point

Revert to the last green commit before Step 9 lands. Known green anchors: Step 1 exact copy `25e6800`, Step 2 palette `538e17a703ab8973c19e855560089c2146c9404b`. Step 9 gets its own commit and push. Any gate failure reverts that one commit. Files in the revert set: two spice shaders, registry lines, `src/game/objectives.js`, main wiring lines.
