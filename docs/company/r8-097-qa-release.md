# R8-097 QA Release

Employee 97, round 8, topic qa-release. Note only. No source edit.
Read: SNOWFLOW_NOTES.md, PROGRESS.md, r5-27-qa-build, r5-30-release,
r5x-f01-gates, plus src/main.js, src/core/loading.js, src/core/perf.js,
src/core/gpuUtil.js, src/character/controller.js, vite.config.js,
index.html, package.json line by line for this topic.

## Teach-back: original release mechanism

- Boot runs in fixed order in src/main.js boot(): device, scene, sky solve,
  shadows, depth prepass, terrain build, character, figure, spray, contact,
  wake, spells, worm, post, overlay, input. Order carries meaning: the
  depth prepass registers after cascades, spells register consumers after
  every lit surface exists, post builds last over the depth pass.
- Every material compiles behind the loading screen. warmUp calls run for
  terrain, figure, spray, wake, worm, spells, sky, depthPass, then each
  post pass through whenReady in src/core/gpuUtil.js. whenReady polls
  isReady on animation frames and rejects after 25000 ms with the label in
  the error. A WGSL compile error therefore fails boot loud, with the
  system named, before the player sees a frame.
- Three real scene.render() frames run at phase 0.92 so render targets
  allocate and pipelines bind once. spells.finishWarmUp() runs after those
  frames on purpose, since spell meshes must stand through them.
- Loading phases only move forward: loading.phase takes Math.max of old
  and new progress, yields two animation frames so the DOM repaints.
  Phase values: 0.05 device, 0.12 scene, 0.2 sky, 0.34 terrain, 0.62
  character, 0.78 pipelines, 0.92 targets, 1 ready. done() holds 360 ms,
  fades boot, shows hint, removes boot and hint after 6000 ms.
- Fail path: no navigator.gpu, device init throw, or any boot throw lands
  in loading.fail, which removes boot and shows the nogpu panel with the
  message. Boot DOM ids view, boot, boot-bar, boot-phase, hint, nogpu are
  load-bearing per SNOWFLOW_NOTES.
- Frame loop caps dtMs at 100, converts to dt seconds, freezeTime forces
  dt 0. Update order per frame: input, character, figure, contact, rig,
  post, sky, shadows, spells, terrain, figure sync, wake, worm, spray,
  render, post endFrame, perf marks, overlay.
- Perf proof lives in src/core/perf.js: 512 frame ring buffer, median,
  p95, p99, spike count over median plus 4 ms, draw counter wrapping both
  engine draw entry points, GPU ms from timestamp queries. Overlay reads
  these numbers. HUD moving proves DOM life only. Screenshot pixels pass
  gates, per the black scene lesson.
- Build proof stays thin by design: package.json has dev, build, preview
  only. Vite bundles JS plus WGSL raw strings. WGSL validity proves at
  runtime compile inside warmUp. A green build says zero about shaders.
  vite.config.js: port 5173 strict, target esnext, sourcemap true.

## State at round 8

Steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19 to 19:22 HKT.
Step 4b scarf commit eda2679 pushed, gate pending speed plus carve shots.
Worm slices 7a 62bbbad, 7b 4a49a5f, 7c 71655e6 pushed, gates pending.
Step 8 riding pushing, gate pending. Four gates now stack on one live
link. Release risk: a fail shot cannot name its slice from pixels alone
once slices pile up. Keep one push, one gate, one verdict in PROGRESS.md
before the next slice lands. Record commit, time HKT, URL, verdict each
gate, matching r5x-f01-gates.

## Lash verdict from QA side

Capture artefact, evidence in PROGRESS.md round 8: original Ribbon is a
held cast, spellSystem polls spellHeld2, a tap gives a tiny puff by
design. Gate shots cast twice as taps, so stills showed a tiny pale puff.
Code needs zero change. The hint line in index.html line 178 reads
"2 lash" and teaches a tap. That wording caused the false defect report.

## Exact smallest next diff proposal

One file, one line, text only. File: index.html line 178.
Old: click to look · wasd to move · 1 surge · 2 lash · 3 blow · 4 shards · 5 devil · f1 settings
New: click to look · wasd to move · 1 surge · hold 2 lash · 3 blow · 4 shards · 5 devil · f1 settings
Values: insert the five characters "hold " before "2 lash". Zero logic,
zero ids, zero CSS, zero shader touch. Ship it alone, or fold it into the
next UI step only. Keep it out of worm slice commits so gate blame stays
clean.

## NaN guards, checked for release

- Controller guard holds: src/character/controller.js line 117 clamps
  h into 1/240 to 1/30 before the acceleration division at lines 144 to
  145. dt 0 from freezeTime or title frames stays safe there.
- Figure damp uses Math.exp(-rate * dt): dt 0 returns current value,
  finite. NaN dt would poison it forever, so the guard rule stands:
  every new system clamps dt into 1/240 to 1/30 before division, damp,
  or normalize, and checks Number.isFinite on spine writes for worm work.
- Main loop dtMs cap 100 stops tab-switch spikes. dtMs itself derives
  from performance.now deltas, finite by construction.
- Release check before each push: grep new code for "/ dt", "/ h",
  normalize on possibly zero vectors, Math.sqrt of possibly negative
  values. Each hit needs a clamp, epsilon, or finite check in the diff.

## Gate screenshot needed

- For this hint diff: one fresh load shot on the live link within the
  6000 ms hint window, hint line readable, "hold 2 lash" visible, scene
  rendering behind it, character centred. Then one held cast shot: hold
  key 2 for two seconds while moving, lash ribbon clearly visible. Pair
  passes the diff and closes the lash watch item in one gate.
- Standing gate set per pending slice: 4b speed plus carve with scarf
  streaming, 7a worm beauty beside spawn, 7b worm shadow on sand, 7c
  prepass with post effects clean around worm silhouette, 8 riding with
  head ahead of rider. One slice verdict at a time, oldest first.

## Risks

- Hint line grows five characters; narrow screens could wrap or clip.
  The gate shot checks fit at the same window size as the 19:19 shots.
- Stacked pending gates blur blame. Mitigation: verdict order 4b, 7a,
  7b, 7c, 8, each against its named commit in PROGRESS.md.
- Sourcemap true ships large maps with dist. Harmless for play, a CEO
  call before public release, zero action this round.
- stats.triangles in main.js omits worm triangles, so overlay triangle
  count under-reads from Step 7a onward. Cosmetic QA number only. Fix
  inside a later perf step with worm metadata, never inside a worm slice.

## Revert point

Last full green gate: Steps 4a, 5, 6 passed Dec 20 19:19 to 19:22 HKT,
Step 6 commit 5040c4a. Hint diff reverts by restoring line 178 text.
Any worm slice fail reverts to the prior slice commit named above, then
re-gates before new work stacks on top.
