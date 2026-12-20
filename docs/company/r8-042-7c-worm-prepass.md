# R8-042 Step 7c worm prepass audit

Employee 42. Read only. Zero source edits.
State at read time: PROGRESS.md says 7a commit 62bbbad and 7b commit 4a49a5f pushed, gates pending. 7c was pushing during this read. The working tree already holds wormPrepass.vertex.wgsl, registry entry, registerPrepass in worm.js, WORM_PREPASS true, and main.js registration. This note audits that exact diff against the original Snow Flow prepass.

## Teach-back: original mechanism

- src/render/depthPass.js owns one RenderTargetTexture named scenePrepass. Size matches render size. Format RGBA16F. Nearest sampling. Clamp wrap. Depth buffer on. Clear colour (9000, 0, 0, 1). DEPTH_FAR 9000 sits past the far plane, so sky pixels read as empty to every consumer.
- Channel r holds linear view depth in metres. Channel g holds specular mask, 0 matte and 1 mirror ice. Channels b and a stay spare.
- Nearest sampling is load bearing. A bilinear tap across a silhouette blends two surfaces into a depth owned by neither surface. Halos follow. The worm inherits this guard for free.
- Babylon DepthRenderer stays unused for a clear reason. CPU geometry disagrees with drawn geometry across the scene. Terrain verts are clipmap grid indices. Character verts skin from a texture. Wake verts evaluate from a spine. Crystal verts grow from a curve. Each caster registers the vertex program it truly draws with. The worm follows the same rule through wormSkinPoint in lib/worm.wgsl.
- registerCaster(mesh, material) pushes mesh into renderList, binds material through setMaterialForRendering, and pushes material into materials. warmUp pairs materials[i] with renderList[i] by index. One call per pair keeps the arrays in lockstep.
- Scheduling comes from customRenderTargets order. main.js builds DepthPass after shadows. Terrain, figure, wake, worm, and spells register before PostChain reads depthPass.rtt. Shadow cascades render first, prepass second, beauty last.
- prepass.fragment.wgsl is the shared fragment stage. It writes vec4f(vViewZ, vMask, 0.0, 1.0). vViewZ equals clip.w. For perspective projection clip.w equals view-space z, so depth arrives exact with one interpolant.
- charPrepass and crystalPrepass show the house shape. Include the shared placement lib, declare placement attributes and uniforms, call the same placement function beauty calls, write vViewZ from clip.w, write vMask, write clip as position. Crystal writes vMask 1.0 and stays the sole mirror writer. Character writes 0.0. Worm writes 0.0, so SSR stays off the hide.
- Wake carries a private prepass fragment because erosion discards texels in beauty. Worm fragment holds zero discard calls, checked by grep. Shared prepass fragment is correct for 7c.
- viewProjection comes from Babylon camera binding during the target render. post.update freezes one jittered projection per frame. Prepass and beauty share that matrix, so depth aligns with colour to the subpixel. Manual setMatrix on viewProjection would break alignment. Current worm code leaves it alone. Good.
- Consumers: TAA reprojects history through depth.r with zero motion vectors. DoF takes circle of confusion from depth.r, near ramp keyed to focusDist, far ramp 130 m to 620 m. Shafts test occlusion along depth.r. SSR reads mask g first and early-outs at 0. Correct worm depth fixes all four with zero post code change.

## Audit of the live 7c diff

- src/shaders/wormPrepass.vertex.wgsl mirrors charPrepass shape. It includes snowWorm, declares position, normal, wormData, viewProjection, wormCount, wormTime, wormTex plus wormTexSampler, varyings vViewZ and vMask. Body calls wormSkinPoint with wormData.x as spineT, same call as worm.vertex.wgsl and wormDepth.vertex.wgsl. One placement function serves beauty, shadow, and prepass. Placement drift risk stays low.
- registry.js imports wormPrepassVert and publishes wormPrepassVertexShader beside wormDepthVertexShader. snowWorm include already registered from 7a. Name spelling matches across material vertex key, registry key, and file name.
- worm.js registerPrepass builds ShaderMaterial wormPrepass with vertex wormPrepass and fragment prepass. Attributes position, normal, wormData match the WGSL declarations. Uniforms viewProjection, wormCount, wormTime match. Samplers wormTex matches, with the Sampler suffix living in WGSL only, per house convention. backFaceCulling false matches every existing caster, so mouth interior and tube underside write depth from either winding.
- main.js line 156 calls worm.registerPrepass(depthPass) before PostChain construction at line 166. Warm-up order holds worm.warmUp at line 184 before depthPass.warmUp at line 189. Double coverage matches house pattern: owner warmUp with label worm prepass, then DepthPass loop proves registration happened.
- worm.warmUp seeds the spine, uploads, syncs, then awaits whenReady for beauty, depth, and prepass materials. _upload sets mesh.isVisible true on success, so the parked worm stands visible through the three warm-up scene.render frames in main.js. Pipeline state builds behind the loading screen. First visible frame carries zero compile hitch from 7c.
- sync republishes wormCount 96 and wormTime to prepassMat beside depth materials, guarded by if (this.prepassMat). Same values, same frame, same function. The classic stale prepass trap stays closed.

## Exact smallest next diff

