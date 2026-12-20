# R4-23 Worm Body: added-module design for step 3e

Employee 23. Status: design only, zero code edits in this round.
Scope from COMPANY.md: step 3e, worm body as an added module, own commit,
screenshot gate in Anthony Chrome, revert point is the last green commit.
Riding mechanics stay with employee 24 in step 3f. This design keeps the
figure, controller, wake, terrain, settings and post chain untouched.

Sources read line by line for this report:

- Clean tree: `src/main.js`, `src/shaders/registry.js`,
  `src/character/build.js`, `src/character/character.js`,
  `src/character/controller.js`, `src/vfx/surfWake.js`,
  `char.vertex.wgsl`, `charDepth.vertex.wgsl`, `charPrepass.vertex.wgsl`,
  `char.fragment.wgsl`, `wake.vertex.wgsl`, `wakeDepth.vertex.wgsl`,
  `wakePrepass.vertex.wgsl`, `wakeDepth.fragment.wgsl`,
  `wakePrepass.fragment.wgsl`, `prepass.fragment.wgsl`,
  `terrainDepth.fragment.wgsl`, `lib/wake.wgsl`, plus signature and
  contract reads of `figure.js`, `cloth.js`, `snowContact.js`,
  `render/shadows.js`, `render/depthPass.js`, `spells/spellLights.js`,
  `core/settings.js`, `core/gpuUtil.js`, `lib/shading.wgsl`,
  `lib/atmosphere.wgsl`, `lib/shadowLookup.wgsl`, `lib/charSkin.wgsl`,
  `lib/noise.wgsl`, `lib/spellLights.wgsl`, `wake.fragment.wgsl`.
- Old broken tree, reference only:
  `docs/company/06-worm-geometry.md` and `07-worm-animation.md`.

## 1. Line-by-line map of the reference patterns

### Character: static geometry plus a transform texture

- `build.js` builds geometry once at load and allocates freely. A small
  `Builder` collects `pos`, `nrm`, `uv`, `aux`, `boneIdx`, `boneWt`, `idx`.
  `aux` is `(materialId, bakedOcclusion)` on the body. UVs are metres of
  surface, so shader detail scales stay physical. Normals come from one
  area-weighted smooth-normal pass in `computeNormals`, closed rings share
  the seam vertex. `finishSkinned` uploads with `VertexData.applyToMesh(mesh, false)`,
  adds custom attributes with `setVerticesData(name, data, false, stride)`,
  then sets `alwaysSelectAsActiveMesh`, `isPickable = false`,
  `freezeWorldMatrix()`, `doNotSyncBoundingInfo = true`, and
  `mesh.metadata = { triangles, vertices }`. The world matrix stays identity
  forever because the vertex shader places every vertex.
- `character.js` owns meshes, materials and pipelines. Constructor order:
  simulation objects, data texture, palette arrays, meshes, materials,
  `renderingGroupId = 1`, shadow caster registration, triangle count,
  scratch vectors, initial visibility from settings. Materials are
  `ShaderMaterial` with `shaderLanguage: ShaderLanguage.WGSL`, explicit
  `attributes`, `uniforms`, `samplers` lists, `backFaceCulling = false`,
  static textures bound once in the constructor (`skyLUT`, `cascade0..2`
  from `sky.lut` and `shadows.maps` in a `CASCADE_COUNT` loop).
- Shadow casting goes through `shadows.registerCaster(mesh, makeMaterial, CHAR_CASCADES)`
  with `CHAR_CASCADES = 2`. The factory builds one depth material per
  cascade, named `vertex + cascade`, fragment `terrainDepth`, with
  `defines: ["CHAR_CASCADE " + cascade]` so each cascade holds its own
  `lightViewProjection`. Depth materials collect into `this._depthMats`.
- `registerPrepass(depth)` builds one prepass material per mesh, vertex
  `charPrepass` or `clothPrepass`, fragment `prepass`, and calls
  `depth.registerCaster(mesh, mat)`. Fur skips shadow and prepass, with the
  reason written in a comment at the registration site.
- Frame work splits in two. `update(dt)` poses and simulates, then uploads
  one texture. `sync(cameraPos)` pushes uniforms after the camera and
  cascades move. `_pushUniforms` writes the shared lighting block per
  material: `cameraPos`, `sunDir`, `sunRadiance`, `shR` from sky,
  `bindMatrixArray(m, "cascadeMatrices", sh.matrixData)`, `cascadeSplits`
  through a preallocated `Vector4`, `cascadeParams`, `shadowTexel`,
  `shadowSoftness` 1.4, `shadowBias` 0.012, then fog and ambient values
  from settings `S`. Scratch lives at module scope or on `this`.
  Allocation per frame: none, stated in the file header and kept.
