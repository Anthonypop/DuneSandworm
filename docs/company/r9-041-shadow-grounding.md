# r9-041 shadow grounding: cascades, depth material, visibility toggling

## Verdict

Keep `mesh.isVisible` as the single gate for beauty, shadow cascades, and depth prepass. Babylon 9.18 honours it inside render-target render lists, so one toggle removes the worm from all three passes in the same frame. Keep `WORM_CASCADES = 2`, `shadowBias 0.018`, and `shadowSoftness 1.5`. Change one value: the emerge visibility threshold from `0.015` to `0.40`, shared by both places that test it. Today the worm becomes a shadow and prepass caster while its head still sits 3.79 m under the sand, and it keeps casting for about 1.6 s after release. The `0.40` threshold keeps every pass off until the head is 1.03 m under the surface and rising, which preserves a buried first visible frame and cuts the ghost-caster window on both press and release.

## Evidence

### One mesh, three registrations

- Beauty mesh created at `src/worm/worm.js:36-39`, `renderingGroupId = 1`, `isVisible = false` at construction.
- Shadow caster registered at `src/worm/worm.js:47-49` with `WORM_CASCADES = 2` from `src/worm/worm.js:15`.
- Prepass caster registered at `src/worm/worm.js:82-93`, wired in `src/main.js:157-158`.
- `ShadowSystem.registerCaster` pushes the same mesh into each cascade render list with a per-cascade depth material (`src/render/shadows.js:153-163`). `DepthPass.registerCaster` does the same for the prepass target (`src/render/depthPass.js:111-115`).
- All three materials set `backFaceCulling = false` (`src/worm/worm.js:62`, `:77`, `:90`), so the closed tube plus mouth funnel write depth from either winding.
- Depth and prepass vertex programs share `wormSkinPoint` with the beauty pass (`src/shaders/wormDepth.vertex.wgsl:12`, `src/shaders/wormPrepass.vertex.wgsl:28`, `src/shaders/lib/worm.wgsl:52-68`), so casters track the spine texture exactly.
- `mesh.alwaysSelectAsActiveMesh = true` with frozen world matrix (`src/worm/wormGeometry.js:96-99`) removes frustum culling from the question. Visibility is the only switch left, which makes its behaviour decisive.

### Babylon honours isVisible inside render targets

- Installed Babylon 9.18, `node_modules/@babylonjs/core/Rendering/objectRenderer.js:584`: the readiness sweep skips any mesh where `!mesh.isVisible`. Line 714 repeats the check when building the active list for intermediate rendering, which covers custom render targets with explicit render lists.
- Beauty pass check sits in `node_modules/@babylonjs/core/scene.pure.js:3889` (`mesh.isVisible && mesh.visibility > 0 && ...`).
- Both cascade targets and the prepass target clear and redraw every frame (`src/render/shadows.js:104-105`, `src/render/depthPass.js:80-81`), so a hidden frame leaves zero stale worm depth behind. Cascade clear colour is far depth 1.0, prepass clear is `DEPTH_FAR`.
- Precedent in tree: character visibility uses the same switch on meshes registered as casters (`src/character/character.js:168-173`, `setVisible` at `:324-329`). Wake does the same (`src/vfx/surfWake.js:145-152`, `:294`).
- Frame order supports same-frame consistency: `worm.update` runs at `src/main.js:264`, `scene.render()` at `src/main.js:270`. Spine upload, visibility toggle, cascade render, prepass render, and beauty render all land inside one frame.

### Cascade coverage fits the riding geometry

- Splits are `[26, 95, 330]` metres at 2048 resolution (`src/render/shadows.js:30-33`).
- Head target sits 13 m ahead of the rider (`src/worm/worm.js:148-152`). Camera distance caps at 11.0 m with a 1.38 surf multiplier (`src/core/camera.js:32`, `:171`), putting the head at most about 28 m from the camera. Cascade 1 covers that range, and cascade 0 covers the default 6.2 m camera (`src/core/camera.js:54`).
- Body length is 63 m (`src/worm/wormGeometry.js:6`). The tail trails toward and past the camera, so every visible station sits inside the 95 m cascade 1 far split while riding. Cascade 2 would add a full tube draw of about 10,370 triangles for texels too coarse to read. Two cascades is the right count.
- Receiving side already samples all three cascades (`src/worm/worm.js:60`, `src/shaders/worm.fragment.wgsl:13-18`, lookup at `:68-71`), so dune shadows fall across the hide at any range. Terrain receives the worm shadow with bias `0.022` (`src/terrain/terrain.js:303-306`). Worm self-receiving bias `0.018` (`src/worm/worm.js:274-275`) sits between character `0.012` and terrain `0.022`, a sane slot for a 2.55 m radius tube whose body cap rises only 0.22 m over the sand (`src/worm/worm.js:191-193`). The receiver-plane gradient plus texel normal offset in `src/shaders/lib/shadowLookup.wgsl:57-73` handles slope acne, so the constant bias only needs to stay small enough to keep the contact shadow attached.

