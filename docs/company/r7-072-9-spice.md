# r7-072 Step 9 Spice Loop plus HUD, diff author note

Role: diff author. Scope: design plus exact proposed diff. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, src/main.js, index.html,
src/core/input.js, src/core/loading.js, src/core/gpuUtil.js,
src/spells/spellSystem.js, src/spells/spellLights.js,
src/shaders/lib/spellLights.wgsl, src/spells/crystals.js,
src/character/controller.js, src/shaders/registry.js,
docs/company/r5x-e04-spice-loop.md, docs/company/r5-18-hud.md.
Gate state at writing: Step 2b plus Step 3 PASSED in Anthony Chrome.
Step 4a, 5, 6 pushing. Step 9 lands after Step 7 and Step 8 gates pass.

## Verdict

Ship Step 9 as three commits, one screenshot gate each, per safe diff rules:

- 9a: started flag, dt guard, static HUD DOM. DOM plus main.js only. Zero WGSL.
- 9b: spice markers, custom WGSL, collect loop, timer, win and timeup, R restart.
- 9c: polish only after 9b gate passes. Collect light in the spell pool, pause on
  pointer unlock, compass strip. Each item its own commit.

Reason for the split: 9a fixes the auto-start root cause from SNOWFLOW_NOTES.md
item 4 with zero render risk. 9b adds the first new material since the rebuild,
so it gets a gate where a black scene can only mean the marker shader or its
warmUp wiring. Bundling them would blur that signal.

## Teach-back: original code

### Main loop, src/main.js

- boot() builds every system in dependency order: engine, scene, rig, sky,
  shadows, depthPass, terrain, character controller, figure, spray, contact,
  wake, spells, post, overlay, input.
- Warm-up block, lines 187 to 210 approx: shadows.update, sky.render(rig, 0),
  terrain.warmUp, terrain.update(cam, char, 0), figure.update(0), figure.sync,
  figure.warmUp, spray.update(0, cam), spray.warmUp, wake.warmUp,
  spells.warmUp(char + 3 offset), whenReady(sky.material), depthPass.warmUp,
  post.update(0, 0, rig.distance), whenReady on every post pass, then three real
  scene.render() frames, then spells.finishWarmUp().
- Run loop, engine.runRenderLoop: dtMs clamped to 100, dt = freezeTime ? 0 :
  dtMs / 1000, time += dt, pollInput, then character.update(dt, rig),
  clampToPlayArea, figure.update, contact.update, rig.update, post.update,
  sky.update, sky.render(rig, time), shadows.update, spells.update(dt, camPos),
  terrain.update, figure.sync, wake.update, spray.update, scene.render,
  post.endFrame, perf marks, overlay.update, endFrame.
- loading.done() runs after runRenderLoop registration. The loop is already
  live while the boot screen fades. Click only requests pointer lock, in
  src/core/input.js canvas click handler. Keys work with zero pointer lock:
  pollInput reads the keys map regardless of input.locked. So today the
  character walks before the first click if W is held. That is the auto-start
  behaviour SNOWFLOW_NOTES.md flags.
- scene.ambientColor is black and the scene holds zero stock lights. Every
  material computes its own lighting. grep confirms zero StandardMaterial and
  zero PBRMaterial in src today. Step 9 keeps that count at zero.
- Rendering groups: sky 0, opaque 1, alpha water and spray 2. Depth clear is
  disabled for groups 1 and 2, so group 2 depth-tests against group 1.

### dt and NaN, controller guard

- CharacterController.update clamps h = min(max(dt, 1/240), 1/30) before the
  acceleration division. dt 0 can no longer poison lean, carve, camera roll.
- Side effect: update(0) still steps the sim at h = 1/240. At 60 fps that is
  roughly quarter-speed creep with keys held. So a started gate that feeds
  gameDt = 0 into the full chain still moves the character and still accepts
  spell casts. The gate must skip update calls. Feeding zero is the exact
  shape of the original black-scene bug, and it stays banned here.
