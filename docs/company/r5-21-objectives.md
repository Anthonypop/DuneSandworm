# Employee 21, Objectives, Round 5 Study

Scope: read-only study of pristine material patterns in
`~/workspace/snowflow-reference`, the current broken
`src/game/objectives.js` (702 lines), prior maps `21-objectives.md` and
`r2-21-objectives.md`, and the round 3 audit `r3-31-main-debug.md`.
This note is the only file written. No code changed.

## Teach-back: how pristine materials work

One rule covers the whole reference scene: every material is a custom
`ShaderMaterial` with hand-written WGSL, and the scene carries zero stock
lights. Grep proof: 16 `new ShaderMaterial` constructions across
character, sky, shadows, terrain, crystals, water, spray and wake, zero
`StandardMaterial`, zero `PBRMaterial`, zero light objects. Main says it
in a comment and enforces it in code: "No stock lights: every material
here computes its own lighting" with `scene.ambientColor` set to black
(reference `src/main.js:97`, carried unchanged into Sandworm
`src/main.js:137`). Sun direction, sun radiance, sky harmonics, shadow
cascades and fog all reach shaders as plain uniforms pushed from JS each
frame. Lighting is data, never scene state.

Every construction follows the same recipe, visible in its smallest form
in spray (`src/vfx/particles.js:117`) and crystals
(`src/spells/crystals.js:98`):

1. `new ShaderMaterial(name, scene, { vertex, fragment }, options)` where
   the two names resolve through the shader registry. Registry entries
   are `<name>VertexShader` and `<name>PixelShader` in
   `ShaderStore.ShadersStoreWGSL`, filled by `registerShaders()` before
   any material exists. The Sandworm registry diff against pristine is
   exactly the four worm entries, so adding a shader pair is a known,
   reviewed move in this codebase.
2. Options declare `attributes`, `uniforms`, `samplers` and
   `shaderLanguage: ShaderLanguage.WGSL`. The uniforms list is a
   contract: Babylon auto-binds `world`, `worldView`,
   `worldViewProjection`, `view`, `projection` and `viewProjection` when
   they appear in that list (verified in the installed
   `shaderMaterial.pure.js`, `bindOnlyWorldMatrix` and `bind`). Pristine
   systems mostly place vertices in world space inside the shader and
   declare only `viewProjection`. A marker mesh that moves by
   `position`, `scaling` and `rotation` instead declares
   `worldViewProjection` and Babylon supplies the mesh transform. That
   single fact is what makes the objectives conversion small.
3. Alpha materials add three lines together, always as a set: option
   `needAlphaBlending: true`, then `mat.alphaMode =
   Constants.ALPHA_COMBINE`, then `mat.needAlphaBlending = () => true`.
   Spray carries the comment explaining the belt and braces: ShaderMaterial
   decides blending from `alpha` and its option flag, and the override
   makes it unambiguous across versions. Alpha materials that must depth
   test against the opaque scene also set `mat.disableDepthWrite = true`
   (spray, sky). Note the property name: ShaderMaterial uses
   `disableDepthWrite`, where StandardMaterial used `depthWrite = false`.
   Copying the old spelling across silently does nothing.
4. Rendering groups carry the pass order: sky 0, opaque scene 1, alpha
   blended 2, with depth clearing between groups disabled in main so
   group 2 depth tests against group 1. Objectives already follow this
   (cores and shards in 1, halos, beacons, rings, burst ring and flash
   in 2). That part of the broken file is correct and stays.
5. Uniform values are pushed from JS with `setFloat`, `setVector3`,
   `setVector4`, `setColor3`, `setTexture`. The setters store the object
   reference, and bind reads it fresh each frame, so a preallocated
   `Vector4` mutated in place per frame costs zero allocation and needs
   no repeated setter call. Pristine code does exactly this with its
   cascade split vectors.

## What objectives does today, and where it breaks the pattern

The game logic is sound and prior rounds proved it headless: five blooms,
collect radius 7 m, 12 spice in 120 seconds, staggered first scatter,
respawn cone, recycle strays, burst pool, win gold lift, timeup dim.
None of that needs to change. The break sits in one factory,
`_glowMaterial` at `objectives.js:279`, plus two missing pieces around
it:

- It builds `StandardMaterial` with `disableLighting = true`, black
  diffuse and specular, colour in `emissiveColor`, alpha plus
  `depthWrite = false` for translucent parts. That is a new pipeline
  family inside a scene where every other pipeline is custom WGSL. The
  only other user is `src/game/props.js:80`, same pattern, same risk.
  Round 1 chose this knowing the scene had no lights, and the emissive
  trick does produce the right colour on paper. The cost is everything
  around the colour: a stock effect variant Babylon must compile, with
  defines driven by lights, fog and alpha state that no pristine system
  ever exercised on this engine path.
- Count the instances: 5 blooms times 4 materials plus 4 bursts times 3
  materials equals 32 StandardMaterials over 60 meshes. Per-bloom
  materials exist for a good reason from round 2, each pulse runs its
  own phase and the nearest bloom outshines the rest. The count itself
  is fine. The family is the problem.
- There is no `warmUp` method, and main never calls `whenReady` on any
  of the 32 materials. They are constructed at `src/main.js:216`, after
  the post chain, and first compile inside the three warm-up
  `scene.render()` frames or later. In safe mode they are hidden before
  warm-up through the props toggle name loop (`main.js:244-245` plus the
  `spice`/`bloom` prefix match), so they compile live at toggle-on
  instead. Both paths violate the pristine warm-up contract below.
- Meshes sit at the world origin through warm-up. The constructor builds
  meshes then scatters marker records only (`objectives.js:152-153`);
  mesh positions are first written by `_animateMarkers` on the first
  `update()`. All five cores, halos, 42 m beacons and rings stack at
  spawn, point blank to the camera, through the three warm-up frames.
  The first loop frame fixes positions before rendering, so this poisons
  TAA history and the warm-up sanity check rather than the live frame.

## The safe marker material approach

Replace the factory internals, keep everything else. One tiny unlit WGSL
pair serves all 32 material instances, in two blend variants: opaque for
cores and shards, alpha for halos, beacons, rings, burst ring and flash.
Same shader text, same defines, so Babylon compiles one effect and two
pipeline states, exactly the spray and crystal shape. Colour above 1.0
passes straight through to the HDR target, so the round 2 pulse crest at
2.6 still feeds the bloom pass. No lights get added, ever: a stock light
would only serve stock materials, and the fix removes the stock family
instead of feeding it.

Vertex shader, `src/shaders/spice.vertex.wgsl`:

```wgsl
attribute position: vec3f;
uniform worldViewProjection: mat4x4f;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    vertexOutputs.position =
        uniforms.worldViewProjection * vec4f(vertexInputs.position, 1.0);
}
```

Fragment shader, `src/shaders/spice.fragment.wgsl`:

```wgsl
uniform glowColor: vec4f;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    fragmentOutputs.color = uniforms.glowColor;
}
```

Factory, replacing `_glowMaterial` internals while keeping its signature
and every call site:

```js
import { ShaderMaterial } from "@babylonjs/core/Materials/shaderMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector4 } from "@babylonjs/core/Maths/math.vector";

_glowMaterial(name, r, g, b, alpha) {
    const blended = alpha < 1;
    const mat = new ShaderMaterial(
        name, this.scene, { vertex: "spice", fragment: "spice" },
        {
            attributes: ["position"],
            uniforms: ["worldViewProjection", "glowColor"],
            shaderLanguage: ShaderLanguage.WGSL,
            needAlphaBlending: blended,
        }
    );
    if (blended) {
        mat.alphaMode = Constants.ALPHA_COMBINE;
        mat.needAlphaBlending = () => true;
        mat.disableDepthWrite = true;
    }
    // One preallocated vec4 per material. The setter stores the
    // reference and bind reads it each frame, so animation mutates
    // glow.x/y/z/w in place with zero allocation.
    mat.glow = new Vector4(r, g, b, alpha);
    mat.setVector4("glowColor", mat.glow);
    return mat;
}
```

