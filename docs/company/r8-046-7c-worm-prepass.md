# R8-046 Step 7c worm prepass

Role: employee 46, topic 7c-worm-prepass. Note only. Zero source edits.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-051, r7-055, r7-060, plus
src/render/depthPass.js, src/shaders/prepass.fragment.wgsl,
src/shaders/wakePrepass.vertex.wgsl, src/shaders/worm.vertex.wgsl,
src/shaders/wormDepth.vertex.wgsl, src/shaders/wormPrepass.vertex.wgsl,
src/shaders/lib/worm.wgsl, src/worm/worm.js, src/shaders/registry.js,
src/main.js, line by line.

## State found in tree

Step 7c code already sits in the tree, ahead of the PROGRESS.md log.
PROGRESS.md last line still says Step 7b pushing. The tree already holds
wormPrepass.vertex.wgsl, registry entry, registerPrepass, uniform sync,
warmUp entry, and the main.js registration line. CEO: treat 7c as
prepared and gate pending, same as 4b was. My job here is audit plus
the smallest safe next move.

## Teach-back: original mechanism

- depthPass.js owns one target named scenePrepass, full render size,
  RGBA16F, nearest sampling, clamp wrap, own depth buffer, redrawn
  every frame, clear colour (9000, 0, 0, 1). DEPTH_FAR 9000 means sky.
- Channel r holds linear view depth in metres. Channel g holds the
  specular mask, 0 matte, 1 mirror. Channels b and a stay spare.
- Readers: TAA reprojects through r, DoF takes blur from r, shafts test
  occlusion with r, SSR marches r and early-outs on g.
- Babylon DepthRenderer stays unused. Drawn surfaces here come from
  vertex shaders and data textures. Each caster registers the vertex
  program it truly draws with. That sentence is the whole design.
- registerCaster(mesh, material) does three pushes: render list,
  setMaterialForRendering, materials list for warmUp and dispose.
- Scheduling comes from creation order in main.js. Shadows first,
  DepthPass second, beauty last. PostChain reads depthPass.rtt.
- Shared fragment prepass.fragment.wgsl writes
  vec4f(vViewZ, vMask, 0.0, 1.0). vViewZ equals clip.w. Perspective
  projection makes clip.w equal view z, exact metres, one interpolant.
- Wake precedent: wakePrepass calls the same wakePoint as beauty and
  shadow, from the same include, with max(cols - 1.0, 1.0) style
  denominator guards, plus a private fragment for erosion discard.
- Character and crystal precedent: shared prepass fragment, vMask 0 for
  body and cloth, vMask 1 for crystals only, backFaceCulling false,
  registerPrepass on the owner class, one line in main.js, whenReady in
  owner warmUp, second cover from depthPass.warmUp.
- Jitter agreement comes free. post.update freezes one jittered
  projection. Prepass and beauty share it. viewProjection stays bound
  by Babylon. Hand-setting it would break subpixel alignment.

## Audit of landed 7c, line by line

- wormPrepass.vertex.wgsl: includes snowWorm only. Attributes position,
  normal, wormData. Uniforms viewProjection, wormCount, wormTime.
  Sampler wormTex plus wormTexSampler. Calls wormSkinPoint with
  wormData.x and position, same call as worm.vertex.wgsl line 15 and
  wormDepth.vertex.wgsl line 11. vViewZ = clip.w. vMask = 0.0.
- worm.fragment.wgsl holds zero discard. Shared prepass fragment is
  the right call. Wake-style private fragment stays unneeded.
- registry.js: import at line 72, wormPrepassVertexShader at line 141,
  snowWorm include present. Name spelling matches on all three sides:
  material wormPrepass, vertex key wormPrepass, registry key
  wormPrepassVertexShader.
