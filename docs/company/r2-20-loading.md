# R2-20 Loading and Fallback

## Files touched

- `src/core/loading.js` (owned)
- `docs/company/r2-20-loading.md` (this report)

`index.html` and `src/main.js` were read only. Element ids used: `boot`,
`boot-bar`, `boot-phase`, `nogpu`, `hint`.

## API (stable)

Exports kept exactly: `phase(label, fraction)`, `fail(message)`, `done()`,
`nextFrame()`. Same signatures, same guards: `phase()` after `fail()` or
`done()` is a no-op, the bar only moves forward, fractions clamp to 0..1,
`nextFrame()` keeps its hidden-tab timer fallback.

## What changed

- Failure screen keeps the desert look. Round 1 `fail()` replaced the whole
  `nogpu` contents with plain divs, wiping the styled shell from index.html.
  Round 2 builds inside a fresh `nogpu-inner` and reuses the page classes:
  `nogpu-eyebrow`, the serif headline element, the step list, and
  `low-button`. Extra pieces carry scoped `sw-` classes from a small style
  block this driver injects once, with colour fallbacks on every rule.
- Low quality path is obvious on failure. The Low button sits directly under
  the stage line, ahead of the longer steps, filled spice orange through the
  `selected` class plus inline fill as a belt and braces measure, larger than
  round 1, and it takes keyboard focus. A plain note under it says Low is the
  lightest setting and gives slower computers the best chance to ride. A quiet
  "Reload this page" text button sits beside it. Clicking Low saves
  `sandworm-quality` as `low`, sets `window.__SANDWORM_QUALITY`, and reloads.
- Already on Low reads honestly. When the saved pick is already `low`, the
  button says "Reload and try again", the note says Low is already saved, and
  the duplicate reload button is dropped.
- Plain stage words with a percent. The boot line now reads like
  "shaping the dunes · 34%", with a gentle opacity pulse while boot runs and
  `aria-live` for screen readers. The pulse stops under
  `prefers-reduced-motion`. `done()` lands on "the desert is ready · 100%".
- Stage sentence reads naturally. Failure copy is "It stopped while shaping
  the dunes." Stage labels from main.js are all gerund phrases, so the
  sentence holds for every stage, including the opening
  "checking for WebGPU" before any `phase()` call.
- Slow stage watchdog. A stage running past 18 seconds earns a quiet note
  under the boot line naming the stage, with its own "Use Low quality and
  reload" button. The next `phase()`, `done()`, or `fail()` clears it. A
  stuck boot now always offers a way out.
- Never a blank page. Missing `nogpu` still gets a built panel, now with the
  same desert gradient, sand text, and serif type inline. Panel append falls
  back to the document element when body is missing. Caller headlines still
  get dash punctuation cleaned, and all copy is built with `textContent`.

## Checks run

- `node --check src/core/loading.js` passes.
- DOM stub harness in Node (throwaway, `/tmp/r2-20-test.mjs`, 17 assertions,
  all pass):
  1. Fail before any phase: `nogpu` shown, eyebrow kept, stage named, Low
     button filled, focused, and ahead of the steps, `nogpu-inner` shell
     kept, Low click saves `low` and reloads once.
  2. Phases: stage line shows label plus percent, bar holds at 34 percent
     when a later fraction goes backwards, fail names the last stage, dash
     punctuation cleaned from the headline.
  3. Saved quality already `low`: reload wording, already-saved note, no
     duplicate reload button.
  4. Missing `nogpu`: styled panel built with the Low path present.
  5. `done()`: bar at 100 percent, ready line, boot fades, hint shows.
- Source scan: zero em dash or en dash characters, zero banned phrasing,
  exports confirmed as the same four names.
- Fallback screenshot gate: handed to Employee 27 and 28 per plan. The VM has
  no WebGPU adapter, so a plain page load here should land on this failure
  screen with the filled Low button under the stage line. That screenshot is
  the visual proof for this change.

## Requests for CEO

- None required. One watch item for the screenshot gate: Employee 17 is
  polishing index.html in parallel. If the `nogpu` class names change there
  (`nogpu-inner`, `nogpu-eyebrow`, `low-button`, `selected`), this driver
  still renders through its inline fallbacks, and the class names here should
  be updated to match.

## Risks

- The 18 second watchdog can appear on a genuinely slow first compile. The
  copy asks the player to give it a little longer first, and the note clears
  itself at the next stage, so the cost stays low.
- Focus moves to the Low button on failure. That is deliberate for keyboard
  players, and `preventScroll` keeps the page still.
