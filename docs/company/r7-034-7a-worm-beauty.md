# r7-034 Step 7a worm beauty pass, WGSL reserved-word audit

Role: WGSL reserved-word auditor. Design note only. Zero source files edited.
Sources read first: `SNOWFLOW_NOTES.md`, `PROGRESS.md`, r6 worm note
`r6-c-05.md` (Step 7 worm body module design), original code in the clean
tree: `src/vfx/surfWake.js`, `src/shaders/lib/wake.wgsl`,
`src/shaders/wake.vertex.wgsl`, `src/shaders/wake.fragment.wgsl`,
`src/character/build.js`, `src/character/character.js`,
`src/shaders/char.vertex.wgsl`, `src/shaders/char.fragment.wgsl`,
`src/shaders/registry.js`, `src/core/gpuUtil.js`, `src/main.js`,
`src/shaders/lib/terrain.wgsl` line 219.

Naming note: r6-c-05 called pure modules slice 7a and beauty slice 7b.
Round 7 names the beauty pass itself Step 7a. This note follows round 7
naming and folds the pure modules into the same slice, since beauty needs
them on screen to prove anything. Depth casting and prepass stay later
slices with their own gates.

## Verdict

Approve Step 7a as one beauty-only slice: wake pattern for spine history,
character pattern for tube geometry, slots and materials, CPU bend between
them, one custom WGSL `ShaderMaterial`, warmUp behind the loading screen.
Every proposed WGSL identifier below passes the reserved-word audit.
Landing waits for Step 4a and Step 5 gates, per `PROGRESS.md` order.

## Teach-back: original code

### Wake spine history, `surfWake.js` plus `lib/wake.wgsl`

- Constants lines 43 to 57: `SPINE_MAX` 96, `SPINE_STEP` 0.30 m,
  `LIFE` 0.88 s, `BOW_LEAD` 0.55 m, `COLS` 128, `ROWS` 18. Capacity,
  texture width and lattice size derive from these.
- Ring storage lines 98 to 128: parallel preallocated `Float32Array`
  channels for x, y, z, right vector, odometer, clock, strength, carve.
  Zero per frame allocation.
- `update(dt, cameraPos)` line 271: clock and odometer advance, live head
  rewrites each active frame, `_writeHead()` line 317 freezes the head
  after 0.30 m of travel and seeds a fresh live sample from it. The spine
  records the path taken. `_maybeRestart()` line 310 clears count after a
  gap above 0.25 s, so a restart sweeps zero wall across uncrossed ground.
- `_resolve()` line 383 decides amplitude and curl on CPU and ships
  resolved numbers in one 96 by 3 RGBA float data texture. The shader
  reads resolved numbers and reinterprets zero carve.
- `buildLattice()` line 710: static grid, `position` carries column, row,
  side. Identity quartet: `alwaysSelectAsActiveMesh`, `isPickable = false`,
  `freezeWorldMatrix()`, `doNotSyncBoundingInfo = true`, counts in
  `mesh.metadata`, rendering group 1, starts hidden.
- `wake.vertex.wgsl` plus `lib/wake.wgsl`: one shared `wakePoint` places
  beauty, depth and prepass vertices. Normals difference `wakePoint`, with
  a degenerate fallback to up and length guards `max(nl, 1e-8)` and
  `nl > 1e-7`. One placement function keeps every pass on one surface.

### Character geometry and materials, `build.js` plus `character.js`

- One `Builder` at `build.js` line 48 accumulates pos, nrm, uv, aux,
  boneIdx, boneWt, idx. One `vert()` call pushes every attribute for one
  vertex, so attribute rows stay in step.
- Tables in, geometry out. Ring tables and slot constants sit at the top.
  `aux` carries material id plus baked occlusion. One fragment shader
  shades every slot. Meshes split by vertex program need. Slots keep one
  mesh. UVs carry metres of surface, so shader scales stay physical.
