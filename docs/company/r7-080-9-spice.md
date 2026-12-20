# r7-080 Step 9 spice loop plus HUD, in plain words

Role: explainer for Anthony. Plan only. Zero source edits in this note.
Gate state read from PROGRESS.md: Step 2b plus Step 3 passed in your Chrome.
Sand, golden ridges, hooded character, footprint track, clear scene.
Step 4a stillsuit palette is pushing now. Step 9 waits its turn.

## The picture in one breath

Glowing orange spice sits on the sand in a ring around you.
You walk to one. It pops. The counter goes up by one.
A fresh one grows somewhere else. The loop runs forever.
A small counter sits at the top of the screen. That counter is the HUD.
HUD means the words and numbers drawn over the game picture.

## Teach-back: how the original code works today

### 1. The main loop starts on its own

File: `src/main.js`, boot function, run loop near line 207.

- Boot builds sky, terrain, character, spells, post effects.
- Boot warms every shader behind the loading screen.
- Boot then calls `engine.runRenderLoop(...)`. The game starts moving.
- `loading.done()` runs after the loop starts. The loading screen fades.
- Your click only grabs the mouse. See `src/core/input.js` line 46.
  Click calls `requestPointerLock`. Click starts zero game logic.

Plain meaning: the world already runs before you click.
Any timer we add will tick before you click, unless we gate it.
That exact trap bit us before. SNOWFLOW_NOTES.md root cause 4.

### 2. Frame time, called dt

- `dtMs` is milliseconds since the last frame, capped at 100.
- `dt` is `dtMs / 1000`, in seconds.
- `S.freezeTime` can force `dt` to exactly 0.
- The controller now guards itself. `src/character/controller.js` line 117
  clamps its step `h` between `1/240` and `1/30`. Commit `4ebf2bc`.
- Other systems still receive raw `dt`. Raw `dt` can equal 0.

Plain meaning: our spice code must guard its own maths.
Divide by `dt` zero times. Ever. That division made the black scene.
NaN means a poisoned number. One NaN spreads through camera maths
and every vertex lands nowhere. The canvas goes black. The DOM HUD
stays alive over the black canvas, which makes the bug look strange.

### 3. The hint line is plain DOM

DOM means normal web page elements over the canvas.

- `index.html` holds one div: `<div id="hint">click to look ...</div>`.
- CSS keeps it invisible: `opacity: 0`, bottom centre, `z-index: 50`.
- `src/core/loading.js` `done()` adds class `show`. The hint fades in.
- Six seconds later the boot div leaves the page and the hint fades out.
- Boot ids stay frozen: `view`, `boot`, `boot-bar`, `boot-phase`,
  `hint`, `nogpu`. SNOWFLOW_NOTES.md lists them as load-bearing.

Plain meaning: the HUD should copy the hint pattern exactly.
One new div, one CSS block, classes for show and hide.
Zero changes to the six frozen ids. The hint keeps its own job.

### 4. The spell light pool has four slots

Files: `src/spells/spellLights.js`, `src/spells/spellSystem.js`,
`src/shaders/lib/spellLights.wgsl`.

- The pool holds exactly 4 lights. `MAX_SPELL_LIGHTS = 4`.
- Each frame, `lights.begin()` resets the count to 0.
- Each spell declares its light during its own update.
- A fifth light gets dropped in silence. First come, first served.
- After all spells update, `lights.apply(material)` uploads the pool
  to terrain, robe, wake and spray materials.
- Order inside the frame matters. `spells.update(dt, ...)` runs
  begin, spell updates, then apply, all in one call from `main.js`.

Plain meaning: spice glow must fight spells for four slots.
Worse, spice code running after `spells.update` in `main.js` declares
its light too late. Apply already happened. The sand sees nothing.
Spice code running before `spells.update` also fails.
`begin()` wipes the count at the start of `spells.update`.

Verdict on lights: Step 9a uses zero pool slots.
The marker glows through its own shader colour. Bloom does the halo.
A later Step 9b can add one nearest-marker light through a small
public hook inside `SpellSystem.update`, before the apply loop.
That hook is its own diff with its own screenshot gate.

## Exact proposed diff, split in two safe halves

### Step 9a: markers plus counter, zero pool lights

New files:

