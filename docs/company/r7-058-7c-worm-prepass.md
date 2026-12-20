# R7-058 Step 7c: worm depth prepass, revert planner note

Role: revert planner. Source files untouched. Gate state at writing: Step 2b
palette trim plus Step 3 UI reskin PASSED in Anthony Chrome (sand dunes,
golden ridges, hooded character, footprint track, no black scene). Step 4a
stillsuit palette pushing now, Steps 5 and 6 behind it, Step 7 worm slices
after. This slice lands only after 7a worm beauty and 7b worm shadow each
pass their own screenshot gate. Sibling note r7-052 covers the diff author
view; this note covers how we back out cleanly when 7c breaks.

Verdict: 7c is additive and revert-friendly by construction. One new vertex
shader, two registry lines, one registerPrepass method on the worm class,
one registration line in main.js. depthPass.js and postChain.js stay
byte-identical. A single-commit revert therefore restores the 7b green state
with zero merge surface. The planning work is naming the failure signatures
in advance so the revert call takes seconds at the gate.

## Teach-back: the original depth prepass

### The pass, src/render/depthPass.js

- One RenderTargetTexture named scenePrepass, full render size, RGBA16F,
  nearest sampling, clamp wrap, own depth buffer, refreshed every frame.
- Channel r: linear view depth in metres, carried as clip-space w through a
  varying. Channel g: specular mask, 0 matte, 1 mirror ice, read only by
  SSR. Channels b and a spare.
- Clear colour (9000, 0, 0, 1), DEPTH_FAR = 9000, beyond the far plane.
  Sky pixels read as nothing-here to every consumer. Frozen value.
- Nearest sampling is load-bearing. Bilinear taps across a silhouette return
  a depth belonging to neither surface, and consumers reconstruct position
  from this texture.
- The constructor pushes the target into scene.customRenderTargets. Babylon
  renders custom targets in registration order, so creation order in main.js
  is the scheduling: shadow cascades, then depth prepass, then beauty.
- registerCaster(mesh, material) appends the mesh to rtt.renderList, binds
  the material via setMaterialForRendering, appends the material to
  this.materials. The two arrays stay index-aligned. warmUp() pairs
  materials[i] with renderList[i] and runs whenReady on each pair behind the
  loading screen. main.js calls depthPass.warmUp() after terrain, figure,
  spray, wake, spells and sky warm-ups, before the post passes, then renders
  three real frames before loading.done().
- Babylon DepthRenderer plays no role. CPU geometry here is lattice indices;
  placement happens in vertex shaders. Each caster registers the vertex
  program it actually draws with. The worm inherits that sentence unchanged.

### The casters, one recipe repeated

Every caster: ShaderMaterial with shaderLanguage WGSL, backFaceCulling =
false, a registerPrepass(depth) method on the owning class, one line in
main.js, per-frame uniform sync beside the beauty material sync.

| Caster | main.js line | Vertex | Fragment | Placement source |
|---|---|---|---|---|
| Terrain | depthPass.registerCaster(terrain.mesh, terrain.makePrepassMaterial()) | terrainPrepass | shared prepass | clipmap, heightfield, deformation includes |
| Character body | figure.registerPrepass(depthPass) | charPrepass | shared prepass | skinPoint, snowCharSkin include |
| Character cloth | same call, second spec | clothPrepass | shared prepass | sampleCloth, same include |
| Wake | wake.registerPrepass(depthPass) | wakePrepass | own wakePrepass | wakePoint, snowWake include, erosion discard mirrored |
| Crystals | spells.registerPrepass(depthPass) | crystalPrepass | shared prepass | crystalPoint, snowCrystal include, vMask = 1.0 |

Deliberate exclusions teach as much as inclusions. Fur stays out: a 22-shell
alpha-tested pass buys a fuzzier hood rim at real cost. Spell water stays
out: translucent and refractive, so a depth for it would tell consumers the
sand behind it is absent. Spray stays out. The worm is opaque, solid and
large, so it belongs in, on the wake argument: the largest moving object in
frame needs its depth for temporal reprojection and for occluding what sits
behind it.

### The shared fragment, src/shaders/prepass.fragment.wgsl

Two varyings in, one vec4 out: color = vec4f(vViewZ, vMask, 0.0, 1.0).
Every prepass vertex shader ends the same way: clip = viewProjection *
vec4f(world, 1.0), vViewZ = clip.w, vMask set per caster, position = clip.
The wake alone carries its own fragment because its beauty pass erodes
texels with discard, and the prepass mirrors that discard exactly. That
mirroring rule is the one the worm must obey if its beauty shader discards
anything, for example segments sunk under the sand surface.

### TAA interaction, src/post/postChain.js and post/taa.fragment.wgsl