- Normals derive once in one area weighted smooth pass, `computeNormals`
  line 96, with a `|| 1` length guard. Closed rings share the seam vertex.
- `finishSkinned()` line 664 is the upload contract: VertexData for
  position, normal, uv, indices, then `setVerticesData` for custom
  attributes with explicit stride, then identity quartet, then counts in
  `mesh.metadata`.
- `character.js` wiring: custom `ShaderMaterial` only, exact `attributes`,
  `uniforms`, `samplers` lists, `shaderLanguage: ShaderLanguage.WGSL`,
  `backFaceCulling = false`, samplers bound once at construction,
  rendering group 1. Depth pairs a depth vertex shader with shared
  `terrainDepth` fragment. Prepass pairs a prepass vertex shader with
  shared `prepass` fragment, `vMask` 0.
- Frame split: `update(dt)` poses early, `sync()` pushes uniforms late,
  after camera move and cascade refit.
- `warmUp()` line 493: `whenReady` on body, cloth, fur, every depth
  material, every prepass material, each with its mesh.
- Spell light consumers join only when the fragment shader declares the
  spell light uniforms. Main wires that list by hand.

### Boot, warmUp, registry, `main.js` plus `gpuUtil.js` plus `registry.js`

- `registerShaders()` runs once ahead of every material construction.
  Registry maps whole shaders to `<name>VertexShader` and
  `<name>PixelShader`, libraries to `#include<...>` fragments.
  Registration is idempotent.
- Warm-up block in `main.js`: shadows update, sky render, terrain,
  `figure.update(0)`, `figure.sync(...)`, spray, wake, spells, sky
  material, depth pass, post passes, then three real `scene.render()`
  frames behind the loading screen.
- `whenReady` in `gpuUtil.js` line 20 polls `isReady()` and rejects after
  25 s with a WGSL compile hint. A shader error surfaces at boot with a
  label. Compile work stays off the first play frame.
- Wake `warmUp()` line 660 lays a synthetic 24 sample spine, sets the mesh
  visible, pushes uniforms, then awaits `whenReady` per pipeline. Warm-up
  frames rasterise real triangles. First real `update` overwrites the
  synthetic spine. Copy this shape for the worm.
- Frame order: controller, figure update, contact, camera rig, post
  update, sky, shadows, spells, terrain, `figure.sync`, `wake.update`,
  spray, render. Worm update slots between `figure.sync` and
  `wake.update`. Controller, camera, cascades and terrain hold final
  frame values at that slot.
- `main.js` feeds `dt` 0 under `S.freezeTime`, so `worm.update(0, ...)`
  is a real play path. Warm-up exercises the same call on purpose.

## Exact module plan

Geometry numbers carry over from r6-c-05, proven on paper there:

- One tube mesh. 59 rings, station distance d from +15 m ahead of rider
  to -48 m behind. Spacing 0.75 m ahead, 0.9 m to -18, 1.4 m to -32,
  2 m to tail. Radial 24 segments plus one duplicated seam column,
  25 verts per ring, seam at right flank.
- Radius keys, linear between keys, rider ring pinned: d +15 radius 1.85,
  d +10 radius 1.70, d +5 radius 1.45, d 0 radius 1.20, d -8 radius 1.60,
  d -20 radius 1.45, d -35 radius 0.95, d -48 radius 0.35.
- Caps: head cap centre recessed 0.6 m behind lip ring, slot 2, baked
  occlusion 0.10. Tail cap centre 0.25 m past last ring, slot 0. Head cap
  reads as mouth shadow at ride distance. Funnel and teeth arrive later.
- Slots in `aux.x`: 0 hide, 1 lip on first two rings, 2 mouth cap.
  `aux.y` carries baked occlusion, groove base 0.80.
- Attributes per vertex, pushed in one `vert()` style call: template
  `position` local offset, `uv` as arc over 1.35 and j over 24 minus 0.25,
  `aux` stride 2, `wormData` stride 4 as spineT arc over 63, arc, angle,
  base radius. CPU only `stationIndex`.
