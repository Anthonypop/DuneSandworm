# R8-033 Step 7b worm shadow

Employee 33, topic 7b-worm-shadow. Design only. Zero source edits.
Gate state: Steps 4a, 5, 6 PASSED Dec 20 19:19 to 19:22 HKT. Step 4b
scarf gate pending. Step 7b lands after Step 7a worm beauty passes its
own gate, one system at a time per SNOWFLOW_NOTES.md.
Read line by line: SNOWFLOW_NOTES.md, PROGRESS.md, r7-041, r7-045,
r7-050 (7b), src/render/shadows.js, src/shaders/charDepth.vertex.wgsl,
src/shaders/wakeDepth.vertex.wgsl, src/shaders/terrainDepth.fragment.wgsl,
src/shaders/registry.js, src/worm/worm.js, src/worm/wormGeometry.js,
src/shaders/lib/worm.wgsl, src/shaders/worm.vertex.wgsl.

## Teach-back: original shadow mechanism

- Hand-rolled cascaded shadow maps in src/render/shadows.js. Babylon
  CascadedShadowGenerator stays unused. Reason, from the file header:
  terrain, character, wake and crystals place vertices in vertex
  shaders from data textures. A generic depth pass would rasterise the
  undisplaced lattice and shadow against a surface absent from the
  beauty frame. The worm has the same property. Its depth pass must run
  the identical surface function, with only the projection swapped.
- CASCADE_COUNT 3, RESOLUTION 2048, SPLITS [26, 95, 330] metres. Each
  cascade is a float red RenderTargetTexture, cleared to 1.0 so
  unwritten texels occlude nothing, refreshed every frame.
- registerCaster(mesh, makeMaterial, cascades) is the whole contract.
  It calls makeMaterial(i) once per cascade from the near end, pushes
  the mesh into maps[i].renderList, binds via setMaterialForRendering.
  One material per cascade, each holding its own light matrix.
- update(camera, sunDir) refits cascades per frame, snaps centres to
  the texel lattice, solves light volume depth from setHeightBounds
  (terrain sets minHeight minus 4, maxHeight plus 6), adds MARGIN 12 m,
  builds ortho projection with halfZRange true, pushes
  lightViewProjection into every depth material of that cascade.
- Template depth shader, charDepth.vertex.wgsl, 22 lines: include the
  shared skin library, declare attributes, declare uniform
  lightViewProjection, declare the data texture plus sampler, call the
  same skinPoint as beauty, project by lightViewProjection. Wake depth
  adds varyings only because its fragment discards eroded texels. The
  worm discards nothing, so it reuses terrainDepth.fragment.wgsl,
  which writes input.position.z into the red channel.
- Cascade count precedent: terrain casts into all 3. Character
  CHAR_CASCADES 2 and wake WAKE_CASCADES 2, because a 2 m figure at
  cascade 2 scale (330 m span, about 32 cm per texel) is a few texels
  wide. The worm is 63 m long, peak radius 2.75 m, diameter 5.5 m,
  about 17 texels wide even in cascade 2, and about 10k triangles.
  The small-caster logic fails for the worm. A far breach with no
  shadow floats. Worm casts into all 3.

## Current tree state, verified Dec 20

src/worm/worm.js already carries the 7b scaffold, parked:
WORM_SHADOW false, WORM_CASCADES 2, registerCaster wired in the
constructor, _makeDepthMaterial asking for vertex "wormDepth" plus
fragment "terrainDepth", attributes position, normal, wormData,
uniforms lightViewProjection, wormCount, wormTime, sampler wormTex,
defines WORM_CASCADE per cascade, backFaceCulling false. sync() sets
wormCount and wormTime on every depth material. warmUp() awaits
whenReady on every depth material behind the loading screen.
Missing pieces, checked on disk: src/shaders/wormDepth.vertex.wgsl
does not exist, and registry.js has no wormDepth import or entry.
Flipping the flag alone breaks warmUp. The shader file plus registry
entry plus flag flip form one indivisible diff.

## Exact smallest next diff

Three files. Zero main.js edits. Zero receiver edits. Terrain,
character and wake already sample the cascades, so they pick the worm
shadow up for free.

1. New file src/shaders/wormDepth.vertex.wgsl, mirroring charDepth:

   #include<snowWorm>
   attribute position: vec3f;
   attribute normal: vec3f;
   attribute wormData: vec4f;
   uniform lightViewProjection: mat4x4f;
   uniform wormCount: f32;
   uniform wormTime: f32;
   var wormTex: texture_2d<f32>;
   var wormTexSampler: sampler;
   @vertex
   fn main(input: VertexInputs) -> FragmentInputs {
       let world = wormSkinPoint(wormTex, uniforms.wormCount,
           vertexInputs.wormData.x, vertexInputs.position);
       vertexOutputs.position =
           uniforms.lightViewProjection * vec4f(world, 1.0);
   }

   Same wormSkinPoint call as worm.vertex.wgsl line for line, so the
   depth surface equals the beauty surface by construction. Attribute
   and uniform lists match _makeDepthMaterial exactly. wormTime stays
   declared for list parity, same as beauty vertex today. No reserved
   WGSL words: no patch, filter, pass, sample, type, match, move.

