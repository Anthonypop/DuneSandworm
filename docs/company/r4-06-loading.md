# Employee 6, Loading and GPU Util, Round 4

Files read line by line: `src/core/loading.js` (52 lines), `src/core/gpuUtil.js`
(83 lines). Call sites checked in `src/main.js` and `index.html`, plus a grep of
every `whenReady`, `bakeOnce`, and `bindMatrixArray` caller. No code edited.
Owned diff per COMPANY.md roster row 6: boot text only in step 3a. Gate: title
shot. Revert point: last green commit before step 3a (roster row 6 lists
25e6800; by step 3a the step 2 commit is the last green, so revert there).

## Map: src/core/loading.js

- Lines 1 to 7, header comment. Phase-weighted progress model. Each phase owns
  a slice of the bar, the bar moves forward only, and `phase()` yields so the
  DOM repaints between heavy synchronous steps.
- Lines 9 to 12, module-scope DOM grabs: `boot-bar`, `boot-phase`, `boot`,
  `hint`. These run at import time. The module script tag in `index.html`
  sits after those elements, so the elements exist. Every later use is
  null-guarded (`if (label)`, `root?.`, `hint?.`), so a missing element
  degrades silently instead of throwing.
- Line 14, `progress` starts at 0. There is no reset function. One boot per
  page load; retry means reload.
- Lines 17 to 19, `nextFrame()`: double `requestAnimationFrame`. The first
  frame schedules, the second guarantees a paint happened in between.
- Lines 25 to 30, `phase(text, to)`: sets the label text, raises progress to
  `max(progress, to)` so the bar never moves backward, sets bar width as a
  percentage with one decimal, then awaits `nextFrame()`. Callers `await` it
  before each heavy step, so the new label and width paint before the main
  thread blocks. Note the label always updates even if a later call passed a
  smaller target; only the bar is monotonic.
- Lines 32 to 42, `done()`: `phase("ready", 1)`, a 360 ms hold so the full bar
  is visible, then class `gone` on `#boot` starts the CSS fade (fade styling
  belongs to employee 22, `index.html`), class `show` on `#hint` reveals the
  controls hint, and a 6000 ms timer removes `#boot` from the DOM and removes
  `show` from the hint. The hint therefore stays up for a fixed 6 seconds
  after `done()` reaches the timer, with no interaction able to dismiss it
  early.
- Lines 44 to 52, `fail(message)`: removes `#boot` immediately, with no fade,
  adds class `show` to `#nogpu`, and overwrites the text of the `<b>` element
  inside `#nogpu` when a message is passed. The second line of `#nogpu` in
  `index.html` is static HTML and always shows as written. Calling `fail()`
  twice is harmless: the root is already gone and adding `show` again is a
  no-op.

DOM contract, frozen for step 3a: ids `boot`, `boot-bar`, `boot-phase`,
`hint`, `nogpu`, and classes `gone` and `show`. Employee 22 reskins the CSS
around these names; renaming any of them silently breaks the bar, the fade,
or the failure screen because every lookup here is null-guarded.

## Map: src/core/gpuUtil.js

- Lines 1 to 11, header comment. Babylon compiles shaders asynchronously. A
  material or procedural texture is unusable right after construction, early
  rendering throws, and a WGSL compile error surfaces as a texture that never
  becomes ready. Everything in this file moves compilation behind the loading
  screen so the first spell cast carries no multi-hundred-millisecond freeze.
- Lines 20 to 46, `whenReady(obj, label, args)`: polls `obj.isReady(...)` once
  per animation frame, forwarding `args` (materials receive `[mesh, false]`).
  Resolves with no value on the first true result. Rejects immediately if
  `isReady()` throws, with the label in the error message. Rejects after
  25000 ms with a labelled timeout error pointing at a likely WGSL compile
  error and the console. No cancellation path exists.
- Lines 52 to 57, `bakeOnce(pt, label)`: awaits `whenReady` for a procedural
  texture, then calls `pt.render()` once. Callers: heightfield height and aux
  bakes, terrain detail bake.