1. `src/game/spice.js` (new folder `src/game/`)
   - Class `SpiceField`. Constructor takes scene and terrain.
   - Holds 12 markers. Fixed arrays, zero per-frame allocation,
     matching the crystal pool style in `src/spells/crystals.js`.
   - Each marker: x, z, ground height from `terrain.heightAt(x, z)`,
     alive flag, pulse seed.
   - Spawn rule: ring 25 to 70 metres from the character,
     inside the play area, height sampled once at spawn.
   - One mesh, one draw. Geometry built once on the CPU:
     12 small octahedrons, each vertex carries attribute `aSpice`
     with marker index and seed.
   - One custom `ShaderMaterial`, WGSL, name `spiceMarker`.
     Uniforms: `viewProjection`, `cameraPos`, `spiceTime`,
     `spicePos` as array of 12 vec4 values (x, y, z, alive).
     Every uniform gets a JS list entry plus a setter call.
   - `warmUp()`: plant one marker, set mesh visible,
     `await whenReady(this.material, "spice material", [this.mesh, false])`.
     Copy the crystal pattern. The marker stands through the three
     warm frames in `main.js`, so its pipeline exists before play.
   - `finishWarmUp()`: clear alive flags, hide mesh until first spawn,
     mirroring `CrystalField.finishWarmUp`.
   - `update(dt, characterPos, started)`: pulse clock advances only
     when `started` is true. Pickup test uses squared distance,
     radius 2.2 metres. Pickup returns 1. Caller adds to counter.
     Respawn happens in the same call, far ring rule above.
   - Depth prepass and shadow casting: skip both in 9a.
     Markers float 0.6 metres over sand and read through bloom.
     Registering casters is Step 9c material, gated on its own.

2. `src/shaders/spice.vertex.wgsl` and `src/shaders/spice.fragment.wgsl`
   - Vertex: read `spicePos` by marker index, scale by alive flag,
     bob with `sin(spiceTime * 2.0 + seed)`, spin slowly.
     Alive flag 0 collapses the marker to a point. Same trick as
     dead crystals. Zero branching cost worth worrying about.
   - Fragment: hot orange core, fresnel rim, pulse brightness.
     Output colour above 1.0 in the core so bloom catches it.
   - Identifier names stay clear of the banned list:
     patch, filter, pass, sample, type, match, move, final, common.
     Use names like `markerPos`, `pulseK`, `rimK`, `coreCol`.

3. `src/game/hud.js`
   - Builds two divs once: `#hud` wrapper, `#hud-spice` counter,
     `#hud-toast` centre message. Appends to body, overlay style,
     matching how `src/ui/overlay.js` builds `#ov`.
   - `setSpice(n)` writes text only when the number changes.
   - `toast(text)` shows a line for 2.5 seconds, then fades.
   - `pointer-events: none` everywhere. HUD can never eat a click.
   - First toast after start: "collect the spice".
     Pickup toast at 1, 5, 10, then every 10: "spice 10" style lines.

Edited files, small and surgical:

4. `src/shaders/registry.js`: two imports, two entries in `SHADERS`:
   `spiceVertexShader`, `spicePixelShader`. Zero include changes.

5. `index.html`: one CSS block for `#hud`, `#hud-spice`, `#hud-toast`,
   reusing `--frost`, `--frost-dim`, `--accent` vars from Step 3.
   Zero changes to existing ids, hint text, or boot markup.

6. `src/main.js`, four touch points:
   - Import `SpiceField` and `Hud`.
   - Build both after spells, before warm-up.
   - `await spice.warmUp()` beside `await spells.warmUp(...)`.
     `spice.finishWarmUp()` beside `spells.finishWarmUp()`.
   - Started flag plus dt guard, see below.
   - Expose `spice` and `hud` on `globalThis.SNOWFLOW` for console checks.

### The started flag and dt guard, exact lines

In `src/main.js`, beside `let prev` and `let time`:

```js
let started = false;
let spiceCount = 0;
canvas.addEventListener("click", () => {
    if (!started) {
        started = true;
        hud.show();
        hud.toast("collect the spice");
    }
});
```

Inside the render loop, right after `dt` is computed:

```js
const gameDt = started ? Math.min(Math.max(dt, 0), 0.05) : 0;
```

Rules that keep us safe:

