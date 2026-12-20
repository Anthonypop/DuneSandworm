# R8-047 Step 7c worm prepass

Role: employee 47, topic 7c-worm-prepass. Note only. Zero source edits.
State read Dec 20: 7c code already sits in the tree. PROGRESS.md ends at
7b pushing, gate pending. This note audits the landed 7c shape against
the original casters and names one small hardening diff before the gate.

## Teach-back: original mechanism

- src/render/depthPass.js owns one target, scenePrepass. Full size,
  RGBA16F, nearest sampling, clamp wrap, own depth buffer, refresh each
  frame, clear colour (9000, 0, 0, 1). DEPTH_FAR is 9000.
- Channel r holds linear view depth in metres. Channel g holds specular
  mask, 0 matte and 1 mirror ice. Channels b and a stay spare.
- Readers: TAA reprojects through r, DoF takes blur from r, shafts test
  occlusion with r, SSR marches r and early-outs on g.
- Babylon DepthRenderer stays unused. Drawn surfaces come from vertex
  shaders: clipmap indices, bone texture, wake spine, crystal curve.
  Each caster registers the vertex program it truly draws with.
- registerCaster(mesh, material) pushes mesh to renderList, binds the
  material with setMaterialForRendering, pushes material to materials.
  warmUp() pairs materials[i] with renderList[i]. One call per pair.
- Shared fragment src/shaders/prepass.fragment.wgsl writes
  vec4f(vViewZ, vMask, 0.0, 1.0). vViewZ equals clip.w.
- charPrepass.vertex.wgsl is the template: same include as beauty,
  skinPoint placement, clip.w to vViewZ, vMask 0.0, position clip.
- wakePrepass adds an own fragment stage because beauty discards eroded
  texels. crystalPrepass writes vMask 1.0, the sole mirror writer.
- main.js order gives scheduling: shadows, DepthPass, terrain, figure,
  wake, spells, then PostChain reads depthPass.rtt as depthTex.
  post.update freezes one jittered projection for prepass and beauty.

## Landed 7c audit, file by file

- src/shaders/wormPrepass.vertex.wgsl mirrors charPrepass. It includes
  snowWorm, calls wormSkinPoint(wormTex, wormCount, wormData.x,
  position), writes vViewZ clip.w and vMask 0.0. Correct mask: hide is
  matte, SSR stays off it.
- src/shaders/lib/worm.wgsl holds wormSkinPoint for beauty, wormDepth
  and wormPrepass. One placement function, three callers. Placement
  drift has zero room to start.
- worm.fragment.wgsl has zero discard lines, read in full. Shared
  prepass fragment is the right call. Wake-style own fragment would
  add code with zero texels to discard.
- src/worm/worm.js registerPrepass: ShaderMaterial wormPrepass,
  vertex wormPrepass, fragment prepass, attributes position, normal,
  wormData, uniforms viewProjection, wormCount, wormTime, samplers
  wormTex, WGSL language, backFaceCulling false, setTexture once,
  depth.registerCaster(this.mesh, mat). Lists match WGSL declarations.
- sync() pushes wormCount 96 and wormTime _time to beauty, depth mats
  and prepassMat in one function, same frame, same values. Wake rule
  held: dynamic placement uniforms reach every placement pipeline.
- warmUp() seeds spine, uploads, syncs, awaits beauty, depth mats and
  prepassMat with whenReady label worm prepass and mesh argument.
  depthPass.warmUp() in main.js covers it a second time. House pattern.
- src/main.js: worm.registerPrepass(depthPass) sits before
  spells.registerPrepass and before new PostChain. await worm.warmUp()
  sits before await depthPass.warmUp(). Mesh stays visible through the
  three warm-up scene.render() frames, so real triangles bind the
  pipeline. Crystal 156 ms first-cast hitch stays avoided.
- registry.js carries wormPrepassVert import, wormPrepassVertexShader
  entry and snowWorm include. Names match worm.js strings exactly.
- Zero changes landed in depthPass.js, postChain.js or post shaders.
  Slice stayed inside its fence.

## Spine NaN guard: present layers and the one gap

CPU layer in src/worm/worm.js, already strong:

1. update(dt): non-finite dt or dt at or under 0 skips integration,
   still calls sync(). simDt clamps to 0.0001 through 0.1. _time only
   grows by finite steps.
2. seedSpine(): facing, position x, position z and terrain height each
   get Number.isFinite checks with finite fallbacks.
3. _scanFinite() walks all 1536 spine floats. _upload() reseeds once
   on a bad value, then hides the mesh and warns once if still bad.
   Hidden mesh leaves beauty and prepass together.
4. Teleport guard reseeds past 400 m head distance.
5. Controller reads get finite checks before any history write.

GPU layer in lib/worm.wgsl, partial:

- denom uses max(wormCount - 1.0, 1.0). Column clamps to 0 through 95.
  scale clamps to 0.05 through 2.0. zLocal clamps to -6.0 through 0.5.
- wormSafeAxis returns fallback under length 1e-7, divides by
  max(l, 1e-8).
- Gap: NaN fails every less-than test. length NaN gives l under 1e-7
  false, so the axis path returns NaN over max(NaN, 1e-8). clamp and
  mix pass NaN through. centre from a NaN spine row stays NaN. clip.w
  NaN writes NaN depth, TAA ray maths goes NaN around that pixel.
- CPU scan should catch bad spine data before upload. GPU guard is
  the second wall for texture corruption, future spine writers in
  Step 8 riding, and any uniform path that skips CPU checks. SNOWFLOW
  root cause 1 sets the standard: guard every division input.

