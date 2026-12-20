# R9-047 Shadow grounding: cascades, depth material, visibility toggling

## Verdict

The surf gate already grounds correctly through one switch. `mesh.isVisible`
controls the beauty pass, both registered cascade casters, and the depth
prepass caster together, so a hidden worm leaves zero ghost shadow and zero
ghost prepass depth at spawn. Keep that single switch. Two values need work
in the one commit: the worm casts into 2 of 3 cascades, so its shadow fades
out on sand receivers past 83.6 m view distance while the body stays visible,
and its self-shadow bias sits looser than the figure value on a large smooth
tube. Raise `WORM_CASCADES` to 3 and drop worm `shadowBias` from 0.018 to
0.012. Everything else in the shadow path checks out: shared skinning across
all three passes, light volume headroom, emergence sink with shadow attached.

## Evidence

Visibility toggling in Babylon:

- `src/worm/worm.js:39` starts `mesh.isVisible = false`.
  `src/worm/worm.js:145` sets `mesh.isVisible = this._emerge > 0.015` on every
  spine upload. `src/worm/worm.js:231-234` forces it false once emergence
  decays to 0.015 with surf released. `src/worm/worm.js:289` and
  `src/worm/worm.js:300` force it false on reset and after warm-up compile.
- `src/render/shadows.js:153-162` (`registerCaster`) pushes the same mesh
  object into each cascade render list and binds a per-cascade depth material
  with `setMaterialForRendering`. `src/render/depthPass.js:111-115` does the
  same for the prepass render list. `src/worm/worm.js:47-49` registers the
  shadow caster, `src/worm/worm.js:82-94` registers the prepass caster.
- Babylon 9.18 `ObjectRenderer._prepareRenderingManager`
  (`node_modules/@babylonjs/core/Rendering/objectRenderer.js:714`) admits a
  render-list mesh only when `mesh.isEnabled() && mesh.isVisible` holds. That
  check runs for every render target, so `isVisible = false` skips cascade 0,
  cascade 1, and the prepass in the same frame it skips the beauty pass. The
  crystals (`src/spells/crystals.js:263`) and surf wake
  (`src/vfx/surfWake.js:294`) already rely on this exact behaviour.
- Frame order supports the gate. `src/main.js:250` refits cascades,
  `src/main.js:264` runs `worm.update`, `src/main.js:270` calls
  `scene.render()`. The visibility value written by the worm update is the
  value every pass reads that frame. Input reaches it through
  `src/core/input.js:68-75` (right button sets and clears `input.surf`) and
  `src/character/controller.js:120` (`surfActive = input.surf`), then
  `src/worm/worm.js:224-228` eases `_emerge` toward the surf state.
- Warm-up stays clean. `src/worm/worm.js:292-300` raises emergence to 1 for
  pipeline compile, then returns emergence to 0 and visibility to false before
  the warming frames in `src/main.js`. The seeded spine also sits underground:
  `src/worm/worm.js:114` sinks each station by `radius + 2.4` metres, putting
  the head top roughly 1.3 m under the sand at seed time.

Cascades and depth material:

- `src/render/shadows.js:29-33` sets 3 cascades at 2048 resolution with splits
  at 26 m, 95 m, and 330 m. `src/worm/worm.js:15` sets `WORM_CASCADES = 2`.
- `src/shaders/lib/shadowLookup.wgsl:133-141` blends cascade 1 into cascade 2
  from 83.6 m (95 x 0.88) to 95 m receiver view distance, and
  `src/shaders/lib/shadowLookup.wgsl:143-146` reads cascade 2 alone past
  95 m. The worm writes depth into cascades 0 and 1 only, so its shadow on
  sand fades across the 83.6 m to 95 m band and vanishes past 95 m. Normal
  riding keeps receivers closer (head 13 m ahead per `src/worm/worm.js:151`,
  body length 63 m per `src/worm/wormGeometry.js:6`, camera distance 6.2 m per
  `src/core/camera.js:54`), so the gap shows in wide framing, zoomed-out
  screenshots, and any future free camera. Cascade 2 texel size near 18 cm
  still resolves a 5.1 m wide head (`src/worm/wormGeometry.js:11`) across
  roughly 27 texels.
- Depth, prepass, and beauty share one placement function.
  `src/shaders/wormDepth.vertex.wgsl:12`, `src/shaders/wormPrepass.vertex.wgsl:28`,
  and `src/shaders/worm.vertex.wgsl:99` all call `wormSkinPoint` from
  `src/shaders/lib/worm.wgsl:52-67` with the same spine texture. Shadow shape
  and prepass depth therefore track the visible body exactly, station by
  station. `src/shaders/terrainDepth.fragment.wgsl:10` writes light-space NDC
  depth into the R32F cascade target.
- `backFaceCulling = false` on beauty (`src/worm/worm.js:62`), depth
  (`src/worm/worm.js:77`), and prepass (`src/worm/worm.js:90`) keeps the mouth
  funnel and teeth (`src/worm/wormGeometry.js:53-86`) casting and writing
  depth. The cascade depth buffer (`src/render/shadows.js:95`) keeps the
  sun-nearest surface, so buried tube sections lose against terrain depth
  along the same light ray on flat ground.