- expDamp(cur, target, rate, dt) in src/core/camera.js is safe at dt 0:
  exp(0) = 1, value holds. damp in figure.js has the same form.
- Warm-up already calls terrain.update(..., 0), figure.update(0),
  spray.update(0, ...), post.update(0, ...) once each, behind the boot screen.
  Those dt 0 calls are proven. Per-frame repetition is unproven for cloth
  Verlet, so the pre-start branch below skips figure and contact entirely.

### Hint DOM and layer ladder, index.html plus loading.js

- Boot DOM ids frozen: view, boot, boot-bar, boot-phase, hint, nogpu.
- #hint: fixed, bottom centre, z-index 50, pointer-events none, opacity 0,
  .show fades in. loading.done() adds .show, then removes #boot and removes
  .show after 6000 ms. Hint text already carries the Step 6 spell names.
- Ladder today: canvas auto, hint 50, overlay #ov 80 (built in
  src/ui/overlay.js, catches clicks), boot 100, nogpu 200.
- HUD slot: z-index 40, pointer-events none, under hint, under overlay, under
  boot. HUD is pure paint. Clicks fall through to canvas everywhere.
- HUD lesson from the black scene: DOM paints over any canvas state and HUD
  values come from CPU state, so a live HUD proves the loop runs and proves
  nothing about the render. Gate stays player POV screenshots.

### Spell light pool, spellLights.js plus spellSystem.js

- SpellLights: fixed pool, MAX_SPELL_LIGHTS = 4, two pre-allocated
  Float32Arrays, pos (x, y, z, radius), col (r, g, b, intensity), count, scale.
- Frame contract inside SpellSystem.update: lights.begin() clears count,
  spells update and declare lights via lights.add, then lights.apply(mat)
  pushes setArray4 spellLightPos, setArray4 spellLightCol, setFloat
  spellLightCount into every registered consumer. Consumers today, wired in
  main.js: terrain.material, figure.bodyMat, figure.clothMat, wake.material,
  spray.material. Water and crystals read the pool inside the spell system.
- add() drops silently past 4 slots and drops intensity or radius at zero.
  Nothing persists between frames. A system that stops declaring stops
  lighting, zero teardown.
- WGSL side, lib/spellLights.wgsl: consumer declares uniform spellLightPos:
  array of vec4f size 4, spellLightCol likewise, spellLightCount f32, includes
  snowShading first, then snowSpellLights. JS uniform list entry plus setter
  plus WGSL declaration must match, per SNOWFLOW_NOTES.md frozen rules.
- Consequence for spice: a collect flash declared after spells.update returns
  misses every consumer that frame, then begin() wipes it next frame. Declaring
  before spells.update gets wiped by begin(). A spice light therefore needs a
  hook inside SpellSystem.update between begin and apply. That is 9c work.
  9b markers consume zero pool slots and declare zero lights.

### Data-driven mesh pattern, crystals.js as template

- CrystalField: one Mesh, VertexData positions carrying (index, vertex, 0),
  RawTexture RGBA float data rows, vertex shader textureLoad places geometry,
  ShaderMaterial with shaderLanguage WGSL, attributes list, uniforms list,
  samplers list, SPELL_LIGHT_UNIFORMS spread where needed.
- warmUp plants real geometry, updates, sets mesh visible, pushes uniforms,
  awaits whenReady(material, label, [mesh, false]). whenReady polls isReady
  and rejects at 25 s with a WGSL compile hint. finishWarmUp retires the
  synthetic geometry after main warm-up frames draw it.
- Mesh flags: alwaysSelectAsActiveMesh true, isPickable false,
  freezeWorldMatrix, doNotSyncBoundingInfo true, metadata triangles.
- registry.js: every WGSL file imported with ?raw, includes into
  IncludesShadersStoreWGSL, whole shaders into ShadersStoreWGSL under
  nameVertexShader and namePixelShader. registerShaders runs before any
  material construction. A new shader pair needs two imports plus two entries.