- `warmUp()` awaits `whenReady(material, label, [mesh, false])` for beauty,
  depth and prepass materials. `setVisible(v)` flips mesh visibility.
  `dispose()` disposes meshes, materials and the texture.
- `controller.js` is the state source. Fields the worm may read:
  `position`, `velocity`, `acceleration`, `facing` (yaw, forward is
  `(sin(facing), cos(facing))` in XZ), `speed`, `speed01`, `surf` (eased
  0..1), `lean`, `carve`, `groundY`, `groundNormal`. There is no
  `breach01` field in the clean tree. `position.y` snaps to
  `terrain.heightAt(x, z)` with damping. `SURF_MAX` is 19.5.
- `figure.js`, `cloth.js`, `snowContact.js` matter here only as ordering
  facts: figure pose reads the controller, contact stamps after the pose,
  and `Character.update` runs before `contact.update` in main.

### Wake: spine history plus a data texture plus a shared include

- `surfWake.js` keeps a spine ring of `SPINE_MAX = 96` samples laid every
  `SPINE_STEP = 0.30` m of travel. Parallel preallocated `Float32Array`
  fields hold position, right vector, travel odometer, laid clock,
  strength and carve. The head sample rewrites every frame and commits
  once it has moved one step, seeding the next live sample from itself.
  `_retire` drops old samples, `_resolve` computes per-column values on
  the CPU and writes a `96 x 3` RGBA float `RawTexture` (nearest, clamp).
  Decisions that need one answer for both sides get resolved on the CPU
  and shipped as numbers, a rule stated in the `_resolve` comment.
- The mesh is a static lattice from `buildLattice`: `position` is
  `(column, row, side)`, uploaded once with `applyToMesh(mesh, false)`,
  same identity-matrix flags and `metadata` as the character meshes.
  The vertex shader places every vertex from the data texture.
- `lib/wake.wgsl` holds the surface definition once, shared by beauty,
  depth and prepass vertex shaders, so the shadow shape and the drawn
  shape cannot drift. Spine position uses Catmull-Rom through samples,
  scalars use smoothstep-weighted interpolation. Texture layout is
  documented in the lib header, one column per sample, column 0 at the bow.
- Material wiring mirrors the character: one beauty material named
  `surfWake`, vertex `wake`, fragment `wake`, attributes `["position"]`,
  uniforms list ending in `...SPELL_LIGHT_UNIFORMS`, samplers
  `wakeTex`, `skyLUT`, `cascade0..2`, `backFaceCulling = false`,
  `renderingGroupId = 1`, starts invisible.
  `shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WAKE_CASCADES)`
  with `WAKE_CASCADES = 2`, depth vertex `wakeDepth`, depth fragment
  `wakeDepth` (own fragment because erosion discards), defines
  `WAKE_CASCADE`. `registerPrepass(depth)` uses vertex `wakePrepass`,
  fragment `wakePrepass`, same discard rule.
- `update(dt, cameraPos)` advances the spine, resolves, sets
  `mesh.isVisible`, uploads the texture and pushes uniforms only while
  visible, then emits plume spray. Uniform push mirrors the character
  block, with `shadowSoftness` 1.5 and `shadowBias` 0.018, plus wake
  scalars pushed into depth and prepass materials too, so all three
  passes read the same frame state.
- `warmUp()` lays a synthetic straight spine first, uploads, forces
  visible, pushes uniforms, then awaits `whenReady` for beauty, depth
  and prepass. Warm-up frames rasterise real triangles.
  `setEnabled(v)` is the settings toggle hook. `this.debug = 0` is a
  console diagnostic field. `dispose()` mirrors the character.

### Shader shape shared by character and wake

- Vertex shaders declare `attribute` lines with unit comments, `uniform`
  lines, `var name: texture_2d<f32>` plus `var nameSampler: sampler` pairs,
  `varying` lines, then `@vertex fn main(input: VertexInputs) -> FragmentInputs`
  writing `vertexOutputs.*` and `vertexOutputs.position`.
  `viewProjection` and `lightViewProjection` are Babylon-bound uniforms,
  listed in the material uniforms array, never set from JS.
