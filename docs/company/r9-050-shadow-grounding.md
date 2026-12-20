# r9-050 shadow grounding

## Verdict

The shadow and prepass plumbing already follows the surf gate correctly. One `mesh.isVisible` flag removes the worm from the beauty pass, cascade 0, cascade 1 and the depth prepass in the same frame. Keep `WORM_CASCADES = 2`, keep the depth material, keep the prepass caster. The grounding work left is receiver tuning for the low body cap plus one visibility hardening in the early return paths. No render list surgery is needed, and adding any would create a second gate that can drift from the first.

## Evidence

### Visibility toggling covers every pass

- `src/worm/worm.js:39` starts the mesh hidden, `src/worm/worm.js:43` starts `_emerge` at 0, and `src/worm/worm.js:224` reads the surf state from `ch.surfActive`. That chain starts at `src/core/input.js:70` where button 2 sets `input.surf`, and `src/character/controller.js:120` copies it to `surfActive`.
- `src/worm/worm.js:145` sets `mesh.isVisible = this._emerge > 0.015` on every spine upload. `src/worm/worm.js:231` to `src/worm/worm.js:235` hides the mesh once emergence decays past that threshold with the button released.
- `src/main.js:264` runs `worm.update` before `src/main.js:270` runs `scene.render`, so a flag change lands in the same frame it is made.
- Babylon 9.18 checks the flag inside render target rendering. `node_modules/@babylonjs/core/Rendering/objectRenderer.js:714` requires `mesh.isEnabled() && mesh.isVisible` before dispatching a render list mesh. The cascade targets in `src/render/shadows.js:106` and the prepass target in `src/render/depthPass.js:82` both carry explicit render lists, and both go through that same check. Hiding the mesh therefore removes its shadow and its prepass depth together with its colour.
- `src/worm/worm.js:291` to `src/worm/worm.js:301` raises emergence to 1 for pipeline warm up, then restores 0 and hides the mesh. The three warm up frames at `src/main.js:205` to `src/main.js:208` run after that restore, so spawn carries no worm shadow and no worm prepass depth.

### Cascades fit the worm as placed

- `src/render/shadows.js:29` to `src/render/shadows.js:33` sets 3 cascades at 2048 resolution with splits at 26, 95 and 330 metres.
- `src/worm/worm.js:15` casts into 2 cascades. `src/worm/worm.js:151` places the head 13 metres ahead of the rider, and `src/core/camera.js:54` plus `src/core/camera.js:171` put the surfing camera about 8.6 metres behind the rider. Head view distance lands near 21.6 metres, inside cascade 0 and just short of the blend start at 22.88 metres in `src/shaders/lib/shadowLookup.wgsl:126`.
- `src/worm/wormGeometry.js:6` sets body length to 63 metres, so the tail sits roughly 50 metres behind the rider and its ground shadow lands inside cascade 1 range. Cascade 2 texels cover about 32 centimetres per `src/render/shadows.js:144`, and the tail cap height from `src/worm/worm.js:191` to `src/worm/worm.js:193` is 0.04 metres. A third cascade draw buys a smudge.
- `src/render/shadows.js:317` to `src/render/shadows.js:326` gives the light volume a 12 metre margin around the solved height range. `src/terrain/terrain.js:205` to `src/terrain/terrain.js:208` feeds height bounds with 6 metres of headroom over the heightfield maximum. The head cap top at ground plus 1.15 metres from `src/worm/worm.js:191` sits well inside that volume at every sun elevation the settings allow (`src/core/settings.js:123`, 0.5 to 45 degrees, default 13 at `src/core/settings.js:22`).

### Depth material matches the drawn surface

- `src/worm/worm.js:69` to `src/worm/worm.js:81` builds one depth material per cascade with the `wormDepth` vertex shader and the shared `terrainDepth` fragment shader.
- `src/shaders/wormDepth.vertex.wgsl:12`, `src/shaders/wormPrepass.vertex.wgsl:14` and the beauty vertex path all call `wormSkinPoint` from `src/shaders/lib/worm.wgsl:19`. The surface in the shadow map is the surface on screen, which matches the house rule stated in `src/shaders/wakeDepth.vertex.wgsl` and `src/shaders/charDepth.vertex.wgsl`.
- `src/shaders/terrainDepth.fragment.wgsl:10` writes framebuffer depth into the R32F cascade target. `src/render/shadows.js:96` to `src/render/shadows.js:104` creates that target as float red with a depth buffer cleared to the far plane, so unwritten texels occlude nothing and the buried tube portion loses the depth test against terrain cast into the same cascade.
- `src/worm/worm.js:62`, `src/worm/worm.js:77` and `src/worm/worm.js:90` disable back face culling in beauty, depth and prepass. The closed tube writes its nearest surface from either side, and the mouth funnel from `src/worm/wormGeometry.js:55` keeps its interior shadow.
- `src/worm/worm.js:282` to `src/worm/worm.js:283` push `wormCount` and `wormTime` to depth and prepass materials on every sync, so a hidden frame still leaves uniforms current for the next press.

