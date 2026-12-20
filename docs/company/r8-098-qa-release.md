# R8-098 QA release: static gate script before more pushes

Employee 98, round 8, topic qa-release. Note only. Zero source files edited.
Sources read: SNOWFLOW_NOTES.md, PROGRESS.md, r5-27-qa-build.md,
r5-30-release.md, r7-098-max-shaders.md, src/main.js line by line,
src/core/gpuUtil.js, package.json, vite.config.js, plus grep passes over
src/character/controller.js and src/worm/worm.js for the dt and NaN guards.

Gate state at writing, per PROGRESS.md: Steps 4a, 5, 6 PASSED in Anthony
Chrome Dec 20 19:19 to 19:22 HKT. Step 4b scarf commit eda2679 pushed, gate
pending speed plus carve shots. Steps 7a commit 62bbbad, 7b commit 4a49a5f,
7c commit 71655e6 pushed, gates pending. Step 8 riding pushing, gate pending.
Live link: https://dunesandworm.vercel.app

## Teach-back of original mechanism

Boot is staged and gated. src/main.js boot() checks navigator.gpu first and
calls loading.fail with a plain message when WebGPU is missing. It then
builds the WebGPUEngine, registers every WGSL string through
registerShaders(), builds sky, shadows, depth prepass, terrain, character,
figure, spray, contact, wake, spells, worm and post in that order, and only
then runs the warm-up block at loading phase 0.78.

Warm-up is the real shader gate. Each system exposes warmUp(), and
src/core/gpuUtil.js whenReady() polls isReady() each animation frame and
rejects after 25000 ms with a message naming the material. A WGSL compile
error surfaces there, behind the loading screen, with a label attached.
After warm-up, main.js renders 3 real frames at phase 0.92 so every render
target exists and every pipeline has bound once, calls
spells.finishWarmUp(), and starts engine.runRenderLoop.

The build proves far less. package.json scripts are dev, build and preview,
each a bare Vite call. vite.config.js sets port 5173 strictPort, build
target esnext, sourcemap true, and assetsInclude for hdr and env only.
WGSL files enter the bundle as raw strings through ?raw imports. Vite
never parses them. A green build proves imports resolve and JS parses.
Shader truth arrives at runtime warm-up and at the player POV screenshot.

Frame dt handling: main.js caps dtMs at 100, sets dt to 0 under
S.freezeTime, else dtMs / 1000. The controller clamps its step h into
1/240 to 1/30 at controller.js line 117, the NaN guard from commit 4ebf2bc.
The worm update at worm.js line 203 returns through sync() when dt is
non-finite or at or below 0, and clamps simDt into 0.0001 to 0.1.

## Exact smallest next diff proposal

One new file plus one package.json line. Zero game code touched. Zero
shader touched. The script runs the three checks this project keeps
relearning by hand, in under a second, before any push.

File 1, new: scripts/qa-static.mjs

Behaviour, exact values:

1. Reserved WGSL word scan. Walk src/shaders recursively, read every
   .wgsl file, test each line against the declaration pattern
   /\b(let|var|const)\s+(patch|filter|pass|sample|type|match|move|final|common)\b/
   and fail with file and line on any hit. This is the exact trap that
   killed the terrain material in the black scene round.
2. dt division scan. Walk src recursively, read every .js file, test each
   line against /\/\s*(dt|h)\b/ and fail with file and line on any hit
   outside an allowlist holding exactly one entry: src/character/controller.js.
   New division by dt needs a guard plus an allowlist edit in the same
   commit, which forces the reviewer question.
