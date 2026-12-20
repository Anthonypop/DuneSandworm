# R7-051 Step 7c: worm depth prepass

Role: line-by-line reader. Read only. No source files edited.
Gate context: Step 2b palette trim plus Step 3 UI reskin PASSED in Anthony Chrome. Step 4a stillsuit palette pushing. No worm source exists in `src/` yet, so Step 7c lands after the Step 7a/7b worm mesh and beauty material reach their own green gate. This note fixes the exact 7c diff against the original prepass code so 7c stays a small, single-purpose commit.

## Verdict

GO, as its own commit after 7b. The worm joins the existing prepass with one new vertex shader, the shared `prepass` fragment shader, one registry entry pair, one `registerPrepass(depth)` method on the worm class, one registration line in `main.js`, and warm-up coverage. Zero changes to `depthPass.js`, `postChain.js`, TAA, or DoF. The worm is opaque and matte, so `vMask = 0.0`.

## Teach-back: the original prepass, line by line

### `src/render/depthPass.js` (the owner)

- Header, lines 1-31: every screen-space effect reads linear view depth. TAA reprojects through it, shafts test occlusion along it, DoF takes circle of confusion from it, SSR marches it. Babylon `DepthRenderer` stays unused because CPU geometry disagrees with drawn geometry everywhere here: clipmap grid indices, texture-skinned character, spine-evaluated wake lattice, growth-curve crystals. Each caster registers the vertex program it truly draws with.
- Channels, RGBA16F: `r` linear view depth in metres (clip-space `w`), `g` specular mask (0 matte, 1 mirror ice), `ba` spare. Half float error stays near 0.05 percent of distance, ample for every consumer.
- `DEPTH_FAR = 9000` (line 42): clear value beyond the far plane. Sky pixels read as empty to every consumer with zero extra masking. `postCommon.wgsl` mirrors this as `POST_FAR` and `isBackground(z)` tests `z > POST_FAR * 0.5`.
- Constructor (lines 46-85): one `RenderTargetTexture` named `scenePrepass`, full render size, depth buffer on, half float RGBA, nearest sampling. Nearest matters: bilinear taps across a silhouette blend two surfaces into a depth belonging to neither, and halos follow. Wrap clamps both axes. Clear colour `(9000, 0, 0, 1)`. Refresh every frame, empty render list, initial clear kept.
- Line 82: `scene.customRenderTargets.push(this.rtt)` schedules the pass. `main.js` creates `DepthPass` after the shadow cascades and before terrain, and registration order in `customRenderTargets` is the whole scheduling story.
- `_resize` (lines 87-93): follows engine resize, skips no-op sizes.
- `registerCaster(mesh, material)` (lines 104-108): three pushes. Mesh joins `rtt.renderList`, material binds through `setMaterialForRendering`, material joins `this.materials` for warm-up and disposal. Render list order carries no correctness weight because the target depth buffer resolves overlap per pixel.
- `warmUp()` (lines 111-118): `whenReady` per registered material, paired with `list[i]` as the mesh argument. Any caster registered before `depthPass.warmUp()` runs in `main.js` gets compile coverage from this loop alone.
- `dispose()` (lines 120-123): target plus every material.

### `src/shaders/prepass.fragment.wgsl` (the shared fragment stage)

Seven lines of code. Two varyings in, `vViewZ` and `vMask`. One write out: `vec4f(vViewZ, vMask, 0.0, 1.0)`. Every caster with zero discard logic shares this file. The wake alone carries a private fragment stage because erosion discards texels there.

### Character: `charPrepass.vertex.wgsl`, `clothPrepass.vertex.wgsl`, `character.js:296-322`

