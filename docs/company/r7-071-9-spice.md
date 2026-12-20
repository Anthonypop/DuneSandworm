# r7-071 Step 9 spice loop plus HUD, line-by-line reader

Role: line-by-line reader. No source files edited. Sources read: SNOWFLOW_NOTES.md,
PROGRESS.md, src/main.js, index.html, src/core/input.js, src/core/loading.js,
src/core/gpuUtil.js, src/character/controller.js (update head), src/ui/overlay.js,
src/spells/spellSystem.js, src/spells/spellLights.js, src/shaders/lib/spellLights.wgsl,
src/vfx/particles.js, src/shaders/registry.js, spray vertex and fragment heads.

Gate state taken from PROGRESS.md: Step 2b plus Step 3 PASSED in Anthony Chrome
19:01 HKT Dec 20 2026. Step 4a, 5, 6 pushing with gates pending. Step 9 waits
behind those gates plus Steps 7 and 8 per the PROGRESS order line.

## Teach-back: original main loop (src/main.js)

Boot order, each stage awaited behind the loading screen:

1. Canvas `view`, WebGPU check, engine, `registerShaders()` before any material.
2. Scene with clear colour, rendering groups 0 sky, 1 opaque, 2 alpha. Depth
   clear disabled for groups 1 and 2 so alpha water and spray depth-test
   against the opaque pass. Ambient colour black. Zero stock lights, every
   material computes its own lighting (main.js scene block).
3. Sky solve, shadows, depth prepass, terrain build, character controller at
   origin snapped by `terrain.heightAt(0, 0)`, figure, spray, contact, wake,
   spells. `spells.addConsumers(terrain.material, figure.bodyMat,
   figure.clothMat, wake.material, spray.material)` registers every surface a
   spell light can touch.
4. Overlay constructed, `initInput(canvas, { onToggleOverlay })`.
5. Warm-up block: shadows and sky primed, then `terrain.warmUp()`,
   `figure.update(0)` plus `figure.warmUp()`, `spray.update(0, ...)` plus
   `spray.warmUp()`, `wake.warmUp()`, `spells.warmUp(x+3, y, z+3)`,
   `whenReady(sky.material, ...)`, `depthPass.warmUp()`, post passes each
   `whenReady`. Three real `scene.render()` frames follow so render targets
   allocate and pipelines bind. `spells.finishWarmUp()` runs after those
   frames because spell meshes had to stand through them.
6. Run loop starts. Only after `engine.runRenderLoop(...)` registration does
   `await loading.done()` fade the boot screen and show the hint.

Run loop per frame, in order:

- `dtMs = now - prev`, clamped to 100 ms ceiling. `dt = S.freezeTime ? 0 :
  dtMs / 1000`. `time += dt`. There is no floor clamp and no started flag.
  The loop runs at full speed before any click. This is SNOWFLOW_NOTES root
  cause 4, auto-start.
- `pollInput()`, then character, play-area clamp, figure, contact.
- Rig, post, sky, shadows, `spells.update(dt, ...)`, terrain, figure sync,
  wake, spray. Spells run before terrain so spell brushes sit in the staging
  array when the deform sim pass runs.
- `scene.render()`, `post.endFrame()`, perf marks, `overlay.update(dtMs,
  engine)`, `endFrame()` clears per-frame input accumulators.

dt safety today: controller.js `update` clamps `h` into [1/240, 1/30] before
the acceleration division `(velocity - prevVelocity) / h` (NaN guard commit
4ebf2bc per PROGRESS). That was the only dt division in the tree. Every new
system still owes its own guard, because clamp and damp pass NaN through
forever (SNOWFLOW_NOTES dt rules).

## Teach-back: hint DOM and input

- index.html holds boot DOM ids `view`, `boot`, `boot-bar`, `boot-phase`,
  `hint`, `nogpu`. These ids are frozen (SNOWFLOW_NOTES load-bearing list).
  `#hint` sits bottom centre, z-index 50, `pointer-events: none`, opacity 0,
  `.show` fades it in. Current text already carries the Step 6 spell names:
  surge, lash, blow, shards, devil.
- loading.js grabs the four boot elements at module load. `done()` adds
  `gone` to boot, adds `show` to hint, then after 6000 ms removes boot from
  the DOM and removes `show` from hint. The hint is a one-shot welcome.
