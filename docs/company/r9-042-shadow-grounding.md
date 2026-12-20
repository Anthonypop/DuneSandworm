# R9-042 Shadow Grounding

## Verdict

Keep `mesh.isVisible` as the single gate for beauty, shadow cascades, and the depth prepass. Raise its emergence threshold from `0.015` to `0.48`, and register the worm in all three cascades. The first change stops a fully buried tube from entering every pass for roughly 1.5 seconds after release. The second change keeps its contact shadow attached through the 83.6 m to 95 m cascade cross-fade and beyond 95 m.

## Evidence

- Surf input already reaches the worm through one chain: right button sets `input.surf` at `src/core/input.js:70` and clears it at `src/core/input.js:74`; the controller copies it to `surfActive` at `src/character/controller.js:120`; `Sandworm.update` eases `_emerge` toward that state at `src/worm/worm.js:224-230`.
- The worm starts hidden at `src/worm/worm.js:39`, registers as a shadow caster at `src/worm/worm.js:47-49`, and registers as a prepass caster through `src/worm/worm.js:83-94` plus `src/main.js:157-158`.
- Babylon render targets honour that same flag. The installed Babylon 9.18 object renderer skips a mesh when `mesh.isVisible` is false in its readiness walk at `node_modules/@babylonjs/core/Rendering/objectRenderer.js:584` and again when dispatching render-target meshes at `node_modules/@babylonjs/core/Rendering/objectRenderer.js:714`. Cascade targets collect casters through `renderList` at `src/render/shadows.js:153-163`. The prepass target does the same at `src/render/depthPass.js:111-114`. One flag therefore removes the worm from beauty, shadow, and prepass in the same frame. Frame order supports that result: `worm.update` runs at `src/main.js:264`, before `scene.render()` at `src/main.js:270`.
- Current threshold `0.015` at `src/worm/worm.js:145` and `src/worm/worm.js:231` turns the mesh on while the whole animal sits underground. Spine height math at `src/worm/worm.js:185-196` sinks each station by `(1 - e) * (rad + 2.4)`. At `_emerge = 0.015`, the highest point of the tube sits about 2.83 m below `terrain.heightAt` ground, and the head top sits about 3.79 m below ground. Press rate `2.0` at `src/worm/worm.js:225` crosses `0.015` in about 8 ms. Release rate `2.6` takes about 1.51 s to fall from head submergence near `_emerge = 0.509` down to `0.015`. During that tail, beauty fragments, cascade depth fragments, and prepass fragments all run for geometry the terrain should hide. Terrain depth usually masks the result in the shadow map and prepass, since both targets own depth buffers at `src/render/shadows.js:95` and `src/render/depthPass.js:68`, and terrain casts into every cascade at `src/terrain/terrain.js:83`. The cost and the leak risk remain: clipmap cracks, grazing dune silhouettes at the default 13 degree sun in `src/core/settings.js:19-23`, and PCSS blocker samples near a crest can all expose depth from a caster with zero visible surface.
- Threshold `0.48` lands just before surface break. Solving the station math in `src/worm/worm.js:185-196` against the radius profile in `src/worm/wormGeometry.js:10-13`, including worst-case undulation amplitude from `src/worm/worm.js:205`, gives a highest tube point about 0.13 m below ground at `_emerge = 0.48`, about 0.04 m below ground at `0.49`, and about 0.05 m above ground at `0.50`. The bulge at arc 1.2 m with radius 2.75 m sets that limit. First visible frame therefore precedes breakthrough by roughly 29 ms on press, and the hide frame on release follows submergence with the tube already below ground. Emergence animation stays intact from surface break onward.
- Cascade coverage has a real gap. `WORM_CASCADES = 2` at `src/worm/worm.js:15` casts into cascades 0 and 1. Splits sit at 26 m, 95 m, and 330 m at `src/render/shadows.js:29-33`. Receivers cross-fade from cascade 1 into cascade 2 between 83.6 m and 95 m view distance at `src/shaders/lib/shadowLookup.wgsl:133-141`, then read cascade 2 alone at `src/shaders/lib/shadowLookup.wgsl:143-146`. The worm writes nothing into cascade 2, so its shadow fades through that band and vanishes past 95 m even while the 63 m body from `src/worm/wormGeometry.js:6` still crosses the frame. The skip rationale in `src/render/shadows.js:145-152` fits a two-metre character at roughly two texels wide in cascade 2. A 5.5 m diameter head spans roughly seventeen 32 cm texels, so the worm shadow stays legible there.
- Depth fidelity needs no repair. Beauty, depth, and prepass all place vertices through `wormSkinPoint`: `src/shaders/worm.vertex.wgsl:21`, `src/shaders/wormDepth.vertex.wgsl:12`, and `src/shaders/wormPrepass.vertex.wgsl:14`, with the shared function at `src/shaders/lib/worm.wgsl:19-34`. All three materials disable back-face culling at `src/worm/worm.js:62`, `src/worm/worm.js:77`, and `src/worm/worm.js:90`, so the shadow silhouette matches the drawn silhouette, mouth funnel and teeth included. Receiver values already favour contact: worm bias `0.018` and softness `1.5` at `src/worm/worm.js:274-275`, terrain bias `0.022` and softness `1.8` at `src/terrain/terrain.js:303-306`, plus the texel-scaled normal offset at `src/shaders/lib/shadowLookup.wgsl:73`. Leave those values alone in this commit.
- Warm-up stays safe under the new threshold. `warmUp` forces `_emerge = 1`, uploads, compiles, then restores `_emerge = 0` and `isVisible = false` at `src/worm/worm.js:291-300`. Pipeline compilation keeps its visible frame behind the loading screen.

