# R8-041 Step 7c worm prepass

Employee 41, topic 7c-worm-prepass. Read only. Zero source edits by me.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-051 and r7-055 7c notes,
src/render/depthPass.js full, src/worm/worm.js full,
src/worm/wormGeometry.js full, src/shaders/lib/worm.wgsl,
worm.vertex.wgsl, wormDepth.vertex.wgsl, wormPrepass.vertex.wgsl,
prepass.fragment.wgsl, crystalPrepass.vertex.wgsl, registry worm lines,
main.js construction plus warm-up plus loop lines.

## Headline

7c is already wired end to end in the tree. The whole step is one flag
line in src/worm/worm.js line 17: WORM_PREPASS. It read false when I
started reading and true minutes later, so the CEO flip landed live
during this note. Verify that line is the sole 7c change before commit.
Ship 7c only after the 7b shadow gate passes, per PROGRESS.md order.

## Teach-back: original prepass mechanism

- depthPass.js owns one RenderTargetTexture, scenePrepass, full render
  size, RGBA16F, nearest sampling, clamp wrap, depth buffer on, clear
  colour (9000, 0, 0, 1). DEPTH_FAR 9000 sits past the far plane, so
  sky reads as background to every consumer.
- Channel r holds linear view depth in metres, the clip-space w.
  Channel g holds specular mask, 0 matte and 1 mirror ice. Channels
  b and a stay spare.
- Babylon DepthRenderer stays unused. Drawn geometry here comes from
  shaders: clipmap grid, bone texture, wake spine, crystal curve. Each
  caster registers the vertex program it truly draws with.
- registerCaster(mesh, material) pushes mesh to renderList, binds the
  material through setMaterialForRendering, pushes material to
  materials. warmUp pairs materials[i] with renderList[i], so one
  registration per pair and zero removals keeps the pairing true.
- Shared prepass.fragment.wgsl writes vec4f(vViewZ, vMask, 0.0, 1.0).
  Crystal prepass is the sole mask 1.0 writer. Wake carries a private
  fragment stage for erosion discard. Worm beauty fragment has zero
  discard calls, checked by grep, so the shared fragment fits exactly.
- Consumers: TAA reprojects through depth, DoF takes circle of
  confusion from depth, shafts test occlusion, SSR reads mask first.
  Missing worm depth gives worm pixels sand depth, and the visible
  result is TAA smear at the silhouette plus wrong DoF blur.
- viewProjection comes from Babylon camera binding. post.update
  freezes one jittered projection, so prepass and beauty align to the
  subpixel. Manual setMatrix on viewProjection stays banned.

## Teach-back: worm placement as built in 7a and 7b

- Spine texture is 96 by 4 float. Row 0 centre xyz plus arc. Row 1
  right xyz plus radius scale. Row 2 up xyz plus mouth value. Row 3
  reserved zeros. STATIONS 96 in worm.js, WORM_LENGTH 63 in
  wormGeometry.js.
- lib/worm.wgsl snowWorm include holds wormSkinPoint and
  wormSkinNormal. Beauty, shadow depth, and prepass vertex shaders all
  call wormSkinPoint with wormData.x as spineT and position as local
  offset. One include, one function, three callers. Placement drift
  has zero room to start.
- wormPrepass.vertex.wgsl already exists, 606 bytes. Attributes
  position, normal, wormData. Uniforms viewProjection, wormCount,
  wormTime. Sampler wormTex plus wormTexSampler. It writes vViewZ as
  clip.w, vMask as 0.0, position as clip. This mirrors
  crystalPrepass.vertex.wgsl shape with worm placement swapped in.
- registry.js already imports wormPrepassVert at line 72 and publishes
  wormPrepassVertexShader at line 141. snowWorm include sits at
  line 90.
- worm.js registerPrepass at lines 80 to 92 already builds the
  ShaderMaterial with vertex wormPrepass, fragment prepass, exact
  attribute, uniform, sampler lists, backFaceCulling false, wormTex
  bound, then depth.registerCaster. The flag check at line 81 is the
  sole gate.
- main.js line 155 constructs the worm, line 156 calls
  worm.registerPrepass(depthPass), before PostChain construction.
  Line 184 awaits worm.warmUp before depthPass.warmUp. Line 259 runs
  worm.update before scene.render. Order matches the r7-055 audit
  table exactly.
- sync() line 187 already pushes wormCount 96 and wormTime to
  prepassMat beside the depth materials, same frame, same values.
  warmUp line 195 already awaits whenReady on prepassMat with label
  worm prepass, after seedSpine, upload, and sync. DepthPass.warmUp
  covers it a second time. Double coverage matches house pattern.

## Exact smallest next diff

One line, src/worm/worm.js line 17:

    export const WORM_PREPASS = true; // Step 7c