- Lines 77 to 83, `bindMatrixArray(material, name, data)`: writes the caller's
  pre-flattened `Float32Array` straight into the material's private
  `_matrixArrays` slot, skipping the copy `setMatrices` would make every
  frame. The identity check means `_checkUniform(name)` runs only when the
  array reference changes. Per-frame callers: character, crystals, water
  body, terrain, spray particles, surf wake, all binding `cascadeMatrices`
  from the shadow system.

Every string in `gpuUtil.js` is console diagnostics. The `label` arguments at
call sites (for example `"snow material"` in `src/terrain/terrain.js` line
222, `"skyLUT"` in `src/render/sky.js` line 227) surface only inside a
rejected error that `src/main.js` logs to the console. The player sees the
generic failure text from `fail()`. Conclusion: `gpuUtil.js` needs zero
changes in step 3a, and renaming console labels like `"snow material"` belongs
to whichever employee owns that call site in its own step.

## Boot screen flow, end to end

1. `index.html` paints first: wordmark `SNOWFLOW`, tagline `a study in snow`,
   empty bar, phase label `initialising`, hint hidden, `#nogpu` hidden. This
   static screen is what shows while the module graph loads.
2. `src/main.js` `boot()` runs. Missing `navigator.gpu` calls
   `loading.fail(...)` before any phase, so the bar never moves on that path.
3. Seven awaited phases drive the bar, each label painting before its heavy
   step: `creating device` 0.05 (line 49), `building scene` 0.12 (line 86),
   `integrating atmosphere` 0.20 (line 103, sky solve), `baking heightfield`
   0.34 (line 118, terrain build with `bakeOnce` inside), `placing character`
   0.62 (line 125, figure, spray, contact, wake, spells, post chain all
   constructed in this slice), `compiling pipelines` 0.78 (line 170, the
   warm-up block: terrain, figure, spray, wake, spells, sky material, depth
   pass, and every post pass awaited through `whenReady`), `warming render
   targets` 0.92 (line 192, three real `scene.render()` frames separated by
   `loading.nextFrame()`).
4. The render loop starts (`engine.runRenderLoop`, line 207), then
   `await loading.done()` at line 285. Real frames therefore render behind
   the boot screen while the bar lands at 100 percent, holds 360 ms, and
   fades. The controls hint shows for 6 seconds over live gameplay.
5. Weights are honest about cost: terrain build owns 0.34 to 0.62, warm-up
   owns 0.78 to 0.92. Step 3a changes label text only; weights stay frozen.

## Failure paths

- WebGPU missing (`src/main.js` line 44): `fail("WebGPU is not available in
  this browser.")`, boot screen removed, `#nogpu` shows that headline plus
  the static second line. Clean path, correct text already.
- Device init rejects (line 60 to 65): error logged, `fail("WebGPU device
  initialisation failed.")`. Clean path.
- Float32 filtering unavailable (line 70 to 72): console warning only, boot
  continues with stepped heights. Deliberate degradation, keep.
- Any later throw or rejection (sky solve, terrain build, a `whenReady`
  25 second timeout from a WGSL compile error, a warm-up frame throwing):
  `boot().catch` at line 295 logs the error and calls `fail(...)` with the
  generic startup message. The phase label freezes wherever it was until the
  catch swaps in `#nogpu`. Worst case wait before the failure screen appears
  is the 25 second `whenReady` timeout, because warm-up awaits run in
  sequence and one hung shader blocks every later step.
- Module graph failure (network error on a chunk, a syntax error, an import
  throwing at module scope): `boot()` never runs, `fail()` never runs, and
  the static boot screen sits at `initialising` with an empty bar forever.
  `#nogpu` never shows. This gap exists in the original and step 3a leaves it
  alone; fixing it needs an inline fallback script in `index.html`, which is
  structural and belongs in a later step with its own gate if Anthony wants
  it.
