# R7 055 Step 7c worm depth prepass: warmUp and uniform auditor

Role: warmUp and uniform auditor. Design note only. Zero source edits.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/render/depthPass.js
(131 lines, full), src/main.js (full), src/shaders/prepass.fragment.wgsl,
charPrepass, clothPrepass, wakePrepass vertex plus fragment,
crystalPrepass, terrainPrepass vertex shaders, src/core/gpuUtil.js,
registerPrepass and warmUp in character.js, surfWake.js, crystals.js,
spellSystem.js, terrain.js, src/shaders/registry.js (full),
src/post/postChain.js update and onApply sections,
src/shaders/post/taa.fragment.wgsl, src/shaders/post/dof.fragment.wgsl,
docs/company/r7-031-7a-worm-beauty.md for the Step 7a worm contract.
Gate state: Step 2b palette trim plus Step 3 UI reskin PASSED in Anthony
Chrome. Step 4a stillsuit palette pushing. Step 7c lands after 7a beauty
and 7b shadow each pass their own screenshot gate.

## Teach-back: original depth prepass

- src/render/depthPass.js owns one custom RenderTargetTexture named
  scenePrepass, full render size, RGBA16F, nearest sampling, clamp wrap,
  depth buffer on, refresh every frame, clear colour (9000, 0, 0, 1).
  DEPTH_FAR 9000 sits beyond the camera far plane, so sky pixels read as
  background to every consumer with zero extra masking.
- Channels: r holds linear view depth in metres, g holds specular mask
  (0 matte, 1 mirror ice), b and a stay spare. Half float gives roughly
  0.05 percent relative error, five millimetres at ten metres.
- Nearest sampling is load-bearing. Bilinear taps across a silhouette
  return a depth belonging to neither surface and paint halos around
  every edge. The worm inherits this protection for free.
- registerCaster(mesh, material) does three pushes in lockstep:
  renderList push, setMaterialForRendering, materials push.
  DepthPass.warmUp() later pairs materials[i] with renderList[i] by
  index. Audit rule: one registerCaster call per mesh and material pair,
  zero removals, zero duplicate registration. Any drift between the two
  arrays warms the wrong mesh and can pass loading with a cold pipeline.
- Scheduling: DepthPass constructor pushes its target into
  scene.customRenderTargets. main.js creates it after ShadowSystem and
  before terrain, character, wake and spells. Registration order equals
  render order: shadow cascades, then prepass, then beauty. The worm
  registers into the same list and needs zero scheduling changes.
- Babylon DepthRenderer stays unused for a stated reason: CPU geometry
  matches zero drawn surfaces here. Terrain vertices are clipmap grid
  indices, character verts skin from a transform texture, wake verts
  evaluate from a spine texture, crystals grow from a curve. Each caster
  registers the vertex program it truly draws with. The worm follows
  the identical rule: prepass vertex shader calls the same worm surface
  function, from the same include, as beauty and shadow depth.
- Shared fragment prepass.fragment.wgsl writes
  vec4f(vViewZ, vMask, 0.0, 1.0). vViewZ equals clip.w from the vertex
  stage. For perspective projection clip.w equals view-space z, so depth
  arrives exact with one interpolant and zero reconstruction maths.
- Character: registerPrepass builds two ShaderMaterials, charPrepass
  for bodyMesh with attributes position, boneIdx, boneWt and sampler
  charTex, clothPrepass for clothMesh with attribute position, uniform
  panelParams via setArray4, sampler charTex. Both use fragment
  "prepass", backFaceCulling false, vMask 0. Fur stays out, with the
  reason recorded in code: alpha-tested shells buy a fuzzier hood edge
  at real cost. Worm analogue: teeth and mouth interior stay in, since
  they share the body mesh and the body vertex program. A separate
  alpha-tested worm detail mesh would need its own explicit call.
- Wake: registerPrepass uses vertex wakePrepass plus its own fragment
  wakePrepass, because erosion discards texels in the beauty pass and a
  half-powder wall must occlude as powder. Uniforms viewProjection,
  wakeCount, wakeCols, wakeRows, wakeTime. Sampler wakeTex. Static
  wakeCols and wakeRows bind at construction. Dynamic wakeCount and
  wakeTime push every frame in _pushUniforms, guarded by
  if (this.prepassMat). Worm analogue: solid hide discards nothing, so
  the worm takes the shared prepass fragment. Any future alpha erosion
  on the hide forces a worm-specific fragment in the same commit.
