# R6 Orig 27: Step 9 Spice Loop and HUD

Scope: review and exact diff plan only. Zero source edits in this note.
Sources: SNOWFLOW_NOTES.md, PROGRESS.md, r4-25, r5-18, r5-21,
r5x-d03, r5x-e04, r5x-e05, plus original code in snowflow-reference.
Clean tree today has zero spice code. Grep found zero objective,
timer, or started code in src. Step 9 is a new system, so it lands
as two small commits with two gates. Commit 9a: started flag, timer,
HUD shell. Commit 9b: custom WGSL markers and collect loop.

## Teach-back: relevant original code

- Boot order, src/main.js: registerShaders() at line 86 runs before
  any material exists. Scene groups: sky 0, opaque 1, alpha 2.
  Depth clear stays off between groups 1 and 2, lines 92 to 97.
  Ambient colour is black. Every material computes its own light.
  Zero stock lights exist in the scene.
- Warm-up, src/main.js lines 166 to 201: each system gets warmUp()
  behind the loading screen, then 3 real scene.render() frames run
  so pipelines bind for real, then spells.finishWarmUp() retires
  the warm-up meshes. whenReady in src/core/gpuUtil.js lines 20 to
  46 polls isReady(), rejects on throw, and times out at 25 s with
  a WGSL compile hint. A compile error surfaces here, in the open.
- Run loop, src/main.js lines 205 to 213: prev starts at
  performance.now(), dtMs clamps at 100 ms, dt reads 0 under
  S.freezeTime. The loop starts before loading.done() at line 276.
  Click only takes pointer lock, src/core/input.js lines 46 to 48.
  The hint shows after loading.done(), src/core/loading.js 33 to 42.
  So the world runs live before click. Any timer added to this loop
  runs before click too. That is root cause 4 in SNOWFLOW_NOTES.md.
- NaN path, src/character/controller.js lines 114 to 151:
  h = Math.min(dt, 1/30), then acceleration divides by h at lines
  142 to 143, lean and carve damp from that value. dt 0 gives 0/0,
  lean goes NaN, camera roll inherits NaN, canvas goes black, DOM
  HUD stays live. S.freezeTime feeds dt 0 through this same path.
- Marker template, src/spells/crystals.js lines 98 to 131: one
  ShaderMaterial, shaderLanguage WGSL, attributes and uniforms and
  samplers listed in options, alpha trio set together at lines 125
  to 127 (alphaMode ALPHA_COMBINE, needAlphaBlending override,
  depth write flag). warmUp at lines 316 to 331 leaves the mesh
  visible through the warm-up frames. Hiding it moved a 156 ms
  pipeline cost onto first cast. Registry names follow the pattern
  nameVertexShader and namePixelShader, src/shaders/registry.js.
- HUD template, src/ui/overlay.js: module builds own DOM and style,
  hidden by default, text writes only on change, 4 Hz readouts.
  index.html carries boot, hint, and nogpu ids. Those ids stay
  frozen. Player HUD is new DOM owned by the objectives module.
- Ground truth for spawns: terrain.heightAt(x, z) exists,
  PLAY_RADIUS is 620 m, src/terrain/heightfield.js line 32.
  Prior rounds proved the loop numbers headless: 5 blooms live,
  collect 12 in 120 s, collect radius 7 m horizontal, hover 2.4 m,
  first scatter 45, 72, 100, 128, 156 m, respawn 95 to 175 m in a
  0.55 rad cone, recycle past 280 m, spawn guard radius 540 m.

## Verdict

GO, split in two. 9a first with its own gate, 9b second.
Hold both until the Step 2 palette gate passes. PROGRESS.md lists
Step 2 pushed at 538e17a with gate pending, and Step 3 UI reskin
prepared unpushed. Step 9 stacks on a green gate, in order.

## Exact diff 9a: started flag and timer

File src/main.js, run loop area lines 204 to 213.
Old value:

```js
    let prev = performance.now();
    let time = 0;
```

New value:

```js
    let prev = performance.now();
    let time = 0;
    let started = false;
    canvas.addEventListener("click", () => { started = true; });
```

The boot overlay covers the canvas until loading.done(), so a boot
click never reaches this listener. First real click sets the flag.
Later clicks keep it true. Pointer lock loss keeps it true, so the
clock keeps running after Esc. That rule stays simple and visible.

File src/main.js, dt lines 209 to 213.
Old value:

```js
        if (dtMs > 100) dtMs = 100;
        const dt = S.freezeTime ? 0 : dtMs / 1000;
        time += dt;
```

New value:

```js
        if (dtMs > 100) dtMs = 100;
        const dt = dtMs / 1000;
        const gameDt = started && !S.freezeTime ? dt : 0;
        time += dt;
```

World systems keep real dt every frame, click or no click. The
spice clock alone reads gameDt. Timer starts on click, full stop.

File src/character/controller.js line 115, NaN guard.
Old value: `const h = Math.min(dt, 1 / 30);`
New value:
`const h = Number.isFinite(dt) ? Math.max(Math.min(dt, 1 / 30), 0.0001) : 1 / 60;`
One line. dt 0, dt NaN, and freeze frames all stay finite here.

File src/main.js, loop body after clampToPlayArea, line 228 area.
Add one line: `objectives.update(gameDt, time);`
Collect checks read final rider position for the frame. Marker
pulse reads time, so markers breathe before click while the clock
holds at 2:00. Collects resolve only when gameDt is above 0, so
standing on a bloom pre-click scores zero.

New file src/game/objectives.js in 9a: state, clock, HUD DOM.
State values: ready, playing, won, timeup. Clock starts at 120.
HUD shows SPICE 0 / 12, clock 2:00, and CLICK TO START in ready
state. Text writes only on change, overlay pattern. HUD root uses
pointer-events none and z-index 60, above hint, below overlay 80
and boot 100. R key restarts only after started is true. Restart
resets count and clock and keeps started true.

## Exact diff 9b: custom WGSL markers

New files, zero stock materials, zero MeshBuilder:
src/shaders/spiceMarker.vertex.wgsl and
src/shaders/spiceMarker.fragment.wgsl, plus objectives marker code.

Registry, src/shaders/registry.js: two imports, two SHADERS lines.
Old value: crystal entries end the spell block.
New value adds:
`spiceMarkerVertexShader: spiceMarkerVert,`
`spiceMarkerPixelShader: spiceMarkerFrag,`

Material recipe, crystals pattern, two shared materials:
- Core: ShaderMaterial spiceCore, attributes position and normal,
  uniforms worldViewProjection, spiceTint, spicePulse,
  spiceAlpha, shaderLanguage WGSL, rendering group 1, opaque.
  Babylon auto-binds worldViewProjection for a mesh that moves by
  position, scaling, and rotation, per r5-21. Geometry is a hand
  built octahedron, radius 1.7 m, positions and normals in code.
- Beacon: same shader pair, second material instance, alpha trio
  set together, disableDepthWrite true, rendering group 2.
  Geometry is the same octahedron scaled tall, about 30 m, so the
  tip reads over a dune crest. spiceAlpha near 0.16.
- Vertex shader: worldViewProjection times position, varyings
  vLocalY and vWorld. Pulse scale comes from spicePulse plus a
  phase hashed from vWorld, so five blooms breathe out of sync
  with one shared uniform.
- Fragment shader: colour equals spiceTint times pulse gain.
  Core tint sits in HDR range, near vec3f(6.0, 2.2, 0.35), since
  sunlit ground sits near 12 in linear and exposure is 0.105.
  A tint near 1.0 reads as a dark rust blob after tonemap.
  Beacon alpha fades with vLocalY. Zero samplers, zero fog terms
  in v1. Readability wins, screenshot judges the look.