That is the full diff. Zero new files. Zero registry lines. Zero
main.js lines. Zero depthPass.js, postChain.js, or post shader lines.
Any wider 7c diff has left its slice and needs its own justification.

Precondition: 7b shadow screenshot gate passed first. PROGRESS.md
records 7a commit 62bbbad pushed with gate pending and 7b pushing with
gate pending, so CEO confirms both gates green before this flip ships
as its own commit and push.

## Spine NaN guard design, as built plus audit

CPU side, the real guard:

- update(dt): non-finite dt or dt at or under 0 skips integration and
  still syncs. simDt clamps to 0.0001 to 0.1 before _time advances.
  dt 0 division, the black scene root cause in SNOWFLOW_NOTES, has
  zero path in.
- Controller reads get finite checks on position, facing, and speed
  before any history write. Teleport past 400 m reseeds the spine.
- seedSpine guards facing, position, and terrain height with finite
  fallbacks. Radius and arc come from fixed constants.
- _scanFinite walks all 1536 texData floats. _upload reseeds once on
  a bad value, rescans, and on a second bad value hides the mesh and
  warns once. Hidden mesh leaves beauty, shadow, and prepass together,
  so a poisoned spine can never write NaN depth.
- Mesh starts invisible. warmUp seeds, uploads, syncs, then awaits
  readiness, so the zero-filled initial texture never rasterises.

GPU side, the second layer:

- wormSafeAxis returns a fixed fallback axis under length 1e-7 and
  divides by max(l, 1e-8) otherwise.
- Denominator max(wormCount minus 1.0, 1.0). spineT clamps 0 to 1.
  Station column clamps 0 to 95. Radius scale clamps 0.05 to 2.0.
  Local z clamps minus 6.0 to 0.5.

Audit finding, stated plainly: GPU guards handle zero and tiny values.
NaN input still flows through mix, clamp, and length, since NaN
comparisons return false. The CPU scan is therefore load-bearing and
must stay in front of every upload. Current code satisfies this:
_upload is the sole dataTex.update caller. Keep that rule for Step 8
riding spine writes. Every future spine writer goes through _upload
or an equal finite scan before upload.

One watch item: wormTime and normal are declared in the prepass
shader and listed in JS, while the shader body reads neither. Beauty
and depth shaders carry the same pattern, and 7b already exercises it,
so parity wins. Removing them belongs to a later cleanup slice with
its own gate.

## Gate screenshot needed

Anthony Chrome, player POV, live link, default settings with TAA, DoF,
SSR, and shafts on. Parked worm sits beside spawn, head 20 m ahead and
7 m to the side per seedSpine.

1. Boot frame: loading completes, title, sand, character, worm all
   present, zero black scene, zero console WGSL errors. This proves
   warmUp compiled the prepass pipeline behind the boot screen.
2. Hold still two seconds framing worm plus character, then slow pan
   across the body. Pass: silhouette crisp, zero crawling edge, zero
   sand-coloured smear trailing the hide.
3. Worm between camera and character in one frame, character between
   camera and worm in the next. Pass: occlusion clean both ways, zero
   halo fringe at overlap edges.
4. Near worm sharp like the character. Hide shows zero mirror sheen
   with SSR on, proving vMask 0.0. Cast Spice Shards once: crystals
   still reflect, proving the mask channel stayed intact.
5. Sun-side frame: shafts break around the body where it crosses the
   light path.
6. Compare against the 7b gate frame at the same pose. Beauty pixels
   hold still. Only TAA edge stability and DoF behaviour may change.

Fail signs: sharp foreground worm against blurred sand, smear behind
the head during pan, mirror sheen on hide, boot hang at compiling
pipelines. Any one fails the gate.

## Risks

- Shipping before 7b gate green mixes two slices in one frame and
  breaks fault isolation. Hold the flip until 7b passes.
- Double registration: main.js line 156 is the sole registerPrepass
  call for the worm, checked by grep. Keep it sole. A second call
  draws the worm twice into the target and skews warmUp pairing.
- Reserved WGSL words: wormPrepass, wormSkinPoint, wormTex,
  wormCount, wormTime, vViewZ, vMask all clear the banned list in
  SNOWFLOW_NOTES.
- Cost: one extra draw of the worm lattice, roughly 180 by 28 body
  segments plus mouth and teeth, into a half-float target. Wake
  already pays this shape every frame.
- Half-float depth at range gives roughly 0.05 percent error.
  Consumers work in distance fractions. Zero action.

## Revert point

Flip WORM_PREPASS back to false, or git revert the 7c commit. Either
restores the exact 7b state: registerPrepass returns early, prepassMat
stays null, sync and warmUp skip it, beauty and shadow keep working.
DepthPass has zero unregister API, so revert beats runtime edits.
