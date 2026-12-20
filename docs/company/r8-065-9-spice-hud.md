# r8-065 Step 9 spice loop plus HUD

Employee 65, round 8. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r7-071, r7-075, r7-080,
index.html, src/main.js, src/core/input.js, src/core/loading.js,
src/ui/overlay.js, src/vfx/particles.js, src/shaders/registry.js,
src/spells/spellLights.js.

Gate state from the task brief: Steps 4a, 5, 6 passed Dec 20 19:19 to
19:22 HKT. Step 4b gate pending. Worm slices and riding come before
Step 9. This note plans Step 9 for its turn in that order.

## Teach-back: original mechanism

### Boot and frame loop, src/main.js

- registerShaders runs before any material exists.
- Scene groups: 0 sky, 1 opaque, 2 alpha. Depth clear stays off for
  groups 1 and 2. Ambient colour is black. Stock lights count is zero.
  Each material shades itself.
- Build order: sky, shadows, depth prepass, terrain, character, figure,
  spray, contact, wake, spells, worm, post, overlay, input.
- spells.addConsumers lists each surface spell light can touch:
  terrain, figure body, figure cloth, wake, spray, worm.
- Warm-up runs behind the boot screen. Each system awaits warmUp.
  Three real scene.render frames follow. spells.finishWarmUp runs
  after those frames. Spell meshes stand through the frames, so their
  pipelines bind before play.
- engine.runRenderLoop starts before loading.done fades the boot
  screen. The world runs before any click. Click only asks for
  pointer lock, src/core/input.js click handler. Zero started flag
  exists today. SNOWFLOW_NOTES root cause 4 names this auto-start trap.
- Frame dt: dtMs caps at 100. dt equals dtMs / 1000. freezeTime forces
  dt to 0. There is no floor clamp in main.js.
- Frame order: pollInput, character, figure, contact, rig, post, sky,
  shadows, spells, terrain, figure sync, wake, worm, spray, render,
  overlay, endFrame. Spells run before terrain, so spell brushes sit
  ready when the deform sim runs.

### Hint DOM, index.html plus src/core/loading.js

- Frozen boot ids: view, boot, boot-bar, boot-phase, hint, nogpu.
- #hint: fixed, bottom 38px, z-index 50, pointer-events none,
  opacity 0, .show fades it in over 700ms.
- loading.done adds gone to boot and show to hint. Six seconds later
  boot leaves the DOM and hint loses show. Hint life ties to load end.
  Player action plays no part.
- Current hint text passed the Step 6 gate. Keep it exact in Step 9a.
  The hold 2 lash wording stays a later UI call.

### Overlay pattern, src/ui/overlay.js

- Overlay is the F1 settings panel, z-index 80, hidden by default.
- DOM builds in JS. Readouts refresh on timers. _txt writes
  textContent only when the string changed. HUD copies that cache
  trick. HUD stays a separate always-on element once play starts.

### Spell light pool, src/spells/spellLights.js

- Pool size is 4. MAX_SPELL_LIGHTS equals 4 in JS. WGSL holds the
  matching SPELL_LIGHT_MAX value.
- begin zeroes count each frame. Spells declare lights during their
  update. apply uploads pos, col, count to each consumer inside
  spells.update.
- A spice light declared from main.js after spells.update misses the
  upload window for that frame. Count and array contents can disagree.
  r7-075 proved this timing trap.
- Verdict: spice markers glow through emissive colour plus bloom.
  Pool slots stay with spells. A marker light needs a hook inside
  SpellSystem.update, with its own diff and gate, later.

### Spray template for the marker step, src/vfx/particles.js

- One ShaderMaterial, WGSL flag, attributes list, uniforms list,
  samplers list, rendering group 2, alpha blending on, depth write
  off, back face culling off.
- Static quad mesh. position carries index plus corner. Vertex shader
  places each corner. Size 0 collapses a dead quad to a point.
- warmUp awaits whenReady with material, label, mesh args.
- Registry maps spiceVertexShader and spicePixelShader style names
  into ShadersStoreWGSL. A new shader pair needs two registry entries
  before material construction.

