# R8-092 QA release

Employee 92, round 8. Read only. Zero source files edited.
Inputs: SNOWFLOW_NOTES.md, PROGRESS.md, r5-27-qa-build.md,
r5x-f01-gates.md, r7-091-max-shaders.md, src/main.js,
src/core/loading.js, src/core/gpuUtil.js, vite.config.js,
package.json, index.html ids, controller and worm guard lines.

## State at writing

Steps 4a, 5, 6 passed the screenshot gate Dec 20 19:19 to 19:22 HKT.
PROGRESS.md now lists 4b, 7a, 7b, 7c, 8 pushed with gates pending.
That stack breaks the house rule in SNOWFLOW_NOTES.md: one system,
own commit, own push, own screenshot gate. QA call: gate 4b alone
first, then 7a, 7b, 7c, 8 in order, one verdict each. A black frame
after a stack gives five suspects. A black frame after one slice
gives one suspect and a clean revert.

## Teach-back: original mechanism

Boot path in src/main.js, in order:

1. Canvas id view. No navigator.gpu means loading.fail and stop.
2. WebGPUEngine init. Failure means loading.fail and stop.
3. registerShaders puts WGSL strings in the Babylon shader store.
   Vite embeds each .wgsl file as a raw string. Vite never parses
   WGSL. A green build proves imports resolve and JS bundles. A
   green build proves zero about shader compile.
4. Sky solve, terrain build, figure, spray, wake, spells, worm,
   post chain, overlay, input.
5. Warm-up block behind the loading screen: terrain, figure, spray,
   wake, worm, spells, sky material, depth pass, every post pass.
   Each await uses whenReady from src/core/gpuUtil.js. whenReady
   polls isReady each frame and rejects after 25000 ms with a
   message naming WGSL compile error as the usual cause.
6. Three real scene.render frames, then spells.finishWarmUp.
7. Render loop starts. loading.done fades the boot screen, shows
   hint, removes boot after 6000 ms.
8. Boot DOM ids are load-bearing: view, hint, boot, boot-bar,
   boot-phase, nogpu. loading.js grabs boot-bar, boot-phase, boot,
   hint at module load. Rename one id and boot UI dies silently.

Release facts: package.json scripts are dev, build, preview only.
No test, lint, or shader check script exists. vite.config.js sets
server port 5173 strictPort, build target esnext, sourcemap true.
Source maps add deploy weight. Players fetch JS only.

## Smallest next diff proposal

One new file plus one line. Zero runtime change.

File 1: scripts/qa-check.mjs, new, about 40 lines, Node stdlib only.
Checks, each with exit 1 and a printed file plus line on failure:

- Reserved WGSL words in declaration position across
  src/shaders/**/*.wgsl, comments stripped first. Word set:
  patch, filter, pass, type, ref, match, move, final, common,
  varying, active, shared, layout, precision, attribute, get, set,
  new, this, self, super, static, smooth, resource.
  Pattern: declaration keyword let, var, const, override, fn,
  struct, alias, then the reserved word as the next token.
  This catches the exact class that blacked the scene in round 3.
- Boot ids present in index.html: view, boot, boot-bar, boot-phase,
  hint, nogpu. Exact string match on id="..." for each.
- Warm-up coverage: every src file that constructs a ShaderMaterial
  or ProceduralTexture must contain the string warmUp or whenReady.
  Print offenders for human review. Warning only, exit stays 0,
  until CEO promotes it to a hard fail.

File 2: package.json, one line in scripts:
"qa": "node scripts/qa-check.mjs && vite build"

Run order at integration: npm run qa, then push, then screenshot
gate on the live link. QA green plus build green still needs the
screenshot. Pixels decide.

Second release diff, separate commit, CEO call: vite.config.js
sourcemap true to false. One value. Cuts deploy size, keeps stack
traces minified. Hold until a gate passes with maps off, since
console errors get harder to read during worm slices.

## NaN guards to verify at each gate

Existing guards, read in tree, keep frozen:

- src/character/controller.js line 117: h clamped to 1/240 floor,
  1/30 ceiling. dt 0 can never divide again.
- src/main.js render loop: dtMs capped at 100. freezeTime gives
  dt 0 by design, and every consumer must survive dt 0.
- src/worm/worm.js: update returns early with sync when dt is
  non-finite or at or under 0. Character position, facing, speed
  checked with Number.isFinite before use. Head point checked
  before history write. Spine texture scan returns first
  non-finite index. History capped at 220 points. Jump over
  400 m reseeds the spine.
- QA check for new code in slices 7a to 10: every division names
  its denominator floor, every normalize names its length floor,
  every texture write passes a finite check first. Grep for
  divide and normalize in the diff and eyeball each hit.

## Gate screenshots needed

In Anthony Chrome on the live link, player POV, viewed full size:

1. 4b: speed run plus hard carve. Scarf tail streams, holds shape,
   no twist collapse, stillsuit and sash still read.
2. 7a: parked worm beside spawn, mouth and teeth visible, ring
   grooves read, sand and sky unchanged from the 4a/5/6 pass.
3. 7b: worm shadow on sand, shadow edge sane, no acne stripes.
4. 7c: worm in frame with terrain behind, no halo, no depth fight.
5. 8: riding shot at speed, head ahead of rider, mouth open with
   speed, spine curve smooth, camera steady, no NaN black frame.
6. Every gate also needs one title wait shot: load, wait 10 s on
   title, click, ride 5 s, shoot. Shot mode alone hid the round 3
   NaN once. The manual entry path is the player path.
7. Lash retest inside the Step 6 verdict: hold key 2 for 2 s.
   Original Ribbon is a held cast. A tap giving a tiny puff is
   design behaviour. Judge the held ribbon only.

Pass bar each time: scene lit, character centred, hint exact,
console free of WGSL errors. Record commit hash beside each shot.

## Risks

- Stacked pushes with pending gates. Highest risk. One bad slice
  hides inside four good ones and revert gets messy.
- WGSL reserved word in new worm shaders. Build stays green,
  warmUp rejects at 25 s, player sees boot stall or black.
- New material with no warmUp. First compile lands mid-frame as a
  freeze or a black mesh.
- Spine NaN from a zero-length segment or a dt 0 frame. One NaN
  in the spine texture poisons every vertex that samples it.
- Source maps on the live deploy. Size and source exposure only.
  Low risk, CEO call.
- Hint text still says tap language for a held lash. Wording fix
  belongs to a UI step: hold 2 lash.

## Revert point

Last fully green gate: Steps 4a, 5, 6 pass, Dec 20 19:22 HKT,
Step 6 commit 5040c4a per PROGRESS.md. Any slice that fails its
gate reverts to the last slice with a passed gate, in order:
4b eda2679, 7a 62bbbad, 7b 4a49a5f, 7c 71655e6, then Step 8.
The qa-check diff reverts by deleting scripts/qa-check.mjs and
the one package.json line. Runtime code stays untouched either way.
