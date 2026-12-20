# R7-074 Step 9 Spice Loop plus HUD: WGSL Reserved-Word Audit

Role: WGSL reserved-word auditor. Scope: note only, zero source edits.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/main.js, index.html,
src/core/loading.js, src/core/input.js, src/core/gpuUtil.js,
src/character/controller.js, src/spells/spellLights.js,
src/spells/spellSystem.js, src/shaders/lib/spellLights.wgsl,
src/shaders/registry.js, src/vfx/particles.js, src/spells/crystals.js,
docs/company/r5x-e04-spice-loop.md (old design numbers, old tree).

Verdict: Step 9 can land safely with one custom WGSL marker material,
one HUD DOM sheet, a started flag in main.js, and one light declared
into the existing spell pool through a pre-apply hook. Every new WGSL
identifier must come from the allowlist in section 3. The word a spice
design reaches for first, patch, already killed this scene once.

## 1. Teach-back: original code

### Main loop (src/main.js)

- boot() builds sky, shadows, depth pass, terrain, character, figure,
  spray, contact, wake, spells, post, overlay, in that order.
- Warm-up runs behind the loading screen: terrain, figure, spray, wake,
  spells, sky material, depth pass, every post pass, then three real
  scene.render() frames, then spells.finishWarmUp().
- engine.runRenderLoop starts before loading.done() resolves. The loop
  runs while the boot sheet still covers the canvas.
- dt maths: dtMs clamped at 100 ms, dt = S.freezeTime ? 0 : dtMs / 1000.
  dt 0 reaches every system whenever freezeTime is on.
- Frame order: pollInput, character.update, figure.update,
  contact.update, rig.update, post.update, sky, shadows,
  spells.update, terrain.update, figure.sync, wake.update,
  spray.update, scene.render, overlay.update, endFrame.
- Click only requests pointer lock (src/core/input.js line 46).
  pointerlockchange sets input.locked and clears held keys on unlock.
  Nothing in the original code marks a game start. SNOWFLOW_NOTES.md
  root cause 4 names this gap: a HUD timer copied onto this flow runs
  before the first click.
- Controller guard (controller.js line 117): h = clamp(dt, 1/240, 1/30).
  Acceleration divides by h at lines 144 to 145, so h stays positive.
  Side effect: freezeTime dt 0 still steps the character at h = 1/240.
  The spice timer must therefore gate on its own gameDt, and the world
  dt path stays untouched.
- expDamp(cur, target, rate, dt) = target + (cur - target) *
  exp(-rate * dt). dt 0 returns cur unchanged. Division by dt is the
  poison; damp with dt 0 is inert. SNOWFLOW_NOTES.md states the rule:
  never feed dt 0 into damp or division, clamp and damp pass NaN
  through forever. Step 9 obeys the strict reading anyway.

### Hint DOM (index.html, src/core/loading.js)

- Boot ids are load-bearing: view, boot, boot-bar, boot-phase, hint,
  nogpu. Step 9 adds ids, renames none.
- #hint sits at z-index 50, pointer-events none, opacity 0, .show
  fades it in. loading.done() adds .show, then removes #boot and the
  .show class after 6000 ms.
- Layer ladder today: canvas, #hint 50, overlay sheet, #boot 100,
  #nogpu 200. HUD slots at z-index 60, pointer-events none, pure
  paint, same contract as #hint.
- Current hint text already carries Step 6 spell names: surge, lash,
  blow, shards, devil. Step 9 appends one clause, r restart, keeping
  the rest byte-identical.

### Spell light pool (spellLights.js, lib/spellLights.wgsl)

- Four slots. Two pre-allocated Float32Arrays, pos (xyz, radius) and
  col (rgb, intensity), plus count and scale. Zero per-frame allocation.
- add() drops silently when the pool is full, and drops intensity or
  radius at zero or below. Declaring a fifth light is a safe no-op.
- begin() zeroes count. SpellSystem.update calls begin(), dispatches
  spells, updates spells, then applies the pool to every consumer
  material, then updates water and crystals. Order inside that method
  decides everything for Step 9: a light declared from main.js after
  spells.update() misses the consumer apply for that frame, and the
  next frame begin() wipes it. Spice light needs a hook inside
  SpellSystem.update, between spell updates and the consumer loop.
  Declared there, spice takes a leftover slot and spells keep priority.
- Consumers today: terrain, figure body, figure cloth, wake, spray,
  registered through spells.addConsumers in main.js. A marker material
  that includes snowSpellLights joins that list and declares
  SPELL_LIGHT_UNIFORMS plus snowShading before snowSpellLights.
