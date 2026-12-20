# r6 orig-11: Step 3 UI and HUD reskin review

## Verdict

Conditional pass. Boot DOM ids stay exact. Logic stays exact. Palette work stays half done inside index.html, so fix five leftover cool values before the screenshot gate. Hold the F1 overlay for its own small commit after this gate.

## Teach-back: original code

- index.html holds all boot UI. Canvas id view sits first, line 176. Hint id hint sits at z 50, pointer events off, opacity 0 until class show. Boot id boot sits at z 100. Bar fill id boot-bar and phase label id boot-phase sit inside boot. Failure panel id nogpu sits at z 200, display none until class show.
- src/core/loading.js grabs boot-bar, boot-phase, boot and hint once at module load, lines 9 to 12. phase(text, to) writes label text, moves bar width forward only, then yields two animation frames so the browser paints. done() adds class gone to boot and class show to hint, then removes boot and hides hint after 6 seconds. fail(message) removes boot, adds class show to nogpu, and swaps only the bold headline text.
- src/main.js line 42 grabs id view as the WebGPU canvas.
- Five CSS vars drive most colour: ink, ink-2, frost, frost-dim, accent, lines 10 to 14. Several rules bypass the vars with raw cool values. Those raw values form the gap below.
- Prepared Step 3 diff versus snowflow-reference/index.html: title SNOWFLOW to SANDWORM, five var values warmed, wordmark to SANDWORM, tagline to ride the maker, collect the spice, nogpu line to SANDWORM. Every id, class, z value, size, spacing, transition and script tag matches the original. Diff check run Dec 20 2026 against both trees. Id grep matches line for line: 176, 178, 180, 184, 185, 189.

## Exact proposed small diff

File: index.html only. Values derive from the warmed vars already in the file: frost #f2e3c6 equals rgb 242, 227, 198. Accent #e07b2a equals rgb 224, 123, 42. Alpha values stay exact.

| Line area | Old value | New value |
|---|---|---|
| 9, palette comment | Cool-shadow palette pulled from the Horizon reference. | Warm-shadow desert palette. Variable names kept from the original. |
| 48, boot radial gradient | #16202e 0%, #0a1019 55%, #05080d 100% | #2e1d10 0%, #1a1008 55%, #0d0704 100% |
| 110, bar track | rgba(219, 230, 242, 0.13) | rgba(242, 227, 198, 0.13) |
| 118, bar fill bright end | #eaf4ff | #fff3dd |
| 119, bar fill glow | rgba(143, 196, 232, 0.55) | rgba(224, 123, 42, 0.55) |
| 165, hint text | rgba(219, 230, 242, 0.42) | rgba(242, 227, 198, 0.42) |

Keep as is: var names frost and frost-dim, hint wording, phase wording initialising, all layout numbers. Tagline runs 33 chars at 11px with 0.34em tracking, near 486px wide. Desktop boot-inner caps at 560px, so one line holds. Small screens cap boot-inner at 78vw, so the tagline wraps to two lines and pushes the bar down. Screenshot gate must check one narrow width.

Deferred, own commit: src/ui/overlay.js still matches the reference byte for byte, so the F1 panel still reads SNOWFLOW in cool blue. r4-22-ui.md holds the full warm mapping for that file. Keep Step 3 to index.html for a clean gate, then land overlay colours next.

## Risks

- NaN dt: zero exposure here. This diff touches zero JS, zero dt paths, zero damp calls. Standing rule from SNOWFLOW_NOTES.md still applies to later game-loop work: dt 0 into damp or division poisons camera roll forever, and DOM HUD stays live over a black canvas.
- Reserved WGSL words patch, filter, pass, sample: zero exposure here. Zero shader files in this diff, zero new identifiers anywhere. Note line 57 holds an SVG filter element inside a data URI. That is markup, safe, and unchanged from the original.
- Stock materials: zero exposure here. Zero materials added. Later props work keeps the custom WGSL rule from SNOWFLOW_NOTES.md.
- warmUp: zero exposure here. Boot screen still covers pipeline compile, phase labels still paint before heavy work, done() still fires after warm frames. A renamed id would break this silently, since loading.js guards with if checks and optional chaining. Id grep above proves all six ids intact, so the failure mode stays closed.
- Visual risk: boot gradient covers the full screen, so leaving line 48 cool makes the whole boot screen read blue-black despite warm vars. This is the main reason for the conditional pass.
- Contrast risk: hint text at 0.42 alpha warm sand over bright sand terrain may wash out. Gate shot decides.

## Screenshot gate criteria

Parent runs these in Anthony Chrome, player POV, after Step 2 gate passes and Step 3 lands as its own commit.

1. Boot shot mid-load: SANDWORM wordmark, tagline on one line, warm brown gradient, orange bar fill with warm glow, phase label advancing.
2. Ready shot: boot fades fully, clicks reach the canvas, hint shows at bottom centre and reads clearly over sand.
3. Ride shot: W moves downhill, track forms, camera follows, scene matches Step 2 palette with zero black canvas.
4. Narrow width shot near 390px: tagline wrap looks clean, bar and phase stay centred, zero overlap.
5. F1 shot: overlay opens and closes. Cool blue panel expected at this step, logged as the next commit.
6. Console clean: zero errors, zero warmUp timeout, zero never became ready message.

Any fail reverts Step 3 alone and the diff gets redone smaller.

## Revert point

Step 2 commit 538e17a703ab8973c19e855560089c2146c9404b per PROGRESS.md. Step 3 stays unpushed until the Step 2 gate passes. Revert touches index.html only, since this step edits zero other files.