- input.js: canvas click requests pointer lock when unlocked.
  `pointerlockchange` sets `input.locked` and drops held keys on unlock.
  Mouse look, surf, wheel all gate on `input.locked`. WASD keys register
  regardless of lock, so the character can walk before the first click.
  Click currently means pointer lock only. Nothing records that play began.
- overlay.js is the F1 settings panel, z-index 80, hidden by default. It
  builds DOM in JS, refreshes readouts on a 250 ms accumulator, and touches
  textContent only when the string changed (`_txt` cache). That pattern is
  the model for HUD updates. The overlay stays a debug tool. The HUD is a
  separate always-on element.

## Teach-back: spell light pool

- spellLights.js: fixed pool, `MAX_SPELL_LIGHTS = 4`, two preallocated
  Float32Arrays, zero per-frame allocation. `begin()` zeroes count.
  `add(x, y, z, radius, r, g, b, intensity)` drops silently when full and
  drops non-positive intensity or radius. `apply(m)` uploads whole arrays
  with `setArray4` plus `setFloat("spellLightCount", count)`.
  `SPELL_LIGHT_UNIFORMS = ["spellLightPos", "spellLightCol",
  "spellLightCount"]` is exported so material constructors cannot drift.
- spellLights.wgsl contract: consumer declares `spellLightPos:
  array<vec4f, 4>`, `spellLightCol: array<vec4f, 4>`, `spellLightCount: f32`,
  and includes `<snowShading>` first for `wrapDiffuse` and
  `snowSubsurface`. `SPELL_LIGHT_MAX` in WGSL must match the JS constant.
  Attenuation is windowed inverse square with a 0.25 soft core, reaching
  exactly zero at radius. Three entry points: `spellLighting` for snow with
  transmission, `spellLightingSurface` for fabric and water,
  `spellLightingParticle` for spray grains.
- spellSystem.js update order is load-bearing: `lights.begin()`, dispatch
  input, update each spell (lights declared here), ease cast blend, then
  `lights.apply(consumer)` for every registered consumer, then water and
  crystals update. A light declared outside that window either gets cleared
  by `begin()` or lands after consumers were already fed. Both failure
  modes are silent.
- Spray material in particles.js shows the full custom WGSL recipe: one
  ShaderMaterial, `shaderLanguage: ShaderLanguage.WGSL`, explicit
  attributes list, explicit uniforms list ending in `...SPELL_LIGHT_UNIFORMS`,
  explicit samplers list, rendering group 2, alpha blending on, depth write
  off, `warmUp()` awaiting `whenReady(material, label, [mesh, false])`.
  The mesh is a static quad grid where `position` carries (index, cornerX,
  cornerY) and the vertex shader places every corner from a data texture.
  Dead grains get size 0, collapsing the quad to a point with zero
  fragments. Registry.js maps names to sources: `<name>VertexShader` and
  `<name>PixelShader` in `ShadersStoreWGSL`, includes in
  `IncludesShadersStoreWGSL`. Babylon dialect varyings and `vertexInputs` /
  `vertexOutputs` / `uniforms.` access appear in spray.vertex.wgsl.

## Proposed diff, split into two gated sub-steps

One system at a time, own commit, own screenshot gate (SNOWFLOW_NOTES safe
diff rules). Step 9a is DOM plus loop flag, zero shader risk. Step 9b is the
marker material. Each reverts alone.

### Step 9a: started flag, dt guard, HUD DOM

Files: index.html, src/ui/hud.js (new), src/main.js. Zero WGSL, zero
materials.

index.html additions, boot ids untouched:

- CSS `#hud` fixed top-left, z-index 60 (above hint 50, below overlay 80,
  below boot 100), `pointer-events: none`, opacity 0, `.show` opacity 1,
  colours from existing vars `--frost`, `--frost-dim`, `--accent`.
- Markup after `#hint`: `<div id="hud"><span id="hud-spice">spice 0</span>
  <span id="hud-time">0:00</span></div>`.

src/ui/hud.js, modelled on overlay `_txt`:

- Class `Hud`, constructor grabs `hud`, `hud-spice`, `hud-time` by id.
- `show()` adds the `show` class once.
- `setSpice(n)` and `setTime(seconds)` write textContent only on change.
  Time formats m:ss from floored seconds. No division by dt anywhere.

