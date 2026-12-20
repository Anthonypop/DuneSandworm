# Employee 17, Title UI, Round 5 Study

Scope: read-only study of pristine `~/workspace/snowflow-reference/index.html` (198 lines), read line by line, checked against prior map `17-title-ui.md`, round 2 `r2-17-title.md`, and round 3 `r3-17-title-debug.md`. Consumers checked in pristine `src/main.js`, `src/core/loading.js`, and `src/core/input.js`. This note is the only file written.

## Teach-back: what the pristine file is

The whole title screen is one static HTML file with an inline style block (lines 7 to 173), four body elements (lines 176 to 194), and one module script tag (line 196). Zero external fonts, zero external assets. The only URL-like string is the SVG namespace inside the inline grain texture at line 59, which loads nothing.

Head, lines 3 to 6: charset, viewport with `viewport-fit=cover`, title `SNOWFLOW`.

Palette, lines 8 to 15: five CSS variables. `--ink` and `--ink-2` are near-black blue, `--frost` is the main text colour, `--frost-dim` is secondary text, `--accent` is the bar glow colour. Every later colour reads from these variables or from a matching rgba literal, which matters for the reskin below.

Reset and page, lines 17 to 27: universal margin and padding reset, `html, body` at full size with `overflow: hidden`, page background `--ink`, text `--frost`, system sans stack. The page background is the colour visible if the canvas ever presents nothing, so its exact value is diagnostic evidence, covered in the verdict section.

Canvas, lines 29 to 37: `#view` is `position: fixed; inset: 0` at full width and height, `display: block`, `outline: none`, `touch-action: none`. The last rule hands all touch gestures to the game code. CSS size only lives here. Backing-store size is engine work in JS.

Boot layer, lines 41 to 52: `#boot` is fixed, full-screen, z-index 100, grid-centred, with a radial gradient backdrop and a 900ms opacity transition. `#boot.gone` at line 52 sets `opacity: 0` and `pointer-events: none`. That one class is the entire exit animation. The node stays in the DOM, invisible and click-through, until JS removes it.

Grain, lines 55 to 69: `#boot::after` is an oversized pseudo-element carrying an inline SVG turbulence texture at 3.5 percent opacity, screen blend, drifting on a 24s transform loop. It is a child layer of `#boot`, so it fades and is removed with its parent. It has `pointer-events: none`.

Boot content, lines 71 to 132: `.boot-inner` is a centred column, width `min(560px, 78vw)`, `position: relative` with z-index 1 so it paints above the grain. Inside it, in order: `.wordmark` (lines 78 to 86, thin weight, 0.62em tracking, `text-indent` matching the tracking to re-centre optically, rise-in animation delayed 120ms), `.tagline` (lines 88 to 98, 11px uppercase, rise delayed 420ms), the shared `rise` keyframes (lines 100 to 103), `.bar` track (lines 105 to 112, 1px tall, faint fill, `overflow: hidden`), `.bar-fill` (lines 114 to 121, absolute left-anchored, starts at `width: 0%`, gradient plus glow, 380ms width transition), and `.phase` label (lines 123 to 132, 10px uppercase, fixed 1em height so text swaps never shift layout, tabular numbers).

Failure layer, lines 136 to 152: `#nogpu` is fixed, full-screen, z-index 200, `display: none` by default, grid-centred text on `--ink`. `#nogpu.show` flips it to `display: grid`. `#nogpu b` styles the headline inside it brighter and heavier.

Hint, lines 156 to 172: `#hint` is fixed at bottom centre, z-index 50, 10px uppercase, translucent text with a dark text shadow for legibility over the scene, `pointer-events: none`, `opacity: 0` with a 700ms fade. `#hint.show` sets `opacity: 1`.

Body DOM, lines 176 to 196, in source order:

1. Line 176: `<canvas id="view" tabindex="0"></canvas>`. The tabindex makes the canvas focusable.
2. Line 178: `<div id="hint">` with the controls hint text.
3. Lines 180 to 187: `<div id="boot">` holding `.boot-inner`, which holds `.wordmark` text `SNOWFLOW`, `.tagline` text `a study in snow`, `.bar` wrapping `<div class="bar-fill" id="boot-bar">`, and `<div class="phase" id="boot-phase">initialising</div>`.
4. Lines 189 to 194: `<div id="nogpu">` holding one inner div with a `<b>` headline, a line break, and one sentence of advice.
5. Line 196: `<script type="module" src="/src/main.js"></script>`. Module scripts defer by default, so the DOM above exists before any engine code runs.

## Layer stack, top to bottom

