# Employee 13: Shadows and Depth

Round 4, SANDWORM. Status: frozen until green. Owned diff: none.
Gate: step 1 screenshot. Revert point: 25e6800.
This file is a map only. No code was changed for it.

Files read line by line:

- `src/render/shadows.js` (361 lines)
- `src/render/depthPass.js` (131 lines)
- `src/shaders/lib/shadowLookup.wgsl` (147 lines)
- Depth shaders: `terrainDepth` vertex and fragment, `charDepth`,
  `clothDepth`, `crystalDepth`, `wakeDepth` vertex and fragment
- Prepass shaders: `prepass.fragment`, `terrainPrepass`, `charPrepass`,
  `clothPrepass`, `crystalPrepass`, `wakePrepass` vertex and fragment
- Registration call sites in `src/main.js`, `src/terrain/terrain.js`,
  `src/character/character.js`, `src/vfx/surfWake.js`,
  `src/spells/crystals.js`, and `src/shaders/registry.js`

## Why this system is hand rolled

Babylon shadow and depth helpers assume CPU geometry matches drawn geometry.
Here it does not. Terrain vertices are grid indices placed by the clipmap
vertex shader. The character is skinned from a transform texture. The wake is
a lattice evaluated from a spine. Crystals grow from a curve. A generic depth
pass would render undisplaced lattices and shadow against surfaces that do
not exist on screen.

So each caster registers the same vertex program it is drawn with, through a
shared include, and only the projection matrix changes. That single rule
explains almost every file in this area. The worm will obey it too.

Second reason: cascade depth is stored as plain R32F colour. PCSS needs a
real blocker search over raw depths. A hardware comparison sampler returns a
pre-thresholded result, which a blocker search cannot use.

## Cascade map

Three cascades. `CASCADE_COUNT = 3`, `RESOLUTION = 2048` per cascade,
`SPLITS = [26, 95, 330]` metres in `src/render/shadows.js`.

| Cascade | Fitted slice (view distance) | Lookup behaviour | Approx texel size |
|---|---|---|---|
| 0 | camera near to 26 m | primary below 22.88 m, cross-fade to cascade 1 from 22.88 to 26 m | about 3 cm |
| 1 | 22.88 m to 95 m | primary below 83.6 m, cross-fade to cascade 2 from 83.6 to 95 m | between the two |
| 2 | 83.6 m to 330 m | fades to fully lit from 280.5 m to 330 m | about 32 to 40 cm |

Details behind the table:

- Slices overlap on purpose. `update()` sets the next slice near to
  `sliceFar * 0.88`, so the cross-fade band holds real data in both cascades.
- The lookup mirrors that number. `sunShadow()` in `shadowLookup.wgsl`
  blends over the last 12 percent of each split, then fades cascade 2 out
  with `smoothstep(sp.z * 0.85, sp.z, viewDist)`. At or beyond 330 m it
  returns 1.0, fully lit. There is no fourth cascade because aerial
  perspective has already flattened contrast out there.
- Texel size varies with fitted radius, which depends on FOV and aspect.
  The figures above come from comments in `shadows.js` and
  `shadowLookup.wgsl`. Treat them as scale guides, checked on screen.
- Each map is a `RenderTargetTexture` named `cascade0`, `cascade1`,
  `cascade2`: 2048 by 2048, float type, red format, bilinear sampling,
  clamp wrap, no mipmaps, depth buffer on, cleared to 1.0 so unwritten
  texels occlude nothing, refreshed every frame.
- `splits` is a 4-float array with the last value repeated, so it uploads
  as one `vec4f`. `matrixData` is 48 floats, `paramData` is 12 floats.
  `texelSize` is `1 / 2048`. Receivers read all four every frame.

### How each cascade is fitted

`ShadowSystem.update(camera, sunDir)` runs once per frame. `sunDir` points
toward the sun. The system stores `lightDir` as its negation, the direction
light travels. Mixing those two up inverts every shadow.