## Exact smallest next diff: Step 9a HUD plus started flag

Scope: DOM HUD, started latch, elapsed timer, spice count display.
Zero WGSL. Zero materials. Zero marker logic. Markers land in 9b
after 9a passes its gate. One system, one commit, one gate, per
SNOWFLOW_NOTES safe diff rules.

### File 1: index.html

CSS block after the #hint rules. Boot ids untouched. Hint text
untouched.

```css
#hud {
    position: fixed;
    left: 50%;
    top: 28px;
    z-index: 60;
    transform: translateX(-50%);
    display: flex;
    gap: 18px;
    font-size: 10px;
    letter-spacing: 0.24em;
    text-transform: uppercase;
    color: rgba(242, 227, 198, 0.85);
    text-shadow: 0 1px 12px rgba(0, 0, 0, 0.8);
    pointer-events: none;
    opacity: 0;
    transition: opacity 700ms ease;
}
#hud.show { opacity: 1; }
#hud-spice { color: var(--accent); }
```

Markup after the #hint div:

```html
<div id="hud"><span id="hud-spice">spice 0</span><span id="hud-time">0:00</span></div>
```

Values reason: z-index 60 sits above hint 50, below overlay 80,
below boot 100. Colours reuse Step 3 vars --frost family values and
--accent #e07b2a. Size and tracking match #hint, so HUD and hint read
as one family.

### File 2: src/ui/hud.js, new

Class Hud. Constructor grabs hud, hud-spice, hud-time by id.
show adds the show class once. setSpice and setTime write through a
_txt cache copied from overlay.js, so DOM writes happen on change
only.

```js
export class Hud {
    constructor() {
        this.el = document.getElementById("hud");
        this.spiceEl = document.getElementById("hud-spice");
        this.timeEl = document.getElementById("hud-time");
    }
    show() { this.el?.classList.add("show"); }
    setSpice(n) {
        const v = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
        this._txt(this.spiceEl, "spice " + v);
    }
    setTime(seconds) {
        const s = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
        const m = Math.floor(s / 60);
        const r = s - m * 60;
        this._txt(this.timeEl, m + ":" + String(r).padStart(2, "0"));
    }
    _txt(el, s) {
        if (el && el._v !== s) { el._v = s; el.textContent = s; }
    }
}
```

### File 3: src/main.js, four small hunks

1. Import beside the Overlay import:
   `import { Hud } from "./ui/hud.js";`
2. Construct beside overlay:
   `const hud = new Hud();`
3. Beside let prev and let time:
   `let started = false; let elapsed = 0;`
4. Inside the loop, right after pollInput:

```js
if (!started && input.locked) { started = true; hud.show(); }
const gameDt = started && Number.isFinite(dt)
    ? Math.min(Math.max(dt, 0), 0.05) : 0;
elapsed += gameDt;
hud.setTime(elapsed);
```

5. Add hud to the globalThis.SNOWFLOW handle for console checks.

Existing systems keep receiving raw dt. Idle motion behind the boot
fade stays exactly as today. gameDt feeds HUD timing in 9a and spice
logic in 9b. input.js and loading.js stay untouched. Polling
input.locked reuses the one signal that already means the player
clicked in. Pointer lock loss keeps started true, so the clock runs
through an Esc pause, speedrun style. Pause on unlock stays an open
call for Anthony, with the running clock as shipped default.

### Step 9b preview, separate diff after 9a gate

- New src/game/spice.js, src/shaders/spice.vertex.wgsl,
  src/shaders/spice.fragment.wgsl. Registry gains spiceVertexShader
  and spicePixelShader entries.
- 12 markers, golden angle placement: angle equals i times 2.39996,
  radius equals 18 plus (i mod 4) times 14 metres, y from
  terrain.heightAt(x, z) plus 1.2. Fixed layout keeps gate shots
  repeatable.
- One mesh, spray quad pattern, group 2, depth write off, alpha on.
  Uniforms: viewProjection, cameraPos, camRight, camUp, spicePos as
  array of 12 vec4 values holding x, y, z, scale, spiceTime,
  spiceGlow at 1.0. Each uniform gets a JS list entry, a WGSL
  declaration, and a setter, all in the same commit.