src/main.js changes, three small hunks:

1. Import `Hud`, construct beside overlay: `const hud = new Hud();`
2. Before run loop: `let started = false; let elapsed = 0;`
3. Inside loop after `pollInput()`:
   `if (!started && input.locked) { started = true; hud.show(); }`
   `const gameDt = started ? dt : 0;`
   `elapsed += gameDt; hud.setTime(elapsed);`
   Later systems receive `gameDt` where they mean gameplay time. Existing
   systems keep receiving `dt`, preserving current idle animation behind
   the boot fade and before first click.

Polling `input.locked` keeps input.js untouched and reuses the one signal
that already means the player clicked in. Pointer lock loss after start
leaves `started` true, so the timer keeps running through an Esc pause.
That matches a speedrun clock. A pause-on-unlock variant is a later call
for Anthony, flagged here as an open choice with a shipped default.

### Step 9b: spice markers, custom WGSL only

Files: src/game/spice.js (new), src/shaders/spice.vertex.wgsl (new),
src/shaders/spice.fragment.wgsl (new), src/shaders/registry.js,
src/main.js. Zero stock materials. Scene has zero stock lights and black
ambient, so a StandardMaterial marker would render black or compile late
inside a render frame. SNOWFLOW_NOTES root cause 3 bans that pattern.

Design, smallest loop that reads on screen:

- 12 markers. Deterministic placement by golden angle: angle = i * 2.39996,
  radius = 18 + (i % 4) * 14 metres from origin, y from
  `terrain.heightAt(x, z) + 1.2`. Deterministic placement keeps screenshot
  gates reproducible. `PLAY_RADIUS` is 620 (heightfield.js), so markers sit
  well inside the play area.
- One mesh, spray pattern: static quads, `position` = (markerIndex,
  cornerX, cornerY), `alwaysSelectAsActiveMesh`, `freezeWorldMatrix`,
  `doNotSyncBoundingInfo`, rendering group 2.
- Marker state crosses as one uniform array instead of a data texture:
  `spicePos: array<vec4f, 12>` holding (x, y, z, scale). Upload with
  `setArray4("spicePos", this._posData)` only when a marker changes state
  or pulses. Pulse lives in the vertex shader from a `spiceTime` float, so
  CPU upload happens on collect and respawn only.
- Collect test on CPU each frame with gameDt: squared XZ distance to
  character under 2.2 squared collects. Count increments, HUD updates via
  `hud.setSpice(count)`, marker respawns at golden-angle step further out
  with y re-snapped by `heightAt`. Endless loop, count plus elapsed time
  as the score. A win threshold can layer on later without touching the
  marker system.
- Vertex shader: billboard from `camRight` and `camUp` uniforms, pushed per
  frame from the view matrix exactly as particles.js `_pushUniforms` does.
  Scale 0 collapses the quad, same dead-grain trick as spray.
- Fragment shader: radial falloff disc with a bright core, emissive orange
  in linear values near the `--accent` hue, alpha from falloff. Emissive
  output feeds the existing bloom pass, so markers glow with zero new post
  work. Depth test stays on so dunes occlude markers. Depth write off,
  alpha blending on, back face culling off, mirroring spray material flags.

Uniform contract, JS list and WGSL declarations identical:

- attributes: `position`
- uniforms: `viewProjection`, `cameraPos`, `camRight`, `camUp`, `spicePos`,
  `spiceTime`, `spiceGlow`
- samplers: none

Every uniform gets a setter in spice.js `_pushUniforms` plus the array
upload. `viewProjection` follows the spray list precedent. Registry gains
two imports and two entries: `spiceVertexShader`, `spicePixelShader`.

Spell light pool: markers stay emissive-only in 9b. Pool slots belong to
spells, four slots fill fast with two spells up, and a marker light would
need a declaration hook inside spellSystem.update between spell updates
and the consumer apply loop. That edit touches a load-bearing order for
cosmetic gain. Deferred with the exact hook point recorded here. If a
later step wants it, the marker material would also join
`spells.addConsumers(...)` and include `<snowShading>` before
`<snowSpellLights>`, declaring all three spell light uniforms.

main.js wiring for 9b:

1. Construct after spells, before overlay:
   `const spice = new SpiceField(scene, terrain, character, hud);`
