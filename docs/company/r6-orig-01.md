# R6 Orig-01: Step 3 UI and HUD reskin review

## Verdict

Hold push. Boot ids and logic pass review. Palette work stays half done.
Step 2 gate also stays open per PROGRESS.md. Finish the small diff below,
then run the screenshot gate as one Step 3 commit.

## Teach-back: original code

- `index.html` holds the full boot DOM. Canvas `view` sits first.
  `hint` sits at z 50 with pointer events off. `boot` sits at z 100.
  `nogpu` sits at z 200 and stays hidden until class `show` lands.
  Inside `boot` sit `boot-bar` and `boot-phase`.
- `src/core/loading.js` lines 9 to 12 grab `boot-bar`, `boot-phase`,
  `boot`, and `hint` by id at module load. Line 46 grabs `nogpu`.
  `phase()` sets label text, sets bar width, then waits two frames
  so the browser paints before heavy work blocks the thread.
  `done()` adds `gone` to boot and `show` to hint, then removes
  boot and hides hint after 6 seconds. `fail()` removes boot,
  adds `show` to nogpu, and swaps the bold headline text.
- `src/main.js` line 42 grabs canvas `view` by id. Boot checks
  WebGPU, runs staged phases, warms every material and pipeline
  behind the boot screen, renders warm frames, starts the loop,
  then calls `loading.done()`. The fade reveals a live scene.
- CSS vars `--ink`, `--ink-2`, `--frost`, `--frost-dim`, and
  `--accent` drive body, wordmark, tagline, phase, bar fill,
  and nogpu text. Hard coded colours also live in the boot
  gradient, bar track, bar glow, and hint text. Var swaps alone
  leave those spots cool blue.
- `src/ui/overlay.js` builds the F1 panel at z 80 with its own
  CSS string. Header text and cool colours live there. The
  `SNOWFLOW` console global at line 432 feeds copy pose. That
  string stays frozen. A global rename needs its own step.

## Review of the prepared local diff

Checked against `~/workspace/snowflow-reference/index.html`.
Local `index.html` changes title, five root vars, wordmark,
tagline, and nogpu game name. Every id matches the reference
at the same line: `view` 176, `hint` 178, `boot` 180,
`boot-bar` 184, `boot-phase` 185, `nogpu` 189. Classes `gone`
and `show` stay untouched. Layout, z order, timing, alpha,
and pointer rules stay untouched. Logic change count: zero.

Gaps found:

- Line 48 boot gradient still reads `#16202e`, `#0a1019`,
  `#05080d`. Cool blue behind warm text.
- Line 110 bar track still reads `rgba(219, 230, 242, 0.13)`.
- Line 118 bar bright end still reads `#eaf4ff`.
- Line 119 bar glow still reads `rgba(143, 196, 232, 0.55)`.
  Glow clashes with the new orange accent `#e07b2a`.
- Line 165 hint text still reads `rgba(219, 230, 242, 0.42)`.
- Line 9 comment still says cool-shadow Horizon palette.
- Tagline `ride the maker, collect the spice` runs long at
  0.34em letter spacing inside `min(560px, 78vw)`. Wrap risk
  on narrow screens. Screenshot must prove one line or a
  clean two line stack.
- F1 overlay still shows `SNOWFLOW` header plus cool panel
  colours. Scope call for the CEO: fix header text in Step 3,
  move panel colours to a Step 3b sub-step with its own shot.

## Exact proposed small diff

File `index.html`, colour literals and one comment only.
Alpha values stay fixed. Ids, classes, sizes stay fixed.

| Line area | Old value | New value |
|---|---|---|
| 9 comment | Cool-shadow palette pulled from the Horizon reference. | Warm-shadow desert palette. Variable names kept from the original. |
| 48 gradient | `#16202e 0%, #0a1019 55%, #05080d 100%` | `#2e1d10 0%, #180f08 55%, #0d0704 100%` |
| 110 bar track | `rgba(219, 230, 242, 0.13)` | `rgba(242, 227, 198, 0.13)` |
| 118 bar bright end | `#eaf4ff` | `#fff3dd` |
| 119 bar glow | `rgba(143, 196, 232, 0.55)` | `rgba(224, 123, 42, 0.55)` |
| 165 hint text | `rgba(219, 230, 242, 0.42)` | `rgba(242, 227, 198, 0.42)` |

New rgba values match chosen vars: frost `#f2e3c6` gives
242, 227, 198. Accent `#e07b2a` gives 224, 123, 42.

Optional same-commit text line, file `src/ui/overlay.js`:

| Line area | Old value | New value |
|---|---|---|
| 119 header | `<b>SNOWFLOW</b><i>F1 to close</i>` | `<b>SANDWORM</b><i>F1 to close</i>` |

Line 432 `const s=SNOWFLOW;` stays exact. Copy pose depends
on that global name.

## Risks

- NaN dt: this diff touches zero JS timing code, so NaN risk
  stays at base level. Guard rule still applies later: never
  feed dt 0 into damp or division. DOM HUD stays live over a
  black canvas, so a pretty boot shot proves zero scene health.
- Reserved WGSL words: patch, filter, pass, and sample gain
  zero new uses here. CSS and text only. The `filter` word in
  the line 59 SVG data URI is original markup. Leave it exact.
- Stock materials: zero new materials. Zero Babylon stock
  material use. Scene light setup stays untouched.
- warmUp: zero change to warmUp or whenReady lists. Boot fade
  still waits for `loading.done()` after warm frames. A stuck
  boot label points at compile or load trouble. A faded boot
  over black points downstream at sky, post, or camera.
- Readability: pale sand text on dark brown keeps light on
  dark contrast. Hint alpha 0.42 over bright sand needs the
  gameplay shot as proof.
- Tagline wrap: long tagline plus wide tracking can wrap or
  crowd the bar on small widths.

## Screenshot gate criteria

Parent runs shots in Anthony Chrome. All must pass:

1. Boot shot: SANDWORM wordmark, warm gradient, warm bar and
   glow, phase label moving, tagline clean with zero overlap.
2. Gameplay POV shot: desert scene visible, character moving
   with W, camera following, hint readable over sand, then
   hint fades after about 6 seconds.
3. Click test: click reaches canvas after boot fade. Drag
   look works. Invisible boot sheet eats zero clicks.
4. F1 shot: overlay opens above scene, header reads SANDWORM
   if the optional line lands, sliders and toggles respond.
5. Console check: zero WGSL errors, zero whenReady timeout,
   copy pose still yields a working SNOWFLOW one liner.
6. Narrow width shot: tagline and wordmark fit with zero
   horizontal overflow.

## Revert point

Step 3 stays unpushed. Revert path: restore `index.html`
(plus overlay line 119 if applied) to the Step 2 state and
keep Step 2 shader files intact. Last pushed Step 2 commit:
`538e17a703ab8973c19e855560089c2146c9404b`, gate pending.
Last proven green base: Step 1 commit `25e6800`. Any gate
failure returns to the Step 2 state first, then the diff
gets redone smaller.