3. Warm-up coverage scan. Read src/main.js as text and require all nine
   strings present: await terrain.warmUp(), await figure.warmUp(),
   await spray.warmUp(), await wake.warmUp(), await worm.warmUp(),
   await spells.warmUp(, await depthPass.warmUp(), spells.finishWarmUp(),
   and the 3 frame loop marker i < 3. Fail naming the missing string.
   A new system added without warm-up fails here before it can freeze a
   live frame at first cast or first breach.
4. Exit code 0 with one line, qa-static ok, when all three scans pass.
   Exit code 1 with one line per hit when any scan fails. No dependencies,
   Node built-ins only: fs, path, url.

File 2, edit: package.json, scripts block gains one line after preview:

    "qa": "node scripts/qa-static.mjs && vite build"

Run order matters. Static scans first, build second, so a reserved word
fails fast with a line number instead of passing a green build.

CEO runs npm run qa before each push from Step 8 onward. The screenshot
gate stays the release verdict. This script only removes the cheap
failures from the gate queue.

## NaN guards

Game guards already in tree, verified by grep this round:

- controller.js line 117: h clamped into 1/240 to 1/30, so acceleration
  division stays finite at dt 0 and at tab-switch spikes.
- main.js line 215: dtMs capped at 100 before dt is derived.
- worm.js line 97 to 111: facing, position and height reads fall back to
  finite defaults. Line 131 scans the spine texture data for non-finite
  values. Line 203 rejects non-finite or zero dt. Line 207 to 212 checks
  character position, facing, speed and head position before any spine
  write. Line 229 clamps speed01 into 0 to 1 with a 0 fallback.
- whenReady in gpuUtil.js rejects at 25000 ms, so a shader that never
  compiles fails loud at boot with its label, ahead of any black frame.

The proposed script adds a guard on the guard: scan 2 keeps new dt
division out of the tree unless a human edits the allowlist on purpose.

One watch item for the gate: S.freezeTime feeds dt 0 into every update.
Controller and worm handle it. Figure, contact, wake, spray and spells
receive 0 too, as they did in the original warm-up calls figure.update(0)
and spray.update(0, ...). QA should toggle freeze once in the gate run
and confirm the frame holds still with zero black flash.

## Gate screenshot needed

Player POV in Anthony Chrome on the live link, cold load, in this order,
one shot per numbered item. Each pending step keeps its own verdict.

1. Boot shot: SANDWORM title, loading bar done, dunes and sky visible,
   zero black canvas. Proves warm-up passed on the deployed bundle.
2. Step 4b shot pair: hold W to full speed for the scarf stream, then
   carve left and right for tail twist or collapse. Two shots.
3. Lash shot: hold key 2 for a full 2 seconds while moving. Original
   Ribbon is a held cast polled through spellHeld2, so a tap gives a
   tiny puff by design. Capture artefact is the standing verdict in
   PROGRESS.md. The held shot closes the question with evidence.
4. Step 7a to 7c shot: worm body in frame beside spawn, mouth and teeth
   readable, shadow on sand under the body, zero halo edge from the
   prepass. One shot, three verdicts recorded separately.
5. Step 8 shot: riding state, worm head ahead of rider, mouth open with
   speed, spine curve smooth through a turn.
6. Freeze shot: toggle freezeTime, wait 2 seconds, shot. Frame holds,
   HUD live, zero black.

A failed shot freezes feature pushes at that step. Fix, re-push, re-shoot
the same numbered item. Later shots wait.

## Risks

- Scan 1 pattern can false-positive on a comment holding let patch in
  prose. Cost is one comment reword. Acceptable.
- Scan 2 allowlist grows lazy over time if reviewers rubber-stamp edits.
  Rule: allowlist edit needs the guard line cited in the commit message.
- Scan 3 string match breaks on a harmless reformat of main.js, for
  example a line break inside await worm.warmUp(). Fix is updating the
  string in the same commit. Cheap, and it keeps main.js warm-up order
  visible in review.
- The script proves static hygiene only. It says zero about pixels, feel
  or frame rate. The screenshot gate remains the release verdict, per
  SNOWFLOW_NOTES.md safe diff rules.
- Stacked pending gates are the live risk right now: 4b, 7a, 7b, 7c and
  8 all await shots. A bad frame has five candidate causes until shots
  land in order. Land shots 1 to 5 above before Step 9 work starts.

## Revert point

Last fully passed gate: Step 6 commit 5040c4a, with Step 4a commit
c0f3038 and Step 5 commit eb53fd1 under it, all passed Dec 20 19:19 to
19:22 HKT. Any black frame in shots 2 to 5 reverts to the commit before
the failing step: 4b reverts to 5040c4a, 7a reverts to eda2679, 7b
reverts to 62bbbad, 7c reverts to 4a49a5f, 8 reverts to 71655e6.
Reverting the QA script itself is deleting scripts/qa-static.mjs plus
the one package.json line. Game code stays untouched either way.

Top recommendation: land scripts/qa-static.mjs plus the qa script line
now, run it before the Step 8 push, then clear the five pending gate
shots in order before Step 9 spice work begins.
