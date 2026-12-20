# r7-078 Step 9 spice loop plus HUD, revert planner

Role: revert planner. No source files edited. Sources read: SNOWFLOW_NOTES.md,
PROGRESS.md, src/main.js, index.html, src/core/loading.js, src/core/input.js,
src/core/gpuUtil.js, src/character/controller.js (dt guard), src/spells/spellLights.js,
src/spells/spellSystem.js (update order), src/spells/crystals.js,
src/shaders/lib/spellLights.wgsl, src/shaders/crystal.vertex.wgsl,
src/shaders/registry.js.

Gate state: Step 2b palette trim plus Step 3 UI reskin PASSED in Anthony Chrome
Dec 20 2026 19:01 HKT (sand dunes, golden ridges, hooded character, footprint
track, no black scene). Step 4a stillsuit palette pushing, Steps 5 and 6 pushing
behind it. Step 9 lands after Steps 7 and 8 per the PROGRESS order line, so the
revert point for Step 9 is the last green commit before 9a starts, recorded by
SHA in PROGRESS.md at that time. The Step 2b and Step 3 commits (cbfb94a,
86ed9a8, d9bf293) are history by then and stay untouched.

## Teach-back: original main loop (src/main.js)

Boot runs staged behind the loading screen: canvas `view`, WebGPU check, engine,
`registerShaders()` before any material exists, scene with rendering groups 0
sky, 1 opaque, 2 alpha, depth clear disabled for groups 1 and 2, ambient black,
zero stock lights. Sky solve, shadows, depth prepass, terrain build, character
controller at origin snapped with `terrain.heightAt(0, 0)`, figure, spray,
contact, wake, spells. `spells.addConsumers(terrain.material, figure.bodyMat,
figure.clothMat, wake.material, spray.material)` lists every surface a spell
light can touch. Overlay and `initInput(canvas, { onToggleOverlay })` follow.

Warm-up block: shadows and sky primed, `terrain.warmUp()`, `figure.update(0)`
plus `figure.warmUp()`, `spray.warmUp()`, `wake.warmUp()`,
`spells.warmUp(x + 3, y, z + 3)`, `whenReady(sky.material, ...)`,
`depthPass.warmUp()`, one `whenReady` per post pass. Three real
`scene.render()` frames follow so render targets allocate and pipelines bind at
least once. `spells.finishWarmUp()` runs after those frames because spell
meshes had to stand through them. Only after `engine.runRenderLoop(...)`
registration does `await loading.done()` fade the boot screen.

Run loop per frame: `dtMs = now - prev`, ceiling clamp 100 ms,
`dt = S.freezeTime ? 0 : dtMs / 1000`, `time += dt`, `pollInput()`, character,
play-area clamp, figure, contact, rig, post, sky, shadows,
`spells.update(dt, rig.camera.position)`, terrain, figure sync, wake, spray,
`scene.render()`, `post.endFrame()`, perf marks, `overlay.update(dtMs, engine)`,
`endFrame()`. Spells run before terrain so spell brushes sit in the staging
array when the deform sim pass runs.

Two facts drive the Step 9 design. First, there is no started flag and no dt
floor: the loop runs at full speed before any click (SNOWFLOW_NOTES root cause
4, auto-start). Second, dt can legitimately be 0 through `S.freezeTime`, and
the controller already guards its one division by clamping `h` into
[1/240, 1/30] before `(velocity - prevVelocity) / h` (NaN guard commit
4ebf2bc). Step 9 adds zero new divisions and zero new damp calls, so the NaN
surface stays exactly where the audit left it.

## Teach-back: hint DOM and input

index.html holds the frozen boot DOM ids `view`, `boot`, `boot-bar`,
`boot-phase`, `hint`, `nogpu` (SNOWFLOW_NOTES load-bearing list). The hint is a
fixed bottom-centre div, `pointer-events: none`, opacity 0 until `.show`.
src/core/loading.js grabs all four boot elements at module scope; `done()` adds
`gone` to boot, adds `show` to hint, then after 6000 ms removes boot from the
DOM and removes `show` from hint. The hint is transient by design, so HUD state
needs its own permanent DOM nodes with fresh ids. Reusing `#hint` for score
would fight the 6 second removal timer.

