# 17. Title Screen UI

## What changed

Rewrote `index.html` as the SANDWORM boot and title screen.

- Palette: sand, ink, and spice orange throughout. The old frost blue palette is gone.
- Type: elegant serif display from a system serif stack (Georgia first, then Iowan Old Style, Palatino Linotype, Book Antiqua, Times New Roman, Times). Zero external fonts and zero external assets. The only URL string in the file is the SVG namespace inside the inline grain texture, which loads nothing.
- Title: SANDWORM in wide tracked serif, eyebrow line "The desert is calling", tagline "Ride the great worm across endless dunes.", thin rules with a small spice diamond, one low dune ridge along the foot of the screen, drifting grain kept from the original.
- Boot bar: thin track with a spice orange fill and glow, phase label below it. Initial phase text reads "Summoning the worm" until the loading driver writes its own stage text.
- Quality picker: Low, Medium, High segmented buttons below the phase label, in normal page flow, so the picker stays clear of the boot bar and stays clickable while the world loads. Medium is preselected in the markup. A small inline script runs before the module script, reads localStorage key `sandworm-quality`, preselects the stored value, and sets `window.__SANDWORM_QUALITY` before the engine starts. Clicking a button saves the pick to localStorage, updates `window.__SANDWORM_QUALITY` at once, and syncs the selected style plus `aria-pressed`. Values are lowercase: `low`, `medium`, `high`. A stored value with capital letters still matches. A missing or unknown stored value falls back to `medium`. Blocked storage is caught, and the window value still applies for that load. The note under the picker reads "Your pick is saved for the next load."
- Controls card: bordered card with a thin rule heading and two columns. W boost, S brake, A and D steer, Mouse look, Shift sprint, Space breach, 1 to 5 abilities, F1 settings, M mute, R restart. Keys render as small bordered caps.
- Hint: "Click to ride · W boost · Space breach" in a small bordered pill at the foot of the screen.
- Nogpu screen: warm desert background, SANDWORM eyebrow, headline element kept as the first `b` so the loading driver can write the failing stage into it, then three plain steps. Open the page in Chrome or Edge on a desktop computer. Turn on hardware acceleration through Settings, then System, then the graphics acceleration switch, and restart the browser. Reload, and try Low quality on slower graphics hardware. A "Use Low quality and reload" button saves `low` to localStorage, sets `window.__SANDWORM_QUALITY`, and reloads the page, so the Low advice stays usable after the boot screen is gone.
- Small screens: the boot screen scrolls when the viewport is short, the title scales down, and the controls card tightens. Reduced motion settings stop the grain drift and the rise animations.

## Contract kept

Element ids are exactly the six required ids, each appearing once: `view`, `hint`, `boot`, `boot-bar`, `boot-phase`, `nogpu`. The classes the loading driver toggles still work the same way: `boot` fades with `.gone`, `hint` appears with `.show`, `nogpu` appears with `.show`, `boot-bar` takes a width percentage, `boot-phase` takes stage text, and the first `b` inside `nogpu` takes the failure message. The module script tag for `/src/main.js` is unchanged.

## Files touched

- `index.html` (owned)
- `docs/company/17-title-ui.md` (this report)

## Checks run

- Id check by script: the six required ids, each exactly once, zero extra ids.
- Text checks by script: zero em dashes, zero "not X but Y" phrasing, zero snow or frost words, zero external font or asset references. Title, tagline, hint wording, all ten controls, Chrome or Edge wording, hardware acceleration wording, and Low quality wording all present.
- HTML parse check with a tag stack parser: zero errors, zero unclosed tags.
- Inline script syntax check plus a stubbed DOM run in Node covering seven cases: no stored value gives medium with Medium selected; stored `high` gives high with High selected and correct `aria-pressed` values; stored bogus value falls back to medium; stored `High` normalises to high; clicking Low saves `low` and sets the window value; clicking High saves `high`; the nogpu Low button saves `low` and triggers one reload. All passed.
- Order check: the quality script sits before the module script in the file, so the stored pick is on `window` before engine code runs.

## Risks

- No live browser visual check from this seat, and no build run, since a build writes files outside my ownership. QA visual and the CEO integration pass should eyeball the boot screen at desktop and phone sizes.
- The controls card makes the boot screen tall. Short viewports scroll, which is fine for reading, and the bar stays above the picker and card.
- A quality click made while the world loads saves for the next load. The picker note says so plainly. Live switching mid load would need engine wiring.

## Requests for CEO

- Employee 26 or the CEO wiring should read `window.__SANDWORM_QUALITY` at startup and apply the matching preset. Values are lowercase `low`, `medium`, `high`, matching the preset naming in COMPANY.md.
- If live quality switching from the title picker is wanted later, wire a listener on the engine side. The picker already updates storage and the window value on every click.
