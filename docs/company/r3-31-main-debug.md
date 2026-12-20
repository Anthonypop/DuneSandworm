# R3-31 Main orchestration and new systems debug audit

Scope: diff of `src/main.js` and `src/shaders/registry.js` against
`~/workspace/snowflow-reference`, plus `src/worm/worm.js`,
`src/worm/wormGeometry.js`, `src/game/objectives.js`, `src/game/props.js`.
Read only audit. No code changed. Symptom under hunt: HUD alive, 3D scene black.

## Verdict up front

Nothing in main orchestration reorders the original frame. The diff is
additive: new imports, worm construction, game layer construction, worm
update slot, debug panel, safe mode values. Registry diff is exactly four
new worm shader entries. The black frame candidates inside this scope are
the new stock materials, the warm-up gaps around them, and one warm-up
placement bug in objectives. None of the new meshes is big enough to cover
the camera in normal play, and no internal NaN source was found.

## Ranked suspects

### 1. StandardMaterial is a new pipeline family in a custom WGSL scene, with no warm-up

Evidence:

- Reference scene has zero stock materials. Every reference material is a
  custom ShaderMaterial. The only StandardMaterial uses in the game are
  `src/game/objectives.js:280` and `src/game/props.js:80`.
- Both set `disableLighting = true` (`objectives.js:281`, `props.js:84`)
  because the scene has no stock lights (`main.js` sets
  `scene.ambientColor` to black, unchanged from reference). Colour rides
  the emissive channel, with objectives emissive peaks above 1.0 feeding
  the HDR post chain.
- Objectives and props are constructed at `main.js:216-217`, after the
  PostChain exists, and neither class has a warmUp method. Main never
  calls whenReady on their roughly 40 materials. They first compile
  inside the three warm-up `scene.render()` frames at `main.js:279`, or
  later if compilation runs long.
- In safe mode they are hidden before warm-up (`main.js:244-245`), so
  they never compile at all until toggled back on.

Why it can black the frame: a stock material effect that fails or throws
inside `scene.render()` (`main.js:396`) leaves the canvas at clear colour
or last frame while DOM HUD, compass and debug panel keep updating,
because all of those update before the render call. That matches the
reported symptom shape. A merely slow compile only pops meshes in late,
so this suspect needs a console error to confirm. The debug panel last
error line is the witness.

Fix direction: add warmUp to Objectives and Props that whenReady every
material against one of its meshes, call both from main before the three
warm-up frames, or replace StandardMaterial with a small custom WGSL
unlit material like every other system in the scene.

### 2. Objectives meshes sit at the origin through the warm-up frames

Evidence:

- Constructor builds meshes then scatters marker records only:
  `objectives.js:152-153`. Mesh positions are first written in
  `_animateMarkers`, which runs from the first `update()` in the render
  loop.
- Until then all five cores (radius 1.7), halos (diameter 5.6), beacon
  columns (height 42) and ground rings sit stacked at world origin,
  exactly where the rider and camera spawn. The three warm-up frames at
  `main.js:279` render that stack at point blank range.

Why it matters: it cannot black the live frame, because the first loop
frame positions everything before `scene.render()`. It can poison TAA
history and the first presented frames with a bright orange stack, and
it makes warm-up frames useless as a visual sanity check. Burst ring,
flash and shards are correctly disabled at build.

Fix direction: call `_animateMarkers(0, 0)` at the end of the constructor,
or scatter with real positions before warm-up in main.

### 3. Safe mode isolation is mostly sound, with three gaps

Evidence:

- Safe mode forces reference sun, exposure and post values at
  `main.js:70-82`, then hides worm and props via debug toggles at
  `main.js:244-245`. Objectives hide through the props toggle name loop
  in main, since every objectives mesh name starts with spice or bloom.
  That works, but it is fragile naming luck, not an objectives API.
- Worm hiding is real: `setVisible` flips `mesh.isVisible`, update never
  resets it, and Babylon active mesh evaluation skips invisible meshes
  for the beauty pass and the render target lists, so shadow and depth
  prepass casters also stop.
- Gap one: figure, wake, spray and spells stay visible in safe mode.
  Safe mode isolates only worm, props and objectives, not every change
  since the reference.
- Gap two: preset driven values such as resolution scale and terrain
  detail are not reset by safe mode. `applyPreset` runs first at
  `main.js:67`, safe overrides only the listed keys.
- Gap three: toggling props back on in safe mode first compiles all
  StandardMaterials live, per suspect 1.

Reading: if safe mode still shows black, the fault sits in the original
engine path, settings values, figure, wake, spray, spells, sky, terrain
or post. If safe mode shows the desert, suspect 1 and the worm shader
path move to the top.

### 4. Worm warm-up order is correct, one cosmetic wart

Evidence:

- Main calls `worm.update(0, character, terrain)` then
  `await worm.warmUp()` at `main.js:258-259`, before figure warm-up and
  before depth prepass warm-up. Registration order in construction is
  shadow caster then prepass caster, both before warm-up.