- Terrain API: terrain.heightAt(x, z), heightfield.clampToPlayArea(v),
  PLAY_RADIUS = 620 in src/terrain/heightfield.js.
- Character fields: position Vector3, velocity, facing yaw radians with
  forward (sin facing, cos facing), speed, speed01. Rig yaw starts at 2.4 rad,
  forward (sin yaw, cos yaw). Opening camera looks along rig yaw, character
  facing starts at 0. First scatter must use rig yaw heading so markers sit
  in the opening view.

## Proposed diff 9a: started flag, dt guard, HUD DOM

Files: index.html, src/main.js. New file src/game/hud.js optional; static DOM
in index.html plus a small Hud class keeps main.js hunks tiny. Choose hud.js.

### index.html additions

Insert after the #hint div, boot ids untouched:

```html
<div id="hud">
    <div id="hud-spice">SPICE 0 / 12</div>
    <div id="hud-time">2:00</div>
    <div id="hud-bearing"></div>
    <div id="hud-msg"></div>
</div>
```

CSS block after the hint rules, palette vars from Step 3 reused:

```css
#hud { position: fixed; inset: 0; z-index: 40; pointer-events: none;
       opacity: 0; transition: opacity 700ms ease;
       font-variant-numeric: tabular-nums; }
#hud.show { opacity: 1; }
#hud-spice { position: absolute; top: 22px; left: 26px; font-size: 13px;
       letter-spacing: 0.24em; color: var(--frost);
       text-shadow: 0 1px 12px rgba(0,0,0,0.8); }
#hud-time { position: absolute; top: 16px; left: 50%;
       transform: translateX(-50%); font-size: 26px; font-weight: 200;
       letter-spacing: 0.18em; color: var(--frost);
       text-shadow: 0 1px 12px rgba(0,0,0,0.8); }
#hud-time.low { color: var(--accent); }
#hud-bearing { position: absolute; top: 58px; left: 50%;
       transform: translateX(-50%); font-size: 11px;
       letter-spacing: 0.24em; color: var(--frost-dim);
       text-shadow: 0 1px 12px rgba(0,0,0,0.8); }
#hud-msg { position: absolute; top: 24%; left: 50%;
       transform: translateX(-50%); font-size: 15px;
       letter-spacing: 0.3em; text-transform: uppercase;
       color: var(--frost); text-shadow: 0 1px 14px rgba(0,0,0,0.85);
       opacity: 0; transition: opacity 400ms ease; }
#hud-msg.show { opacity: 1; }
```

Zero backdrop-filter. Blur over the WebGPU canvas costs repaint every frame
and buys little at this size. Timer sits top centre; compass strip stays out
of 9a and 9b, so the timer and compass collision from r5-18 cannot occur.

### src/game/hud.js, new, DOM only

```js
export class Hud {
    constructor() {
        this.root = document.getElementById("hud");
        this.spiceEl = document.getElementById("hud-spice");
        this.timeEl = document.getElementById("hud-time");
        this.bearingEl = document.getElementById("hud-bearing");
        this.msgEl = document.getElementById("hud-msg");
        this._spiceShown = -1;
        this._secShown = -1;
        this._bearingShown = "";
        this._msgUntil = 0;
    }
    show() { this.root.classList.add("show"); }
    message(text, seconds, now) {
        this.msgEl.textContent = text;
        this.msgEl.classList.add("show");
        this._msgUntil = now + seconds;
    }
    update(spice, goal, timeLeft, bearingText, now) {
        if (spice !== this._spiceShown) {
            this._spiceShown = spice;
            this.spiceEl.textContent = "SPICE " + spice + " / " + goal;
        }
        const sec = Math.max(0, Math.ceil(timeLeft));
        if (sec !== this._secShown) {
            this._secShown = sec;
            const m = Math.floor(sec / 60);
            const s = sec - m * 60;
            this.timeEl.textContent = m + ":" + (s < 10 ? "0" : "") + s;
            this.timeEl.classList.toggle("low", sec <= 15);
        }
        if (bearingText !== this._bearingShown) {
            this._bearingShown = bearingText;
            this.bearingEl.textContent = bearingText;
        }
        if (this._msgUntil && now > this._msgUntil) {
            this._msgUntil = 0;
            this.msgEl.classList.remove("show");
        }
    }
}
```

