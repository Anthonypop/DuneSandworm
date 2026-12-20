# R8 096 QA Release

Employee 96, round 8, topic qa-release. Read only plus this note.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r5-27, r5-28, r5-30,
r5x-f01, r5x-f03, r5x-f04, r5x-f08, r7-091. Original source read line
by line: snowflow-reference package.json, vite.config.js, src/main.js,
src/core/gpuUtil.js. Current src/main.js, src/worm/worm.js, index.html
checked against the original.

## Teach-back: original release mechanism

- Original package.json has three scripts only: dev, build, preview.
  Each script calls Vite bare. Deps: @babylonjs/core ^9.18.0,
  @babylonjs/materials ^9.18.0, vite ^8.1.5. No test script exists.
- vite.config.js: dev port 5173 strictPort true, build target esnext,
  sourcemap true, assetsInclude covers hdr and env files. WGSL files
  enter via ?raw imports as plain strings. Vite never parses WGSL.
  A green build proves JS imports resolve and dist writes. A green
  build proves zero about WGSL compile, uniform binding, or boot.
- Boot in original src/main.js runs staged phases with progress
  values 0.05, 0.12, 0.2, 0.34, 0.62, 0.78, 0.92. Warm-up awaits
  terrain, figure, spray, wake, spells, sky material, depthPass,
  then each post pass. Three real scene.render() frames run behind
  the loading screen. spells.finishWarmUp() runs after those frames.
- whenReady in src/core/gpuUtil.js polls isReady() each animation
  frame, rejects on a throw, and rejects after 25000 ms with a WGSL
  compile hint. Compile pain lands behind the loading screen.
- Frame loop: dtMs caps at 100, dt equals dtMs / 1000, freezeTime
  forces dt 0. Every system updates in fixed order, then render,
  then overlay. globalThis.SNOWFLOW exposes engine, scene, rig,
  character, figure, spells, terrain, sky, shadows, post, depthPass,
  S, input, perfStats for console checks.
- Release rule from SNOWFLOW_NOTES.md: one system at a time, own
  commit, own push, own screenshot gate, revert to last green on any
  break. Player POV screenshot decides. Build success decides zero.

## Current state, release risk first

- Steps 4a, 5, 6 passed the gate Dec 20 19:19 to 19:22 HKT.
- PROGRESS.md now lists five pushes with gates pending: 4b scarf
  eda2679, 7a worm beauty 62bbbad, 7b worm shadow 4a49a5f, 7c worm
  prepass 71655e6, Step 8 riding. Stacked gates blur fault lines.
  A black frame now has five suspects. Freeze new pushes until one
  gate set covers the stack, then bisect by commit if a shot fails.
- Local git shows one Init commit 5450397 plus a dirty tree. Remote
  hashes live in PROGRESS.md only. Verify each remote hash before
  any revert command runs.

## Exact smallest next diff proposal

Two files. Zero runtime code. Zero shader change.

File 1, new file scripts/qa-gate.mjs, plain Node, exit 1 on any fail:

1. Reserved WGSL scan over src/shaders/**/*.wgsl with regex
   /\b(let|var|const|fn)\s+(patch|filter|pass|sample|type|match|move|final|common)\b/
   Current tree scan result today: clean, zero hits.
2. Warm-up token scan over src/main.js. Required strings, exact:
   await terrain.warmUp(), await figure.warmUp(),
   await spray.warmUp(), await wake.warmUp(), await worm.warmUp(),
   await spells.warmUp(, await depthPass.warmUp(),
   whenReady(sky.material. A missing token fails the gate. This
   guards the black scene lesson: new material, new warmUp line.
3. Boot DOM id scan over index.html. Required ids, exact: view,
   boot, boot-bar, boot-phase, hint, nogpu.
4. dt guard token scan. Required strings, exact:
   src/character/controller.js holds Math.max(dt, 1 / 240),
   src/character/cloth.js holds if (!(dt > 0)) return,
   src/worm/worm.js holds Number.isFinite(dt).
5. Print one PASS line per check plus a final QA GATE PASS line.

File 2, package.json scripts block, one added line after preview:
"qa": "node scripts/qa-gate.mjs && npm run build"

Run order per release: npm run qa, push, wait for Vercel, curl the
live URL for HTTP 200, then player POV screenshots in Anthony
Chrome. Each stage proves one layer. Screenshots prove pixels.

## NaN guards

- dt: main caps dtMs at 100. freezeTime feeds dt 0 by design.
  Controller clamps h to [1/240, 1/30]. Cloth returns early on
  dt <= 0. Worm update returns via sync() on non-finite or dt <= 0,
  then clamps simDt to [0.0001, 0.1].
- Worm spine, mandatory design, already present in src/worm/worm.js:
  seedSpine guards facing and position with Number.isFinite, height
  falls back to character y, then 0. update validates position,
  facing, speed before any history write. Head target gets a finite
  check. _scanFinite walks every _texData float before upload.
  _upload reseeds once on a bad value, rescans, hides the mesh and
  warns once if still bad, and skips dataTex.update. Keep this
  shape for riding, spice, and every later spine writer: validate
  inputs, scan the full buffer, keep last good data, warn once.
- Gap worth one later diff: worm sync() copies cameraPos with zero
  finite check, and sync runs on the invalid dt path. A NaN camera
  position would flow into the cameraPos uniform. Guard shape:
  copy only when x, y, z all pass Number.isFinite. Hold this diff
  until the stacked gate passes, per one system at a time.
- QA script guards tokens only. Runtime finite state still needs
  the console check: SNOWFLOW.character.position and
  SNOWFLOW.rig.camera.position read finite after 10 seconds of W.

## Gate screenshot needed

One set on the live link, Anthony Chrome, player POV, in order:
1. Title frame: SANDWORM title, dunes, character, zero black frame.
2. Click, hold W 10 seconds downhill: trench track, scarf streams
   behind at speed, camera follows, HUD live.
3. Hard carve left, then right: scarf tail holds shape, zero twist
   collapse through the body.
4. Worm in frame at spawn: segmented body, mouth, teeth, ring
   grooves, contact shadow under the body, zero halo seam.
5. Ride view with worm head ahead: head tracks, body undulates,
   mouth opens with speed, rider stays planted.
6. Hold key 2 for 2 seconds: Lash ribbon streams full length.
   A tap gives a tiny puff by original design, per PROGRESS.md
   lash check. Hold behaviour proves the cast. Tap proves zero.
Console stays open across the set. Zero red errors is a pass line.

## Risks

- Stacked pending gates hide which commit broke a frame. Bisect
  cost grows with each push. The freeze above caps the cost.
- Token scans pass over broken logic. The script catches deleted
  guards and reserved words. Screenshots catch the rest.
- Sourcemaps ship in dist at build.sourcemap true. r5-27 measured
  maps near 69 percent of dist bytes. Players download JS only.
  Ship policy stays a CEO call.
- Vercel cache can serve a stale bundle after push. Curl headers
  plus a hard refresh in Chrome clear the doubt before shots.

## Revert point

Last fully green gate: Steps 4a c0f3038, 5 eb53fd1, 6 5040c4a,
passed Dec 20 19:19 to 19:22 HKT. The qa script diff reverts by
deleting scripts/qa-gate.mjs plus the one package.json line.
Runtime risk from the qa diff equals zero.