2. Warm-up block after `spells.warmUp(...)`:
   `spice.update(0, rig.camera.position); await spice.warmUp();`
   Markers stand visible through the three warm render frames, so the
   pipeline binds behind the loading screen.
3. Loop after `spells.update(...)`, before `terrain.update(...)`:
   `spice.update(gameDt, rig.camera.position);`
   Collect logic reads character position, which is final for the frame at
   that point. Terrain order stays untouched.
4. `spice` joins the `globalThis.SNOWFLOW` handle for console checks.
   Triangle count line may add `spice.triangles` in the same commit.

## Risks

- NaN: gameDt is 0 before start and under freezeTime. Spice update clamps
  `h` into [0, 1/30] and never divides by h or dt. Pulse phase accumulates
  `this._t += h`. Collect test uses squared distances, no sqrt, no
  normalise of a zero vector. Respawn maths uses fixed angles and radii,
  so no NaN source enters marker positions. heightAt on finite x, z stays
  finite inside PLAY_RADIUS. HUD time formats from accumulated seconds,
  never from a rate. The controller h clamp already covers the one known
  division. A NaN here would show as vanished markers or a frozen HUD
  number while the scene stays alive, which the gate checks below catch.
- Reserved WGSL words: banned identifiers patch, filter, pass, sample,
  type, match, move, final, common, plus varying outside Babylon dialect.
  Spice shaders use names markerPos, corner, pulse, glowAmt, coreDist,
  falloff. The word sample stays out of comments too, cheap insurance
  against a careless rename later. This trap already black-screened the
  project once via a variable named patch.
- warmUp: marker material compiles behind the loading screen through
  `whenReady` with the mesh argument, same call shape as spray. Skipping
  it risks a first-frame compile hitch or a silently missing marker set.
  whenReady rejects after 25 s with a WGSL hint, so a compile error fails
  loud at boot instead of hiding in gameplay.
- Stock materials: zero. One ShaderMaterial, WGSL language flag, explicit
  lists. No StandardMaterial, no PBRMaterial, no Babylon lights.
- Uniform drift: JS uniforms list, WGSL declarations, and setters change
  in one commit. A missing setter leaves a zero uniform, markers collapse
  to origin or vanish, visible in the gate shot.
- Alpha sorting: group 2 with depth write off matches spray and water.
  Markers behind the wake may sort imperfectly against spray. Cosmetic,
  watch item in gate shot, fix only if it reads badly.
- HUD over boot: hud z 60 under boot 100, and show waits for pointer lock,
  so HUD can never cover the loading screen. Hint fade at 6 s leaves HUD
  as the only persistent text.
- Timer honesty: elapsed starts at first pointer lock, matching SNOWFLOW
  root cause 4 fix. Screenshot before click must show no HUD and the
  post-click shot starts near 0:00.

## Screenshot gate criteria, Anthony Chrome, player POV

Step 9a gate, two shots:

1. Fresh load, no click: dunes, golden ridges, hooded character, footprint
   track potential, hint visible, HUD absent, no black scene.
2. Click, hold W three seconds: HUD visible top-left reading spice 0 and a
   timer under 0:10 counting up, character advanced, track behind.

Step 9b gate, three shots:

1. Click, stand still: at least two orange glowing markers visible on the
   dunes at readable size, HUD spice 0, scene otherwise identical to the
   Step 2b plus Step 3 pass shot.
2. Walk through a marker: HUD spice reads 1 or higher, collected marker
   gone or respawned further out, timer still counting.
3. Cast spell 3 near a marker: spell effect and marker both render, no
   black frame, no missing terrain. This shot proves the marker material
   coexists with the spell light consumers.

Any black scene, missing HUD, timer running before click, or invisible
markers fails the gate. Build success alone never passes.

## Revert point

Last green overall: Step 2b plus Step 3 gate pass, commits cbfb94a and
86ed9a8 per PROGRESS, with 4a c0f3038, 5 eb53fd1, 6 pushing behind pending
gates. Step 9 work starts only after the pushing steps gate green, and
reverts to the newest gated commit at that time. Inside Step 9, 9b reverts
to the 9a commit, and 9a reverts to the pre-9a commit, each a single
`git revert` of its own commit. Local checkout note: this working tree
shows one Init commit with uncommitted step changes, so commit hashes for
revert come from the pushed history PROGRESS records, verified at push
time by the integrator.
