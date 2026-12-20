# r9-045 Shadow grounding: cascades, depth material, visibility toggling

## Verdict

The shadow plumbing is sound and already surf-gated through one flag.
`mesh.isVisible = false` removes the worm from the beauty pass, both shadow
cascades, and the depth prepass in the same frame, because all three render
through Babylon render target textures whose object renderer skips invisible
meshes. No separate caster toggle is needed, and adding one would create a
second source of truth that can drift from the beauty flag.

Two real defects remain in this lane:

1. Visibility is written from six places, and `warmUp()` restores the hidden
   state only on the success path. A rejected `whenReady` promise leaves
   `_emerge = 1` with `isVisible = true`, which matches the gate symptom of a
   worm present at spawn before any right-click.
2. The visible threshold `_emerge > 0.015` turns the casters on while the head
   is still about 3.8 m under the sand. The terrain caster occludes that
   underground depth on flat ground, so the shadow stays hidden there. On a
   sun-facing slope at grazing sun, underground stations can win light-space
   depth past a dune silhouette and throw a detached shadow before the head
   breaches. The prepass likewise writes underground worm depth during that
   window, which TAA and depth of field then read as a real surface wherever
   terrain coverage has a gap.

Fix both inside `src/worm/worm.js` only. Keep `WORM_CASCADES = 2`, keep the
receiver bias and softness values, keep the shared skinning function.

## Evidence

### One flag covers beauty, shadow, and prepass

- `src/worm/worm.js:39` starts the mesh hidden, `src/worm/worm.js:48`
  registers it as a shadow caster for `WORM_CASCADES = 2` cascades
  (`src/worm/worm.js:15`), and `src/worm/worm.js:93` registers the same mesh
  object as a prepass caster. Registration happens once at startup; the
  per-frame gate is purely `isVisible`.
- `src/render/shadows.js:153-163` (`registerCaster`) pushes the mesh into each
  cascade render target list with a per-cascade depth material.
  `src/render/depthPass.js:111-115` does the same for the prepass target.
  Neither system keeps its own visibility state.
- Babylon 9.18 (the version pinned in `package.json`) skips invisible meshes
  inside render targets: `node_modules/@babylonjs/core/Rendering/objectRenderer.js`
  line 584 rejects `!mesh.isVisible` while preparing the render list, and line
  714 requires `mesh.isVisible` before dispatch. So the Anthony order, worm
  only while holding right-click surf, needs exactly one flag flip and the
  shadow plus prepass follow atomically. There is no frame where the body is
  hidden and its shadow still casts, provided the flip happens before render.
  `src/main.js:264` calls `worm.update(...)` inside the frame loop ahead of
  rendering, so that ordering already holds.

### Depth material matches the beauty surface

- Beauty, shadow depth, and prepass vertex shaders all call the shared
  `wormSkinPoint` from `src/shaders/lib/worm.wgsl:19-35`:
  `src/shaders/worm.vertex.wgsl:54`, `src/shaders/wormDepth.vertex.wgsl:12`,
  `src/shaders/wormPrepass.vertex.wgsl:28`. The caster silhouette is therefore
  the same spine-skinned tube the camera sees, mouth funnel and teeth
  included. Shadow grounding cannot drift from the visible body through a
  second placement formula.
- `backFaceCulling = false` on all three materials
  (`src/worm/worm.js:62`, `:77`, `:90`), so the depth pass writes the nearest
  surface of the closed tube from the sun side and the mouth interior casts
  correctly. The depth fragment is the shared `terrainDepth` writer
  (`src/worm/worm.js:71`, `src/shaders/terrainDepth.fragment.wgsl:10`), same
  R32F NDC depth convention as every other caster.
- `src/worm/wormGeometry.js:96-99` sets `alwaysSelectAsActiveMesh = true` and
  freezes the world matrix, so frustum culling against the local 63 m tube
  bounds can never drop the caster from a cascade while the beauty pass draws
  it. That pair of lines is load-bearing for grounding; keep them.