One wrinkle to respect: burst ring and flash materials are built with
alpha 0, and their alpha animates up during a burst. The `alpha < 1`
test at build time correctly puts them in the blended variant, since 0
is less than 1. Core and shard materials build at alpha 1 and stay
opaque forever, which matches current behaviour where their alpha never
changes. The variant decision is therefore stable for the life of each
material, and no pipeline ever rebuilds mid-run.

Per-frame write mapping, a mechanical rename at six sites:

| Today | After |
|---|---|
| `coreMat.emissiveColor.copyFromFloats(i, i*gr, i*gb)` | `coreMat.glow.set(i, i*gr, i*gb, 1)` |
| `haloMat.alpha = v` plus emissive write | `haloMat.glow.set(1.1, ..., v)` |
| `beaconMat.alpha = v` plus emissive write | `beaconMat.glow.set(1.15, ..., v)` |
| `ringMat.alpha = v` | `ringMat.glow.w = v` |
| `burst.ringMat.alpha = 0.85 * fade` | `burst.ringMat.glow.w = 0.85 * fade` |
| `burst.flashMat.alpha = 0.65 * fade * fade` | `burst.flashMat.glow.w = 0.65 * fade * fade` |

Back face culling keeps its default true, matching the StandardMaterial
look the round 2 tuning was judged against. Pristine systems set it
false for closed solids with degenerate or inside-out cases (crystals,
worm throat); marker geometry has neither, and a transparent halo with
culling off would double-blend its far side and change the tuned alpha.
Depth write stays on for opaque cores and shards, off for blended parts,
groups stay 1 and 2, geometry, counts, phases and tuning constants stay
byte-identical. `Color3` and `StandardMaterial` imports leave the file.

Registry gets two lines in the worm pattern: import `spiceVert` and
`spiceFrag`, add `spiceVertexShader` and `spicePixelShader` entries.
Registration already runs before construction in main, so ordering is
free.

## Warm-up rules, as pristine states them

The contract lives in `src/core/gpuUtil.js` and every system obeys it:

1. Construction never implies readiness. Babylon compiles asynchronously;
   rendering early throws, and a WGSL error surfaces as a material that
   simply never becomes ready. `whenReady(obj, label, [mesh, false])`
   polls `isReady` per animation frame and rejects after 25 seconds with
   the label in the message, so a broken shader fails the boot screen
   loudly instead of blacking the live frame quietly.
2. Every material gets awaited, including depth and prepass variants,
   sequentially, behind the loading screen. Character, terrain, wake,
   crystals and worm all loop their full material lists. Objectives
   owes the same loop over its 32, each against one mesh that carries
   it. Shared effect text makes this cheap; the loop still runs so the
   guarantee is structural rather than assumed.
3. `isReady` builds the shader module only. The WebGPU render pipeline,
   meaning blend state, depth state and target formats, builds when a
   real triangle passes through it. Crystals and water state this
   explicitly: the warm-up instance is planted, forced visible, left
   standing through the three warm-up `scene.render()` frames in main,
   and retired afterwards by `finishWarmUp()`. Hiding it early moved a
   measured 156 ms compile onto the first cast. Spray and wake get away
   without stand-ins because their meshes always draw.
4. Warm-up state must be real state: uniforms pushed, positions written,
   visibility forced on. Worm rebuilds a straight body at the origin
   and reseeds after; crystals push uniforms before awaiting. A material
   warmed with stale uniforms or origin-stacked meshes proves little.
5. Main order is fixed: construct everything, warm every system, render
   three real frames, retire stand-ins, start the loop. A new system
   joins by adding one await in the warm-up block. Objectives was
   constructed in the game layer step and then skipped in the warm-up
   block, which is the whole bug in one sentence.

Applied to objectives: markers are real game objects, so they need no
stand-in and no `finishWarmUp`. They need positions before warm-up
(call `_animateMarkers(0, 0)` at the end of the constructor, or scatter
then animate inside `warmUp`), forced visibility during warm-up even in
safe mode, and one burst slot enabled so the blended burst state also
draws, or an explicit argument that burst ring and flash share blend
and depth state with halo, beacon and ring, so their pipeline already
exists once a halo draws. The shared-state argument is true for the
shader approach above. It was also true for StandardMaterial variants
in principle, which is why the missing warm-up alone may only cost a
hitch; the black frame needs a throw, covered next. Safest small move:
enable burst slot 0 at the first marker inside `warmUp`, hide it again
after the three frames through a `finishWarmUp` that main calls beside
`spells.finishWarmUp()`. That copies the crystal pattern exactly and
removes the argument from the critical path. Safe mode re-hides
objectives after warm-up frames, ideally through a real
`objectives.setVisible(on)` API replacing the name-prefix loop in main,
which round 3 already flagged as fragile naming luck.

