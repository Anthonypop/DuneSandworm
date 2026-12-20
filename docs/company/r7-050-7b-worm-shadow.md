# R7-050 Step 7b worm shadow: plain-words explainer for Anthony

Role: plain-words explainer. Design note only. Zero source edits.
Gate state read from PROGRESS.md: Step 2b plus Step 3 passed in your Chrome
on Dec 20 2026. Sand dunes, golden ridges, hooded character, footprint
track, no black scene. Step 4a stillsuit palette is pushing now.
Step 7b comes after Step 7a worm beauty. This note plans the shadow slice.

## The one-sentence version

Step 7a draws the worm. Step 7b makes the sun see the worm, so the worm
throws a long shadow across the sand and stops looking pasted on.

## Teach-back: how shadows already work here

Picture three cameras sitting where the sun sits. Each camera takes a
depth photo of the world. Near camera covers 26 m, middle covers 95 m,
far covers 330 m. Those three photos are the cascades in
`src/render/shadows.js`. Each photo is 2048 by 2048 pixels. Sun elevation
stays frozen at 13 degrees, so shadows stretch long across the dunes.

Every object that should cast a shadow signs up with one call:

```js
shadows.registerCaster(mesh, makeMaterial, cascades)
```

That call lives at `src/render/shadows.js` line 153. It asks the factory
for one depth material per cascade, puts the mesh on each cascade photo
list, and stores the materials so each frame can push the sun camera
matrix, called `lightViewProjection`, into them.

Two sign-ups to copy:

- Character, `src/character/character.js` lines 168 to 173. Body and
  cloth sign up separately. `CHAR_CASCADES = 2`, so the figure casts into
  the near and middle photos only. Reason, from the shadows.js comment:
  in the far photo one pixel covers about 32 cm of ground, the whole
  two-metre figure spans about two pixels, and its shadow reads as a grey
  smudge. Skipping the far photo saves a full re-skin every frame.
- Wake, `src/vfx/surfWake.js` line 149. `WAKE_CASCADES = 2`, same size
  logic. The wake depth shader runs the identical `wakePoint` function
  from the shared include `lib/wake.wgsl`. Shadow shape equals drawn
  shape by construction. The wake also owns a depth fragment shader,
  because its crest erodes with a discard and the depth photo must hold
  the eroded shape.

The golden rule from both: the depth pass runs the same vertex code as
the beauty pass, through a shared include. Only the camera matrix
changes. Terrain, character, cloth, wake and crystals all obey it. The
worm obeys it too.

Receiving needs zero new work in 7b. Terrain, character and wake already
read the three cascade photos through the shared `snowShadowLookup`
include. The moment the worm lands in those photos, its shadow appears
on sand, on the character and on the wake in the same frame.

## Exact plan for the worm caster

Prerequisite: Step 7a ships a worm mesh, a beauty material, a shared
include holding the worm surface function, and a spine data texture.
Step 7b adds exactly these pieces, in one commit:

1. New file `src/shaders/wormDepth.vertex.wgsl`. It includes the worm
   surface include from 7a, declares `lightViewProjection` plus the same
   spine sampler and phase uniforms the beauty vertex shader declares,
   and writes one line of output:
   `vertexOutputs.position = uniforms.lightViewProjection * vec4f(world, 1.0);`
   Copy the shape of `charDepth.vertex.wgsl`, which is 18 lines.
2. Fragment: reuse the shared `terrainDepth` fragment, the same choice
   character and crystals made. It writes depth into the red channel.
   Exception: if 7a beauty discards fragments at the mouth or dust edge,
   add `wormDepth.fragment.wgsl` copying the wake shape, same discard
   test, then the same depth write. Decide from the 7a code at diff time.
3. Register the shader in `src/shaders/registry.js`: import the file with
   `?raw`, add `wormDepthVertexShader` to the SHADERS map. Add the pixel
   entry only if step 2 needs the custom fragment.
4. In the worm module, add `const WORM_CASCADES = 3;` and sign up in the
   constructor, after the mesh and beauty material exist:

```js
this._depthMats = [];
shadows.registerCaster(this.mesh, (c) => this._makeDepthMaterial(c), WORM_CASCADES);
```

5. `_makeDepthMaterial(cascade)` copies the wake factory at
   `surfWake.js` lines 195 to 220: WGSL `ShaderMaterial` named
   `"wormDepth" + cascade`, vertex `wormDepth`, fragment from step 2,
   attributes matching the worm lattice, uniforms list starting with
   `lightViewProjection` plus every spine and phase uniform the vertex
   shader declares, samplers list holding the spine texture,
   `defines: ["WORM_CASCADE " + cascade]` so each cascade keeps its own
   sun matrix, `backFaceCulling = false`, spine texture bound once,
   material pushed into `this._depthMats`, then returned.
6. Per-frame sync: wherever the worm module pushes phase or time values
   into the beauty material, push the identical values into every entry
   of `this._depthMats` in the same function. Stale values give a shadow
   that lags the body, with zero errors anywhere. Wake syncs count and
   time into depth materials for exactly this reason.
7. Warm-up: worm `warmUp()` seeds a straight synthetic spine, uploads the
   data texture, forces the mesh visible, pushes uniforms, then awaits
   `whenReady(mat, mat.name, [this.mesh, false])` for each depth
   material, copying `surfWake.js` lines 660 to 675. `main.js` awaits
   `worm.warmUp()` beside the existing warm-up calls, before the three
   real warm-up frames. A WGSL compile error then fails loading with a
   named label, behind the loading screen, where it belongs.
8. Construction order in `main.js` stays frozen: shadows first, depth
   pass second, casters after. The worm constructor receives `shadows`
   as an argument, same as terrain, figure, wake and spells.

Zero changes to `src/render/shadows.js`. Zero receiver changes. Zero
palette changes. One system, one commit, one screenshot gate, per
SNOWFLOW_NOTES.md safe diff rules.

## Why three cascades for the worm

Character and wake stop at two because they are small and near the
camera. The worm is the opposite case. A body tens of metres long reads
clearly even at far-photo pixel size. A breach seen from 100 m away with
no shadow floats over the dunes. So the worm casts into all three
photos. If profiling later proves the far draw expensive, dropping to
two is its own tiny commit with its own screenshot.

## Cost, in plain numbers

The three cascade photos already exist and already render every frame.
Step 7b adds zero new render targets and zero new textures. The new cost
is drawing the worm lattice three extra times per frame, vertex work
plus a trivial depth write. Example arithmetic: a 128 by 24 lattice is
about 6,000 triangles. Three cascade draws make about 18,000 extra
triangles per frame, against a terrain clipmap that dwarfs that figure.
Real lattice size comes from 7a; plug it into the same multiplication at
diff time. Expected feel: invisible. Measure with the frame timer in the
gate screenshot session anyway, and record the number in PROGRESS.md.

## NaN guard

SNOWFLOW_NOTES.md root cause number one: a NaN value poisoned the camera
and the whole scene went black while the HUD stayed alive. The worm
spine is fresh NaN territory, so 7b carries three guards:

- Time guard: worm motion code never divides by dt and never steps with
  dt 0. The controller already clamps dt since commit 4ebf2bc. Worm code
  reads the same clamped value from `main.js`.
- Length guard: every normalize or divide by a spine segment length uses
  the wake shape, divide by `max(length, 1e-8)` style floors, with an
  up-vector fallback when a cross product collapses. Copy the guard from
  `wake.vertex.wgsl` normals code.
- Seed guard: the spine texture holds finite numbers before the first
  cascade render. Warm-up seeds a synthetic straight spine, same as the
  wake, so the first depth photo rasterises real triangles from finite
  data. A buried or hidden worm still needs finite spine values, because
  the cascade photos render every frame regardless of beauty visibility.

One NaN spine point can erase a chunk of shadow or streak it across a
dune. The gate screenshot checks for both.

## Risks