- Errors inside the render loop after `done()`: no failure screen, by design.
  The boot screen is already gone and the catch at line 295 only covers
  `boot()` itself.
- Renamed DOM ids during the employee 22 CSS reskin: silent breakage per the
  contract note above. The title shot gate must show the bar mid-boot and
  the hint after `done()` to prove the contract survived.

## Exact step 3a text-only diff proposal

String literals and static HTML text only. Zero logic, zero weights, zero
timings, zero ids, zero classes, zero CSS. Ownership split for one step 3a
commit: employee 6 owns the `loading.js` and `src/main.js` strings below,
employee 22 owns the `index.html` lines, employee 1 reviews the `main.js`
lines as boot owner. Phase labels keep their diagnostic meaning with desert
flavour, because a stuck boot screen is a debugging surface first.

`src/core/loading.js`, line 33, the only player-visible string in the file:

```diff
-    await phase("ready", 1);
+    await phase("ready to ride", 1);
```

`src/main.js`, phase labels and the generic failure string. The two specific
failure strings at lines 45 and 63 stay exactly as written; they are clear,
accurate, and already match the `#nogpu` default headline.

```diff
-    await loading.phase("creating device", 0.05);
+    await loading.phase("waking the device", 0.05);
-    await loading.phase("building scene", 0.12);
+    await loading.phase("raising the dunes", 0.12);
-    await loading.phase("integrating atmosphere", 0.2);
+    await loading.phase("heating the sky", 0.2);
-    await loading.phase("baking heightfield", 0.34);
+    await loading.phase("shaping the dunes", 0.34);
-    await loading.phase("placing character", 0.62);
+    await loading.phase("placing the rider", 0.62);
     await loading.phase("compiling pipelines", 0.78);
-    await loading.phase("warming render targets", 0.92);
+    await loading.phase("warming the sand", 0.92);
```

`compiling pipelines` stays unchanged on purpose: it is the longest wait and
the most likely stall point, so its label keeps the exact technical meaning
for anyone reading a screenshot of a stuck boot.

Line 297 currently reads `loading.fail("Startup failed` followed by an em
dash character, then `see console.");`. Replacement removes the em dash per
house rule and keeps the meaning:

```diff
-    loading.fail("Startup failed <EM DASH> see console.");
+    loading.fail("Startup failed. See the console.");
```

`index.html`, employee 22 lines, listed here so the boot screen reads as one
piece. The hint at line 178 stays unchanged in step 3a; control labels belong
to employees 4 and 22 in their own pass.

```diff
-<title>SANDWORM step 1 snowflow copy</title>
+<title>SANDWORM</title>
-            <div class="wordmark">SNOWFLOW</div>
-            <div class="tagline">a study in snow</div>
+            <div class="wordmark">SANDWORM</div>
+            <div class="tagline">ride the sand. mind the worm.</div>
-            <div class="phase" id="boot-phase">initialising</div>
+            <div class="phase" id="boot-phase">waking the desert</div>
-            SNOWFLOW requires a WebGPU-capable browser. Try Chrome 113+ on a desktop GPU.
+            SANDWORM requires a WebGPU-capable browser. Try Chrome 113+ on a desktop GPU.
```

The `#nogpu` headline default at `index.html` line 191 stays as written,
matching the `fail()` string at `src/main.js` line 45.

`src/core/gpuUtil.js`: no diff. Console-only strings, frozen timings,
frozen private-slot write.

## Gate checklist for step 3a

- Title shot in Anthony Chrome: boot screen mid-load showing SANDWORM
  wordmark, new tagline, a desert phase label, bar part full.
- Second shot after load: scene rendering, character moving, hint visible
  during its 6 second window, bar and boot screen gone.
- Failure shot: load with WebGPU disabled and confirm `#nogpu` shows the
  SANDWORM second line with the unchanged headline.
- Diff guard: confirm the commit touches string literals and static HTML
  text only, with `gpuUtil.js`, all weights, both timers (360 ms, 6000 ms),
  and every DOM id and class untouched.