- Body vertex shader, 25 lines: includes `snowCharSkin`, declares `position`, `boneIdx`, `boneWt`, uniform `viewProjection`, sampler `charTex`. `skinPoint(...)` reproduces the beauty placement exactly, `clip.w` becomes `vViewZ`, `vMask = 0.0`, `position = clip`.
- Cloth vertex shader, 28 lines: same include, `position` carries `(u, v, panelIndex)`, extra uniform `panelParams: array<vec4f, 6>`, `sampleCloth(...)` reconstructs the simulated surface, then the same three output lines.
- `registerPrepass(depth)` loops a two-entry spec table (body with `charPrepass`, cloth with `clothPrepass`), builds one `ShaderMaterial` per entry with fragment `prepass`, declares exact `attributes`, `uniforms`, `samplers` lists plus `shaderLanguage: ShaderLanguage.WGSL`, sets `backFaceCulling = false`, binds `charTex` once, pushes `panelParams` for cloth only, registers each pair.
- Fur stays out. Lines 289-292 give the reason: alpha-tested 22-shell pass, tiny occlusion gain on a hood rim already inside baked cavity shading. Precedent for 7c: alpha-tested fringe geometry (mouth fringe, dust shells) stays out of the prepass; the solid body goes in.
- Warm-up: `character.js:502-508` runs `whenReady` over `_prepassMats` inside `figure.warmUp()`, and `depthPass.warmUp()` covers the same materials again later. Double coverage is the house pattern.

### Wake: `wakePrepass.vertex.wgsl`, `wakePrepass.fragment.wgsl`, `surfWake.js:235-254`

- Vertex shader includes `snowNoise` plus `snowWake`, calls the same `wakePoint` and `wakeScalars` as beauty and shadow passes, forwards `vQ`, `vAlong`, `vAge`, `vTime` for the discard test, plus `vViewZ = clip.w`.
- Fragment shader repeats the beauty erosion test: `wakeEroded(...)` discards, survivors write `vec4f(vViewZ, 0.0, 0.0, 1.0)`. A half-powder wall occludes as powder, never as solid.
- `registerPrepass` mirrors the character shape: attributes `["position"]`, uniforms `viewProjection, wakeCount, wakeCols, wakeRows, wakeTime`, samplers `["wakeTex"]`, `backFaceCulling = false`, static uniforms (`wakeCols`, `wakeRows`) set once at construction.
- Per-frame sync lives in `_pushUniforms` (`surfWake.js:647-650`): `wakeCount` and `wakeTime` republish to `prepassMat` beside the shadow depth materials. Dynamic placement uniforms always republish to every placement pipeline in the same function. This is the line 7c most easily forgets, and the symptom is a prepass worm frozen at spawn while the beauty worm swims, which reads as TAA ghosting and DoF halos around a moving silhouette.
- Warm-up (`surfWake.js:660-673`): a synthetic straight spine gets laid, uploaded, mesh forced visible, uniforms pushed, then `whenReady` per pipeline. The synthetic spine stays standing through the three real `scene.render()` frames in `main.js`, so the WebGPU pipeline binds with real triangles. First real `update` overwrites it.

### Spells: `spellSystem.js:294-296`, `crystals.js:164-179`, `crystalPrepass.vertex.wgsl`

- `SpellSystem.registerPrepass` forwards to crystals only. Water stays out: translucent and refractive, and a depth write would tell consumers the sand behind the water vanished. Precedent for 7c: any translucent worm-adjacent effect (dust plume, spice spray) stays out; the opaque body goes in.
- Crystal vertex shader calls the same `crystalPoint` growth curve as beauty, writes `vMask = 1.0`. Sole non-zero mask writer in the scene; SSR early-outs on mask, so crystal-free frames cost zero reflection work. Worm writes `0.0`, keeping SSR off its hide.
- Registration shape matches wake exactly: `position` attribute, `viewProjection` uniform, `crystalTex` sampler, `backFaceCulling = false`, `setTexture` once.
- Warm-up plants one crystal, leaves it standing through the warm-up frames, `finishWarmUp()` retires it after those frames. Comment at `crystals.js:310-315` records the measured cost of skipping this: 156 ms hitch on first cast.

### Terrain: `terrainPrepass.vertex.wgsl`, `terrain.js:139-162` (context)

