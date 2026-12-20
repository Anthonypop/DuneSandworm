# R8 100 QA Release

Employee 100, round 8, topic qa-release. Read only except this note.
Sources read line by line: pristine `~/workspace/snowflow-reference/src/main.js`
(303 lines in our tree), `src/core/loading.js`, `src/core/gpuUtil.js`,
`index.html`, `package.json`, `vite.config.js`, plus SNOWFLOW_NOTES.md,
PROGRESS.md, r5-27-qa-build, r5-28-qa-visual, r5-30-release,
r5x-f01-gates, r5x-f03-build-qa, r5x-f04-deploy. R7 had no QA slice;
r7-091 to r7-100 covered max shaders.

## Teach-back: original release mechanism

1. Build proves little. `package.json` scripts are bare `vite`,
   `vite build`, `vite preview`. Vite bundles JS and embeds each
   `.wgsl` file as a raw string. Vite never parses WGSL. A green
   build proves imports resolve and dist writes. WGSL validity,
   uniform binding and runtime boot stay unproven until a real GPU
   compiles each assembled shader. Say this in every gate report.
2. Boot is the real shader gate. Original `main.js` boot() checks
   `navigator.gpu` first and calls `loading.fail(...)` on absence.
   Engine init failure takes the same path. Scene build runs behind
   phase calls at 0.05, 0.12, 0.2, 0.34, 0.62. The warm-up block at
   phase 0.78 awaits terrain, figure, spray, wake, spells, sky,
   depthPass and every post pass through `whenReady`. Three real
   `scene.render()` frames follow at phase 0.92, then
   `spells.finishWarmUp()`, then the render loop starts, then
   `loading.done()`. Any warm-up rejection lands in
   `boot().catch(...)`, which shows the nogpu panel with a startup
   failure line. A black canvas with live HUD therefore means boot
   passed and a later frame poisoned state, exactly the round 3
   NaN camera roll case in SNOWFLOW_NOTES.md.
3. `whenReady` in `gpuUtil.js` polls `isReady()` per animation
   frame and rejects after 25000 ms with a WGSL compile hint. That
   timeout is the only compile alarm the release path owns.
4. `loading.js` owns DOM ids boot, boot-bar, boot-phase, hint,
   nogpu. Progress only moves forward. `done()` fades boot, shows
   hint, removes boot and hides hint after 6000 ms. Hint text is
   player facing release copy with a six second life.
5. Frame dt has an upper clamp only: `dtMs` caps at 100, then
   `dt = S.freezeTime ? 0 : dtMs / 1000`. Freeze time feeds dt 0 by
   design. Safety lives in each consumer. Controller line 117 now
   clamps `h` to the range 1/240 to 1/30. Worm update returns
   early on non-finite or non-positive dt at worm.js line 203.
6. Deploy surface is Vercel serving dist. `vite.config.js` sets
   dev port 5173 strict, build target esnext, sourcemap true.
   Sourcemaps ship beside JS today; map policy stays a CEO call.
   Live URL https://dunesandworm.vercel.app returned HTTP 200 in
   r5x-f04. A 200 proves serving. Player POV pixels prove play.

## State at round 8

Steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19 to 19:22
HKT. Step 4b scarf commit eda2679 pushed, gate pending speed plus
carve shots. PROGRESS.md also records 7a commit 62bbbad, 7b commit
4a49a5f, 7c commit 71655e6 and Step 8 riding pushing, each gate
pending. Release risk now is stacked ungated pushes. Each new push
hides which slice broke the frame. QA rule stays one slice, one
push, one gate shot, revert to last green on any break.

Lash watch item is closed as capture artefact. Original
spellSystem polls `input.spellHeld2` and calls `holdRibbon(held)`
each frame; a tap gives a tiny puff by design. PROGRESS.md records
the same finding. Remaining defect is copy: hint says "2 lash" and
teaches a tap. Players will tap, see a puff, and file a bug.

## Smallest next diff proposal

One file, one line, copy only. Land it alone after the 4b gate, or
fold it into the next UI step as its own commit. Keep it out of
worm and riding commits so gate blame stays clean.

File: `index.html` line 178.

Old value:
`<div id="hint">click to look · wasd to move · 1 surge · 2 lash · 3 blow · 4 shards · 5 devil · f1 settings</div>`

New value:
`<div id="hint">click to look · wasd to move · 1 surge · hold 2 lash · 3 blow · 4 shards · 5 devil · f1 settings</div>`

Delta is five characters, "hold " before "2 lash". DOM id hint
stays. CSS stays. JS stays. Boot ids stay frozen per
SNOWFLOW_NOTES.md load-bearing list.

## NaN guards

- This diff adds zero numeric code, zero identifiers, zero logic.
  NaN surface change is zero.
- Standing guards to verify at each gate: controller h clamp
  1/240 to 1/30, worm dt early return plus spine finite checks at
  worm.js lines 97 to 229, cloth finite pin checks. Freeze time
  in the F1 overlay is a dt 0 soak test: toggle it, wait five
  seconds, untoggle, confirm camera and character stay sane.
- Any future release diff touching main.js must keep the dtMs cap
  at 100 and add a lower guard only inside consumers, matching
  original design. A global dt floor would break freeze time and
  the warm-up update(0) calls at boot.

## Gate screenshot needed

One player POV shot in Anthony Chrome on the live URL, fresh load,
within the six second hint window, after click. Frame must show:
full hint line on one line with "hold 2 lash" readable, character
centre, sand and sky rendered, no black canvas, no nogpu panel.
Second shot in the same session: hold 2 for two seconds while
moving, lash ribbon visible at full length. That pair closes the
lash watch item with evidence.

Release checklist for every later slice gate, same session:
fresh load reaches hint, W moves with track, right mouse carve
throws wake, keys 1 to 5 cast with 2 held, F1 overlay opens,
freeze time soak passes, console shows zero WGSL errors. Build
green plus curl 200 alone never counts as a pass.

## Risks

- Hint width: 10px font, 0.24em letter spacing, centred fixed
  element, no nowrap rule in CSS. Five extra characters add about
  60px. Narrow windows may wrap to two lines and cover more sand.
  Gate shot at normal desktop width decides; wrap on a narrow
  window is acceptable for a six second hint.
- Stacked ungated slices 4b, 7a, 7b, 7c, 8: a failed gate shot
  needs bisection across five pushes. Mitigation is gate order
  discipline from here: screenshot before the next push.
- Sourcemap true ships large maps; r5-27 measured maps near 69
  percent of dist bytes in the earlier tree. Players fetch JS
  only, so impact is deploy size and source exposure. CEO call.
- README still says step 1 copy at the top. Release copy lags the
  game. Fix in a docs commit after Step 9, with licence credit to
  Noniv kept.
- whenReady timeout is 25s per material. A slow first load on a
  weak GPU can look hung at phase 0.78. Console label names the
  material; ask for console text with any hang report.

## Revert point

Revert is one line: restore the old hint value in index.html line
178, or `git revert` the single copy commit. Last green gate is
Steps 4a, 5, 6 at Dec 20 19:22 HKT. Any black scene or nogpu panel
at a later gate reverts to that green state first, then slices
re-land one at a time with shots between.