### Cascade coverage fits the worm dimensions

- Splits are 26 m, 95 m, 330 m at 2048 resolution
  (`src/render/shadows.js:31-34`). The head rides 13 m ahead of the rider
  (`src/worm/worm.js:151-153`) and the surf camera sits about 8.6 m behind
  the rider (`src/core/camera.js:54`, `:171`), putting the head near 21.6 m
  from camera, inside cascade 0 with its cross-fade starting at 22.9 m
  (`src/shaders/lib/shadowLookup.wgsl:126-130`). The body under the rider and
  the 63 m tail (`src/worm/wormGeometry.js:6`) fall in cascade 1.
- Cascade 2 exclusion is correct. Receivers blend toward cascade 2 between
  83.6 m and 95 m (`src/shaders/lib/shadowLookup.wgsl:136-140`), where the
  worm contributes nothing, so the far tail shadow fades out across that band
  instead of cutting. The character and wake use the same count of 2
  (`src/character/character.js:38`, `src/vfx/surfWake.js:75`). Raising the
  worm to 3 buys shadow detail past 95 m that the aerial perspective has
  already washed out, at the cost of a third full tube raster per frame.
- Receiver values are already in the family range: worm bias 0.018 m and
  softness 1.5 (`src/worm/worm.js:274-275`), terrain bias 0.022 m and
  softness 1.8 (`src/terrain/terrain.js:303-306`), character bias 0.012 m
  (`src/character/character.js:463`). The normal offset in
  `src/shaders/lib/shadowLookup.wgsl:73` scales with cascade texel size, so
  contact stays attached in cascade 0. Body cap height is only 0.22 m above
  sand along the riding section (`src/worm/worm.js:190-192`), so the visible
  contact shadow is mostly the head, top 1.15 m above sand, plus a thin body
  line. That is a spine height choice, owned by the emergence lane; the
  shadow system faithfully grounds whatever height the spine gives it.

### The two defects

- Six writers of `isVisible`: `src/worm/worm.js:39`, `:140`, `:145`, `:232`,
  `:289`, `:300`. `_upload()` at `:145` derives it from `_emerge`, `update()`
  at `:232` forces it off, and `warmUp()` at `:292-300` sets `_emerge = 1`,
  uploads (flag on), awaits three pipeline compiles, then restores. Any
  rejection in those awaits skips the restore and ships a visible worm at
  spawn with a seeded underground spine, which renders as the reported slab
  once the spine texture holds stale or seeded data. `src/main.js:189` awaits
  `worm.warmUp()` during boot, so this path runs every load.
- Threshold maths: head breach needs `_emerge` near 0.52. At the head station
  the emergence factor is `eRaw = _emerge * 1.35` (`src/worm/worm.js:194`),
  smoothstepped, and sink depth is `(1 - e) * (2.55 + 2.4)` metres against a
  head top of 1.15 m (`src/worm/worm.js:189-196`). Solving
  `(1 - e) * 4.95 = 1.15` gives `e` near 0.77, `eRaw` near 0.70, `_emerge`
  near 0.52. The casters switch on at 0.015, roughly 0.37 s of rise time at
  the current rate 2.0 (`src/worm/worm.js:225-228`) spent casting and
  prepassing from underground. Terrain depth wins that contest on flat
  ground because terrain casts into all three cascades
  (`src/terrain/terrain.js:83`), and terrain prepass registration precedes
  the worm (`src/main.js:126` before `:158`), so the leak needs a slope or a
  coverage gap. Both occur on dunes at low sun, which is the normal playing
  condition.

## Exact proposed change

All edits in `src/worm/worm.js`. No shader, cascade, or material value
changes.

