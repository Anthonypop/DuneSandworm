# R8-050 Step 7c worm prepass

Role: employee 50, topic 7c-worm-prepass. Read only. No source files edited.
State read from PROGRESS.md: steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19-19:22 HKT. Step 7a beauty commit 62bbbad and step 7b shadow commit 4a49a5f pushed. Step 7c is in the tree and pushing, gate pending. This note audits that exact 7c shape against the original Snow Flow prepass code, line by line.

Verdict: ship 7c as it stands. Zero code change before the gate. The diff copies the original caster pattern with no new maths, no new fragment code, and no post chain change.

## Teach-back: original mechanism

Owner: src/render/depthPass.js, class DepthPass.

- One render target named scenePrepass, full render size, RGBA16F, nearest sampling, clamp wrap, own depth buffer, refresh every frame (lines 62-84).
- Clear colour is (9000, 0, 0, 1). DEPTH_FAR 9000 sits past the far plane, so sky pixels read as empty to every consumer (lines 45, 80).
- Channel r holds linear view depth in metres. Channel g holds a specular mask, 0 matte and 1 mirror ice. Channels b and a sit spare (lines 18-26).
- Nearest sampling is load bearing. A bilinear tap across a silhouette blends two surfaces into a depth that belongs to neither, and halos follow (lines 71-75).
- Scheduling is registration order. main.js builds DepthPass after the shadow cascades and before terrain, then pushes the target into scene.customRenderTargets (depthPass.js line 88, main.js lines 112-116). The prepass renders before the beauty pass each frame.
- Babylon DepthRenderer stays unused by design. CPU geometry disagrees with drawn geometry everywhere here: clipmap grid indices, texture skinned character, spine evaluated wake lattice, growth curve crystals. Each caster registers the vertex program it truly draws with (lines 9-16).
- registerCaster(mesh, material) does three pushes: mesh into rtt.renderList, material bound through setMaterialForRendering, material into this.materials for warmUp and dispose (lines 111-115). Render list order carries no correctness weight. The target depth buffer resolves overlap per pixel.
- warmUp() runs whenReady per registered material, paired with list[i] as the mesh (lines 118-125). Any caster registered before depthPass.warmUp() in main.js gets compile cover from this loop.
- The material must declare viewProjection. Babylon binds the active camera matrix, and during this target render that matrix is the jittered one the beauty pass uses, so depth and colour line up to the subpixel (lines 104-106). main.js jitters in post.update before scene.render for the same reason (main.js lines 240-244).

Shared fragment: src/shaders/prepass.fragment.wgsl, 16 lines.

- Two varyings in: vViewZ and vMask. One line out: vec4f(vViewZ, vMask, 0.0, 1.0).
- Depth arrives as clip space w carried through a varying. For a perspective projection clip w equals view space z, so the value is exact and costs one interpolant.

Caster pattern, read in charPrepass, clothPrepass, crystalPrepass, wakePrepass vertex shaders:

- Include the same shared lib the beauty pass includes. Call the same placement function. Project with viewProjection. Write vViewZ = clip.w. Write vMask 0.0, with crystalPrepass the sole exception at 1.0 because ice is the only mirror and SSR early-outs on the mask.
- Wake alone carries its own fragment, wakePrepass.fragment.wgsl, because its beauty pass discards eroded texels and the prepass must discard the same texels. The worm discards nothing, so the shared prepass fragment is the right pair.
- Every original registerPrepass sets backFaceCulling = false and setTexture for its data texture, then calls depth.registerCaster. See character.js lines 296-322, surfWake.js lines 235-254, crystals.js lines 164-179.
- Uniform sync rides the existing per frame sync path. Wake sets wakeCount and wakeTime on prepassMat inside its update (surfWake.js lines 647-649). Character syncs panelParams the same way (character.js lines 502-504).
- Consumers: TAA reprojects history through depth r (taa.fragment.wgsl line 114), shafts test occlusion along r (shafts.fragment.wgsl line 61), DoF takes circle of confusion from r (dof.fragment.wgsl lines 88, 106), SSR marches r and gates on mask g (ssr.fragment.wgsl lines 85, 130). A worm missing from the prepass reads as terrain depth behind it in all four: TAA smears its edge, DoF blurs it as background, shafts leak through its body, SSR marches through it.