- Fragment shaders include in this order: `snowNoise`, `snowShading`,
  `snowSpellLights`, `snowAtmosphere`, then varying, sampler and uniform
  declarations, then `#include<snowShadowLookup>` last, because the lookup
  reads `uniforms.cascadeMatrices`, `cascadeSplits`, `cascadeParams`,
  `shadowTexel`, `shadowSoftness`, `shadowBias`, `sunDir` and the
  `cascade0..2` sampler pairs by name. `sunShadow(world, geoN, viewDist, noiseRot)`
  returns the shadow factor. Lighting helpers on offer: `wrapDiffuse`,
  `distributionGGX`, `visSmithGGXCorrelated`, `fresnelSchlick`,
  `backScatter`, `shIrradiance`, `spellLightingSurface`,
  `applyAerial(color, cameraPos, world, viewDir, sunDir, skyLUT, skyLUTSampler, sunRadiance, fogDensity, fogHeightFalloff, fogStart, aerialStrength)`,
  `dirToLatLong`, plus `hash21`, `noise2`, `ign` and the constant `PI`
  from `snowNoise`.
- Both fragment shaders turn the normal toward the viewer before shading
  and keep the pre-turn normal as `geoN` for the shadow lookup.
  `vViewDist` rides as a varying for cascade choice and detail fades.
  Final line writes `fragmentOutputs.color = vec4f(color, 1.0)`.
- Depth fragment `terrainDepth` writes `vec4f(input.position.z, 0, 0, 1)`.
  Prepass fragment `prepass` reads varyings `vViewZ` and `vMask` and
  writes `vec4f(vViewZ, vMask, 0, 1)`. `vMask` 0 means matte, 1 means
  mirror ice for the reflection pass. A caster with nothing to discard
  reuses both fragments and writes only vertex shaders, exactly as the
  character does.
- `registry.js` imports every WGSL file with `?raw`, puts libs in
  `INCLUDES` under `snow`-prefixed names, whole shaders in `SHADERS`
  under `<name>VertexShader` and `<name>PixelShader`, and
  `registerShaders()` copies both maps into the Babylon shader store
  once, before any material exists. Material shader names are the bare
  `<name>` strings: `char`, `cloth`, `wake`, `wakeDepth`, `wakePrepass`.
- `main.js` construction order: sky, shadows, depthPass, terrain,
  controller, figure, spray, contact, wake, spells, post, overlay.
  `spells.addConsumers(terrain.material, figure.bodyMat, figure.clothMat, wake.material, spray.material)`
  is the single list of spell-lit materials. Warm-up order: terrain,
  figure, spray, wake, spells, sky, depthPass, post, then three real
  frames. Loop order per frame: `character.update`, play-area clamp,
  `figure.update`, `contact.update`, `rig.update`, `post.update`,
  `sky.update`, `sky.render`, `shadows.update`, `spells.update`,
  `terrain.update`, `figure.sync`, `wake.update`, `spray.update`,
  `scene.render`. Triangle stats sum `metadata.triangles` per system.
  `globalThis.SNOWFLOW` exposes every system for console work.

## 2. What the old worm notes give, and what changes for the clean tree

Keep from employee 6: procedural tube geometry, mouth funnel with five
teeth rings, ring plates at 1.35 m pitch, `aux` as `(materialId, occlusion)`
with ids 0 hide, 1 lip, 2 mouth, 3 teeth, `wormData` as
`(spineT, arc, angle, radius)`, uv.x counting plates from the mouth,
pure module with no imports so plain node can build and check it.
Keep from employee 7: spine history behind the rider, head integrated
forward from facing, undulation with zero amplitude at the rider station,
tail sinking into the sand, teleport reseed, live readouts
(`headPosition`, `headDirection`, `riderBackY`, `mouth01`, `mouthGlow`),
zero allocation in `update`.

Reconcile before any code lands:

1. Length conflict. Employee 6 built 42 m, employee 7 animated 63 m
   (15 m head lead, 48 m tail). Pick 63 m total spine, geometry built at
   length 63 through the existing options argument. Plate pitch stays
   1.35 m because uv.x counts plates by arc, independent of total length.
2. Placement mechanism. Employee 7 rewrote world-space position and
   normal buffers on the CPU every frame. The clean-tree patterns point
   the other way: character geometry stays static and a texture carries
   transforms, wake geometry stays static and a texture carries the
   spine. The worm is a swept tube on a spine, so it takes the wake
   route with character-style static attributes. CPU writes one small
   spine texture per frame. Vertex skinning lives in one shared lib
   include, so beauty, depth and prepass evaluate the identical surface.
   This also deletes the old optional-registration requests: shadow
   casting and prepass ship in the first diff, following wake exactly.
3. Rider height contract flips sign. Employee 7 put the spine centre at
   `controller.position` and asked the CEO to lift the figure 1.2 m.
   Step 3e may touch zero figure code, so the worm places its spine
   centre below the controller by the back-top offset and the feet land
   on the hide with the figure exactly as it stands today. Employee 24
   inherits a working contact and spends step 3f on surf-state feel.
