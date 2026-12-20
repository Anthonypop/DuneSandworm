# R5-06 Worm Geometry: Character Template Study

Employee 6, round 5. Read-only study of the pristine character geometry
pattern in `~/workspace/snowflow-reference` (`src/character/build.js`,
`figure.js`, `character.js`, `src/shaders/char.*`, `registry.js`, plus
`render/shadows.js` and `render/depthPass.js` where registration lands),
checked against prior maps `06-worm-geometry.md`, `r2-06-worm-skin.md`,
`r2-07-worm-body.md`, and the current worm files in this repo. No source
files changed.

## Teach-back: how the character pattern works

### 1. Geometry: tables in, one Builder, normals derived once

`build.js` authors nothing in a DCC tool. A `Builder` accumulates plain
arrays (pos, nrm, uv, aux, boneIdx, boneWt, idx) and every surface is a
lofted tube, a swept ring, or a Bezier shell evaluated from the bind-pose
skeleton in `figure.js`. Three meshes come out, split by vertex program,
never by material slot:

- body: linearly blend-skinned to 18 bones (head, cowl, torso, arms,
  trousers, boots, belt).
- cloth: `position` carries `(u, v, panelIndex)`; the vertex shader
  reconstructs the surface from simulated node grids, so sim resolution
  and render tessellation are independent.
- fur: one rim ring emitted per shell (22 hood, 18 cuff), pushed along
  its normal each time, alpha-tested into strands.

Load-bearing details inside the builder:

- `loft()` derives each ring cross-section plane from the direction to
  neighbouring rings, so a bent limb keeps circular sections. Rings are
  `[cx, cy, cz, rx, rz, ao, b0, w0, b1, w1]`: centre, radii, baked
  occlusion, two bone influences. Two influences are enough because the
  joints are elbows and knees; garments that need more are simulated.
- Closed rings share the seam vertex (`(s + 1) % SEG` wraps to vertex 0),
  so the seam is smooth by construction. SEG is 14 around a limb.
- UVs are metres of surface, never normalised. Every fabric scale in the
  fragment shader (weave, slub) is a physical size; normalised UVs would
  make each scale a different size on every body part.
- `aux` is `(materialId, bakedOcclusion)` on body and cloth. Material
  slots M_ROBE 0 through M_FUR 6 let one fragment shader shade the whole
  figure; the hood interior and skull carry heavy baked AO (0.22 to
  0.34) so cavities read dark regardless of sun angle. Fur repurposes
  `aux.x` as shell parameter t, same channel, different meaning, because
  fur has its own fragment shader.
- Normals are never analytic. One area-weighted smooth-normal pass
  (`computeNormals`, un-normalised cross product as the weight) runs over
  positions plus indices. Fur alone supplies explicit normals, flagged
  by `explicitNormals`.
- The hood is a quadratic Bezier sweep from face-opening rim to shoulder
  ring, and `hoodRimPoint()` is exported so fur trim reuses the exact rim
  curve. Shared curve, zero drift between the two meshes.

`finishSkinned()` is the upload contract, and it is the part to copy
verbatim in spirit:

```js
vd.positions / vd.indices / vd.normals / vd.uvs
vd.applyToMesh(mesh, false)              // static buffers
mesh.setVerticesData("aux",    ..., false, 2)
mesh.setVerticesData("boneIdx",..., false, 4)
mesh.setVerticesData("boneWt", ..., false, 4)
mesh.alwaysSelectAsActiveMesh = true
mesh.isPickable = false
mesh.freezeWorldMatrix()
mesh.doNotSyncBoundingInfo = true
mesh.metadata = { triangles, vertices, fur }
```

The last four lines are one idea: the vertex shader places every vertex,
the mesh world matrix is identity forever, and the CPU bounding box is a
lie, so frustum culling and bounding sync are switched off. Cloth skips
normals entirely because its vertex shader derives them from the grid.

### 2. Figure: the CPU half of the contract

`figure.js` owns the bind table (nine floats per bone: joint, bone
direction, front reference) and per-frame pose. It publishes
`skin = world * invBind` per bone, because geometry is authored in
bind-pose world space. Bone indices B_ROOT 0 to B_FOOT_R 17 are exported
constants shared by `build.js` ring tables and the shader texture layout.
Allocation per frame is zero; everything is flat preallocated arrays.
The worm analogue is the spine frame array: same role, CPU-solved frames
that geometry is bent through, with `wormData` (spineT, arc, angle,
radius) playing the boneIdx/boneWt role.

### 3. Character: one texture, three materials, seven pipelines

`character.js` is the wiring template. The transform texture (48x64
RGBA32F, nearest, clamp) carries bone matrices in rows 0-3 and cloth
nodes in rows 4+. One `update()` writes both and uploads once; nothing
else crosses to the GPU per frame for placement.

