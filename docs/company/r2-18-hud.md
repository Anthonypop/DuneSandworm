# Employee 18, HUD, Round 2

## What changed

Edited `src/game/hud.js` only, plus this report. The public API stays
stable: `new Hud()`, `update({ speedKmh, spice, spiceGoal, timeLeft,
muted })`, `showMessage(text, seconds)`, `setVisible(v)`, `dispose()`.
The root overlay keeps `pointer-events: none`, and the module still
loads zero external assets.

Spice counter glow pulse on collect:

- `update()` tracks the previous spice count. A rise triggers a 0.72s
  pulse on the spice panel: scale to 1.1 from the top-left corner,
  spice-orange border, layered glow shadow, value flashing amber with
  a text glow, plus a rising "+1" serif marker in the panel corner.
- First frame and restart drops stay quiet. A multi-point rise shows
  the real delta, for example "+2".
- `hud.pulseSpice(delta)` is available as an additive call for direct
  wiring. Repeat signals inside 200ms collapse into one pulse, so a
  collect seen through two paths still flashes once.

Timer urgency colour, graded in five tiers:

- Above 30 seconds: calm sand, as before.
- 30 seconds and under: warm amber value and label, amber border.
- Under 15 seconds: spice orange value, label, border, soft glow.
  The round 1 class name `sandworm-hud-timer-low` stays in use here.
- 5 seconds and under: ember red value pulsing scale and glow on a
  0.55s alternate loop, ember border, stronger panel glow.
- Zero: steady deep ember, pulse stops, so the time-up message holds
  the eye. A missing `timeLeft` field reads calm at `0:00`.

Ability flash feedback:

- Keys 1 to 5 flash the matching row through a passive keydown
  listener inside the HUD, covering Digit and Numpad codes. Repeat
  events and Ctrl, Meta, or Alt chords stay ignored. The listener
  comes off in `dispose()`. This route needs zero caller changes,
  since the current `update()` shape carries no ability field.
- A flash slides the row 7px, floods it spice orange, lights the key
  number, then settles over 0.68s. A faint orange left rule and wash
  stay on the last used row as a quiet active marker.
- Additive wiring paths for the CEO: pass `ability`,
  `abilityPressed`, or `spellPressed` (1 to 5) inside `update()`, or
  call `hud.flashAbility(n)`. Same-ability signals inside 140ms
  collapse, so key listener plus caller wiring together flash once.

Clean desert styling pass:

- Panels gain a warm ink gradient, 2px corners, a hairline top inset
  highlight, soft drop shadow, and a light 3px backdrop blur.
- Ability rows gain breathing room and a left rule slot for the
  active marker. Centre messages rise 10px as they fade in, over the
  same warm gradient.
- Palette, serif display type, thin rules, and wide letter spacing
  carry over from round 1. A `prefers-reduced-motion` block stills
  every pulse and flash while keeping the colour state changes.

Per-frame cost stays near zero: `update()` writes DOM only when a
shown value, tier, or signal changes, and every animation runs on
transform, opacity, colour, or shadow over small panels.

## Checks run

- `node --check src/game/hud.js` passes.
- Grep confirms zero em dashes, zero en dashes, zero external
  references (no `http`, `url(`, `@import`, or `fetch(`), and
  `pointer-events: none` on the root overlay and the gain marker.
- Stub DOM test in Node, 31 assertions, all pass: baseline frame in
  the current caller shape, pulse plus "+1" on collect, quiet first
  frame and restart drop, timer tiers at 31, 30, 20, 14.9, 5, 3, and
  0 seconds, missing `timeLeft` calm, Digit and Numpad flashes,
  modifier and repeat presses ignored, active marker moving,
  `spellPressed` field flash, `pulseSpice(2)`, message show,
  visibility toggle, listener removal and root removal on dispose.

## Requests for CEO

- Zero wiring changes required. Optional: add `spellPressed:
  input.spellPressed` to the `hud.update({...})` call in
  `src/main.js` if ability feedback should also cover touch buttons,
  since touch casts bypass the key listener. The dedupe window keeps
  keyboard casts at one flash either way.
- Screenshot gate 4 still needs a real browser frame of the HUD over
  the dunes, ideally one shot mid spice pulse and one inside the
  final 5 seconds. This VM has no headless Chromium on PATH and no
  Playwright install, so visual proof here rests on the stub DOM test
  plus CSS review. Ride POV stays with Anthony desktop Chrome.

## Risks

- The keydown listener flashes rows while the title or loading screen
  covers the HUD. The flash finishes unseen and the active marker
  simply shows the last key pressed once the ride starts.
- Backdrop blur over the WebGPU canvas costs a small repaint on four
  corner panels. Dropping the two `backdrop-filter` lines is a safe
  one-step cut if Medium preset frame time tightens.
- Timer rounds up for display, so 14.9 seconds reads `0:15` while
  wearing low-tier orange, and 4.9 reads `0:05` while pulsing. Same
  behaviour as round 1, flagged again for a floor-display call.