Per cascade, `_fitCascade()` does this, in order:

1. Unproject the NDC cube through the inverse view-projection. WebGPU depth
   runs 0 to 1, so the cube corners use z of 0 and 1. Slice corners are cut
   along each frustum edge, normalised against camera near and far plane.
   The far plane is `camera.maxZ`, never the last split.
2. Fit a bounding sphere to the 8 slice corners. A sphere is rotation
   invariant, so the fitted extent holds still while the camera turns.
   A box fit would crawl.
3. Quantise the radius relatively: step is `2^(ceil(log2(radius)) - 8)`,
   about 0.4 percent. This swallows unprojection round-trip noise while
   still tracking real FOV changes from the speed-sensitive rig.
4. Build the light basis: right is up cross lightDir, light up is lightDir
   cross right. Up swaps to +Z only when the sun sits near zenith,
   `abs(lightDir.y) > 0.995`. The scene sun elevation range is 0.5 to 45
   degrees, so that guard is dormant in normal play.
5. Snap the cascade centre onto the shadow texel lattice in world space,
   along the light right and up axes, before building the view matrix.
   Snapping after building the matrix is self-referential and does nothing.
   This snap is what stops shadow edges crawling and sastrugi
   self-shadowing shimmering as the camera moves.
6. Solve the light volume depth from world height bounds. At a 13 degree
   sun, ground gains about 4.33 m of light-space depth per metre across
   the light view, so a fixed depth budget would clip most of cascade 2.
   The solve evaluates four combinations of box Y extent and terrain
   height extent, with the light Y component clamped at -0.0349, about
   2 degrees, so a near-horizontal sun cannot blow the range up.
7. Add `MARGIN = 12` m. Eye sits at centre minus lightDir times backoff.
   Ortho box is centred, half extent equals radius, near is 6 m, far is
   backoff plus solved max plus margin.
8. Build the ortho projection with `halfZRange = true`. Babylon defaults
   to the OpenGL depth convention, z in -1 to 1. WebGPU clips at 0 to 1,
   so the default would discard the half of the volume nearest the sun,
   which is the half that casts.
9. Publish `params[c]` as (depth range in metres, ortho width in metres,
   0, 0) so PCSS works in metres. Push the matrix into every depth
   material registered for that cascade via
   `setMatrix("lightViewProjection", ...)`.

Height bounds start at -60 to 60 m. Terrain narrows them after the
heightfield bake: `setHeightBounds(minHeight - 4, maxHeight + 6)` in
`Terrain.build()`. The 12 m margin then absorbs berms, the character, and
anything standing proud of the baked field. A worm breaching high above the
terrain max is the one future case that may exceed that allowance. See the
worm section below.

### Frame order

In `src/main.js` the `ShadowSystem` is constructed first, then the
`DepthPass`, then everything that casts. Babylon renders custom targets in
registration order, so construction order is the whole schedule: cascades,
then prepass, then beauty. Nothing new may insert a render target between
them without checking that order again.

Per frame: `post.update()` jitters the projection, `sky.update()` and
`sky.render()` run, then `shadows.update(rig.camera, sky.sunDir)`, then
spells, terrain, figure sync, wake, spray, then `scene.render()`. The
shadow refit sits before every consumer syncs uniforms, so receivers carry
this frame cascade matrices. Any worm uniform sync belongs after
`shadows.update()` for the same reason. Warm-up also calls
`shadows.update()` once before pipeline compiles, behind the loading
screen.

## Receiving shadows

One include: `#include<snowShadowLookup>`, registered as
`snowShadowLookup` in `registry.js`. It requires `#include<snowShading>`
first, for `pcssShadow`. Current receivers: snow terrain, character body
and cloth, fur, wake, water, crystals, spray. One include, one convention,
because the Y flip, receiver-plane gradient, and normal offset are all
invisible to inspection and wrong in ways that only show as swimming
shadows.