4. `breach01` does not exist in the clean controller. Step 3e reads
   `surf`, `speed`, `speed01`, `lean`, `carve`, `facing`, `position`,
   `velocity` only. Breach lift arrives with employee 24 if it lands.
5. Culling conflict. Employee 6 said back-face culling can stay on,
   employee 7 turned it off for the throat interior. Character and wake
   both run with culling off. Worm runs culling off.
6. Shadow constants. Employee 6 suggested softness 1.4, bias 0.012
   (character values). Employee 7 pushed 1.5 and 0.02. Wake values
   1.5 and 0.018 fit a large soft body better. Start there, tune from
   the gate screenshot.
7. Spell lights were missing from both old contracts. Character and
   wake materials both declare `SPELL_LIGHT_UNIFORMS`, include
   `snowSpellLights`, and join `spells.addConsumers`. Worm does the
   same, one added argument in main.
8. Prepass mask. Old prepass sketch wrote `vMask` correctly. Keep
   `vMask = 0.0`, hide is matte. Reflection pass stays untouched.

## 3. Added-module design

### New files, all additive

| File | Role | Pattern source |
|---|---|---|
| `src/worm/wormGeometry.js` | Pure geometry builder, no imports, node-checkable | employee 6, `build.js` conventions |
| `src/worm/worm.js` | `Sandworm` class: spine sim, texture, materials, uniforms | `surfWake.js` structure, `character.js` wiring |
| `src/shaders/lib/worm.wgsl` | Spine fetch, frame, tube skinning, shared by three vertex shaders | `lib/wake.wgsl`, `lib/charSkin.wgsl` |
| `src/shaders/worm.vertex.wgsl` | Beauty vertex | `char.vertex.wgsl` |
| `src/shaders/worm.fragment.wgsl` | Hide, lip, mouth, teeth shading | `char.fragment.wgsl`, employee 6 shading summary |
| `src/shaders/wormDepth.vertex.wgsl` | Cascade depth vertex, fragment reuses `terrainDepth` | `charDepth.vertex.wgsl` |
| `src/shaders/wormPrepass.vertex.wgsl` | Prepass vertex, fragment reuses `prepass` | `charPrepass.vertex.wgsl` |

No new settings keys in step 3e. Tuning constants live at the top of
`worm.js` with reason comments, wake style. A `showWorm` toggle can join
settings later as its own reviewed diff with schema entry.

### Geometry module

Port employee 6 builder with these fixed choices:

- Local space: mouth rim at z = 0, lip forward to z = +0.62, body along
  -Z, head faces +Z, spine axis on Z. Length 63, maxRadius 2.65,
  ringPitch 1.35, segments 240, radial 28 as starting values.
- Exports: `buildWormGeometry(segments, radial, options)`,
  `wormRadiusAt(spineT, maxRadius)`, `WORM_MAT_HIDE/LIP/MOUTH/TEETH`,
  `WORM_DEFAULTS`, `WORM_ATTRIBUTES`, plus `WORM_RIDER_ARC = 15` and
  `WORM_BACK_OFFSET`, the back-top height above the spine centre at the
  rider station, computed from the profile at build time and verified
  in the node check. Top of back sits near 0.89 times profile radius,
  per employee 6.
- Return object keeps employee 6 fields: `positions`, `normals`, `uvs`,
  `aux`, `wormData`, `indices`, counts, `bounds`. Positions and normals
  stay in local tube space for the life of the mesh. The old per-frame
  CPU rewrite recipe is retired.
- Expected size near employee 6 counts: about 8.3k vertices, about
  14.9k triangles. One draw in beauty, two in cascades, one in prepass.

### Spine simulation in `worm.js`

Class shape mirrors `SurfWake`:

```js
export class Sandworm {
    constructor(scene, sky, shadows, controller, terrain)
    registerPrepass(depth)
    setVisible(v)
    update(dt, cameraPos)
    async warmUp()
    dispose()
    // fields: mesh, material, headPosition, headDirection,
    //         riderBackY, mouth01, mouthGlow, debug
}
```

Constructor argument order follows wake minus spray. Spray emission from
the worm waits for a later step, so spray stays out of the signature.

Spine model, resolved on the CPU every frame into preallocated arrays:

- History ring behind the rider, sampled every 0.6 m of travel,
  preallocated, employee 7 pattern. Head stations integrate forward
  from `controller.facing`, bent by `carve` and `lean`, head height
  scaling with `speed01`. Tail stations follow history, spine centre
  sinking below sand level toward the tip, dorsal ridge showing.