1. Add one visibility writer and route every state change through it:

   ```js
   _applyVisibility() {
     this.mesh.isVisible = this._emerge > 0.45;
   }
   ```

   Threshold 0.45 sits just under the 0.52 head breach point, so casters and
   prepass switch on about 0.05 s before the head breaks the surface at rise
   rate 2.0, and switch off about 0.06 s after the head submerges at sink
   rate 2.6. Perceived timing is unchanged because the worm is underground
   and invisible through the whole 0.015 to 0.45 window today.

2. Remove the `isVisible` writes from `_upload()` (`:140` and `:145`).
   `_upload` keeps its finite scan and texture update, and returns its
   boolean. The non-finite branch sets `this._emerge = 0` and then calls
   `this._applyVisibility()`.

3. In `update()`, replace the early-exit block at `:231-235` condition
   `this._emerge <= 0.015` with `this._emerge <= 0.45 && !ch.surfActive`,
   and replace the direct flag write with `this._applyVisibility()`. Call
   `this._applyVisibility()` once more at the end of `update()` after
   `_upload()`, so the flag always reflects the final `_emerge` of the frame
   before any render target runs.

4. In `reset()` (`:286-290`), replace the direct write with
   `this._applyVisibility()` after `_emerge = 0`.

5. In `warmUp()` (`:291-301`), wrap the awaits so the hidden state restores
   on every path:

   ```js
   async warmUp() {
     this._emerge = 1;
     this.seedSpine();
     this._upload();
     this._applyVisibility();
     this.sync();
     try {
       await whenReady(this.material, "worm material", [this.mesh, false]);
       for (const d of this._depthMats) await whenReady(d, d.name, [this.mesh, false]);
       if (this.prepassMat) await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
     } finally {
       this._emerge = 0;
       this._applyVisibility();
     }
   }
   ```

   Note `_applyVisibility()` after `_upload()` in `warmUp`, since `_upload`
   no longer flips the flag and pipeline compile needs the mesh visible to
   the readiness check. Constructor line 39 keeps its initial
   `isVisible = false` as the pre-first-update state.

6. Keep `WORM_CASCADES = 2` (`:15`), `shadowSoftness 1.5` and
   `shadowBias 0.018` (`:274-275`), and `backFaceCulling = false` on all
   three materials exactly as they are.

## Top risk

The 0.45 threshold couples shadow and prepass timing to the emergence curve
constants at `src/worm/worm.js:189-196` and the rates at `:225`. If another
lane in this round retunes rise rate, sink depth, or head top height, the
threshold must move with it: recompute breach `_emerge` from
`(1 - e) * (radius + 2.4) = topAbove` and set the threshold about 0.07 under
the breach value. Set it too high and the head pops through the sand one or
two frames before its shadow and prepass depth arrive, which reads as a
floating head with a late shadow. Set it at the old 0.015 and the underground
caster window returns. Secondary risk: a future Babylon upgrade changing
render target handling of invisible meshes would silently break the atomic
gate; the test below catches that because shadow presence at spawn is part
of the check.

## Test

1. Spawn, no input, 5 seconds: screenshot shows sand and rider only, no worm
   body, no worm-shaped shadow on the slope ahead, no depth ghost in the
   prepass view if a debug toggle exists. Repeat after forcing a warmUp
   failure (temporarily break a shader name in a throwaway build) and confirm
   the spawn stays clean.
2. Hold right-click on a sun-facing dune slope at low sun: head shadow
   appears within one frame of the head breaking the surface, contact line
   attached to the head base, no detached shadow blob ahead of the breach
   point during the rise.
3. Release right-click while riding: body sinks, shadow and prepass depth
   vanish with the submerging head, nothing casts from underground afterward.
   Toggle right-click rapidly five times and confirm shadow state matches
   body state every cycle with no stuck caster.
4. Ride straight for 30 seconds and look back: tail shadow present through
   cascade 1, fading gradually past roughly 84 m, no hard cut line and no
   acne striping on the worm hide at the terminator.
5. Grep check for the single writer rule: `grep -n "isVisible" src/worm/worm.js`
   returns only the constructor line and `_applyVisibility`.
