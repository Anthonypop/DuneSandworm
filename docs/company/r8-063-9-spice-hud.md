# r8-063 Step 9 spice loop plus HUD

Role: employee 63, topic 9-spice-hud. Note only. Source files edited: none.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r7-071, r7-075, r7-080, index.html,
src/main.js, src/ui/overlay.js, src/core/loading.js, src/core/input.js,
src/vfx/particles.js, src/shaders/registry.js, src/spells/spellLights.js.
Gate state: Steps 4a, 5, 6 passed Dec 20 19:19 to 19:22 HKT. Steps 4b, 7a,
7b, 7c, 8 pushed with gates pending per PROGRESS.md. Step 9 starts after the
Step 8 riding gate passes.

## Top recommendation

Ship Step 9a as HUD plus started flag plus timer only. Zero shaders. Zero
markers. Zero spell light pool changes. Prove the clock starts on click and
stays at 0:00 before click. Then ship markers as Step 9b with its own gate.
Reason: the auto-start trap in SNOWFLOW_NOTES root cause 4 lives in this exact
slice, and a DOM-only diff isolates it from marker shader risk.

## Teach-back: original mechanism

### Boot and run loop, src/main.js

- registerShaders runs before scene build. Scene groups: 0 sky, 1 opaque,
  2 alpha. Depth clear stays off for groups 1 and 2. Ambient colour is black.
  Zero stock lights exist. Every material shades itself.
- Build order: sky, shadows, depthPass, terrain, character at origin with
  y from terrain.heightAt(0, 0), figure, spray, contact, wake, spells, worm.
  spells.addConsumers lists terrain, figure body, figure cloth, wake, spray,
  worm materials. Overlay and initInput come after post.
- Warm-up block: shadows and sky primed, then terrain, figure, spray, wake,
  worm, spells warmUp calls, sky whenReady, depthPass warmUp, post passes
  whenReady. Three real scene.render frames follow. spells.finishWarmUp runs
  after those frames, since spell meshes had to stand through them.
- engine.runRenderLoop registers before loading.done fades the boot screen.
  The world runs behind the boot screen and before any click. Click only
  requests pointer lock, per src/core/input.js click handler.
- dt: dtMs caps at 100. dt equals 0 under S.freezeTime, else dtMs / 1000.
  time accumulates dt. Zero started flag exists today.
- Frame order: pollInput, character, figure, contact, rig, post, sky,
  shadows, spells.update, terrain, figure.sync, wake, worm, spray,
  scene.render, post.endFrame, overlay.update, endFrame.
- Spells run before terrain so spell brushes sit ready for the deform pass.
  Any spice collect check that reads character position belongs after
  character.update, and a marker update fits after spells.update.

### Hint DOM, index.html plus src/core/loading.js

- Frozen boot ids: view, boot, boot-bar, boot-phase, hint, nogpu.
- #hint: fixed, left 50 percent, bottom 38px, z-index 50, pointer-events
  none, opacity 0, .show fades in over 700ms. Text today: click to look,
  wasd to move, 1 surge, 2 lash, 3 blow, 4 shards, 5 devil, f1 settings.
- loading.done: bar to 100 percent, 360ms pause, boot gains .gone, hint
  gains .show, after 6000ms boot leaves the DOM and hint loses .show.
- Palette vars from Step 3: --frost #f2e3c6, --frost-dim #b89a72,
  --accent #e07b2a, --ink #160e08. HUD reuses these vars.
- #boot z-index 100, #nogpu z-index 200, overlay #ov z-index 80. HUD slot
  z-index 60 sits above hint and below overlay and boot.

### Overlay pattern, src/ui/overlay.js

- Overlay builds DOM in JS, injects one style block, hides by default,
  toggles with F1. Readouts refresh on a 250ms accumulator.
- _txt writes textContent only when the string changed. HUD copies _txt.
  Steady state DOM writes stay at zero. Timer writes once per second.
- Overlay stays a debug tool. HUD stays a separate always-on element.

### Input signal, src/core/input.js

- input.locked turns true on pointerlockchange when the lock element equals
  canvas. Unlock drops held keys, surf, and spellHeld2.
- WASD registers with or without lock. Mouse look, surf, wheel gate on lock.
- Latching started from input.locked reuses the one signal that already
  means the player clicked in. input.js stays untouched in Step 9a.

### Marker template for Step 9b, src/vfx/particles.js

- SprayField: one ShaderMaterial, ShaderLanguage.WGSL, attributes
  ["position"], explicit uniforms list, explicit samplers list,
  needAlphaBlending true, backFaceCulling false, disableDepthWrite true,
  alphaMode ALPHA_COMBINE, renderingGroupId 2.