- WGSL side: SPELL_LIGHT_MAX 4, spellAttenuation windows to zero at
  radius with a 0.25 soft core, spellLighting adds wrap diffuse plus
  snowSubsurface, spellLightingSurface and spellLightingParticle cover
  other surfaces. Count gates the loop, so idle frames cost one branch.
- Scene has zero stock lights and ambientColor black. grep confirms
  zero StandardMaterial, PBRMaterial, PointLight, HemisphericLight in
  src/. Step 9 keeps that record clean.

### Marker material precedent (particles.js, crystals.js)

- ShaderMaterial with shaderLanguage WGSL, attributes ["position"],
  explicit uniforms list, samplers list, needAlphaBlending true,
  alphaMode ALPHA_COMBINE, needAlphaBlending forced true.
- Geometry is data-driven: position encodes index and corner, vertex
  shader reads a data texture or uniform array, writes vWorld style
  varyings, gl_Position via uniforms.viewProjection. Babylon dialect:
  attribute, uniform, varying declarations, vertexInputs,
  vertexOutputs, uniforms.name access.
- warmUp pattern: await whenReady(material, label, [mesh, false]).
  whenReady polls isReady and rejects after 25 s with a WGSL compile
  hint. A reserved word in new WGSL surfaces there, behind the loading
  screen, provided warmUp is wired before loading.done().
- registry.js maps include names (snowSpellLights and friends) and
  shader names (sprayVertexShader, sprayPixelShader pattern). New
  shaders register the same way, before any material construction.

## 2. Reserved-word audit of the current tree

Method: stripped // comments from every src/shaders/**/*.wgsl file,
extracted declared identifiers after let, var, const, uniform,
varying, fn, struct, and compared against the banned list from
SNOWFLOW_NOTES.md plus the wider WGSL reserved set.

Findings:

- Zero banned identifiers declared anywhere in the tree. patch,
  filter, pass, sample, type, match, move, final, common appear in
  comments only. terrain.wgsl line 219 carries the original warning:
  scour, chosen over patch, patch is a reserved keyword in WGSL.
- main appears as the entry function in every whole shader. Legal,
  required, and the only main Step 9 may declare.
- step shadows the WGSL builtin as a local in ridge.wgsl lines 168
  and 258 and snow.fragment.wgsl line 245. It compiles and passed the
  Step 2b plus Step 3 gate. New code still avoids builtin names;
  shadowing invites a silent wrong call during later edits.
- varying and uniform appear as Babylon dialect declaration keywords.
  Legal in declaration position, banned as identifier names.
- Identifier space is free: spice appears zero times in src/, hud
  zero times, gameDt zero times. One settings label reads Spice depth.
  No collision waits for Step 9 names.

## 3. Identifier allowlist and banned replacements

Rule: every new WGSL identifier carries the spice prefix or the vSpice
prefix. Prefixed names dodge the entire reserved set by construction.

Allowlist for the marker shaders:

- Uniforms: viewProjection, cameraPos, camRight, camUp, spiceTime,
  spiceCenters, spiceGlow, plus SPELL_LIGHT_UNIFORMS verbatim
  (spellLightPos, spellLightCol, spellLightCount).
- Varyings: vSpiceWorld, vSpiceUV, vSpiceSeed, vSpiceFade.
- Locals and functions: spiceIdx, spiceCorner, spiceCenter,
  spicePhase, spicePulse, spiceRing, spiceCore, spiceOut.
- JS side mirrors: spiceCenters Float32Array(20), spiceTime number,
  material name "spice", shader names spiceVertexShader and
  spicePixelShader in registry.js.

Banned words with safe replacements. Each banned word is a natural
name for this exact feature, which is the trap:

| Banned | Tempting use | Safe name |
|---|---|---|
| patch | spice patch on the sand | spiceBed, spicePatch |
| filter | falloff curve | spiceFalloff |
| sample | one marker read | spiceTap |
| pass | render stage | spiceStage |
| type | marker kind | spiceKind |
| match | collect test | spiceHit |
| move | drift animation | spiceDrift |
| final | output colour | spiceOut |
| common | shared helper | spiceShared |
| resource | marker pool | spicePool |
| binding | uniform slot | spiceSlot |
| group | marker cluster | spiceCluster |
| texture, sampler | types only, never names | spiceTex, spiceTexSampler |
| distance, length, mix, step, clamp, pow, exp, fract, normalize, dot | builtin shadowing | spiceDist, spiceMix01 |
| uniform, varying, attribute | dialect keywords | declaration position only |
| main | entry point | once per shader, Babylon form |

