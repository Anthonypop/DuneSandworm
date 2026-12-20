# R8 094 QA Release

Employee 94, round 8, topic qa-release. Note only. Zero source edits.
Read first: SNOWFLOW_NOTES.md, PROGRESS.md, r5-27, r5-28, r5-30,
r5x-f01 to f04, r4-28, r4-29, r7-091. Original reread line by line:
snowflow-reference src/main.js (full), vite.config.js, package.json.
Current tree checked: src/main.js boot and loop, index.html hint line,
src/worm/worm.js guards, src/character/controller.js dt guard.

## State at write time

PROGRESS.md shows five pushes stacked with gates pending: 4b scarf
eda2679, 7a worm beauty 62bbbad, 7b worm shadow 4a49a5f, 7c worm
prepass 71655e6, Step 8 riding with hash still unrecorded. Last green
gate stays Steps 4a, 5, 6, passed Dec 20 19:19 to 19:22 HKT, head
5040c4a. Safe diff rules say one system, own commit, own push, own
screenshot gate. The stack breaks the gate half of that rule. QA job
now: freeze new pushes, gate the stack in shot order, bisect on fail.

## Teach-back: original mechanism

Boot, original src/main.js. Canvas id view. Missing navigator.gpu
calls loading.fail and returns. Engine: antialias false, stencil
false, high-performance, enableAllFeatures, setMaximumLimits.
initAsync failure calls loading.fail and returns. Float filtering
caps check warns only. registerShaders runs before scene build, so
every WGSL string sits in the Babylon store before any material
compiles. Scene clear colour 0.02, 0.03, 0.05. Depth clear off for
groups 1 and 2. Ambient black, zero stock lights.

Build order matters for QA. Sky solves first. Shadows, then depth
prepass, then terrain, figure, spray, contact, wake, spells, post,
overlay, input. Registration order schedules the custom render
targets. A new system added in the wrong slot can draw with stale
cascade data or miss the prepass while build stays green.

Warm-up, original lines near 0.78 phase. shadows.update, sky.render,
then awaited warmUp per system: terrain, figure, spray, wake, spells,
sky material via whenReady, depthPass, then every post pass via
whenReady. Then three real scene.render frames behind the loading
screen, spells.finishWarmUp after those frames, run loop starts,
loading.done last. Every material compiles behind the boot screen.
A compile fail rejects boot and loading.fail shows. That fail path
is a QA signal. Read it before calling a black canvas a render bug.

Loop, original. dtMs clamps at 100. dt equals dtMs over 1000, or 0
when S.freezeTime holds. Order per frame: pollInput, character,
figure, contact, rig, post, sky, shadows, spells, terrain, figure
sync, wake, spray, scene.render, post.endFrame, perf marks, overlay,
endFrame. HUD and overlay are DOM. Live HUD over black canvas proves
DOM only. Player POV pixels decide, per SNOWFLOW_NOTES.md.

Build, original package.json and vite.config.js. Scripts: dev,
build, preview. Zero test, lint, or shader script exists. Deps
@babylonjs/core and materials ^9.18.0, vite ^8.1.5. Server port
5173 strictPort true. Build target esnext, sourcemap true.
assetsInclude covers hdr and env. WGSL enters via ?raw strings.
Vite bundles strings and never parses WGSL. Green build proves
imports resolve and dist writes. WGSL validity, uniform binding,
and boot health get proven at warmUp time in a real browser only.
Say that line in every gate report.

Current tree keeps the shape. src/main.js adds worm.warmUp between
wake and spells, worm.update after wake, worm in the SNOWFLOW
global. Boot ids view, boot, boot-bar, boot-phase, hint, nogpu hold.

## Exact smallest next diff proposal

Step zero, zero diff: freeze pushes until the stack gate passes.
No Step 9, no Step 10, no max shader push lands on an ungated stack.

First diff after gate pass, one file, one line, own commit:
File index.html line 178.
Old: click to look · wasd to move · 1 surge · 2 lash · 3 blow · 4 shards · 5 devil · f1 settings
New: click to look · wasd to move · 1 surge · hold 2 lash · 3 blow · 4 shards · 5 devil · f1 settings
Reason: PROGRESS.md records Lash as a held cast, spellHeld2 polled,
tap gives a tiny puff by design. Hint text teaches the hold. Capture
artefact closes with words, zero spell code touched. Check hint
width at gate, since the line grows by five characters.