Contract for every receiving material, from the header of
`shadowLookup.wgsl`:

- Uniforms: `sunDir` (toward the sun), `cascadeMatrices` as
  `array<mat4x4f, 3>`, `cascadeSplits` as `vec4f`, `cascadeParams` as
  `array<vec4f, 3>`, `shadowTexel`, `shadowSoftness`, `shadowBias`.
- Samplers: `cascade0`, `cascade1`, `cascade2`, bound once at material
  creation from `shadows.maps[i]`. Separate bindings exist because WGSL
  cannot index a texture by a runtime value without binding arrays. The
  branch is cheap because cascade choice is coherent across wavefronts.
- Per frame upload: `bindMatrixArray` for `cascadeMatrices` from
  `shadows.matrixData`, `cascadeSplits` from `shadows.splits`,
  `cascadeParams` from `shadows.paramData`, `shadowTexel` from
  `shadows.texelSize`, plus material-local softness and bias.
- Call: `sunShadow(world, geoN, viewDist, noiseRot)` returns 1.0 lit to
  0.0 shadowed. `geoN` is the geometric normal of the surface the depth
  pass rendered, never the detail shading normal.

Inside `sampleCascadeTex()`:

- Light basis is reconstructed from `sunDir`, mirroring `LookAtLH` in
  `shadows.js`, so it cannot drift from the matrix.
- Receiver-plane gradient comes from the geometric normal in light space,
  slope clamped to 6, about 80 degrees. PCSS extrapolates the receiver
  plane to each offset sample. Without that, a 13 degree sun makes snow
  report itself as its own occluder and the cascade floods black.
- Normal offset bias moves the receiver by 1.5 cascade texels, scaled by
  `max(sin of incidence, 0.2)`. Expressed in cascade texels, it needs no
  per-cascade multiplier: centimetres in cascade 0 where contact shadows
  must stay attached, tens of centimetres in cascade 2.
- `shadowBias` is a small constant in metres and nothing else. Slope
  scaling lives in the gradient and the offset. Stacking more bias
  peter-pans shadows off their casters.
- Outside the cascade extent, or outside depth 0 to 1, return 1.0 lit so
  the caller falls through to a coarser cascade.
- UV Y uses `0.5 + ndc.y * 0.5`, plus sign. Babylon flips clip Y for render
  targets, so the map is already stored flipped. The usual top-down flip
  mirrors every lookup about the map middle row. This was measured against
  a cascade 0 readback. Do not fix the sign.

Receiver tuning already in the tree, for scale when the worm arrives:

| Receiver | Softness | Bias (m) |
|---|---|---|
| Terrain | 1.8 | 0.022 |
| Character body, cloth, fur | 1.4 | 0.012 |
| Wake | 1.5 | 0.018 |
| Crystals | 1.3 | 0.012 |
| Water | 1.4 | 0.03 |
| Spray | 1.6 | 0.05 |

## Casting shadows: current casters

| Caster | Cascades | Vertex program | Fragment | Notes |
|---|---|---|---|---|
| Terrain | 3 | `terrainDepth` | `terrainDepth` | clipmap placed from camera and character lod centre, same fine layer and deformation gates as beauty |
| Character body | 2 | `charDepth` | `terrainDepth` | same `skinPoint` from `snowCharSkin` |
| Character cloth | 2 | `clothDepth` | `terrainDepth` | same `sampleCloth` Catmull-Rom reconstruction |
| Wake | 2 | `wakeDepth` | `wakeDepth` | same `wakePoint`, fragment discards eroded texels |
| Crystals | 2 | `crystalDepth` | `terrainDepth` | same `crystalPoint`, growth curve included |
| Fur | 0 | none | none | shadow lands inside the hood shadow, 22 alpha shells cost too much |
| Water, spray | 0 | none | none | receive only |

