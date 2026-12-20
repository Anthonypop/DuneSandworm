# R7 053 Step 7c worm depth prepass: NaN guard audit

Role: NaN guard auditor. Design note only. Zero source edits.
Gate state read from PROGRESS.md: Step 2b palette trim plus Step 3 UI
reskin PASSED in Anthony Chrome. Step 4a stillsuit palette pushing.
Step 7c lands after 7a worm beauty and 7b worm shadow, each with its
own screenshot gate, per the safe diff rules in SNOWFLOW_NOTES.md.

Verdict: GO, with the guard checklist in section 5 as a hard
precondition. The prepass pattern is the safest slice in Step 7. It
adds zero dt handling, zero division, zero new fragment code, and zero
post chain changes. Every NaN risk arrives through the shared worm
surface function and the spine texture, so 7c audits those inputs and
adds no maths of its own.

## 1. Teach-back: original depth prepass

### 1.1 Why a custom pass exists

src/render/depthPass.js lines 2 to 16: every screen-space effect needs
per-pixel distance. TAA reprojects through it, light shafts test
occlusion along it, DoF takes circle of confusion from it, SSR marches
it. Babylon DepthRenderer cannot supply it because no scene geometry
matches CPU geometry: terrain vertices are clipmap grid indices, the
character skins from a transform texture, the wake evaluates a lattice
from a spine, crystals grow from a curve. Each caster therefore
registers the same vertex program family it draws with. The worm is
the fifth case of the same shape: a GPU swept tube needs its own
prepass vertex shader calling the shared surface function.

### 1.2 Target format and clear value

depthPass.js lines 47 to 99: one RenderTargetTexture named
scenePrepass, full render size, RGBA16F, depth buffer attached,
nearest sampling, clamp wrap, refresh every frame, clear colour
(DEPTH_FAR, 0, 0, 1) with DEPTH_FAR = 9000, beyond the far plane.
Channels: r holds linear view depth in metres, g holds the specular
mask (0 matte, 1 mirror ice), ba spare. Nearest sampling is deliberate:
a bilinear tap across a silhouette returns a depth belonging to
neither surface and halos every edge. Half float relative error is
about 0.05 percent of distance, far below consumer resolution.
The target joins scene.customRenderTargets at construction, after the
shadow cascades, so registration order in main.js is the scheduling.

### 1.3 Registration and warm-up contract

depthPass.js lines 102 to 125: registerCaster(mesh, material) pushes
the mesh onto rtt.renderList, binds the material for that mesh in the
target, and appends the material to this.materials. warmUp() walks
materials and renderList by the same index and awaits
whenReady(material, label, [mesh, false]) for each pair. Two
consequences for 7c. First, registration must happen before
depthPass.warmUp() runs in main.js (line 185) and before the three
warm frames (lines 193 to 196). Second, the index pairing stays valid
only while every registerCaster call pushes exactly one mesh and one
material, which the existing API already guarantees. 7c touches
depthPass.js zero times.

The material must declare viewProjection. Babylon binds the active
camera matrix during the target render, and post.update has already
written this frame temporal jitter into that projection and frozen it
(postChain.js lines 405 to 423, main.js line 238 before scene.render
at line 262). Prepass and beauty therefore rasterise through the
identical jittered matrix and line up to the subpixel. A caster that
sets viewProjection by hand, or recomputes a projection in its update,
breaks that agreement. The worm material leaves viewProjection to
Babylon, exactly like every existing caster.

### 1.4 The four existing casters, character, wake, spells

Terrain (terrain.js lines 139 to 162): ShaderMaterial terrainPrepass,
vertex terrainPrepass, shared fragment prepass, attributes position
only, thirteen uniforms mirroring the beauty clipmap set, samplers
heightTex, auxTex, deformTex. Uniform sync repeats in terrain.update
lines 333 to 352 with identical values to the beauty pass. Warm-up in
terrain.warmUp lines 215 to 235, deform target warmed first because
reading uninitialised VRAM as height can put NaN into a vertex.