- Uniform contract: JS list, WGSL declarations, and setters match
  name for name. setVector3 spiceTint once at build, setFloat
  spiceAlpha once per material, setFloat spicePulse each update.

Warm-up wiring, src/main.js lines 181 to 184 area.
Old value: spells.warmUp(...) then whenReady sky material.
New value inserts one line between them:
`await objectives.warmUp();`
warmUp awaits whenReady on core material with a core mesh, then
beacon material with a beacon mesh. Constructor runs first scatter
at build time, so real markers stand visible through the 3 warm-up
frames and pipelines bind behind the loading screen. Markers stay
standing after warm-up. They are the real first scatter, so zero
finishWarmUp step exists here.

Loop numbers stay at prior proven values, listed in teach-back.
Spawn guard: candidate radius check at 540 m, bearing rotates
toward disc centre in 0.3 rad steps, fallback toward centre.
Frame order in update: collects first, clock second. Twelfth
collect on the zero frame wins. Clock freezes in won and timeup.

## Risks

- NaN dt: gameDt 0 reaches objectives only. Character, camera,
  figure, wake, and spray keep real dt. Controller line 115 guard
  covers freeze and NaN at the division site. Clamp and damp pass
  NaN through forever, so the guard sits before first use.
- Reserved WGSL words: patch, filter, pass, sample, type, match,
  move, final, common stay banned as identifiers in both new
  shader files. Names here use spice prefix throughout. Grep gate
  before build: word-boundary search for each banned word across
  src/shaders/spiceMarker files must return zero hits. Comments
  in those files avoid the words too, so the grep stays clean.
- Stock materials: zero StandardMaterial, zero PBRMaterial, zero
  MeshBuilder, zero stock lights. Scene ambient stays black and
  stock lighting would read near black or flat. Custom WGSL keeps
  HDR tint under our control and keeps stock shader chunks out of
  the bundle.
- warmUp: a marker material first compiling in a live frame costs
  a hitch and can hide a compile error until play. whenReady plus
  visible markers through warm-up frames moves both costs behind
  the loading screen. A 25 s timeout reject means stop and read
  the console, gate fails on the spot.
- Depth prepass: markers skip DepthPass registration in v1, same
  as alpha water and spray precedent. TAA may ghost at core edges.
  Screenshot judges. Fix path is a prepass material reusing the
  shared prepass fragment, crystals pattern, as its own commit.
- Spawn rim: blooms past the 620 m clamp soft-lock the run. The
  540 m guard plus centre fallback closes that path.
- HUD over black canvas trap: DOM HUD proves zero about render
  health. Gate reads the canvas pixels, HUD second.

## Screenshot gate criteria

Player POV in Anthony Chrome, real click flow, four shots:
1. Pre-click, wait 10 s after load: terrain lit, character visible,
   markers and beacons visible ahead, HUD reads SPICE 0 / 12 and
   2:00 with CLICK TO START. Clock still 2:00 after the wait.
2. Post-click plus 5 s riding: clock below 2:00, pointer locked,
   terrain and track visible, zero black canvas.
3. Collect shot: ride through a bloom, HUD reads 1 / 12, a fresh
   bloom stands ahead, beacon tip visible over a crest.
4. Restart shot: press R, HUD back to 0 / 12 and 2:00, clock runs.
Console clean in all shots, zero WGSL errors, zero whenReady
timeout. Build success alone never passes this gate.

## Revert point

Last screenshot-green commit before Step 9. Today that is Step 1
exact copy 25e6800, gate passed. Step 2 at 538e17a still awaits
its gate, so Step 9 waits behind it and behind each step between.
Local tree HEAD is 5450397 Init with Step 2 and Step 3 edits
uncommitted, so revert means dropping the Step 9 commit whole:
objectives.js, two spiceMarker shaders, registry lines, main.js
lines, controller guard line. One commit per sub-step keeps each
revert clean.