## Exact smallest diff

The 7c diff already in the tree matches the pattern above. Values verified file by file:

1. New file src/shaders/wormPrepass.vertex.wgsl, 19 lines. Include snowWorm. Attributes position, normal, wormData. Uniforms viewProjection, wormCount, wormTime. Sampler wormTex. Body calls wormSkinPoint(wormTex, wormCount, wormData.x, position), the same call worm.vertex.wgsl line 21 and wormDepth.vertex.wgsl line 12 make. Then clip = viewProjection * vec4f(world, 1.0), vViewZ = clip.w, vMask = 0.0, position = clip. This mirrors charPrepass lines 20-24 exactly, with skinPoint swapped for wormSkinPoint.
2. src/shaders/registry.js: import wormPrepassVert line 72, entry wormPrepassVertexShader line 141. Fragment reuses prepassPixelShader line 131. Zero new fragment entry.
3. src/worm/worm.js registerPrepass(depth) lines 80-92: ShaderMaterial name wormPrepass, vertex wormPrepass, fragment prepass, attributes position, normal, wormData, uniforms viewProjection, wormCount, wormTime, samplers wormTex, WGSL language, backFaceCulling false, setTexture wormTex to dataTex, depth.registerCaster(this.mesh, mat). Flag WORM_PREPASS = true at line 17 gates the whole method.
4. src/worm/worm.js sync() line 187: prepassMat gets wormCount = 96 (STATIONS) and wormTime = this._time each frame, beside the depth mats at line 186.
5. src/worm/worm.js warmUp() line 195: whenReady on prepassMat behind the loading screen. depthPass.warmUp() in main.js line 189 covers it a second time through the materials list. Double await is harmless and matches crystal practice (crystals.js lines 326-327).
6. src/main.js line 156: worm.registerPrepass(depthPass), placed after wake and before spells.registerPrepass, ahead of PostChain build and ahead of every warmUp call.

Files held byte identical: src/render/depthPass.js, src/post/postChain.js, all post shaders, src/shaders/prepass.fragment.wgsl. Sun, exposure, palette values untouched.

Small notes, no action needed:

- normal is declared in the vertex shader and listed in attributes, and the body never reads it. The mesh supplies a normal buffer, so binding succeeds. Same shape as wormDepth. Leave it for symmetry with the beauty attribute list.
- wormTime is declared and set, and wormSkinPoint never reads it. Harmless. It keeps the uniform list parallel across beauty, depth, and prepass, which pays off when undulation lands in a later slice.
- vMask 0.0 is correct. Worm skin is matte. SSR stays off the worm and the mask channel keeps its single writer, crystal ice.

## Spine NaN guard design

Mandatory, and already present. The prepass adds zero dt handling and zero division of its own. Every NaN risk rides in through the spine texture and the shared wormSkinPoint, so the guard sits at the texture write and at the shader read.

CPU side, src/worm/worm.js:

- Rule 1, dt gate: update() line 149. Non-finite dt or dt at or under 0 skips integration and still syncs uniforms. simDt clamps to 0.0001 to 0.1 at line 150. This mirrors the controller dt guard from commit 4ebf2bc and the SNOWFLOW_NOTES rule: never feed dt 0 into damp or division, clamp and damp pass NaN through forever.
- Rule 2, input validation: seedSpine() lines 95-99 checks facing, position.x, position.z with Number.isFinite and falls back to facing 0,1 and position 0,0. heightAt output checks finite at line 110 with a position.y then 0 fallback chain.
- Rule 3, full scan before upload: _scanFinite() lines 128-133 walks all 1536 floats of the 96 by 4 by 4 spine array. _upload() lines 134-145 rescans after a reseed on first failure. Second failure hides the mesh, warns once, and skips dataTex.update, so the GPU keeps the last finite texture. A bad frame can never poison the texture.
- Rule 4, teleport guard: line 160 reseeds when the player moves past 400 m from the head, so stale stations never stretch across the map.
- Rule 5, hidden mesh safety: the prepass renderList holds the same mesh object. Wake setEnabled relies on the same behaviour in the original code, mesh.isVisible = false while registered (surfWake.js lines 256-259). A hidden worm writes no ghost depth.

