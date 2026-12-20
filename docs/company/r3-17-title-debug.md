# Employee 17, Title Debug Audit, Round 3

Scope: read-only audit of `index.html` against `~/workspace/snowflow-reference/index.html`, plus the boot, HUD, objectives, and controller wiring that explains pre-click HUD motion. Game code untouched. This report is the only file written in this pass.

## Verdict first

Nothing in `index.html` covers the canvas after boot completes. The black scene sits in the render path: canvas presentation, scene clear, sky, terrain shading, or post. The DOM layer stack clears itself, and the visible HUD proves it cleared.

## Evidence: layer stack

Full-screen layers in `index.html`, top to bottom:

| Layer | z-index | After boot |
|---|---|---|
| `#nogpu` | 200 | `display: none` until `.show` is added by `loading.fail()` (index.html lines 612 to 628) |
| `#boot` | 100 | `.gone` sets `opacity: 0` and `pointer-events: none` (line 61), then `loading.done()` removes the node after 6 seconds (`src/core/loading.js` lines 217 to 224) |
| `#hint` | 50 | Small pill at bottom centre, `pointer-events: none`, fades out with the same 6 second timer |
| HUD, compass, touch | 40 | DOM overlays from `src/game/hud.js`, `src/game/compass.js`, `src/game/touch.js`. HUD root is `inset: 0` with `pointer-events: none` and zero background fill, so only its corner panels paint |
| Settings overlay `#ov` | 80 | `display: none` by default, F1 toggles it (`src/ui/overlay.js` lines 17 to 28) |
| `#view` canvas | auto | First element in body, line 746 |

Key deduction: the HUD at z-index 40 renders under `#boot` at z-index 100. Anthony sees the HUD and timer clearly, so `#boot` has faded or been removed. An opaque boot layer would hide the HUD and show the title screen instead. The round 2 animated backdrop (`.backdrop`, `.sky-glow`, `.sun`, `.ridge`, `.motes`, `#boot::before`, `#boot::after`) lives entirely inside `#boot`, so it fades and removes with its parent. It holds zero path to the canvas after boot.

`#nogpu` also clears itself as a suspect. `loading.fail()` removes `#boot`, adds `.show`, and swaps in a headline, stage name, steps list, and a Low quality button. A stuck failure panel would read as a bordered card with text. A plain black frame with a live HUD matches none of that.

## Evidence: canvas sizing

`#view` CSS is byte identical to the Snow Flow reference: `position: fixed; inset: 0; width: 100%; height: 100%; display: block; outline: none; touch-action: none;` (index.html lines 37 to 45). Body and html sizing also match the reference, apart from palette variables. Canvas backing size comes from Babylon: `engine.setHardwareScalingLevel(1 / S.resolutionScale)` plus a window resize listener calling `engine.resize()` (`src/main.js` applyScale block). Quality presets set resolutionScale to 0.65, 0.85, and 1.0 for Low, Medium, High. A sizing fault there would stretch or shrink the image. It would still show scene colours.

One colour fact worth holding: `scene.clearColor` is warm brown, `Color4(0.16, 0.10, 0.05, 1)` at `src/main.js` line 129, and the page background behind the canvas is `--ink: #160e08`. Pure black on screen points at the post chain outputting black, or the canvas failing to present and the dark page showing through. Both live outside `index.html`.

## Evidence: quality picker script

The plain script at index.html lines 812 to 859 does three things: reads `sandworm-quality` from localStorage, writes `window.__SANDWORM_QUALITY`, and binds click handlers on `[data-quality]` buttons. It touches zero canvas state, zero overlay state, and zero styles beyond button classes. `boot()` reads the window value once and calls `applyPreset` before engine creation (`src/main.js` line 69 area). A stored High pick raises resolutionScale to 1.0 and shadow sizes. That costs frame rate. It cannot paint the frame black on its own, and Anthony can rule it out in one reload with Low picked on the title screen.

## Why HUD, timer, and speed run before any click

By construction. There is zero start gate anywhere in the chain:

1. `boot()` builds objectives, props, HUD, compass, audio, and touch during loading (`src/main.js` lines 215 to 223), then starts `engine.runRenderLoop` and only afterwards calls `await loading.done()`. The loop runs from the first frame after warm-up.
2. Every frame calls `objectives.update(dt, character)`, which subtracts dt from `timeLeft` while state is `playing` (`src/game/objectives.js` lines 183 to 192). The 120 second clock starts at reveal.
3. Every frame calls `hud.update` with live speed, spice, and timeLeft (`src/main.js` lines 364 to 370).
4. Speed climbs on its own because riding is the default state: the controller applies unconditional `SURF_THRUST` toward a default cap of `SURF_MAX = 26` m/s with zero input (`src/character/controller.js` lines 41, 385 to 415). W and Shift only raise the cap.
5. The click does exactly two things: pointer lock for mouse look (`src/core/input.js` canvas click handler) and `audio.start()` (`src/main.js` line 222). Nothing else waits for it.

The Snow Flow reference has the same loop shape, `runRenderLoop` then `loading.done()`, with zero HUD and zero timer, so the behaviour stayed invisible there. Sandworm added a clock and an always-riding worm on top of that shape. The fix, when the CEO wants it, is a started flag in `src/main.js`: hold `objectives.update` and controller thrust at zero until first canvas click or first movement key, then start the clock. That file belongs to the CEO, so this audit only flags it.

## Suggested checks on Anthony machine

1. Open devtools console and run `document.elementFromPoint(innerWidth/2, innerHeight/2)`. Expect the canvas. Anything else names the covering layer directly.
2. Run `document.getElementById('boot')`. Expect `null` six seconds after reveal.
3. Compare centre pixel colour against `#160e08` page ink and the warm brown clear colour. A match with page ink means the canvas presents nothing. A match with neither means post outputs black.
4. Load `?safe=1` and `?debug=1`, already wired in `src/main.js`, to split original engine path from Sandworm additions in one click each.
5. Pick Low on the title screen and reload once, ruling the quality preset in or out.

## Files touched

`docs/company/r3-17-title-debug.md` only.
