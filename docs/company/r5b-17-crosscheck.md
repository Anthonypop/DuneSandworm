# Employee 17 Cross-Check: HUD r5-18, Step 3 Diff Ready

Scope: read-only cross-check of `docs/company/r5-18-hud.md` against current
`src/game/hud.js`, `src/game/compass.js`, `src/main.js`, `index.html`, and
pristine `~/workspace/snowflow-reference/index.html`. This note is the only
file written. Step 3 reads as title plus HUD, matching r5x-g03, r5x-g06, and
r5x-g09. Employee 17 owns the title half, so this check weighs the seam
between the title sheet and the HUD sheet hardest.

## Verdict

Ready with three small fixes. The r5-18 plan holds up against the code. Its
layer ladder, black-scene explanation, and sub-step order all verify. Three
gaps need closing before the CEO applies the diff, listed below. None of
them changes the shape of the plan.

## Claims verified against code

- HUD root: fixed, inset 0, z-index 40, pointer-events none
  (`src/game/hud.js:37-41`). One injected style block guarded by id
  `sandworm-hud-style` (`hud.js:30`, `hud.js:384-388`). Five root children:
  spice, timer, speed, abilities, message (`hud.js:421`).
- Compass root: fixed top centre, `width:min(460px, 74vw)`, z-index 40,
  pointer-events none (`src/game/compass.js:105-112`). It has a real
  `setVisible` method (`compass.js:595-600`), same shape as the HUD one
  (`hud.js:546-549`). Both hide with opacity plus visibility.
- Title seam: hint z-index 50 click-through (`index.html:705-725`), boot
  z-index 100 with `.gone` flipping to click-through (`index.html:49-61`),
  nogpu z-index 200 (`index.html:612-615`). HUD at 40 slots under all three,
  so a visible HUD still proves boot exited. The r5-18 black-scene logic
  stands.
- Live HUD values: `hud.update` at `src/main.js:370`, `compass.update` at
  `main.js:377`, `scene.render()` at `main.js:396`. Values read CPU state
  only: `character.speed * 3.6`, `objectives.timeLeft`, `audio.muted`,
  `objectives.nearestBearing`, `objectives.nearestDistance`. All five fields
  exist on their source objects. Zero GPU readback. Confirmed.
- Early message burn: HUD constructed at `main.js:218`, welcome
  `showMessage` at `main.js:223`, warm-up after. The 4 second timer runs
  under boot. Confirmed, and the 3.2 fix of moving it into the start click
  is correct.
- Partial state safety: missing `timeLeft` shows `0:00` in calm colour
  (`hud.js:503-510`). Missing `spiceGoal` shows the count alone. Missing
  `muted` shows Sound on. The r5-18 caveat covers the timer. Add the mute
  line to the interim screenshot label if audio lands later.
- Centre collision: timer top 18px centred (`hud.js:146-152`), compass
  strip from 10px with distance pill at 74px inside the root
  (`compass.js:105`, `compass.js:394`), same z-index, compass constructed
  after HUD (`main.js:218-219`). Compass paints over the timer. Confirmed.
- Diff weight: `hud.js` and `compass.js` carry zero imports and zero
  external assets. `node --check` passes on both. Copy-in risk is as low
  as r5-18 claims. CEO owns the `main.js` wiring lines per COMPANY.md
  rule 7.

## Three fixes before applying

1. **Hide the compass at construction, in writing.** Sub-step 3.4 says
   "same show-on-start gating" without naming the line. The diff needs
   `compass.setVisible(false)` beside construction and
   `compass.setVisible(true)` in the start click, mirroring 3.1 and 3.2.
   Without the first line the compass paints over the title backdrop the
   moment boot fades, recreating the auto-start feel on the title seam.
2. **Timer move must cover the mobile rule.** Moving the timer to
   `top: 104px` in `.sandworm-hud-timer` (`hud.js:147`) clears the compass
   pill on desktop with about 3px to spare. The narrow-screen block later
   in the same stylesheet resets `.sandworm-hud-timer { top: 10px; }`
   (`hud.js:303`), same specificity, later position, so it wins under
   720px and the collision returns. The diff needs the 104px value in both
   rules, or the mobile rule deleted. Safe-area inset also shifts the
   compass down while the timer stays fixed, so the gate screenshot should
   include one narrow viewport shot.
3. **Screenshot mode needs the HUD shown.** Current wiring starts the ride
   at once in shot mode: `let started = !!SHOT` (`main.js:292`). A HUD
   shown only inside the click handler stays hidden in every scripted POV
   shot, and the 3.2 gate then photographs a HUD-free ride and passes by
   accident. The wiring should show HUD and compass when `started` is
   already true at loop entry, plus inside the click handler.

## Smaller notes

- r5-18 says pristine has "exactly four layers" and then tables five rows.
  Four live in the pristine HTML file, the fifth is the JS-built overlay.
  Cosmetic count slip, no plan impact.
- Rollback wording undersells 3.3. Deleting import, construction, and
  update lines covers 3.1, 3.2, and 3.4. Sub-step 3.3 also adds
  `showMessage` calls inside mute, restart, collect, win, and time-up
  branches in `main.js`, and the timer move edits one CSS line in
  `hud.js`. Rollback after 3.3 means reverting those branch lines and the
  CSS line too. Still small, worth stating in the commit note.
- Timer rounding: `formatTime` uses `Math.ceil` (`hud.js:350-355`), so
  14.9 seconds reads `0:15`. r5-18 flags it as an open call. It stays open
  and blocks nothing in Step 3.
- Backdrop blur sits in one shared rule (`hud.js:57-58`) serving four
  panels. Dropping those two lines is the one-step perf cut r5-18 names.
  Keep it in reserve until a frame-time reading asks for it.

## Diff ready checklist for the CEO

- Copy `src/game/hud.js` in as-is, plus the timer `top: 104px` edit in
  both the base rule and the 720px block.
- Wire import, construction, `hud.setVisible(false)`. Gate: title shot
  with zero HUD, click reaching canvas in every corner, F1 overlay above
  at z 80.
- Show HUD and welcome message on start click, and at loop entry when
  shot mode pre-starts the ride. One `hud.update` per frame before
  `scene.render()`. Gate: two ride POV shots seconds apart, speed and
  timer visibly changed, hint painting above HUD.
- Wire `showMessage` to collect, win, time-up, mute, restart. Gate:
  mid-message shot, final 5 seconds ember timer shot, keys 1 to 5
  flashing rows.
- Copy `src/game/compass.js` in as-is. Wire construction after HUD,
  `compass.setVisible(false)`, show on start, one `compass.update` per
  frame. Gate: heading, marker, distance pill, and timer all readable
  with zero overlap, one target-behind shot, one narrow viewport shot.
- Visual proof still needs player POV screenshots from Anthony desktop
  Chrome. This cross-check is code inspection plus syntax checks only.