DOM writes happen on value change only. Bearing text updates at most when the
rounded string changes. Zero per-frame string garbage beyond that check.

### src/main.js hunks for 9a

Import plus construction beside overlay creation:

```js
import { Hud } from "./game/hud.js";
const hud = new Hud();
```

Started flag plus start handler, placed before the run loop. Start latches on
first canvas click or first pointer lock, whichever lands first. Pointer lock
can fail in an iframe embed; click alone still starts the run and the timer.

```js
let started = false;
const startRun = () => {
    if (started) return;
    started = true;
    hud.show();
    hud.message("collect 12 spice blooms", 4, time);
};
canvas.addEventListener("click", startRun);
document.addEventListener("pointerlockchange", () => {
    if (document.pointerLockElement === canvas) startRun();
});
```

Run loop branch. Pre-start frames render the backdrop and skip every sim
system. dt guard stays: dtMs clamp 100, freezeTime zero, plus started gate
through call skipping. time advances only after start, so sky cloud motion
and spell clocks hold still behind the title moment.

```js
const dt = S.freezeTime ? 0 : dtMs / 1000;
const gameDt = started ? dt : 0;
time += gameDt;
pollInput();
if (started) {
    // existing chain unchanged, dt replaced by gameDt in each call:
    // character, clamp, figure, contact, rig, post, sky, shadows,
    // spells, terrain, figure.sync, wake, spray
} else {
    post.update(0, 0, rig.distance);
    sky.update();
    sky.render(rig, time);
    shadows.update(rig.camera, sky.sunDir);
    terrain.update(rig.camera.position, character.position, 0);
    figure.sync(rig.camera.position);
}
scene.render();
```

Perf marks and overlay.update stay outside the branch, unchanged. endFrame
stays last, unchanged. Expose hud plus a started getter on globalThis.SNOWFLOW
for gate checks: `get started() { return started; }` inside the object literal
needs care; simpler, assign `globalThis.SNOWFLOW.hud = hud` and read state
through spice in 9b. Keep 9a minimal: hud only.

Known limit accepted in 9a: Esc unlock keeps sim and timer running, matching
original behaviour. Pause on unlock is 9c, with its own gate, because pausing
the sim changes feel for every system at once.

## Proposed diff 9b: spice markers plus collect loop

Files: new src/game/spice.js, new src/shaders/spice.vertex.wgsl,
new src/shaders/spice.fragment.wgsl, src/shaders/registry.js (2 imports,
2 entries), src/main.js (construct, warmUp, update call, SNOWFLOW handle).
Zero edits to spells, terrain, character, input, loading, index.html.

### Game rules, from r5x-e04, trimmed to v1

- ACTIVE_BLOOMS 5, SPICE_GOAL 12, TIME_LIMIT 120 s, COLLECT_RADIUS 7 m
  horizontal, segment test from previous to current character position.
- First scatter distances 45, 72, 100, 128, 156 m along rig yaw heading,
  cone offsets spread across plus or minus 0.4 rad, staggered spawn-in.
- Respawn band 95 to 175 m, cone half angle 0.55 rad around travel heading
  (velocity direction past 8 m/s, facing below that), forward dot above 0.75,
  min separation 35 m from live blooms, 8 rejection tries, fallback cone
  centre at 130 m. Candidate radius from origin capped at PLAY_RADIUS minus
  40, so markers stay inside the clamp area. y from terrain.heightAt.