- `gameDt` feeds spice and HUD timers only. Existing systems keep
  raw `dt`, exactly as today. One system at a time.
- Spice maths uses `gameDt` for pulse and toast timing through
  addition and multiplication only. Division by `gameDt` stays banned.
- Before the click, `gameDt` equals 0, spice clock holds still,
  counter holds at 0, HUD stays hidden. The scene still renders.
  You see dunes and character behind the hint, same as today.
- After the click, everything starts from a clean zero.
- Pointer lock loss keeps `started` true. Esc pauses mouse look.
  The counter keeps its number. A second click resumes look only.

### Step 9b, later, only if 9a passes its gate

One nearest-marker light into the pool, declared through a new
`spells.addExternalLight(fn)` hook called before the apply loop
inside `SpellSystem.update`. Radius 6, warm orange, low intensity.
Gate checks spell casts still light the sand with spice nearby.
Fifth-light drop stays acceptable because spice declares last.

## Risks, plain and ranked

1. NaN through dt. Top risk. History says so.
   Guard: `gameDt` clamp above, zero division by dt anywhere in
   spice or HUD code, squared distances instead of square roots
   near zero, `Math.max(dist2, 1e-4)` before any inverse.
   Spawn maths checks `Number.isFinite` on height before storing.

2. Reserved WGSL words. A variable named `patch` killed terrain
   compile once and warmUp rejected. Guard: banned list in the
   shader plan above, plus a grep over both new WGSL files for
   whole-word hits before push. Names like `markerPos` stay safe.

3. warmUp skipped or mesh hidden during warm frames.
   `isReady()` builds the shader module. The render pipeline builds
   only when a triangle draws. Crystals measured a 156 ms freeze
   from hiding early. Guard: marker stands visible through the
   three warm frames, `finishWarmUp` clears it after, same as
   `CrystalField`. A compile error then fails behind the loading
   screen with a clear console message, where we can see it.

4. Stock materials. Zero Babylon `StandardMaterial`, zero stock
   lights. Scene ambient is black and every surface shades itself.
   A stock material would compile late and light wrong.
   Guard: one custom WGSL `ShaderMaterial`, same as crystals.

5. Uniform drift. WGSL uniform names must match the JS uniforms
   list and every setter. A missing entry fails compile or reads 0.
   Guard: list written once in `spice.js`, checked against both
   WGSL files line by line before push.

6. HUD eating clicks or covering the hint. Guard:
   `pointer-events: none`, counter top centre, toast above hint
   line, hint keeps bottom centre. Screenshot gate checks both.

7. Markers buried or floating on steep dunes. Height sampled at
   spawn centre, bob range small, float height 0.6 metres.
   Screenshot gate includes one marker on a slope.

8. Pool starvation in 9b. Spice declares last, spells win ties.
   Acceptable by design, checked at the 9b gate.

## Screenshot gate criteria, Anthony Chrome, player view

Shot 1, before click: dunes, golden ridges, hooded character,
hint line visible, HUD counter hidden, scene fully lit.
Shot 2, after click plus W for five seconds: counter reads
"spice 0" top centre, toast visible or just faded, footprint
track behind character, at least one orange marker glowing
in frame with a bloom halo, sand lit normally around it.
Shot 3, walk through a marker: counter reads "spice 1",
marker gone from that spot, fresh marker exists somewhere
in the ring, character and track still correct.
Shot 4, cast spell 1 near a marker: spell light still paints
the sand, marker still glows, frame rate feels smooth.
Fail signs: black canvas, frozen loading bar, counter ticking
before click, marker as black or white box, HUD blocking hint.
Any fail sign means revert first, debug second.

## Revert point

Step 9a lands as one commit on top of the last green gate commit.
At writing time that chain runs through Step 4a `c0f3038`,
Step 5 `eb53fd1`, Step 6 pushing. CEO records the exact parent
hash in PROGRESS.md at push time. Revert means one
`git revert` of the 9a commit, or reset to that parent hash.
9a touches zero existing shader logic, zero palette values,
zero boot ids, so revert restores the exact gated scene.
HUD divs vanish with the commit. Counter state lives in memory
only, so nothing persists across a revert.

## Verdict

Build 9a exactly as planned. Custom WGSL marker, DOM HUD,
started flag, dt guard, zero pool lights. Hold 9b until 9a
passes your screenshot gate.
