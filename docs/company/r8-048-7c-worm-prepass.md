# R8-048 Step 7c worm prepass

Role: employee 48, topic 7c-worm-prepass. Note only. Zero source edits.
State read Dec 20 19:25 HKT: PROGRESS.md says 7a commit 62bbbad pushed, 7b shadow pushing, gate pending. The working tree already carries 7c code: wormPrepass shader, registry entry, registerPrepass, WORM_PREPASS true. So 7c needs a gate first, plus one small guard fix below.

## Teach-back: original mechanism

- src/render/depthPass.js owns one target, scenePrepass, full render size, RGBA16F, nearest sampling, clamp wrap, own depth buffer, refresh every frame, clear (9000, 0, 0, 1). DEPTH_FAR is 9000, past the far plane, so sky reads as empty to every reader.
- Channel r holds linear view depth in metres. Channel g holds specular mask, 0 matte, 1 mirror. Channels b and a sit spare.
- Nearest sampling is load-bearing. A blended tap across a silhouette gives a depth from neither surface, and halos follow.
- Babylon DepthRenderer stays unused. CPU geometry matches zero drawn surfaces here: clipmap indices, texture skinned body, spine lattice wake, growth curve crystals. Each caster registers the vertex program it truly draws with.
- registerCaster(mesh, material) pushes mesh to renderList, binds material through setMaterialForRendering, pushes material to materials. warmUp pairs materials[i] with renderList[i] by index. One call per pair, zero removals, zero duplicates.
- Scheduling comes from main.js order: shadows, then DepthPass, then casters, then PostChain captures depthPass.rtt as depthTex. Custom targets render in registration order.
- Shared fragment src/shaders/prepass.fragment.wgsl writes vec4f(vViewZ, vMask, 0.0, 1.0). Each vertex shader sets vViewZ to clip.w. Perspective clip.w equals view z, exact metres, one interpolant.
- Character charPrepass and crystalPrepass mirror the shape: same placement include as beauty, vMask 0 for body, vMask 1 for crystals, backFaceCulling false, texture bound once.
- Wake carries a private fragment because beauty erodes texels with discard. Worm beauty fragment discards zero texels, read line by line, so shared prepass fragment fits. vMask 0.0 keeps SSR off the hide and keeps the crystal early-out.
- viewProjection stays Babylon bound. post.update freezes one jittered projection before scene.render, so prepass and beauty line up to the subpixel. Manual setMatrix on viewProjection stays banned.
- Readers: TAA reprojects through depth, DoF takes circle of confusion from depth, shafts test occlusion, SSR marches depth and reads mask first. Zero reader changes in 7c.

## Current 7c wiring, verified in tree

- src/shaders/wormPrepass.vertex.wgsl: include snowWorm, attributes position, normal, wormData, uniforms viewProjection, wormCount, wormTime, sampler wormTex plus wormTexSampler. Body calls wormSkinPoint(wormTex, wormCount, wormData.x, position), same call as worm.vertex.wgsl and wormDepth.vertex.wgsl. vViewZ = clip.w, vMask = 0.0.
- src/shaders/registry.js: wormPrepassVert import, wormPrepassVertexShader entry, snowWorm include. Fragment key prepass resolves to prepassPixelShader, already registered.
- src/worm/worm.js registerPrepass(depth): ShaderMaterial wormPrepass, vertex wormPrepass, fragment prepass, attributes and uniforms and samplers match WGSL names, backFaceCulling false, setTexture wormTex once, depth.registerCaster(this.mesh, mat). WORM_PREPASS true gates the whole method.
- sync() pushes wormCount 96 and wormTime this._time to prepassMat beside depth mats, same frame, same values as beauty.
- warmUp(): seedSpine, _upload, sync, whenReady on beauty, depth mats, then prepassMat with label worm prepass and mesh argument. Mesh stands visible through the three warm-up frames in main.js.
- src/main.js: worm.registerPrepass(depthPass) after worm construction, before PostChain. await worm.warmUp() before await depthPass.warmUp(). Double compile cover matches house pattern.
- Two cosmetic drifts, leave alone this slice: normal attribute and wormTime uniform sit declared in prepass and depth vertex shaders with zero reads in those stages. Beauty fragment reads wormTime. Symmetry wins over tidiness here.

## Spine NaN guard design, mandatory

