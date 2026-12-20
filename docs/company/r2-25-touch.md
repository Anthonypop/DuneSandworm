# Round 2, Employee 25, Touch Controls

Mission: button visual polish, desert styling, safe area handling, clear labels.
Owned file edited: `src/game/touch.js` only, plus this report.
Public API unchanged: `TouchControls`, `isTouchDevice`, `apply()`, `dispose()`, `enabled`, `nextAbility`.
Desktop path unchanged: the buttons mount only on a coarse pointer, a first real touch, or a pointer type change to coarse. Plain desktop gets zero DOM.

## What changed

Visual polish, desert styling:
- Buttons are now desert glass rings. Radial warm ink centre in HUD tones (`rgba(59, 37, 18)` into `rgba(22, 14, 8)`), sand border `rgba(232, 213, 176)`, a thin inner rule ring echoing the UI thin rules, soft drop shadow, and a light `backdrop-filter` blur over a small area.
- Pressed state glows spice orange (`#f07818` family, matching HUD and compass), border brightens to `#ffbe78`, ring scales to 0.95 with a 120ms transition.
- Text carries a dark shadow so labels stay readable over bright sand.
- `prefers-reduced-motion` removes the transition and the scale.
- `:focus-visible` gets a spice outline for hybrid hardware keyboards.

Clear labels:
- Every button pairs a glyph with a word: steer shows the chevron plus LEFT or RIGHT, boost shows `»` plus BOOST, breach shows `↑` plus BREACH, brake shows `▼` plus BRAKE.
- The ability button now names the next cast. Glyph `✦`, word ABILITY, sub line such as `1 Sweep`, cycling through Sweep, Ribbon, Bloom, Shards, Vortex. Five cycle dots under the name mark the position, the active dot filled spice with a glow.
- Screen reader labels follow suit, for example "Cast Sand Sweep, ability 1 of 5", refreshed on every tap through a new `_refreshAbility()` helper.
- Held buttons report `aria-pressed`, set on pointer down, cleared on release and on the blur or tab-hide reset.

Safe areas and small screens:
- Cluster offsets use `max(18px, calc(10px + env(safe-area-inset-*)))` on bottom, left, and right, so the home indicator and rounded corners always clear while plain screens keep the round 1 spacing. `index.html` already carries `viewport-fit=cover`, verified by grep, so the insets report real values.
- Short landscape phones (height 500px and under) shrink to 64px action rings and 74px steer rings with tighter gaps and a smaller bottom floor. Every target stays past 60px.
- Narrow portrait phones (width 380px and under) step down to 70px and 80px rings.
- Base sizes grew slightly: 78px action rings, 88px steer rings, fixed width and height so the grid stays even as ability names change length.

Logic untouched: pointer tracking, breach queue, spell queue, Ribbon hold handling, axis merging in `apply()`, and the blur and visibility resets all work exactly as round 1.

## Checks run

- `node --check src/game/touch.js` passes.
- DOM stub smoke test in Node with a coarse pointer: controls mount, all six buttons render with the new glyph and word labels, ability starts at "Cast Sand Sweep, ability 1 of 5" with sub line `1 Sweep`, one tap queues spell 1 and advances the label to Spice Ribbon with the second dot lit, `aria-pressed` flips on press and clears on release, holding Left merges `moveX: -1` through `apply()`, `dispose()` completes cleanly.
- Grep confirms zero em dashes and zero banned phrasing in the file.
- Palette values cross-checked against `src/game/hud.js`, `src/game/compass.js`, and `index.html` before styling.

## Risks and notes for CEO

- `backdrop-filter` runs over six small circles. Cost stays tiny on modern phones. Very old Android WebViews ignore the property and keep the translucent fill, which still reads well.
- Glyphs `»`, `↑`, `▼`, `✦`, `‹`, `›` are plain text characters. Font fallback may vary their weight across devices. Words under each glyph carry the meaning either way.
- Ability names mirror COMPANY.md: Sand Sweep, Spice Ribbon, Spice Bloom, Crystal Shards, Sand Vortex. Flag any rename from employees 14 and 15 and the two arrays at the top of `touch.js` update in one place.
- Ride POV screenshot still needs a touch device or Anthony desktop Chrome with device emulation. The VM has no WebGPU adapter, so visual sign-off on real sand brightness waits for that pass.