- Spells: spellSystem.registerPrepass forwards to crystals only.
  Water body stays out with reason recorded: translucent refractive
  medium, depth would tell consumers the sand behind it vanished.
  crystalPrepass writes vMask 1.0, the sole non-zero mask writer, and
  terrain prepass writes mask from the deform ice channel. Worm hide
  is matte: vMask 0.0 exactly. A stray 1.0 turns the worm into a mirror
  for the SSR pass.
- Terrain: makePrepassMaterial lists 13 uniforms and 3 samplers,
  mirroring snow.vertex.wgsl placement inputs. Per-frame setters in
  terrain.update push the identical values the beauty material receives,
  and setDeformTexture rebinds deformTex on beauty, depth and prepass
  materials together at every ping-pong flip. Audit rule for the worm:
  every texture swap and every dynamic uniform reaches beauty, shadow
  depth and prepass materials in the same function, same frame.
- Registry: registry.js imports each prepass vertex shader as raw text
  and publishes wormPrepassVertexShader style keys, name plus
  VertexShader suffix, fragment keys with PixelShader suffix.
  registerShaders() runs in main.js before any material construction.
  A missing registry entry fails at material creation, loud and early.
- viewProjection handling: every prepass material lists viewProjection
  in uniforms and zero code sets it by hand. Babylon binds the active
  camera matrix at render time. post.update jitters the projection,
  freezes it, and scene.render() then draws prepass and beauty through
  the identical jittered matrix. Manual setMatrix on viewProjection in
  worm code would break subpixel alignment. Banned in this slice.

## Teach-back: warmUp pattern

- gpuUtil.whenReady polls isReady with forwarded args, rejects after
  25 s with a label naming the material. A WGSL compile error surfaces
  as a named loading failure behind the boot screen.
- Every owner warms its own prepass material inside its own warmUp:
  character loops _prepassMats, wake awaits prepassMat, crystals await
  prepassMat, terrain awaits prepassMat. DepthPass.warmUp then awaits
  every registered material a second time. Double coverage is the house
  pattern. Keep both for the worm: owner warmUp gives the clear label,
  DepthPass.warmUp proves registration truly happened.
- main.js warm-up order: terrain, figure, spray, wake, spells, sky,
  depthPass, post passes, then three real scene.render() frames, then
  spells.finishWarmUp(). Worm slots into this order at two points:
  worm.warmUp() after spells.warmUp and before depthPass.warmUp, and
  worm.registerPrepass(depthPass) during construction, after
  spells.registerPrepass(depthPass) and before new PostChain.
- isReady builds the shader module. The WebGPU render pipeline, with
  blend state, depth state and target formats, builds when real
  triangles rasterise. Crystals record the measured cost of skipping
  this: 156 ms hitch on first cast. Wake seeds a synthetic straight
  spine, forces mesh visible, pushes uniforms, then awaits readiness.
  Worm copies this exactly: seeded parked spine from 7a stays standing
  and visible through the three warm-up frames. Hiding the worm before
  those frames moves pipeline cost onto first breach.
- finishWarmUp pattern: spells retire warm-up geometry after the three
  frames, inside main.js. If 7a parks the worm visibly at spawn, zero
  retirement step exists and the gate frame shows the worm. If a later
  slice hides the worm until breach, retirement follows the spells
  shape: finishWarmUp called after the three frames, never inside
  worm.warmUp.

## TAA interaction

- taa.fragment.wgsl reprojects through depth alone. Zero motion
  vectors exist in this engine. It reads z from depthTex.r, removes
  jitterNdc from the ray, rebuilds world position, projects through
  prevViewProj, fetches history with a five-tap Catmull-Rom, clips
  history to local variance bounds, and blends with feedback scaled by
  motion and clip severity.