Input: canvas click calls `canvas.requestPointerLock()` when unlocked
(src/core/input.js). `pointerlockchange` sets `input.locked` and drops held
keys on unlock. Click already means "start looking", so Step 9 hooks the same
click for the started flag and adds no new listener target. Pointer lock can
fail or lag, so the flag keys off the click event itself, with
`pointerlockchange` to locked as a second path to the same assignment.

## Teach-back: spell light pool

src/spells/spellLights.js: fixed pool, `MAX_SPELL_LIGHTS = 4`, two
pre-allocated Float32Arrays, zero per-frame allocation. `begin()` zeroes the
count. `add(x, y, z, radius, r, g, b, intensity)` drops silently when the pool
is full and ignores non-positive intensity or radius. `apply(m)` uploads both
arrays whole plus `spellLightCount` through `setArray4` and `setFloat`.
Consumers declare `SPELL_LIGHT_UNIFORMS` in their ShaderMaterial uniform list
and include `<snowSpellLights>` after `<snowShading>` in WGSL. The WGSL side
(lib/spellLights.wgsl) loops to `SPELL_LIGHT_MAX` 4, gates on count, uses
windowed inverse-square attenuation with a soft core, and feeds the same
`wrapDiffuse` and `snowSubsurface` terms the sun drives.

Ordering contract inside `SpellSystem.update`: `lights.begin()`, dispatch,
each spell updates and declares lights, then `lights.apply(...)` runs over
every consumer, then water and crystals update. A spice light declared from
main.js after `spells.update(...)` misses that frame's consumer upload, and
the next frame's `begin()` erases it before any upload. A spice light declared
before `spells.update(...)` gets erased by `begin()` immediately. Either way
the sand never sees it. The one clean seam is a declaration callback invoked
inside `SpellSystem.update` between the spell updates and the consumer apply
loop. That seam is slice 9c below, kept separate so it can revert alone.

## Revert-first slicing

Three slices, three commits, three screenshot gates, landed in order. Each
slice reverts cleanly on its own with `git revert <slice-sha>`, and the full
Step 9 revert is the three reverts in reverse order (9c, then 9b, then 9a).
No slice depends on a later slice. No save data, no settings keys, no uniform
layout changes in existing shaders, so revert needs no migration and leaves no
orphan state.

Emergency disable ahead of any revert: one line in src/game/spice.js,
`export const SPICE_ENABLED = true;` flipped to false hides the mesh, skips
the update, and hides the HUD container. That buys a green build in one line
while the real revert gets prepared.

### Slice 9a: started flag plus HUD DOM, zero shader work

Files touched: index.html, src/main.js. New file: src/game/spiceHud.js (DOM
only, no Babylon imports).

index.html, after the hint div, boot ids untouched:

```html
<div id="hud">
    <div id="hud-spice">SPICE 0 / 12</div>
    <div id="hud-time">0:00</div>
    <div id="hud-msg"></div>
</div>
```

CSS mirrors the hint pattern: `#hud` fixed inset 0, `pointer-events: none`,
z-index 40 (below hint 50, below boot 100), opacity 0, transition 700 ms,
`#hud.show` opacity 1. `#hud-spice` top left, `#hud-time` top right,
`#hud-msg` centre. Colours come from the existing vars `--frost`,
`--frost-dim`, `--accent`. Font size 11px, letter-spacing 0.24em, uppercase,
tabular numbers for the timer.

src/game/spiceHud.js exports `createSpiceHud()` returning
`{ show(), setSpice(n, total), setTime(seconds), setMsg(text) }`. Each setter
caches its last rendered string and writes `textContent` only on change, so a
60 fps loop produces zero DOM writes in steady state. Timer formatting uses
`Math.floor` on total seconds, then minutes and zero-padded seconds. No
division by dt anywhere.

src/main.js changes, exact spots:

1. Import: `import { createSpiceHud } from "./game/spiceHud.js";`
2. After `initInput(...)`: `const hud = createSpiceHud(); let started = false;`
   plus `canvas.addEventListener("click", () => { started = true; });` and a
   `pointerlockchange` listener setting `started = true` when
   `document.pointerLockElement === canvas`.
3. In the run loop after `const dt = ...`: `const gameDt = started && dt > 0 && Number.isFinite(dt) ? dt : 0;`
   plus a `let spiceTime = 0;` beside `let time = 0;`, then
   `spiceTime += gameDt; hud.setTime(spiceTime);`
4. After `await loading.done();`: `hud.show();`

The world keeps receiving the original `dt` in every existing call. Only the
new timer reads `gameDt`, and `gameDt` 0 into an addition is harmless. This
keeps the proven frame identical before click and gives Step 9 its started
flag plus dt guard with no title-gate dt 0 feeding any controller, damp, or
division. That is the direct countermeasure to SNOWFLOW_NOTES root causes 1
and 4.

Gate 9a: boot screen fades, HUD visible reading SPICE 0 / 12 and 0:00, timer
still 0:00 after 5 seconds idle, click plus W moves the character and the
timer counts up, hint still appears and fades on its own schedule.

Revert 9a: `git revert` removes the HUD div, the import, the flag, and
spiceHud.js. Nothing else references them.

### Slice 9b: spice markers, custom WGSL only, self-lit

New files: src/game/spice.js, src/shaders/spice.vertex.wgsl,
src/shaders/spice.fragment.wgsl. Edited: src/shaders/registry.js (two imports,
two SHADERS entries `spiceVertexShader`, `spicePixelShader`), src/main.js
(construct, warmUp, finishWarmUp, per-frame update, triangle count).

Marker design copies the CrystalField pattern in src/spells/crystals.js, the
proven data-driven mesh in this tree:

- One Mesh, one draw, `position` attribute carries (markerIndex, vertexIndex, 0).
- Pool `SPICE_MAX = 12` markers, octahedron lattice of 6 vertices and 8 faces
  built once in JS, `alwaysSelectAsActiveMesh = true`, `isPickable = false`,
  `freezeWorldMatrix()`, `doNotSyncBoundingInfo = true`, renderingGroupId 1
  with the opaque scene.
- One RawTexture, 12 by 2 RGBA float, nearest sampling, clamp wrap. Row 0:
  (x, y, z, radius). Row 1: (pulsePhase, alive01, seed, 0). Dead marker radius
  0 collapses every vertex onto its centre point in the vertex shader, the
  same zero-height trick crystals use.
- ShaderMaterial, `shaderLanguage: ShaderLanguage.WGSL`, attributes
  `["position"]`, uniforms `["viewProjection", "cameraPos", "spiceTime"]`,
  samplers `["spiceTex"]`. Every uniform in the WGSL has a JS list entry and
  an onApply style setter in `_pushUniforms()`, per the safe diff rules.
- Vertex shader reads the texture with `textureLoad`, builds the octahedron
  point, adds a slow bob from `spiceTime` plus per-marker phase, emits
  `vWorld` and `vSeed`. Fragment shader takes the facet normal from
  derivatives of `vWorld` (crystal precedent), shades a fixed spice orange
  emissive with a fresnel rim against `cameraPos`. Self-lit on purpose: slice
  9b declares nothing into the spell light pool, so pool ordering risk stays
  out of the marker slice entirely.
- Identifier audit against the banned reserved list (patch, filter, pass,
  sample, type, match, move, final, common): planned names are `spiceTex`,
  `spiceTime`, `markerCentre`, `markerRadius`, `pulsePhase`, `alive01`,
  `facetNormal`, `rimAmount`. All clear. `sample` and `filter` never appear,
  including in comments that Babylon might parse. Babylon dialect words
  `attribute`, `varying`, `uniform` follow the crystal shader exactly.
- Zero stock materials: ShaderMaterial only. No StandardMaterial, no
  PBRMaterial, no scene lights. The scene has zero stock lights, so a stock
  material would render black or compile late inside a render frame
  (SNOWFLOW_NOTES root cause 3).