Character (character.js lines 296 to 322): two casters, bodyMesh with
charPrepass (attributes position, boneIdx, boneWt) and clothMesh with
clothPrepass (attribute position, extra uniform panelParams). Both
use the shared prepass fragment, sampler charTex bound once,
backFaceCulling false. Fur stays out: a 22-shell alpha-tested pass
buys a fuzzier hood rim inside its own cavity. Character warmUp lines
502 to 511 awaits whenReady on each prepass material as well, so
prepass pipelines compile twice over, once from the owner and once
from depthPass.warmUp. That double call is the house pattern.

Wake (surfWake.js lines 235 to 254): vertex wakePrepass, own fragment
wakePrepass because the fragment discards eroded texels, attributes
position only (column, row, side), uniforms viewProjection, wakeCount,
wakeCols, wakeRows, wakeTime, sampler wakeTex. Static uniforms set at
registration, dynamic pair wakeCount and wakeTime pushed every frame
in _pushUniforms lines 647 to 650, beside the shadow depth materials.
Warm-up lines 660 to 674 seeds a synthetic straight spine, uploads the
texture, sets mesh visible, pushes uniforms, then awaits whenReady
for beauty, depth, and prepass materials in that order.

Spells (spellSystem.js lines 294 to 296, crystals.js lines 164 to
178): only the crystals register. The water body stays out because a
translucent refractive medium writing depth would tell every consumer
the sand behind it is absent. Crystal prepass uses shared fragment
prepass and writes vMask 1.0, the sole non-zero mask writer, because
ice is the only mirror surface and SSR early-outs on the mask.
Crystal warm-up plants a real crystal, updates, shows the mesh, and
awaits whenReady; finishWarmUp clears it after main warm frames,
because isReady builds the shader module while the WebGPU render
pipeline for the target formats builds only when a triangle actually
rasterises (crystals.js lines 310 to 318, measured 156 ms hitch when
skipped).

### 1.5 Vertex and fragment shape

charPrepass.vertex.wgsl, clothPrepass.vertex.wgsl,
crystalPrepass.vertex.wgsl share one skeleton: include the surface
library, declare attributes, uniform viewProjection, texture plus
sampler pair, varyings vViewZ and vMask, evaluate the world point
through the same function the beauty pass calls (skinPoint,
sampleCloth, crystalPoint), clip equals viewProjection times world,
vViewZ equals clip.w, vMask equals a literal, position equals clip.
wakePrepass.vertex.wgsl adds erosion varyings and guards its lattice
divisions with max(wakeCols - 1.0, 1.0) and max(wakeRows - 1.0, 1.0).
That max guard is the NaN pattern 7c copies wherever a count feeds a
division.

prepass.fragment.wgsl is sixteen lines: write vec4f(vViewZ, vMask,
0.0, 1.0). Clip w for a perspective projection equals view-space z,
so depth arrives exact through one interpolant with zero fragment
maths. wakePrepass.fragment.wgsl adds the erosion discard and writes
mask 0.0. The worm is opaque with geometry-defined mouth and teeth
openings, so it takes the shared fragment, vMask literal 0.0, zero new
fragment file.

### 1.6 Consumers: TAA and DoF interaction

postCommon.wgsl: POST_FAR 9000 mirrors DEPTH_FAR, isBackground(z)
tests z greater than 4500, viewFromDepth reconstructs view position
from uv, z, and projInfo with one multiply. Every consumer trusts r
as finite metres. Zero consumer sanitises NaN depth.

