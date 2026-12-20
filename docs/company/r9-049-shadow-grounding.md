# r9-049 shadow grounding (employee 49 of 100)

## Verdict

The shadow and prepass plumbing is sound and already surf gated through one
switch, `mesh.isVisible`. Babylon honours that switch in all three passes, so
the worm casts no shadow and writes no prepass depth while the surf button is
released. The grounding shadow will attach correctly once the head breaches,
because beauty, cascade depth, and prepass all skin from the identical spine
texture in the identical frame. Keep `WORM_CASCADES = 2`, keep the current
bias values, and make one small threshold change in the single commit so the
fully buried tube stops drawing into cascade 0, cascade 1, and the prepass
during the first and last fractions of emergence. Add no separate renderList
removal and no `setEnabled` call; a second gate only creates a state where
beauty, shadow, and prepass disagree.

## Evidence

- Surf gate chain: right mouse sets `input.surf` (`src/core/input.js:70`,
  cleared at `:74` and `:111`), the controller copies it to `surfActive`
  (`src/character/controller.js:120`), and the worm eases `_emerge` toward
  `surfActive ? 1 : 0` at rate 2.0 rising and 2.6 falling
  (`src/worm/worm.js:224-228`). At `_emerge <= 0.015` with surf released the
  worm sets `mesh.isVisible = false` and returns (`src/worm/worm.js:231-235`).
  `_upload` sets `mesh.isVisible = this._emerge > 0.015`
  (`src/worm/worm.js:145`), the constructor starts invisible
  (`src/worm/worm.js:39`), `reset()` hides it (`src/worm/worm.js:289`), and
  `warmUp()` restores invisible after compiling (`src/worm/worm.js:299-300`).
- Visibility covers casters in Babylon 9.18 as installed. The main pass
  requires `mesh.isVisible` before activating a mesh
  (`node_modules/@babylonjs/core/scene.pure.js:3889`). Render targets go
  through `ObjectRenderer`, which skips a renderList mesh when
  `!mesh.isVisible` during readiness (`Rendering/objectRenderer.js:584`) and
  again when building the active list for the target
  (`Rendering/objectRenderer.js:714`). The cascade targets and the prepass
  target are both `RenderTargetTexture` instances with explicit renderLists
  (`src/render/shadows.js:89-109`, `src/render/depthPass.js:62-88`), so the
  same skip applies to shadow casting and prepass writing. One toggle gates
  all three passes in the same frame.
- Caster registration: the worm registers into 2 cascades
  (`src/worm/worm.js:15`, `src/worm/worm.js:47-49`), matching the character
  and wake convention (`CHAR_CASCADES = 2`, `WAKE_CASCADES = 2`). Cascade
  splits are 26, 95, and 330 m (`src/render/shadows.js:29-33`). The head
  rides 13 m ahead of the rider (`src/worm/worm.js:151-155`) and the body is
  63 m long (`src/worm/wormGeometry.js:6`), so the tail sits roughly 50 m
  behind the rider and inside the 95 m cascade 1 reach from any normal
  camera position. Cascade 2 exclusion costs nothing visible near the rider.
  One known fade: terrain receivers at 83.6 to 95 m view distance blend
  cascade 1 toward cascade 2 (`src/shaders/lib/shadowLookup.wgsl:136-140`),
  and the worm is absent from cascade 2, so a tail shadow seen from that
  range dissolves gradually. Accept that fade; adding cascade 2 triples the
  depth draw for a shadow at 32 cm per texel
  (`src/render/shadows.js:143-147`).
- Depth material parity: beauty (`src/shaders/worm.vertex.wgsl:21`), cascade
  depth (`src/shaders/wormDepth.vertex.wgsl:12`), and prepass
  (`src/shaders/wormPrepass.vertex.wgsl:14`) all call the shared
  `wormSkinPoint` (`src/shaders/lib/worm.wgsl:19-35`) on the same spine
  texture, so the shadow silhouette matches the visible tube exactly, mouth
  funnel and teeth included. The depth fragment writes NDC z into the R32F
  cascade (`src/shaders/terrainDepth.fragment.wgsl:10`), the prepass writes
  linear view depth with a zero specular mask
  (`src/shaders/wormPrepass.vertex.wgsl:16-17`). All three worm materials
  set `backFaceCulling = false` (`src/worm/worm.js:62`, `:77`, `:90`), which
  the open mouth funnel needs in every pass. The `WORM_CASCADE` define
  (`src/worm/worm.js:75`) is unused by the shader; harmless, leave it.