- Rider station is the anchor: spine centre equals
  `controller.position` lowered by `WORM_BACK_OFFSET`, so
  `riderBackY` equals `controller.position.y` while grounded and the
  figure stands on the hide with zero figure changes.
- Undulation: travelling sine along arc, lateral plus vertical, phase
  advancing with ground speed plus an idle breathing rate, amplitude
  envelope zero at the rider station, tail amplitude up to about 1.1 m.
  Ring banding pulse fades out at the rider station, radius scale
  exactly 1 there, so the standing platform holds still.
- Mouth openness `mouth01` from `speed01` and `surf`, eased.
  `mouthGlow` follows `mouth01`, base 0.12, ceiling 1.0, feeding the
  `wormMouthGlow` uniform. Breach coupling waits for employee 24.
- Teleport guard: rider jump over 10 m reseeds history straight behind
  facing. Spawn and warm-up use the same seed path.
- Visibility: always visible from spawn, head raised ahead of the
  rider, body under the feet. The step 3e screenshot gate then needs
  zero special input, and walking on the back reads as the game fantasy
  while employee 24 tunes surf feel. `setVisible` exists for console
  and future settings work.
- Zero allocation in `update`: history ring, station arrays, texture
  staging array, scratch vectors all allocated in the constructor.
  Per-frame work is arithmetic, one texture upload, uniform setters.

Station resampling: CPU resolves `WORM_STATIONS = 96` stations at fixed
arc spacing covering the 63 m spine, head station first, mirroring wake
column 0 at the bow. Each station carries position, right vector, up
vector, radius scale and mouth openness. Forward derives in shader as
`cross(right, up)`, which gives +Z for right +X and up +Y, matching the
geometry head direction.

### Spine texture layout

`RawTexture` RGBA float, 96 wide, 4 tall, nearest sampling, clamp wrap,
same creation call shape as wake `dataTex`. Documented in the lib header,
wake style:

```text
row 0   (spineX, spineY, spineZ, arcFromMouth)
row 1   (rightX, rightY, rightZ, radiusScale)
row 2   (upX, upY, upZ, mouth01)
row 3   (undulationPhase, glow01, 0, 0)   reserved, written as zeros for now
```

Row 3 ships as zeros in step 3e so the layout can grow without a shader
contract change later. Texture name in shaders: `wormTex`.

### Skinning in `lib/worm.wgsl`, include name `snowWorm`

Functions, all `worm`-prefixed at top level:

- `wormStation(tex, u)` fetches and blends two neighbouring stations
  with smoothstep weighting, wake `wakeScalars` style.
- `wormSpinePoint(tex, u)` Catmull-Rom through station positions,
  wake `wakeSpine` style, so the tube bends smoothly between stations.
- `wormSkinPoint(tex, localPos, wormData)` maps arc to station
  parameter `u = clamp(arc / WORM_LENGTH, 0, 1)`, then returns
  `spine + right * local.x * radiusScale + up * local.y * radiusScale + forward * (local.z + arc)`.
  The `local.z + arc` term is near zero along the body and carries lip
  and teeth offsets at the head, employee 6 recipe. Mouth stations
  scale cross-section by `mouth01` near arc 0, throat folding inside
  the head as openness drops.
- `wormSkinNormal(tex, localNormal, wormData)` rotates the local normal
  by the station frame, dividing cross-section components by
  `radiusScale`, then normalises with a length guard. Rigid-frame
  rotation matches `skinNormal` in `charSkin`: curvature derivative
  terms stay out, plate shading hides the approximation.
- Constants `WORM_STATIONS_F`, `WORM_LENGTH` declared in the lib, kept
  in sync with `worm.js` by comment at both sites, wake `WAKE_STEPS`
  style. JS also pushes `wormStations` as a uniform so the count has
  one runtime source, wake `wakeCols` style.

### Materials

One beauty material `sandworm`, vertex `worm`, fragment `worm`.
Depth materials `wormDepth0`, `wormDepth1`, vertex `wormDepth`,
fragment `terrainDepth`, defines `WORM_CASCADE 0/1`,
`WORM_CASCADES = 2` matching character and wake. A 63 m body spans
cascade 1 easily, tail shadow beyond cascade 1 is the known trade.
Bumping to 3 later is one constant change, decided from the gate shot.
Prepass material `wormPrepass`, vertex `wormPrepass`, fragment
`prepass`. All three set `backFaceCulling = false`. Mesh
`renderingGroupId = 1`, identity-matrix flags and `metadata` copied
from `buildLattice`. Static attributes upload once, `applyToMesh(mesh, false)`,
custom attributes `aux` stride 2 and `wormData` stride 4 through
`setVerticesData(..., false, stride)`.