## Exact smallest next diff

One file: src/shaders/lib/worm.wgsl. Zero JS, zero registry, zero
main.js, zero depthPass changes. Beauty, shadow and prepass gain the
guard in the same edit because all three share the include.

Add two helpers after wormStation:

```wgsl
fn wormFinite1(x: f32, fallback: f32) -> f32 {
    return select(fallback, x, x == x && abs(x) < 1e7);
}
fn wormFinite3(v: vec3f, fallback: vec3f) -> vec3f {
    return vec3f(wormFinite1(v.x, fallback.x),
                 wormFinite1(v.y, fallback.y),
                 wormFinite1(v.z, fallback.z));
}
```

wormSafeAxis, replace the length test so NaN takes fallback:

```wgsl
fn wormSafeAxis(v: vec3f, fallback: vec3f) -> vec3f {
    let s = wormFinite3(v, fallback);
    let l = length(s);
    if (!(l >= 1e-7)) { return fallback; }
    return s / max(l, 1e-8);
}
```

wormSkinPoint, sanitise inputs at entry:

```wgsl
    let safeT = wormFinite1(clamp(spineT, 0.0, 1.0), 0.0);
    let safeCount = wormFinite1(wormCount, 96.0);
    let safeLocal = wormFinite3(localPos, vec3f(0.0));
    let denom = max(safeCount - 1.0, 1.0);
    let fcol = safeT * denom;
```

Then swap centre, scale and return lines:

```wgsl
    let centre = wormFinite3(mix(s0[0].xyz, s1[0].xyz, t), vec3f(0.0));
    let rawScale = mix(s0[1].w, s1[1].w, t);
    let scale = wormFinite1(clamp(rawScale, 0.05, 2.0), 1.0);
    let zLocal = clamp(safeLocal.z, -6.0, 0.5);
    return centre + right * safeLocal.x * scale
                  + up * safeLocal.y * scale
                  + fwd * zLocal * step(safeT, 0.12);
```

wormSkinNormal, same entry guard, values 96.0 and 0.0:

```wgsl
    let safeT = wormFinite1(clamp(spineT, 0.0, 1.0), 0.0);
    let safeCount = wormFinite1(wormCount, 96.0);
    let denom = max(safeCount - 1.0, 1.0);
    let col = i32(safeT * denom + 0.5);
```

Name check against banned WGSL words: wormFinite1, wormFinite3,
safeT, safeCount, safeLocal, rawScale all clear patch, filter, pass,
sample, type, match, move, final, common. select and step are WGSL
builtins, safe as calls.

Keep wormTime and normal declarations in wormPrepass as landed.
Placement ignores both today, depth shader carries the same pair, and
removal churns three shaders plus two JS lists for zero gate value.
Step 8 undulation will likely consume wormTime in wormSkinPoint; sync
already feeds it to all three materials.

## Gate screenshot needed

Anthony Chrome, player POV, default settings, TAA, DoF, SSR, shafts on.
Parked worm head sits 20 m ahead and 7 m to the side of spawn.

1. Boot frame: loading completes, title shows, click plus W moves,
   worm body and mouth visible beside spawn, zero black scene, zero
   console WGSL errors, zero never-ready label.
2. Still frame, camera held two seconds: ring edges crisp, zero crawl,
   zero sand smear on hide, trench and track clean at worm base.
3. Slow pan across worm: silhouette glued to body, zero halo fringe,
   zero double edge at head and mouth rim.
4. Overlap frames: character in front of worm, then worm between
   camera and character. Occlusion order clean both ways, zero colour
   smear across the boundary.
5. Sun-side frame: shafts break at worm silhouette, zero beam through
   body. Hide shows zero mirror sheen with SSR on. Cast Spice Shards
   once, crystals still reflect, mask channel proof.
6. Far frame: walk 130 m plus from worm, look back. Worm softens with
   far ridges at matching rate, character sharp. Razor worm here
   means depth missing or stale.
7. Resize once, frame recovers, worm edge stays aligned.

## Risks

- Compile risk sits in new WGSL only. select argument order is
  false value, true value, condition. A swap compiles clean and
  inverts every guard, so gate frame 1 must show the worm at spawn
  shape; a collapsed tube at origin means the swap happened.
- abs(x) under 1e7 also rejects huge finite spine values. Parked worm
  coordinates sit far under that bound. Riding keeps the same bound
  safe across the play area.
- Warm-up with hidden mesh: _upload hides mesh if spine stays bad
  after reseed, then whenReady runs with hidden mesh and pipeline may
  stay cold. That state already fails gate frame 1, so diagnosis
  starts at spine seeding, warm-up second.
- Double registration would draw worm twice into the target. main.js
  carries one registerPrepass line today. Keep it at one.
- Cost: one extra full-res draw of the worm tube, fragment near zero.
  Wake pays the same shape. Frame rate check rides gate frame 3.

## Revert point

Fast disable, one line in src/worm/worm.js: WORM_PREPASS true to
false. registerPrepass returns early, prepassMat stays null, sync and
warmUp skip it, beauty and shadow keep running. Game returns to 7b
behaviour with shader and registry lines dormant.
Full revert: revert the 7c commit whole. 7a commit is 62bbbad per
PROGRESS.md; 7b hash still needs its PROGRESS line. Guard diff above
reverts alone as its own commit, lib/worm.wgsl only.

## Top recommendation

Land the one-file GPU finite guard in lib/worm.wgsl, then run the
seven-frame gate. 7c structure already matches the original casters;
the guard closes the last NaN path before Step 8 writes spine history
every frame.