Same clipmap placement, fine layer, and deformation through the same includes as beauty. Mask comes from the deformation ice channel. Uniform sync in `terrain.update` republishes every clipmap parameter to `prepassMat` beside the beauty material (lines 335-348). Lesson repeats: placement code and placement uniforms stay identical across beauty, shadow, and prepass, sourced from one include and one sync site.

### `main.js` ordering (lines 110-186)

1. Shadows constructed, then `new DepthPass(scene)` (line 115).
2. Terrain registers first (line 123), figure second (line 134), wake third (line 145), spells fourth (line 158). All registrations land before `new PostChain(...)` (line 163), which captures `depthPass.rtt` as `depthTex` for SSR, TAA, shafts, and DoF.
3. Warm-up block: each system warms itself, then `await depthPass.warmUp()` (line 185), then post passes, then three real scene frames, then `spells.finishWarmUp()`.
4. Per frame: `post.update(dt, character.streak01, rig.distance)` (line 238) runs after the rig moves and before `scene.render()`. It freezes a jittered projection, so prepass and beauty share one jittered `viewProjection` to the subpixel.

## TAA interaction

- `taa.fragment.wgsl:114-126`: reads `depthTex.r` at the pixel, removes `jitterNdc`, reconstructs the world point, projects through last frame unjittered `prevViewProj`, rejects off-screen history. Depth-based reprojection, zero motion vectors (header lines 14-20).
- With worm depth present, pixels on the worm reproject along the worm surface, and pixels where the worm just vacated reproject along sand. Without worm depth, worm pixels carry sand depth, history smears sand colour across the moving body, and the neighbourhood clip (lines 135-155) fights the error every frame. Visible result: crawling edges, ghost trails behind the head, shimmer on ring segments.
- Moving-object honesty: the worm moves fast and covers large screen area, the exact case depth reprojection handles worst. Variance clipping plus motion fade (lines 164-168) reject stale history, so expect clean rejection with mild edge softness during fast breaches. That is the designed trade, already accepted for character and wake.
- Jitter agreement is automatic provided the worm prepass material declares `viewProjection` and Babylon binds the active camera matrix during the target render, same as every existing caster. Zero jitter code in 7c.

## DoF interaction

- `dof.fragment.wgsl:63-73`: circle of confusion from `depthTex.r`. Near ramp keys to `focusDist` (smoothstep from `focus * 0.55` down to `focus * 0.16`), far ramp is absolute metres, `FAR_START 130` to `FAR_FULL 620`. Background depth returns full far blur.
- `focusDist` tracks the character: `main.js` passes `rig.distance`, `postChain.js:360-364` eases toward it. Riding later changes the subject distance, and that belongs to Step 8.
- With worm depth present, a foreground breach between camera and character blurs by its true near distance, and a worm past 130 m softens with the far ridges. Without worm depth, the whole worm inherits sand depth behind it: foreground worm stays razor sharp against a blurred berm, far worm stays sharp against softened dunes. Both read as a pasted cutout.
- Gather weighting uses each tap own CoC (lines 88-93), so a blurred worm edge stays off sharp sand provided depth edges are exact. Exactness comes from identical placement code, hence the shared-include rule below.

## Shafts and SSR, briefly

Shafts sample `depthTex.r` for occlusion along the sun march, so a breaching worm correctly blocks light shafts. SSR reads mask in `g` first (`ssr.fragment.wgsl:130`); worm mask `0.0` keeps reflections off the hide and preserves the crystal-only early-out.

## Exact proposed diff for Step 7c

Precondition: 7b delivered a worm class (call it `Worm` in `src/worm/worm.js` here; use the real 7b names verbatim) with `this.mesh`, a beauty vertex shader, and placement factored into a shared include `src/shaders/lib/worm.wgsl` exposing one placement function (call it `wormPoint`) plus a data texture `wormTex`. If 7b instead displaces vertices on CPU into `position`, the prepass vertex shader shrinks to the crystal shape with zero sampler, and the rest of this diff stands unchanged.

