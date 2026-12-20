# Employee 18, HUD, Round 5 Study

Scope: read-only study. Sources: pristine `~/workspace/snowflow-reference/index.html`
plus `src/ui/overlay.js` and `src/core/loading.js` there, current
`src/game/hud.js`, `src/game/compass.js`, `index.html`, `src/main.js`, and prior
maps `docs/company/18-hud.md` and `r2-18-hud.md`. No code changed. One gap:
no 9-step rebuild list exists in the repo, so Step 3 below reads as the HUD
addition step in a 9-step rebuild from pristine. If the CEO list orders it
differently, the sub-steps still hold in this sequence.

## Teach-back: DOM layering and pointer-events

Pristine Snow Flow has exactly four layers, and every later layer copies this
pattern. Think of it as glass sheets over the canvas. Two questions decide
each sheet: does it paint above the canvas, and does it catch the mouse?

| Layer | Where | z-index | pointer-events | Job |
|---|---|---|---|---|
| `#view` canvas | index.html body, first child | auto | auto (default) | The 3D scene. Fixed, inset 0, `touch-action: none`. |
| `#hint` | index.html | 50 | none | One line of text, bottom centre. Starts `opacity: 0`, `.show` fades it in. |
| `#ov` settings overlay | built by `src/ui/overlay.js` | 80 | auto (default) | Right panel, 336px. `display: none` until `.show`. Sliders need real clicks, so it catches them. |
| `#boot` | index.html | 100 | auto, then none | Loading screen. `.gone` sets `opacity: 0` and `pointer-events: none`. |
| `#nogpu` | index.html | 200 | auto (default) | Hard failure card. `display: none` until `.show`. |

Three rules carry the whole system:

1. **Paint order.** All five are `position: fixed`, so z-index sorts them.
   Canvas has no z-index and sits first in the DOM, so every sheet above it
   wins. Inside one sheet, children paint in append order unless they carry
   their own z-index. Equal z-index between two sheets also falls back to
   DOM order: later sibling paints on top. This rule bites below.
2. **Pointer-events decides hit testing, separate from painting.** A sheet
   can be fully visible and still let every click fall through to the
   canvas. That is the hint: `pointer-events: none` always, opacity only
   controls whether you see it. The boot screen flips the other way: it
   catches clicks while loading, then `.gone` makes it click-through while
   it fades, and `loading.done()` removes it from the DOM 6 seconds later.
   Faded plus click-through plus removed is the full exit. Skipping the
   pointer-events flip leaves an invisible sheet eating every click.
3. **Children inherit the parent setting, and one child can opt back in.**
   `pointer-events: none` on a root makes the whole subtree click-through.
   A child with `pointer-events: auto` becomes clickable again inside a
   dead sheet. Current touch controls use exactly this: root none, buttons
   auto (`src/game/touch.js:64-91`). HUD and compass never opt back in, so
   they are pure paint.

Current game layers, same ladder, two new sheets slotted in:

| Layer | z-index | pointer-events | Source |
|---|---|---|---|
| canvas `#view` | auto | auto | index.html |
| HUD root `.sandworm-hud` | 40 | none | hud.js CSS block |
| Compass root | 40 | none | compass.js inline style |
| Touch root | 40 | none, buttons auto | touch.js |
| `#hint` | 50 | none | index.html:709-725 |
| Debug panel | 60 | auto | debug.js:44-48 |
| `#ov` overlay | 80 | auto | overlay.js:17 |
| `#boot` | 100 | auto, then none | index.html:52-61 |
| `#nogpu` | 200 | auto | index.html:615 |

HUD internals follow the hint pattern at bigger scale. One fixed root,
`inset: 0`, z 40, pointer-events none, built by the constructor and appended
to `document.body`. Five absolutely positioned children inside it: spice top
left, timer top centre, speed top right, abilities bottom left, message at
26 percent height. Styles arrive as one injected `<style id="sandworm-hud-style">`
in the head, guarded so a second Hud reuses it. Compass does the same job
with inline styles plus one small `<style>` for its pulse keyframes, root
fixed top centre, width `min(460px, 74vw)`, z 40, pointer-events none.

One real collision falls out of rule 1. HUD timer sits top centre from
18px, roughly 76px tall. Compass strip sits top centre from 10px, heading
at 10 to 21px, strip at 30 to 78px, distance pill near 84px. Same z-index,
compass constructed after HUD in main.js:218-219, so compass paints over
the timer in the centre band. The strip background is translucent, so the
timer ghosts through it. Prior compass map flagged strip overlap with the
HUD as unchecked, and round 2 widened the strip to 460px. This wants a
screenshot verdict and one of the two moved before both ship together.

## Why the HUD stayed live while the scene was black

Short answer: the HUD shares almost nothing with the 3D render. It is DOM
text painted by the browser compositor over whatever the canvas presents,
including a black canvas. Four facts stack up:

1. **Separate paint path.** HUD and compass are HTML elements with CSS
   gradients, borders, and text shadows. WebGPU writes pixels into the
   canvas element only. A black frame, a NaN-poisoned view matrix, a dead
   sky LUT, or a post chain outputting black all change canvas pixels.
   None of them can dim, hide, or freeze DOM siblings painted above the
   canvas. The panels even carry `backdrop-filter: blur(3px)`, which blurs
   the black behind them and keeps the sand text crisp.
