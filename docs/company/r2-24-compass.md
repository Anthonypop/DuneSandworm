# Employee 24, Compass, Round 2

Mission: spice marker glow, heading readability, desert styling polish.
Owned files touched: `src/game/compass.js`, this report. Public API kept
exactly: `new Compass(parent?)`, `update(facing, targetBearing,
targetDistance)`, `setVisible(visible)`, `destroy()`, `root`. The call in
`src/main.js` needs zero changes.

## What changed

Spice marker glow:
- Layered halo behind the diamond: a radial spice gradient disc running a
  composited CSS pulse (scale and opacity keyframes), inside a wrapper
  whose scale and opacity `update()` drives per frame. Pulse honours
  `prefers-reduced-motion`.
- Glow reads distance and aim. Proximity (inside 320 m) grows the marker,
  halo, and diamond box-shadow; alignment within about 8 degrees of the
  centre caret adds a flare with a hotter core colour, so lining up on the
  bloom feels confirmed before the rider sees it.
- Pulse quickens as the bloom nears, from 2.2 s far away down to about
  0.9 s at close range, bucketed so the animation duration changes only a
  handful of times per approach.
- Diamond fill is now a radial gradient with a bright core, and glow
  writes are quantised into buckets, so box-shadow paint stays rare.
- Behind targets still pin to the strip edge and turn hollow, and now
  carry a small spice arrow pointing toward the turn direction.

Heading readability:
- New heading readout above the strip: nearest compass point plus exact
  degrees, for example `NE 045°`, tabular numerals, rewritten only when
  the degree value changes.
- Labels swell up to 22 percent as they cross the centre and cardinals
  grew to 15 px bold. North carries a hot spice colour with a soft glow.
- Ink wash deepened from 0.42 to 0.58 alpha, labels and ticks gained
  stronger layered shadows, major ticks thickened to 2 px. The strip
  reads over pale noon sand.
- Centre caret is now spice orange with a drop-shadow glow, over a warm
  spice light pool and a gradient hairline. Top and bottom rules became
  gradients warming to spice at the centre.
- Distance label sits on a small ink pill with a spice border and glow,
  tabular numerals, tracking the marker as before.
- Strip widened slightly (460 px cap, 74 vw) and serif stack aligned with
  the HUD and title (`Georgia, Iowan Old Style, Times New Roman`).

Performance: per-frame writes stay transform and opacity, same shape as
round 1. Extra nodes: heading, style, two rules, centre pool, hairline,
halo wrapper, halo disc, arrow. Zero allocation added inside `update()`
beyond the existing transform strings. The pulse runs on the compositor.

## Checks run

- `node --check src/game/compass.js`: pass.
- Fake DOM harness in `/tmp/compass-test.mjs` driving the real module:
  initial `N 000°`, aligned close target gives flare glow bucket and fast
  pulse with arrow hidden, far side target dims and slows the pulse,
  behind-right pins at 444 px with arrow right, behind-left pins at 16 px
  with arrow flipped, heading wraps to `N 354°`, `1.5 km` label, null
  target hides the marker, `setVisible` and `destroy` safe. All pass.
- Em dash and banned phrasing scan over the touched file: clean.
- Screenshot: attempted a standalone harness page over a bright sand
  gradient in headless Chromium, three states (aligned close, behind,
  far side). The VM browser produced no PNG in either headless mode
  (WebGL domain policy flag supplied; screenshot still wrote nothing), so
  visual confirmation of the glow still needs the title or ride gate, or
  Anthony desktop Chrome. Logic states above cover the behaviour; the
  look itself is unverified on screen.

## Risks and requests for CEO

- The heading readout adds 20 px above the strip; check it clears the HUD
  message line in the ride gate screenshot.
- Distance pill at small widths: marker clamps at 16 px from each edge,
  pill centres on the marker, so a wide `1.5 km` pill may touch the strip
  edge on narrow phones. Cosmetic only.
- No wiring changes requested.
