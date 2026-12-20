# r6 orig-21: Step 3 UI/HUD reskin review

Verdict: PASS with one small completion diff. Hold the push until the Step 2 screenshot gate passes, per PROGRESS.md. The prepared local `index.html` diff keeps every boot DOM id and changes zero logic.

## Teach-back: original code

Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r4-22-ui.md, r5-18-hud.md, r5-20-loading.md, pristine `~/workspace/snowflow-reference/index.html` and `src/core/loading.js`, plus the current tree diff.

- `index.html` holds the full static UI shell: canvas, hint, boot screen, failure panel, one module script tag for `/src/main.js`. Lines 176 to 196 in both trees.
- Six ids form the contract with JS: `view` read in `src/main.js:42`; `boot-bar`, `boot-phase`, `boot`, `hint` read at `src/core/loading.js:9-12`; `nogpu` read in `loading.js:46`. SNOWFLOW_NOTES.md lists these ids as load-bearing and frozen.
- `loading.js` drives the shell. `phase(text, to)` writes the phase label, moves the bar forward only via `Math.max`, then waits two animation frames so the DOM paints before heavy work. `done()` lands the bar at 100 percent, waits 360 ms, adds class `gone` to boot and class `show` to hint, then removes boot and hides hint after 6 seconds. `fail(message)` removes boot, adds class `show` to nogpu, swaps the bold headline text.
- Layer ladder in CSS: hint z-index 50 with `pointer-events: none`, settings overlay z-index 80 from `src/ui/overlay.js`, boot z-index 100, nogpu z-index 200. Class `gone` sets boot opacity 0 plus `pointer-events: none`, so clicks reach the canvas during the 900 ms fade.
- Palette lives in five CSS variables at `index.html:10-14`: `--ink`, `--ink-2`, `--frost`, `--frost-dim`, `--accent`. Body, wordmark, tagline, phase, nogpu read the variables. Five hard-coded cool literals sit outside the variables: boot gradient line 48, bar track line 110, bar fill end plus glow lines 118 to 119, hint colour line 165.
- The settings overlay in `src/ui/overlay.js` carries its own injected CSS string and a `SNOWFLOW` header at line 119. Line 432 holds `const s=SNOWFLOW;`, a console global set at `src/main.js:288`. That string is wiring. It stays frozen in this step.
- HUD lesson from r5-18: DOM sheets paint above the canvas on a separate path. A live hint or HUD over a black canvas proves the loop runs. It proves zero about terrain, sky, or camera. The player POV screenshot stays the gate.

## Review of the prepared diff

Current local diff against the pristine reference, `index.html` only, 9 lines changed:

| Line | Old value | New value |
|---|---|---|
| 6 | `<title>SNOWFLOW</title>` | `<title>SANDWORM</title>` |
| 10 | `--ink: #070b12` | `--ink: #160e08` |
| 11 | `--ink-2: #0d141f` | `--ink-2: #241610` |
| 12 | `--frost: #dbe6f2` | `--frost: #f2e3c6` |
| 13 | `--frost-dim: #7d8ea3` | `--frost-dim: #b89a72` |
| 14 | `--accent: #8fc4e8` | `--accent: #e07b2a` |
| 182 | wordmark `SNOWFLOW` | wordmark `SANDWORM` |
| 183 | tagline `a study in snow` | tagline `ride the maker, collect the spice` |
| 192 | `SNOWFLOW requires a WebGPU-capable browser.` | `SANDWORM requires a WebGPU-capable browser.` |

Checks run by grep and diff this round:

- All six ids present with exact spelling: `view` line 176, `hint` line 178, `boot` line 180, `boot-bar` line 184, `boot-phase` line 185, `nogpu` line 189. JS readers match.
- Classes `gone` and `show`, z-index values 50, 100, 200, `pointer-events` rules, sizes, spacing, fonts, transitions: unchanged.
- Variable names `--frost` and `--frost-dim` kept. Renaming them touches eight use sites for zero visual gain.
- `src/core/loading.js` and `src/ui/overlay.js` match the pristine reference byte for byte. Zero JS changed in this step.
- Warm palette reads as Dune: dark brown ink, sand text, spice orange accent. Light text on dark ground keeps the original contrast structure.

Two gaps remain. First, five cool literals still paint blue-grey inside the warm shell. Second, the line 9 comment still says cool-shadow palette. The overlay panel also stays fully cool with a `SNOWFLOW` header. Overlay reskin belongs in its own diff with its own F1 screenshot, per r4-22 mapping. Keep it out of this commit so one screenshot set judges one surface.

