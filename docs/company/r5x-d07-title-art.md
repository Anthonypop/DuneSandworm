# Dept D7, Title Art Direction, Round 5X

Scope: title screen art direction spec for SANDWORM. Read-only study of current `index.html` (863 lines), prior notes `17-title-ui.md`, `r2-17-title.md`, `r3-17-title-debug.md`, and `r5-17-title.md`. This note is the only file written. No game code touched.

## 1. Direction in one line

A dark desert altar at dusk. One word, one sun, two dune ridges, spice in the air. Everything else stays quiet so the wordmark carries the frame and the loading bar reads at a glance.

Art pillars, in priority order:

1. Legibility first. Wordmark, bar, and phase label win every contrast fight.
2. Warm dark ground. Deep brown ink, sand text, spice orange as the single accent.
3. Slow air. Motion drifts on long loops and never competes with reading.
4. Zero external assets. System serif, CSS gradients, one inline SVG grain. The screen paints before any network or engine work finishes.
5. Boot contract untouched. Art changes values and decoration only. Ids, classes, z-index order, and DOM order stay exactly as wired.

## 2. Boot ids contract, keep verbatim

Six ids, each exactly once in the document. Renaming or duplicating any one breaks a named consumer in `src/main.js` or `src/core/loading.js`.

| Id | Element | Consumer | Failure if changed |
|---|---|---|---|
| `view` | `<canvas id="view" tabindex="0">` | `src/main.js` canvas lookup | Engine has no canvas. Total failure |
| `boot` | Boot overlay root | `src/core/loading.js` | `.gone` never lands. Title covers the game forever, silently |
| `boot-bar` | `.bar-fill` inside `.bar` | `src/core/loading.js` width writes | Bar never moves. Guarded, so failure is silent |
| `boot-phase` | `.phase` label | `src/core/loading.js` text writes | Stage text never updates. Guarded, silent |
| `hint` | Bottom centre pill | `src/core/loading.js` | Hint never shows. Cosmetic only |
| `nogpu` | Failure panel root | `src/core/loading.js` `fail()` | Failure path shows a blank page with zero explanation |

Supporting hooks, equally load-bearing:

- Class `gone` on `#boot`: opacity 0 plus `pointer-events: none`, 900ms fade. JS removes the node about 6s after reveal.
- Class `show` on `#hint`: fades the pill in for about 6s, then JS removes the class.
- Class `show` on `#nogpu`: flips `display: none` to `display: grid`. Terminal state.
- First `<b>` inside `#nogpu`: `fail()` writes the failure headline into it via `querySelector("b")`. It stays the first `b` in that subtree, always.
- Inline writes: `phase()` sets `boot-bar` width as a percentage and `boot-phase` text as the stage name. The bar fill starts at width 0 percent. The phase label keeps a fixed height so text swaps never shift layout.
- Quality hooks: buttons carry `data-quality` values `low`, `medium`, `high` plus `aria-pressed`, storage key `sandworm-quality`, window value `window.__SANDWORM_QUALITY`. The picker script sits before the module script tag so the pick exists before engine code runs.
- Layer order, top to bottom: `#nogpu` z-index 200, `#boot` z-index 100, settings overlay z-index 80, `#hint` z-index 50, HUD family z-index 40, `#view` canvas auto and first in body. New decoration lives inside `#boot` so it fades and removes with its parent. Nothing decorative gets its own top-level layer.

DOM order in body stays: canvas, hint, boot, nogpu, module script. Module scripts defer, so every id lookup at module top level finds its node.

## 3. Palette

CSS variables on `:root`, current values kept as the spec baseline:

| Token | Value | Role |
|---|---|---|
| `--ink` | `#160e08` | Page ground, deepest brown. Also the diagnostic colour: this exact brown on screen means the canvas presents nothing |
| `--ink-2` | `#241609` | Raised warm brown for cards and panels |
| `--sand` | `#ecdcba` | Primary text, wordmark base |
| `--sand-dim` | `#c2a87e` | Secondary text, controls meanings |
| `--sand-faint` | `#97835f` | Tertiary text, notes, sublabels |
| `--spice` | `#e8762c` | Accent: bar fill, selected quality state, diamond marks |
| `--spice-bright` | `#ff9a3d` | Eyebrow, glow peaks, list markers, focus warmth |
| `--line` | `rgba(236, 220, 186, 0.22)` | Hairlines, card borders, key cap edges |

Rules:

- One accent family. Spice orange does every highlight job. A second hue anywhere on this screen reads as a bug.
- Cold colours stay out entirely. Any blue or frost trace means a pristine value survived the reskin.
- rgba literals outside the variables are allowed only where alpha over the backdrop is the point: bar track, bar glow, hint text, ridge rims, sun falloff. Each one derives from a palette colour so a palette retune stays a short diff.
- Boot ground gradient: `#2e1c0d` at top, `#1d1107` at 52 percent, `#100a05` at the foot. The frame darkens toward the ridges so the wordmark zone holds the light.

## 4. Typography

Two stacks, zero webfonts:

- Serif display: Georgia, Iowan Old Style, Palatino Linotype, Book Antiqua, Times New Roman, Times. Wordmark, eyebrow, tagline, card headings, nogpu headline.
- Sans utility: ui-sans-serif, system-ui, Segoe UI, Helvetica, Arial. Phase label, quality names, controls body, hint, notes.

Type scale and tracking:

| Element | Size | Tracking | Notes |
|---|---|---|---|
| Eyebrow | 11px serif uppercase | 0.5em, text-indent matched | Spice bright, fading gradient rules either side |
| Wordmark | `clamp(34px, 9.2vw, 86px)` serif uppercase | 0.32em, text-indent matched | Sand to spice vertical gradient clipped into letters, solid sand fallback, layered drop shadow |
| Tagline | `clamp(17px, 2.7vw, 21px)` serif | 0.06em | Sentence case, two beats maximum |
| Phase label | 10.5px sans uppercase | 0.28em | Tabular numbers, fixed height, sand-dim |
| Quality name | 14px sans uppercase | 0.28em | Sublabel 9px at 0.2em under each name |
| Controls heading | 12px serif uppercase | 0.42em | Hairlines either side |
| Controls body | 13px sans | 0.04em | Key caps 10.5px at 0.1em |
| Hint | 11.5px serif uppercase | 0.26em | Pill with spice border, dark shadow for scene legibility |
| Nogpu headline | `clamp(21px, 4vw, 27px)` serif | 0.04em | The first `b`, styled bright and heavy |

Tracking rule: wide-tracked centred text always pairs `letter-spacing` with an equal `text-indent`, or the line sits visibly left of centre. Phone widths under 600px tighten wordmark tracking to 0.22em and eyebrow to 0.34em so SANDWORM fits one line at 390px wide.

Copy, locked unless the CEO reopens it:

- Eyebrow: "The deep desert awaits"
- Wordmark: "SANDWORM". Eight characters, same count as the pristine wordmark, so clamp sizes carry over with zero layout risk.
- Tagline: "Ride the great worm across endless dunes. Gather spice. Breach the sand."
- Phase initial text: "Summoning the worm", overwritten by the first `loading.phase()` call.
- Hint: "Click to ride · W boost · Space breach". The hint is the only place telling the player a click is expected, so the click instruction leads.
- Quality sublabels: Low Fastest, Medium Balanced, High Richest. Note under picker: "Saved on this device. A change made while loading applies on the next load."

## 5. Composition

Single centred column, `.boot-inner` at `width: min(720px, 100%)`, z-index 2 above backdrop and grain, page padding 44px vertical and 20px horizontal. `#boot` scrolls vertically on short viewports. The bar sits high in the column so it stays visible before any scroll.

Column order, top to bottom:

1. Eyebrow with flanking rules
2. Wordmark
3. Tagline
4. Thin rule with small spice diamond at centre
5. Loading bar plus phase label
6. Quality picker, label, three segmented buttons, saved note
7. Controls card, two columns, dotted leaders from key cap to meaning, footer note

Backdrop stack inside `#boot`, all `aria-hidden`, all `pointer-events: none`:

| Layer | Build | Motion |
|---|---|---|
| `.sky-glow` | Layered radial washes, warm centre over the wordmark zone | 20s ease-in-out alternate drift and scale |
| `.sun` | Soft radial disc, `min(52vmin, 460px)`, centred behind wordmark, top 4 percent | 9s alternate pulse, scale 0.97 to 1.05 |
| `.ridge-back` | Elliptical dune silhouette, 54vh, spice rim light on top edge | 30s alternate drift against the front ridge |
| `.ridge-front` | Darker silhouette, 60vh, lower and heavier | 38s alternate-reverse drift |
| `.motes` | Tiled radial-gradient dots at three scales, opacity 0.5 | 26s alternate wind slide |
| `#boot::before` | Vignette plus floor shade | Static |
| `#boot::after` | Inline SVG turbulence grain, 4 percent opacity, screen blend | 24s linear drift loop |

Sun placement is the composition anchor. The disc centre sits behind the wordmark so the letters read against the brightest part of the frame, with the ridges holding the bottom third dark and quiet. Ridges stay low: their rims never cross the controls card text zone on a 1440 by 1000 frame.

## 6. Loading bar art

- Track: thin, faint sand fill at low alpha, `overflow: hidden`, stage ticks cut across the track.
- Fill: `#boot-bar`, absolute, left anchored, gradient from transparent through `--spice` to a pale hot tip near `#ffd9a0`, glow `box-shadow` in spice at about 0.55 alpha.
- Width transition 380ms ease, so stage jumps glide instead of snapping.
- A light sweep travels the filled length on a 1.8s loop. The sweep is decoration on the fill pseudo-element. It never touches the width value JS writes.
- Phase label under the bar, centred, uppercase, fixed height. Stage strings come from `src/main.js` and stay CEO territory. Art owns only the label styling.

## 7. Quality picker and controls card

Picker: segmented control, joined buttons with 3px outer corners, hairline borders. Selected state is a spice gradient with warm glow and inset top light, name at weight 700, sublabel in dark brown on the spice ground. Hover lifts 1px and warms the border. Focus-visible ring stays visible at all times for keyboard users. Phone widths stretch the three buttons full width in one row.

Controls card: gradient fill over `--ink-2`, deeper shadow than the picker, spice diamonds pinning the top corners, heading with flanking hairlines. Rows run a dotted leader from key cap to meaning. Key caps read as pressed metal: gradient fill, heavier bottom edge, soft shadow. Two columns on desktop, one column under 600px. Footer note covers arrow keys and click to take the mouse.

Controls content stays cross-checked against `src/core/input.js`: W boost, S brake, A and D steer, mouse look, scroll zoom, Shift sprint, Space breach, 1 to 5 abilities, F1 settings, M mute, R restart, Esc releases the mouse. A control listed here that the input code lacks is a spec breach, and the reverse holds too.

## 8. Hint and failure panel

Hint pill: fixed bottom centre, z-index 50, serif uppercase, spice border, translucent sand text with a dark text shadow so it survives bright sand in the scene behind it. Slow glow pulse while `.show` is present, 2.6s alternate. `pointer-events: none` always, since the click it asks for must reach the canvas.

Nogpu panel: z-index 200, hidden by default, warm gradient card with hairline border, SANDWORM eyebrow, headline in the first `b`, plain numbered steps with spice markers, and a Low quality reload button. Steps cover Chrome or Edge on desktop, hardware acceleration through Settings then System, and reload with Low on slower hardware. The panel styles both the static inner markup and the wrap element the loading driver swaps in on failure, so either path looks finished.

## 9. Motion