### Where grounding can still read as floating

- The visible body cap is low. `src/worm/worm.js:191` to `src/worm/worm.js:193` puts the top 1.15 metres over sand at the head, 0.22 metres at arc 13, and 0.04 metres at arc 43 and beyond. Contact shadow carries most of the grounding signal for the body section.
- Terrain receives with `shadowSoftness` 1.8 and `shadowBias` 0.022 at `src/terrain/terrain.js:303` to `src/terrain/terrain.js:306`. The worm and the wake receive at 1.5 and 0.018 (`src/worm/worm.js:274` to `src/worm/worm.js:275`, `src/vfx/surfWake.js:631` to `src/vfx/surfWake.js:632`). The character receives at 1.4 and 0.012 (`src/character/character.js:458` to `src/character/character.js:463`).
- `src/shaders/lib/shadowLookup.wgsl:73` offsets the receiver along its normal by 1.5 texels. Cascade 1 texels cover roughly 10 centimetres, so the offset reaches about 15 centimetres, close to the full 0.22 metre body cap height. Combined with the wider terrain penumbra, the body contact shadow can detach from the cap edge and the worm reads as hovering even while its geometry crosses the sand surface.
- At the default 13 degree sun, shadow offset equals cap height times cotangent 13 degrees, about 4.33. The head shadow lands about 5.0 metres from the cap base and the body shadow about 0.95 metres away. Both offsets are physical. The fix target is shadow attachment at the cap edge, and geometry placement stays with the spine owners.
- Release timing already sinks the shadow with the body. `src/worm/worm.js:194` to `src/worm/worm.js:196` lowers each station by up to radius plus 2.4 metres as emergence falls, and the head cap crosses under the sand near emergence 0.53, about 0.24 seconds after release at the 2.6 decay rate in `src/worm/worm.js:225`. The flag clears later at 0.015, and the extra frames draw a buried tube that terrain occludes in colour, shadow and prepass alike.

## Exact proposed change

One commit, three small edits, values included.

1. `src/terrain/terrain.js` receiver tuning: `shadowSoftness` 1.8 becomes 1.5, `shadowBias` 0.022 becomes 0.014. This matches the worm and wake softness, sits between the character bias 0.012 and the current terrain bias, and tightens the contact band under the 0.22 metre body cap.
2. `src/worm/worm.js` visibility hardening: add a `_setVisible(v)` helper that assigns `this.mesh.isVisible`, route the existing assignments at lines 39, 140, 145, 232, 289 and 300 through it, and call `_setVisible(false)` in the two early returns at lines 217 and 223 whenever `this.controller` is missing or `surfActive` is false. A frozen clock or an invalid controller frame then leaves no stale shadow caster standing.
3. Hold everything else at current values: `WORM_CASCADES = 2` at `src/worm/worm.js:15`, `WORM_SHADOW = true` and `WORM_PREPASS = true` at lines 16 to 17, worm receiver softness 1.5 and bias 0.018 at lines 274 to 275, emergence threshold 0.015, emergence rates 2.0 up and 2.6 down at line 225.

## Top risk

Terrain shadow acne at grazing sun. Lower bias and tighter softness raise the chance that dune self shadowing breaks into stripes at 13 degrees elevation and below, especially in cascade 1 where texels are coarse. The receiver plane gradient in `src/shaders/lib/shadowLookup.wgsl:59` to `src/shaders/lib/shadowLookup.wgsl:63` carries most of that load, and the character already runs bias 0.012 cleanly, so 0.014 keeps a margin. If stripes appear, revert the terrain bias to 0.022 first and keep the softness change, since softness drives contact attachment while bias drives acne.

## Test

1. Spawn with no input. Screenshot the rider area. Pass condition: no worm colour, no worm shaped shadow on the sand, no dark slab overhead.
2. Hold right click for 3 seconds while surfing straight. Screenshot at full emergence. Pass condition: head shadow touches the cap base on the sun opposite side, body contact shadow runs unbroken along the cap edge through cascade 0 and into cascade 1, tail shadow fades with the cap.
3. Release right click. Screenshot at 0.3 seconds and at 2 seconds after release. Pass condition: shadow shrinks with the sinking body at 0.3 seconds, sand shows no worm shadow residue at 2 seconds.
4. Set sun elevation to 13, then 6, then 30 in settings and repeat step 2 at each value. Pass condition: contact shadow stays attached at all three, dune faces show no acne stripes at 6 and 13.
5. Freeze time in settings while holding right click, release the button, then unfreeze. Pass condition: worm and shadow clear on the first unfrozen frame.