- Frame order: `shadows.update` refits cascades (`src/main.js:250`), then
  `worm.update` writes and uploads the spine and syncs depth and prepass
  uniforms (`src/main.js:264`, `src/worm/worm.js:257`, `src/worm/worm.js:282-283`),
  then `scene.render()` draws targets and beauty (`src/main.js:270`). Shadow,
  prepass, and beauty therefore read the same spine in the same frame, with
  zero frames of shadow lag behind the visible body.
- Emergence geometry: station centre height puts the head top 1.15 m above
  sand and the body top 0.22 m above sand at full emergence, then sinks each
  station by `(1 - e) * (rad + 2.4)` with a head-first wave
  (`src/worm/worm.js:190-196`). Head breach needs smoothed `e` above about
  0.77, which the wave reaches near `_emerge` 0.57. The current 0.015
  visibility threshold therefore draws the buried tube into cascade 0,
  cascade 1, and the prepass for roughly 0.4 s of every press and a similar
  tail on release. Terrain depth occludes most of that buried tube in the
  light view, and terrain prepass depth occludes it on screen, so the waste
  is mostly cost. The exception is a dune face: the tube side can poke
  through a downhill slope while the centre is still buried, casting a
  shadow blob and a prepass depth blob ahead of the visible breach.
- Receiver values: the worm receives its own shadow with
  `shadowSoftness 1.5` and `shadowBias 0.018` (`src/worm/worm.js:274-275`),
  the same pair the wake uses, against terrain receiver bias 0.022
  (`src/terrain/terrain.js:306`). The lookup adds a texel-scaled normal
  offset and a receiver-plane gradient (`src/shaders/lib/shadowLookup.wgsl:65-77`),
  so contact attachment at the 0.22 m body line has bias headroom without
  peter-panning. The fragment only samples shadow when `NdotL > -0.4`
  (`src/shaders/worm.fragment.wgsl:68-71`), which keeps the dark underside
  cheap and stable.

## Exact proposed change

One file, `src/worm/worm.js`, inside the single commit:

1. Add `const WORM_VISIBLE_EMERGE = 0.10;` beside `WORM_CASCADES` at line 15.
2. Line 145 becomes `this.mesh.isVisible = this._emerge > WORM_VISIBLE_EMERGE;`
3. Line 231 becomes
   `if (this._emerge <= WORM_VISIBLE_EMERGE && !ch.surfActive) {`
4. Change nothing else in the shadow path. `WORM_CASCADES` stays 2,
   `WORM_SHADOW` and `WORM_PREPASS` stay true, `shadowSoftness` stays 1.5,
   `shadowBias` stays 0.018, `backFaceCulling` stays false on all three
   materials, and `warmUp()` keeps its forced-visible compile at lines
   291-300 so pipelines still build behind the loading screen.

At `_emerge` 0.10 the head station smoothed `e` is about 0.05 and the head
top still sits about 3.5 m under the sand, well ahead of breach near
`_emerge` 0.57, so the threshold change alters no visible frame. It removes
the buried-tube draws from both cascades and the prepass at the start of a
press, and it hides the tube earlier on release while the body is already
fully under.

## Top risk

Raising the threshold too far in a later tweak would clip the first visible
breach and pop the grounding shadow in late, because breach happens near
`_emerge` 0.57 and the shadow grows with the exposed head from that moment.
Keep the threshold at or under 0.25 in any future tuning. A secondary risk
sits in `warmUp()`: it forces `_emerge = 1` and visible for pipeline compile
(`src/worm/worm.js:292-294`), and `src/main.js:204-207` renders three real
frames before `spells.finishWarmUp()`. The seeded spine is buried
(`src/worm/worm.js:114`) and `warmUp` hides the mesh before returning, so
spawn stays clean as long as nobody reorders those lines.

## Test

1. Spawn, touch nothing, screenshot: no worm, no worm-shaped shadow on the
   sand, and no depth blob in the prepass consumers (shafts and DOF stay
   clean around the rider).
2. Hold right-click on flat sand and watch the breach: head shadow appears
   with the head, grows with emergence, and stays attached at the sand line
   with no acne stripes on the hide and no floating gap under the body.
3. Keep holding and turn the camera to look back along the body: tail shadow
   present inside 95 m, fading smoothly at long range with no hard cascade
   seam crossing the body.
4. Release right-click on a dune crest, then on a slope face: worm, shadow,
   and prepass depth vanish together, with no shadow blob lingering on the
   downhill face after the body is under.
5. Press right-click again immediately after release: fresh history aligns
   to facing (`src/worm/worm.js:226`) and the shadow follows the new heading
   in the same frame as the body, with no one-frame shadow offset.
6. Console check during the whole run: no `[worm] non-finite spine value`
   warning and no pipeline compile hitch on first press.