`warmUp()` follows wake: seed spine straight behind facing at spawn,
resolve stations, upload texture, force visible, push uniforms, await
`whenReady` for beauty, depth and prepass materials. The three real
warm-up frames in main then rasterise the worm behind the loading
screen, and a WGSL compile error surfaces as a loading failure with the
material label, never as a black first frame.

## 4. Shader contract, exact

### Attributes, beauty vertex

```wgsl
attribute position: vec3f;   // local tube space, head +Z, body -Z
attribute normal: vec3f;     // local tube normal, unit
attribute uv: vec2f;         // x counts ring plates from mouth, y around body
attribute aux: vec2f;        // x material id 0 hide 1 lip 2 mouth 3 teeth, y occlusion
attribute wormData: vec4f;   // spineT, arc metres from mouth, angle radians, radius metres
```

Depth and prepass vertices declare `position` and `wormData` only.
Skinning needs arc from `wormData.y` and nothing else.

### Uniforms, beauty material, JS list order

```js
uniforms: [
    "viewProjection", "cameraPos",
    "wormStations", "wormMouthGlow", "wormTint",
    "sunDir", "sunRadiance", "shR",
    "cascadeMatrices", "cascadeSplits", "cascadeParams",
    "shadowTexel", "shadowSoftness", "shadowBias",
    "fogDensity", "fogHeightFalloff", "fogStart", "aerialStrength",
    "ambientIntensity",
    ...SPELL_LIGHT_UNIFORMS,
]
```

WGSL declarations: `viewProjection: mat4x4f`, `cameraPos: vec3f`,
`wormStations: f32`, `wormMouthGlow: f32`, `wormTint: vec3f`,
`sunDir: vec3f`, `sunRadiance: vec3f`, `shR: array<vec4f, 9>`,
`cascadeMatrices: array<mat4x4f, 3>`, `cascadeSplits: vec4f`,
`cascadeParams: array<vec4f, 3>`, `shadowTexel: f32`,
`shadowSoftness: f32`, `shadowBias: f32`, `fogDensity: f32`,
`fogHeightFalloff: f32`, `fogStart: f32`, `aerialStrength: f32`,
`ambientIntensity: f32`, `spellLightPos: array<vec4f, 4>`,
`spellLightCol: array<vec4f, 4>`, `spellLightCount: f32`.
Vertex stage declares the subset it reads: `viewProjection`,
`cameraPos`, `wormStations`. Fragment stage declares the rest.
`wormStations` and `wormMouthGlow` also push into depth and prepass
materials if their vertex shaders declare them, wake uniform-push style.
Depth vertex declares `lightViewProjection: mat4x4f` and
`wormStations: f32`. Prepass vertex declares `viewProjection: mat4x4f`
and `wormStations: f32`.

Uniform sources, pushed every frame in `_pushUniforms`, character and
wake block verbatim: `cameraPos` from the update argument, `sunDir`
`setVector3`, `sunRadiance` `setColor3`, `shR` `setArray4` from sky,
`bindMatrixArray` for `cascadeMatrices`, `cascadeSplits` through a
preallocated `Vector4`, `cascadeParams` `setArray4`, `shadowTexel`
from `shadows.texelSize`, `shadowSoftness` 1.5, `shadowBias` 0.018,
fog values and `ambientIntensity` from settings `S`,
`wormMouthGlow` from `mouthGlow`, `wormTint` white through a
preallocated `Color3`, `wormStations` set once at construction and
again in warm-up, wake `wakeCols` style. Spell light uniforms get
written by the spell system through `addConsumers`, never by worm code.

### Samplers

```js
samplers: ["wormTex", "skyLUT", "cascade0", "cascade1", "cascade2"]
```

Bound once in the constructor: `wormTex` to the spine texture,
`skyLUT` to `sky.lut`, `cascade0..2` to `shadows.maps[i]` in a
`CASCADE_COUNT` loop. Depth and prepass materials bind `wormTex` only.
WGSL sampler pairs follow house naming: `wormTex` plus `wormTexSampler`,
`skyLUT` plus `skyLUTSampler`, `cascade0` plus `cascade0Sampler`, and
so on. Babylon pairs texture and sampler by that suffix rule.

### Varyings, beauty pass

```wgsl
varying vWorld: vec3f;
varying vNormal: vec3f;
varying vUV: vec2f;
varying vAux: vec2f;
varying vWorm: vec4f;      // wormData passthrough for plate and mouth shading
varying vViewDist: f32;
```

Prepass vertex writes `vViewZ: f32` and `vMask: f32`, matching
`prepass.fragment.wgsl`. Depth vertex writes no varyings, matching
`terrainDepth.fragment.wgsl`.