TAA (taa.fragment.wgsl lines 100 to 160): reprojection is depth-based
with zero motion vectors, a deliberate trade recorded in the header.
It reads z, subtracts jitterNdc from the ray, reconstructs world
position, projects into last frame, fetches history with a five-tap
Catmull-Rom, variance-clips history to the 3x3 neighbourhood, and
fades feedback by screen motion and clip distance. The header names
character, wake, and spray as small fast movers that history rejection
already handles. The worm is large and fast, so silhouette pixels
will reject history and resolve mostly from the current frame. Correct
worm depth still matters for three things: pixels where the character
stands in front of the worm reproject against worm depth behind,
disoccluded sand beside the moving body gets a true surface instead of
sky, and the neighbourhood clip stays honest at the body edge. Missing
worm depth leaves z at 9000 across the body, TAA reconstructs a point
9000 m away, history lands on unrelated sand, and the body edge
ghosts and smears while shafts leak through the silhouette.

DoF (dof.fragment.wgsl lines 63 to 120): focusDist tracks the spring
arm, about 6.2 m, eased in postChain.update lines 360 to 364.
cocOf returns far ramp smoothstep(130, 620, z) minus near ramp
smoothstep(focus times 0.55, focus times 0.16, z), background returns
1.0. Gather weights each tap by its own circle of confusion, which
keeps blurred background off sharp foreground. Worm consequences:
a body crossing near the camera inside about 3.4 m defocuses on the
near ramp, a body past 130 m softens on the far ramp, a body at
character distance stays sharp. Missing depth reads as background,
coc 1.0, full blur across the whole worm plus gather bleed at the
silhouette, the smeared-decal failure the header warns about. Correct
depth makes the worm behave like a dune of the same distance, which
is the intended read.

Shafts and SSR read the same target. Shafts march sky visibility via
isBackground, so worm depth occludes beams behind the body. SSR gates
on mask g at least 0.02, so vMask 0.0 keeps the matte hide out of the
reflection march entirely, at zero cost.

## 2. Exact proposed diff for 7c

Precondition: 7a and 7b have landed and passed their gates, so
src/worm, lib/worm.wgsl with include name snowWorm, spine texture
wormTex, and the wormDepth vertex shader exist with shipped names.
7c copies the shipped geometry contract from wormDepth and changes
exactly four files. depthPass.js, postChain.js, prepass.fragment.wgsl,
and settings stay untouched.

### 2.1 New file src/shaders/wormPrepass.vertex.wgsl

Copy charPrepass.vertex.wgsl skeleton, swap the surface call for the
7a shared function. Attribute and uniform lists copy wormDepth
exactly, with lightViewProjection replaced by viewProjection:

```wgsl
// Depth-prepass vertex shader for the sandworm. Same surface function
// as worm.vertex.wgsl and wormDepth.vertex.wgsl, from the same include.

#include<snowWorm>

attribute position: vec3f;
attribute wormData: vec4f;   // spineT, arc metres, angle radians, radius metres

uniform viewProjection: mat4x4f;
uniform wormCount: f32;
uniform wormTime: f32;

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormPoint(wormTex, uniforms.wormCount, uniforms.wormTime,
        vertexInputs.position, vertexInputs.wormData);
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
```

Binding rules that override the literal names above:

- wormPoint stands for the exact surface function name and signature
  7a ships in lib/worm.wgsl. One call, same arguments the beauty and
  shadow vertices pass, zero extra terms, zero normal differencing.
  Prepass cost stays one surface evaluation per vertex.
- If 7a ships the position-only lattice variant, delete the wormData
  attribute line here and the wormData entry in the JS attributes
  list, and pass position alone. The rule is copy wormDepth, never
  invent a third attribute set.
- Uniform list equals viewProjection plus every geometry-driving
  uniform wormDepth declares (wormCount, wormTime, wormStations, or
  the shipped equivalents). Shading uniforms stay out: cameraPos,
  sun, cascades, fog, spell lights. A geometry uniform missing here
  desyncs prepass shape from beauty shape while both compile clean,
  which is the silent failure this slice must avoid.
- Include list copies wormDepth. Add snowNoise only where the shared
  surface function calls it, matching the beauty vertex.
- vMask stays literal 0.0. The hide is matte. Any value at or above
  0.02 enrols the worm in the SSR march and its depth-derivative
  normal, with cost and artefacts for zero visual gain.