- PostChain.update runs after the rig moves and before scene.render(). It
  records the unjittered view-projection for reprojection, writes the
  subpixel jitter into projection elements m[8] and m[9], then freezes the
  projection matrix. Prepass and beauty both read scene.getTransformMatrix()
  at render time, so both rasterise through the identical jittered matrix.
  A worm prepass material declaring viewProjection gets this for free. A
  worm prepass computing its own matrix from uniforms would break the
  agreement and produce a one-subpixel halo on every worm edge.
- TAA reprojection is depth-based. The shader samples depthTex.r, rebuilds
  world position, projects through prevViewProj, fetches history. There are
  no motion vectors anywhere in the chain. A fast worm therefore gets
  history rejection from the neighbourhood clip at its silhouette, same as
  the wake today. Correct worm depth keeps that rejection tight to the
  silhouette. Missing worm depth reprojects worm pixels using terrain depth
  behind them, smearing sand-coloured history across the body. Stale worm
  depth, one frame behind the beauty pass, smears a rim one frame wide.
- TAA guards history with a NaN check because a NaN survives a clamp. Depth
  NaN is worse: reprojection maths goes NaN, prevUV goes NaN, and the
  guards return current colour, so the visible symptom is shimmer and lost
  accumulation on the worm rather than a black frame. Still a gate fail.

### DoF interaction, post/dof.fragment.wgsl

- Focus distance is rig.distance, the spring arm length to the character,
  eased in PostChain.update and passed from main.js as
  post.update(dt, character.streak01, rig.distance). The focal plane tracks
  the character, always. Riding the worm later moves the arm, and focus
  follows through existing wiring with zero 7c changes.
- Near ramp: smoothstep(focus * 0.55, focus * 0.16, z). A worm body passing
  between camera and character inside roughly half the arm length picks up
  near blur. That is correct photographic behaviour and a gate screenshot
  must confirm it reads as depth rather than smear.
- Far ramp is absolute metres: FAR_START 130, FAR_FULL 620. A worm at
  20 to 80 metres stays sharp. A distant worm past 130 metres softens with
  the dunes around it. Sky depth 9000 returns coc 1.0 through isBackground.
- Gather weighting uses each tap's own coc, so a sharp worm against blurred
  dunes keeps a clean edge, provided worm depth is present and exact. Worm
  depth absent means worm pixels take dune depth, the gather treats the
  body as background, and background blur bleeds across the silhouette.

### Other consumers, briefly

Light shafts test occlusion along depth, so worm depth lets a breached worm
cut the shafts correctly; absent depth leaks light through the body. SSR
reads the mask channel and early-outs where it is zero, so the worm writes
vMask = 0.0 and costs SSR nothing. Any non-zero mask value invites mirror
reflections marching across worm skin. That is a one-character bug with a
loud screenshot signature.

## Exact proposed diff for Step 7c

Four files, one commit, additive only. Assumes 7a landed a worm class with a
beauty mesh, a placement include shared by beauty and shadow vertex shaders
(the snowWake pattern), and a data texture or uniform set driving placement.
Names below follow existing conventions; adjust the include name to whatever
7a actually shipped, keeping the structure identical.

1. New file src/shaders/wormPrepass.vertex.wgsl. Mirrors charPrepass shape:

```wgsl
// Depth-prepass vertex shader for the worm. Same placement call as the
// beauty pass and the shadow pass, from the same include.

#include<snowWorm>

attribute position: vec3f;   // lattice indices, same layout as beauty

uniform viewProjection: mat4x4f;
// plus exactly the placement uniforms the beauty vertex declares,
// copied name for name, type for type

var wormTex: texture_2d<f32>;
var wormTexSampler: sampler;

varying vViewZ: f32;
varying vMask: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let world = wormPoint(wormTex, vertexInputs.position);
    let clip = uniforms.viewProjection * vec4f(world, 1.0);
    vertexOutputs.vViewZ = clip.w;
    vertexOutputs.vMask = 0.0;
    vertexOutputs.position = clip;
}
```

   If the 7a beauty fragment discards (buried segments, mouth interior
   fade, anything), this slice instead adds wormPrepass.fragment.wgsl
   mirroring that discard with the same varyings, following wakePrepass.
   Decision comes from reading the 7a fragment, recorded in the commit
   message either way.

2. src/shaders/registry.js, two lines beside the crystal prepass entries:
   one import of wormPrepass.vertex.wgsl?raw, one entry
   wormPrepassVertexShader in the shader map. Naming convention is strict:
   Babylon resolves vertex name wormPrepass to wormPrepassVertexShader and
   fragment name prepass to prepassPixelShader.