- Static world geometry reprojects cleanly. The worm moves, so worm
  pixels rely on variance clipping to reject stale history. Correct
  worm depth keeps the reprojection anchored on the worm surface and
  lets the clip do its job at the silhouette. Missing worm depth reads
  terrain depth behind the worm, history lands on sand, and the moving
  silhouette smears sand colour across hide. That smear is the exact
  failure 7c exists to prevent.
- Jitter alignment: prepass and beauty share the frozen jittered
  projection, per postChain.update. Worm depth therefore lines up with
  worm colour to the subpixel, same as character and wake today.
- NaN guard already present: history fetch checks raw != raw and falls
  back to neighbourhood mean. Depth NaN still poisons the ray maths
  upstream of that guard, since NaN comparisons return false and
  prevUV slips past the edge test. Finite spine data stays mandatory.

## DoF interaction

- dof.fragment.wgsl reads depthTex.r, computes signed circle of
  confusion against focusDist, and gathers 16 taps weighted by each
  tap own confusion, so blurred background stays off sharp foreground.
- focusDist tracks rig.distance, the spring arm length to the
  character, eased in post.update, starting at 6.2 m. Near ramp keys
  off focus: full near blur under focus times 0.16, sharp past focus
  times 0.55. Far ramp is absolute: softening starts 130 m, saturates
  620 m. Background depth returns confusion 1.0.
- Worm consequences: a worm beside the character sits near the focal
  plane and renders sharp, matching the character. A distant worm past
  130 m softens with the dunes around it. A worm looming between
  camera and character picks up near blur. Missing worm depth reads
  background or dune depth and blurs a near worm like a far ridge,
  the classic cheap-DoF decal look. Correct depth fixes all three
  ranges with zero DoF code changes.
- Shafts and SSR read the same target. Worm depth gives shafts a real
  occluder at breach, so light breaks around the body. vMask 0 keeps
  SSR early-out on hide pixels.

## Exact proposed diff for Step 7c

Precondition: 7a beauty and 7b shadow gates passed. Worm surface
function lives in one shared include, named lib/worm.wgsl here, with
function wormPoint(wormTex, ...) mirroring wakePoint. If 7a chose
different names, copy those names verbatim. Uniform names below copy
the wake contract shape; the binding rule is subset equality with the
beauty material placement uniforms.

1. New file src/shaders/wormPrepass.vertex.wgsl, modelled line for
   line on wakePrepass.vertex.wgsl and crystalPrepass.vertex.wgsl:

   #include<snowNoise>
   #include<snowWorm>

   attribute position: vec3f;   // (ring, radial, unused) per 7a lattice

   uniform viewProjection: mat4x4f;
   uniform wormCount: f32;
   uniform wormCols: f32;
   uniform wormRows: f32;
   uniform wormTime: f32;

   var wormTex: texture_2d<f32>;
   var wormTexSampler: sampler;

   varying vViewZ: f32;
   varying vMask: f32;

   main: compute P via wormPoint with the same arguments beauty uses,
   clip = viewProjection * vec4f(P, 1.0), vViewZ = clip.w,
   vMask = 0.0, position = clip. Division guards copy wake shape:
   max(wormCols - 1.0, 1.0) and max(wormRows - 1.0, 1.0).

   Trim rule: delete any uniform line the beauty placement path lacks,
   and add any placement uniform beauty carries beyond this list, for
   example a radius scale or breach amount. The audit table below is
   the contract; the file follows the table.

2. src/shaders/registry.js, two lines beside the crystal prepass lines:
   import wormPrepassVert from "./wormPrepass.vertex.wgsl?raw";
   wormPrepassVertexShader: wormPrepassVert,
   Plus one include entry snowWorm in INCLUDES if 7a has yet to add it.
   Fragment stays shared: fragment "prepass" resolves to
   prepassPixelShader, already registered.

3. src/worm/worm.js registerPrepass(depth), modelled on
   surfWake.registerPrepass:

   const mat = new ShaderMaterial(
       "wormPrepass", this.scene,
       { vertex: "wormPrepass", fragment: "prepass" },
       {
           attributes: ["position"],
           uniforms: [
               "viewProjection", "wormCount", "wormCols", "wormRows",
               "wormTime",
           ],
           samplers: ["wormTex"],
           shaderLanguage: ShaderLanguage.WGSL,
       }
   );
   mat.backFaceCulling = false;
   mat.setTexture("wormTex", this.dataTex);
   mat.setFloat("wormCols", COLS);
   mat.setFloat("wormRows", ROWS);
   this.prepassMat = mat;
   depth.registerCaster(this.mesh, mat);

   Attribute list copies the beauty material attribute list exactly.
   If 7a geometry carries extra attributes such as aux or uv and the
   vertex shader reads them, list them here too.