### 1. New file `src/shaders/wormPrepass.vertex.wgsl`

Mirror `crystalPrepass.vertex.wgsl` structure. Attributes, uniforms, and samplers copy the 7b beauty placement declarations exactly, minus shading-only entries (normals, uv, lights, sky). Illustrative body, with 7b names substituted verbatim:

```wgsl
// Depth-prepass vertex shader for the worm. Same wormPoint placement as
// the beauty pass and the shadow pass, from the same include.

#include<snowNoise>
#include<snowWorm>

attribute position: vec3f;

uniform viewProjection: mat4x4f;
uniform wormCount: f32;
uniform wormTime: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let P = wormPoint(wormTex, uniforms.wormCount, vertexInputs.position, uniforms.wormTime);
    let clip = uniforms.viewProjection * vec4f(P, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
```

Fragment stage: shared `prepass`, provided beauty discards nothing. If 7b beauty discards (mouth membrane alpha test, segment erosion), add `wormPrepass.fragment.wgsl` mirroring `wakePrepass.fragment.wgsl`: same discard predicate, same varyings forwarded, write `vec4f(vViewZ, 0.0, 0.0, 1.0)`. Decide from the 7b beauty fragment source, line by line, before writing 7c.

### 2. `src/shaders/registry.js`, two import lines plus two table lines

```js
import wormPrepassVert from "./wormPrepass.vertex.wgsl?raw";
```
beside the other prepass imports (after `crystalPrepassVert`, line 73), and

```js
wormPrepassVertexShader: wormPrepassVert,
```
in `SHADERS` after `crystalPrepassVertexShader`. Add the `snowWorm` include entry in 7b if 7b has yet to add it; 7c reuses it. A private-fragment variant adds the matching `wormPrepassPixelShader` pair.

### 3. Worm class: `registerPrepass(depth)` plus sync plus warm-up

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

- Uniform and attribute lists copy the WGSL declarations character for character. Static placement uniforms get set once here, wake-style. Dynamic ones (`wormCount`, `wormTime`, spine origin, radius scale, whatever 7b animates) republish inside the same `_pushUniforms` that feeds beauty and shadow materials, guarded by `if (this.prepassMat)`, wake lines 647-650 as the template.
- `backFaceCulling = false`: open mouth interior and segment undersides must write depth from every camera side, matching every existing caster.
- `warmUp()`: lay a synthetic spine segment (or reuse the 7b warm-up pose), upload the data texture, force `this.mesh.isVisible = true`, push uniforms, `await whenReady(this.prepassMat, "worm prepass", [this.mesh, false])` beside the beauty and shadow warm-ups. Leave the synthetic worm standing through the three `scene.render()` frames in `main.js`; retire it in `finishWarmUp()` after those frames, crystal-style, so frame one shows zero worm residue.
- Visibility contract: hidden worm state sets `this.mesh.isVisible = false`, which removes beauty and prepass together. Any 7b show/hide flag must drive mesh visibility, keeping the two passes in lockstep.

### 4. `src/main.js`, one registration line plus warm-up placement

```js
worm.registerPrepass(depthPass);
```
immediately after worm construction, before `new PostChain(...)`, following the figure/wake/spells lines. `await worm.warmUp();` joins the warm-up block before `await depthPass.warmUp();` (line 185), so both the local `whenReady` and the depth-pass loop cover the material, and the synthetic worm stands through the three warm-up frames.

### 5. Explicit zero-change list

`depthPass.js`, `postChain.js`, `prepass.fragment.wgsl`, all post shaders, settings defaults. Any 7c diff touching these files has left its slice.

## Risks

