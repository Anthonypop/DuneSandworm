# R8-045 Step 7c: worm depth prepass

Role: employee 45, topic 7c-worm-prepass. Read only. No source files edited.
State read Dec 20 19:25 HKT: 7a beauty commit 62bbbad pushed, 7b shadow
pushing, 7c code already prepared in the working tree (wormPrepass shader,
registerPrepass in worm.js, main.js line, registry entry). This note audits
that prepared diff against the original Snow Flow prepass and names the
smallest hardening diff to fold in before the 7c commit.

## Teach-back: original mechanism

- Owner: src/render/depthPass.js. One RGBA16F target, full render size,
  nearest sampling, clear depth DEPTH_FAR 9000. Channel r holds linear view
  depth in metres, channel g holds the specular mask, ba spare.
- Why custom: no scene mesh has CPU geometry matching its drawn shape.
  Terrain is a clipmap grid, character skins from a texture, wake evaluates
  a spine lattice, crystals grow from a curve. Each caster registers the
  vertex program it truly draws with.
- registerCaster(mesh, material) pushes mesh to the render list, binds the
  material for that mesh, and stores the material for warm-up. Target depth
  buffer resolves overlap per pixel, so list order carries no weight.
- Shared fragment src/shaders/prepass.fragment.wgsl writes
  vec4f(vViewZ, vMask, 0.0, 1.0). Every solid caster shares it. Wake alone
  keeps a private fragment stage, since erosion discards texels there.
- Caster pattern, from charPrepass and crystalPrepass vertex shaders:
  same placement function as beauty, clip equals viewProjection times world,
  vViewZ equals clip.w, vMask 0.0 matte or 1.0 mirror ice, position clip.
  Crystal is the sole vMask 1.0 writer. Worm is matte, so vMask 0.0.
- Consumers in postChain.js read the target as depthTex: TAA reprojection,
  sun shaft occlusion, DoF circle of confusion, SSR marching. Sky pixels
  clear to 9000, and postCommon isBackground tests z over 4500. A surface
  missing from the prepass reads as sky to all four consumers.
- Scheduling: main.js creates DepthPass after shadow cascades, casters
  register during setup, depthPass.warmUp() compiles every pipeline behind
  the loading screen. Babylon binds the jittered viewProjection during the
  target render, so depth and colour agree to the subpixel.

## Audit of prepared 7c diff

- Placement parity exact. Beauty worm.vertex.wgsl line 21, shadow
  wormDepth.vertex.wgsl line 12, prepass wormPrepass.vertex.wgsl line 14
  all call wormSkinPoint with identical arguments. One shared lib function,
  snowWorm in src/shaders/lib/worm.wgsl. Silhouettes agree by construction.
- wormPrepass.vertex.wgsl follows the caster pattern line for line:
  vViewZ clip.w, vMask 0.0, position clip, shared prepass fragment.
- worm.js registerPrepass mirrors character.js registerPrepass: ShaderMaterial
  WGSL, backFaceCulling false, texture bound, depth.registerCaster call.
  Back faces off matches beauty, so mouth interior and teeth write depth
  exactly where they draw.
- main.js registers worm after wake and before spells, well before
  depthPass.warmUp(). worm.warmUp() also awaits whenReady on prepassMat.
  Double warm-up matches the character pattern and costs nothing.
- Registry holds wormPrepassVertexShader plus the snowWorm include.
  depthPass.js and postChain.js stay untouched. Correct scope.
- Two soft spots. One: registerPrepass sets no wormCount or wormTime at
  creation. Wake presets wakeCols and wakeRows at creation and syncs the
  rest. Worm relies on sync() running before first render. warmUp syncs
  first today, so the gap stays latent. Two: wormTime is declared, listed,
  and synced, yet lib/worm.wgsl ignores it. Harmless now. When undulation
  lands in the lib, all three passes must gain the time argument together.

## Spine NaN guard design

CPU guard already in worm.js, keep as primary line:

- update() rejects non-finite or non-positive dt, syncs, and skips stepping.
  simDt clamps to 0.0001..0.1, so _time stays finite forever.
- Controller reads validate before any history write: position xyz, facing,
  speed all finite, else the old spine freezes in place.
- seedSpine falls back per value: facing default forward, position default
  origin, terrain height default controller y, then 0.