## Exact proposed change

One file, `src/worm/worm.js`, three value edits:

```diff
 const STATIONS = 96;
-const WORM_CASCADES = 2;
+const WORM_CASCADES = 3;
+const EMERGE_VISIBLE = 0.48;
```

```diff
-    this.mesh.isVisible = this._emerge > 0.015;
+    this.mesh.isVisible = this._emerge > EMERGE_VISIBLE;
```

```diff
-    if (this._emerge <= 0.015 && !ch.surfActive) {
+    if (this._emerge <= EMERGE_VISIBLE && !ch.surfActive) {
```

No shader edit. No material edit. `registerCaster` already loops to the requested cascade count at `src/render/shadows.js:153-163`, `sync` already pushes uniforms to every depth material in `_depthMats` at `src/worm/worm.js:282`, and the beauty material already binds `cascade2` at `src/worm/worm.js:64-65`. Extra cost equals one more depth draw of the worm mesh, about 10,370 triangles, into a 2048 cascade target.

## Top risk

Rendered terrain can sit below `terrain.heightAt` where fine displacement or a carved surf groove lowers the drawn surface. That gap eats the 0.13 m margin at threshold `0.48` and could show a sliver of head cap one frame early, or hide the last sliver one frame late on release. The head rides 13 m ahead of the rider at `src/worm/worm.js:150-157`, away from the carved groove under the board, which limits exposure. Screenshot review at breakthrough decides whether `0.48` holds or drops to `0.46` for a 0.30 m margin.

## Test

1. Spawn with no surf input. Screenshot the opening frame and confirm zero worm surface, zero worm shadow on the sand, and clean post effects around the rider silhouette.
2. Hold right-click from a standstill on flat sand, sun raking across the facing direction. Capture frames at press, breakthrough, and full ride. Confirm the head breaks the surface with its shadow already attached at the sand line, with zero dark blob arriving ahead of the head.
3. Release right-click at speed. Confirm the shadow shrinks with the sinking body and disappears as the head submerges, with zero lingering shadow patch during the following two seconds.
4. Ride away from camera, then orbit until the head and its shadow sit past 95 m view distance. Confirm the shadow stays present through the 83.6 m to 95 m band and beyond, matching the visible body.
5. Repeat press and release on a dune crest with the sun behind the crest. Confirm zero phantom shadow spills down the shaded face before breakthrough.