| Layer | z-index | Default state | Exit path |
|---|---|---|---|
| `#nogpu` | 200 | `display: none` | Only shown by `loading.fail()`; terminal |
| `#boot` plus `::after` grain | 100 | Opaque, grid-centred | `.gone` fades it, JS removes the node 6s later |
| `#hint` | 50 | `opacity: 0`, click-through | `.show` fades in, removed from `.show` after 6s |
| `#view` canvas | auto | First in body, full-screen | Stays for the whole session |

Source order and z-index agree: canvas first and lowest, failure panel last and highest. Anything the game adds later (HUD, compass, touch, settings overlay) slots between canvas and boot in the Sandworm build, per the round 3 audit: HUD family at 40, settings at 80, both under boot at 100.

## Load-bearing ids and hooks

Six ids, each exactly once. Every one has a named consumer in pristine JS:

| Id | Consumer | What breaks if renamed or removed |
|---|---|---|
| `view` | `src/main.js` line 42, `getElementById("view")` | Engine has no canvas. Total failure |
| `boot-bar` | `src/core/loading.js` line 9, module top level | Bar never moves. Guarded with `if (bar)`, so boot still completes silently |
| `boot-phase` | `src/core/loading.js` line 10, module top level | Phase text never updates. Guarded the same way |
| `boot` | `src/core/loading.js` line 11, module top level | `.gone` never lands and the opaque title covers the game forever. Optional chaining prevents a crash, which makes this failure silent and visual |
| `hint` | `src/core/loading.js` line 12, module top level | Hint never shows. Cosmetic only |
| `nogpu` | `src/core/loading.js` line 46, inside `fail()` | Failure path shows nothing. User gets a blank page with zero explanation |

Three further hooks carry load without being ids:

- Classes `gone` and `show`: `loading.done()` adds `gone` to `#boot` and `show` to `#hint`, then after 6000ms removes `#boot` and removes `show` from `#hint` (`loading.js` lines 35 to 43). `loading.fail()` removes `#boot` at once and adds `show` to `#nogpu` (lines 45 to 52). Renaming these classes in CSS alone strands the boot screen on top of the game.
- First `<b>` inside `#nogpu`: `fail()` runs `el.querySelector("b")` and writes the failure message into it (lines 49 to 50). The headline element must stay the first `b` in that subtree, or the message lands in the wrong place or nowhere.
- Inline style and text writes: `phase()` sets `bar.style.width` as a percentage and `label.textContent` as the stage name (lines 28 to 32). The `.bar-fill` starting width of 0 percent and the `.phase` fixed height exist to serve those two writes.

Timing detail worth holding: `loading.js` captures `boot-bar`, `boot-phase`, `boot`, and `hint` at module top level (lines 9 to 12), the moment the module graph evaluates. The script tag sitting after the DOM, plus module deferral, is what makes those lookups succeed. Moving the script into the head still works because modules defer. Converting it to a classic script in the head would break all four lookups at once.

## Black-scene verdict

Verdict: the title DOM is innocent, and the pre-click motion is a separate auto-start bug by construction. Round 3 reached the same split; the pristine source confirms both halves.

Black scene: if the HUD and timer are visible, `#boot` has already faded or been removed, because boot at z-index 100 paints over the HUD family at z-index 40. A stuck boot layer would show the wordmark and bar, and would hide the HUD. A stuck `#nogpu` would show a text panel. A plain black frame with a live HUD matches neither. The grain pseudo-element and every round 2 backdrop layer live inside `#boot` and leave with it. Canvas CSS sizing in the current build is byte-identical to pristine lines 29 to 37, so the title file contributes zero sizing fault either. What remains is the render path: canvas presentation, scene clear, sky, terrain shading, or post output. One colour check splits those: page background `--ink` showing through means the canvas presents nothing; a different black means post outputs black. In the current Sandworm file `--ink` is `#160e08`, warm dark brown, so a pure neutral black already points away from page show-through.

Auto-start: pristine has zero start gate. `src/main.js` starts `engine.runRenderLoop` at line 207 and only afterwards awaits `loading.done()` at line 285. The click handler in `src/core/input.js` lines 46 to 47 does exactly one thing, request pointer lock. Audio start is the second click effect in the Sandworm build. Nothing waits for a click anywhere in the chain, and pristine never noticed because it has no HUD, no timer, and a character who stands still without input. Sandworm layered a 120 second clock, a live HUD, and an always-riding worm with unconditional thrust onto that same loop shape, so the run visibly starts itself at reveal. The fix belongs in `src/main.js`, owned by the CEO: a started flag holding the objectives clock and controller thrust at zero until first canvas click or first movement key. Title work cannot fix it, and title work did not cause it. One title-side consequence: the hint text is the only place telling the player a click is expected, so hint wording should say click to ride, which the round 1 text already does.

## Smallest Step 3 reskin diff