- `warmUp` rebuilds a straight worm at origin with flat terrain
  (`worm.js` warm state heightAt returns 0), awaits beauty, depth and
  prepass materials with whenReady, then clears the history seed at
  `worm.js:1032` so the first real update reseeds at spawn.
- A worm WGSL compile error would surface as whenReady never resolving,
  then the fail screen after 25 seconds, per the gpuUtil contract. It
  would not present as a live HUD over a black scene. That lowers the
  worm shader as a black frame suspect inside this scope.
- Wart: warm-up worm sits at y equals 0 while real terrain height at
  origin is whatever the heightfield says, so warm-up frames may show
  the worm buried or floating. Cosmetic only.

### 5. Props spice patches write depth from the alpha group

Evidence: spice material sets alpha 0.85 and zOffset minus 2 at
`props.js` constructor, meshes join rendering group 2, and depthWrite
stays at the default true. Objectives alpha materials correctly set
`depthWrite = false` (`objectives.js:287`).

Effect: local occlusion artifacts against spray and water drawn later in
group 2. Small patches, minimum scatter distance 11 metres, corridor
kept clear. Not a full frame black cause.

## Checked and cleared

- Registry diff: only the four worm imports and entries at
  `registry.js:126-129`. Names match worm.js material construction:
  worm, wormDepth, wormPrepass, plus existing terrainDepth and prepass
  fragments. No renamed or dropped reference shader.
- Main frame order: character, figure, rig, post update, sky, shadows,
  spells, terrain, figure sync, then worm, objectives, props, wake,
  spray, render. Original relative order preserved. Worm update sits in
  the same slot class as figure sync, after the shadow refit, so its
  cascade uniforms are current frame.
- Rendering groups: sky 0, terrain, worm, opaque props and objective
  cores 1, alpha halos, beacons, rings and spice patches 2. Depth clear
  between groups stays disabled for groups 1 and 2, unchanged from
  reference. No new group ids.
- Huge mesh over camera: none. Worm head radius about 1.85 metres at
  15 metres ahead, tail radius tapers to 0.08. Beacon columns are 42
  metres tall but alpha near 0.13 to 0.37, depthWrite false, first
  scatter at 45 metres or more. Props cap near 7 metres across with a
  15 metre minimum scatter and a clear corridor. Halos and rings scale
  with distance but clamp at 2.3.
- Worm bounding and culling: positions are world space, world matrix
  frozen at identity, bounding info never resyncs, and
  `alwaysSelectAsActiveMesh = true` (`worm.js:249`) bypasses frustum
  culling against the stale origin bounds. Correct pattern, same family
  as the reference wake. Opaque sort order may be wrong, depth test
  resolves it.
- Worm back face culling off on beauty, depth and prepass materials
  (`worm.js:304`, `340`, `364`). Needed for throat and teeth. Depth
  write stays on. Interior depth is real geometry, no screen fill.
- NaN generation: no internal source found. Worm frame building guards
  every normalise with length floors, history sampling guards the span,
  profile interpolation divides by nonzero key gaps. Objectives and
  props divide by constants. One soft spot: worm clamp helpers pass NaN
  through unchanged, so NaN controller or terrain values would flow into
  worm vertices. Rasterisation drops NaN triangles in beauty and
  prepass alike, so the worm would vanish rather than black the frame.
  Root cause would sit in controller or terrain, outside this scope.
- wormGeometry.js is dead code at runtime. Nothing imports it. Its
  geometry, bounds and NaN behaviour cannot affect the frame. The live
  worm geometry is built inside worm.js.
- Clear colour changed to dark brown in main. A scene that renders
  nothing would show dark brown before post, not pure black. Pure black
  points at post output or a render that never presents, not at an
  empty scene graph.

## Auto-start before click

Confirmed. The game boots and runs before any click:

- `index.html:860` loads main.js as a module unconditionally.
  `boot()` runs at `main.js:435` with no click gate.
- The title screen is the loading overlay. `loading.done()` fades it
  automatically (`loading.js:219` adds the gone class) about 360 ms
  after warm-up. No start button exists.
- The render loop starts at `main.js:295`, before `loading.done()` is
  awaited at `main.js:423`. Objectives timer, HUD and compass therefore
  run during the fade, and keep running while the player reads the
  click to ride hint. The 120 second clock burns before the first click.
- Click only starts audio (`main.js` canvas click listener) and pointer
  lock for mouse look. Quality buttons clicked during load save the
  pick but do not reapply it, since applyPreset already ran at
  `main.js:67`. The title note admits this.
- Shot mode aside, nothing moves the rider before input, so auto-start
  costs timer and ambience only. It does not explain a black scene,
  because the overlay fade is automatic and the canvas is live behind
  it. If the player sees black after the fade, the frame itself is
  black.

## Suggested next checks on the failing machine

1. Load with safe mode on. Desert visible means new systems, black means
   original path or settings.
2. Read the debug panel last error line before touching toggles. A
   StandardMaterial effect error confirms suspect 1.
3. Toggle props and spice off in normal mode. Frame returns means
   suspect 1 or 5. Then toggle worm alone to split worm from stock
   materials.
4. Toggle post effects off. Frame returns with everything else on means
   post chain, outside this scope.