- Counts: 59 times 25 plus 2 caps equals 1,477 verts. Triangles: 58 times
  24 times 2 plus 48 cap fans equals 2,832. Both counts go in
  `mesh.metadata` and the gate report.
- Normals: area weighted smooth pass over the straight template, seam
  pair normals welded, stored CPU side, rotated by spine frame each frame.

Spine history, wake pattern with worm numbers:

- Ring capacity 192 samples, step 0.60 m, reach about 115 m. Tail needs
  48 m. Margin covers carve chord shortening.
- Channels: x, z, odometer only, parallel preallocated arrays. Y resolves
  at sample time from `terrain.heightAt` plus lift profile, so history
  stores ground path only.
- Live head rewrites each frame at rider position. Head commits after
  0.60 m travel. Fresh head seeds from committed sample. Odometer grows
  by position delta length each frame.
- Seed: straight line behind facing at spawn, full 48 m tail present on
  frame one. Teleport above 10 m in one frame reseeds. Age retirement
  stays out. Tail length is fixed body length.
- Station resolve: tail stations sample history by odometer distance
  behind rider, linear lerp between bracketing samples, straight
  extension past oldest sample. Ahead stations integrate forward from
  facing, straight in Step 7a. Carve bend for head stations arrives later.
- Frames per station: tangent from neighbour stations, right from cross
  of up and tangent with last good right as fallback when length nears
  zero, up from cross of tangent and right.
- CPU bend, one generic loop, zero allocation: world equals spine point
  plus right times local x plus up times local y plus forward times
  local z. Position and normal buffers rewrite each frame and upload
  before render. Later depth and prepass read the same world positions,
  so all passes draw one surface by construction.
- Clock advances by dt for `wormTime`. Phase and breathing terms stay
  out of Step 7a. Clock alone is safe at dt 0.

Files in the slice:

| File | Change |
| --- | --- |
| `src/worm/wormGeometry.js` | New. `buildWormBodyGeometry()` returning positions, normals, uvs, indices, aux, wormData, stationIndex, stations, counts. Pure, zero scene imports. |
| `src/worm/pathHistory.js` | New. Ring history class: capacity 192, step 0.60, seed, advance, sample by distance, reseed on jump above 10 m, finite guards below. Pure, zero scene imports. |
| `src/worm/worm.js` | New. `WormBody` class: build mesh, identity quartet, group 1, beauty material, spine resolve, CPU bend, uniform push, `warmUp()`, `setVisible(v)`. |
| `src/shaders/worm.vertex.wgsl` | New. Contract below. |
| `src/shaders/worm.fragment.wgsl` | New. Slot shading for aux.x 0, 1, 2. Contract below. |
| `src/shaders/registry.js` | Add worm vertex and fragment imports plus `wormVertexShader` and `wormPixelShader` entries, beside the wake lines. |
| `src/main.js` | Add `WormBody` import beside wake import. Construct after wake lines with scene, sky, shadows, character, terrain. In warm-up, after `await wake.warmUp();` add seed, `worm.update(0, rig.camera.position)`, `await worm.warmUp();`. In frame loop insert `worm.update(dt, rig.camera.position);` between `figure.sync(...)` and `wake.update(...)`. |

Out of Step 7a, named so scope holds: depth casting, prepass, mouth
funnel, teeth, oval section, radial count change, carve bend for head
stations, undulation, breathing, relief displacement, spell light
consumer registration, second mesh, new shader includes, riding lift,
trench brush writes.

## WGSL contract

Beauty material, custom `ShaderMaterial`, `shaderLanguage` WGSL,
`backFaceCulling = false`, rendering group 1, identity quartet,
`isPickable = false`. Samplers bound once at construction: `skyLUT` from
sky, `cascade0` to `cascade2` from shadow maps, same binding shape as
`character.js` and `surfWake.js`.

