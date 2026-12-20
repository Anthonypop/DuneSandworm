# R8-044 Step 7c: worm depth prepass

## State found

Local tree already holds the full 7c slice. `WORM_PREPASS = true` sits at
`src/worm/worm.js:17`. `registerPrepass(depth)` sits at lines 83 to 95.
`src/shaders/wormPrepass.vertex.wgsl` exists. Registry entries sit in
`src/shaders/registry.js`. `main.js` calls `worm.registerPrepass(depthPass)`.
`worm.warmUp()` awaits the prepass material, then `depthPass.warmUp()` awaits
it again. Original casters share that double warm-up shape, so keep it.

Gate order still holds: 7a beauty gate first, 7b shadow gate second, 7c gate
third. One commit per slice. One screenshot gate per slice.

## Teach-back: original mechanism

`src/render/depthPass.js` owns one custom render target, `scenePrepass`.
Format is RGBA16F at full render size, nearest sampling, clamp wrap, depth
buffer on. Clear colour is `(9000, 0, 0, 1)`. Channel r holds linear view
depth in metres. Channel g holds the specular mask. Channels b and a stay
spare. `DEPTH_FAR = 9000` makes sky pixels read as empty to every consumer.

Babylon `DepthRenderer` stays out. Drawn geometry comes from shaders here:
clipmap grid, texture skinned body, spine swept wake, growth curve crystals.
Each caster registers the vertex program it truly draws with.
`registerCaster(mesh, material)` pushes the mesh into `rtt.renderList`,
binds the material with `setMaterialForRendering`, and stores the material
for warm-up. Target depth buffer resolves overlap per pixel, so render list
order carries no correctness weight.

Original casters follow one recipe. Terrain, body, cloth and crystals pair a
custom vertex shader with the shared `prepass` fragment shader. Wake pairs
its vertex shader with its own fragment shader because its fragment stage
discards eroded texels. Every prepass vertex shader calls the same placement
function as its beauty pass: `skinPoint` for the body, `wakePoint` for the
wake, `crystalPoint` for crystals. Each one writes `vViewZ = clip.w` and
`vMask`, then `position = clip`. Clip w equals view space z under perspective
projection, so depth stays exact with one interpolant. Mask values: body 0,
cloth 0, terrain 0, crystal 1. Crystal mask 1 feeds the reflection pass.
Matte surfaces write 0.

Consumers read the target through `depthTex` in `src/post/postChain.js`.
TAA reprojects colour through depth. Light shafts test occlusion along it.
Depth of field takes circle of confusion from it. SSR marches it and early
outs where mask equals 0. `postCommon.wgsl` mirrors the clear value as
`POST_FAR = 9000.0`, with `isBackground(z)` testing `z > POST_FAR * 0.5`.

Worm slice follows the recipe exactly. `wormPrepass.vertex.wgsl` includes
`snowWorm`, calls `wormSkinPoint` with `wormData.x` and `position`, the same
call beauty and shadow depth make. It writes `vViewZ = clip.w`, `vMask = 0.0`,
`position = clip`. Mask 0 is right: hide is matte, SSR stays on ice and glaze.
Material lists attributes `position`, `normal`, `wormData`, uniforms
`viewProjection`, `wormCount`, `wormTime`, sampler `wormTex`.
`backFaceCulling = false` matches beauty, so mouth interior writes depth too.
`sync()` sets `wormCount = 96` and `wormTime` on the prepass material every
frame, same values beauty and depth receive. Zero changes land in
`depthPass.js` or `postChain.js`. That is the whole design. Keep it.

## Exact smallest next diff

One file: `src/shaders/lib/worm.wgsl`. Harden the shared spine placement so
beauty, shadow depth and prepass gain the same guard in one edit and keep
matching silhouettes. Three small changes, exact values:

1. Line 15, axis guard. Current test `if (l < 1e-7)` passes NaN through,
   since every NaN comparison reads false. Replace with:

   ```wgsl
   if (!(l >= 1e-7)) { return fallback; }
   ```

   This one test catches zero, tiny and NaN lengths. Keep
   `return v / max(l, 1e-8);` as the second line of defence.

