# r7-059 Step 7c worm depth prepass, cross-check against r6

Role: cross-checker. Sources read fresh: SNOWFLOW_NOTES.md, PROGRESS.md,
src/render/depthPass.js, src/shaders/prepass.fragment.wgsl, the terrain,
char, cloth, wake and crystal prepass vertex shaders, registerPrepass in
character.js, surfWake.js, crystals.js and spellSystem.js, main.js boot
order, postChain.js jitter and depth consumers, taa and dof fragment
headers, postCommon.wgsl, and the r6 worm notes r6-b-05, r6-c-05, r6-d-05,
r6-e-05, r6-f-05, r6-g-05, r6-orig-05, r6-orig-15, r6-orig-25.
No source files edited. Gate state at writing: Step 2b plus Step 3 passed
in Anthony Chrome, Step 4a pushing, Step 7 slices still ahead.

## Verdict

Approve 7c as planned in r6-d-05 and r6-orig-05, with one correction
applied to r6-c-05 and r6-e-05. Those two notes describe the prepass
vertex shader as reading position only with a viewProjection uniform.
That shape fails for the worm. The worm lattice position attribute holds
station index, ring index and zero, per the r6-d-05 lattice design. A
position-only prepass would rasterise that index lattice near the world
origin and write depth for a surface nobody sees. Every consumer would
then integrate against wrong depth at the worm silhouette. The correct
shape copies wake and crystal practice: call the same placement function
the beauty pass calls, with the same uniforms and sampler, and write
clip.w plus a zero mask. r6-d-05 already states this shape. Follow
r6-d-05. Treat the r6-c-05 and r6-e-05 prepass rows as superseded.

Slice numbering also splits across r6. r6-b-05, r6-d-05, r6-e-05 and the
r6-orig notes call prepass 7c, with 7a beauty and 7b shadow. r6-c-05,
r6-f-05 and r6-g-05 insert a builder slice and call prepass 7d. This
note uses the task numbering: 7c equals prepass. The CEO should pin one
numbering in PROGRESS.md before the 7a commit lands, so gate shots and
revert instructions name the same slice everywhere.

## Teach-back: original depth prepass

DepthPass in src/render/depthPass.js owns a custom render target named
scenePrepass, RGBA16F, nearest sampling, clamp wrap, depth buffer on,
clear colour red channel DEPTH_FAR 9000. It pushes itself into
scene.customRenderTargets at construction. main.js constructs it after
the shadow system and before terrain, so registration order gives the
schedule: shadow cascades, then prepass, then beauty. The file header
explains why Babylon DepthRenderer stays unused: no scene surface has
CPU geometry matching its drawn shape. Terrain vertices come from the
clipmap shader, the body skins from a transform texture, the wake
evaluates a spine lattice, crystals grow from a curve. Each caster
therefore registers the vertex program it truly draws with.

Channels: r holds linear view depth in metres, taken from clip-space w,
which equals view-space z under perspective projection. g holds a
specular mask, 0 for matte surfaces and 1 for mirror ice. b and a stay
spare. Sky pixels keep the 9000 clear value. postCommon.wgsl mirrors
that constant as POST_FAR and isBackground tests z over half of it, so
sky reads as empty to every consumer with zero extra masking.

registerCaster(mesh, material) does three pushes: mesh into the target
renderList, material into setMaterialForRendering for that mesh, and
material into this.materials. DepthPass.warmUp walks materials and
awaits whenReady with the paired renderList mesh and false. The pairing
relies on both lists growing together inside registerCaster. One call
per mesh keeps that invariant. A second registration for the same mesh
would desync the pairing, so the worm registers exactly once.

The shared fragment prepass.fragment.wgsl declares varyings vViewZ and
vMask and writes vec4f(vViewZ, vMask, 0.0, 1.0). Terrain, char, cloth
and crystal vertex shaders all pair with it. Each one reproduces its
beauty placement exactly: terrain repeats clipmap placement, fine layer
and deformation from the same includes; char repeats skinPoint from
snowCharSkin; cloth repeats sampleCloth with panelParams; crystal
repeats crystalPoint. Each sets vViewZ to clip.w. Mask values: char 0,
cloth 0, crystal 1, terrain reads the deformation ice channel scaled by
falloff. The wake carries its own fragment, wakePrepass.fragment.wgsl,
because its eroded texels discard in beauty and must discard in depth
too, else a half-powder wall occludes as solid. The worm tube is solid
with zero discard in beauty, so the shared fragment fits and a private
fragment adds risk with zero gain.