4. src/worm/worm.js per-frame uniform push, inside the same
   _pushUniforms that feeds beauty and shadow depth materials:

   if (this.prepassMat) {
       this.prepassMat.setFloat("wormCount", this._count);
       this.prepassMat.setFloat("wormTime", this._clock);
   }

   Every dynamic placement uniform beauty receives gets a matching
   prepass setter in this block, same value, same frame. Texture
   rebinds, if the spine texture ever ping-pongs, add
   prepassMat.setTexture("wormTex", tex) beside the beauty rebind.

5. src/worm/worm.js warmUp, one block after depth materials:

   if (this.prepassMat) {
       await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
   }

   Preconditions inside warmUp, copied from wake and crystals: seeded
   spine written, dataTex.update called, mesh.isVisible true,
   _pushUniforms called, all before the first whenReady await.

6. src/main.js, two lines:
   Construction, after spells.registerPrepass(depthPass):
       worm.registerPrepass(depthPass);
   Warm-up, after spells.warmUp(...) and before depthPass.warmUp():
       await worm.warmUp();
   If 7a already added the worm.warmUp await, 7c adds zero main.js
   warm-up lines and exactly one registration line. Loop order stays
   untouched: worm.update runs before scene.render(), beside
   wake.update, so prepass reads current-frame spine data.

Zero changes to depthPass.js, postChain.js, taa, dof, settings.
The prepass target, channels and consumers already handle a new caster.

## Uniform audit table

Every row must hold three-way equality: WGSL declaration, JS uniforms
or samplers list entry, setter call. SNOWFLOW_NOTES freezes this rule.

- viewProjection, mat4x4f: declared in WGSL, listed in uniforms,
  setter is Babylon camera binding. Manual setter banned.
- wormCount, f32: declared, listed, setFloat every frame in
  _pushUniforms, plus once via warmUp _pushUniforms before readiness.
- wormCols, f32: declared, listed, setFloat once at construction from
  the same COLS constant that sizes lattice and texture.
- wormRows, f32: declared, listed, setFloat once at construction from
  ROWS, same coupling rule.
- wormTime, f32: declared, listed, setFloat every frame from the same
  clock beauty receives. A stale clock desyncs undulation between
  depth and colour and TAA ghosts at ring crests.
- wormTex, texture_2d plus sampler pair: declared as wormTex and
  wormTexSampler in WGSL, listed once as "wormTex" in samplers,
  setTexture at construction, rebound on any texture swap.
- vViewZ, vMask varyings: declared in worm vertex shader with types
  matching prepass.fragment.wgsl exactly, f32 and f32. Wake carries
  extra varyings for its own fragment; worm takes the shared pair.
- Attributes: position vec3f minimum, full list copied from beauty.
  A missing attribute entry starves the vertex stage silently.
- backFaceCulling false on the material, matching every existing
  prepass caster. Mouth interior and far wall of the tube write depth
  from either winding.
- Name check: material name wormPrepass, vertex key wormPrepass,
  registry key wormPrepassVertexShader. Three strings, one spelling.

## Risks

- NaN, top risk. Spine texture holds uninitialised or zero rows before
  seeding; wormPoint normalising a zero tangent yields NaN positions,
  clip.w NaN writes NaN depth, TAA ray maths goes NaN, history guard
  catches colour while depth stays poisoned frame after frame.
  Mitigations: seed spine before warmUp, clamp wormCount to the seeded
  range, guard every division with max(denominator, 1e-8) style floors
  copied from wake.vertex.wgsl, guard normalize with a select up
  vector under length 1e-7, keep dt out of spine integration under
  freezeTime, and assert finite CPU spine values in update during
  development builds. SNOWFLOW_NOTES root cause 1 is the precedent:
  dt 0 division made NaN lean, NaN camera roll, black canvas, live HUD.