- worm.js registerPrepass lines 80 to 91: ShaderMaterial, WGSL,
  attributes position, normal, wormData, uniforms viewProjection,
  wormCount, wormTime, samplers wormTex. Lists match WGSL declarations
  name for name. backFaceCulling false. setTexture wormTex once.
  depth.registerCaster(this.mesh, mat) once. Flag WORM_PREPASS gates it.
- worm.js sync(): prepassMat gets wormCount STATIONS 96 and wormTime
  this._time every sync, beside depth materials, same values, same
  frame. sync runs on every update path, including the bad-dt path.
- worm.js warmUp(): seedSpine, _upload, sync, whenReady beauty, depth
  materials, then prepass with label "worm prepass" and mesh argument.
  Mesh stands visible through the three warm-up frames in main.js.
- main.js: worm built line 155, worm.registerPrepass(depthPass)
  line 156, before PostChain. await worm.warmUp() before
  depthPass.warmUp(). Double warm-up cover, house pattern. Loop order:
  worm.update before scene.render, so prepass reads current spine data.
- depthPass.js, postChain.js, prepass.fragment.wgsl: zero 7c changes.
  Slice stays clean.

Two cosmetic items, both defer:
- wormTime is declared in beauty, depth, and prepass vertex shaders and
  read by none of them. wormSkinPoint takes no time argument. Sync
  still pushes it. Harmless. Removing it touches three shaders plus
  three JS lists. That edit belongs to Step 8 when undulation lands
  and time becomes real, or to a later cleanup slice.
- normal attribute is declared in depth and prepass vertex shaders and
  read by neither body. JS lists carry it. Harmless, same defer call.

## Exact smallest next diff proposal

Zero code diff. Ship the tree as is and gate it.

Reason: every contract from r7-051, r7-055, r7-060 already holds in the
tree. Any edit now adds risk ahead of a screenshot. The one-line
kill switch already exists for a fast disable, see revert point.

If CEO wants one hardening line before the gate, the only candidate I
endorse sits in worm.js warmUp: capture the _upload result and log it.
Current shape hides the mesh on double seed failure and still calls
whenReady. A log line aids diagnosis and changes zero rendering.
Values: `const ok = this._upload(); if (!ok) console.warn("[worm] warmUp upload failed");`
My call: skip it. _upload already warns once with the bad index.
Zero diff wins.

## Spine NaN guard design, as landed, mandatory parts

CPU side, worm.js:
- Rule 1, dt: update() sends non-finite dt and dt at or under 0 to
  sync() only. Integration skips. This mirrors commit 4ebf2bc and the
  SNOWFLOW_NOTES dt rule. dt 0 division caused the black scene once.
- Rule 2, clamp: simDt clamps to 0.0001 to 0.1 before _time grows.
- Rule 3, controller reads: position, facing, speed all pass
  Number.isFinite before any history write. seedSpine rechecks facing
  and position, falls back to facing 0,1 and origin 0,0.
- Rule 4, terrain height: heightAt result passes Number.isFinite,
  fallback to controller y, then 0.
- Rule 5, teleport: head distance over 400 m reseeds the spine.
- Rule 6, full scan: _scanFinite walks all 1536 floats of the 96 by 4
  texture before every upload. One bad value triggers one reseed and
  a rescan. Still bad: mesh.isVisible false, one console.warn with the
  index, upload skipped. Beauty, shadow, and prepass hide together
  through the one mesh flag. A hidden worm beats a NaN worm: NaN depth
  poisons TAA reprojection and DoF gather around the pixel.
- Visibility contract: mesh starts invisible, _upload sets visible
  true only after a clean scan. Warm-up frames rasterise finite data.

GPU side, lib/worm.wgsl:
- denom = max(wormCount - 1.0, 1.0). Division by zero stays impossible.
- spineT clamps 0.0 to 1.0. Column clamps 0 to 95. c1 caps at 95.
- wormSafeAxis: length under 1e-7 returns the fallback axis, else
  divide by max(l, 1e-8). Zero right, up, or cross product stays safe.