### 2.2 src/shaders/registry.js, two lines

Beside the crystalPrepass import and key (lines 67 and 131):

```js
import wormPrepassVert from "./wormPrepass.vertex.wgsl?raw";
```

```js
    wormPrepassVertexShader: wormPrepassVert,
```

Key naming follows the Babylon convention the registry header states:
material shader name wormPrepass resolves through
wormPrepassVertexShader plus the existing prepassPixelShader.

### 2.3 src/worm/worm.js, registerPrepass plus sync plus warm-up

Mirror crystals.registerPrepass and the wake sync block:

```js
    /**
     * The camera-space depth prepass material.
     *
     * The worm is the largest moving object the game will ever put on
     * screen. TAA needs its depth to reproject the character and the
     * sand around it, DoF needs it to keep a near body off the sky
     * blur, and the shafts need it to occlude beams behind the body.
     * Mask stays 0: the hide is matte, SSR belongs to ice alone.
     *
     * @param {import("../render/depthPass.js").DepthPass} depth
     */
    registerPrepass(depth) {
        const mat = new ShaderMaterial(
            "wormPrepass", this.scene,
            { vertex: "wormPrepass", fragment: "prepass" },
            {
                attributes: ["position", "wormData"],
                uniforms: ["viewProjection", "wormCount", "wormTime"],
                samplers: ["wormTex"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("wormTex", this.spineTex);
        this.prepassMat = mat;
        depth.registerCaster(this.mesh, mat);
    }
```

- backFaceCulling false matches every existing caster and covers the
  mouth interior and lip underside seen from inside the funnel.
- Static geometry uniforms (station counts, lattice sizes) set once
  here, wakeCols style. Dynamic uniforms join the existing depth
  material sync loop in _pushUniforms, same values, same frame:

```js
        if (this.prepassMat) {
            this.prepassMat.setFloat("wormCount", this._count);
            this.prepassMat.setFloat("wormTime", this._clock);
        }
```

- Warm-up gains one await after the depth material loop, wake order:

```js
        if (this.prepassMat) {
            await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
        }
```

- If 7a splits teeth or mouth into a second mesh, each mesh registers
  its own caster with the same vertex shader. One mesh, one call,
  keeping the depthPass index pairing intact.

### 2.4 src/main.js, one line

Immediately after worm construction in the 7a block, before
spells.registerPrepass and long before depthPass.warmUp at line 185:

```js
    worm.registerPrepass(depthPass);
```

Zero loop lines. Zero post lines. The existing await worm.warmUp()
from 7a, the existing depthPass.warmUp(), and the existing three warm
frames cover compilation, provided the warm-up state in section 5
holds.

## 3. NaN audit

### 3.1 Where NaN can enter

The 7c files themselves contain zero division, zero dt, zero damp,
zero clamp. clip.w copies a matrix product. Risk concentrates in
three upstream inputs.

1. Spine texture contents. An unseeded or all-zero wormTex gives
   coincident stations. A tangent from station differences has length
   zero, normalize divides by zero, the frame goes NaN, every vertex
   projects to NaN. Terrain warm-up records the same class: reading
   uninitialised VRAM as height can put NaN into a vertex position.
2. CPU spine integration. SNOWFLOW_NOTES root cause 1: dt 0 fed a
   division, lean went NaN, camera roll inherited NaN, whole view
   matrix went NaN, HUD stayed live over a black canvas. Worm update
   receives the same dt, and main.js line 212 sets dt 0 under
   freezeTime. Any worm term dividing by dt, by speed, by station
   spacing, or by segment length repeats root cause 1 inside the
   spine, and the prepass then writes the result into every consumer.
3. Shared surface function maths. normalize of a zero tangent or a
   frame cross product at parallel alignment, division by count minus
   one at count 0 or 1, sqrt of a negative rounding residue, pow with
   a negative base and fractional exponent, acos outside minus 1 to 1,
   textureLoad indices derived from a NaN count. Wake guards its
   count divisions with max(..., 1.0). The worm lib needs the same
   guard at every denominator.