Second release diff, separate commit, later: README.md header still
says step 1 copy and links the original demo. Refresh title, live
link dunesandworm.vercel.app, controls row for hold 2. Keep it apart
from the hint diff so each reverts alone.

## NaN guards, QA check list

1. Controller: h clamps dt into 1/240 to 1/30 before any division.
   Verify freezeTime toggle in overlay, then unfreeze, camera roll
   stays sane, character still moves.
2. Worm update: non-finite or zero dt returns after sync. Controller
   position, facing, speed each pass Number.isFinite before spine
   writes. Head target finite check before history push. Teleport
   over 400 m reseeds spine. speed01 clamps 0 to 1. Mouth value
   eases with simDt clamped 0.0001 to 0.1.
3. Worm warmUp seeds spine, uploads, syncs, then awaits whenReady
   for beauty, each depth material, prepass material. Gate must
   reach title with zero loading.fail text. Boot reaching title
   proves all three worm pipelines compiled.
4. QA probe, console only, zero code change: read
   SNOWFLOW.worm after 30 s riding, confirm spine texture data
   finite via the existing scan helper near worm.js line 131.
   Any non-finite index gets logged with the shot set.
5. Tab away 10 s, return. dtMs clamp 100 caps the jump. Scene
   recovers, worm spine stays attached, zero black frame.

## Gate screenshots needed, one session, shot order

Anthony Chrome, live link, player POV. Record commit hash seen,
preset, GPU ms from overlay per shot.

1. Title after load. SANDWORM title, dunes, character, worm parked
   in frame. Proves boot, warmUp chain, 7a beauty presence.
2. Idle close shot of worm. Mouth, teeth, ring grooves read. Shadow
   contact under body reads, zero floating edge. Covers 7a, 7b.
3. Speed run with carve, scarf streaming. Tail holds shape, zero
   twist collapse, trench forms behind. Covers 4b, Step 5 held.
4. Hold 2 for two full seconds mid-run. Lash ribbon reads long and
   amber. Tap shot optional for contrast. Closes lash watch item.
5. Worm edge against sky at speed. Edge stays clean, zero halo,
   zero TAA smear trail. Covers 7c prepass.
6. Riding shot at speed, mouth open, spine undulating, camera
   stable. Covers Step 8.
7. Cast 1, 3, 4, 5 quick set. Amber holds, Blow core clipping
   watch from Step 6 gate. Regression check.
8. Overlay open shot. GPU ms, draw calls, triangles recorded.
   Perf baseline before Step 9 and max shaders.

Fail handling: first failing shot names the suspect layer. Bisect
by reverting from the top: riding, 7c, 7b, 7a, 4b. One revert,
one retest shot, repeat. Zero fix-forward pushes during bisect.

## Risks

- Stacked gate: one bad layer hides behind four good ones, bisect
  costs more shots than gating each push would have cost.
- Riding hash unrecorded in PROGRESS.md. Record it before gate, or
  revert target stays fuzzy.
- Local git shows single Init commit 5450397. Local history and
  remote history diverge in shape. Verify remote head hash through
  the connector before any revert. Trust remote, check twice.
- Sourcemap true ships large maps. Release call pending since r5.
  Decide before public share, measure dist size at that time.
- README stale header misleads any visitor from the repo page.
- Hint line growth may wrap on narrow windows. Gate shot checks it.
- freezeTime dt 0 path: controller guard covers division, worm
  guard covers spine. Other systems receiving dt 0 stay unproven.
  Overlay freeze toggle shot covers the visible half.

## Revert point

Last green: 5040c4a, Step 6 head, gate passed Dec 20 19:22 HKT,
with 4a c0f3038 and Step 5 eb53fd1 under it. Full stack revert
lands there. Single layer revert order: riding, 71655e6, 4a49a5f,
62bbbad, eda2679. Hint diff, once landed, reverts alone as one line.

Top recommendation: freeze pushes, run the eight shot gate on the
stack, record the riding hash, then land the one line hold 2 hint.