- scale clamps 0.05 to 2.0. zLocal clamps -6.0 to 0.5.
- wormCount comes from the STATIONS constant 96 in sync, finite by
  construction. Nobody hand-sets viewProjection.
- Honest limit: clamp and mix pass NaN through. GPU guards cover zero
  and tiny values. CPU scan covers NaN. Both layers stay mandatory.
  Step 8 spine history writes must keep rules 1, 3, and 6 ahead of
  every texture upload, same order as _upload today.

## Gate screenshot needed

Player POV in Anthony Chrome, live link, default settings, TAA and DoF
and SSR and shafts on. Parked worm beside spawn, 63 m body in frame.

1. Boot frame: loading completes, title, sand, golden ridges, hooded
   character, worm body whole, zero black scene, zero console error.
2. Still frame after two seconds: worm silhouette crisp, ring grooves
   stable, zero crawling edge, zero halo ring where hide meets sand.
3. Slow pan sequence, three frames one second apart: zero ghost trail,
   zero double edge on the head, sand behind the body clean.
4. Overlap frame: character in front of worm occludes clean, then worm
   in front of character occludes clean. Zero fringe at either edge.
5. Focus check: worm near character sharp like the character. Far worm
   past 130 m softens with the ridges. Zero pasted-decal look.
6. Hide check: zero mirror sheen on the worm with SSR on. Mask 0 proof.
7. Shaft check, sun side: beams stop at the worm silhouette.
8. First frame after click plus W: zero hitch, trench still reads
   where it crosses the worm base.

Fail any item: flip the kill switch, reshoot, diagnose from the frame.

## Risks

- NaN depth: covered by CPU scan plus hide. Residual risk sits in
  Step 8 history writes bypassing _upload. Guard rule 6 is the fence.
- Reserved WGSL words: wormPrepass, wormTex, wormCount, wormTime,
  wormSkinPoint, vViewZ, vMask all clear the banned list. Compile
  failure would reject warmUp loudly behind the loading screen.
- Uniform drift in later slices: a placement uniform added to beauty
  and missed on prepass splits colour surface from depth surface.
  Symptom reads as halo plus ghost. Defence: one sync() block pushes
  all three materials. Keep that shape in Step 8.
- Warm-up gap: closed. Owner whenReady plus depthPass.warmUp plus
  visible mesh through three frames. Crystal 156 ms hitch precedent.
- Stock materials: zero present. ShaderMaterial WGSL only.
- Double registration: one registerCaster call, one main.js line.
  DepthPass warmUp pairs materials[i] with renderList[i], so a second
  registration would also skew warm-up pairing. Register once, always.
- Cost: one extra full-res draw of the worm tube, fragment near free.
  Wake already pays this shape. Acceptable.
- Parked worm limit: spine holds still until Step 8, so the gate
  proves static depth, overlap, focus, mask, and shafts. Moving-worm
  TAA proof waits for Step 8 motion. Name that limit at the gate.

## Revert point

Fast disable, one line: set WORM_PREPASS false in src/worm/worm.js
line 17. registerPrepass returns early, prepassMat stays null, sync
and warmUp skip it through their guards. Beauty and shadow keep
running. Game returns to exact 7b behaviour.
Full revert: revert the 7c commit. Files touched: wormPrepass vertex
shader, registry two lines, worm.js registerPrepass plus sync plus
warmUp entries, main.js one line. depthPass and post chain carry zero
7c changes, so nothing downstream needs unwinding.
Last green before 7c: Step 7b gate commit, hash to fill in PROGRESS.md
at land time. Steps 4a, 5, 6 gate passed Dec 20 19:19 to 19:22 HKT
stands as the wider safety floor.

## Top recommendation

Gate 7c exactly as it sits in the tree, zero code diff, with the
eight-shot list above. Audit says the slice already matches the
original mechanism contract on every line that matters.