Principle: start from pristine, change text and colour values only. Every id, class, z-index, transition, DOM node, DOM order, and the script tag stay byte-identical. Click flow is untouched because there is no click handling in this file to touch; pointer lock stays in `input.js`. The round 1 and 2 additions (quality picker, controls card, animated backdrop, inline picker script, 863 lines total) all stay out. That is the whole point of smallest: the reskin becomes reviewable in one screen.

The complete diff, about 15 lines:

```diff
-<title>SNOWFLOW</title>
+<title>SANDWORM</title>

 :root {
-    /* Cool-shadow palette pulled from the Horizon reference. */
-    --ink:      #070b12;
-    --ink-2:    #0d141f;
-    --frost:    #dbe6f2;
-    --frost-dim:#7d8ea3;
-    --accent:   #8fc4e8;
+    /* Desert palette. Variable names kept from pristine on purpose:
+       renaming them would touch every rule for zero visual gain. */
+    --ink:      #160e08;
+    --ink-2:    #241610;
+    --frost:    #f2e3c6;
+    --frost-dim:#b89a72;
+    --accent:   #e07b2a;
 }

 #boot {
     background:
-        radial-gradient(120% 90% at 50% 42%, #16202e 0%, #0a1019 55%, #05080d 100%);
+        radial-gradient(120% 90% at 50% 42%, #3a2413 0%, #201309 55%, #0f0803 100%);
 }

 .bar {
-    background: rgba(219, 230, 242, 0.13);
+    background: rgba(242, 227, 198, 0.16);
 }
 .bar-fill {
-    background: linear-gradient(90deg, transparent, var(--accent) 60%, #eaf4ff);
-    box-shadow: 0 0 14px rgba(143, 196, 232, 0.55);
+    background: linear-gradient(90deg, transparent, var(--accent) 60%, #ffd9a0);
+    box-shadow: 0 0 14px rgba(224, 123, 42, 0.55);
 }

 #hint {
-    color: rgba(219, 230, 242, 0.42);
+    color: rgba(242, 227, 198, 0.55);
 }

-<div id="hint">click to look &nbsp;·&nbsp; wasd to move &nbsp;·&nbsp; f1 for settings</div>
+<div id="hint">click to ride &nbsp;·&nbsp; w boost &nbsp;·&nbsp; space breach</div>

-            <div class="wordmark">SNOWFLOW</div>
-            <div class="tagline">a study in snow</div>
+            <div class="wordmark">SANDWORM</div>
+            <div class="tagline">ride the great worm</div>
             <div class="bar"><div class="bar-fill" id="boot-bar"></div></div>
-            <div class="phase" id="boot-phase">initialising</div>
+            <div class="phase" id="boot-phase">summoning the worm</div>

-            <b>WebGPU is not available in this browser.</b><br />
-            SNOWFLOW requires a WebGPU-capable browser. Try Chrome 113+ on a desktop GPU.
+            <b>WebGPU is not available in this browser.</b><br />
+            SANDWORM requires a WebGPU-capable browser. Try Chrome or Edge on a desktop GPU.
```

Notes on the diff choices:

- `SANDWORM` and `SNOWFLOW` are both eight characters, so the 0.62em tracking, clamp sizes, and optical re-centre carry over with zero layout risk. Serif display type from round 1 is a one-line addition to `.wordmark` if wanted (`font-family: Georgia, "Times New Roman", serif;`); it is optional garnish, excluded from smallest.
- The three rgba literals are the only colours outside the variables: bar track, bar glow, hint text. Miss any one and a cold blue trace survives the reskin. The grain texture is colourless and needs no change; screen blend over a warm backdrop reads as dust.
- Phase text `summoning the worm` shows only until the first `loading.phase()` call overwrites it, same as `initialising` in pristine. Stage strings themselves live in `src/main.js` and stay CEO territory.
- The `#nogpu` headline keeps its exact first-`b` position, so `fail()` message injection keeps working. Advice stays one sentence; the round 1 three-step card and Low quality reload button are features beyond a reskin.
- Hint opacity rises from 0.42 to 0.55 because warm sand text over a bright desert scene needs more presence than frost text over snow shadow. The dark text shadow stays.
- Quality picker, controls card, and animated backdrop from rounds 1 and 2 are deliberate omissions. If the CEO wants the picker back, it returns as its own reviewed addition with its storage key and window value, never smuggled into the reskin diff.

Acceptance checks for whoever applies it: six ids present exactly once each (`view`, `hint`, `boot`, `boot-bar`, `boot-phase`, `nogpu`); zero snow or frost words in visible text; diff against pristine shows only the lines above; boot fades on load, hint shows for six seconds, click on canvas takes pointer lock; forced WebGPU failure shows the warm panel with the injected headline.

## Files touched

- `docs/company/r5-17-title.md` (this note) only. Pristine reference and game code untouched.