- Collect test: squared XZ distance under 2.2 squared collects.
  Count rises, hud.setSpice(count) fires, marker respawns further
  out with y re-snapped by heightAt.
- warmUp: dummy marker visible through the three warm frames,
  whenReady awaited, finishWarmUp after the frames, crystal style.
- Zero pool lights. Emissive orange core feeds bloom.

## NaN guards

- gameDt: Number.isFinite(dt) check first, then clamp into 0 to
  0.05. Pre-click gameDt equals 0. freezeTime gameDt equals 0.
- Zero division by dt or gameDt anywhere in hud.js or spice.js.
  Timer maths adds gameDt only. Time format divides by the constant
  60 only.
- setSpice and setTime reject non-finite input and floor the rest.
  A poisoned value shows spice 0 or 0:00, scene stays alive.
- 9b collect test uses squared distance. Zero sqrt, zero normalise
  of a zero vector. Billboard axes come from the view matrix, unit
  length already, spray style.
- 9b spawn checks Number.isFinite on x, y, z before writing
  spicePos. A bad candidate gets skipped. heightAt input stays
  inside the play area by the radius rule above.
- Pulse phase accumulates h, where h equals Math.min(gameDt, 1/30).
  Sin of a finite accumulator stays finite.
- Controller h clamp from commit 4ebf2bc already covers the known dt
  division. Step 9 adds zero new division sites.

## Gate screenshots needed, Anthony Chrome, player POV

Step 9a, four shots:

1. Fresh load, no click, wait 10 seconds: dunes, character, hint
   visible, HUD absent. Timer trap check.
2. Click, hold W three seconds: HUD top centre reading spice 0 and
   a timer under 0:10, character advanced, track behind, worm and
   terrain lit in the same frame.
3. Esc, wait five seconds, click again: timer kept counting across
   the pause, HUD still visible, scene alive.
4. Press F1: overlay opens above HUD, HUD still readable at top
   centre, hint gone after its 6 second life.

Fail signs: black canvas, HUD before click, timer frozen after
click, HUD covering hint or overlay, boot screen stuck. HUD alone
proves nothing, since DOM stays live over a dead canvas. Terrain,
character, and HUD must share the frame.

Step 9b gate adds: two glowing markers in frame at spawn, walk
through one and count reads spice 1, cast spell 3 near a marker
with both effects lit and zero black frame.

## Risks

- Pointer lock denied: HUD stays hidden, timer stays 0:00. Correct
  behaviour. Gate shot 2 catches a lock failure fast.
- WASD before click still moves the character. Existing behaviour,
  kept on purpose. A global simulation gate is a bigger diff with
  its own gate.
- Esc pause choice: clock runs. Anthony may want pause. One line
  flips it later, own small diff.
- Reserved WGSL words in 9b: patch, filter, pass, sample, type,
  match, move, final, common stay banned as identifiers. Use
  markerPos, pulseK, coreDist, falloff. Grep both shader files for
  whole-word hits before push.
- Uniform drift in 9b: name, list entry, setter change together.
  spicePos length 12 in WGSL matches Float32Array(48) in JS.
- Stock materials: zero tolerance. Scene ambient is black, stock
  material compiles late and lights wrong. Custom WGSL only.
- Alpha sorting in 9b: group 2, depth write off, spray pattern.
  Marker behind spray may sort rough. Cosmetic watch item.
- HUD click eating: pointer-events none closes it.

## Revert point

Step 9a lands as one commit on the newest gated commit at its turn.
PROGRESS records Step 7c at 71655e6 with Step 8 pushing after, gate
pending at note time. CEO records the exact pre-9a parent hash in
PROGRESS at push time. Revert equals one git revert of the 9a
commit. HUD markup, CSS, hud.js, and the four main.js hunks leave
together. Zero shared-system edits means zero revert conflicts
expected. Step 9b reverts to the 9a commit the same way.

## Top recommendation

Ship 9a alone first: HUD DOM, started latch, gameDt guard, zero
shader risk, four gate shots. Markers follow in 9b with emissive
glow and zero pool lights.