2. **Values come from CPU state, read before the render call.** In
   main.js the loop updates character, objectives, then `hud.update(...)`
   at line 370 and `compass.update(...)` at line 377, and calls
   `scene.render()` after, near line 396. Speed is `character.speed * 3.6`,
   timer is `objectives.timeLeft`, compass reads `character.facing` plus
   objective bearing and distance. Zero GPU readback anywhere. Even a
   render call that produced pure black every frame leaves those numbers
   moving, because the simulation and the DOM writes already happened.
3. **The loop itself was alive.** Timer counting and speed changing prove
   `engine.runRenderLoop` kept firing, input polling ran, and the CPU
   simulation advanced. That narrows the fault to GPU-side presentation:
   shaders, uniforms, render targets, post, or camera matrices feeding
   them. It clears boot, DOM layering, and the main loop in one glance.
4. **Boot had already exited.** HUD at z 40 sits under boot at z 100. A
   visible HUD means boot faded and went click-through, so no opaque DOM
   sheet covered the canvas. The black was the canvas content itself, or
   the dark page behind a canvas presenting nothing.

Two smaller HUD behaviours worth knowing for the rebuild. The HUD is
constructed visible before warm-up finishes (main.js:218) and
`hud.showMessage("Collect 12 spice blooms", 4)` fires at construction, so
the 4 second message timer burns during loading, hidden under boot. And
nothing calls `setVisible(false)` before the first click, so the HUD shows
over the title backdrop the moment boot fades. Both match the reported
auto-start feel. The fix is wiring order, covered in the plan below.

Also note what a live HUD cannot prove: frame rate, GPU health, correct
camera, or visible terrain. It is a CPU heartbeat monitor only. Treat it
as one diagnostic signal, then demand the POV screenshot.

## Smallest Step 3 of 9 plan: add the HUD

Principle: one sheet at a time, screenshot after each, compass last because
it needs objectives data and it collides with the timer. `hud.js` arrives
unchanged. It is DOM-only with zero external assets, so it carries zero
render risk, and its API already accepts partial state safely.

**3.1 Static sheet.** Copy `src/game/hud.js` in as-is. Wire three lines in
main.js: import, `const hud = new Hud()`, `hud.setVisible(false)`. No
update call yet. Gate: title screenshot shows zero HUD over the backdrop,
boot fades clean, click reaches the canvas everywhere including corners,
F1 overlay still opens above everything at z 80.

**3.2 Live values.** Show the HUD when the ride starts, inside the same
click handler that sets `started = true`: `hud.setVisible(true)` plus the
welcome `showMessage` moved there, so its timer starts when the player can
see it. Add one update call per frame before `scene.render()`:

```js
hud.update({
    speedKmh: character.speed * 3.6,
    spice: objectives.spice,
    spiceGoal: objectives.spiceGoal,
    timeLeft: objectives.timeLeft,
    muted: audio.muted,
});
```

If objectives or audio land in a later step, pass only the fields that
exist. Missing fields fall back safely, with one honest caveat: missing
`timeLeft` reads `0:00` in calm colour, so a speed-only interim build
shows a dead timer. Screenshot it, label it interim, and let the objectives
step fill it. Gate: ride POV screenshot, speed and timer visibly changing
across two shots seconds apart, drag-look and click still reaching the
canvas through every panel, hint line painting above the HUD at z 50.

**3.3 Messages and feedback.** Wire `showMessage` to collect, win, and
time-up events, plus mute and restart. Ability flash and spice pulse need
zero wiring: the key listener and spice-rise detection already live inside
hud.js. Gate: one screenshot mid-message, one inside the final 5 seconds
for the ember timer, keys 1 to 5 flashing rows.

**3.4 Compass, separate sub-step.** Only after 3.2 passes. First resolve
the centre collision: recommended move is timer down below the compass
strip, `top: 104px` in the `.sandworm-hud-timer` rule, keeping spice and
speed in the corners and the compass as the top-centre instrument. Then
copy `compass.js` unchanged, construct after the HUD, one
`compass.update(character.facing, objectives.nearestBearing, objectives.nearestDistance)`
per frame, same show-on-start gating. Gate: ride POV screenshot with
heading readout, marker, distance pill, and timer all readable with zero
overlap, plus one shot with the target behind showing the hollow edge
marker.

Rollback at any sub-step is deleting the import, construction, and update
lines. The pristine hint, boot, and overlay sheets stay untouched through
the whole step, which keeps the known-good ladder intact.

## Risks

- Backdrop blur on four panels over the WebGPU canvas costs a small
  repaint. Dropping the two `backdrop-filter` lines in hud.js is the safe
  one-step cut if Medium preset frame time tightens.
- HUD key listener flashes ability rows while title or overlay covers the
  screen. Cosmetic only, the active marker simply shows the last key.
- Timer rounds up for display, so 14.9 seconds reads `0:15` in low-tier
  orange. Flagged in both prior maps, still open for a floor-display call.
- Visual proof still needs Anthony desktop Chrome POV screenshots. This
  study is code and DOM inspection only.