Registration pattern per system, wake as the closest template:
registerPrepass(depth) builds a ShaderMaterial with WGSL language,
attributes ["position"], a uniforms list, a samplers list, sets
backFaceCulling false, binds the data texture, sets static float
uniforms once, stores this.prepassMat, then calls
depth.registerCaster(this.mesh, mat). Character registers two casters,
body and cloth, and leaves fur out. Spells register crystals only; the
translucent water body stays out because depth for a see-through medium
would erase the snow behind it for screen-space consumers. The worm is
opaque, so it belongs in, same reasoning as the wake header: largest
moving object in frame, temporal resolve needs its depth, and a body
standing on the field ought to occlude the trench beside it.

Per-frame uniform sync lives beside the beauty push. Wake lines 647 to
650 set wakeCount and wakeTime on prepassMat inside the same sync that
feeds depth materials. Static values, wakeCols and wakeRows, set once
at registration. Character and crystal need zero per-frame prepass
uniforms beyond the texture bind, since their placement reads texture
state alone. The worm design carries wormCount and wormTime as live
uniforms, so the worm copies the wake sync shape exactly.

Boot order in main.js: terrain registers at line 123 area, figure at
134, wake at 145, spells at 158. Warm-up phase later awaits each system
warmUp, then depthPass.warmUp, then post passes, then three real scene
renders behind the loading screen. DepthPass.warmUp therefore compiles
every registered prepass material even where a system warmUp also awaits
its own. Wake, character and crystal each await their prepass material
inside their own warmUp anyway, with a named label. That duplication is
the house pattern. It gives a failure label naming the system, and
whenReady in gpuUtil.js rejects after 25 seconds naming the label, so a
WGSL compile error surfaces on the loading screen with the culprit
named. Registration must happen before the warm-up phase begins. A
registration added after depthPass.warmUp would compile inside a play
frame, the exact failure the boot staging exists to prevent.

## TAA and DoF interaction

Jitter: postChain beginFrame recomputes the projection with a Halton
subpixel offset before scene.render, and the prepass plus beauty pass
both read scene.getTransformMatrix, so both receive the same jittered
matrix and depth lines up with colour to the subpixel. The contract for
the worm material is one line long: declare uniform viewProjection and
let Babylon bind the active camera matrix. Supplying a private matrix,
or an unjittered one, breaks the alignment and shows as silhouette
shimmer. r6 notes all keep viewProjection as the declared uniform.
Correct.

TAA: reprojection is depth-based with zero motion vectors, per the taa
fragment header. Static world geometry reprojects through depth. Small
fast high-contrast movers, character, wake and spray named there, fall
to neighbourhood clipping, which rejects stale history. The worm joins
that mover class. Its depth entry still earns its place three ways.
First, terrain pixels beside the silhouette reproject against terrain
depth, so dune history stops bleeding across the body edge. Second,
pixels the body newly covers carry body depth, so the clip test sees
the disocclusion and rejects the dune history underneath. Third, light
shafts march depth for occlusion, so the body can block shafts the way
the wake wall does. A missing worm entry would leave dune depth at body
pixels: TAA would smear dune colour over the hide during a carve,
shafts would shine through the body, and DoF would focus the body as
dune. That failure trio is the observable difference the gate checks.

DoF: focusDist tracks the character through the spring arm, near CoC
keys off that focal distance, far ramp runs 130 to 620 metres absolute,
background returns full far CoC. Worm consequences: head and rider
station sit near the character, so they stay sharp with the rider. A
head lunging toward camera inside half the focal distance picks up near
blur, which reads correctly for a near object. Tail stations far down
the dune soften with the far field. All of that needs true body depth
per pixel. Wrong depth from a position-only shader would blur or sharpen
the tube as whatever surface sits at index-lattice depth, a visible
decal look around the silhouette. Sample weighting by each sample own
CoC guards against background bleed, and that guard trusts depth too.

SSR: the mask channel gates the reflection march. Crystal writes 1,
terrain writes ice-channel values, everything matte writes 0. Worm hide
is matte, so vMask stays 0.0. Writing 1 would send the reflection pass
marching across the whole hide, costing frame time and painting ice
reflections on skin. Body depth still occludes reflections on ice
behind the body, since SSR reads depthTex for its march. Zero mask plus
true depth is the full correct contribution.

Settings defaults: taa, ssr, dof and showLightShafts all default true,
high preset keeps ssr and dof on. The gate therefore runs with every
consumer live by default, matching player conditions.

## Exact proposed diff, slice 7c

