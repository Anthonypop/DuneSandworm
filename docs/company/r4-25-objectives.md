# R4-25 Spice Objectives: Added Module Design

Employee 25, step 3g. Design only, zero code edits in this round. Source notes: old tree `docs/company/21-objectives.md`. Gate: step 3g screenshot in Anthony Chrome. Revert point: last green commit before step 3g.

## Line-by-line map of the clean tree parts this touches

- `src/main.js` boot: WebGPU engine, `registerShaders()`, scene with rendering groups 0 sky, 1 opaque, 2 alpha blended, depth clearing disabled between groups 1 and 2, ambient colour black, comment states every material computes its own lighting. Systems construct in order sky, shadows, depth prepass, terrain, character controller, figure, spray, contact, wake, spells, post chain, overlay. Warm-up compiles every pipeline behind the loading screen, then renders 3 real frames so pipelines actually bind, then `spells.finishWarmUp()`.
- `src/main.js` loop: `dt` clamps at 100 ms and reads 0 under `S.freezeTime`. Order runs `character.update`, play area clamp, figure, contact, camera rig, post update, sky, shadows, spells, terrain, figure sync, wake, spray, `scene.render()`, overlay update.
- `src/character/controller.js`: `position` Vector3, `facing` yaw with forward equal to sin(yaw), cos(yaw) in x, z, `speed`, `surf`. `SURF_MAX` is 19.5 m per second, matching the old tuning assumption exactly.
- `src/terrain/terrain.js`: `heightAt(x, z)` exists and delegates to the heightfield. `src/terrain/heightfield.js` clamps the rider to `PLAY_RADIUS` 620 m. The play area is a fixed disc here. The old endless-dunes assumption fails in this tree, and spawn placement needs a radius guard (see module design).
- `src/ui/overlay.js`: debug settings panel only, hidden until F1 or backtick. It builds its own style element and DOM in its constructor, refreshes readouts at 4 Hz, and writes DOM text only when the string changed. There is zero player HUD in the clean tree. `index.html` carries boot screen, no-GPU panel and one hint line.
- `src/core/input.js`: movement keys, pointer lock, spell digits 1 to 5, overlay toggle. Key state stays private, `isDown(code)` is exported. No R key handling exists.
- `src/spells/crystals.js`: the house pattern for added geometry. One data-driven mesh, custom WGSL `ShaderMaterial`, rendering group 1, shadow caster registration, depth prepass material registration, `warmUp()` leaving the mesh standing through the warm-up frames, zero per-frame allocation.
- `src/render/depthPass.js`: custom camera-space depth prepass. Casters register the vertex program they draw with. TAA, depth of field, light shafts and reflections all read this target.
- `src/core/settings.js`: sunlit snow sits around 12 in linear, exposure 0.105, AgX tonemap, bloom strength 0.22. The beauty pass is an HDR pipeline with scene radiance roughly ten times display white.

## Module design: `src/game/objectives.js` (new file, added module)

Game loop carries over from the old notes unchanged in rules and numbers:

- Five spice blooms float ahead of the rider. Collect 12 inside 120 seconds to win. Clock at zero ends the run in the timeup state. R restarts from any state.
- First scatter and every restart: chain at 45, 72, 100, 128, 156 m ahead, cone plus or minus 0.44 radians around facing. Respawn after a collect: 95 to 175 m ahead, bearing plus or minus 0.55 radians. A bloom left over 280 m behind recycles ahead.
- Collect radius 7 m, horizontal only, so a breach arc over a bloom still collects.
- Frame order inside update: collects resolve first, then the clock ticks. Collecting the twelfth spice on the frame the clock hits zero counts as a win. Clock freezes in won and timeup. Markers keep animating and nearest fields keep updating in every state. The loop `dt` already clamps at 0.1 s and reads 0 under freeze time, so pause behaviour comes free from `main.js`.
- Markers: icosahedron core radius 1.7 m floating 2.4 m above `terrain.heightAt(x, z)`, bob, scale pulse, rotation. Beacon column 30 m tall, alpha 0.16, depth write off, rendering group 2, readable over a dune crest. Cores sit in group 1 with the opaque scene.

Three adaptations for this tree:

1. Play radius guard. Every spawn candidate gets checked against a 540 m radius from origin, leaving margin inside the 620 m clamp. A candidate outside the guard rotates its bearing toward the disc centre in 0.3 radian steps until it lands inside, with a final fallback placing the bloom toward the centre at the same distance from the rider. Without this guard, a rider surfing outward near the rim gets blooms past the clamp wall, unreachable, and the run soft-locks.
2. Constructor takes the controller once: `new Objectives(scene, terrain, character, rig)`. The rig is optional and only feeds the compass heading. First scatter runs in the constructor around the rider at origin, so markers stand in the scene during warm-up frames and compile behind the loading screen. The clock starts on the first `update(dt)` call, which only happens inside the run loop after loading completes.
3. Restart key lives inside the module. The module adds its own `keydown` listener for `KeyR` and removes it in `dispose()`. `src/core/input.js` stays untouched, keeping employee 4 territory clean. Keydown fires fine under pointer lock.

API:

```js
import { Objectives } from "./game/objectives.js";

const objectives = new Objectives(scene, terrain, character, rig);
// scene may be null for headless logic tests. rig may be null.

objectives.spice            // collected count
objectives.spiceGoal        // 12
objectives.timeLeft         // seconds remaining, starts at 120
objectives.state            // "playing" | "won" | "timeup"
objectives.nearestBearing   // world yaw toward nearest bloom, atan2(dx, dz)
objectives.nearestDistance  // metres, horizontal

objectives.onEvent = (event) => {};  // "collected" | "won" | "timeup", audio hook for employee 26
objectives.update(dt);       // logic, marker animation, HUD refresh
await objectives.warmUp();   // whenReady on both marker materials
objectives.restart();
objectives.dispose();
```

Internals stay allocation-free per frame: fixed arrays for five blooms, marker meshes and materials created once and reused, DOM text written only on change following the overlay `_txt` pattern. Marker construction sits in one isolated `_buildMarkers()` method, which is the single swap point if the material strategy changes (see risk check). An optional seeded RNG parameter keeps headless logic tests deterministic, same as the old module test approach.

## HUD additions

The module owns its HUD DOM, built in its constructor with its own style element, exactly the way `overlay.js` builds the debug panel. This keeps `index.html` and `src/ui/overlay.js` untouched and clear of employee 22 step 3a reskin work.

Elements, all `pointer-events: none`, z-index 60 (above the hint at 50, below the debug overlay at 80 and the boot screen at 100):

- Top centre bar: `SPICE 3 / 12` and the clock as `1:47`, tabular numerals, letterspaced uppercase matching the hint typography. Clock turns amber under 30 seconds, red under 10.
- Compass chip under the bar: one arrow glyph rotated by `nearestBearing - rig.yaw` wrapped to minus pi to pi, plus nearest distance in metres. Camera-relative heading reads correctly on screen while steering. Facing is the fallback when rig is absent.
- Centre message line: collect flash `+1 SPICE`, end states `Spice gathered. You win.` and `The spice eludes you.`, each with `press R to ride again` under it.
- Bottom hint extension stays out of scope. Employee 22 owns hint text in step 3a. The restart hint rides on the centre message and the top bar title line `COLLECT 12 SPICE` shown until the first collect.

Refresh cadence: compass rotation every frame (one transform write), clock text when the displayed second changes, spice text on collect, message on state change. Colour palette waits for step 2 and 3a direction. Design values here: warm orange accent `#ff9a3c` on dark translucent backing, readable over bright sand and sky alike. Final values get set at integration against the step 2 palette screenshot.

## Stock material risk check

The old module used Babylon stock materials: `MeshBuilder` icosahedron and cylinder with unlit emissive `StandardMaterial`, `disableLighting` true. Checked against this tree:

- Zero stock materials exist in `src/`. Grep finds no `StandardMaterial`, no `MeshBuilder`, no `disableLighting`. Every material is a custom WGSL `ShaderMaterial` registered in `src/shaders/registry.js`. The scene has no stock lights and ambient is black.
- Brightness mismatch is the biggest risk. Sunlit snow sits around 12 in linear and exposure is 0.105. A stock emissive colour of 1.0 orange lands roughly twelve times dimmer than the sand around it, reading as a dark rust blob after AgX. The fix inside the stock route: scale emissive colour values into the 12 to 20 range, which `Color3` accepts, and tune one constant against the step 3g screenshot. Bloom then catches the core, which is the desired glow.
- Depth prepass absence. Stock meshes never register with `DepthPass`, so marker pixels carry terrain depth behind them. TAA reprojection, depth of field and light shafts treat the marker as background. The core is small and the artefact is minor ghosting at edges. The 30 m beacon column covers more pixels and carries the larger share of this risk. Alpha group 2 surfaces such as water and spray already live outside the prepass, so precedent exists.
- Fog absence. Custom materials apply aerial perspective manually from settings. Stock materials get Babylon scene fog, which this scene never enables. Markers at 95 to 175 m will read slightly crisper than the dunes around them. For a glowing objective marker, extra readability is arguably a feature. Judge on the screenshot.
- Shadows. Markers cast nothing and receive nothing. A floating emissive core needs neither. Accept.
- Warm-up. `main.js` compiles everything behind the loading screen, and the crystal notes record a 156 ms hitch when a pipeline first binds during play. Stock materials need the same treatment: `warmUp()` awaiting `whenReady` from `src/core/gpuUtil.js`, markers visible through the three warm-up frames. The constructor scatter already guarantees visibility.
- Bundle and compile path. Importing `MeshBuilder` and `StandardMaterial` pulls Babylon stock shader chunks into the bundle for the first time in this tree, on WebGPU, at pinned Babylon 9.18. Build size grows and a new shader compile path runs at boot. Both are measurable at integration: build output size before and after, plus console clean in Anthony Chrome.
- Failure containment. Mesh creation sits in try and catch with a console warning, following the old module. A material failure degrades visuals while score, timer and HUD keep working, and the screenshot gate catches it before merge.

Recommendation: ship step 3g on the stock route first, emissive scaled to HDR range, because the diff is one new file plus five lines in `main.js`, and the screenshot gate is the exact instrument that judges brightness, fog pop and ghosting. Fallback if the screenshot fails: custom WGSL following the crystals pattern, one data-driven mesh for five cores plus one for five beacons, positions in a small raw texture, bob and pulse in the vertex shader, flat HDR orange fragment with manual aerial fog, prepass material reusing the shared `prepass` fragment, two new `.wgsl` files plus registry lines. The fallback costs a bigger diff and touches `registry.js`, so it waits for evidence.

## Smallest integration diff

New file: `src/game/objectives.js`, the whole module including HUD DOM and styles.

Edits to `src/main.js`, five lines total:

```js
import { Objectives } from "./game/objectives.js";
// after spells.registerPrepass(depthPass); and before rig.groundAt:
const objectives = new Objectives(scene, terrain, character, rig);
// in warm-up, after spells.warmUp(...):
await objectives.warmUp();
// in the loop, right after terrain.heightfield.clampToPlayArea(character.position);
objectives.update(dt);
// in the SNOWFLOW debug export object, add: objectives,
```

Zero edits to `index.html`, `src/ui/overlay.js`, `src/core/input.js`, `src/shaders/registry.js`, settings, or any existing system. Update placement after the play area clamp means collect checks read the final rider position for the frame, and marker animation lands before `scene.render()`.

One flag for CEO and diff guard: COMPANY.md records old broken-tree extras still sitting in the GitHub repo, including `src/game`. A local `src/game/objectives.js` may land on top of a leftover file at the same path on push. Expect a full replace at that path and confirm the pushed content matches the new module before the screenshot gate.

## Verification plan at integration

- `node --check src/game/objectives.js`.
- Headless logic test with scene null: initial state, first scatter distances and bearings, spawn guard near the rim facing outward, timer tick, eleven collected events then won at 12, clock frozen after win, restart reset, full clock burn to timeup, dispose removes listener and DOM.
- `npm run build` passes, bundle size delta recorded.
- Screenshot gate in Anthony Chrome: markers visible and glowing over a crest at distance, HUD bar and compass readable, collect one bloom and watch count plus respawn, R restart resets, win and timeup messages reachable in a shortened test run via console (`SNOWFLOW.objectives`).

## Open questions for CEO

- Compass heading source: camera yaw (proposed) or rider facing (old module behaviour).
- HUD accent colour final value waits on step 2 palette. Orange proposed here as a placeholder constant.
- Whether the clock should pause while pointer lock is released. Current design keeps it running, matching the old module.