- Mesh: static quads, position carries (index, cornerX, cornerY), vertex
  shader places every corner. alwaysSelectAsActiveMesh true, isPickable
  false, freezeWorldMatrix, doNotSyncBoundingInfo. Dead grains get size 0
  and collapse to a point.
- _pushUniforms reads camRight and camUp from the view matrix rows
  v.m[0], v.m[4], v.m[8] and v.m[1], v.m[5], v.m[9]. Billboard basis comes
  unit length from the camera. Zero normalize calls needed.
- warmUp awaits whenReady(material, label, [mesh, false]) behind the
  loading screen. Registry maps spiceVertexShader and spicePixelShader
  keys in ShadersStoreWGSL once Step 9b adds the shader pair.

### Spell light pool, src/spells/spellLights.js

- MAX_SPELL_LIGHTS equals 4. Two preallocated Float32Arrays. begin zeroes
  count. add drops silently when full and drops radius or intensity at or
  below 0. apply uploads setArray4 twice plus setFloat spellLightCount.
- SPELL_LIGHT_UNIFORMS exports the three names so constructors stay in sync.
- Timing trap from r7-075: spells.update runs begin, spell updates, then
  consumer apply inside one call. A spice light declared from main.js after
  spells.update misses the upload for that frame, every frame.
- Verdict stands: Step 9b markers glow emissive only. Pool light for spice
  waits for a hook inside SpellSystem.update as a separate gated diff.

## Exact smallest next diff: Step 9a HUD only

Files: index.html, src/ui/hud.js (new), src/main.js. Three files. Zero WGSL.
Zero materials. Zero registry edits. Zero input.js edits. Zero loading.js
edits.

### index.html

CSS block after the #hint rules, values exact:

```css
#hud {
    position: fixed;
    top: 28px;
    left: 50%;
    transform: translateX(-50%);
    z-index: 60;
    display: flex;
    gap: 28px;
    font-size: 11px;
    letter-spacing: 0.24em;
    text-transform: uppercase;
    color: var(--frost);
    text-shadow: 0 1px 12px rgba(0, 0, 0, 0.8);
    pointer-events: none;
    opacity: 0;
    transition: opacity 700ms ease;
}
#hud.show { opacity: 1; }
#hud-spice { color: var(--accent); }
#hud-time { font-variant-numeric: tabular-nums; }
```

Markup after the #hint div, boot ids untouched:

```html
<div id="hud"><span id="hud-spice">spice 0</span><span id="hud-time">0:00</span></div>
```

Optional same-commit text fix from PROGRESS lash check: hint segment
"2 lash" becomes "hold 2 lash". CEO call. It rides this UI commit cleanly
and stays out of any shader commit.

### src/ui/hud.js (new)

Class Hud. Constructor grabs hud, hud-spice, hud-time by id. Methods:

- show(): adds show class once, guarded by a _shown flag.
- setSpice(n): writes "spice " plus n through the _txt cache pattern.
- setTime(seconds): floors seconds, minutes equals floor(s / 60), rest
  equals s minus minutes times 60, pads rest to two digits, writes m:ss
  through _txt. Division here divides by constant 60. Safe.

### src/main.js, four hunks

1. Import beside Overlay import:
   `import { Hud } from "./ui/hud.js";`
2. Construct beside overlay:
   `const hud = new Hud();`
3. Before engine.runRenderLoop, beside let prev and let time:
   `let started = false;`
   `let elapsed = 0;`
4. Inside the loop right after pollInput():
   ```js
   if (!started && input.locked) { started = true; hud.show(); }
   const gameDt = started ? Math.min(Math.max(dt, 0), 1 / 30) : 0;
   elapsed += gameDt;
   hud.setTime(elapsed);
   ```
5. Add hud to the globalThis.SNOWFLOW handle for console checks.

Existing systems keep receiving raw dt. Idle animation behind the boot fade
stays identical to today. gameDt feeds HUD now and spice markers in Step 9b.
Pointer lock loss after start leaves started true, so the clock runs through
an Esc pause. Speedrun clock behaviour. Pause-on-unlock stays an open call
for Anthony with this shipped default.

## Step 9b sketch, after 9a gate passes

Recorded here so 9a values lock the right shape. Files: src/game/spice.js
(new), src/shaders/spice.vertex.wgsl (new), src/shaders/spice.fragment.wgsl
(new), src/shaders/registry.js, src/main.js.

- 12 markers, golden angle placement: angle equals i times 2.39996,
  radius equals 18 plus (i mod 4) times 14 metres, y equals
  terrain.heightAt(x, z) plus 1.2. Deterministic layout keeps gate shots
  reproducible.
- One mesh on the spray quad pattern, position equals (markerIndex,
  cornerX, cornerY), renderingGroupId 2, alpha blending on, depth write
  off, backFaceCulling false.