Precondition: 7a beauty tube and 7b shadow caster landed and passed
their gates, with lib/worm.wgsl include snowWorm exposing wormPoint,
spine texture wormTex, and live uniforms wormCount and wormTime, per
r6-d-05. If 7a lands with different uniform names, copy the beauty
vertex declarations into the prepass vertex verbatim. Name parity with
beauty is the rule; the names below follow r6-d-05.

New file src/shaders/wormPrepass.vertex.wgsl, whole file:

    // Depth-prepass vertex shader for the worm body. Same wormPoint as
    // the beauty pass and the shadow pass, from the same include, so
    // depth describes the surface on screen.
    #include<snowWorm>

    attribute position: vec3f;   // (station, ring, zero)

    uniform viewProjection: mat4x4f;
    uniform wormCount: f32;
    uniform wormCols: f32;
    uniform wormRows: f32;
    uniform wormTime: f32;

    var wormTex: texture_2d<f32>;
    var wormTexSampler: sampler;

    varying vViewZ: f32;
    varying vMask: f32;

    @vertex
    fn main(input: VertexInputs) -> FragmentInputs {
        let P = wormPoint(
            wormTex, uniforms.wormCount, uniforms.wormCols,
            uniforms.wormRows, uniforms.wormTime, vertexInputs.position
        );
        let clip = uniforms.viewProjection * vec4f(P, 1.0);
        vertexOutputs.vViewZ = clip.w;
        vertexOutputs.vMask = 0.0;
        vertexOutputs.position = clip;
    }

The wormPoint call signature must match the 7a beauty call argument for
argument. Adjust the argument list to the landed signature during
implementation and keep every other line as written.

Edit 1, src/shaders/registry.js imports. Old line:
import crystalPrepassVert from "./crystalPrepass.vertex.wgsl?raw";
New lines: that line, then
import wormPrepassVert from "./wormPrepass.vertex.wgsl?raw";

Edit 2, src/shaders/registry.js SHADERS map. Old line:
crystalPrepassVertexShader: crystalPrepassVert,
New lines: that line, then
wormPrepassVertexShader: wormPrepassVert,
Babylon resolves vertex name wormPrepass to wormPrepassVertexShader and
fragment name prepass to the existing prepassPixelShader. Zero new
fragment registration.

Edit 3, src/worm/wormBody.js, new method beside the shadow caster code:

    registerPrepass(depth) {
        const mat = new ShaderMaterial(
            "wormPrepass", this.scene,
            { vertex: "wormPrepass", fragment: "prepass" },
            {
                attributes: ["position"],
                uniforms: [
                    "viewProjection", "wormCount", "wormCols",
                    "wormRows", "wormTime",
                ],
                samplers: ["wormTex"],
                shaderLanguage: ShaderLanguage.WGSL,
            }
        );
        mat.backFaceCulling = false;
        mat.setTexture("wormTex", this.dataTex);
        mat.setFloat("wormCols", COLS);
        mat.setFloat("wormRows", ROWS);
        this.prepassMat = mat;
        depth.registerCaster(this.mesh, mat);
    }

ShaderMaterial and ShaderLanguage imports already exist in the module
from 7a. COLS, ROWS and this.dataTex names follow the landed 7a module;
match its constants exactly.

Edit 4, src/worm/wormBody.js uniform sync. Inside the same method that
pushes wormCount and wormTime to beauty and depth materials, add:

    if (this.prepassMat) {
        this.prepassMat.setFloat("wormCount", this._count);
        this.prepassMat.setFloat("wormTime", this._clock);
    }

Edit 5, src/worm/wormBody.js warmUp. After the depth material awaits
from 7b, add:

    if (this.prepassMat) {
        await whenReady(this.prepassMat, "worm prepass", [this.mesh, false]);
    }

Edit 6, src/main.js. Old line, from 7a: worm construction after
wake.registerPrepass(depthPass);
New lines: construction line, then worm.registerPrepass(depthPass);
Registration sits far ahead of the warm-up phase, so depthPass.warmUp
covers the material behind the loading screen.

Zero edits to depthPass.js, postChain.js, prepass.fragment.wgsl,
settings, terrain, wake, spells. Sun, exposure and palette stay frozen.
One extra draw of roughly 1,650 verts into an existing target. Frame
cost rounds to zero beside the terrain clipmap.

## Risks

NaN: the prepass adds zero dt handling and zero division. Its NaN
exposure arrives through the spine texture and the live uniforms. A NaN
station centre makes clip.w NaN, writes NaN depth, and TAA history can
carry NaN forward across frames; the taa header warns one NaN in
history propagates for the session. Defence stays where r6 put it, in
7a: clamped dt, finite checks before upload, last good frame kept,
mesh hidden on nonfinite controller values. 7c review checks those
guards exist in landed 7a code before approving registration. A second
guard worth one line in review: wormCount and wormTime pushed to
prepassMat come from the same fields beauty reads, so the two passes
can never disagree about which spine state they drew.