Spawning: deterministic ring offsets around the character start, radii 18 to
90 m, golden-angle spread, y from `terrain.heightAt(x, z) + 1.2`. Every spawn
coordinate passes `Number.isFinite` checks on x, y, z before writing the
texture row; a failed check leaves the marker dead at radius 0. Terrain height
comes from the same CPU mirror the character grounds on, so markers sit on
visible sand.

Warm-up follows the crystal contract exactly. `spice.warmUp(x, y, z)` plants
one marker beside the character, forces `mesh.isVisible = true`, pushes
uniforms, then `await whenReady(this.material, "spice material", [this.mesh, false])`.
main.js calls it inside the existing warm-up block after `spells.warmUp(...)`,
so the marker stands through the three warm-up `scene.render()` frames and its
real pipeline binds behind the loading screen. `spice.finishWarmUp()` runs
beside `spells.finishWarmUp()` after those frames, clears the warm-up marker,
and spawns the real field. First player frame already shows live markers with
zero first-cast style compile hitch.

Per frame in main.js, after `spells.update(...)` and before
`terrain.update(...)`: `spice.update(gameDt, rig.camera.position, character.position);`
Inside update: advance pulse time by `gameDt` only (frozen pre-click and under
freezeTime), upload texture only when a row changed, push uniforms, set
`mesh.isVisible = liveCount > 0`. Collection lives in 9c; 9b markers are
visible and inert.

Gate 9b: click plus W downhill, at least one orange octahedron marker visible
hovering over sand in player POV, marker bobs gently, dunes and golden ridges
unchanged, character and footprint track unchanged, no black scene, console
free of WGSL errors.

Revert 9b: `git revert` deletes spice.js and both WGSL files, drops the two
registry entries, and removes the main.js wiring. HUD from 9a keeps working
with a static 0 / 12 count.

### Slice 9c: collection loop, respawn, spell light pool hook

Files touched: src/game/spice.js, src/spells/spellSystem.js (two lines),
src/main.js (three lines). No shader changes. No HUD DOM changes.

Collection in `spice.update`: for each live marker, squared distance to
`character.position` against a collect radius of 2.2 m. Squared comparison
only, zero square roots, zero divisions. On collect: mark dead, radius 0 in
the texture row, count++, respawn timer starts at 4 seconds of `gameDt`, HUD
callback fires. main.js wires `spice.onCollect = (n) => { hud.setSpice(n, 12); if (n === 12) hud.setMsg("THE SPICE MUST FLOW"); };`
Respawn picks the next deterministic ring slot relative to current character
position, same finite checks as spawn, same heightAt grounding. Win state at
12 keeps the field respawning and the timer running; a hard stop or restart
flow is a later step with its own gate.

Pool hook, the only spellSystem.js change in Step 9:

```js
// constructor, beside this._consumers
this.onDeclareLights = null;

// update(), after the spell update loop, before the consumer apply loop
if (this.onDeclareLights) this.onDeclareLights(this.lights);
```

main.js wires it after spells construction:
`spells.onDeclareLights = (lights) => spice.declareLight(lights, character.position);`
`declareLight` finds the nearest live marker within 25 m and calls
`lights.add(x, y, z, 9, 1.0, 0.45, 0.12, 2.4)` once. One slot maximum, so
spells keep at least three of the four pool slots in every frame, and the
pool's own silent drop covers any frame where spells already filled it.
Declaration happens inside the ordering contract, so terrain, robe, wake, and
spray all receive the spice glow in the same frame through the existing
consumer apply loop. No consumer material changes, no uniform list changes,
no WGSL changes: the pool contract already carries everything needed.

Pre-click behaviour: `gameDt` is 0, pulse and respawn timers hold still,
collection still runs on distance alone, and the character stands at origin
away from every ring slot (minimum radius 18 m), so nothing collects before
the first click. Timer, count, and markers all wait for `started`.

Gate 9c: walk or surf into a marker, count increments in the HUD within one
frame, marker vanishes, orange glow pools on the sand around the nearest
remaining marker, casting spell 1 through 5 still lights the sand while a
spice light is active, a fresh marker respawns seconds later, timer keeps
counting, no black scene, console clean.

