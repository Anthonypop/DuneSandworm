# Employee 17, Title Screen UI, Round 2

Files touched: `index.html`, this report. No other files edited.

## What changed

Animated sand backdrop, all CSS, all cheap:
- New decorative `.backdrop` layer inside `#boot` with five stacked layers: a breathing warm sky wash, a soft sun disc behind the wordmark, two dune ridges at different depths drifting against each other, and spice motes riding the wind in tiled radial gradients.
- Every animation moves transform or opacity only, so the compositor carries the motion. The existing film grain and a new vignette sit over the backdrop and under the words.
- `prefers-reduced-motion` stills every backdrop layer, the bar sweep, the hint glow, and the entrance rises.

Stronger Dune type:
- Wordmark grew to `clamp(34px, 9.2vw, 86px)` with wider tracking and a sand to spice vertical gradient clipped into the letters, with a solid colour fallback and layered drop shadows for depth.
- Eyebrow turned spice orange serif, reading "The deep desert awaits", flanked by fading gradient rules.
- Tagline gained a second beat: "Ride the great worm across endless dunes. Gather spice. Breach the sand."
- Loading bar thickened with stage ticks cut across the track and a light sweep travelling along the filled length. Phase label brightened.

Quality picker polish:
- Each option carries a plain speed hint under its name: Low Fastest, Medium Balanced, High Richest.
- Selected state is a spice gradient with a warm glow and inset top light. Hover lifts the button 1px and warms its border. Focus ring kept.
- Note under the picker now reads: "Saved on this device. A change made while loading applies on the next load."
- Picker script, storage key `sandworm-quality`, and `window.__SANDWORM_QUALITY` behaviour unchanged. Buttons keep `data-quality` and `aria-pressed`.

Controls card clarity:
- Card gained a gradient fill, deeper shadow, and spice diamonds pinning its top corners.
- Rows now run a dotted leader from each key cap to its meaning. Key caps look pressed from metal: gradient fill, heavier bottom edge, soft shadow.
- Meanings capitalised and spelled out: Steer the worm, Look around, Breach the sand, Sand abilities, Mute sound, Restart run.
- Two rows added from the input code: Scroll zooms the camera, Esc releases the mouse. Footer note: "Arrow keys drive and steer too. Click the desert to take the mouse."
- Phone widths stack the card to one column and stretch the quality buttons full width.

Fallback and hint:
- `#nogpu` panel became a bordered card with the same warm gradient. Styling covers the static inner and the wrap element the loading driver swaps in on failure.
- `#hint` turned serif with a spice border and a slow glow pulse while shown. Reduced motion stills the pulse.

## Checks run

- Boot element ids verified present exactly once each: `boot`, `boot-bar`, `boot-phase`, `nogpu`, `hint`, `view`.
- HTML parsed with Python `html.parser`: tag stack balanced, zero errors.
- Grep clean for em dashes, en dashes, and banned phrasing.
- Controls cross-checked against `src/core/input.js`: W, S, A, D plus arrows, mouse look under pointer lock, wheel zoom, Shift sprint, Space breach, digits 1 to 5, F1 settings, M mute, R restart.
- Screenshots viewed at 1440x1000 and 390x844, headless Chromium over CDP against a copy of `index.html` with the module script removed and the bar preset to 62 percent, so the title art could be judged on its own. Desktop reads premium: sun glow centred behind the wordmark, ridges low at the foot, motes visible, picker and card crisp. Phone layout stacks cleanly with the controls card scrolling under the picker.
- Full build and ride POV left to the CEO integration and the screenshot gate owners, since round 2 edits were landing across the tree during this pass.

## Risks and requests for CEO

- The backdrop layers are decorative and `aria-hidden`. Boot fade removes the whole `#boot` subtree, so animation cost ends with loading.
- Gradient-clipped wordmark relies on drop-shadow filters for its glow. Two static shadows on one element, painted once per entrance frame. Fine on the Medium preset target.
- Screenshot gate should confirm the title at production build size and the fallback card through a forced WebGPU failure.