Cascade count is a cost and legibility call. Terrain needs all three. A
two-metre character in cascade 2 is about two texels wide, a grey smudge,
and skipping it saves a full re-skin and cloth re-solve per frame. The
count is passed as the third argument to `registerCaster` and clamped to
`CASCADE_COUNT`. Casters always fill from the near end. There is no way to
cast into cascade 2 only.

`terrainDepth.fragment.wgsl` is the shared depth writer: it stores
`input.position.z`, NDC depth, into the red channel. Any caster with no
fragment discard reuses it. The wake is the exception because erosion must
discard the same texels in depth as in beauty, or the crest casts as a
solid wall.

Terrain depth has one extra trap. Clipmap placement uses camera position
and `lodCenter`, matching `snow.vertex.wgsl` exactly, while projection uses
the light matrix. Placing the clipmap from the light would render a
different mesh into the map than the beauty pass draws. Deformation and
fine-layer gates, fades, and filter widths must match the beauty vertex
shader exactly, or berms acne against a surface that is not on screen.

## Depth prepass

`DepthPass` owns one screen-size target, `scenePrepass`, RGBA16F, nearest
sampling, clamp wrap, no mipmaps, depth buffer on, refreshed every frame,
cleared to (`DEPTH_FAR = 9000`, 0, 0, 1). Sky pixels read as nothing here,
so consumers need no separate mask. It resizes with the engine.

Channels: red is linear view depth in metres, green is the specular mask
(0 matte, 1 mirror ice), blue and alpha are spare. Half float gives about
0.05 percent relative error, far below what TAA reprojection, light shafts,
depth of field, and SSR can resolve, at half the bandwidth.

Nearest sampling is deliberate. A bilinear tap across a silhouette returns
a depth belonging to neither surface, which shows as a halo of wrong
occlusion around every edge.

Prepass vertex shaders repeat the beauty displacement through the same
includes, project by `viewProjection`, and pass `clip.w` as `vViewZ`. For a
perspective projection clip w is view-space z, exact, one interpolant. The
shared `prepass.fragment.wgsl` writes (`vViewZ`, `vMask`, 0, 1). Current
prepass casters: terrain, character body, cloth, wake, crystals. Crystals
write mask 1.0. Terrain writes mask from the deformation ice channel.
Everything else writes 0. The wake again carries its own fragment because
it discards eroded texels. Fur, water, and spray stay out.

`viewProjection` is bound by Babylon from the active camera. During the
prepass render that camera carries the same temporal jitter the beauty
pass will use, so depth and colour line up to the subpixel. A prepass
material must declare `viewProjection` and must never set it by hand.

`DepthPass.warmUp()` compiles each registered material against its mesh
behind the loading screen. It pairs `materials[i]` with `renderList[i]`,
so `registerCaster` must always push both together. It does. Keep it that
way.

## Invariants

Frozen until the step 1 screenshot is green. After that, these hold for
every later step, including palette and worm work:

1. No structural change to cascades, splits, resolution, or fitting in
   step 2. Palette work touches colour-bearing values only. Sun azimuth
   118 and elevation 13.0 in `settings.js` stay frozen with the sky step,
   since elevation drives the whole depth solve.
2. Same surface in every pass. Beauty, shadow depth, and prepass run the
   identical displacement code from a shared include. Only the projection
   matrix differs: `lightViewProjection` for cascades, `viewProjection`
   for prepass, beauty matrix for colour.
3. Fragment discard parity. If beauty discards a texel, depth and prepass
   discard the same texel with the same inputs at the same time value.
   The wake carries `vTime` as a varying so its two halves cannot erode
   at different moments.
4. One depth material instance per cascade per caster. Each holds its own
   light matrix, set by `_fitCascade`. A per-cascade define such as
   `SNOW_CASCADE`, `CHAR_CASCADE`, `WAKE_CASCADE`, or `CRYSTAL_CASCADE`
   forces a distinct Babylon Effect so uniforms never swap mid-frame.