## Black-scene verdict

Verdict: objectives is a prime suspect jointly with props, unproven
alone, and guilty of the contract violations regardless of the verdict.

For the prosecution: the symptom shape fits. HUD, compass and debug
panel update before `scene.render()` in the loop, so a throw inside
render leaves a live HUD over a dead canvas, matching the report. The
only new pipeline family in the scene is StandardMaterial, it first
compiles inside render with no warm-up, and safe mode hiding both users
of that family is precisely the experiment that splits new systems from
the original engine path. Round 3 ranked this first and the pristine
study strengthens it: nothing in the reference ever proves a stock
material effect compiles and binds cleanly beside this custom WGSL,
HDR post chain and rendering group setup.

For the defence: `disableLighting` with emissive colour is a legitimate
Babylon configuration, emissive values above 1.0 are legal, alpha and
depth settings in objectives are sane, meshes are small and correctly
grouped, no NaN source exists in the file, and a slow compile alone
produces late pop-in rather than a permanent black frame. The origin
stack through warm-up cannot black the live frame because the first
loop frame repositions everything before rendering. Construction
failures are caught and degrade to headless logic, so a mesh build error
would show a desert with no blooms, a different symptom entirely.

The witnesses that settle it, in order: safe mode frame (desert means
new systems, black means original path or settings), debug panel last
error line read before touching toggles, then props and spice toggle in
normal mode, then worm alone. Until those run on the failing machine,
the honest statement is that objectives plus props are the only systems
breaking a load-bearing pristine rule, and fixing objectives alone
leaves props carrying the same risk. Employee 22 owns that half; the
same spice shader pair can serve props flat colours later, since a
uniform colour is all those materials express, though props vertex
colour tinting would need one extra attribute and varying.

## Step 9 smallest plan

Principle: change the material family and the warm-up, touch nothing
else. Logic, geometry, tuning, API and main frame order stay as they
are. Four files, one of them main with two added lines.

1. New `src/shaders/spice.vertex.wgsl` and `src/shaders/spice.fragment.wgsl`,
   the exact text above, ten lines total.
2. `src/shaders/registry.js`: two imports, two entries, worm pattern.
3. `src/game/objectives.js`: swap imports, replace `_glowMaterial`
   internals, rename the six per-frame colour and alpha writes to
   `glow` writes, call `_animateMarkers(0, 0)` at constructor end, add
   `warmUp()` awaiting `whenReady` for all 32 materials against their
   meshes with markers forced visible and burst slot 0 standing at the
   first marker, add `finishWarmUp()` hiding that burst slot, add
   `setVisible(on)` flipping every marker and burst mesh. Public API
   and fields unchanged, so HUD, compass and restart wiring need zero
   edits.
4. `src/main.js`: `await objectives.warmUp()` inside the warm-up block
   before the three frames, `objectives.finishWarmUp()` beside
   `spells.finishWarmUp()`, safe mode re-hide after warm-up, props
   toggle calling `objectives.setVisible(on)` in place of the name loop.

Acceptance checks for whoever applies it: grep shows zero
`StandardMaterial` and zero `disableLighting` in objectives; boot with
`?safe=1` shows desert, toggling props on shows blooms with no hitch
and no console error; normal boot shows the five bloom chain at 45 to
156 m in the first presented frame with no origin stack flash; collect
one bloom and the burst ring, flash and shards fire; pulse crest still
blooms in post; headless logic test from round 2 still passes with scene
null, since `_buildMeshes` already guards and `warmUp` must no-op the
same way.

## Files touched

- `docs/company/r5-21-objectives.md` (this note) only. Pristine
  reference and game code untouched.