Entrance: shared `rise` keyframes, opacity plus a short upward settle, staggered by delay. Eyebrow 60ms, wordmark 160ms, tagline 420ms, rule 560ms, quality 700ms, controls 840ms. Durations 1200 to 1400ms on `cubic-bezier(0.16, 1, 0.3, 1)`. The stagger reads top to bottom, matching reading order.

Ambient loops: sky 20s, sun 9s, ridges 30s and 38s against each other, motes 26s, grain 24s, bar sweep 1.8s, hint glow 2.6s. Every ambient animation moves transform or opacity only, so the compositor carries it and paint stays still while the engine loads on the main thread.

Exit: `#boot.gone` fades opacity over 900ms. One class, whole subtree, backdrop and grain included. No exit choreography beyond the fade, since the reveal of the desert is the payoff and extra motion delays it.

Reduced motion: `prefers-reduced-motion: reduce` stills grain, sky, sun, ridges, motes, bar sweep, hint glow, and every entrance rise, and removes picker transitions plus hover lift. The static frame must still read as finished art with zero motion: sun, ridges, and wordmark carry it alone.

## 10. Responsive behaviour

- Desktop reference frame 1440 by 1000: full column visible without scroll, sun behind wordmark, ridges low, card crisp.
- Phone reference frame 390 by 844: column stacks, controls go one column, quality buttons stretch full width, boot scrolls with the bar above the fold.
- Short viewports scroll inside `#boot`. Horizontal overflow stays hidden at every size. Wide tracking plus text-indent is the usual overflow suspect, so phone tracking values in section 4 are mandatory.
- `viewport-fit=cover` stays in the meta tag. Safe-area padding is an open item for the CEO if notched phones show clipping in the screenshot gate.

## 11. Performance budget

- Zero external fonts, zero external images, zero network requests from the title screen. The only URL-like strings are the SVG namespace and data URI grain plus favicon, which load nothing.
- Decorative layers animate transform and opacity only. `will-change` appears only on layers that actually move.
- Gradient-clipped wordmark carries two static drop shadows, painted during entrance frames only. Fine at the Medium preset target.
- All backdrop cost ends at boot removal, about 6s after reveal. The title screen holds zero steady-state cost during gameplay.
- The picker and card are plain DOM in normal flow. No canvas, no WebGL, no timers in title art code.

## 12. Acceptance checks

For whoever applies or revises this spec:

1. Id check by script: `view`, `hint`, `boot`, `boot-bar`, `boot-phase`, `nogpu`, each exactly once, zero extra ids in body markup.
2. Class hooks present: `#boot.gone`, `#hint.show`, `#nogpu.show` rules intact with current timing values.
3. First `b` inside `#nogpu` holds the failure headline.
4. Text checks: zero snow or frost words in visible copy, zero external font or asset references, hint leads with the click instruction.
5. Screenshots at 1440 by 1000 and 390 by 844 with the bar preset near 62 percent: sun centred behind wordmark, ridges clear of card text, picker selected state obvious, phone stack clean.
6. Boot flow: bar moves through stages, phase text swaps without layout shift, boot fades on load, hint shows about 6s, canvas click takes pointer lock.
7. Forced WebGPU failure: warm nogpu card with injected headline, steps readable, Low reload button works.
8. Reduced motion pass: every loop still, entrance instant, frame still reads finished.
9. Quality picker: stored value preselects, click saves and updates `window.__SANDWORM_QUALITY`, `aria-pressed` syncs, unknown stored value falls back to medium.

## 13. Open items for CEO

- Start gate lives in `src/main.js` and stays outside title art. Hint copy already tells the player to click. Title work holds no lever on pre-click clock or thrust.
- Quality preset wiring reads `window.__SANDWORM_QUALITY` at startup. Picker art and behaviour are ready on this side.
- Screenshot gate at production build size, plus the forced failure card, wants one visual pass on Anthony hardware before release.

## Files touched

- `docs/company/r5x-d07-title-art.md` (this note) only.