5. Depth materials declare `lightViewProjection`. Prepass materials
   declare `viewProjection`. Neither is set by hand except
   `lightViewProjection`, which `ShadowSystem` owns.
6. Every non-matrix uniform a depth or prepass material needs is synced
   with the same value the beauty material gets, every frame, by the
   owning module. Terrain syncs clipmap and deformation values into all
   three material sets. Wake syncs count and time into depth and prepass.
   Stale values here produce shadows that lag or sit on a different
   surface, with no error anywhere.
7. Construction order in `main.js` stays: shadows, depth pass, casters.
   Custom render target order is the schedule.
8. `shadows.update()` runs before consumer uniform sync each frame, and
   once during warm-up before compiles.
9. Receivers use the one `snowShadowLookup` include, geometric normal,
   view distance, and the plus-sign Y flip. No local copies.
10. Cascade maps stay R32F colour with clear 1.0. Prepass stays RGBA16F
    nearest with clear depth 9000. Channel meanings stay as documented.
11. New pipelines compile behind the loading screen. Owner `warmUp()`
    covers shadow depth materials. `depthPass.warmUp()` covers prepass
    materials registered before it runs.
12. `dispose()` symmetry: `ShadowSystem` disposes maps and every material
    handed to it through `registerCaster`. `DepthPass` disposes its target
    and materials. Owners also keep their own `_depthMats` lists for
    warm-up and sync.

## Caster registration pattern for the later worm

For step 3e, worm body as an added module. This is the pattern to copy,
taken from character, wake, and crystals. It is a proposal for that step,
with its own commit and screenshot gate. Nothing here lands early.

### Shaders to add

- A shared include, for example `lib/worm.wgsl`, registered in
  `registry.js` as `snowWorm`, holding one function that turns worm
  lattice attributes plus spine data into a world position. Beauty,
  depth, and prepass all call it. This is the `skinPoint`, `wakePoint`,
  and `crystalPoint` pattern.
- `wormDepth.vertex.wgsl`: include `snowWorm`, declare
  `lightViewProjection` plus the same spine sampler and time or phase
  uniforms beauty uses, output
  `lightViewProjection * vec4f(world, 1.0)`. Register as
  `wormDepthVertexShader`.
- Fragment for depth: reuse `terrainDepth` if the worm surface never
  discards. If the mouth, segments, or dust edge use alpha discard, add
  `wormDepth.fragment.wgsl` copying the wake shape: same discard test,
  then write `input.position.z` to red. Register as
  `wormDepthPixelShader`.
- `wormPrepass.vertex.wgsl`: same include, declare `viewProjection`,
  pass `vViewZ = clip.w` and `vMask = 0.0`. Register as
  `wormPrepassVertexShader`. Fragment: reuse shared `prepass`, or a
  `wormPrepass` fragment if discard parity needs it, copying
  `wakePrepass.fragment.wgsl`.
- Worm beauty fragment includes `snowShading` then `snowShadowLookup`
  and calls `sunShadow(world, geoN, viewDist, noiseRot)`, so the worm
  receives terrain and character shadows and self-shadows through the
  same lookup as everything else.

### Module wiring

```js
const WORM_CASCADES = 3;

this._depthMats = [];
shadows.registerCaster(
    this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES
);
```

`_makeDepthMaterial(cascade)` builds one `ShaderMaterial` per cascade:
name `"wormDepth" + cascade`, vertex `wormDepth`, fragment
`terrainDepth` or `wormDepth`, attributes matching the lattice,
uniforms `lightViewProjection` plus spine and phase uniforms, samplers
for the spine texture, WGSL language, define `"WORM_CASCADE " + cascade`,
`backFaceCulling = false` unless the worm is a closed solid with stable
winding, spine texture bound, material pushed to `this._depthMats`, then
returned. Character, wake, crystals, and terrain all set
`backFaceCulling = false` for depth. Start there.