### The threshold is the weak point

- Surf gate: `input.surf` is right-button held (`src/core/input.js:21`, `:70-74`), copied to `surfActive` (`src/character/controller.js:120`), read at `src/worm/worm.js:224`. Emerge eases at rate 2.0 on press and 2.6 on release (`src/worm/worm.js:225-230`).
- Visibility flips at `_emerge > 0.015` (`src/worm/worm.js:145`), with the matching early-out at `src/worm/worm.js:231-235`.
- Station sink follows `y -= (1 - e) * (rad + 2.4)` with smoothstepped `e` (`src/worm/worm.js:194-196`). Head radius 2.55, head top target 1.15 m over ground (`src/worm/worm.js:191`).
- At emerge 0.015: head top is 3.79 m under the sand, yet beauty, both cascades, and prepass all draw the full tube. Terrain casters usually win the depth contest over a buried tube, and grazing-sun silhouette edges plus clipmap edges leave leak paths for a ghost shadow band and ghost prepass depth while the player sees empty sand.
- On release, emerge decays from 1 to 0.015 in about 1.62 s. The head submerges fully near emerge 0.51, so roughly the last 1.1 s casts shadow and prepass depth from a fully buried worm.
- At emerge 0.40: head top is 1.03 m under the sand. First drawn frame stays buried, breach follows near emerge 0.51, press reaches 0.40 in about 0.26 s, release falls to 0.40 in about 0.35 s. The 1.03 m margin absorbs the 0.16 m undulation term (`src/worm/worm.js:205`) and heightfield-versus-rendered-terrain mismatch.
- Warm-up already restores the hidden state: `warmUp` forces emerge 1 for pipeline compile, then sets emerge 0 and `isVisible = false` (`src/worm/worm.js:291-300`). The three warm render frames in `src/main.js:204-209` therefore run with casters off. `reset()` also forces hidden (`src/worm/worm.js:285-290`).

## Exact proposed change

One file, `src/worm/worm.js`. Add a named constant beside `WORM_CASCADES` at line 15 and use it at lines 145 and 231:

```js
const WORM_CASCADES = 2;
const WORM_VISIBLE_EMERGE = 0.40; // head still ~1.0 m under sand at first draw
```

```js
// line 145, inside _upload()
this.mesh.isVisible = this._emerge > WORM_VISIBLE_EMERGE;

// line 231, inside update()
if (this._emerge <= WORM_VISIBLE_EMERGE && !ch.surfActive) {
```

Values held fixed: `WORM_CASCADES = 2`, `shadowBias 0.018`, `shadowSoftness 1.5`, emerge rates 2.0 and 2.6, sink term `(rad + 2.4)`, splits `[26, 95, 330]`. No change to `src/render/shadows.js`, `src/render/depthPass.js`, or any shader. The named constant prevents the two thresholds drifting apart in a later edit, which would reopen a window where beauty and casters disagree.

## Top risk

Pop-in on steep terrain. The 1.03 m burial margin at emerge 0.40 assumes `terrain.heightAt` matches the rendered surface near the head. A sharp crest, deep deformation groove, or a fast downhill where the head target samples lower ground than the sand in front of the camera could expose the tube in the same frame it first draws, reading as a pop instead of a breach. The margin covers the known 0.16 m undulation plus ordinary heightfield error, and breach follows 0.1 s later, so the failure mode is a brief early glimpse on extreme slopes. Mitigation if screenshots show it: drop the constant to 0.35 (head top 1.31 m under, press delay 0.22 s) and retest.

## Test

1. Spawn, touch nothing, screenshot: empty sand, zero worm shadow band, zero dark slab. Console check: `SNOWFLOW.worm.mesh.isVisible === false` and `SNOWFLOW.worm._emerge === 0`.
2. Hold right-click on flat sand at low sun: shadow band appears only as the head breaches, roughly 0.35 s after press, attached to the body cap with zero detached offset. Release: shadow and body submerge together, sand reads clean within about 0.4 s.
3. Repeat press and release on a steep dune face facing the sun, then facing away: watch for ghost shadow on the far slope during the buried phase and for pop-in at first draw.
4. Zoom fully out while surfing (11 m camera): head shadow stays present through the cascade 0 to 1 crossfade near 26 m view distance, with zero flicker band.
5. Toggle debug view to `shadowMap` and `depth` in settings (`src/core/settings.js:111`) while hidden: cascades show terrain only, prepass shows terrain and character only.
