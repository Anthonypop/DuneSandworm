# R5-20 Loading and Fallback: teach-back

Scope: pristine `~/workspace/snowflow-reference/src/core/loading.js`,
`src/core/gpuUtil.js`, and the `boot()` sequence in `src/main.js`, read
against prior maps `20-loading.md` and `r2-20-loading.md`. Study only.
The one file written is this note.

## The staged boot, taught back

The pattern is announce, yield, then work. Every `loading.phase(text, to)`
call sets the label and the bar first, then waits two animation frames
(`nextFrame()` is a double `requestAnimationFrame`) so the browser paints
the new stage before the heavy synchronous work after it blocks the main
thread. The bar value is a target claimed before the work runs, so each
stage reads as: jump to the fraction, stall there while the work happens,
jump again. Progress is monotonic through `Math.max(progress, to)`. The
pristine driver has no clamp and no stage memory; callers pass sane
fractions in rising order.

| Fraction | Pristine label | Work that runs after the label paints |
| --- | --- | --- |
| (none) | `initialising` in index.html | Module load, then the `navigator.gpu` check. Missing WebGPU calls `fail()` before any phase. |
| 0.05 | creating device | Build `WebGPUEngine`, await `engine.initAsync()`. Its own try/catch calls `fail()` and returns. Then caps check, scaling, resize listener, draw counter, GPU timing, `registerShaders()`. |
| 0.12 | building scene | `Scene`, clear colour, rendering-group depth rules, camera rig. |
| 0.20 | integrating atmosphere | Construct `Sky`, await `sky.solve()`, which waits on both LUT textures and bakes. Then shadows and the depth prepass are constructed with no new label. |
| 0.34 | baking heightfield | Construct `Terrain`, await `terrain.build()`: detail bake, height bake, aux bake, CPU readback, shadow height bounds. Register the terrain prepass caster. |
| 0.62 | placing character | The long unlabelled stretch: controller, figure, spray, contact, wake, spells, post chain, overlay, input. A throw anywhere here still shows the 0.62 label in pristine. Prior map 20 flagged this gap; Dune later added a 0.70 stage. |
| 0.78 | compiling pipelines | The whole warm-up sequence below. The bar sits at 78 percent for all of it. |
| 0.92 | warming render targets | Three real `scene.render()` calls, each followed by `nextFrame()`, then `spells.finishWarmUp()`. |
| 1.00 | ready | Run loop is already started before `loading.done()`. `done()` lands the bar, waits 360 ms, adds `gone` to boot and `show` to the hint, then removes boot and hides the hint after 6 seconds. |

Two ordering facts matter. First, the render loop starts before `done()`,
so the fade reveals a live scene. Second, the three warm frames run before
the loop, behind the boot screen, so first-frame pipeline binding costs
land on the loading screen.

## warmUp and whenReady rules

Why they exist, from the `gpuUtil.js` header: Babylon compiles shaders
asynchronously. A material or procedural texture that exists is not yet
usable, rendering early throws an enableEffect error, and a WGSL compile
error looks identical to slow compilation from the outside. The object
simply never becomes ready. Warm-up moves every compile behind the boot
screen so the first cast, first wake, or first frame never pays it.

`whenReady(obj, label, args)` polls `obj.isReady(...args)` once per
animation frame. The rules that follow from the code and its callers:

1. Materials get `[mesh, false]` as args. Textures and post passes get no
   args. Passing the wrong mesh compiles the wrong variant or nothing
   useful, so each depth and prepass material is warmed against its own
   mesh, including the cloth versus body split in the character.
2. Every variant compiles separately. Terrain, figure, wake, and crystals
   each warm the beauty material plus every shadow-depth material plus the
   prepass material. One ready material proves nothing about its siblings.
3. Order carries dependencies. Deformation targets warm before the snow
   material, and the deform texture is bound before that compile, because
   reading uninitialised VRAM as height can inject NaN vertex positions.
   Sky LUTs warm inside `sky.solve()` at 0.20, long before the sky material
   warms at 0.78. Height bake precedes aux bake because aux differentiates
   height. `bakeOnce` is `whenReady` plus one `render()`, used for the
   detail, height, and aux procedural textures.
4. State is posed before compiling where uniforms depend on it:
   `shadows.update`, `sky.render`, `terrain.update`, `figure.update` plus
   `figure.sync`, `spray.update`, and `post.update` all run inside the
   0.78 stage before their matching warm calls.
5. Synthetic geometry must be real, visible, and left standing. Wake lays
   a synthetic spine, water builds both tube and sheet profiles, crystals
   plant one crystal. Each sets `isVisible = true` and pushes uniforms.
   `isReady()` builds the shader module; the WebGPU render pipeline, with
   blend state, depth state, cull mode, and target formats, is built only
   when triangles actually draw. Hiding the mesh early moves a measured
   156 to 250 ms freeze onto the first real cast.
6. `finishWarmUp()` runs only after the three warm frames in main. It
   clears the synthetic water and crystal geometry so none of it stands in
   the first player frame. Calling it inside `warmUp()` would defeat the
   whole exercise.
7. Awaits are sequential. The first failure aborts boot with its label
   intact, and dependency order stays obvious. Parallelising needs a
   dependency proof per pair and loses clean error attribution.