Materials are built by factories, and the pattern is reuse by stage:

- body: vertex `char`, fragment `char`.
- cloth: vertex `cloth`, fragment `char`. Same fabric shading, shadow
  lookup, and aerial perspective, literally the same code.
- fur: vertex `fur`, fragment `fur`.
- shadow depth: vertex `charDepth` or `clothDepth`, fragment
  `terrainDepth` (shared, writes NDC depth as R32F colour for PCSS).
- prepass: vertex `charPrepass` or `clothPrepass`, fragment `prepass`
  (shared, writes linear view depth plus specular mask).

Each `ShaderMaterial` declares exact `attributes`, `uniforms`, and
`samplers` lists plus `shaderLanguage: ShaderLanguage.WGSL`. The lists
are the contract Babylon builds the uniform buffer and vertex layout
from; a WGSL declaration missing from the list, or a list entry the WGSL
never declares, is a compile or bind failure. Body attributes:
`position, normal, uv, aux, boneIdx, boneWt`. Cloth drops normal and
bones. Depth and prepass materials declare only what placement needs:
`position, boneIdx, boneWt` (cloth: `position` only) plus `charTex`.
Samplers `skyLUT, cascade0..2` are bound once at construction with
`setTexture`; cascade textures are the shadow system render targets.

Palette lives CPU-side as two vec4 arrays (`matAlbedo`, `matParams`,
8 slots) uploaded per frame, so slot colours stay live-tunable and the
shader holds no baked colours. `backFaceCulling = false` on every
character material because garments are open sheets and the cowl is a
shell; the fragment shader orients normals toward the viewer instead of
trusting winding. All three meshes sit in `renderingGroupId = 1`, the
opaque group, with depth clearing between groups disabled in main.

Per-frame flow is split in two on purpose. `update(dt)` poses the
figure, solves cloth, uploads the transform texture. `sync(cameraPos)`
pushes uniforms later, after the camera moved and cascades refitted;
doing both at one point leaves one a frame stale, and the visible
symptom is a shadow lagging the figure during a fast carve.
`_pushUniforms` sets camera, sun, SH, cascade matrices (via
`bindMatrixArray`, zero-copy), splits, params, shadow texel/softness/
bias (1.4 and 0.012, tighter than terrain to keep boot contact shadow
attached), fog and ambient from settings S, palette arrays, and fur
extras. `viewProjection` is never set by hand; Babylon binds the active
camera matrix, including the jittered one during the prepass, which is
what keeps prepass depth aligned with the beauty pass to the subpixel.

### 4. Shaders: one skinning include, three vertex programs

`char.vertex.wgsl` is 35 lines: declare attributes, uniforms
(`viewProjection`, `cameraPos`), `charTex` plus sampler, varyings
`vWorld, vNormal, vUV, vAux, vViewDist`, then `skinPoint` and
`skinNormal` from `#include<snowCharSkin>`. `charDepth.vertex.wgsl` and
`charPrepass.vertex.wgsl` include the same library and call the same
`skinPoint`; only the projection matrix and outputs differ
(`lightViewProjection` for cascades; clip w as `vViewZ` plus `vMask 0`
for prepass). That shared include is the guarantee that the surface in
the shadow map and the prepass is the surface being drawn. The terrain
paid for that lesson once, per the comments in shadows.js and
depthPass.js: any pass that re-derives placement differently renders a
surface that does not exist.

`char.fragment.wgsl` declares the matching varyings, the four samplers,
and every uniform the material list names, then includes snowNoise,
snowShading, snowSpellLights, snowAtmosphere, and snowShadowLookup.
Includes are registered as fragments; whole shaders are registered under
`<name>VertexShader` and `<name>PixelShader`. `ShaderMaterial` with
`{ vertex: "char", fragment: "char" }` resolves `charVertexShader` and
`charPixelShader` from `ShaderStore.ShadersStoreWGSL`. Mixed pairs work
the same way: `{ vertex: "cloth", fragment: "char" }`,
`{ vertex: "charDepth", fragment: "terrainDepth" }`,
`{ vertex: "charPrepass", fragment: "prepass" }`.

### 5. Registration order in main

`registerShaders()` runs once, before any material is constructed
(main.js line 84, guarded idempotent in registry.js). Then sky, shadow
system, depth pass (creation order is scheduling order for custom render
targets: cascades first, prepass after, beauty last), terrain, figure.
Shadow caster registration happens inside the `Character` constructor
because it only needs the shadow system; prepass registration is a
separate `registerPrepass(depthPass)` call from main because the depth
pass object is main-owned. `warmUp()` compiles every pipeline behind the
loading screen via `whenReady(material, label, [mesh, false])`, which
polls `isReady()` and rejects after 25 s with a WGSL-compile hint. A
shader error therefore surfaces at boot, named, instead of as a freeze
or a silent missing mesh mid-game. Spell light consumers are also wired
in main: `spells.addConsumers(terrain.material, figure.bodyMat,
figure.clothMat, ...)`; only materials whose fragment declares the
spell light uniforms may join that list.