### Includes

- `worm.vertex.wgsl`: `#include<snowWorm>` only.
- `wormDepth.vertex.wgsl`, `wormPrepass.vertex.wgsl`: `#include<snowWorm>` only.
- `worm.fragment.wgsl`: `snowNoise`, `snowShading`, `snowSpellLights`,
  `snowAtmosphere`, declarations, then `snowShadowLookup` last.
  Fragment shading per employee 6 summary: plate banding from
  `fract(vUV.x)`, groove darkening with baked occlusion, dorsal to belly
  albedo ramp from `vWorm.z` angle, seamless mottling from circular
  angle coordinates, wet sheen in the mouth, spice glow from
  `wormMouthGlow` deep in the throat, wrapped diffuse, one GGX lobe,
  SH ambient with sand bounce from below, `sunShadow` receive,
  `spellLightingSurface`, `applyAerial` last. Detail fades key off
  `vViewDist`, char weave fade style.
- `lib/worm.wgsl` includes nothing. It reads no uniforms by name except
  through function parameters, so depth and prepass reuse it unchanged.

## 5. Smallest integration diff

New files: the seven listed in section 3. Edited files: two,
`src/shaders/registry.js` and `src/main.js`. Zero lines deleted,
zero settings changes, zero controller, figure, wake or terrain changes.

`registry.js`, ten added lines:

```js
import wormLib from "./lib/worm.wgsl?raw";
// with the other whole-shader imports:
import wormVert from "./worm.vertex.wgsl?raw";
import wormFrag from "./worm.fragment.wgsl?raw";
import wormDepthVert from "./wormDepth.vertex.wgsl?raw";
import wormPrepassVert from "./wormPrepass.vertex.wgsl?raw";
// in INCLUDES:
snowWorm: wormLib,
// in SHADERS:
wormVertexShader: wormVert,
wormPixelShader: wormFrag,
wormDepthVertexShader: wormDepthVert,
wormPrepassVertexShader: wormPrepassVert,
```

`main.js`, eight touched lines at existing anchors:

```js
import { Sandworm } from "./worm/worm.js";
// after wake construction and wake.registerPrepass(depthPass):
const worm = new Sandworm(scene, sky, shadows, character, terrain);
worm.registerPrepass(depthPass);
// spells.addConsumers gains one argument:
spells.addConsumers(
    terrain.material, figure.bodyMat, figure.clothMat,
    wake.material, spray.material, worm.material
);
// warm-up, after await wake.warmUp():
await worm.warmUp();
// loop, after figure.sync(rig.camera.position), before wake.update:
worm.update(dt, rig.camera.position);
// triangle stats gain one term: + worm.mesh.metadata.triangles
// SNOWFLOW export gains worm
```

Loop slot reasoning: after `shadows.update` through `figure.sync`, so
cascade uniforms carry this frame matrices, character reasoning verbatim.
Before `wake.update` and `spray.update`, so later spray work can read
worm readouts in the same frame. Construction before spells so the
material joins `addConsumers` in the same diff.

Gate for the step 3e commit: build passes, parent screenshot in Anthony
Chrome shows desert scene rendering, character moving, worm head ahead
and body under the feet with cast shadow, console clean. Revert is the
single step 3e commit. Failure modes stay contained: a worm shader
compile error fails warm-up with a labelled message during loading,
and removing the main.js lines restores the exact prior game.

## 6. Reserved word rules

Round 3 lesson, recorded in the old tree debug reports: `let patch = ...`
in a sand fragment shader broke material compile, because `patch` sits
on the WGSL reserved word list. The clean tree documents the trap at
`lib/terrain.wgsl`: "`scour`, not `patch`". Build success proves
nothing here, WGSL bundles as strings and compiles at runtime in
Babylon. Rules for every new worm identifier:

1. Prefix every top-level WGSL name with `worm` or `WORM_`:
   functions `wormSkinPoint`, constants `WORM_LENGTH`, uniforms
   `wormTex`, `wormStations`, `wormMouthGlow`, `wormTint`, varyings
   `vWorm`. Prefixed names clear the reserved list and clear collisions
   with include-expanded helpers (`noise2`, `hash21`, `ign`, `PI`,
   `wrapDiffuse`, `sunShadow`, `applyAerial`, `spellLightingSurface`)
   in one move.
