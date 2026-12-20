# R8 091 QA Release

Scope: QA and release order only. Zero source files edited.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r5-27 qa-build, r5-28
qa-visual, r5-30 release, r4-27 deploy, r4-28 screenshots,
r4-29 diff-guard, r7-091 max-shaders. Original source read line
by line: snowflow-reference src/main.js, src/core/loading.js,
src/core/gpuUtil.js, src/shaders/registry.js, vite.config.js,
package.json. Current tree checked at the same paths.

## Teach-back: original mechanism

- Boot runs in fixed order in src/main.js. Device first, then
  registerShaders, scene, sky solve, shadows, depth prepass,
  terrain build, character, figure, spray, contact, wake, spells,
  post, overlay, input. Order carries meaning. The depth prepass
  renders in registration order. Spells register consumers before
  warm-up so every lit surface gets its light slots.
- Warm-up holds the loading screen. Each system awaits its own
  warmUp. Sky and post passes await whenReady from gpuUtil.js.
  whenReady polls isReady on animation frames and rejects after
  25000 ms with a WGSL compile hint. Three real scene.render
  frames run at phase 0.92 so render targets allocate and
  pipelines bind once. spells.finishWarmUp runs after those
  frames. A shader that first compiles during play freezes play
  or fails in view. Warm-up moves that cost behind the boot bar.
- loading.js owns four DOM ids: boot-bar, boot-phase, boot, hint.
  phase only moves progress forward and yields two frames so the
  bar paints. done sets ready at 1.0, waits 360 ms, fades boot,
  shows hint, removes boot and hides hint after 6000 ms. fail
  removes boot and shows nogpu with the message. DOM ids stay
  frozen. SNOWFLOW_NOTES.md lists view, boot, boot-bar,
  boot-phase, hint, nogpu as load-bearing.
- The run loop starts before loading.done resolves. dtMs caps at
  100. dt equals dtMs over 1000, or 0 while freezeTime is on.
  Update order per frame: input, character, figure, contact,
  camera rig, post, sky, shadows, spells, terrain, figure sync,
  wake, spray, scene.render, post end, stats, overlay.
- Registry imports every .wgsl file with ?raw. Vite embeds the
  text as strings. Vite never parses WGSL. Babylon expands
  includes and the GPU compiler checks the assembled shader at
  material compile time. npm run build proves imports resolve
  and JS parses. Build success proves zero about WGSL validity,
  uniform binding, boot, or pixels. The player POV screenshot
  stays the release gate.
- Current tree keeps this shape. Worm adds one include snowWorm
  and four shaders in registry.js, one warmUp await in main.js
  after wake, one update call after wake, one prepass register,
  one spell consumer entry. Each addition follows the original
  pattern. QA risk sits in gate order now. PROGRESS.md shows
  4b eda2679, 7a 62bbbad, 7b 4a49a5f, 7c 71655e6, and Step 8
  riding all pushed with gates pending. Five ungated layers on
  one live link blur fault ownership. A black frame today gives
  five suspects and one screenshot.

## Smallest next diff proposal

File: PROGRESS.md only. Append this gate ledger at the end.
Zero code change. Zero shader change. Zero deploy change.

```md
Gate ledger, round 8. Last full pass: Steps 4a, 5, 6, commit
5040c4a, Dec 20 19:19 to 19:22 HKT.
Pending in order: 4b eda2679 scarf. 7a 62bbbad worm beauty.
7b 4a49a5f worm shadow. 7c 71655e6 worm prepass. Step 8 riding.
Rule: Step 9 push waits for one pass shot per pending layer.
Fail rule: revert the newest pending layer first, reshoot, repeat.
```

Values to record per shot: commit hash, HKT time, one line on
what the frame shows, pass or fail word. One line per layer.

## NaN guards

- Controller guard stands. src/character/controller.js line 117
  clamps h between 1/240 and 1/30 before the acceleration divide
  on lines 144 and 145. dt 0 from freezeTime stays safe there.
- Worm guard stands. src/worm/worm.js line 203 returns early on
  non-finite dt or dt at or under 0. simDt clamps to 0.0001 to
  0.1. Spine writes check Number.isFinite on facing, position,
  height, speed, speed01. Keep every check during gate fixes.
- Ledger check per gate: freezeTime on for 3 seconds in F1
  settings, freezeTime off, ride 5 seconds. Frame must stay
  live. Camera roll must stay level. This shot pair guards the
  exact black scene cause from SNOWFLOW_NOTES.md.
- New systems at Steps 9 and 10 copy the worm rule. Guard dt
  with Number.isFinite and dt above 0 before any divide, damp,
  or spine write. Clamp alone passes NaN through forever.

## Gate screenshots needed, in order

1. 4b scarf: full speed straight, then hard carve. Scarf streams
   behind, tail holds shape, suit and sash colours hold.
2. Lash: hold 2 for 2 seconds while moving. Ribbon stays up for
   the full hold. A tap gives a tiny puff by original design.
3. 7a worm beauty: parked worm beside spawn in frame. Mouth,
   teeth, ring grooves read clear. Sand and sky hold.
4. 7b worm shadow: sun side view. Worm shadow lands on sand and
   tracks the body curve.
5. 7c worm prepass: worm against dune edge. Edges stay clean.
   TAA holds. No halo, no hole, no flicker band.
6. Step 8 riding: rider on worm head at speed. Mouth opens with
   speed. Spine follows path history. Camera stays level.
7. Freeze pair from the NaN section above, once, at the end.

Each shot names its commit in the ledger before the next push.

## Risks

- Stacked pending layers hide the fault layer. Ledger plus fail
  rule caps the search at one revert per reshoot.
- Warm-up timeout reads as a stuck boot bar near phase 0.78.
  Console text names the material. Record that text in the
  ledger line before any fix attempt.
- Hint text says 2 lash. Original Ribbon needs a hold. Players
  tap and see a puff. Wording fix rides the next UI step with
  value hold 2 lash. Keep it out of this diff.
- Sourcemaps ship in dist per vite.config.js build.sourcemap
  true. Size cost only. CEO call stays open from r5-27.
- Anthony browser stays screenshot only, per SNOWFLOW_NOTES.md.

## Revert point

Last full pass: commit 5040c4a, Steps 4a, 5, 6 gate passed
Dec 20 19:19 to 19:22 HKT. Revert newest pending layer first:
Step 8, then 71655e6, then 4a49a5f, then 62bbbad, then
eda2679. Reshoot after each revert. Stop at the first live
frame. That layer owns the fault.