- Light volume headroom covers the head. `src/terrain/terrain.js:205-208`
  sets height bounds to terrain range plus 6 m at the top, the head top rides
  1.15 m over sand (`src/worm/worm.js:191-193`), and
  `src/render/shadows.js:317-326` adds a 12 m margin in the depth solve. The
  overhead slab at spawn came from spine placement, and the shadow path has
  the volume to show that float honestly as a detached shadow.
- Emergence keeps contact. `src/worm/worm.js:194-196` sinks each station by
  `(1 - e) * (rad + 2.4)` metres with a head-first wave, so the shadow grows
  out of the sand as the body rises. At the hide threshold (emergence 0.015)
  the head top sits roughly 3.7 m under the sand, so the final visibility
  toggle produces zero shadow pop and zero prepass pop. Release rate 2.6
  (`src/worm/worm.js:225`) gives a sink near 0.4 s.
- Contact tightness on sand belongs to the terrain receiver:
  `shadowBias 0.022` and `shadowSoftness 1.8` in `src/terrain/terrain.js:303-306`,
  plus the 1.5 texel normal offset in
  `src/shaders/lib/shadowLookup.wgsl:73`. That tuning also serves the figure
  contact shadow, so this commit leaves it alone. Worm material values
  (`shadowSoftness 1.5`, `shadowBias 0.018`, `src/worm/worm.js:274-275`) govern
  worm self-shadowing in `src/shaders/worm.fragment.wgsl:68-71`. The figure
  runs bias 0.012 (`src/character/character.js:463`) on thinner geometry. The
  worm tube radius near 2.55 m tolerates the same value, and tighter bias
  keeps ring-groove self-shadow attached to the hide.
- Shallow body cap limits tail grounding by geometry. Top height falls from
  0.22 m at 13 m arc to 0.04 m past 43 m arc (`src/worm/worm.js:191-192`).
  Cascade 1 texels near 4 to 5 cm plus receiver offset near 7 cm wash out a
  4 cm cap shadow. The tail shadow fading into the sand matches the visible
  cap sinking into the sand, so it reads as burial. Raising the cap belongs
  to the geometry lane.

## Exact proposed change

One commit, `src/worm/worm.js` only, two values plus one guard comment:

```js
// line 15
const WORM_CASCADES = 3; // was 2: shadow survives past the 95 m split
```

```js
// line 275, inside sync()
m.setFloat("shadowBias", 0.012); // was 0.018, matches figure self-shadow bias
```

```js
// line 145, inside _upload(), comment only, value unchanged
// Sole gate for beauty, cascade casters, and prepass caster. Babylon skips
// invisible meshes in every render target, so keep one switch here.
this.mesh.isVisible = this._emerge > 0.015;
```

Hold these values steady in the same commit: emergence threshold 0.015,
emerge rates 2.0 up and 2.6 down (`src/worm/worm.js:225`), worm
`shadowSoftness 1.5`, terrain receiver bias 0.022, `backFaceCulling = false`
on all three worm materials, prepass registration at
`src/main.js:158`. Cost of cascade 3 membership: one extra depth draw of
roughly 10,400 triangles (body 180 x 28 x 2, mouth 224, teeth 66, from
`src/worm/wormGeometry.js:7-8` and `src/worm/wormGeometry.js:53-86`) into a
2048 target that already renders the full terrain clipmap.

## Top risk

Self-shadow acne on the curved hide at grazing sun. Bias 0.012 with the
receiver-plane gradient (`src/shaders/lib/shadowLookup.wgsl:57-63`) and normal
offset (`src/shaders/lib/shadowLookup.wgsl:73`) carried the figure fine, and
the worm surface curves gentler, so odds stay low. Acne would show as speckle
bands on the sun-facing flank, worst at low sun elevation. Fallback value
0.015 splits the difference. Secondary risk: cascade 2 membership lets buried
tube sections cast past a dune crest at grazing sun, where terrain depth along
the light ray fails to cover the underground body. Watch the shadow width
against visible body width on crest crossings during the test ride.

## Test

Player POV screenshots at every stage, per standing game-build rule:

1. Spawn, hands off right-click, 5 s: zero worm, zero worm shadow on sand,
   zero depth artifact in post (no TAA smear patch, no shaft occlusion blob).
2. Hold right-click 2 s: head rises 13 m ahead, shadow grows attached to the
   head base with contact line touching sand, body shadow follows the spine
   curve behind the rider.
3. Keep holding, carve left and right across a dune crest at low sun: shadow
   width matches visible body width, flank shows clean shading with zero
   acne speckle. Repeat at noon sun.
4. Release right-click: body and shadow sink together near 0.4 s, final frame
   shows clean sand with zero shadow pop.
5. Zoom camera to max distance while surfing, then screenshot wide framing
   with sand receivers past 95 m: head shadow still present in cascade 2
   range. Compare against pre-change build where it fades out.
6. Press and release right-click five times fast: emergence restarts clean
   each press, shadow appears and sinks with the body every time, zero
   leftover shadow between presses.
