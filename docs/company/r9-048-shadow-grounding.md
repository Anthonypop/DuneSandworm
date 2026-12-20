# R9-048 Shadow grounding

## Verdict

Keep the current shadow and prepass architecture. Keep permanent caster
registration, keep `WORM_CASCADES = 2`, and gate every pass through the single
`mesh.isVisible` flag. Change only the emergence threshold that flips that
flag, from `0.015` to `0.45`. The present threshold turns the beauty mesh,
both cascade casters, and the prepass caster on while the head top still sits
about 3.8 m under the sand. A `0.45` threshold turns them on with the head top
about 0.54 m under the sand, so the contact shadow arrives just ahead of the
breach and grounds the emergence. Release hides all three passes at the same
point on the way down, shortly after the head submerges.

## Evidence

- One mesh feeds all three passes. `src/worm/worm.js:35-39` builds the mesh,
  assigns the beauty material, and starts it invisible.
  `src/worm/worm.js:47-49` registers that same mesh as a shadow caster for
  `WORM_CASCADES = 2` cascades (`src/worm/worm.js:15`).
  `src/worm/worm.js:82-94` registers the same mesh with the depth prepass.
- Babylon skips invisible meshes inside render target lists. The installed
  `@babylonjs/core` ObjectRenderer checks `mesh.isVisible` before pushing a
  mesh into the active list for an intermediate render
  (`node_modules/@babylonjs/core/Rendering/objectRenderer.js:714`), and the
  readiness walk has the matching guard at line 584. The cascade targets and
  the prepass target both render through this path:
  `src/render/shadows.js:153-163` pushes the mesh into each cascade
  `renderList` with a per-cascade material, and
  `src/render/depthPass.js:111-115` does the same for the prepass target.
  One flag therefore hides beauty, shadow, and prepass together. Separate
  caster toggling or renderList removal adds state with no gain.
- Frame order supports the gate. `src/main.js:264` runs `worm.update(...)`
  and `src/main.js:270` calls `scene.render()`, so the visibility decision
  lands before the cascade, prepass, and beauty renders of the same frame.
  Shadow matrices refit earlier at `src/main.js:250`, and `worm.sync()` at
  `src/worm/worm.js:260-283` uploads cascade data plus depth and prepass
  uniforms every frame, including hidden frames, so the first visible frame
  carries current values.
- Depth geometry matches beauty geometry. Beauty, shadow depth, and prepass
  all place vertices through `wormSkinPoint` in
  `src/shaders/lib/worm.wgsl:19-35`. The depth vertex shader calls it at
  `src/shaders/wormDepth.vertex.wgsl:12`, the prepass vertex shader at
  `src/shaders/wormPrepass.vertex.wgsl:14`. The shadow silhouette and the
  drawn silhouette come from one spine texture, so contact alignment holds by
  construction. `backFaceCulling = false` on all three materials
  (`src/worm/worm.js:62`, `src/worm/worm.js:77`, `src/worm/worm.js:90`) keeps
  the mouth funnel and teeth in every pass.
- Two cascades cover the worm. Cascade splits are 26, 95, and 330 m
  (`src/render/shadows.js:29-33`). The head rides 13 m ahead of the rider
  (`src/worm/worm.js:148-155`) and the body is 63 m long
  (`src/worm/wormGeometry.js:6`), so the tail sits roughly 50 m behind the
  rider and every receiver under the worm falls inside the 95 m cascade 1
  split. Cascade 2 would add a full tube draw for receivers the worm shadow
  never reaches. Receiver lookup blends cascade 1 into cascade 2 across
  83.6 to 95 m (`src/shaders/lib/shadowLookup.wgsl:133-141`); the worm tail
  stays well inside that band from the follow camera.
- Ground contact shadow quality comes from the terrain receiver settings,
  shadow softness 1.8 and bias 0.022 (`src/terrain/terrain.js:303-306`). The
  worm receiver values, softness 1.5 and bias 0.018
  (`src/worm/worm.js:273-275`), govern self-shadowing on the hide. Both sets
  sit in line with the wake values at `src/vfx/surfWake.js:631-632`. Leave
  them unchanged in this commit.