Revert 9c: `git revert` removes the callback field, the callback call, the
collection code, and the main.js wiring. Markers return to inert 9b behaviour
and the pool returns to spells only. Reverting 9c while keeping 9b is safe
because 9b never referenced the callback.

## Risks

- NaN through dt: the historical black scene came from dt 0 reaching a
  division, then lean, carve, and camera roll (SNOWFLOW_NOTES root cause 1).
  Step 9 adds zero divisions, zero damp calls, and reads time only through
  `gameDt`, which is 0 pre-click and under freezeTime and finite-checked.
  Distance checks use squared lengths. Spawn coordinates pass finite checks
  before touching the texture, so a bad heightAt sample kills one marker
  instead of poisoning a vertex stream.
- Reserved WGSL words: `patch` already cost one black scene (root cause 2).
  Planned identifiers audited above against the full banned list. The audit
  repeats on the final shader text before the 9b commit, comments included,
  because Babylon preprocesses the whole file.
- warmUp: a marker material first compiling inside a render frame repeats
  root cause 3 in custom-WGSL clothing. The crystal contract covers it:
  visible marker through the three warm-up frames, `whenReady` awaited behind
  the loading screen, `finishWarmUp` after. Skipping the standing-through
  frames is the known 156 ms first-cast hitch from the WaterBody note.
- Stock materials: banned for Step 9 outright. ShaderMaterial with WGSL only,
  matching every material already in the tree. A grep for StandardMaterial
  and PBRMaterial over src/ returns zero hits today and must return zero hits
  after each slice.
- Pool starvation: spice takes one of four slots. Two spells up at once is
  the practical ceiling per lib/spellLights.wgsl, so headroom holds. The
  silent-drop rule means worst case is a missing spice glow for a frame,
  never a crash and never a stolen spell light, since spells declare first.
- HUD over black canvas masking failure: HUD is DOM and stays live over a
  dead canvas, exactly how root cause 1 hid. Gate screenshots judge the 3D
  scene first and the HUD second. A live HUD with a black scene is a fail.
- Hint collision: HUD z-index 40 sits below hint 50, HUD ids are fresh, the
  6 second hint timer touches only `#hint`. Boot ids frozen and untouched.
- Frame cost: one draw, 12 markers, one 12 by 2 texture upload on change
  only, one pool light. Triangle count joins the existing stats line in
  main.js so the overlay shows the true total.

## Screenshot gate criteria, all slices

Player POV in Anthony Chrome, click plus W downhill, judged on the 3D scene
before the HUD:

1. Sand dunes with golden ridges, hooded character centre frame, footprint
   track visible. Same read as the Step 2b plus Step 3 pass frame.
2. No black scene at any point: boot fade, pre-click idle, click, movement,
   spell cast, marker collect.
3. HUD top corners readable against sky and sand, SPICE count and timer
   correct for the slice under test, timer frozen pre-click and counting
   after click.
4. Slice 9b onward: orange marker visible over sand, bobbing, facet shading
   readable, no white clipped disc on the ground beneath it.
5. Slice 9c: collect increments the count, glow pools on sand near the
   nearest marker, spells 1 to 5 still light the scene, respawn appears.
6. Console clean: zero WGSL compile errors, zero whenReady timeouts, zero
   NaN warnings. Build success alone never passes a gate.

Any fail: revert the slice under test first, screenshot the reverted build to
confirm green, then debug offline. The last green build stays the shipping
build throughout.

## Revert point summary

- Before 9a: record the last green SHA (post Step 8 gate) in PROGRESS.md.
  That SHA is the Step 9 floor.
- 9a revert: HUD and started flag gone, game identical to the floor.
- 9b revert: markers gone, HUD and timer keep working.
- 9c revert: collection and pool hook gone, markers inert, pool spells only.
- Full Step 9 revert: 9c, 9b, 9a in that order, landing exactly on the floor
  SHA with zero leftover files, since every new file arrives inside its slice
  commit and leaves with its revert.
