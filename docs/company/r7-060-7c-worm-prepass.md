# R7-060 Step 7c: worm depth prepass, plain-words explainer for Anthony

Role: plain-words explainer. Design note only. Zero source edits.
Gate state: Step 2b palette trim plus Step 3 UI reskin PASSED in Anthony
Chrome (sand dunes, golden ridges, hooded character, footprint track, no
black scene). Step 4a stillsuit palette pushing now. Step 7c lands after
Step 7a worm beauty and Step 7b worm shadow each pass a screenshot gate,
one system at a time, per SNOWFLOW_NOTES.md safe diff rules.

## The one-sentence version

Before the game draws the pretty picture, it draws a plain distance map of
the scene, and Step 7c adds the worm to that map so the camera effects know
exactly where the worm body sits in space.

## Picture first: two photos every frame

Think of each frame as two photos taken from the same camera spot.

1. Photo one, the distance map. Every pixel stores one number: how many
   metres away that surface is. Sand dune 40 m. Hooded character 6 m.
   Sky gets 9000, the code word for "nothing here".
2. Photo two, the beauty picture. Sand colour, golden ridges, shadows,
   the worm skin. This is the picture on screen.

Four effects read photo one to polish photo two:

- TAA, the edge smoother. It blends last frame into this frame. The
  distance map tells it where each pixel lived last frame, so edges stay
  smooth while the camera moves.
- DoF, depth of field, the camera focus blur. Near sand and far ridges
  soften a little. The character stays sharp. Distance decides blur.
- Light shafts. Sun beams pass through sky pixels and stop at solid
  pixels. Distance decides which pixels count as sky.
- SSR, screen reflections on ice and glazed sand. Distance lets it march
  a reflection ray across the screen.

If the worm skips photo one, the worm still shows in photo two. The
effects then read the sand behind the worm and treat the worm body as
empty air. Visible symptoms: a smeared ghost trail behind the moving
worm from TAA, wrong blur on the worm body from DoF, and sun shafts
shining straight through the worm silhouette. The worm becomes the
largest moving object in the game, so these artefacts land big.

## Teach-back: how the original code does it

### The distance map itself, src/render/depthPass.js

- One render target named scenePrepass, full screen size, RGBA16F format,
  nearest sampling, its own depth buffer, redrawn every frame.
- Channel r holds linear view depth in metres. Channel g holds a specular
  mask for reflections: 0 for matte surfaces, 1 for mirror ice. Channels
  b and a sit spare.
- Clear colour is (9000, 0, 0, 1). The constant is DEPTH_FAR in
  depthPass.js, mirrored as POST_FAR in lib/postCommon.wgsl. Sky pixels
  keep 9000 and every reader treats that value as background.
- Nearest sampling is a deliberate choice. A blended tap across a
  silhouette returns a depth belonging to neither surface, and that error
  shows as a halo around every edge.
- Creation order in main.js sets the schedule. Shadow cascades first,
  depth prepass second, beauty pass last. Babylon renders custom targets
  in registration order.
- registerCaster(mesh, material) is the whole public contract. It adds
  the mesh to the render list, binds the material for this pass, and
  records the material for warm-up. warmUp() compiles every registered
  material behind the loading screen through whenReady.
- Babylon stock DepthRenderer plays no role. CPU geometry in this scene
  carries lattice indices and bone indices. Real vertex placement happens
  inside vertex shaders, driven by data textures. A generic depth pass
  would draw undisplaced lattices, surfaces absent from the beauty frame.
  So each system registers the same vertex program it draws with. That
  sentence is the entire design. The worm inherits it unchanged.

### The casters today: character, wake, spells, terrain

Every caster follows one recipe: a ShaderMaterial in WGSL, a
registerPrepass(depth) method on the owning class, one registration line
in main.js, a whenReady entry in the owner warmUp(), and uniform values
pushed every frame beside the beauty material values.

| Caster | Vertex shader | Fragment | Placement source | Mask |
|---|---|---|---|---|
| Terrain | terrainPrepass | shared prepass | clipmap plus heightfield plus deformation includes | ice channel value |
| Character body | charPrepass | shared prepass | skinPoint from snowCharSkin include | 0 |
| Character cloth | clothPrepass | shared prepass | sampleCloth from snowCharSkin include | 0 |
| Wake | wakePrepass | own wakePrepass | wakePoint from snowWake include | 0 |
| Crystals (spells) | crystalPrepass | shared prepass | crystalPoint from snowCrystal include | 1 |

