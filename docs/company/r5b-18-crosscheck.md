# Employee 18, Cross-check of r5-17 Title Layers

Scope: read-only cross-check of `r5-17-title.md` against pristine `~/workspace/snowflow-reference/index.html` (198 lines), pristine `src/core/loading.js`, `src/main.js`, `src/core/input.js`, and the current Sandworm build (`index.html`, 863 lines, plus z-index values in `src/`). This note is the only file written.

## Verdict

The r5-17 layer stack is correct. Every z-index, default state, exit path, and id consumer it names checks out against source. Three small line-number slips and two omissions are listed below. None of them changes the black-scene verdict or the reskin diff.

## Confirmed, pristine layer stack

| Layer | r5-17 claim | Source check |
|---|---|---|
| `#nogpu` | z-index 200, `display: none`, `.show` flips to grid | Lines 136 to 152. Exact |
| `#boot` | z-index 100, grid-centred, radial backdrop, 900ms opacity transition, `.gone` at line 52 | Lines 41 to 52. Exact |
| Grain `#boot::after` | Oversized pseudo-element, 3.5 percent opacity, screen blend, 24s drift, `pointer-events: none`, child of `#boot` | Lines 55 to 69. Exact. It carries no z-index of its own |
| `.boot-inner` | `position: relative`, z-index 1, paints above grain | Lines 71 to 76. Exact |
| `#hint` | z-index 50, bottom centre, `opacity: 0`, 700ms fade, `pointer-events: none`, `.show` sets opacity 1 | Lines 156 to 172. Exact |
| `#view` | Fixed, inset 0, full size, `touch-action: none`, first in body, no z-index | Lines 29 to 37 and 176. Exact |

Body order also matches: canvas line 176, hint line 178, boot lines 180 to 187, nogpu lines 189 to 194, module script line 196. Source order and z-index agree, as r5-17 says.

Internal stacking note r5-17 leaves implicit: `#boot` at z-index 100 with fixed positioning forms its own stacking context, so the grain and `.boot-inner` z-index values only order paint inside boot. Nothing inside boot can paint above `#hint` at 50 once boot itself is gone, and nothing inside boot can escape above `#nogpu` at 200. The exit path is therefore airtight: `.gone` fades the whole subtree as one unit, and node removal 6 seconds later takes every child layer with it.

Pointer behaviour, also implicit in r5-17: pristine `#boot` has no `pointer-events: none` until `.gone` lands, so it blocks canvas clicks for the whole load, then click-through starts at fade start, a full 900ms before the fade ends and 6 seconds before removal. `#hint` is click-through at all times. `#nogpu` when shown blocks everything, which fits its terminal role.

Timing overlap worth knowing: `loading.done()` adds `gone` to boot and `show` to hint in the same tick, so the hint 700ms fade-in runs underneath the boot 900ms fade-out at z-index 50 versus 100. The hint effectively appears as the boot clears. Cosmetic only.

## Confirmed, ids and hooks

All six ids appear exactly once in pristine and exactly once in the current Sandworm file: `view`, `hint`, `boot`, `boot-bar`, `boot-phase`, `nogpu`. Consumers check out: `view` at pristine `main.js` line 42, the four top-level lookups at pristine `loading.js` lines 9 to 12, `nogpu` inside `fail()` at line 46, first `b` query at lines 49 to 50. The guarded-versus-silent failure analysis in r5-17 is accurate.

Auto-start claims also check out: pristine `runRenderLoop` at `main.js` line 207, `loading.done()` awaited at line 285, click handler at `input.js` lines 46 to 48 doing pointer lock only. Current build keeps the same shape at `main.js` lines 295 and 423.

## Confirmed, current Sandworm stack

The outer numbers survived the rounds 1 and 2 rewrite unchanged: canvas auto, hint 50 (line 709), boot 100 (line 52), nogpu 200 (line 615), same body order (canvas 746, hint 748, boot 750, nogpu 799). Canvas CSS declarations match pristine word for word. Current `--ink` is `#160e08` as r5-17 states, and current hint text already reads click to ride. HUD, compass, and touch sit at z-index 40 (`hud.js` line 40, `compass.js` line 110, `touch.js` line 64) and settings overlay at 80 (`overlay.js` line 17), matching the r5-17 slot claim.

Inside current boot the stack grew, still sealed under z-index 100: `.backdrop` at z-index 0 (line 68) holding sky glow, sun, two ridges, and motes in source order with no z-index values of their own, then `#boot::before` vignette and `#boot::after` grain both at z-index 1 (lines 170 and 182, grain later in source so grain paints over vignette), then `.boot-inner` at z-index 2 (line 197). Backdrop and both pseudo-elements carry `pointer-events: none`, so the quality buttons and controls card inside `.boot-inner` stay clickable. Current boot layout is flex with vertical scrolling, where pristine is grid-centred with no scroll. That difference matters for short viewports only.

## Corrections and omissions in r5-17

1. Line numbers in pristine `loading.js` drift by a few lines. `phase()` writes sit at lines 25 to 30, with the text write at line 26 and width write at line 28. r5-17 says lines 28 to 32. `done()` spans lines 32 to 42, with `gone` and `show` added at lines 36 to 37 and the 6000ms removal timer at lines 38 to 41. r5-17 says lines 35 to 43. `fail()` spans lines 44 to 52. r5-17 says lines 45 to 52. Behaviour described is right in every case.
2. The current-build slot list omits the debug panel at z-index 60 (`src/game/debug.js` line 44). Full current stack, top to bottom: nogpu 200, boot 100, settings 80, debug 60, hint 50, HUD family 40, canvas auto. Consequence: settings and debug paint above the hint. Both are small panels at screen edges, so overlap with the bottom-centre hint is unlikely in practice.
3. The reskin note says the three rgba literals are the only colours outside the variables. Strictly, pristine also carries four hex literals outside the variables: three in the boot gradient and `#eaf4ff` at the bar-fill end, plus a black rgba in the hint text shadow. The proposed diff itself covers every one of them, and keeping the black shadow is the right call. Only the sentence is loose. Full literal inventory: nine hex values and four rgba values, each appearing once, all accounted for in the diff or deliberately kept.
4. `--ink-2` is defined at pristine line 11 and referenced nowhere. Changing it in the reskin is harmless. Leaving it blue would also be invisible. The diff changing it keeps the palette honest for future use.
5. Current `loading.js` no longer matches the pristine consumer shape r5-17 describes, and the note could say so. Lookups now happen per call through an `el()` helper (line 41), `done()` writes the final phase text and bar width itself (lines 203 to 224), and `fail()` rebuilds the nogpu panel content, removes boot, and hides the hint (lines 239 onward), with a self-built fallback panel at z-index 200 if the node is missing. The six-id contract and the `gone` and `show` class contract hold in both versions, so the reskin acceptance checks still apply as written.

## Bottom line for the CEO

Trust the r5-17 stack and the reskin diff. Apply the line-number corrections above if the note gets quoted in a fix commit. The black scene stays a render-path problem: with boot at 100 over HUD at 40, a visible HUD plus a black frame clears every DOM layer in both files, exactly as r5-17 concludes.

## Files touched

- `docs/company/r5b-18-crosscheck.md` (this note) only. Pristine reference and game code untouched.
