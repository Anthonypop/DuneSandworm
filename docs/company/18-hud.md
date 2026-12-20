# Employee 18, HUD

## What changed

Created `src/game/hud.js`, a self-contained in-game HUD. It builds its own
DOM overlay and injects its own stylesheet under the id
`sandworm-hud-style`. It loads zero external assets: system serif stack
(Georgia first) for display numbers and announcements, system sans for
labels, desert palette of sand `#f2e3c2`, ink panels
`rgba(26, 18, 8, 0.42)`, and spice orange `#f07818`. Thin 1px rules sit
under every stat block, labels use wide letter spacing, and the root
overlay carries `pointer-events: none` so input reaches the canvas.

Layout: spice count top left, timer top centre, speed with mute state
top right, ability list bottom left, centre announcements across the
upper middle with thin rules above and below the text. A small-screen
media query under 720px shrinks values and tightens corners.

## API

```js
import { Hud } from './game/hud.js';

const hud = new Hud();              // optional parent element argument
hud.update({ speedKmh, spice, spiceGoal, timeLeft, muted });
hud.showMessage('Spice bloom ahead', 2.5);
hud.setVisible(false);
hud.dispose();                      // optional teardown
```

- `update(state)` accepts `{ speedKmh, spice, spiceGoal, timeLeft, muted }`.
  Speed rounds to whole km/h. Spice shows `3 / 12` when `spiceGoal` is
  above zero, and a bare count otherwise. Timer shows `m:ss` from
  `timeLeft` seconds, rounded up so a fresh minute reads in full, and
  clamps at `0:00`. Timer value and label turn spice orange while
  `timeLeft` is under 15 seconds. Mute line reads `M · Sound on` or
  `M · Sound off`, with the off state in spice orange. Missing fields
  fall back to zero or sound on, so a partial state stays safe.
- `showMessage(text, seconds)` shows a centre announcement, fades it out
  after `seconds` (default 2.5), and resets the fade timer when called
  again mid-message.
- `setVisible(v)` toggles overlay opacity and visibility.
- Ability list is static: 1 Sand Sweep, 2 Spice Ribbon, 3 Spice Bloom,
  4 Crystal Shards, 5 Sand Vortex, key numbers in spice orange serif.
- `update()` caches the last shown values and writes to the DOM only
  when a displayed value changes, so per-frame calls stay cheap.

## Checks run

- `node --check src/game/hud.js` passes.
- Grep confirms zero em dashes, zero en dashes, zero external references
  (no `http`, `url(`, `@import`, or `fetch(`), and `pointer-events: none`
  on the root overlay.
- Runtime smoke test with a stub DOM in Node: update with
  `{ speedKmh: 87.6, spice: 3, spiceGoal: 12, timeLeft: 74.2, muted: false }`
  rendered `88km/h`, `3 / 12`, `1:15`, `M · Sound on`, timer calm.
  A second update at `timeLeft: 14.9, muted: true` rendered `0:15` with
  the spice-orange low class active and `M · Sound off`. Empty state,
  message show and fade, hide and show, ability list contents, and
  dispose all behaved as expected.

## Requests for CEO

- Wire in `src/main.js`: construct one `Hud`, call `update()` each frame
  from controller speed, objectives spice and timer, and audio mute
  state, and call `showMessage()` on spice pickup, breach, win, and
  time-up events. Call `setVisible(false)` while the title screen is up
  if the HUD should stay hidden there.
- Overlay z-index is 40, under the hint layer at 50 and the boot screen
  at 100 in the current `index.html`.

## Risks

- The injected stylesheet stays in the document after `dispose()`, by
  design, so a second `Hud` instance reuses it through the id guard.
- Timer rounds up, so `timeLeft` of 14.9 displays `0:15` while already
  wearing the under-15 spice-orange treatment. Flagging here in case a
  floor display is preferred.
- Visual check in a real browser still belongs to integration, since
  this module was verified through syntax check and the stub DOM test.