### 3.2 What NaN depth does downstream

A NaN vertex usually rasterises nowhere, leaving clear depth 9000:
worm reads as sky to TAA, DoF, and shafts while the beauty pass draws
the body, giving ghosting, full sky blur, and beams through the
silhouette. A NaN vViewZ reaching fragments is worse. isBackground
compares NaN greater than 4500 as false, cocOf smoothstep returns
NaN, the DoF gather accumulates NaN across sixteen taps, TAA
reconstructs a NaN world point, prevClip comparisons all read false,
motion and feedback go NaN, and history can carry NaN for the rest of
the session. TAA guards history colour with raw != raw and leaves
depth unguarded. Clamp passes NaN through, per SNOWFLOW_NOTES dt
rules, so a clamp on vViewZ fixes nothing and hides the source.

### 3.3 Guard placement decision

Guards live at the source, in 7a code, audited by 7c before the diff
above is applied:

- CPU boundary: spine seed and every update write finite values only.
  Check Number.isFinite on station xyz, radius, count, and clock
  before texture upload. On a failed check, keep the last good
  texture and skip the upload for that frame. Zero allocation: scalar
  checks inside the existing write loop.
- dt rule: worm update treats dt 0 as a pose hold. Clock and odometer
  advance by dt, divisions use guarded denominators, damp terms take
  the clamped step. Freeze and title frames hold a valid spine.
- Shader denominators: every division in lib/worm.wgsl carries a max
  floor, wake style. Tangent length floors at 1e-4 before normalize
  or uses a safe-normalize helper with a fallback axis. Count minus
  one floors at 1.0. Indices clamp into the station range before
  textureLoad.
- Domain guards: sqrt arguments max with 0.0, acos arguments clamp to
  minus 1 to 1, pow bases max with 0.0 where the base can dip negative.
- Zero sanitiser in wormPrepass itself. A select on clip.w != clip.w
  writing far depth would mask a broken spine behind sky depth while
  beauty draws garbage, splitting the two passes. The gate in
  section 6 catches source NaN instead.

## 4. Reserved words, stock materials, warm-up

Reserved WGSL words banned as identifiers per SNOWFLOW_NOTES: patch,
filter, pass, sample, type, match, move, final, common, varying
outside Babylon dialect. The patch incident killed terrain compile and
warmUp rejected, root cause 2. Proposed names wormPrepass, wormTex,
wormData, wormCount, wormTime, vViewZ, vMask, world, clip all clear
the list. Grep the new shader and the registerPrepass block against
the banned list before push, comments included for safety.

Stock materials: zero. ShaderMaterial with shaderLanguage WGSL only,
matching every caster. Babylon DepthRenderer and StandardMaterial
stay out, per root cause 3 and the depthPass header. Zero new lights,
zero scene material swap, the RTT material binding handles the pass.

Warm-up sequence required for a clean gate:

1. Worm constructed and registerPrepass called during build, before
   depthPass.warmUp.
2. worm.warmUp seeds a straight finite spine in view of the spawn
   camera, uploads wormTex, sets mesh visible, pushes uniforms, then
   awaits beauty, depth, and prepass whenReady in that order. Wake
   and crystal warm-ups are the template. A seeded spine off screen
   or behind the camera risks a pipeline that compiled its module
   while rasterising zero fragments into the prepass target, moving
   pipeline build cost onto first spawn.
3. depthPass.warmUp awaits the worm prepass material a second time
   through the registry pairing. Harmless, house pattern.
4. Three warm frames in main.js rasterise the seeded worm through
   beauty, shadow, and prepass targets.
5. finishWarmUp step, crystal style: after warm frames, restore the
   shipped spawn state. Hidden worm sets isVisible false, buried worm
   returns underground. Wake and crystal rely on isVisible false
   removing the mesh from the prepass render list, and the worm
   inherits that behaviour with zero extra code.