- Recycle: distance past 280 m, or behind heading with distance past 90 m.
- Collectable after spawnT passes 0.5. One collect per bloom per frame.
  Win check fires on the twelfth collect before any respawn.
- States: idle (pre-start, markers visible, timer held), playing, won,
  timeup. R restarts from won or timeup, and also mid-run. Character position
  stays; scatter replays from current heading. Restart key listener lives in
  spice.js, keydown code KeyR, repeat ignored.
- Nearest bloom: bearing plus distance for HUD text, hysteresis 10 m so the
  target holds steady. Bearing text form: arrow glyph plus metres, computed
  relative to rig yaw, updated through hud.update string cache.
- Timer decrements by gameDt in playing state only. dt arrives from main,
  already clamped and started-gated. spice.update receives gameDt and returns
  early at gameDt zero after refreshing uniforms, so freezeTime holds the run.

### Marker mesh and material, custom WGSL only

One Mesh, 5 quads, position attribute (bloomIndex, cornerX, cornerY) with
cornerY 0 at ground and 1 at top, following the spray quad pattern.
RawTexture 5 by 1 RGBA float, row holds (x, groundY, z, bright01) per bloom,
uploaded on spawn, collect, recycle, nearest change. Pulse runs off a time
uniform in shader, so the texture stays still between events.

Vertex shader sketch, identifiers checked against the banned list:

```wgsl
attribute position: vec3f; // bloomIndex, cornerX, cornerY
uniform viewProjection: mat4x4f;
uniform cameraPos: vec3f;
uniform spiceTime: f32;
uniform spiceDim: f32;
var spiceTex: texture_2d<f32>;
var spiceTexSampler: sampler;
varying vUv: vec2f;
varying vBright: f32;
varying vDim: f32;

@vertex
fn main(input: VertexInputs) -> FragmentInputs {
    let idx = i32(vertexInputs.position.x);
    let row = textureLoad(spiceTex, vec2i(idx, 0), 0);
    let base = row.xyz;
    let toCam = uniforms.cameraPos - base;
    let flatLen = max(length(toCam.xz), 0.001);
    let right = vec3f(-toCam.z / flatLen, 0.0, toCam.x / flatLen);
    let pulse = 0.85 + 0.15 * sin(uniforms.spiceTime * 2.4 + f32(idx) * 1.7);
    let halfW = 1.1 * pulse;
    let height = 16.0;
    let cx = vertexInputs.position.y;
    let cy = vertexInputs.position.z;
    var world = base + right * (cx * halfW);
    world.y = base.y + cy * height;
    vertexOutputs.vUv = vec2f(cx * 0.5 + 0.5, cy);
    vertexOutputs.vBright = row.w;
    vertexOutputs.vDim = uniforms.spiceDim;
    vertexOutputs.position = uniforms.viewProjection * vec4f(world, 1.0);
}
```

Fragment sketch: vertical beam, bright diamond core low in the quad, additive.

```wgsl
varying vUv: vec2f;
varying vBright: f32;
varying vDim: f32;

@fragment
fn main(input: FragmentInputs) -> FragmentOutputs {
    let u = abs(vUv.x - 0.5) * 2.0;
    let beam = pow(max(1.0 - u, 0.0), 2.2) * pow(1.0 - vUv.y, 1.6);
    let coreD = abs(vUv.x - 0.5) * 2.0 + abs(vUv.y - 0.10) * 6.0;
    let core = smoothstep(0.55, 0.05, coreD);
    let glow = beam * 0.55 + core * 1.6;
    let tint = vec3f(1.0, 0.45, 0.10);
    let gain = mix(0.75, 1.5, vBright) * vDim;
    fragmentOutputs.color = vec4f(tint * glow * gain, glow * gain);
}
```