CPU side, src/worm/worm.js:
- update(dt): non-finite dt or dt at or under 0 skips integration, still syncs. simDt clamps to 0.0001 to 0.1. _time only grows by simDt, so wormTime stays finite.
- Controller reads validate first: position xyz, facing, speed all Number.isFinite before any history write.
- seedSpine: facing finite check before sin and cos, spawn x and z finite fallback 0, terrain.heightAt finite fallback to controller y or 0. Head sits 20 m ahead, 7 m to the side. Stations 96, radius 2.6 times (1 minus t times 0.75).
- _scanFinite walks all 1536 floats in _texData. _upload reseeds once on a bad value, rescans, then hides the mesh and warns once with the bad index. Hidden mesh leaves beauty, shadow and prepass together, one flag, zero split state.
- Teleport guard: head to controller distance past 400 m reseeds and re-uploads.
- Rule for later slices: every spine write goes through _upload. A direct dataTex.update skips the scan and voids the guard.

GPU side, src/shaders/lib/worm.wgsl:
- wormStation clamps column 0 to 95. wormSkinPoint clamps spineT 0 to 1, denom max(wormCount minus 1.0, 1.0), scale clamp 0.05 to 2.0, zLocal clamp minus 6.0 to 0.5.
- wormSafeAxis: length under 1e-7 returns fallback axis, division by max(l, 1e-8). Right fallback (1,0,0), up (0,1,0), fwd (0,0,1).
- Hard limit: WGSL clamp and mix pass NaN through. GPU guards cover zero length and small counts. CPU scan covers NaN. Both layers stay.

## Exact smallest next diff

Gate the tree as it stands first. One hardening line rides the same 7c commit only if CEO wants it, else it lands as its own tiny commit after the gate.

File: src/worm/worm.js, update(dt, cameraPos), seed branch.
Current: if (!this._seeded) { this.seedSpine(); this._upload(); }
Proposed: if (!this._seeded || !this.mesh.isVisible) { this.seedSpine(); this._upload(); }

Reason: _upload hides the mesh on a second bad scan, and _seeded stays true. Later frames reach the teleport branch only, so a hidden worm stays hidden for the whole session. The added condition retries seed plus scan each frame while hidden. Cost: 1536 finite checks per frame, trivial. Warn stays once through _warned. Recovery lands the first frame spine data turns finite.

Zero changes to depthPass.js, postChain.js, prepass.fragment.wgsl, registry.js, main.js, settings. Any 7c diff touching those files has left its slice.

## Gate screenshot needed

Anthony Chrome, player POV, live link, TAA and DoF and SSR and shafts at defaults:
1. Boot completes, title shows, click plus W moves, sand and golden ridges and hooded character and track match the 19:19 gate. Zero black scene, zero console WGSL errors.
2. Parked worm beside spawn, camera still two seconds, then slow pan: silhouette crisp, zero crawl, zero ghost trail, zero halo ring where hide meets sand or sky.
3. Character in front of worm, then worm in front of character: occlusion clean both ways, zero colour smear across either silhouette.
4. Foreground worm between camera and character softens with near DoF. Distant worm past 130 m softens with far ridges. Sharp far worm or blurred near worm means depth missing or stale.
5. Sun-side frame: shafts break at the worm silhouette, zero beam through the body.
6. Hide shows zero mirror sheen with SSR on. Spice Shards cast still reflects, mask channel intact.
7. Resize once: frame recovers, worm depth stays glued to the body.
8. First worm motion after boot: zero visible hitch, warm-up proof.

Parked worm moves little, so TAA proof stays partial until Step 8 riding or breach motion exists. Gate passes 7c wiring and DoF. Motion ghost check repeats at Step 8.

## Risks

- NaN depth: one bad spine value poisons clip.w, TAA ray maths goes NaN, history guard covers colour only. CPU scan plus hide is the defence. SNOWFLOW_NOTES root cause 1 is the precedent.
- Reserved WGSL words: patch, filter, pass, sample, type, match, move, final, common. Current 7c names clear the list. Grep any new identifier before commit.
- Uniform drift: a placement uniform added to beauty later, missed in prepass, splits depth surface from colour surface. Symptom reads as halo hugging the worm. Defence: one sync() push site for beauty, depth and prepass.
- Registration order: registerPrepass after depthPass.warmUp leaves a cold pipeline until first breach. Current main.js order is correct. Keep it.
- Mask error: vMask above 0 invites SSR onto hide pixels. Hard-coded 0.0 stays.
- Cost: one extra full-res draw of the worm lattice, fragment near free. Wake already pays this shape.

## Revert point

Fast disable: flip WORM_PREPASS to false in src/worm/worm.js. One line, worm leaves the distance map, beauty and shadow keep running, exact 7b behaviour. Full revert: revert the 7c commit on top of the 7b gate-green commit. depthPass and post chain carry zero 7c changes, so nothing downstream needs unwinding. DepthPass has zero unregister API, so partial rollback goes through the flag or the commit, never runtime render list edits.

## Top recommendation

Gate current 7c in Anthony Chrome before any new code, then land the one-line hidden-worm retry in src/worm/worm.js.