2. Banned as identifiers, reserved or keyword in WGSL, with the worm
   vocabulary traps first: `patch`, `sample`, `filter`, `common`,
   `partition`, `active`, `cast`, `class`, `union`, `enum`, `template`,
   `this`, `super`, `self`, `type`, `ref`, `ptr`, `handle`, `target`,
   `resource`, `namespace`, `using`, `module`, `import`, `export`,
   `extern`, `static`, `inline`, `virtual`, `interface`, `extends`,
   `implements`, `public`, `private`, `protected`, `abstract`, `final`,
   `async`, `await`, `yield`, `do`, `try`, `catch`, `throw`, `new`,
   `delete`, `in`, `out`, `inout`, `asm`, `precise`, `restrict`,
   `coherent`, `volatile`, `readonly`, `writeonly`, `centroid`, `flat`,
   `smooth`, `invariant`, `precision`, `highp`, `mediump`, `lowp`.
   Natural worm words on this list: a sand `patch`, a spine `sample`,
   a `filter` pass, a `cast` shadow flag. Rename on sight:
   `patchTone`, `station`, `smoothPass`, `castsShadow`.
3. Babylon dialect names stay exactly as the originals use them and
   never get reused for worm variables: `attribute`, `uniform`,
   `varying`, `vertexInputs`, `vertexOutputs`, `fragmentOutputs`,
   `uniforms`, `VertexInputs`, `FragmentInputs`, `FragmentOutputs`,
   and the `input` parameter of `fn main`. Entry point stays
   `fn main(input: VertexInputs) -> FragmentInputs` in vertex shaders
   and the fragment twin, copied from char and wake shaders.
4. WGSL type and builtin names stay out of variable names: `vec2f`,
   `vec3f`, `vec4f`, `mat3x3f`, `mat4x4f`, `array`, `texture_2d`,
   `sampler`, `f32`, `i32`, `u32`, `bool`, plus builtins the worm code
   calls, `cross`, `normalize`, `clamp`, `mix`, `smoothstep`, `fract`,
   `floor`, `textureLoad`, `dpdx`, `dpdy`. A local named `radius` or
   `angle` or `arc` is fine, a local named `sample` or `filter` is a
   compile failure.
5. JS side mirrors the same caution for material and mesh names, since
   Babylon shader store keys derive from them: shader names `worm`,
   `wormDepth`, `wormPrepass`, material names `sandworm`,
   `wormDepth0`, `wormDepth1`, `wormPrepass`, mesh name `sandworm`.
   None collides with an existing registry key or scene name.
6. Pre-commit check for the implementation round: grep every new WGSL
   declaration and parameter against the banned list, grep top-level
   names against include helper names, then rely on the warm-up
   `whenReady` labels plus the Chrome screenshot gate as compile proof.
   Node checks cover geometry only, WGSL proof is the browser gate.

## 7. Risks and open decisions for CEO

- Head framing: mouth centre near 15 m ahead and raised with speed.
  Camera distance defaults 6.2 m, pitch 0.17. Gate screenshot decides
  whether the head clears the rider silhouette. Employee 5 owns any
  framing proposal after step 3e, per roster.
- Cascade count 2 versus 3: tail shadow past cascade 1 (95 m split)
  goes missing with 2. One constant flips it. Decide from gate shot.
- Shadow bias on a 63 m body: starting values come from wake. Acne or
  detached contact shadow at the rider station gets tuned in a follow-up
  constants-only diff, never inside the step 3e commit after the gate.
- Station spacing 63 m over 96 stations is about 0.66 m. Catmull-Rom
  spine plus smoothstep scalars should hide banding, wake reasoning.
  Tight carves at `SURF_MAX` 19.5 with turn rate 2.35 rad/s bend the
  history hard, tail clipping through dune crests is expected and
  reads as burrowing. Screenshot at speed settles it.
- Geometry counts at length 63 with segments 240: plate groove rows
  thin out along the stretch. Node check plus gate shot decide whether
  segments rise to 288 in a constants diff.
- Always-visible worm while walking is a design choice for gate
  safety. Sink-on-walk behaviour, if wanted, is a small `surf`-driven
  offset in `worm.js` after step 3f, zero integration change.
- Mouth interior clipping: throat cap sits about 4.55 m inside the
  mouth per employee 6. Gameplay camera stays behind the rider, so
  this reads as depth. Flagged for employee 5.

## Checks run for this report

- Read COMPANY.md roster row 23 and step 3e scope before designing.
- Read character and wake modules and shaders listed at the top,
  section by section, and mapped constructor, material, caster,
  prepass, update, uniform push, warm-up and dispose patterns.
- Cross-checked old employee 6 and 7 contracts against clean-tree
  controller fields, registry shape, shadow and prepass registration
  signatures, spell consumer list and settings keys.
- Reserved word list grounded in old tree round 3 debug reports and
  the `scour` comment in clean `lib/terrain.wgsl`.
- No code files edited. This report is the only file written.