Vertex shader `worm.vertex.wgsl`:

- Attributes: `position` vec3f world space after CPU bend, `normal` vec3f
  world space, `uv` vec2f, `aux` vec2f, `wormData` vec4f.
- Uniforms: `viewProjection` mat4x4f, `cameraPos` vec3f.
- Varyings out: `vWorld` vec3f, `vNormal` vec3f, `vUV` vec2f,
  `vAux` vec2f, `vWorm` vec4f, `vViewDist` f32.
- Body mirrors `char.vertex.wgsl`: copy attributes to varyings,
  `vViewDist` from `distance`, clip from `viewProjection`. Zero includes.
  Zero spell light uniforms.

Fragment shader `worm.fragment.wgsl`:

- Includes, same set as `char.fragment.wgsl` minus spell lights:
  `snowNoise`, `snowShading`, `snowAtmosphere`, then `snowShadowLookup`
  after uniform declarations, matching char fragment order.
- Varyings in: `vWorld`, `vNormal`, `vUV`, `vAux`, `vWorm`, `vViewDist`,
  types identical to vertex side, character for character.
- Samplers: `skyLUT`, `cascade0`, `cascade1`, `cascade2`, each declared
  as `var <name>: texture_2d<f32>;` plus `var <name>Sampler: sampler;`.
  JS samplers list carries the four base names only, same as wake and
  character materials.
- Uniforms, exact list, every entry declared in WGSL, listed in JS, and
  set in push: `cameraPos`, `sunDir`, `sunRadiance`, `shR`,
  `cascadeMatrices`, `cascadeSplits`, `cascadeParams`, `shadowTexel`,
  `shadowSoftness`, `shadowBias`, `fogDensity`, `fogHeightFalloff`,
  `fogStart`, `aerialStrength`, `ambientIntensity`, `sssStrength`,
  `wormTime`. Vertex side adds `viewProjection` and repeats `cameraPos`.
  JS uniforms list is the union, same shape as wake material list.
- Push values copy wake push: `shadowSoftness` 1.5, `shadowBias` 0.018,
  fog and ambient and sss from settings S, sun and SH from sky, cascades
  from shadow system via `bindMatrixArray` for `cascadeMatrices`.
- Slot shading reads `vAux.x`: 0 hide, 1 lip, 2 mouth cap. Groove term
  keys on `vWorm.y` arc metres over 1.35 m ring pitch, matching uv.x.
  Baked occlusion from `vAux.y` multiplies ambient. Aerial perspective
  and cascade shadow come from the shared includes, so the worm sits in
  the same light as dunes and character.

Uniform contract check runs both directions in review: WGSL declaration
missing from JS list risks compile or bind failure. JS list entry missing
from WGSL risks the same. Attribute list, sampler list and varying names
get the same two direction check.

## Reserved-word audit, the core of this note

History: root cause 2 in `SNOWFLOW_NOTES.md`. A sand shader variable named
`patch` failed terrain compile and warmUp rejected. Original code warns
at `lib/terrain.wgsl` line 219, where the field is named `scour`. One
reserved identifier kills the whole material. The failure surfaces as a
boot stall with a label, 25 s after the mistake. Audit runs before build,
every time, on every new name.

### Banned sets

1. Project banned list from `SNOWFLOW_NOTES.md`: `patch`, `filter`,
   `pass`, `sample`, `type`, `match`, `move`, `final`, `common`, plus
   `varying` outside Babylon dialect declarations.
2. WGSL keywords, always banned as identifiers: `fn`, `let`, `var`,
   `const`, `struct`, `if`, `else`, `for`, `while`, `loop`, `return`,
   `break`, `continue`, `switch`, `case`, `default`, `discard`, `true`,
   `false`, `alias`, `override`, `requires`, `enable`, `diagnostic`.