## Load-bearing registration steps, ranked by blast radius

1. Registry entry. Import the WGSL with `?raw`, add
   `wormVertexShader` / `wormPixelShader` (and depth/prepass vertex
   entries) to the SHADERS map, and keep `registerShaders()` ahead of
   every material construction. Missing entry means the effect never
   becomes ready.
2. Attribute list equals WGSL declarations equals uploaded buffers.
   Name, stride, and count must agree across `setVerticesData`, the
   material `attributes` array, and `attribute x: vecNf;` lines. Custom
   attributes (aux stride 2, wormData stride 4) upload after
   `applyToMesh`, exactly as aux/boneIdx/boneWt do.
3. Uniform list equals WGSL declarations, every entry set per frame or
   bound once. The r2-07 `wormTime` incident is the type specimen: a
   declared uniform with no list entry risks compile failure. Samplers
   follow the same rule, bound once at construction.
4. Identity-transform quartet on the mesh: `alwaysSelectAsActiveMesh`,
   `isPickable = false`, `freezeWorldMatrix`,
   `doNotSyncBoundingInfo`. Skip it and Babylon culls a world-space
   tube by a stale local bounding box. The worm vanishes at some camera
   angles while its shadow stays, or the reverse.
5. Rendering group 1 and material assignment before warm-up.
6. Shadow caster registration with a per-cascade material factory.
   `shadows.registerCaster(mesh, (c) => makeDepthMaterial(c), cascades)`
   creates one material per cascade so each holds its own
   `lightViewProjection`, set by the shadow system each frame. The
   `defines: ["CHAR_CASCADE " + c]` line forces a distinct effect per
   cascade. Character casts into 2 of 3 cascades (splits 26/95/330 m);
   fur casts into none, a deliberate cost call documented in place.
7. Prepass registration, separate from shadow registration, through
   `depth.registerCaster(mesh, mat)` with the shared `prepass`
   fragment. Fur is excluded here too, same reasoning.
8. Warm-up every pipeline (beauty, each depth material, prepass) behind
   the loading screen, after one real `update(0)` plus `sync()` so
   buffers hold real positions and uniforms hold real values.
9. Per-frame order: pose and upload in `update`, uniforms in `sync`
   after camera and cascade refit. For the worm, CPU spine bend plus
   `updateVerticesData` for position and normal, then uniform push.

Steps 1 to 3 fail at compile or bind time. Step 4 fails by camera angle.
Steps 6 and 7 fail as missing or wrong shadows and post effects. Step 8
converts all of the above into a named boot error. Step 9 fails as
one-frame lag that reads as cheap without being identifiable.

## Black-scene verdict for a broken worm module

Current state first: the worm in this repo already follows the pattern
closely. Registry holds all four worm shaders, `wormTime` is in the
uniform list and set per frame, depth and prepass materials are
position-only with shared fragments, warm-up covers all pipelines, and
main registers shadow caster plus prepass and awaits `worm.warmUp()`.
Plain geometry or material registration breakage is therefore a weak
suspect for a fullscreen black scene. Ranked by mechanism:

- Boot stall (plausible, looks black): a WGSL compile error in any worm
  pipeline makes `whenReady` poll for 25 s and then reject inside
  awaited `worm.warmUp()`. The loading screen or a black canvas is what
  the player sees, with a named error in console. This is the only
  registration-class failure that blacks the whole frame, and it does so
  by never starting the render loop.
- Camera-covering geometry (plausible): positions are world space,
  culling is disabled by design, back face culling is off, and the hide
  is dark. NaN, exploded, or origin-collapsed spine output can put a
  42 m tube across the camera or smear triangles over the screen. A
  zeroed buffer is harmless (degenerate at origin); a NaN buffer is the
  dangerous one, because rasterisation of NaN clip positions is
  driver-defined. Guard the spine solve and assert finite positions in
  the first update.
- Prepass poison (plausible, insidious): the prepass feeds TAA, light
  shafts, depth of field, and reflections. A worm prepass writing NaN
  or near-zero `vViewZ` over a large screen area can black the post
  chain while the beauty pass is fine. Same shape for shadow depth:
  poisoned cascade depth darkens lit surfaces broadly, though it
  rarely reaches full black because ambient and aerial terms remain.
