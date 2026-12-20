# R5X F05 Fallback Screens QA

Scope: pristine `~/workspace/snowflow-reference/index.html`,
`src/core/loading.js`, and the `boot()` failure paths in `src/main.js`,
checked against current Dune `index.html`, `src/core/loading.js`, and
`src/main.js`. Code review only. This note is the only file written.

## Verdict

The Dune fallback logic is sound and stronger than pristine. The visual
evidence is stale. `screenshots/27-gate-title.png` and
`screenshots/27-gate-fallback.png` show older copy and an older failure
layout, so neither shot proves the current screens. Recapture before any
pass claim. Four small gaps are flagged at the end.

## Pristine baseline, what the original does

- Boot screen: `#boot` grid overlay at z-index 100, wordmark, tagline,
  1px bar `#boot-bar`, phase label `#boot-phase` starting at
  `initialising`. Grain drift is the only motion besides the rise-in.
- `phase(text, to)` sets the label, clamps progress forward with
  `Math.max`, sets bar width, then yields two animation frames so the
  label paints before heavy work runs.
- Stages: creating device 0.05, building scene 0.12, integrating
  atmosphere 0.20, baking heightfield 0.34, placing character 0.62,
  compiling pipelines 0.78, warming render targets 0.92, ready 1.00.
- `done()` lands the bar at 100 percent, waits 360 ms, fades boot out
  over 900 ms, shows `#hint`, removes boot and hides the hint at 6 s.
- `fail(message)` removes boot, adds `show` to `#nogpu` at z-index 200,
  and swaps only the headline `<b>` text. The static second line about
  needing a WebGPU browser stays, whatever the true cause was.
- Three failure call sites: missing `navigator.gpu`, `engine.initAsync()`
  throwing, and the outer `boot().catch(...)`. No stage name, no steps,
  no Low quality path, no focus move in pristine.

## Checklist: boot screen

- [ ] First paint shows eyebrow, SANDWORM wordmark, tagline, bar, phase
      label, quality picker, and controls card, with no canvas flash.
- [ ] Phase labels appear in order with rising percents: starting WebGPU
      5, building the desert 12, building the desert sky 20, shaping the
      dunes 34, placing the rider 62, raising the worm 70, warming up
      the graphics 78, first frames of sand 92, the desert is ready 100.
- [ ] Bar width never moves backward, even if a stage repeats.
- [ ] Quality picker shows the saved pick on load, default Medium.
      Clicking Low, Medium, or High updates `aria-pressed`, the selected
      fill, `window.__SANDWORM_QUALITY`, and localStorage key
      `sandworm-quality`. The note about the next load stays visible.
- [ ] Controls card matches code: W, S, A, D, Mouse, Shift, Scroll,
      Space, 1 to 5, F1, M, R, Esc, plus the arrow keys note.
- [ ] Decide on the `v2 max shaders` line under the tagline. It reads as
      a debug leftover on a player screen. Keep or cut on purpose.
- [ ] At 320 px wide and at short landscape heights, boot scrolls, the
      quality buttons stay tappable, and nothing clips sideways.
- [ ] With `prefers-reduced-motion`, backdrop drift, grain, bar sweep,
      and rise-ins stop, and every text block sits at full opacity.
- [ ] Small dim text stays readable over the brightest backdrop area.
      Sand-faint on the dark base measures about 5.1 to 1. The sun glow
      behind the wordmark is the spot to eyeball in the recapture.

## Checklist: slow stage

- [ ] Hold one stage past 18 s. The slow note appears under the phase
      label, names the stage, and offers the Low quality reload button.
- [ ] The note clears when the next phase starts, on `done()`, and on
      `fail()`. Only one note ever exists.
- [ ] Gap to fix: with Low already saved, the note still says switch to
      Low quality. The failure screen handles this case. The slow note
      should too.
- [ ] In a hidden tab, boot keeps moving on the 120 ms timer fallback in
      `nextFrame()` and finishes ready for the return visit.

## Checklist: nogpu failure screen, all three paths

- [ ] Missing `navigator.gpu`: headline reads "WebGPU is not available
      in this browser." Stage line reads "It stopped while checking for
      WebGPU."
- [ ] Adapter or device failure in `engine.initAsync()`: headline reads
      "WebGPU could not start on this device." Stage line names starting
      WebGPU.
- [ ] Any later throw reaching `boot().catch(...)`: headline reads "The
      game could not start." Stage line names the last phase reached.
- [ ] Boot screen and hint are gone. The card is centred, scrolls on
      short screens, and fits 320 px wide with the steps list left
      aligned and readable.
- [ ] The filled Low quality button comes first and takes keyboard
      focus. Enter or Space saves Low and reloads. The plain reload
      button sits beside it and reloads with quality unchanged.
- [ ] With Low already saved, the primary button reads "Reload and try
      again", the plain reload button is absent, and the note says Low
      is already saved.
- [ ] Steps list reads in order: Chrome or Edge on desktop, hardware
      acceleration under Settings then System with a browser restart,
      reload the page.
- [ ] Calling `fail()` twice replaces the card cleanly, keeps one card,
      and keeps focus on the primary button.
- [ ] With the `#nogpu` element deleted from the DOM, `fail()` builds
      its own panel and the page is never blank.
- [ ] With localStorage blocked, the screen still renders, the buttons
      still reload, and no exception escapes.
- [ ] Screen reader pass: the panel carries `role="alert"`, the headline
      and stage line announce, and focus lands on the primary button.
      Check the announcement, since the role is set before the card
      contents are swapped in.
- [ ] Copy check: no em dashes anywhere on either screen, including
      caller messages passed through `clean()` in `loading.js`.

## Checklist: done and hint handoff

- [ ] Bar lands at 100 percent, holds about 360 ms, then boot fades
      over 900 ms with pointer events off, revealing the live scene.
- [ ] Hint shows during the fade and hides at 6 s. Boot leaves the DOM
      at 6 s.
- [ ] Gap to fix: during the fade and the 6 s tail, the invisible
      quality buttons stay keyboard focusable. Tab order should skip
      boot once the fade starts.
- [ ] Gap to check: the hint is `white-space: nowrap` with wide letter
      spacing. At 320 px wide it likely overflows both edges. Verify in
      the recapture and allow wrap or smaller tracking on narrow screens.
- [ ] `phase()` and `done()` after a failure change nothing. The
      failure card stays up.

## Known gaps carried from pristine

- [ ] Module load failure: if the main bundle 404s or an import throws
      before `boot()` exists, boot sits at "Summoning the worm" forever
      and `nogpu` never shows. Pristine has the same hole. Only an
      inline watchdog in `index.html` can cover it. Decide if it ships.
- [ ] Generic failure steps: a shader or scene error still gets the
      WebGPU steps list and the Low quality button. The stage line keeps
      it honest. Confirm the wording still helps for non-GPU causes.
- [ ] The primary failure button carries `aria-pressed="true"` while
      acting as a plain action button. Drop the toggle semantics or
      confirm the intent with a screen reader pass.

## Evidence to capture

- [ ] Fresh title shot at first paint and after rise-ins settle.
- [ ] Fresh fallback shots for the missing WebGPU path and the device
      failure path, at desktop size and 320 px wide.
- [ ] Slow note shot with a stage held past 18 s.
- [ ] Reduced motion title shot.
- [ ] Name shots for what the pixels show. Fallback pixels get fallback
      in the name. Record build, viewport, saved quality, and console
      errors beside each shot.
