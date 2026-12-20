# R9-046 Shadow grounding: cascades, depth material, visibility toggle

## Verdict

The shadow and prepass wiring is sound and already follows the surf gate.
One flag, `mesh.isVisible`, controls beauty, both shadow cascades, and the
depth prepass together, so a hidden worm leaves zero ghost shadow and zero
ghost prepass depth. Two small values still weaken grounding: the worm casts
into cascades 0 and 1 only, so its shadow fades through the 83.6 to 95 m
receiver blend band and vanishes past 95 m, and the worm receiver bias of
0.018 m sits looser than the character contact value of 0.012 m. Fix both
values inside the single planned commit. Keep the toggle mechanism exactly
as written.

## Evidence

- Registration: `src/worm/worm.js:15` sets `WORM_CASCADES = 2`;
  `src/worm/worm.js:47-49` registers the mesh as a shadow caster;
  `src/worm/worm.js:82-94` registers the same mesh in the depth prepass.
  `src/main.js:157-158` constructs the worm and calls `registerPrepass`.
- Cascade layout: `src/render/shadows.js:29-33` sets 3 cascades, 2048
  resolution, splits at 26, 95, and 330 m. `registerCaster` at
  `src/render/shadows.js:153-163` pushes the mesh into each selected
  cascade render list with a per-cascade depth material.
  `src/render/depthPass.js:111-115` does the same push for the prepass.
- Toggle behaviour in Babylon 9.18 (`package.json` pins `@babylonjs/core`
  `^9.18.0`): `ObjectRenderer` skips any render-list mesh with
  `isVisible` false, at `node_modules/@babylonjs/core/Rendering/objectRenderer.js:584`
  and again at line 714. Cascade targets and the prepass target both render
  through that path, so `isVisible = false` removes the worm from all three
  passes in the same frame. `setEnabled` and render-list surgery add risk
  with zero gain here.
- Toggle points: constructor hides the mesh at `src/worm/worm.js:39`.
  `_upload` sets `isVisible = this._emerge > 0.015` at line 145. The
  surf-released early return at lines 231-235 hides the mesh and returns
  before any upload, and the casters skip it that same frame. `reset`
  hides it at line 289. `warmUp` raises `_emerge` to 1 for pipeline
  compile at line 292, then restores 0 and hides the mesh at lines
  299-300, before the warm frames in `src/main.js`.
- Surf gate source: `src/core/input.js:70-74` sets `input.surf` from the
  right mouse button; `src/character/controller.js:120` copies it to
  `surfActive`; `src/worm/worm.js:224-230` eases `_emerge` toward 1 while
  held (rate 2.0) and toward 0 after release (rate 2.6, roughly 1.6 s to
  cross the 0.015 hide threshold).
- Silhouette agreement: beauty (`src/shaders/worm.vertex.wgsl:99`), shadow
  depth (`src/shaders/wormDepth.vertex.wgsl:12`), and prepass
  (`src/shaders/wormPrepass.vertex.wgsl:28`) all call the shared
  `wormSkinPoint` from `src/shaders/lib/worm.wgsl:52-67` on the same spine
  texture. Depth and prepass materials mirror the beauty material with
  `backFaceCulling = false` (`src/worm/worm.js:62, 77, 90`), so the mouth
  funnel and teeth cast and prepass with the same outline the camera sees.
- Frame order: `src/main.js` runs `shadows.update` before `worm.update`,
  then `scene.render` draws the custom targets in registration order,
  cascades first and prepass after. The spine uploaded this frame feeds
  shadow, prepass, and beauty in the same frame, so the contact shadow
  tracks emergence with zero frame lag.