2. Lines 20 to 21, spine parameter guard. Add before `denom`:

   ```wgsl
   let spineSafe = select(0.0, spineT, spineT == spineT);
   let countSafe = select(96.0, wormCount, wormCount == wormCount);
   ```

   Then use `countSafe` in `denom` and `spineSafe` in the `fcol` clamp and
   the `step(spineT, 0.12)` term on line 34. CPU already sends constant 96,
   so this guards a future caller only.

3. Lines 27 and 31, centre and scale guards:

   ```wgsl
   let centreRaw = mix(s0[0].xyz, s1[0].xyz, t);
   let centre = select(vec3f(0.0, -1000.0, 0.0), centreRaw,
       all(centreRaw == centreRaw));
   let scaleRaw = mix(s0[1].w, s1[1].w, t);
   let scale = clamp(select(1.0, scaleRaw, scaleRaw == scaleRaw), 0.05, 2.0);
   ```

   A poisoned station parks that vertex 1000 m under the sand in all three
   passes at once. Depth, shadow and colour agree. The worm segment hides
   instead of smearing NaN across the frame.

No other file changes. No new identifiers outside `spineSafe`, `countSafe`,
`centreRaw`, `scaleRaw`. All four names clear the reserved word list.

## NaN guards, full stack

CPU side already carries the main guard. `update(dt, cameraPos)` skips
integration on non-finite or non-positive dt and still calls `sync()`.
`simDt` clamps to 0.0001 to 0.1. Controller reads pass a finite check on
position, facing and speed before any history write. Teleport past 400 m
reseeds the spine. `seedSpine()` falls back to facing `(0, 1)` and position
`(0, 0)` on bad reads, and falls back on non-finite terrain height.
`_scanFinite()` walks all 1536 texture floats before upload. A bad value
triggers one reseed and rescan. A second bad scan hides the mesh, warns once,
and skips upload. Texture holds the last good spine.

GPU side gains the diff above as the last line. CPU scan keeps NaN out of
the texture. GPU guard covers a bad uniform or a future spine writer that
skips the scan. Both layers stay cheap: one 1536 float scan per upload, a
few compares per vertex.

One watch item: `_upload()` failure sets `mesh.isVisible = false`. Confirm
at the gate that the prepass target also skips the hidden mesh. Original
casters rely on the same flag, wake `setEnabled` included, so expect parity.

## Gate screenshot needed

Anthony Chrome, live link, after 7b gate passes. Four frames:

1. Spawn view, worm parked beside spawn, hold still two seconds. Silhouette
   crisp, zero crawling edge, zero sand smear on the hide.
2. Slow pan across the worm. TAA holds the edge, zero ghost trail.
3. Character between camera and worm, then worm between camera and
   character. Clean occlusion both ways, zero halo fringe.
4. Sun side frame with the trench crossing the worm base. Shafts break
   around the body, trench wall occludes the base, hide shows zero mirror
   reflection, near worm sharp at character focus.

Pass also needs: boot bar done, zero console errors, zero black scene,
sand and character unchanged from the 7b gate frame.

## Risks

- Compile risk stays low. Shader mirrors `charPrepass` line for line in
  shape, and warm-up gates it behind the loading screen.
- Silhouette drift risk stays near zero while all three passes share
  `wormSkinPoint`. Any future beauty only displacement breaks depth match,
  so add displacement inside the shared function only.
- Cost: one extra full body draw into a half float target per frame, 96
  station texture reads per vertex pair. Small beside terrain and post.
- Double warm-up costs load time only. Original casters pay the same.
- Mask 0 keeps SSR off the hide. A wet sheen later needs a mask change plus
  a fresh gate, as its own slice.

## Revert point

First aid: set `WORM_PREPASS = false` at `src/worm/worm.js:17`. One line,
prepass registration stops, beauty and shadow keep running.
Full revert: revert the 7c commit back to the 7b gate passed commit.
`depthPass.js` and `postChain.js` carry zero 7c changes, so revert restores
the 7b state exactly. The `lib/worm.wgsl` guard diff reverts on its own if
the gate frame regresses, since it touches one shared file.

## Top recommendation

Ship 7c as written, with the one file `lib/worm.wgsl` NaN hardening folded
in, then run the four frame gate after 7b passes.