Reserved WGSL words: banned identifiers per SNOWFLOW_NOTES are patch,
filter, pass, sample, type, match, move, final, common, and varying
outside Babylon dialect. The proposed shader declares P, clip and the
house varying names vViewZ and vMask, all safe. Keep future edits clear
of a local named sample or pass. The patch incident already cost one
black scene; this slice introduces one small shader, so a reserved word
here would reject warmUp with label worm prepass or prepass:wormPrepass
and stop at the loading screen, loud and attributable.

warmUp: two layers cover the material, worm.warmUp with its own label
and depthPass.warmUp walking every registered caster. The failure mode
to guard is ordering. Register after the warm-up phase and the pipeline
compiles inside a play frame, risking the freeze pattern from the black
scene audit. Edit 6 places registration at construction, mirroring wake
line 145. Reviewer check: grep registerPrepass in main.js and confirm
the worm line sits with the other four registration lines, ahead of
PostChain construction.

Stock materials: zero StandardMaterial anywhere in this slice.
ShaderMaterial with ShaderLanguage.WGSL only, matching every existing
caster. The scene runs zero stock lights, so a stock material would
shade black and compile late. Nothing in 7c tempts that path.

Uniform drift: JS uniforms list, WGSL declarations and setter calls
must agree as three copies of one contract. The list in Edit 3, the
declarations in the new shader and the setters in Edits 3 and 4 carry
identical names. viewProjection needs zero setter; Babylon binds it.
wormCols and wormRows set once at registration, wake style. A missing
wormTime setter leaves depth one clock behind beauty, which shows as a
halo trailing the moving tube and TAA ghosting at the silhouette. Gate
shots during a carve exist to catch exactly that.

Visibility: one mesh serves beauty, shadow and prepass lists. Hiding
the mesh for a nonfinite frame or a debug toggle must hide all three
draws together. Wake setEnabled relies on mesh.isVisible governing its
prepass entry the same way. Gate includes one toggle check confirming
zero ghost occlusion remains where the body stood.

Mask error: vMask 1.0 by copy-paste from crystalPrepass would light the
SSR march across the hide. Reviewer greps the new shader for vMask and
confirms 0.0. One character, large symptom.

## Screenshot gate criteria

Player POV in Anthony Chrome, default settings, post chain on. Build
success and HUD state count for zero; the frame decides.

1. Loading completes. Boot bar reaches the end with zero stall at
   compiling pipelines. Console holds zero WGSL errors and zero
   whenReady rejections. A rejection naming worm prepass fails the
   slice at the loading screen, before any screenshot.
2. Still frame beside the body: tube renders lit, hide shading matches
   the 7b gate shot, silhouette edge clean against dune and sky, zero
   halo fringe, zero black frame, zero smeared band along the back.
3. Moving frame during a carve with W held: TAA holds the silhouette,
   zero dune-colour ghost trailing the tube, zero double edge on ring
   grooves, footprint track and wake still read behind the character.
4. Head near camera: head inside half the focal distance picks up mild
   near blur while the rider station and character stay sharp. Tail far
   down the dune softens with the far field. A razor-sharp near head
   beside a blurred dune, or a blurred rider station, fails the slice.
5. Looking toward the sun with the body crossing the light: shafts
   occlude behind the tube. Light shining through the body fails.
6. Crystal check where practical: cast Crystallise, place ice behind
   the body, confirm reflections occlude at the body edge and the hide
   itself shows zero mirror reflection.
7. Toggle check: hide the worm through its debug switch, confirm the
   dune behind renders clean with zero residual occlusion or smear,
   then restore.
8. Regression frame matching the Step 2b plus Step 3 gate composition:
   sand dunes, golden ridges, hooded character, footprint track, zero
   black scene. Character, cloth, wake and crystal depth behaviour
   unchanged, since 7c touches zero shared code.

Fail rule: any black frame, halo, ghost, shaft leak or console WGSL
error reverts 7c alone. Slices 7a and 7b stand proven underneath.

## Revert point

Fast kill, one line: delete worm.registerPrepass(depthPass); from
main.js. The shader file, registry lines and method park as dead code
and the scene returns to exact 7b behaviour, body visible with dune
depth at its pixels. Full revert: drop the 7c commit. Either path
leaves 7a beauty, 7b shadow, palette steps and boot order untouched.
Re-land after a fix repeats the full gate, since depth errors hide in
still frames and show in motion.
