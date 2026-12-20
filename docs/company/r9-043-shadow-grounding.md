# r9-043 shadow grounding

## Verdict

The shadow plumbing is sound and the surf gate already controls every pass through one flag. Two grounding defects remain. First, the worm starts casting roughly 0.4 s before any part of it breaks the sand surface, so a detached shadow band can arrive ahead of the body and linger after release. Second, the worm casts into cascades 0 and 1 only, so its shadow fades out across the 83.6 m to 95 m receiver blend band and vanishes past 95 m. Fix the caster activation timing in the depth and prepass vertex shaders, and raise the cascade count to 3. Keep `mesh.isVisible` as the single surf gate.

## Evidence

- Surf gate chain: right button sets `input.surf` (`src/core/input.js:70`, cleared at `:74` and `:111`), the controller copies it to `surfActive` (`src/character/controller.js:120`), and the worm eases `_emerge` toward it at rate 2.0 rising and 2.6 falling (`src/worm/worm.js:224-230`). Visibility flips at `_emerge > 0.015` (`src/worm/worm.js:145`, early out at `:231-235`), and spawn plus warm-up both end hidden (`src/worm/worm.js:39`, `:299-300`).
- One flag covers beauty, shadow, and prepass. The worm registers as a shadow caster at `src/worm/worm.js:47-49` and as a prepass caster at `src/worm/worm.js:82-94`; both systems push the same mesh into render target render lists (`src/render/shadows.js:153-163`, `src/render/depthPass.js:111-115`). In the installed Babylon build, `ObjectRenderer._prepareRenderingManager` skips meshes failing `mesh.isEnabled() && mesh.isVisible` when building intermediate render lists (`node_modules/@babylonjs/core/Rendering/objectRenderer.js:714`), and `_evaluateActiveMeshes` applies the same check for the beauty pass (`node_modules/@babylonjs/core/scene.pure.js:3889`). Toggling `isVisible` therefore removes the worm from all three passes in the same frame. Separate caster toggling adds risk with zero gain.
- Early caster activation: station height follows `y = groundY + topAbove - rad` minus an emergence sink of `(1 - e) * (rad + 2.4)` (`src/worm/worm.js:190-196`), with head `topAbove` 1.15 m and head radius about 2.55 m. The head cap breaks the surface once the sink drops under 1.15 m, which solves to `_emerge` near 0.57. Casting starts at `_emerge` 0.015, reached almost instantly, and `_emerge` 0.57 arrives about 0.42 s after the press at rate 2.0. During that window the full 63 m tube (`src/worm/wormGeometry.js:6`) sits under the sand while writing depth into cascades 0 and 1. At the default 13 degree sun (`src/core/settings.js:22`) light travels near horizontal, so a buried tube on a lee slope can win depth against terrain behind it along the light ray and print a shadow band offset from any visible body. The same window runs in reverse on release for about 0.33 s at rate 2.6.
- Cascade coverage: `WORM_CASCADES = 2` (`src/worm/worm.js:15`) against splits of 26, 95, and 330 m (`src/render/shadows.js:33`). Receivers blend cascade 1 into cascade 2 from 83.6 m (`src/shaders/lib/shadowLookup.wgsl:136-141`), and cascade 2 holds terrain depth only, so the worm shadow halves across the blend and ends at 95 m. Normal framing keeps the body inside 65 m (camera distance cap 11 m at `src/core/camera.js:32`, surf stretch 1.38 at `:171`, head 13 m ahead at `src/worm/worm.js:151`), so this bites during wide orbit shots and any future camera pullback. Character, wake, and crystals also use 2 cascades, and each of those casters spans a few metres. The worm spans 63 m, which earns the third cascade.
- Depth material parity is correct. Beauty, depth, and prepass all place vertices through the shared `wormSkinPoint` (`src/shaders/worm.vertex.wgsl:21`, `src/shaders/wormDepth.vertex.wgsl:12`, `src/shaders/wormPrepass.vertex.wgsl:14`, defined in `src/shaders/lib/worm.wgsl:19-35`), all three materials disable back face culling (`src/worm/worm.js:62`, `:77`, `:90`), and the depth fragment writes NDC z as R32F (`src/shaders/terrainDepth.fragment.wgsl:10`). Shadow shape and beauty shape agree by construction. Spine texture upload happens in `worm.update` before `scene.render` (`src/main.js:264-270`), and cascade matrices refresh earlier in the same frame (`src/main.js:250`, applied at `src/render/shadows.js:349-354`), so casters use current spine data with current matrices.
- Receiving values sit in family with the rest of the scene. Worm shadow bias 0.018 and softness 1.5 (`src/worm/worm.js:274-275`) sit between character 0.012 and snow 0.022, and the lookup adds a 1.5 texel normal offset plus receiver plane gradient (`src/shaders/lib/shadowLookup.wgsl:59`, `:73`). The flat black read at spawn traces to the body sitting overhead in view with its sun side away from camera, and the surf gate plus head placement fix that upstream. Bias changes would trade acne against peter-panning on a cap standing only 0.22 m proud mid-body (`src/worm/worm.js:191-192`), which weakens the contact line grounding depends on. Leave bias and softness untouched.

## Exact proposed change

In `src/worm/worm.js`:

1. Line 15: `const WORM_CASCADES = 3;`
2. Add `"wormEmerge"` to the depth material uniforms at line 73 and the prepass material uniforms at line 87.
3. In `sync()` at lines 282-283, set `wormEmerge` from `this._emerge` on every depth material and the prepass material, beside the existing `wormCount` and `wormTime` writes.

In `src/shaders/wormDepth.vertex.wgsl` and `src/shaders/wormPrepass.vertex.wgsl`:

4. Declare `uniform wormEmerge: f32;`
5. After computing clip position, collapse it while the body remains buried:

```wgsl
if (uniforms.wormEmerge < 0.55) {
    vertexOutputs.position = vec4f(2.0, 2.0, 2.0, 1.0);
}
```

The 0.55 threshold sits just under the 0.57 head breach point, so the shadow and the prepass silhouette switch on as the head cap breaks the surface, and switch off as it submerges. Beauty rendering keeps the current 0.015 gate, preserving the smooth rise. Cost is one extra depth draw of about 10k triangles into cascade 2 per frame while surfing, plus one uniform write per caster material.

## Top risk

The 0.55 threshold keys on `_emerge`, a global value, while breach timing varies per station and per slope. On a steep dune face the head can break the surface earlier than 0.57 relative to local ground, leaving a visible cap with no shadow for a few frames. The window is short at rate 2.0 and the cap is small during it, so the artefact reads as a soft arrival. If screenshots show a shadowless cap, lower the threshold to 0.45 and retest; going lower reopens the detached band window.

## Test

1. Spawn, hold nothing for 5 s, screenshot: no worm, no worm shadow band, no prepass silhouette in a DOF toggle check.
2. Hold right-click and capture frames at roughly 0.2 s, 0.45 s, and 1.0 s after the press: no shadow before the head cap appears, shadow present from the first visible cap frame, contact line attached under the body at full emergence.
3. Release right-click and capture at 0.2 s and 0.6 s: shadow gone once the head submerges, sand clean after.
4. Zoom to maximum distance, orbit to view the full body length, and confirm shadow continuity along the tail. Repeat with the camera pulled back through the debug controls past 95 m receiver distance and confirm the tail shadow persists through cascade 2.
5. Confirm frame cost change in the perf overlay stays within noise while surfing.