- _scanFinite walks all 1536 spine floats before upload. One bad value
  triggers a full reseed and rescan. Still bad hides the mesh and warns
  once. Hidden mesh leaves beauty, shadow, and prepass together, so the
  three passes stay consistent in failure.
- Teleport guard reseeds past 400 m head distance.

Gaps found, with the smallest fix for each:

1. Recovery path missing. _upload runs only on seed or teleport. Once the
   guard hides the mesh, nothing retries, so the worm stays hidden until a
   400 m teleport. Fix in worm.js update(), before this.sync():
   `if (this._seeded && !this.mesh.isVisible) this._upload();`
   Cost is one 1536-float scan per frame, only while hidden.
2. Creation-time uniforms missing. Fix in registerPrepass, after setTexture:
   `mat.setFloat("wormCount", STATIONS); mat.setFloat("wormTime", 0);`
   Mirrors the wake preset pattern.
3. GPU second line missing. wormSafeAxis divides by length; a NaN axis
   gives length NaN, both comparisons read false, NaN flows through.
   clamp on NaN stays implementation defined in WGSL. CPU scan should
   catch every bad spine value before upload, so this line covers driver
   and texture faults only. One guard point in lib/worm.wgsl covers beauty,
   shadow, and prepass together, keeping silhouettes consistent:
   after wormSafeAxis add
   `fn wormFinite(v: vec3f) -> bool { return all(v == v) && all(abs(v) < vec3f(100000.0)); }`
   In wormSkinPoint, first line:
   `if (!(wormCount > 1.0) || spineT != spineT) { return vec3f(0.0, -10000.0, 0.0); }`
   Final lines become:
   `let p = centre + right * localPos.x * scale + up * localPos.y * scale + fwd * zLocal * step(spineT, 0.12);`
   `if (!wormFinite(p)) { return vec3f(0.0, -10000.0, 0.0); }`
   `return p;`
   Every vertex collapses to one point far under the terrain. Triangles
   degenerate, depth writes nothing, TAA history stays clean. A NaN depth
   varying could otherwise poison the half-float target and every consumer
   reading it. New identifiers wormFinite and p clear the reserved word list.

## Exact smallest next diff

Ship prepared 7c as its own commit after the 7b gate passes, with three
hardening edits folded in: worm.js recovery line, worm.js uniform preset
lines, lib/worm.wgsl finite guard (one helper, one early return, final
return split). Zero changes to depthPass.js, postChain.js, registry,
main.js beyond the prepared registration line. Build before push and watch
for WGSL compile errors on the new helper.

## Gate screenshot needed

Player POV in Anthony Chrome, live link, worm parked beside spawn:

1. Boot completes, scene renders, character and trench match the 7b picture.
2. Three frames about a second apart while panning across the worm: edges
   crisp, zero ghost trail, zero double edge on the head, zero halo ring
   where body meets sand or sky.
3. Sun shaft check: light stops at the body, zero beam through silhouette.
4. Close pass then far pass past roughly 130 m: far worm softens with the
   ridges at the same rate, character stays sharp, zero pasted-decal look.
5. Carve past the worm once: trench and track read right where they cross
   behind the body, frame feel matches the 7b gate.

## Risks

- Lib guard touches beauty and shadow too. Blast radius stays one function,
  and the gate shots cover all three passes in one picture. Accept.
- Unused normal attribute and wormTime uniform in the prepass shader may
  draw compiler warnings. Wake and character precedents suggest silence.
  Build output decides.
- Double warm-up whenReady on prepassMat duplicates the character pattern.
  Keep.
- Static parked spine means TAA proof rests on camera motion alone. Pan
  shots carry the gate. Moving spine arrives with riding, Step 8.

## Revert point

7c commit on top of the 7b gate-green commit. Fast disable: set
WORM_PREPASS false in src/worm/worm.js, rebuild, worm leaves the depth map
while beauty and shadow keep running. Full revert: revert the 7c commit,
removing shader, registry lines, registerPrepass, main.js line, and the
three hardening edits in one move. depthPass.js and postChain.js never
changed, so nothing downstream needs unwinding.

Top recommendation: ship prepared 7c after the 7b gate with the three
hardening edits folded in, GPU finite guard first.