- Beauty material failure alone (weak): an unregistered shader name, a
  missing uniform entry, or an attribute mismatch makes the worm
  pipeline never ready. With warm-up awaited, that is the boot stall
  above. Without warm-up, the rest of the scene renders and the worm is
  simply absent. It cannot black terrain and sky by itself.
- Missing shadow or prepass registration (not black): the worm floats
  without a cast shadow and post effects treat it as sky-depth. Ugly,
  legible, and exactly the gap map 06 flagged. Never a black scene.

Verdict: if the scene is black with HUD alive, suspect prepass/post
poison or camera-covering NaN geometry before suspecting worm material
registration. If the scene never leaves loading, suspect a worm WGSL
compile error caught by warm-up. Both are testable in minutes by the
slice order below.

## Smallest Step 7 worm addition plan

Reuse, do not reinvent. One mesh, one beauty material, one depth vertex
shader, one prepass vertex shader, shared fragments, CPU spine bend.
Add in slices, screenshot and console check after each slice, stop at
the first slice that breaks.

Slice A, registry plus static beauty only. Register `worm`,
`wormDepth`, `wormPrepass` vertex shaders and `worm` fragment. Build
the tube once from one builder only: keep the live builder inside
`worm.js` or adopt `wormGeometry.js`, and delete the other path later;
r2-07 records that `wormGeometry.js` currently has no importer, and two
builders honouring one contract will drift. Upload position, normal, uv
through `VertexData`, aux stride 2 and wormData stride 4 through
`setVerticesData`, updatable true only where per-frame rewrites land
(position, normal). Apply the identity quartet, rendering group 1,
`backFaceCulling = false` for the throat. Material attributes
`position, normal, uv, aux, wormData`; uniforms and samplers exactly as
map 06 lists plus `wormTime`; bind skyLUT and cascade0..2 once. Park
the worm straight, visible, beside the rider spawn. Gate: screenshot
shows a lit tube receiving cascade shadow, console clean.

Slice B, per-frame uniforms. Push camera, sun, SH, cascades, fog,
ambient, `wormMouthGlow`, `wormTint`, `wormTime` in the sync slot after
cascade refit, mirroring `Character.sync`. Gate: worm shading tracks
sun and fog settings live; no one-frame shadow lag while moving.

Slice C, shadow casting. `registerShadowCaster(2)` with per-cascade
materials, vertex `wormDepth`, fragment `terrainDepth`, attributes
`position` only, uniform `lightViewProjection`, cascade define per
material. Two cascades cover the 95 m split, enough for a 42 m body
near the rider. Gate: cast shadow on dunes, no acne at bias 0.02,
tune bias before touching anything else.

Slice D, prepass. `registerPrepass(depthPass)`, vertex `wormPrepass`,
fragment `prepass`, attributes `position` only, `vMask 0`. Gate:
screenshot with post on; if the frame blacks here and only here, the
prepass slice is the culprit and slices A to C stand proven.

Slice E, spine bend. Turn on CPU per-frame position and normal rewrite
from spine frames, seeded at spawn, finite-value assert in development
builds. Vertex relief, breathing, and mouth glow from r2-06 and r2-07
ride along only after the bend is proven, because depth and prepass
draw the undisplaced tube and the accepted mismatch (about 4 cm typical
at the head ring) was judged invisible at ride distance. Gate: ride POV
screenshot, head, rings, teeth, and cast shadow all present.

Explicitly out of Step 7: spell light consumer registration (worm
fragment declares no spell light uniforms; adding it to
`addConsumers` without the declarations breaks the uniform contract),
fur-style shell extras, second worm mesh, and any new include. The
character proves one mesh with material slots in aux carries a whole
figure; four worm slots (hide, lip, mouth, teeth) need no more.

## Checks run

- Read pristine `build.js` (756 lines), `figure.js` (619),
  `character.js` (520), `char.vertex.wgsl`, `char.fragment.wgsl`
  declarations, `charDepth` and `charPrepass` vertex shaders, shared
  `prepass` and `terrainDepth` fragments, `lib/charSkin.wgsl`,
  `registry.js`, `render/shadows.js` registration and matrix binding,
  `render/depthPass.js`, main boot order, and `core/gpuUtil.js`
  whenReady semantics.
- Read prior maps 06, r2-06, r2-07 in full.
- Grepped current worm wiring: registry entries, material attribute,
  uniform and sampler lists, WGSL declarations across all four worm
  shaders, shadow and prepass registration, warm-up, uniform pushes,
  main call sites. Lists agree, including `wormTime`.
- No GPU compile or screenshot proof: VM has no WebGPU adapter. Slice
  gates above are written for Anthony desktop Chrome, per standing
  screenshot rules.