- Uniforms exact: viewProjection, cameraPos, camRight, camUp, spicePos
  array vec4f length 12 holding (x, y, z, scale), spiceTime f32,
  spiceGlow f32 value 1.0. Samplers: none. Attributes: ["position"].
  Every uniform gets a JS list entry, a WGSL declaration, and a setter.
- Collect: squared XZ distance under 2.2 squared collects, count rises,
  hud.setSpice(count), marker respawns one golden-angle step further out
  with y re-snapped by heightAt. Endless loop.
- Fragment: radial falloff disc, bright core above 1.0 so existing bloom
  makes the halo, emissive orange near --accent hue, alpha from falloff.
  Depth test stays on so dunes occlude markers.
- main.js wiring: construct after spells, spice.update(0, rig.camera.position)
  plus await spice.warmUp() in the warm-up block, markers visible through
  the three warm frames, per-frame spice.update(gameDt, rig.camera.position)
  after spells.update and before terrain.update.
- Shadow caster and depth prepass registration stay out of 9b. Glow
  billboards gain little from either. Each registration earns its own gate
  only with screenshot evidence asking for it.

## NaN guards

- gameDt clamps into [0, 1/30] and equals 0 before start and under
  freezeTime. Spice and HUD code divide by dt zero times. Elapsed and pulse
  phase accumulate by addition only.
- Controller guard already covers the one known dt division, h clamped into
  [1/240, 1/30], commit 4ebf2bc. Step 9a adds zero new divisions by frame
  time. setTime divides by constant 60 only.
- Step 9b collect test uses squared distances. Zero sqrt, zero normalize of
  a zero vector. Billboard axes come unit length from the view matrix.
- Spawn maths checks Number.isFinite on x, y, z before writing spicePos.
  A failed check skips the candidate. heightAt runs inside the play area.
- HUD numbers derive from accumulated seconds and an integer count. A NaN
  here would freeze the HUD text while the scene stays alive. Gate shots
  check timer motion directly.

## Gate screenshot needed

Anthony Chrome, player POV, live link, three shots for Step 9a:

1. Fresh load, no click, wait 10 seconds: dunes, stillsuit character, worm
   state per Step 8 gate, hint visible, HUD absent, no black scene.
2. Second pre-click frame 10 seconds later: HUD still absent. This pair
   kills the auto-start trap with evidence.
3. Click, hold W three seconds: HUD top centre reading spice 0 with timer
   under 0:10, character advanced, trench track behind, hint fading on the
   original 6 second schedule.

Fail signs: HUD visible before click, timer above 0:10 in shot 3, HUD
covering the hint, black canvas, stuck boot bar. HUD alone proves nothing,
since DOM stayed live over the black canvas in root cause 1. Terrain,
character, and HUD must share the frame.

Step 9b gate later: markers glowing on dunes at standstill, walk-through
collect raising spice to 1, spell 3 cast beside a marker with sand and
marker both lit.

## Risks

- Timer before click: the root cause 4 trap. Started latch plus gameDt 0
  closes it. Gate shots 1 and 2 prove it.
- HUD eating clicks: pointer-events none on #hud, same as #hint. Click
  still reaches canvas and pointer lock still engages.
- HUD over boot: z-index 60 under boot 100, show waits for pointer lock.
  HUD covers the loading screen zero times.
- DOM write churn: _txt cache plus per-second timer text. Steady state
  writes stay at zero.
- Uniform drift in 9b: JS list, WGSL declarations, setters change in one
  commit. spicePos length 12 in WGSL matches Float32Array(48) in JS.
  Grep each uniform name across the three files before push.
- Reserved WGSL words in 9b shaders: patch, filter, pass, sample, type,
  match, move, final, common stay banned as identifiers. Use markerPos,
  corner, pulseAmt, glowAmt, coreDist, falloff. The patch trap already
  black-screened this project once.
- warmUp skip in 9b: marker material compiles behind the loading screen
  through whenReady with the mesh argument, spray call shape. A compile
  error fails loud at boot.
- Stock materials: zero in both sub-steps. Scene ambient is black and zero
  stock lights exist, so a stock material renders black or compiles late.
- Alpha sorting in 9b: group 2 with depth write off matches spray and
  water. Marker against spray sorting stays a cosmetic watch item.
- Scope creep: win threshold, toast lines, pool light, compass, minimap
  all wait behind the 9b gate. One system at a time.

## Revert point

Step 9a lands as one commit on top of the Step 8 riding commit once its
gate passes. CEO records the parent hash in PROGRESS.md at push time.
Revert equals one git revert of the 9a commit. HUD markup, CSS, hud.js,
and the four main.js hunks leave together. Boot ids, hint schedule, dt
flow for existing systems, and every shader stay untouched, so revert
restores the exact Step 8 gated scene. Step 9b later reverts to the 9a
commit the same way.