3. WGSL reserved future words, banned as identifiers even while unused by
   the language today. The worm relevant subset: `asm`, `async`, `await`,
   `cast`, `catch`, `class`, `coherent`, `common`, `compile`, `concept`,
   `crate`, `debugger`, `delete`, `demote`, `do`, `enum`, `explicit`,
   `export`, `extends`, `extern`, `external`, `fallthrough`, `filter`,
   `final`, `finally`, `friend`, `from`, `get`, `goto`, `groupshared`,
   `highp`, `impl`, `implements`, `import`, `inline`, `instanceof`,
   `interface`, `internal`, `layout`, `lowp`, `macro`, `match`,
   `mediump`, `mod`, `module`, `move`, `mut`, `namespace`, `new`, `nil`,
   `noinline`, `nointerpolation`, `noperspective`, `null`, `nullptr`,
   `of`, `operator`, `package`, `partition`, `pass`, `patch`, `precise`,
   `precision`, `priv`, `protected`, `pub`, `public`, `readonly`, `ref`,
   `require`, `restrict`, `self`, `set`, `sizeof`, `smooth`, `snorm`,
   `static`, `std`, `subroutine`, `super`, `target`, `template`, `this`,
   `throw`, `trait`, `try`, `type`, `typedef`, `typeof`, `union`,
   `unless`, `unorm`, `unsafe`, `unsized`, `use`, `using`, `virtual`,
   `volatile`, `where`, `with`, `yield`.
4. Predeclared types and functions, shadowing banned in this codebase:
   `f32`, `i32`, `u32`, `bool`, `vec2f`, `vec3f`, `vec4f`, `mat4x4f`,
   `array`, `texture_2d`, `sampler`, `distance`, `normalize`, `length`,
   `dot`, `cross`, `mix`, `clamp`, `select`, `step`, `smoothstep`,
   `fract`, `floor`, `ceil`, `sin`, `cos`, `pow`, `sqrt`, `abs`, `min`,
   `max`, `textureLoad`, `textureSample`. Note `sampler` appears legally
   as a type in `var skyLUTSampler: sampler;`. A variable named `sampler`
   or `texture` stays banned. Name sampler variables with the
   `<base>Sampler` suffix, same as every original shader.
5. Babylon dialect injected names, reserved by the preprocessor:
   `attribute`, `varying`, `uniform` as declaration keywords only,
   `vertexInputs`, `vertexOutputs`, `fragmentInputs`, `fragmentOutputs`,
   `uniforms`, `VertexInputs`, `FragmentInputs`, `FragmentOutputs`,
   `main` as the entry function name only, `input` as the entry parameter
   name, `position` and `color` as output members only. Worm code declares
   zero locals with any of these names.
6. Include exported names, collision banned: `PI`, `noise2`, `noised`,
   `fbmd`, `ridgedd`, `hash11`, `hash21`, `hash22`, `hash33`, `grad2`,
   `rot2`, `sabs`, `smoothMin`, `smoothMax`, `remap`, `ign`,
   `distributionGGX`, `visSmithGGXCorrelated`, `fresnelSchlick`,
   `fresnelSchlickRough`, `wrapDiffuse`, `backScatter`, `snowSubsurface`,
   `glintOctave`, `snowGlints`, `POISSON`, `pcssShadow`, `shIrradiance`,
   `blendNormalRNM`, `normalFromGradient`, `luma`, `EARTH_R`, `ATMOS_R`,
   `H_RAYLEIGH`, `H_MIE`, `BETA_R`, `BETA_M`, `MIE_G`, `MS_BOOST`,
   `raySphereFar`, `phaseRayleigh`, `phaseMie`, `nishitaSky`,
   `dirToLatLong`, `latLongToDir`, `aerialTransmittance`,
   `aerialNearSky`, `aerialInscatterSky`, `applyAerial`,
   `sampleCascadeTex`, `sunShadow`. Every worm helper function carries a
   `worm` prefix, which clears this whole set by construction.

### Worm specific trap names