6. Mesh flags from 7a stay: alwaysSelectAsActiveMesh true and
   doNotSyncBoundingInfo true, wake and crystal style, because CPU
   bounds describe the lattice while the GPU spine decides the true
   extent. Frustum culling against lattice bounds could drop the
   prepass draw while beauty draws, or the reverse.

## 5. Pre-push checklist

- 7a beauty gate and 7b shadow gate passed, hashes recorded.
- wormDepth attribute, uniform, sampler, and include lists copied
  into 7c with only the matrix name changed.
- Every geometry uniform has a JS list entry and a setter, static at
  registration or dynamic in _pushUniforms. SNOWFLOW_NOTES uniform
  rule, checked name by name against the WGSL declarations.
- Spine seed finite, dt 0 hold verified in code read, shader
  denominators floored, banned-word grep clean.
- Build passes, console free of WGSL errors during boot warm-up.
- Diff touches four files only: wormPrepass.vertex.wgsl new,
  registry.js two lines, worm.js register plus sync plus warm-up,
  main.js one line.

## 6. Screenshot gate criteria, Anthony Chrome

Player POV screenshots decide, per SNOWFLOW_NOTES. Build success and
HUD prove nothing. Capture at default settings, TAA and DoF on:

1. Boot and title: loading completes, SANDWORM title over sand dunes,
   golden ridges, hooded character, footprint track, zero black
   scene. This frame also proves warmUp compiled the prepass pipeline
   behind the loading screen.
2. Worm broadside at character distance, camera still for two
   seconds: body sharp, silhouette clean against dune and sky, zero
   halo fringe, zero double edge, sand detail behind the body stable.
3. Worm moving across frame with W held: zero ghost trail behind the
   body, zero smear band at the trailing silhouette, character and
   track stay readable.
4. Character in front of worm, then worm between camera and
   character: correct occlusion both ways, character edge clean
   against hide, hide edge clean against character.
5. Worm close foreground inside 3 m: near DoF softening on the body,
   character at focus stays sharp, zero blurred bleed onto character
   or near sand.
6. Worm far past 130 m against sky and ridge: gentle far softening
   matching dunes at the same distance, zero full-blur decal look,
   zero light shaft leaking through the body silhouette toward the
   sun side.
7. Mouth interior facing camera: funnel and teeth occlude correctly,
   interior depth holds, zero see-through sorting artefacts, zero
   shaft or blur leak through the mouth opening.
8. Hidden or buried state, then spawn: zero phantom occlusion, zero
   dark or blurred worm-shaped region in sand or sky before spawn,
   clean appearance on spawn with zero hitch frame.
9. Freeze and title hold: freezeTime on, or title held ten seconds,
   then release. Scene stays live, worm pose holds, zero black frame,
   zero NaN collapse after release. This shot tests the dt 0 guard.
10. Resize mid-scene: depth target resizes with the frame, edges stay
    registered, zero offset halo after resize.
11. Same-pose comparison against the 7b gate frame: beauty shading
    unchanged, differences confined to post edges, blur, and shafts
    around the body. Any beauty change means scope leaked.

Fail signs naming the cause: black scene points at NaN view matrix or
compile rejection in warmUp. Halo fringe points at depth and beauty
shape mismatch, usually a missing geometry uniform. Ghost trail
points at missing or stale depth. Full blur on a near worm points at
sky depth across the body. Shaft through the body points at missing
registration or a hidden mesh still writing depth.

## 7. Revert point

7c is one commit on top of the 7b gate commit. Record the 7b hash in
PROGRESS.md before pushing 7c. Revert is git revert of the single 7c
commit, restoring four files: delete wormPrepass.vertex.wgsl, remove
two registry lines, remove registerPrepass plus sync plus warm-up
lines in worm.js, remove one main.js line. depthPass, post chain, and
shared fragment carry zero 7c changes, so revert returns the exact 7b
frame with worm beauty and shadow intact and prepass absent. Any gate
failure reverts first and diagnoses second, per safe diff rules.