Recommendation: zero new code for 7c. Ship the diff already in tree as one commit and gate it. Files in that commit: src/shaders/wormPrepass.vertex.wgsl (new), src/shaders/registry.js (import plus table line), src/worm/worm.js (WORM_PREPASS true plus registerPrepass plus sync and warmUp lines). main.js registration line rides along if CEO counts it inside 7c.

One optional tidy, only if CEO wants it in a later slice: wormTime and normal sit declared and unused in wormDepth and wormPrepass vertex shaders, and wormTime sits unused in beauty too since wormSkinPoint ignores time. WGSL compilers strip unused inputs, and setFloat on a stripped uniform is harmless in Babylon. Wake keeps wormTime-style uniforms live through wakePoint. Keeping the declarations preserves one uniform contract across all three worm pipelines, ready for undulation in Step 8. My call: keep them. Removing them saves nothing and splits the contract.

## Spine NaN guards, mandatory design, as built

- CPU rule 1, dt: update checks Number.isFinite(dt) and dt above 0. Bad dt skips integration and still syncs. simDt clamps to 0.0001 to 0.1. This mirrors the black scene root cause in SNOWFLOW_NOTES: dt 0 division made NaN lean, NaN camera roll, black canvas, live HUD.
- CPU rule 2, controller reads: seedSpine validates facing, position.x, position.z with Number.isFinite and falls back to facing (0, 1) and origin. heightAt result gets a finite check with fallback to controller y, then 0.
- CPU rule 3, full scan: _scanFinite walks all 96 times 16 floats before every upload. One bad value triggers a reseed and a second scan. A second failure hides the mesh, warns once, and returns false. Texture update happens only after a clean scan. NaN depth pixels stay impossible from spine data.
- CPU rule 4, teleport: head distance past 400 m reseeds the spine. Future riding code inherits a sane re-entry point.
- GPU guards in lib/worm.wgsl: wormSafeAxis returns a fallback axis under length 1e-7 and divides by max(l, 1e-8). Denominator max(wormCount - 1.0, 1.0) guards division. spineT clamps 0 to 1. Column clamps 0 to 95. Radius scale clamps 0.05 to 2.0. Local z clamps -6.0 to 0.5. Zero rows in the texture yield fallback axes and a finite centre at origin, so even a pre-seed frame renders finite geometry.
- One gap to carry into Step 8: _upload runs at seed and teleport only, since the worm parks in 7a to 7c. The moment the spine moves per frame, every upload must pass through _scanFinite first, and history writes must validate controller reads before writing, per rule 3 in update. A NaN written into history would poison every later station. Keep the scan on the moving path even at 1536 float checks per frame. Cost stays trivial beside terrain clipmap work.
- TAA history guard catches NaN colour. Depth NaN would still poison ray maths upstream. The CPU scan is the real guard. Keep it mandatory.

## Risks

- Reserved WGSL words: wormPrepass, wormSkinPoint, wormTex, wormCount, wormTime, vViewZ, vMask all clear the banned list in SNOWFLOW_NOTES. Grep the new file once before commit for patch, filter, pass, sample, type, match, move, final, common as identifiers.
- Uniform drift in later slices: a placement uniform added to beauty must land in depth and prepass lists plus sync in the same commit. Symptom of drift reads as TAA halo hugging the worm and DoF blur bleeding at the silhouette.
- Mask error: vMask above 0 invites SSR marching across hide pixels. Hard-coded 0.0 holds. Gate frame checks for mirror sheen.
- Visibility coupling: mesh.isVisible false removes beauty, shadow, and prepass together. _upload failure path uses exactly this. Good.
- Double registration: registerPrepass runs once in main.js. A duplicate line would draw the worm twice into the target, harmless for depth, wasteful, and a sign of a bad merge. Check the diff for one call.
- Cost: one extra full-res draw of the worm lattice into a half-float target. Wake already pays this shape. Vertex cost stays trivial.
- Parked worm limits gate proof: the body holds still, so TAA ghosting under fast motion stays unproven until Step 8 movement. Pan shots still prove silhouette alignment and DoF behaviour now.

## Gate screenshot needed

Anthony Chrome, player POV, default settings with TAA, DoF, SSR, shafts on:

1. Boot completes, title shows, click plus W moves the character, parked worm visible beside spawn, zero black scene, zero console WGSL errors, zero never-became-ready label.
2. Hold still two seconds framing the worm: ring edges stable, zero crawling, zero sand smear on the hide.
3. Slow pan across the worm: silhouette glued to the body, zero halo fringe, zero double edge.
4. Character in front of worm, then worm between camera and character: occlusion clean both ways, near worm softens with DoF while character stays sharp.
5. Distant framing past roughly 130 m if reachable: worm softens with far ridges. Razor sharp distant worm means depth missing.
6. Sun-side frame: shafts break around the body. Hide shows zero mirror reflection. Cast Spice Shards after: crystals still reflect, proving mask channel intact.
7. Resize window once: frame recovers, worm depth stays aligned.

## Revert point

Fastest revert: flip WORM_PREPASS to false in src/worm/worm.js. Registration stops, material never builds, shader import stays as inert raw text. Beauty and shadow keep working. Full revert: git revert the single 7c commit, landing back on the 7b state, commit 4a49a5f per PROGRESS.md. DepthPass exposes zero unregister API, so rollback goes through the flag or the commit, never runtime render list edits.
