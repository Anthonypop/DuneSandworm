# 20 Loading and Fallback

## Files touched

- `src/core/loading.js` (owned)
- `docs/company/20-loading.md` (this report)

`index.html` and `src/main.js` were read only. Element ids used: `boot`, `boot-bar`, `boot-phase`, `nogpu`, `hint`.

## API (unchanged, verified by grep of all callers)

Only caller is `src/main.js`, through `import * as loading`. Exports kept exactly:

- `phase(label, fraction)` async. Shows the label as given under the bar, moves the bar forward only, clamps the fraction to 0..1, yields two animation frames so the screen repaints. Remembers the label as the current stage.
- `fail(message)` sync. Removes the boot screen, hides the hint, shows `nogpu` with the headline, the stage that failed, and plain next steps.
- `done()` async. Lands the bar at 100 percent with the label "ready", fades boot out via the `gone` class, shows the hint via the `show` class, removes boot and hides the hint after 6 seconds.
- `nextFrame()` async. Double animation frame yield, with a 120ms timer fallback so a hidden tab still lets boot finish.

## What changed

- Stage tracking: `phase()` stores the last label. `fail()` prints "It stopped at this stage: <label>." The starting stage is "checking for WebGPU", which covers the first failure in main.js, the one that fires before any `phase()` call.
- Plain next steps in `fail()`, in order: open in Chrome or Edge on a desktop computer; turn on hardware acceleration in the browser settings, then restart the browser; reload the page; pick Low quality on the title screen, then reload.
- Caller headline gets cleaned before display: dash punctuation becomes a full stop, extra spaces collapse. Empty or missing message falls back to "The game could not start."
- Fail content is built with `textContent` and `replaceChildren`, so the steps always show whatever static copy sits inside `nogpu`, and caller text can never inject markup. Layout styles on the step list are inline and minimal; colours and type inherit from the page, so the title screen reskin still owns the look.
- Missing `nogpu` element: `fail()` builds a plain fallback panel with the same id and help text. The page is never blank.
- Guards: `phase()` after `fail()` or `done()` is a no-op, `done()` after `fail()` is a no-op, repeat `fail()` calls just rebuild the same panel.
- Element lookups happen at call time instead of module load, so module order against the title screen markup stays safe.
- Small accessibility touches: `nogpu` gets `role="alert"`, the bar gets progressbar role and value attributes.

## Checks run

- `node --check src/core/loading.js` passes.
- DOM stub test in Node (throwaway harness in /tmp, four cases, all pass):
  1. Fail before any phase names "checking for WebGPU", boot removed, `nogpu` shown, all four steps present.
  2. Fail after phases names the last stage, bar holds at 34 percent when a later fraction goes backwards, caller dash punctuation cleaned from the headline, `phase()` after fail changes nothing.
  3. `done()` sets bar to 100 percent, label "ready", boot gets `gone`, hint gets `show`.
  4. Missing `nogpu` element still produces a visible help panel with the steps.
- Grep of callers confirms no other exports are used anywhere in `src/`.
- File scanned for dash punctuation: none. Report and UI strings checked for the banned phrasing patterns: none.

## Requests for CEO (main.js boot messages)

1. Line 297 catch-all: change the "Startup failed, see console" message (it carries dash punctuation in the source) to `loading.fail("The game could not start.")`. The stage name and next steps get added by `fail()`. Console wording helps nobody playing the game. The dash also breaks the house style rule; `fail()` cleans it at display time either way.
2. Line 63: change `"WebGPU device initialisation failed."` to `"WebGPU could not start on this device."` Plainer words. Line 45 message can stay as is.
3. Desert stage labels, same fractions, plain words that also read well inside the fail sentence:
   - "creating device" to "starting WebGPU"
   - "building scene" to "building the desert"
   - "integrating atmosphere" to "building the desert sky"
   - "baking heightfield" to "shaping the dunes"
   - "placing character" to "placing the rider"
   - "compiling pipelines" to "warming up the graphics"
   - "warming render targets" to "first frames of sand"
4. One extra stage for honest failure naming: between "placing character" (0.62) and "compiling pipelines" (0.78) the figure, spray, wake, spells, post chain and overlay all get built with no stage update, so a throw in there reports "placing character". Add `await loading.phase("raising the worm", 0.7);` right before the figure construction.
5. For Employee 17, via CEO: `fail()` removes `#boot` and replaces the contents of `#nogpu`. The Low quality step only works if the quality picker stays reachable after a failure, so the picker should live outside `#boot`, or also appear inside the failure screen. Static help copy inside `#nogpu` gets replaced by the built panel, so keep the styling hooks on the container itself.

## Risks

- Inline list layout inside the failure panel may need a small visual pass once the title screen reskin lands. Colours and type inherit, so risk stays low.
- The 120ms `nextFrame` fallback means boot can finish in a hidden tab. The hint then shows and hides unseen. Acceptable trade for a game that is ready on return.