- NaN placement: spine maths with dt 0, zero-length segments, or division by segment count poisons `clip.w`, and one NaN depth pixel propagates through TAA history (guard at `taa.fragment.wgsl:154` covers history colour only). Guards: clamp dt before worm update per SNOWFLOW_NOTES dt rules, `max(count - 1.0, 1.0)` style denominators as in `wakePrepass.vertex.wgsl:28-29`, synthetic spine with finite values before first warm-up frame, data texture initialised before `whenReady` (terrain deform note, `terrain.js:216-218`, same trap).
- Reserved WGSL words: banned identifiers from SNOWFLOW_NOTES apply to every new name: patch, filter, pass, sample, type, match, move, final, common, varying outside Babylon dialect. `wormPrepass`, `wormPoint`, `wormTex`, `wormCount`, `wormTime`, `vViewZ`, `vMask` all clear the list. A reserved word fails compile, `warmUp` rejects, boot hangs on the loading screen. That failure mode is loud and safe; keep it loud.
- warmUp gaps: `isReady` alone compiles the shader module; the WebGPU pipeline binds only when triangles flow. Synthetic worm visible through the three warm-up frames closes the gap. Skipping it moves compile cost to first breach, crystal 156 ms precedent.
- Stock materials: zero `StandardMaterial` anywhere in 7c. Custom WGSL `ShaderMaterial` with `whenReady` coverage only, per SNOWFLOW_NOTES safe diff rules. The scene carries zero stock lights, so a stock material also shades wrong even where it compiles.
- Uniform list drift: WGSL declaration missing from the JS `uniforms` list, or a list entry the WGSL never declares, breaks compile or binding. Same for `attributes` and `samplers`, including the `Sampler` suffix convention (`wormTex` plus `wormTexSampler` in WGSL, `wormTex` alone in the JS list).
- Placement drift: prepass placement copied by hand instead of shared include diverges under later tuning, producing DoF halos and TAA edge crawl that mimic post bugs. One include, one function, three callers (beauty, shadow, prepass).
- Mask error: `vMask` above 0 invites SSR onto the hide and breaks the crystal-only early-out. Hard-code `0.0`.
- Half-float depth at range: a worm at 600 m carries roughly 30 cm depth quantisation. Consumers work in distance fractions, so this stays invisible. Zero action.
- Double registration: registering the same mesh twice draws it twice into the target, harmless for depth, wasteful, and a sign of a duplicated `main.js` line. Register once.

## Screenshot gate criteria (Anthony Chrome, player POV)

Boot and baseline:
1. Loading screen completes, title shows, click plus W moves the character, sand, golden ridges, hooded character, footprint track all match the Step 2b plus Step 3 gate frame. Zero black scene, zero console WGSL errors.

Worm depth proof, TAA and DoF at default settings (both on):
2. Worm breaching mid-frame, camera still for two seconds: ring segment edges stable, zero crawling, zero ghost trail behind the head, sand texture behind the vacated path clean.
3. Camera pan across a stationary surfaced worm: silhouette stays glued to the body, zero halo fringe of sharp sand around the hide, zero smeared double edge.
4. Foreground worm crossing between camera and character: worm softens with near DoF while the character stays sharp. Sharp worm here means prepass depth missing or stale.
5. Distant worm past roughly 130 m against far ridges: worm softens at the same rate as the ridge line. Razor-sharp distant worm means depth missing.
6. Worm crossing in front of the character, then behind: occlusion order correct in beauty, and TAA history leaves zero character-coloured smear on the hide and zero worm-coloured smear on the character.
7. Light shafts with worm between camera and sun: shafts occlude at the worm silhouette.
8. Zero reflections on the hide with SSR on (mask proof), crystals still reflect after a Spice Shards cast (mask channel intact).
9. First breach after boot: zero visible hitch (warm-up proof). Resize the window once: frame recovers, worm depth still aligned (target resize proof).

Fail any criterion: revert 7c alone, keep 7b, diagnose from the failing frame.

## Revert point

Step 7b green commit (worm beauty gate passed) is the revert point. 7c ships as one commit touching only the files listed in the diff section, so `git revert` of the 7c commit restores 7b exactly, prepass registration included. `DepthPass` exposes zero unregister API, so partial rollback means reverting the commit, never editing the render list at runtime.