3. Worm class, registerPrepass(depth) method following crystals.js lines
   164 to 179: ShaderMaterial named wormPrepass, vertex wormPrepass,
   fragment prepass, attributes copied from the beauty material, uniforms
   viewProjection plus the placement uniforms, samplers copied from beauty,
   shaderLanguage WGSL, backFaceCulling = false, texture and constant
   uniforms set once, this.prepassMat stored, depth.registerCaster called
   exactly once. Plus per-frame sync: every uniform the beauty material
   receives in update also lands on prepassMat in the same function, the
   wake.js lines 647 to 649 pattern. Plus a whenReady entry in the worm
   warmUp, matching wake and crystal owners, even though depthPass.warmUp
   also covers it; double warm-up is the house pattern and harmless.

4. src/main.js, one line after spells.registerPrepass(depthPass):
   worm.registerPrepass(depthPass); Registration order inside the prepass
   render list follows main.js order, terrain first, worm last. The RTT has
   its own depth buffer and materials depth-test by default, so draw order
   among opaque casters is a performance detail, with terrain first letting
   buried worm segments lose the depth test against sand correctly.

Explicitly untouched: src/render/depthPass.js, src/post/postChain.js, every
post shader, settings, sky, sun, exposure. Any diff touching those files is
out of slice and stops at review.

## Risks, ranked, with failure signatures

1. Placement divergence between beauty and prepass vertex code. Top risk.
   Copying placement maths into the prepass shader instead of calling the
   shared include guarantees eventual drift. Signature: halo or double edge
   on the worm silhouette, TAA shimmer at rest, DoF edge bleed, shafts
   leaking along one side. Prevention: one include, one placement function,
   three callers (beauty, shadow, prepass). Reviewer checks the include
   line exists and no placement maths lives in the prepass file.
2. NaN entering through worm spine data. An uninitialised data texture, a
   zero-length segment tangent normalised in the placement function, or a
   dt of 0 upstream in worm update (the black-scene root cause from
   SNOWFLOW_NOTES) puts NaN into world position, then clip.w, then
   vViewZ. NaN depth poisons TAA reprojection and DoF coc on worm pixels,
   and NaN vertices can rasterise unpredictably across drivers. Prevention:
   spine texture initialised before warmUp frames, worm update guarded
   against dt 0 exactly as the controller now is, degenerate-segment guard
   inside the shared placement function so beauty, shadow and prepass share
   the protection. Signature at gate: worm shimmers, flickers, or vanishes
   in patches while terrain and character stay clean.
3. Reserved WGSL words as identifiers. Banned list from SNOWFLOW_NOTES:
   patch, filter, pass, sample, type, match, move, final, common. Worm
   code tempts sample and pass as variable names. Signature: terrain-style
   compile failure, warmUp rejects, boot hangs on the loading screen or
   falls into the boot catch. That signature means full revert first,
   diagnosis second, on a branch.
4. Uniform list mismatch. Every uniform declared in WGSL needs a JS list
   entry and a setter; every sampler needs setTexture. A missing entry
   compiles clean in some paths and binds garbage or zero in others.
   Signature: worm depth frozen at spawn pose, collapsed to a point, or
   offset from the beauty body while the body itself moves correctly.
   Prevention: diff the uniform and sampler lists against the beauty
   material side by side during review; they differ only by viewProjection
   replacing beauty-only lighting uniforms.
5. Stale per-frame uniforms. Beauty sync updated, prepass sync forgotten.
   Signature: depth lags the body by a frame or by a state change, visible
   as a trailing rim during fast breach and clean at rest. Prevention: one
   sync function writing both materials, never two call sites.
6. warmUp pairing breakage. depthPass.warmUp pairs materials[i] with
   renderList[i]. Registering the worm material without its mesh, or the
   mesh twice with one material, misaligns every later pairing. In 7c the
   worm registers last, so misalignment damage stays contained, and the
   rule still holds: exactly one registerCaster call per mesh and material
   pair. Signature: whenReady compiling against the wrong mesh, boot stall,
   or a pipeline compiling inside the first render frame as a hitch.
7. Stock materials sneaking in. StandardMaterial or DepthRenderer for the
   worm would repeat black-scene cause 3: no stock lights in scene, no
   whenReady gate, first compile inside a render frame. Rule stands: custom
   WGSL ShaderMaterial only, warmUp gated.
8. vMask typo. Writing 1.0 by copying crystalPrepass invites SSR marching
   across the worm. Signature: reflective streaks on worm skin near
   crystals or water. Prevention: vMask = 0.0, reviewer eyeballs the line.