- The threshold math shows the buried-caster window. Spine height combines a
  head top target of 1.15 m above ground with a sink of `(1 - e) * (rad + 2.4)`
  where `rad` is 2.55 at the head, and `e` is the smoothstep of
  `emerge * 1.35` at station zero (`src/worm/worm.js:190-196`). At
  `emerge = 0.015`, `e` is about 0.001 and the head top rests about 3.79 m
  under the sand, yet `src/worm/worm.js:145` already sets
  `isVisible = true`. Terrain depth masks most of that buried tube in the
  cascade and prepass targets, with leak risk at grazing sun angles and
  cascade edges where the terrain caster footprint ends. The draws also cost
  two cascade renders plus one prepass render of a roughly 10k triangle tube
  for zero visible result during every press and release.
- Surf gating already reaches the worm. Right mouse button sets
  `input.surf` (`src/core/input.js:70-74`), the controller copies it to
  `surfActive` (`src/character/controller.js:120`), and the worm eases
  `_emerge` toward 1 only while `surfActive` holds
  (`src/worm/worm.js:224-230`). Warm-up compiles all three materials behind
  the loading screen and ends hidden (`src/worm/worm.js:291-301`), and
  `reset()` hides the mesh (`src/worm/worm.js:285-290`).

## Exact proposed change

In `src/worm/worm.js`, add one constant beside `WORM_CASCADES` at line 15:

```js
const WORM_VISIBLE_EMERGE = 0.45; // head top ~0.54 m under sand; shadow leads breach
```

Replace the three threshold literals with the constant:

- `src/worm/worm.js:145`: `this.mesh.isVisible = this._emerge > WORM_VISIBLE_EMERGE;`
- `src/worm/worm.js:231`: `if (this._emerge <= WORM_VISIBLE_EMERGE && !ch.surfActive) {`

Keep everything else fixed: `WORM_CASCADES = 2`, `WORM_SHADOW = true`,
`WORM_PREPASS = true`, shadow softness 1.5, shadow bias 0.018, permanent
caster registration, and the single `isVisible` gate. Emergence easing rates
stay at 2.0 rising and 2.6 falling (`src/worm/worm.js:225`), so the visible
window opens about 0.30 s after the press and closes about 0.31 s after
release, with the head crossing the surface near `emerge = 0.52` inside that
window.

## Top risk

Shadow pop at the threshold. The whole 63 m tube switches casters in one
frame at `emerge = 0.45`, while only the head end nears the surface and the
tail stations remain deeply sunk by the emergence wave
(`src/worm/worm.js:194-196`). Buried tail sections stay masked by terrain
depth in the cascade targets, so the visible change concentrates at the head.
A grazing sun angle could still reveal a one-frame shadow step beside the
head. Mitigation inside the same commit: none. Tune the constant within
0.40 to 0.50 after the visual test if the step reads harshly.

## Test

1. Spawn and stand still for 10 s. Confirm zero worm beauty, zero worm-shaped
   shadow on the sand, and zero worm depth in the prepass view. Rotate the
   camera a full turn and confirm the sand stays clean at every angle.
2. Hold right-click. Confirm the contact shadow appears beside the head a
   beat before the head breaks the surface, the shadow stays attached to the
   body through the full emergence, and the tail shadow tracks across the
   cascade 0 to cascade 1 boundary near 26 m without a visible seam.
3. Release right-click at full surf speed. Confirm the shadow leaves with
   the submerging head and the sand shows no lingering worm shadow one
   second after release.
4. Repeat press and release five times in quick succession. Confirm no
   shadow flicker, no stuck shadow, and no frame hitch on the first visible
   frame.
5. Check the prepass consumers while surfing: depth of field and light
   shafts treat the worm as solid, with no halo ring around the head
   silhouette.