2. src/shaders/registry.js, two lines: import wormDepthVert from
   "./wormDepth.vertex.wgsl?raw"; beside the wormVert import, and
   wormDepthVertexShader: wormDepthVert, beside wormVertexShader in
   SHADERS. Name follows the Babylon convention, vertex "wormDepth"
   resolves to wormDepthVertexShader. Fragment "terrainDepth" already
   registered as terrainDepthPixelShader.

3. src/worm/worm.js, two literals: WORM_SHADOW false to true, and
   WORM_CASCADES 2 to 3. Plus the NaN hide guard below, same file.

Height band check: parked spine centre sits at ground plus radius
times 0.42, tube top about 3.9 m above ground. Terrain height bounds
carry plus 6 m and the fitter adds MARGIN 12 m. Covered with room to
spare. A future high breach arc reopens this question at that step.

## Spine NaN guard design, mandatory

A NaN spine in beauty hurts one mesh. A NaN spine in the cascade maps
hurts every receiver sampling them: terrain, character, wake, worm.
Guards already in tree, keep all of them:

- CPU, worm.js update(): non-finite or zero dt skips integration and
  still syncs. simDt clamped 0.0001 to 0.1. Controller position,
  facing and speed validated finite before any history write.
  Teleport over 400 m reseeds. seedSpine() falls back per value:
  facing, position, terrain heightAt each checked with
  Number.isFinite.
- CPU, _upload(): _scanFinite() walks all 1536 spine floats before
  every texture upload. Bad value triggers one reseed plus rescan.
  Still bad: mesh hidden, one console.warn, upload skipped, so the
  texture keeps its last good spine.
- GPU, lib/worm.wgsl: station column clamped 0 to 95, spineT clamped
  0 to 1, denom max(wormCount minus 1, 1), wormSafeAxis returns a
  fallback axis under length 1e-7 and divides by max(l, 1e-8), radius
  scale clamped 0.05 to 2.0, local z clamped minus 6 to 0.5. No
  division by a raw length anywhere. dt never reaches the shader.

One gap opens when casting starts. On the still-bad path the beauty
mesh hides, yet the mesh stays in each cascade renderList holding the
last good spine, so a stray shadow of the last pose lingers on sand
with no worm above it. Close it inside _upload(), same diff: on the
still-bad path, before returning false, write a finite collapsed
spine into _texData (every station at station 0 x/z, y lowered 50 m,
right and up axes unit, radius scale 0.05), upload that, keep beauty
hidden. Underground plus collapsed means terrain depth wins in every
cascade and the shadow vanishes with the worm. Finite values only,
so the guard itself can never inject NaN.

## Gate screenshot needed

Parent session in Anthony Chrome, player point of view, after 7a gate
passes and this diff pushes:

1. Near shot, worm beside character: long contact shadow on sand,
   attached at the body base, pointing away from the sun.
2. Tube lit side clean, terminator smooth, zero speckle acne, zero
   detached floating shadow. Watch item: backFaceCulling false plus
   receiver shadowBias 0.018 in worm sync() is the acne balance.
3. Worm shadow falling across character or wake where geometry lines
   up, proving receivers needed zero edits.
4. Far shot, ride 100 m plus away and look back: worm shadow still
   on the dunes, proving cascade 2 registration.
5. Regression frame: character shadow, footprint track, golden
   ridges match the Step 4a/5/6 gate. No black scene. Frame time
   noted beside the shots.

## Risks

- Shader name mismatch (wormDepth vs registry key) fails warmUp
  behind the loading screen. Boot hangs on the bar. Gate catches it
  in one shot, revert is one line.
- Self-shadow acne on the curved tube, or peter-panning at the base
  if bias grows. Tune shadowBias in sync() only, own micro-commit.
- Mouth funnel interior casts with culling off. Correct for a solid
  read, slight extra depth cost, about 10k triangles times 3 cascades
  stays trivial.
- Stray shadow on the NaN hide path, closed by the collapsed spine
  guard above. Untested until a forced bad spine runs in console.
- Future breach height beyond the height band plus margin clips the
  shadow top. Parked pose is safe. Revisit at breach and riding.

## Revert point

Last green commit before this diff, meaning the Step 7a gate commit
once 7a passes. Record its hash in PROGRESS.md at push time. Fast
revert inside the diff: WORM_SHADOW back to false. The depth shader
and registry entry go inert, _makeDepthMaterial never runs, 7a beauty
stands untouched. Full revert removes the one new shader file, two
registry lines, two literals and the hide guard.

Top recommendation: ship 7b as the three-file diff above with
WORM_CASCADES 3, since the scaffold already exists and only the depth
shader, its registry entry and the flag are missing.