Details worth copying exactly:

- Character, character.js registerPrepass lines 296 to 323. Two specs in
  one loop, body and cloth. Uniforms list holds viewProjection, plus
  panelParams for cloth. Sampler list holds charTex. backFaceCulling set
  false. Texture bound once at construction. depth.registerCaster called
  per spec. The fur shells stay out: alpha-tested shells would add a
  slightly fuzzier hood edge at real cost, and the hood rim already sits
  inside its own shading.
- Wake, surfWake.js registerPrepass lines 235 to 255. The comment gives
  the two reasons the wake belongs in the map: largest moving object in
  the frame, so TAA needs its depth, and a two-metre snow wall ought to
  occlude the trench beside it. Swap "snow wall" for "worm body" and the
  sentence describes Step 7c word for word. The wake also carries its own
  fragment shader, because the beauty pass erodes powder texels with a
  discard and the distance map must discard the same texels. A half-powder
  wall occluding as solid would lie to every reader.
- Spells, spellSystem.js registerPrepass lines 294 to 296. Only crystals
  register. The water body stays out on purpose: translucent and
  refractive surfaces would tell every reader the sand behind them is
  absent, which is wrong for a medium the eye sees through. Crystals
  write mask 1, the sole mirror surface, so the reflection pass can skip
  work on frames with zero crystals.
- Terrain, terrain.js makePrepassMaterial lines 139 to 162. Same clipmap
  and deformation code as the beauty pass through the same includes. Only
  the fragment stage differs. Uniform values get pushed every frame in
  terrain.update beside the beauty values, lines 333 to 348, so the map
  and the picture always read identical parameters.

### The shared fragment, src/shaders/prepass.fragment.wgsl

Eleven lines. It writes vec4f(vViewZ, vMask, 0.0, 1.0). Each vertex
shader sets vViewZ to clip.w. For a perspective camera, clip.w equals
view-space z, the exact distance in metres, already computed. Carrying it
as a varying costs one interpolant and skips a depth-buffer reconstruction
divide. Each vertex shader also sets vMask. Matte casters write 0.
Crystals write 1. Terrain writes its ice channel.

### TAA and DoF reading the map

- TAA, post/taa.fragment.wgsl resolve(). It reads depth z at the pixel,
  removes this frame camera jitter, rebuilds the world point, projects
  that point through last frame camera, and fetches history colour there.
  Variance clipping then rejects history that disagrees with the local
  neighbourhood. The header comment states the trade plainly: depth-based
  reprojection, zero motion vectors, because static world geometry
  dominates and small fast objects refuse history through the clip anyway.
  The worm is large and fast, so correct worm depth matters more here
  than it ever did for the character. Wrong depth points the history fetch
  at sand behind the worm, and the clip has to fight a full body of wrong
  history every frame. Ghost trail is the expected failure shape.
- Jitter agreement, postChain.js update() lines 411 to 427. PostChain
  offsets the projection by a subpixel amount each frame, then freezes it.
  The prepass and the beauty pass both read the frozen jittered matrix,
  so map and picture line up to the subpixel. The worm material declares
  viewProjection and Babylon binds the active camera matrix during the
  prepass render. Jitter agreement arrives free, provided nobody sets
  viewProjection by hand.
- DoF, post/dof.fragment.wgsl cocOf(). Focus distance tracks the
  character through the spring arm, eased in postChain.js. Near blur
  starts inside 0.55 times focus distance. Far blur ramps from 130 m to
  620 m, absolute metres. Background pixels at 9000 take full far blur.
  Sample weighting uses each tap own circle of confusion, so blurred
  background stays off sharp foreground silhouettes. A worm missing from
  the map inherits sand or sky depth: a close worm over far sand blurs
  like a distant ridge, and a far worm crossing near sand stays razor
  sharp inside a softened field. Both read as a pasted decal.
- Shafts and SSR read the same texture in postChain.js, bound as depthTex
  on every consumer. Zero consumer changes in Step 7c. The worm simply
  starts existing for all four readers at once.

## Exact proposed diff for Step 7c

Assumed 7a shape, from the r7 7a notes: src/worm/ module, shared
lib/worm.wgsl registered as snowWorm, one wormSkinPoint surface function,
spine data texture wormTex, beauty material plus worm.update and
worm.warmUp already wired in main.js. At 7c start, read the landed 7a
files and take names from there. Structure stays fixed even if a name
shifted during 7a or 7b.