Natural names for this system walk straight into the banned sets. Each
one below stays out of WGSL and out of JS uniform, attribute and sampler
strings, since Babylon turns those strings into WGSL identifiers:

- `patch` for a hide patch. Use `hideCol`, `lipCol`, `capCol`.
- `sample` for a spine sample. Use `spinePt`, `ringT`, `arcM`.
- `pass` for beauty pass. Use `wormTime`, stage words stay in comments.
- `filter` for groove filtering. Use `groove`, `grooveAmt`.
- `type` for slot type. Use `slotId`.
- `smooth` for smooth groove. Reserved. Use `grooveSoft`.
- `move`, `match`, `final`, `common`, `static`, `ref`, `set`, `get`,
  `new`, `target`, `internal`, `external`, `precise`, `readonly`,
  `layout`, `macro`, `template`, `where`, `with`, `from`, `of`, `use`,
  `try`, `catch`, `throw`, `async`, `await`, `import`, `export`,
  `class`, `enum`, `union`, `virtual`, `inline`, `namespace`, `module`,
  `super`, `self`, `this`. All banned as locals, fields and uniforms.
- Compound near names like `wormSample`, `ringPatch`, `passCount` are
  legal WGSL, since reservation matches whole identifiers. Project rule
  still bans them in Step 7a: grep triage stays clean and a later rename
  toward the bare word gets zero head start. Keep names plain.

### Identifier ledger for Step 7a, audited

Attributes: `position`, `normal`, `uv`, `aux`, `wormData`. First four
copy `char.vertex.wgsl` exactly and compile today. `wormData` is new,
whole word clear of every banned set, camelCase like `boneIdx`.

Uniforms: `viewProjection`, `cameraPos`, `sunDir`, `sunRadiance`, `shR`,
`cascadeMatrices`, `cascadeSplits`, `cascadeParams`, `shadowTexel`,
`shadowSoftness`, `shadowBias`, `fogDensity`, `fogHeightFalloff`,
`fogStart`, `aerialStrength`, `ambientIntensity`, `sssStrength`,
`wormTime`. All except `wormTime` copy wake and character materials
exactly and compile today. `wormTime` mirrors `wakeTime` shape and clears
every banned set.

Samplers: `skyLUT`, `skyLUTSampler`, `cascade0`, `cascade0Sampler`,
`cascade1`, `cascade1Sampler`, `cascade2`, `cascade2Sampler`. Copy wake
and character declarations exactly.

Varyings: `vWorld`, `vNormal`, `vUV`, `vAux`, `vViewDist` copy character
shaders. `vWorm` is new, mirrors `vWake` style naming risk zero, clears
every banned set.

Functions: entry `main` only, plus prefixed helpers as needed, for
example `wormSlotColor`, `wormGroove`. Prefix clears include collisions
and banned sets in one move.

Locals, approved pool for the fragment body: `slotId`, `hideCol`,
`lipCol`, `capCol`, `groove`, `grooveAmt`, `grooveSoft`, `ringT`, `arcM`,
`angRad`, `baseRad`, `spinePt`, `alb`, `rough`, `nrmW`, `viewDir`,
`sunDot`, `amb`, `occ`, `aerial`. Each one checked whole word against
sets 1 to 6. Any local outside this pool gets the same check in review
before build.

Defines: Step 7a adds zero defines. Later depth slice define
`WORM_CASCADE` mirrors `WAKE_CASCADE` and `CHAR_CASCADE`, uppercase,
clear of every banned set.

JS side strings get the same audit. Uniform, attribute and sampler name
strings in `worm.js` must equal the ledger above character for character.
Material name `wormBody` and mesh name `wormBody` live in JS only and
stay clear regardless.

### Grep gate before build

Run over both new WGSL files plus `src/worm/worm.js`, word boundary match:

```sh
grep -nE '\b(patch|filter|pass|sample|type|match|move|final|common|smooth|static|ref|set|get|new|target|internal|external|precise|readonly|layout|macro|template|where|with|from|of|use|try|catch|throw|async|await|import|export|class|enum|union|virtual|inline|namespace|module|super|self|this|sampler|texture)\b' \
  src/shaders/worm.vertex.wgsl src/shaders/worm.fragment.wgsl src/worm/worm.js
```

Pass rule: zero hits outside comments. Comments compile fine, proven by
the current tree, where `pass`, `sample`, `filter` and `patch` appear in
shader comments today. Every hit gets triaged by eye and the triage goes
in the gate report. `sampler` hits on `var <name>Sampler: sampler;` type
positions are legal and expected, four of them. A hit on any other line
fails the slice before build.

## warmUp plan

- `WormBody.warmUp()` mirrors wake shape: seed history from character
  position and facing, run one `update(0, cameraPos)` so buffers hold
  real world positions and uniforms hold real values, set mesh visible,
  then `await whenReady(this.material, "worm beauty material",
  [this.mesh, false])`.
- Main calls it after `await wake.warmUp();` inside the compiling
  pipelines phase, ahead of the three warm-up `scene.render()` frames.
  Those frames rasterise real worm triangles behind the loading screen.
- Compile failure rejects after 25 s with the label in the message.
  Loading screen holds. Console names the failure. A reserved word
  mistake lands here, at boot, away from play frames. That is the audit
  backstop, and the grep gate exists so boot never has to catch it.
- Registry entry missing gives the same boot stall shape. Review checks
  import, map entry and material name triple together: `wormVert` import,
  `wormVertexShader` key, `{ vertex: "worm", fragment: "worm" }` in
  `worm.js`. Same triple for fragment.
- Later depth and prepass materials join the same `warmUp()` loop in
  their own slices, one `whenReady` per pipeline, labels carrying worm
  name plus stage.

## Risks

### NaN spine history guard

Root cause 1 in `SNOWFLOW_NOTES.md`: dt 0 into controller division made
lean and carve NaN, camera roll inherited NaN, view matrix went NaN,
canvas went black, HUD stayed live. Clamp and damp pass NaN through
forever. A NaN spine point plus disabled culling plus dark hide smears
triangles across the camera. Guard at every entry point:

- dt sanitised at `worm.update` entry: finite positive dt advances the
  clock, anything else advances zero. Zero division by dt or h anywhere
  in worm code. History advance keys on travel distance. Station resolve
  keys on odometer. A dt 0 frame rewrites buffers from current state,
  pushes uniforms, advances nothing.
- Position and facing checked with `Number.isFinite` each frame before
  history write. Failure keeps last good head, skips the write, logs
  once. NaN enters history zero times.
- Position delta length checked finite before odometer grows. Jump above
  10 m in one frame reseeds history straight behind facing.
- `terrain.heightAt` result checked finite at station resolve. Failure
  falls back to last good station Y.
- Station sample points checked finite after lerp. Failure falls back to
  straight extension from last good station.
- Right vector length guarded: cross length below 1e-6 keeps last good
  right. Normalise divisions carry `max(len, 1e-6)` style guards,
  mirroring `wake.vertex.wgsl` normal guard. Template normal pass keeps
  the `|| 1` guard from `computeNormals`.
- Development build scan: uploaded position and normal arrays asserted
  finite after CPU bend, first failure logs station index once and
  reseeds. Guard cost is tiny against a smeared screen.
- Worm Step 7a holds zero damped fields, so NaN has zero field to live
  in. Later undulation phase passes the same audit before landing.

### Reserved WGSL words

Covered in full above. Summary: ledger audited, trap names banned, grep
gate before build, warmUp label as backstop. Top residual risk is a
fresh local invented during fragment writing, outside the approved pool,
skipping review. The pool plus grep gate closes that path.

### warmUp

Covered above. Residual risk: beauty pipeline compiles while mesh holds
degenerate buffers, so warm-up frames rasterise zero triangles and first
play frame still pays upload cost. Seed plus `update(0, ...)` ahead of
`whenReady` closes it, same as wake synthetic spine.