9. Buried-segment depth. If beauty hides submerged segments by position
   alone, terrain drawn earlier in the render list wins the depth test and
   the prepass stays correct. If beauty hides them by discard or alpha,
   the prepass needs the mirrored discard from the diff section, otherwise
   invisible worm body occludes shafts and bends DoF under the sand.
   Signature: light shaft cut or blur patch on empty sand where the worm
   runs buried. Gate screenshot 4 below hunts exactly this.
10. Cost. One extra draw of the worm lattice at full resolution into a
    half-float target. Worm lattice size comes from 7a; if 7a ships a heavy
    lattice, 7c triples its vertex cost across beauty, shadow and prepass.
    Watch frame time in the overlay at the gate; a regression here is a 7a
    lattice decision, and reverting 7c only masks it.

## Revert plan

Before landing:

- Record the 7b green commit hash in PROGRESS.md in the same push that
  announces 7c, before the 7c commit itself. That hash is the revert point.
  Current known greens for orientation: Step 2b cbfb94a, Step 3 86ed9a8,
  Step 4a c0f3038, Step 5 eb53fd1. The 7c revert point will be the 7b gate
  commit, whatever its hash, named in PROGRESS.md at landing time.
- Land 7c as exactly one commit containing the four files above and nothing
  else. No drive-by fixes, no palette nudges riding along. One commit is
  what makes the revert one command.

At the gate, decision rules in order:

- Boot hang, black scene, loading screen stuck, console compile error:
  full revert immediately, no debugging on main. Command:
  git revert <7c-commit> then push, then parent re-screenshots to confirm
  the 7b green frame returns. Diagnosis happens offline against the
  reverted commit diff. Prime suspects in order: reserved WGSL word,
  uniform mismatch, warmUp pairing.
- Scene renders, worm beauty correct, prepass artefacts only (halo, shaft
  leak, DoF bleed, SSR streaks): first move is the one-line kill switch,
  commenting worm.registerPrepass(depthPass) in main.js, pushed as its own
  tiny commit. The worm leaves the prepass, beauty and shadow stay, and the
  game returns to the known 7b visual state with TAA and DoF treating worm
  pixels as terrain depth, which is the pre-7c behaviour already gated.
  Then fix forward on a branch and re-land 7c whole. The kill switch commit
  also serves as the A/B comparison frame for diagnosing the artefact.
- Frame-time regression alone: kill switch first, measure, then decide
  whether the lattice or the slice is at fault before any full revert.

After any revert or kill switch: PROGRESS.md gains one line naming the
reverted hash, the failure signature seen, and the new gate state. The
screenshot that failed stays attached to the record. Re-landing requires a
fresh gate pass with the full screenshot set below, plus one extra shot
reproducing the original failure framing, now clean.

What revert never touches: palette steps, UI reskin, stillsuit, wake and
spell recolours sit in earlier commits and survive any 7c backout untouched.
That isolation is the payoff of the one-system-at-a-time rule.

## Screenshot gate criteria

All shots player POV in Anthony Chrome, worm visible in each, HUD live.
Compare against the 7b green shot at matched framing where possible.

1. Boot and title: loading completes, SANDWORM title, dunes and character
   render, no black scene, no stuck boot bar. Proves warmUp compiled the
   new pipeline behind the loading screen.
2. Worm breached beside the character, camera still, two frames seconds
   apart: silhouette edge clean in both, no shimmer, no halo, body sharp.
   Proves placement agreement and TAA accumulation on worm depth.
3. Worm moving across frame or camera panning fast past the worm: history
   rejection tight to the silhouette, no sand-coloured smear across the
   body, no trailing rim. Proves depth freshness and per-frame sync.
4. Worm body between camera and character, plus a buried stretch crossing
   empty sand: foreground body takes mild near blur, character stays the
   sharp subject, empty sand over the buried stretch shows no shaft cut
   and no blur patch. Proves DoF near ramp and buried-segment handling.
5. Worm distant, past roughly 130 metres, against dunes: body softens with
   the terrain around it, edge stays clean against sky and ridge. Proves
   far ramp agreement.
6. Crystal spell cast near the worm with SSR on: reflections stay on ice,
   worm skin shows no reflective streaks. Proves vMask = 0.0.
7. Overlay frame time visible in one shot, compared with the 7b shot:
   no regression beyond noise. Proves cost stays inside budget.

Fail conditions, any one blocks the gate: black scene or boot hang, worm
invisible or collapsed in beauty, silhouette halo or shimmer at rest, smear
in motion, blur patch on empty sand, reflections on worm skin, frame-time
jump. Each maps to a named risk above and to a revert move already decided.

## Summary for the parent

7c is a four-file additive slice with a one-command revert and a one-line
kill switch. Land it alone, record the 7b hash first, gate on the seven
shots. Top risk is placement divergence between beauty and prepass vertex
code; the shared include is the prevention and the review check.