- Height bounds, top risk. Terrain set the shadow height band to
  heightfield max plus 6 m, and the fitter adds 12 m of margin in
  light-space metres. At a 13 degree sun, height eats light depth fast,
  about 4.33 m per metre of height. A worm arch breaching well above the
  band can clip out of the sun camera volume and lose its shadow, or
  cast from a cut surface. Fix, only if the gate screenshot shows
  clipping: widen through `shadows.setHeightBounds(...)` inside the 7b
  commit. Widening costs depth precision, and R32F depth has plenty.
  Widening early on a guess stretches precision for nothing, so the
  screenshot decides.
- Reserved WGSL words. SNOWFLOW_NOTES.md root cause number two: a
  variable named `patch` killed terrain compile and warmUp rejected.
  Banned identifiers: patch, filter, pass, sample, type, match, move,
  final, common. Worm shader names stay descriptive: spinePoint,
  ringRadius, archHeight. Check every new identifier against the list
  before pushing.
- Warm-up gaps. Root cause number three in the notes: materials
  compiling inside render frames. Every worm depth material goes through
  `whenReady` behind the loading screen, step 7 above. Skipping one
  cascade material compiles it live on first breach, mid-game.
- Stock materials. Zero Babylon `StandardMaterial` anywhere in the worm
  module. The scene has zero stock lights, and stock materials were a
  named risk in the black-scene audit. Custom WGSL `ShaderMaterial`
  only, matching every existing caster.
- Uniform mismatch. Every uniform declared in `wormDepth.vertex.wgsl`
  needs a matching entry in the JS uniforms list, and every non-matrix
  uniform needs a per-frame setter with the beauty value. A missing
  setter reads as zero and bends the shadow away from the body silently.
- Buried worm shadow. Wake and crystal meshes start invisible and still
  register as casters. Before trusting visibility to hide a buried worm,
  the gate session proves it on screen: buried state, zero stray shadow.
  If visibility fails to gate the cascade photos, gate through
  `setEnabled` or collapse the spine below terrain, and record which
  mechanism the screenshot proved.
- Self-shadow acne. A huge curved body at grazing sun can speckle its
  own shaded side. Receiver tuning already exists in the 7a beauty
  material, softness and bias near wake values 1.5 and 0.018 as the
  starting point. Judge from the screenshot, tune in its own commit if
  needed.

## Screenshot gate criteria

Parent screenshot session in Anthony Chrome, player point of view:

1. Worm breaching beside the character: long contact shadow on sand,
   attached to the body base, pointing away from the sun.
2. Shaded side of the worm reads darker than the lit side, terminator
   clean, zero speckle acne, zero detached floating shadow.
3. Worm shadow falls across the character or wake when geometry lines
   up, proving receivers picked the worm up with zero receiver edits.
4. Far view, worm near 100 m: shadow still visible on the dunes,
   proving cascade 2 registration works.
5. Buried or hidden state: zero stray shadow, zero dark streak.
6. Character shadow, footprint track, golden ridges and title screen
   match the Step 2b plus Step 3 gate frame. No black scene. HUD alive
   counts for nothing on its own; the canvas decides.
7. Frame time noted beside the shots for the cost record.

Any failure reverts the 7b commit whole. Fix forward only after the
revert lands and the green frame is back.

## Revert point

Last green commit before the 7b diff, meaning the Step 7a gate commit
once 7a passes. Record its hash in PROGRESS.md at 7b push time. Today
the last proven gate is Step 2b plus Step 3, with Step 4a commit c0f3038
pushing and its gate pending. Step 7b touches one new shader file, one
registry entry, and the worm module, so reverting it leaves 7a beauty
standing untouched.

## Teach-back check for Anthony

If you can say these three lines back, you own this slice:

- The sun takes three depth photos, and casting means signing your mesh
  up for those photos with the same vertex code that draws it.
- Character and wake use two photos because they are small; the worm
  uses three because a far breach with no shadow floats.
- The shadow can only break three ways here: NaN spine data, a reserved
  WGSL word, or a breach taller than the height band. Guards cover the
  first two, the gate screenshot judges the third.