Shader side, src/shaders/lib/worm.wgsl:

- wormStation clamps the column to 0 to 95 (line 5). wormSkinPoint clamps spineT to 0 to 1, floors to c0, caps c1 at 95, clamps radius scale to 0.05 to 2.0, clamps local z to -6.0 to 0.5 (lines 20-34). Denominator max(wormCount - 1.0, 1.0) guards a zero count.
- wormSafeAxis returns a fixed fallback axis when length falls under 1e-7 and divides by max(l, 1e-8) otherwise (lines 13-17). Right, up, and forward all pass through it, so a collapsed station frame still yields a finite placement.
- Honest limit: wormSafeAxis guards zero length, and a NaN input still passes through, since length of NaN is NaN and the under 1e-7 test reads false. WGSL clamp and max with NaN input give undefined results. The CPU scan is therefore the load bearing guard, and the shader guards cover degenerate finite input. This split is sound as long as every future spine write routes through _upload. Step 8 riding and any undulation work must keep that rule: zero direct dataTex.update calls outside _upload, zero spine writes that skip the scan.

## Gate screenshot needed

Player POV in Anthony Chrome on the live link, worm parked beside spawn per 7a. Four shots:

1. Spawn view, worm body against dune and sky, character in frame. Pass: sharp worm silhouette, clean edge against sky, shadow from 7b still on the sand, no black scene.
2. Character standing in front of the worm body, camera still. Pass: character edge crisp against worm skin, zero halo ring, zero smeared fringe. This shot proves TAA and DoF read worm depth at the right distance.
3. Slow camera pan across the worm, shot mid pan. Pass: no ghost trail at the silhouette, no double edge. This shot proves jitter alignment between prepass and beauty pass.
4. Mouth close view, teeth and throat in frame, sun side visible. Pass: throat reads dark and deep with correct blur, no light shaft stripe leaking through the head, no mirror reflection on skin. This shot proves shafts occlusion and vMask 0.

Fail signatures and first suspect: halo or fringe at the edge points at a placement mismatch between prepass and beauty vertex paths. Whole worm blurred as background points at registration order or a missed registerPrepass call. Black scene points at a WGSL compile failure in warmUp, check console for the worm prepass whenReady label. Light stripe through the body points at depth write missing while beauty draws, check WORM_PREPASS flag value.

## Risks

- Cost: one extra draw of roughly 11k triangles (180 length segs by 28 radial, plus mouth and teeth) with a 16 line fragment. Small against the terrain clipmap draw. Perf overlay triangle count in main.js omits the worm, so judge cost by frame time, and fix the counter in a later tidy slice if wanted.
- Double sided depth: backFaceCulling false matches beauty, so mouth interior and throat write depth. The target depth buffer keeps the nearest surface per pixel, same as cloth and wake casters.
- WarmUp pairing: depthPass.warmUp pairs materials[i] with renderList[i]. Worm registers exactly once, so pairing holds. A second worm registration in a later slice would break the pairing assumption for every caster after it. Keep one registration.
- Reserved WGSL words: identifiers in the new shader are wormTex, wormCount, wormTime, wormData, vViewZ, vMask. None sit on the banned list in SNOWFLOW_NOTES.
- Parked spine: 7c proves depth for a still worm. Moving spine depth proof belongs to the riding slice gate, with the scan rule above held.

## Revert point

Last green before 7c: step 7b shadow commit 4a49a5f per PROGRESS.md, with 7a beauty at 62bbbad under it. Fast revert is one line: WORM_PREPASS = false in src/worm/worm.js line 17, which skips registration and leaves beauty and shadow untouched. Full revert is the single 7c commit, since depthPass.js and postChain.js carry zero changes and merge surface is nil. Revert on any black scene, any halo at the worm edge, or any warmUp console error naming worm prepass.

Top recommendation: gate 7c as it stands with the four shots above, zero code change first, and hold the _upload scan rule as a hard law for step 8 spine movement.