Struct fields and function parameters count as identifiers. A field
named type or a parameter named sample fails compile the same way a
local does. Comments may use any English; the audit strips comments,
the compiler ignores them.

Pre-commit check for the integrator, run over the two new files:

    grep -nwE 'patch|filter|pass|sample|type|match|move|final|common|resource|binding|group' src/shaders/spice.*.wgsl

Expected result: hits in comments only, zero in code lines.

## 4. Exact proposed diff

Five markers live at once, goal 12 collected inside 120 s, collect
radius 7 m horizontal, respawn 60 to 120 m ahead inside a cone around
facing. Numbers follow r5x-e04-spice-loop.md, respawn band shortened
for on-foot and early surf speeds, first scatter pulled close so the
gate screenshot sees a marker: 18, 30, 45, 65, 90 m.

### New file src/game/spice.js

Class SpiceLoop, constructor(scene, terrain, character). Owns:

- centers: Float32Array(5 * 4), xyz plus seed. y from
  terrain.heightAt(x, z) plus 2.4 hover, refreshed on respawn only.
- One mesh, position attribute (markerIndex, cornerX, cornerY), five
  quads, renderingGroupId 2. One ShaderMaterial "spice", attributes
  ["position"], uniforms viewProjection, cameraPos, camRight, camUp,
  spiceTime, spiceCenters, spiceGlow, ...SPELL_LIGHT_UNIFORMS,
  needAlphaBlending true, backFaceCulling false, disableDepthWrite
  true, alphaMode ALPHA_COMBINE, needAlphaBlending forced true.
  Zero stock materials, zero stock lights.
- state: count, timeLeft 120, phase ready | running | won | lost,
  spiceTime accumulator, nearest index and squared distance.
- update(gameDt, cameraPos): spiceTime += gameDt. Collect and timer
  logic run only when gameDt > 0 and phase is running. Squared
  distances only, zero division by dt, zero damp calls. Respawn uses
  facing forward (sin facing, cos facing), the same convention as
  SpellSystem._handPosition, cone half-angle 0.55 rad, then
  terrain.heightfield.clampToPlayArea on the spawn point.
- declareLight(lights): nearest marker within 40 m calls
  lights.add(x, y, z, 9, 1.0, 0.55, 0.18, 2.2). Pool-full drop is
  the designed failure, spells keep priority by declaration order.
- warmUp(): await whenReady(this.material, "spice material",
  [this.mesh, false]).
- restart(): count 0, timeLeft 120, phase running, fresh scatter.

### New files src/shaders/spice.vertex.wgsl, spice.fragment.wgsl

Vertex: reads spiceCenters by index, billboards the corner with
camRight and camUp, beacon height 14 m tapering through vSpiceUV.y,
pulse scale from spicePulse(spiceTime, spiceSeed). Fragment: radial
bands through spiceRing and spiceCore, orange core, additive-leaning
alpha, fog-free by design at marker range, plus
spellLightingParticle for pool response. Identifiers from section 3
only. Include order: snowShading, then snowSpellLights.

### registry.js, two imports, two entries

    import spiceVert from "./spice.vertex.wgsl?raw";
    import spiceFrag from "./spice.fragment.wgsl?raw";
    spiceVertexShader: spiceVert,
    spicePixelShader: spiceFrag,

### spellSystem.js, three lines

    this.onBeforeApply = null;              // constructor
    if (this.onBeforeApply) this.onBeforeApply(this.lights);
    // placed after spell updates, before the consumer apply loop

### index.html, HUD sheet plus hint clause

    <div id="hud"><span id="hud-count">SPICE 0/12</span><span id="hud-time">2:00</span></div>
    <div id="hud-msg"></div>

CSS: #hud fixed top centre, z-index 60, pointer-events none, opacity
0, .show fades in, frost colour, letter-spacing matching #hint,
tabular numbers. #hud-msg centred, same sheet rules, fades on class
toggle. Hint text gains one clause: r restart. Boot ids untouched.

### main.js, started flag, dt guard, wiring

    const spice = new SpiceLoop(scene, terrain, character);
    spells.addConsumers(spice.material);
    spells.onBeforeApply = (lights) => spice.declareLight(lights);
    await spice.warmUp();   // beside spray and wake warm-up calls

    let started = false;
    document.addEventListener("pointerlockchange", () => {
        if (document.pointerLockElement === canvas && !started) {
            started = true;
            spice.begin();
        }
    });

    const gameDt = started && !S.freezeTime ? Math.min(dt, 1 / 30) : 0;
    spice.update(gameDt, rig.camera.position);
    hudSync(spice);   // textContent only when count or second changes