Four touch points. Everything else stays byte-identical, including
depthPass.js, postChain.js, and prepass.fragment.wgsl.

### 1. New file src/shaders/wormPrepass.vertex.wgsl

Mirror charPrepass and crystalPrepass. Same includes as the worm beauty
vertex shader, same wormSkinPoint call, same attribute meaning. Only the
outputs shrink to vViewZ and vMask.

```wgsl
// Depth-prepass vertex shader for the sandworm. Same wormSkinPoint as the
// beauty pass and the shadow pass, from the same include.

#include<snowNoise>
#include<snowWorm>

attribute position: vec3f;   // meaning copied from worm beauty vertex

uniform viewProjection: mat4x4f;
uniform wormCount: f32;
uniform wormTime: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let P = wormSkinPoint(wormTex, uniforms.wormCount, vertexInputs.position, uniforms.wormTime);
    let clip = uniforms.viewProjection * vec4f(P, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
```

Uniform list rule: copy every uniform wormSkinPoint and its helpers read
in the beauty vertex shader, with identical names and types, minus
shading-only uniforms such as cameraPos, sun data, and cascade matrices.
The sketch shows wormCount and wormTime as placeholders for that landed
set. Sampler list rule: wormTex plus any texture the surface function
reads, identical to the beauty list minus sky and cascade samplers.

Mask decision: vMask 0.0. Worm hide is matte. Reflections gain zero from
a worm mask, and mask 1 would invite the SSR pass to march rays off worm
pixels for no visual return.

Fragment decision: shared prepass fragment, provided the 7a beauty
fragment discards zero texels. If 7a beauty discards anywhere, for
example a torn mouth edge or alpha-tested teeth, copy the wake pattern
instead: own wormPrepass fragment repeating the identical discard test,
registered as wormPrepassPixelShader. Decide by reading the landed beauty
fragment, one grep for discard.

### 2. src/shaders/registry.js, two lines

One import beside the other prepass imports, one entry in the SHADERS map
beside crystalPrepassVertexShader:

```js
import wormPrepassVert from "./wormPrepass.vertex.wgsl?raw";
// inside SHADERS:
wormPrepassVertexShader: wormPrepassVert,
```

### 3. Worm module: registerPrepass plus uniform sync plus warmUp entry

Mirror surfWake.js lines 235 to 255, 647 to 650, and 670 to 672.

```js
registerPrepass(depth) {
    const mat = new ShaderMaterial(
        "wormPrepass", this.scene,
        { vertex: "wormPrepass", fragment: "prepass" },
        {
            attributes: ["position"],
            uniforms: ["viewProjection", "wormCount", "wormTime"],
            samplers: ["wormTex"],
            shaderLanguage: ShaderLanguage.WGSL,
        }
    );
    mat.backFaceCulling = false;
    mat.setTexture("wormTex", this.dataTex);
    this.prepassMat = mat;
    depth.registerCaster(this.mesh, mat);
}
```

- Uniforms and samplers arrays match the WGSL declarations name for name.
  SNOWFLOW_NOTES freezes this coupling: uniform names and layouts in WGSL
  must match JS uniform lists and onApply setters.
- backFaceCulling false matches every existing caster and covers the open
  mouth interior. The depth buffer resolves nearest surface per pixel, so
  drawing both faces costs a little fill and buys correctness at grazing
  angles.
- Uniform sync inside the existing per-frame push, beside the beauty and
  shadow pushes, same values, same frame:

```js
if (this.prepassMat) {
    this.prepassMat.setFloat("wormCount", this._count);
    this.prepassMat.setFloat("wormTime", this._clock);
}
```

- Warm-up entry inside worm.warmUp(), after the shadow depth materials,
  with the synthetic spine standing and the mesh visible, exactly as the
  wake does:

```js
if (this.prepassMat) {
    await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
}
```

depthPass.warmUp() in main.js then compiles it a second time through the
registered materials list. Original owners accept that double cover.
Follow the pattern.

### 4. src/main.js, one line

Beside the other registerPrepass calls, after worm construction and
before PostChain creation:

```js
worm.registerPrepass(depthPass);
```

Caster order inside the render list carries zero visual weight. The depth
buffer picks the nearest surface per pixel regardless of draw order.

## Risks, named plainly