### Stock materials

Root cause 3: stock materials in a scene with zero stock lights and zero
whenReady gate compile inside render frames. Worm uses custom
`ShaderMaterial` with WGSL language flag. Zero `StandardMaterial`
anywhere in `src/worm/`. Review grep proves it before gate:
`grep -rn StandardMaterial src/worm/` returns zero lines.

### Other named risks

- Dynamic position and normal buffers depart from the original static
  buffer pattern. Original systems place vertices in shader from data
  textures. CPU upload of 1,477 verts per frame is small. Upload path
  uses updatable VertexData plus per frame buffer update, an API shape
  with zero precedent in this tree. Gate proves it on real GPU. Fallback
  held in reserve: GPU spine texture following wake lattice pattern.
- Smooth template normals plus fragment groove carry fine relief.
  Washed ring shading in the gate screenshot sends work back to an
  analytic groove term inside the bend loop. Builder stays.
- Head cap reads as a dark disc in close side view. Accepted for
  Step 7a, named in gate report, replaced by funnel slice.
- Neck seam: head stations follow facing, tail stations follow history.
  Fast carve change can kink at rider ring. Gate includes hard carve
  shots both directions.
- Corner cutting: commit keys on chord distance, odometer keys on
  travel. Station at distance s sits slightly far around a bend.
  Step 0.60 m keeps error small. Screenshot judges tail tracking.
- Identity quartet skipped gives camera angle vanishing. Review checks
  all four lines plus group 1 before gate.
- Zero cast shadow and zero prepass in Step 7a. Tube receives cascade
  shadow and aerial perspective, casts nothing, writes no prepass depth.
  Gate judges beauty only and names both absences as expected.

## Screenshot gate criteria

Player POV in Anthony Chrome, real play framing, console open. Build
success and HUD state count for zero. Screenshot decides.

1. Loading exit frame: scene lit on first play frame, warmUp finished
   behind loading screen, console clean, zero WGSL compile errors, zero
   whenReady timeout.
2. Spawn frame, zero input: full tube visible beside and under rider,
   head ahead, tail tapering behind, head cap dark, lip slot lighter
   than hide, dunes and sky lit, character visible. Black canvas fails.
3. Straight ride at cruise: tube follows path, tail tracks centre line,
   rings read as segments at 1.35 m pitch, groove shading visible,
   zero seam split along flank, zero triangle smear.
4. Hard carve left and hard carve right: tail bends through history,
   neck at rider ring holds smooth, head stays ahead, camera roll
   finite, lean and carve finite in overlay.
5. Stop, turn, ride again: tail holds shape at standstill, zero wall
   sweeping across field after restart, zero knot at stop point.
6. Close side view: hide, lip and cap slots read as three tones, baked
   occlusion darkens groove bases, aerial perspective matches dunes at
   tail distance, zero halo ring around silhouette.
7. Console through all shots: zero NaN guard warnings during normal
   play, zero shader errors, frame time steady with tube on screen.

Fail action: stop at Step 7a, revert the slice, report screenshot plus
console text. Later slices wait.

## Revert point

- Green base today: Step 2b palette trim plus Step 3 UI reskin gate
  PASSED in Anthony Chrome Dec 20 2026, 19:01 HKT, per `PROGRESS.md`.
  Step 4a stillsuit palette commit `c0f3038` pushing, gate pending.
  Step 5 wake recolour pushing, gate pending.
- Step 7a lands after Step 4a and Step 5 gates pass, as its own commit
  with its own screenshot gate. Revert target for a failed slice is the
  commit ahead of Step 7a. New worm files are additive. Registry and
  main edits are single lines beside wake lines, so revert touches zero
  proven system.
- Fast kill switch inside the slice: `worm.setVisible(false)` plus
  removal of the single `worm.update` line in `main.js` restores green
  base behaviour while geometry code stays parked.