- Grounding geometry: `_writeSpine` at `src/worm/worm.js:190-196` puts the
  head top 1.15 m above sand at arc 0, easing to 0.22 m at arc 13 and
  0.04 m by arc 43, with emergence sinking each station by
  `(1 - e) * (rad + 2.4)`. At the default 13 degree sun
  (`src/core/settings.js:22`) the head throws a shadow roughly 5.0 m long
  and the body sliver throws roughly 0.95 m. Cascade 0 texels run near
  2.7 cm and cascade 1 near 8 cm at 2048 resolution, so both shadows
  resolve cleanly. Terrain receiving uses softness 1.8 and bias 0.022
  (`src/terrain/terrain.js:303-306`).
- Receiver lookup: `src/shaders/worm.fragment.wgsl:68-71` calls
  `sunShadow`, defined in `src/shaders/lib/shadowLookup.wgsl:110-147`.
  Receivers between 83.6 and 95 m blend cascade 1 into cascade 2, and
  cascade 2 holds zero worm depth today, so the tail shadow thins through
  that band and ends at 95 m even while the 63 m body
  (`src/worm/wormGeometry.js:6`) stays on screen. Worm receiver values
  live at `src/worm/worm.js:274-275`: softness 1.5, bias 0.018. The
  character contact shadow uses bias 0.012 (`src/character/character.js:463`)
  with a comment tying that value to boot contact attachment.
- Buried-caster window: the mesh turns visible at `_emerge` 0.015 while
  the head top clears the sand near `_emerge` 0.46, roughly 0.31 s into
  the press. During that window the casters draw the buried tube. Terrain
  depth wins the shadow map and the prepass depth test on flat ground, so
  the visible cost stays at one extra draw per cascade plus the prepass
  draw, roughly 10,370 triangles each (`src/worm/wormGeometry.js:7-8, 73`).
  A falling crest on the sun side can expose a buried segment to the
  shadow map before the camera sees it; the emergence wave keeps that
  window under a third of a second.

## Exact proposed change

Two value edits in `src/worm/worm.js`, inside the single planned commit:

1. Line 15: `const WORM_CASCADES = 2;` becomes `const WORM_CASCADES = 3;`
   The worm then casts into cascade 2 as well, covering receivers through
   the 83.6 to 95 m blend and out to the 330 m fade in
   `shadowLookup.wgsl:143-147`. Cost: one extra depth draw of roughly
   10,370 triangles into a 2048 target, only while `_emerge` exceeds
   0.015.
2. Line 275: `m.setFloat("shadowBias", 0.018);` becomes
   `m.setFloat("shadowBias", 0.012);` matching the character contact
   value. Softness stays 1.5 at line 274. The tighter bias pulls the
   head contact shadow onto the sand line where the body meets the dune.

Keep every `isVisible` assignment, the 0.015 threshold, `WORM_SHADOW`,
and `WORM_PREPASS` exactly as written. The single-flag toggle already
gives the ordered behaviour: worm, shadow, and prepass appear together
while right-click surf is held and leave together after release.

## Top risk

Bias 0.012 at a 13 degree sun can sparkle acne across the ring grooves
(`src/shaders/worm.fragment.wgsl:55-60`, 1.35 m period) on the sun-facing
flank, since the normal offset in `shadowLookup.wgsl:73` scales with
cascade texel size and cascade 1 texels run near 8 cm. Watch the flank
during the test; if acne appears, revert line 275 to 0.018 and keep the
cascade change, which carries zero acne risk.

## Test

1. Spawn, touch nothing, screenshot: zero worm, zero worm shadow on the
   sand, zero depth halo in the depth debug view
   (`src/core/settings.js:111` lists `depth` and `cascades` views).
2. Hold right-click 2 s, screenshot from the side: head shadow touches
   the sand at the body line, body sliver shadow runs unbroken along the
   visible back, flank shows clean grooves with zero acne speckle.
3. Keep holding, turn the camera to look back along the tail from 90 m
   plus: tail shadow stays present through the blend band.
4. Release right-click, wait 2 s, screenshot: worm, shadow, and prepass
   depth all gone, sand lighting matches the spawn shot.
5. Repeat press and release three times: shadow appears and leaves with
   the body each time, zero one-frame ghost in either direction.