Placement: gameDt computed beside dt in the render loop, spice.update
after spells.update so collect feedback reads post-move position,
hudSync after scene.render beside overlay.update. World dt, character
update, and every existing system keep current inputs byte-identical.
R key: main.js keydown listener, KeyR while started calls
spice.restart(). Input module stays untouched.

HUD sync detail: cache lastCount and lastSecond, write textContent
only on change, message line shows COLLECTED n/12, YOU WIN, TIME UP,
each fading after 1.6 s through a class toggle. Timer display derives
from Math.ceil(timeLeft), formatted m:ss, frozen at 2:00 pre-start.

## 5. Risks

- NaN: timer and collect maths divide by nothing. gameDt 0 pre-start
  and under freezeTime, spice.update still uploads uniforms with a
  frozen spiceTime, so markers render steady behind the boot sheet
  and during the title moment. Respawn cone maths guards speed-free
  facing, a unit vector by construction. heightAt on a clamped spawn
  point stays inside the play area. One NaN in spiceCenters would
  kill one quad, view matrix stays clean, scene survives. Severity
  contained by design.
- Reserved WGSL words: highest-probability failure, history proves it.
  Mitigated by prefix rule, allowlist, grep check, and warmUp turning
  a compile error into a loading-screen failure with a console trail
  instead of a black scene after click.
- warmUp: marker mesh must stand through the three warm render frames
  like spell meshes do, so construct spice before the warm-up block
  and call spice.warmUp() inside it. Skipping this repeats the stock
  material failure mode with a custom shader: first compile inside a
  live frame, hitch or invisible markers.
- Stock materials: zero added. HUD is DOM, markers are ShaderMaterial,
  light rides the existing pool. Scene keeps zero stock lights.
- Pool starvation: two spells plus ribbon can fill four slots, spice
  light drops that frame. Acceptable, marker emissive carries the read.
- Pointer lock denial: started never flips, timer holds at 2:00, HUD
  shows ready state. Gate environment is Anthony Chrome desktop,
  pointer lock proven in Step 2b plus Step 3 gate.
- Uniform drift: spiceCenters declared array<vec4f, 5> in WGSL, JS
  list entry plus setArray4 each frame, same contract as
  spellLightPos. A missing list entry fails silent in Babylon, marker
  collapses to origin. Gate screenshot catches it, first marker sits
  18 m ahead in plain view.
- Depth: group 2 with depth write off and depth test on, dune crests
  occlude marker bases, beacon tops stay visible. TAA and bloom treat
  the orange core as a bright source, exposure frozen, watch for
  white clipping in the gate shot.

## 6. Screenshot gate criteria, Anthony Chrome, player POV

1. Boot completes, SANDWORM title, dunes and golden ridges match the
   Step 2b plus Step 3 gate frame. No black scene, no stall at the
   compiling pipelines phase.
2. Pre-click frame: HUD reads SPICE 0/12 and 2:00, timer frozen across
   two screenshots ten seconds apart, at least one orange beacon
   visible ahead, hint line visible with r restart clause.
3. Click locks pointer, W advances, footprint track forms, timer
   counts down, HUD count unchanged until a marker is reached.
4. Riding or walking through a marker: count increments, message
   flashes, marker respawns ahead, sand near the next marker carries
   a warm pool of light.
5. Cast a spell beside a marker: spell light and marker light coexist,
   terrain shading stays coherent, no white disc burned into the sand.
6. R restarts: count 0/12, timer 2:00 counting, fresh scatter ahead.
7. Console clean: zero WGSL compile errors, zero whenReady timeouts.

Fail any line, revert whole Step 9 diff, markers and HUD leave
together, prior gate frame is the fallback.

## 7. Revert point

Step 9 lands as one commit on top of the Step 8 gate commit, own push,
own screenshot. Revert is git revert of that single commit: two new
shader files, one new game file, hunks in registry.js, spellSystem.js,
index.html, main.js. Local tree currently carries uncommitted step
diffs over Init 5450397, so the integrator snapshots or commits the
green Step 8 state before stacking Step 9. Last proven green frame:
Step 2b plus Step 3 gate, Dec 20 2026 19:01 HKT.