Prepass registration follows the figure and wake shape:

```js
registerPrepass(depth) {
    const mat = new ShaderMaterial(
        "wormPrepass", this.scene,
        { vertex: "wormPrepass", fragment: "prepass" },
        { attributes: [...], uniforms: ["viewProjection", ...],
          samplers: ["wormTex"], shaderLanguage: ShaderLanguage.WGSL }
    );
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.dataTex);
    this.prepassMat = mat;
    depth.registerCaster(this.mesh, mat);
}
```

In `main.js`, construct the worm after `shadows` and `depthPass` exist,
pass `shadows` into its constructor like terrain, figure, wake, and
spells receive it, and call `worm.registerPrepass(depthPass)` beside the
existing calls, before `depthPass.warmUp()` runs.

### Per frame sync

One sync point in the worm module, called after `shadows.update()`:

- Beauty material: cascade matrices, splits, params, texel, softness,
  bias, sun direction, following the receiver contract above. Starting
  values near wake scale, softness 1.5 and bias 0.018, then judge from
  the screenshot. A huge curved body self-shadows at grazing sun, so
  watch the terminator for acne first and contact detachment second.
- Depth materials: spine texture already bound, phase or time uniforms
  set to the identical values beauty receives.
- Prepass material: same phase or time values again.
- Bind `cascade0` to `cascade2` textures once at beauty material
  creation, from `shadows.maps`.

### Cascade count call

Start at 3. The character and wake stop at 2 because they are small near
the camera. A worm is the opposite case: a body tens of metres long reads
clearly at cascade 2 texel size, and a breach seen from 100 m or more
with no shadow would float over the dunes. Cost is one extra lattice
evaluation per frame. If profiling later shows that cost matters, drop to
2 in its own commit with a screenshot showing the far shadow loss is
acceptable. Measure first, since the lattice may be far cheaper than the
cloth re-solve that justified the character limit.

### Height bounds check

Before the worm step ships, compare maximum breach height against
`shadows.maxHeight`, which terrain set to heightfield max plus 6, with
12 m more margin inside the fitter. A head or arch rising well past that
band can clip out of the light volume, losing its shadow or casting from
a cut surface. If the worm exceeds the band, widen bounds through
`setHeightBounds` from the worm step, in the same commit, and screenshot
a full breach at low sun. Widening stretches the depth range, and PCSS
already works in metres, so the cost is precision, and R32F has plenty.
Confirm on screen either way. Do not widen speculatively before the worm
height is known.

### Visibility check

Wake and crystal meshes start with `isVisible = false` and still register
as casters. Before relying on that for a buried worm, verify on screen
that a hidden or fully buried worm casts no shadow and writes no prepass
depth. If visibility alone does not gate the custom targets, gate with
`setEnabled` or by collapsing the spine below terrain, and record which
mechanism the screenshot proved. A shadow with no visible worm, or a
prepass wall where the worm burrowed, would break TAA and shafts in ways
that look like post bugs.

### Warm-up and gate

Owner `warmUp()` compiles beauty, every `_depthMats` entry, and the
prepass material with `whenReady`, following the character pattern.
`depthPass.warmUp()` then covers the prepass again through its list.
Gate for the step: parent screenshot in Anthony Chrome showing the worm
casting a contact shadow on sand, receiving shadow on its shaded side,
and holding a clean terminator at the default 13 degree sun, plus a
buried or hidden state with no stray shadow. Revert point is the last
green commit before the worm step.

## Open questions for later steps

- Worm maximum height above terrain, for the height bounds check.
- Worm lattice size and segment count, for the cascade 2 cost call.
- Whether worm beauty uses any fragment discard, which decides shared
  versus custom depth and prepass fragments.
- Whether the worm needs a specular mask above 0 in prepass. Default is
  0, matte, like everything except ice. Wet mouth or spice sheen would
  be a deliberate exception with its own screenshot.