8. Labels are the diagnostic. Every call site passes a specific name such
   as `terrainDepth0`, `prepass:<name>`, or `post:<name>`, because that
   string is what the timeout and throw errors carry.

## How compile errors surface

Three distinct paths, and telling them apart is the whole triage skill:

- `isReady()` throws: `whenReady` rejects immediately with
  `<label> isReady() threw: <cause>`. Fast, named, specific.
- `isReady()` stays false: after 25 seconds for that one object,
  `whenReady` rejects with `<label> never became ready after 25s` and a
  note that this is almost always a WGSL compile error. The real WGSL
  diagnostics live in the browser console from Babylon itself. The label
  tells you which shader; the console tells you which line.
- Either rejection propagates out of `boot()` into the single
  `boot().catch(...)`, which logs the error and calls
  `loading.fail(...)`. Pristine `fail()` removes the boot screen, shows
  the `nogpu` panel, and replaces only the headline element text. The
  static second line about requiring a WebGPU browser stays on screen
  even when the true cause was a shader, which misleads. Prior maps fixed
  this in Dune with stage naming, plain steps, and a Low quality path.

The 25 second budget is per object, and the first failure stops boot, so a
single broken shader costs one 25 second stall at the 0.78 label, then the
failure screen. Slow healthy compiles also sit at 78 percent with no
sub-progress, which is why the round 2 watchdog note exists in Dune.

Two silent degradations never reach `fail()`: missing float32 filtering
logs a warning and height steps, and a failed heightfield readback logs a
warning and grounding goes flat. Both are console-only in pristine.

One gap sits outside `boot().catch(...)`: a module import failure stops
the script before `boot()` exists, leaving the static boot screen at
`initialising` forever. No driver code can catch its own load failure;
only an inline watchdog in index.html could.

A second pristine stall: `nextFrame()` and the `whenReady` poll both ride
`requestAnimationFrame`, which pauses in a hidden tab. Boot in a
background tab freezes at whatever stage it reached. Dune round 1 added a
timer fallback to `nextFrame()` for exactly this.

## Black-scene verdict

Verdict: once the boot screen has faded and the hint has shown, loading
and compilation are exonerated. A compile failure cannot slip through
quietly, because `whenReady` either resolves, throws, or times out into
`fail()`, and `done()` is unreachable on any of those paths. The run loop
starting before `done()`, plus three rendered warm frames before that,
means a black canvas after the fade points downstream: sky or post output,
uniform or LUT values that are ready yet wrong, camera placement, or a
reskin CSS rule keeping an overlay on top. The pristine clear colour is
near black at (0.02, 0.03, 0.05), so a scene where every pass draws
nothing and a scene that never draws look the same. Check whether the
clear colour is what is on screen before blaming a shader.

The honest caveat: `isReady()` proves compilation, never correctness. A
shader that compiles and writes black passes warm-up cleanly. Warm-up
also covers only the explicit list in main; any material created later,
outside that list, still compiles on first use with the freeze or the
enableEffect throw that warm-up exists to prevent.

Triage by what is on screen:

- Boot screen frozen at a label: still compiling, inside the 25 second
  budget, stalled in a hidden tab, or dead at module load if the label
  still reads `initialising`.
- Failure panel: boot threw or timed out. The console label names the
  object; the stage names the system.
- Black canvas, no boot screen: boot succeeded. Look at sky, post,
  camera, and overlay CSS, in that order.

## Safe boot text diff

Text-only changes, no fractions, order, or logic touched. Prior map 20
proposed these and a grep of current Dune `src/main.js` confirms they have
already landed there, including the extra 0.70 stage. Recorded here as the
verified safe set, so nobody re-applies or reverts them by accident:

```diff
- loading.phase("creating device", 0.05)
+ loading.phase("starting WebGPU", 0.05)
- loading.phase("building scene", 0.12)
+ loading.phase("building the desert", 0.12)
- loading.phase("integrating atmosphere", 0.2)
+ loading.phase("building the desert sky", 0.2)
- loading.phase("baking heightfield", 0.34)
+ loading.phase("shaping the dunes", 0.34)
- loading.phase("placing character", 0.62)
+ loading.phase("placing the rider", 0.62)
+ loading.phase("raising the worm", 0.7)   // added stage, label only
- loading.phase("compiling pipelines", 0.78)
+ loading.phase("warming up the graphics", 0.78)
- loading.phase("warming render targets", 0.92)
+ loading.phase("first frames of sand", 0.92)
- loading.fail("WebGPU device initialisation failed.")
+ loading.fail("WebGPU could not start on this device.")
- loading.fail("Startup failed <dash> see console.")
+ loading.fail("The game could not start.")
```

Labels stay gerund phrases, so the Dune failure sentence "It stopped while
shaping the dunes" reads correctly for every stage.

One remaining text-only fix, not yet landed: the `whenReady` timeout
message in `gpuUtil.js` still carries dash punctuation. Console-facing,
zero behaviour change:

```diff
- label + " never became ready after 25s <dash> " +
+ label + " never became ready after 25s: " +
```

That is the full safe set. Anything beyond wording, such as sub-progress
inside the 0.78 stage or a module-load watchdog, is a behaviour change and
belongs in its own round with its own checks.