## Exact proposed completion diff

File: `index.html`. Six lines, colour literals plus one comment. Alpha values, sizes, and timing stay identical. New rgba triples derive from the prepared variables: frost `#f2e3c6` equals 242, 227, 198. Accent `#e07b2a` equals 224, 123, 42.

| Line area | Old value | New value |
|---|---|---|
| 9, palette comment | `/* Cool-shadow palette pulled from the Horizon reference. */` | `/* Warm desert palette. Variable names kept from the original. */` |
| 48, boot gradient | `#16202e 0%, #0a1019 55%, #05080d 100%` | `#2e1d10 0%, #1a1008 55%, #0d0704 100%` |
| 110, bar track | `rgba(219, 230, 242, 0.13)` | `rgba(242, 227, 198, 0.13)` |
| 118, bar fill end | `#eaf4ff` | `#fff3dd` |
| 119, bar glow | `rgba(143, 196, 232, 0.55)` | `rgba(224, 123, 42, 0.55)` |
| 165, hint colour | `rgba(219, 230, 242, 0.42)` | `rgba(242, 227, 198, 0.42)` |

After this diff, grep for the old cool tokens in `index.html` returns zero hits. Token list: `#070b12`, `#0d141f`, `#dbe6f2`, `#7d8ea3`, `#8fc4e8`, `#16202e`, `#0a1019`, `#05080d`, `#eaf4ff`, `219, 230, 242`, `143, 196, 232`, `SNOWFLOW`, `snow`.

## Risks

- NaN dt: zero exposure in this diff. CSS and static text feed zero values into the frame loop. The guard rule for later steps stands: title and HUD code must keep real dt flowing, since dt 0 divided into acceleration poisoned camera roll in the black scene failure.
- Reserved WGSL words patch, filter, pass, sample: zero exposure here. This diff adds zero identifiers and touches zero shader files. The word filter inside the line 59 grain SVG data URI is original markup, untouched, and lives outside WGSL.
- Stock materials: zero added. This step creates zero Babylon materials, so the no-warm-up compile risk from SNOWFLOW_NOTES.md stays out.
- warmUp: untouched. Boot still gates every pipeline behind the loading screen, and `done()` still runs after warm frames. A reskin edit must never move, rename, or reorder the boot ids, since a missing id breaks `phase`, `done`, or `fail` silently through optional chaining and null checks.
- Tagline length: `ride the maker, collect the spice` runs 33 characters against 15 in the original, at 11 px with 0.34 em letter spacing inside a `min(560px, 78vw)` column. Wide screens fit. Narrow screens near 390 px wide may wrap to two lines and shift the bar down. The gate shot at narrow width decides. Short fallback if it wraps: `ride the maker`.
- Scope creep: renaming the `SNOWFLOW` console global, the overlay header, or hint control text inside this commit mixes wiring with paint. Each gets its own diff and gate.
- Attribution: pushing Step 3 before the Step 2 gate passes mixes two palette changes in one screenshot. A bad shot then has two suspects. Sequence stays Step 2 gate first.
- Masking: warm boot colours plus a live hint can look healthy over a broken canvas. Judge the scene pixels, the hint, and movement together.

## Screenshot gate criteria

Parent shots in Anthony Chrome, player POV, after the Step 2 gate passes and this diff pushes as its own commit:

1. Boot mid-load: SANDWORM wordmark, spice tagline on one line, warm brown gradient, orange bar fill partway, phase label changing across two shots.
2. Boot exit: fade completes, scene visible, hint line readable in warm sand tone over terrain.
3. Ride shot: click takes pointer lock, W moves the character downhill, track forms, camera follows. Same behaviour as the Step 1 gate.
4. Narrow window shot near 390 px wide: tagline on one line, wordmark centred, bar inside the column.
5. Failure panel check via devtools class toggle on `nogpu`: SANDWORM wording, warm ink ground, readable text. Remove the class after the shot.
6. Console clean: zero new errors, zero WGSL compile messages, zero missing element warnings.

Fail signs: blue-grey boot gradient, blue bar glow, wrapped tagline, hint missing, clicks dead after fade, black canvas under live DOM. Any fail sign sends the step back to the revert point.

## Revert point

Step 2 commit `538e17a703ab8973c19e855560089c2146c9404b` once its gate passes. Before that gate, Step 1 commit `25e6800` is the last green. The Step 3 edit sits unpushed in local `index.html` only, so pre-push revert is restoring that one file from the Step 2 tree. Other working tree files carry Step 2 palette work and stay untouched during a Step 3 revert.