Material setup mirrors crystals: ShaderMaterial name spiceMarker, vertex
spice, fragment spice, attributes position, uniforms viewProjection,
cameraPos, spiceTime, spiceDim, samplers spiceTex, shaderLanguage WGSL,
needAlphaBlending true. mat.alphaMode ALPHA_ADD, mat.backFaceCulling false,
mat.disableDepthWrite true. mesh.renderingGroupId 2, alwaysSelectAsActiveMesh
true, isPickable false, freezeWorldMatrix, doNotSyncBoundingInfo true.
Depth test stays on, so dunes occlude the beam base correctly. Zero shadow
caster registration. Zero depth prepass registration: additive glow writes no
depth, and SSR plus DoF treat marker pixels as background in v1. Flagged as a
visual limit for the gate screenshot, fixable later with a prepass material.

Uniform setters, every uniform in the JS list gets a setter, every setter
matches a WGSL declaration: setFloat spiceTime and spiceDim each update,
cameraPos via setVector3 or the onApply pattern used by neighbours, spiceTex
set once at construction. viewProjection is Babylon supplied.

Registry entries: spiceVertexShader, spicePixelShader, imports spiceVert and
spiceFrag with ?raw, placed beside crystal entries.

### spice.js API

```js
export class SpiceLoop {
    constructor(scene, terrain, character, rig, hud) { ... }
    async warmUp() {
        this._pushUniforms(0);
        await whenReady(this.material, "spice material", [this.mesh, false]);
    }
    start(now) { state playing, timer 120, count 0, scatter from rig yaw }
    update(gameDt, cameraPos, now) { timer, collect, recycle, nearest,
        uniforms, hud.update(...) }
}
```

Construction places the first scatter immediately, markers visible behind the
boot fade as a goal preview, state idle. start(now) called from main startRun
resets count and timer and re-scatters, so pre-start wandering time, which
cannot happen under the 9a gate, still cannot skew the run. HUD message on
collect at counts 1, 6, 11; win message plus spiceDim to 1.4 gold hold;
timeup message plus spiceDim to 0.25. R restart calls start(now) plus message.

Main wiring for 9b, three hunks:

```js
import { SpiceLoop } from "./game/spice.js";
const spice = new SpiceLoop(scene, terrain, character, rig, hud);
```
placed after spells construction, before post. Warm-up line after
spells.warmUp, before the three warm frames, so the marker pipeline binds
during those frames with real scatter geometry standing:

```js
await spice.warmUp();
```

Update call inside the started branch, after spells.update and before
terrain.update, so collect reads the fresh character position and HUD writes
land before scene.render:

```js
spice.update(gameDt, rig.camera.position, time);
```

startRun gains one line: spice.start(time). SNOWFLOW handle gains spice.

## Risks

- NaN: spice maths divides by heading length, distance, and flatLen. Guard
  every divisor with max(len, 0.001) in JS and WGSL, following spellLights
  attenuation style. Heading at zero speed falls back to facing. Bearing
  atan2 with both args zero returns 0 in JS, safe. Timer and count stay
  finite by construction. gameDt zero early-return blocks spawnT division.
  Pre-start branch skips sim calls, so the dt 0 creep and the original
  camera-roll poison path both stay closed.
- Reserved WGSL words: banned list patch, filter, pass, sample, type, match,
  move, final, common. Proposed identifiers: spiceTex, spiceTime, spiceDim,
  vUv, vBright, vDim, base, right, pulse, halfW, height, beam, core, glow,
  tint, gain. All clear. Word spice appears in JS strings and DOM ids only,
  plus uniform names spiceTime and spiceDim, which are legal identifiers.
- warmUp: marker material compiles behind boot via whenReady with the real
  mesh and real scatter, then binds in the three warm frames. A compile error
  rejects boot with the label spice material, loud and attributable, instead
  of a first-collect hitch or a silent black scene. finishWarmUp unnecessary:
  scatter geometry is real game state, visible in frame one by design.
- Stock materials: zero added. Marker is ShaderMaterial WGSL. HUD is DOM.
  Scene keeps zero stock lights, so nothing waits on a light that never comes.