- Reserved WGSL words. Banned identifiers per SNOWFLOW_NOTES: patch,
  filter, pass, sample, type, match, move, final, common, and varying
  outside Babylon dialect. Worm vocabulary tempts segment, ring, spine,
  crest, all safe. A variable named sample for a spine tap, or pass for
  a loop counter, fails compile and warmUp rejects after 25 s with the
  label "worm prepass". Grep the new shader against the banned list
  before commit. Precedent: patch broke terrain compile in the debug
  round.
- warmUp gaps. Three shapes: registration after depthPass.warmUp
  leaves the pipeline cold until first breach frame; mesh hidden
  through the three warm-up frames leaves pipeline state unbuilt, the
  measured 156 ms crystal hitch; registerCaster index drift pairs
  materials[i] with the wrong renderList[i] mesh. Mitigations are the
  main.js order and single-registration rule above, plus owner warmUp
  with explicit mesh argument.
- Stock materials. Zero StandardMaterial anywhere in this slice.
  Scene holds zero stock lights, and SNOWFLOW_NOTES root cause 3 names
  stock materials with zero warm-up as a black-scene contributor.
  ShaderMaterial with shaderLanguage WGSL only, matching every caster.
- Uniform drift between beauty and prepass. A placement uniform added
  to beauty in a later slice, missing from prepass, splits depth
  surface from colour surface. Symptom reads as TAA halo hugging the
  worm and DoF blur bleeding at the silhouette. Mitigation: the audit
  table lives in this note, and _pushUniforms pushes all three
  materials from one block so a new uniform lands in one edit site.
- Mask error. vMask above 0 invites SSR marching across hide pixels,
  cost plus false reflections. Gate frame checks for mirror sheen on
  the worm with SSR on.
- Visibility coupling. renderList holds the mesh reference; Babylon
  skips invisible meshes in custom targets as in the main pass, so
  hiding the worm hides its depth too. Confirm at gate: worm hidden
  via debug toggle leaves zero ghost occlusion in shafts or DoF.
  Character setVisible relies on the same behaviour today.
- Cost. One extra draw of the worm lattice at full resolution into a
  half-float target. Wake already pays this shape. Ring count from 7a
  keeps vertex cost trivial beside terrain clipmap.

## Screenshot gate criteria, Anthony Chrome, player POV

Setup: parked worm visible beside spawn per 7a, character standing
between camera and worm for one frame, worm between camera and
character for a second frame, wake trench crossing in front of the
worm base for a third. TAA on, DoF on, SSR on, shafts on, default
quality. Hold still two seconds, then slow pan, then W advance past
the worm.

Pass requires all of:
- Loading completes, boot bar reaches done, zero console errors,
  zero "never became ready" label. Warm-up proof.
- Sand dunes, golden ridges, hooded character, footprint track all
  present. Zero black scene, zero black worm-shaped region.
- Worm silhouette crisp after two seconds still: zero crawling edge,
  zero sand-coloured smear trailing the hide during slow pan.
- Character in front of worm occludes cleanly; worm in front of
  character occludes cleanly; trench wall in front of worm base
  occludes cleanly. Zero halo fringe at any overlap boundary.
- Worm near character renders sharp, matching character focus.
  Distant worm, if framed past 130 m, softens with surrounding dunes.
  Zero far-blur decal look on the near worm.
- Hide shows zero mirror reflection. SSR stays on ice and glaze only.
- Sun-side frame shows shafts breaking around the worm body where
  geometry crosses the light path, with zero rectangular shaft block.
- Frame rate holds near the 7b gate frame. First breach or first worm
  motion shows zero visible hitch.

Fail on any one: revert first, diagnose second, per safe diff rules.

## Revert point

Revert to the Step 7b gate-passed commit, the last green before 7c.
7c is one commit touching wormPrepass.vertex.wgsl (new),
registry.js (two lines), worm.js (registerPrepass, push block, warmUp
block), main.js (one or two lines). git revert of that single commit
restores 7b exactly, since depthPass and post chain carry zero 7c
changes. Worm beauty and shadow keep working with prepass absent;
TAA and DoF degrade to terrain-depth behaviour, which is the 7b state
already proven on screen.