- NaN. The black-scene root cause number one in SNOWFLOW_NOTES: dt 0 fed
  a division, NaN reached the camera, every vertex projected to NaN, HUD
  stayed live over black canvas. Worm version of the trap: a spine texture
  full of zeros at birth, or a zero-length spine segment, feeding a
  division inside wormSkinPoint. Every pass shares the surface function,
  so NaN placement hits beauty, shadow, and prepass together. Guard shape
  from wake.vertex.wgsl: divide by max(length, 1e-8), select a fallback up
  vector under a length threshold. Keep the dt guard from commit 4ebf2bc.
  Keep the synthetic spine in warmUp so the first rasterised triangles
  carry finite numbers. A NaN depth pixel also poisons TAA reprojection
  and the DoF gather around it, so finite spine data is a hard gate item.
- Reserved WGSL words. SNOWFLOW_NOTES bans patch, filter, pass, sample,
  type, match, move, final, common, and varying outside the Babylon
  dialect as identifiers. The patch incident already killed one terrain
  compile and rejected warmUp. Worm names in this plan stay clear:
  wormPrepass, wormTex, wormCount, wormTime, wormSkinPoint, vViewZ, vMask.
  Grep the new shader against the banned list before pushing.
- warmUp. Every new material gets a whenReady gate behind the loading
  screen. Skipping it means first compile inside a render frame: a hitch
  at best, a rejected pipeline at worst, exactly the stock-material
  failure shape from the black-scene audit. The synthetic spine must stand
  during warm-up frames so real triangles rasterise, following
  surfWake._syntheticSpine and crystals.warmUp. A pipeline compiled
  against an empty draw covers nothing.
- Stock materials. ShaderMaterial with shaderLanguage WGSL only. Zero
  Babylon StandardMaterial, zero stock lights. The scene runs with no
  stock lights by design, and stock materials were black-scene root cause
  number three.
- Uniform drift. Beauty, shadow, and prepass materials each hold their
  own uniform values. A value pushed to beauty and missed on prepass
  places the worm at two positions in one frame: picture here, distance
  map there. Symptom reads as a halo or ghost hugging the silhouette.
  Defence: one push site in the worm module writing identical values to
  every material, reviewed line by line against the wake pattern.
- Visibility. mesh.isVisible false removes the worm from beauty and
  prepass together, the same behaviour the wake relies on. Any future
  worm show/hide toggle must flip the one mesh flag and nothing else, so
  map and picture can never disagree about worm existence.
- Cost. One extra draw of the worm tube at full resolution, vertex cost
  equal to the beauty draw, fragment cost near zero. The wake already
  pays this shape of cost. Acceptable, and the price of correct TAA on
  the largest moving object.

## Screenshot gate criteria

Player POV in Anthony Chrome, worm breaching and crossing mid-frame with
the hooded character in shot. A single still can hide a TAA ghost, so the
gate takes a short sequence: three frames about a second apart while the
camera pans and the worm moves, plus one close pass and one far pass.

Pass means all of these hold:

1. Loading completes. Scene renders. Zero black canvas, zero stuck boot
   bar. Dunes, golden ridges, hooded character, footprint track all match
   the Step 2b plus Step 3 gate picture.
2. Worm silhouette edges stay crisp across the panning sequence. Zero
   smeared ghost trail behind the body, zero double edge on the head.
3. Zero halo ring around the worm where body meets sand or sky.
4. Sun shafts stop at the worm body. Zero light beam shining through the
   silhouette.
5. Close pass: worm near camera stays sharp with the character, near sand
   softens. Far pass past roughly 130 m: worm softens with the far ridges
   at the same rate, character stays sharp. Zero pasted-decal look.
6. Wake trench and footprint track still read correctly where the worm
   crosses them. Character, cloth, and crystal depth behaviour unchanged
   from the previous green gate.
7. Frame rate feel matches the 7b gate. Zero new hitch on worm entry.

Any failure reverts first and debugs second, per safe diff rules.

## Revert point

Step 7c ships as one commit on top of the Step 7b gate-green commit. Fill
the 7b hash into PROGRESS.md at land time. Fast disable: delete the single
worm.registerPrepass(depthPass) line in main.js and the worm leaves the
distance map while beauty and shadow keep running, returning the game to
exact 7b behaviour. Full revert: revert the 7c commit, which removes the
new shader file, the two registry lines, the worm module additions, and
the main.js line in one move. depthPass.js and postChain.js never changed,
so nothing downstream needs unwinding.

## Verdict

Ship 7c as the four-touch-point diff above. The original system solved
every hard part already: the map, the readers, the jitter agreement, the
warm-up discipline. The worm adds one caster and inherits correct TAA,
DoF, shafts, and reflections in the same commit.