- Uniform drift: JS list viewProjection, cameraPos, spiceTime, spiceDim plus
  sampler spiceTex must match WGSL declarations one for one. A missing setter
  leaves a zero uniform: spiceDim zero means invisible markers with a live
  HUD, which the gate screenshot catches in one frame.
- Light pool contention: 9b declares zero pool lights, so spells keep all
  four slots. 9c collect flash must declare through a hook inside
  SpellSystem.update and must yield when the pool is full, which add()
  already enforces by silent drop.
- Spawn fairness: candidate past PLAY_RADIUS minus 40 gets rejected, fallback
  cone centre clamped into radius. Slope rejection stays out of v1; beam
  height 16 m carries trough spawns, core sits 1.6 m over ground point.
  Steep-face clipping is a gate watch item.
- HUD over title: hud starts opacity 0, show() fires in startRun only.
  Message timer starts at startRun, so the welcome line cannot burn during
  loading, fixing the r5-18 wiring fault.
- Timer fairness: timer runs from first click, pointer lock success or
  failure alike. Esc pause absent in v1, stated in gate notes for Anthony.

## Screenshot gate criteria

9a gate, Anthony Chrome, player POV:
1. Boot fade complete, zero click: dunes, golden ridges, hooded character,
   spice markers absent, HUD absent, hint line visible. Hold W for 3 s with
   zero click: character stays put, footprint track unchanged.
2. Click, then W for 3 s: pointer locked, character advanced, track behind,
   HUD visible reading SPICE 0 / 12 and 2:00 ticking down, welcome message up.
3. Wait 10 s pre-click on a fresh load, then click: timer starts at 2:00.
   Any lower first reading fails the gate.
4. F1 overlay open: overlay paints above HUD, sliders clickable, HUD text
   still readable at left. Hint line paints above HUD while visible.
5. Console: zero WGSL errors, zero whenReady rejections. Scene matches the
   Step 2b plus Step 3 passed frame in palette and composition.

9b gate, Anthony Chrome, player POV:
1. Pre-click frame: five orange beams ahead in opening view, nearest beam
   brightest, HUD absent, character centred, no black scene.
2. Click plus ride toward nearest beam: HUD bearing distance shrinks, beam
   grows, core diamond readable, beam base occluded correctly by dune crests.
3. Collect frame or frame right after: HUD reads SPICE 1 / 12, message up,
   collected beam gone, replacement beam visible ahead inside the cone.
4. Timer under 0:15: timer text in accent colour. Console force via
   SNOWFLOW.spice for win and timeup frames: win holds beams bright with win
   message, timeup dims beams with timeup message, R restarts to 0 / 12 and
   2:00 with fresh scatter ahead.
5. Spell keys 1 to 5 still cast with markers up, spell light still washes
   sand and robe, frame rate feel unchanged. Console zero errors.

Fail rule: any black canvas, invisible markers with live HUD, timer running
pre-click, or character moving pre-click stops the step. Revert first,
diagnose from the note, re-land as a smaller diff.

## Revert point

Record the last green commit hash in PROGRESS.md at each push: Step 8 gate
commit before 9a, 9a gate commit before 9b. Revert is one commit each:
git revert of the 9b commit removes spice.js, both WGSL files, registry
entries, and main hunks, leaving 9a intact. Revert of 9a removes hud.js, HUD
DOM and CSS, started branch, restoring original auto-start loop exactly.
Boot DOM ids, sun, exposure, palette literals, deformation channels, cloth
rows, and spell light contract stay untouched through both commits, so revert
cannot disturb frozen values.

## Exact next diff

Land 9a only: index.html HUD DOM plus CSS block, new src/game/hud.js,
src/main.js import, Hud construction, started flag with startRun, run loop
started branch with backdrop chain, hud on SNOWFLOW handle. Push, screenshot
gate per 9a criteria, then 9b as its own commit.
